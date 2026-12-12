import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extractDocumentLines} from '../src/finance/documents/index.ts';
import {pdfLines,type TextLine} from '../src/finance/documents/pdf-text.ts';
import {bankSource,emptyEvidence,prepareEvidenceFile,stageBatch} from '../src/finance/evidence.ts';
import {acceptAnchor,cleanStatement} from '../src/finance/history.ts';
import {bankOverlap} from '../src/finance/bank-overlap.ts';
import {accountKey,balancesOn,type Book} from '../src/finance/journal.ts';
import {confirmBatch,exceptions,reconcileBalance} from '../src/finance/reconciliation.ts';

const bytes=readFileSync('tests/fixtures/dbs-recovery/payroll-deposits.pdf');
const file=()=>new File([bytes],'payroll-deposits.pdf');
const at='2025-08-02T00:00:00Z';
const lines=await pdfLines(await file().arrayBuffer());
const label=(line:TextLine)=>line.cells.map(cell=>cell.text).join(' ');
const copy=()=>structuredClone(lines);

test('a restricted seven-page payroll bank statement checks 35 printed balances and never invokes OCR',async()=>{
  const steps:string[]=[];
  const {document:doc}=await prepareEvidenceFile(file(),at,step=>steps.push(step),new Set(),async()=>{throw Error('unexpected_scan');});
  assert.ok(doc&&cleanStatement(doc));
  assert.deepEqual(steps,['read','pdf','parse']);
  assert.equal(new Set(lines.map(line=>line.page)).size,7);
  const rows=doc.rows!;
  assert.deepEqual(Array.from({length:7},(_,n)=>rows.filter(row=>row.location?.page===n+1).length),[12,13,13,13,13,12,0]);
  assert.equal(rows.filter(row=>row.observedBalance!==undefined).length+lines.filter(l=>/^Balance (Brought|Carried) Forward/.test(label(l))).length,35);
  const {institution,from,to,currency,opening,closing}=doc.report!;
  assert.deepEqual([institution,currency,from,to,opening,closing],['POSB','SGD','2025-07-01','2025-07-31','80000','279850']);
  assert.equal(rows.filter(r=>BigInt(r.amount)<0n).reduce((a,r)=>a-BigInt(r.amount),0n),30273n);
  assert.equal(rows.filter(r=>BigInt(r.amount)>0n).reduce((a,r)=>a+BigInt(r.amount),0n),230123n);
  assert.equal(rows.filter(row=>row.type==='salary').length,1);
  assert.equal(rows.filter(row=>row.type==='interest').length,1);
  assert.equal(rows.filter(row=>row.type==='transfer').length,10);
  assert.equal(rows.filter(row=>row.type==='expense').length,64);
  assert.equal(new Set(rows.map(bankSource)).size,76);
  const [first,second]=rows.slice(12,14);
  assert.deepEqual([first.posted,first.description,first.amount,first.observedBalance],
    [second.posted,second.description,'-100',undefined]);
  assert.equal(second.amount,first.amount);
  assert.match(first.description,/TEST STORE/);
  assert.match(second.reference,/^card\/[a-f0-9]{24}$/);
  assert.notEqual(first.reference,second.reference);
  assert.doesNotMatch(JSON.stringify(doc),/TEST-000-07|0000-0000-0000-0000|000000000000013/);
});

test('a full replay with new wrapper bytes stays idempotent without merging equal purchases',async()=>{
  const batch=await stageBatch(emptyEvidence(),[file()],'source',at,()=>{});
  const original=batch.documents[0];
  const account=original.report!.account;
  const seed:Book={version:2,accounts:[{id:accountKey(account),role:'asset',currency:'SGD',
    ownership:{registration:[],beneficial:'personal',ppm:1000000,scope:'included',purpose:'cash'}}],events:[]};
  const posted=confirmBatch(seed,batch,'source',at);
  const first=acceptAnchor(posted.book,posted.evidence,original.id,at);
  assert.equal(first.book.events.length,77);
  assert.equal(balancesOn(first.book).get(accountKey(account)),279850n);
  assert.equal(reconcileBalance(first.book,original.report!)?.openingDifference,0n);
  assert.equal(exceptions(first.book,first.evidence).filter(item=>item.reason==='transfer').length,10);
  const other=structuredClone(original);
  other.id='a'.repeat(64);
  assert.equal(bankOverlap([original])(other),76);
  const next=confirmBatch(first.book,{...first.evidence,documents:[...first.evidence.documents,other],
    batches:[...first.evidence.batches,{id:'new-wrapper',documents:[other.id],events:[],status:'pending',at}]},'new-wrapper',at);
  assert.equal(next.book.events.length,77);
  assert.equal(next.evidence.links.filter(l=>l.document===other.id).length,76);
  const distinct=structuredClone(other);
  distinct.rows=distinct.rows!.slice(12,14);
  distinct.rows[0].reference='card/new-distinct';
  assert.equal(bankOverlap([original])(distinct),1);
  assert.equal(distinct.rows[0].reference,'card/new-distinct');
});

test('the separate Total, page boundaries and printed row balances are independent checks',async()=>{
  for(const kind of ['debit','credit','opening','carry','row'] as const) {
    const changed=copy();
    const line=changed.find(l=>kind==='debit'||kind==='credit'?/^Total /.test(label(l)):l.page===2&&
      (kind==='opening'?label(l).startsWith('Balance Brought'):kind==='carry'?label(l).startsWith('Balance Carried'):
        /^\d\d Jul/.test(label(l))&&l.cells.at(-1)!.x>470))!;
    line.cells[kind==='debit'?1:line.cells.length-1].text='0.01';
    const parsed=await extractDocumentLines(changed);
    assert.ok(parsed?.statementCheck?.mismatch.length,kind);
  }
  for(const bad of [lines.filter(l=>!label(l).startsWith('Total ')),lines.filter(l=>l.page!==3),
    lines.filter(l=>l.page!==4||!label(l).startsWith('Balance Brought')),lines.filter(l=>l.page!==5||!label(l).startsWith('Balance Carried'))]) {
    await assert.rejects(extractDocumentLines(bad));
  }
});

test('a dollar sign alone cannot set SGD, and conflicting account, period, currency and repeated card IDs are blocked',async()=>{
  for(const kind of ['account','currency','period','reference','otherProduct'] as const) {
    const altered=copy();
    if(kind==='account') altered.find(l=>l.page===2&&/Payroll Account/.test(label(l)))!.cells[1].text='Account No.: TEST-999-99';
    if(kind==='currency') altered.unshift({page:1,y:735,cells:[{x:37,text:'Currency: USD'}]});
    if(kind==='period') altered.find(l=>/^As at/.test(label(l)))!.cells[0].text='As at 30 Jul 2025';
    if(kind==='reference') {
      const refs=altered.filter(l=>/^\d{15}$/.test(label(l)));
      refs[1].cells[0].text=refs[0].cells[0].text;
    }
    if(kind==='otherProduct') {
      for(const l of altered.filter(l=>/Payroll Account/.test(label(l)))) l.cells[0].text='POSB Other Account';
      altered.find(l=>/^As at/.test(label(l)))!.cells[0].text='Statement as at 31 Jul 2025';
    }
    await assert.rejects(extractDocumentLines(altered),/Statement|BankSections/,kind);
  }
});
