import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {correctBankRows} from '../src/finance/bank-corrections.ts';
import {extractDocumentLines,extractScan} from '../src/finance/documents/index.ts';
import {pdfLines,type TextLine} from '../src/finance/documents/pdf-text.ts';
import {initial} from '../src/store.ts';
import {migrateLegacy} from '../src/finance/migration.ts';
import {confirmBatch} from '../src/finance/reconciliation.ts';
import {bankHeader,emptyEvidence,stageBatch,prepareEvidenceFile,type RequestPdfPassword} from '../src/finance/evidence.ts';
import {cleanStatement} from '../src/finance/history.ts';
import {redactImport,type ImportTrace} from '../src/finance/import-diagnostics.ts';

const at='2026-11-28T01:00:00Z';
const file=(name:string)=>new File([readFileSync('tests/fixtures/autofill/'+name+'.pdf')],name+'.pdf');
const readLocked=(ask?:RequestPdfPassword,trace:ImportTrace={})=>prepareEvidenceFile(file('locked-bank'),at,
  undefined,undefined,undefined,trace,()=>{},ask);
const lines=await pdfLines(await file('bank').arrayBuffer());
function edit(input:TextLine[],...changes:[string,string][]) {
  const updated=structuredClone(input);
  for(const [before,after] of changes) {
    const cell=updated.flatMap(line=>line.cells).find(cell=>cell.text===before);
    assert.ok(cell,before);
    cell.text=after;
  }
  return updated;
}

test('locked originals never fall through to manual mapping on missing password, skip or failed retry',async()=>{
  await assert.rejects(readLocked(),/pdf_password/);
  await assert.rejects(readLocked(async()=>undefined),/pdf_skipped/);
  let count=0;
  await assert.rejects(readLocked(async()=>{count++;return 'invalid';}),/pdf_password/);
  assert.equal(count,3);
});

test('a password only opens the working copy and single amount rows retain signs, cents and locations',async()=>{
  const trace:ImportTrace={},attempts:boolean[]=[];
  const {document,bytes}=await readLocked(async(name,retry)=>{
    assert.equal(name,'locked-bank.pdf');
    attempts.push(retry);
    return retry?'test-only-123':'wrong';
  },trace);
  assert.ok(document&&cleanStatement(document));
  assert.deepEqual(attempts,[false,true]);
  assert.deepEqual(bytes,await file('locked-bank').arrayBuffer());
  assert.deepEqual(document.rows!.map(r=>[r.posted,r.amount,r.observedBalance,r.type,r.location?.row]),[
    ['2026-10-03','-1243','8757','expense',1],['2026-10-03','-1243','7514','expense',2],
    ['2026-10-22','37421','44935','salary',3],['2026-10-31','219','45154','interest',4]
  ]);
  assert.equal(document.rows![0].description,'DEBIT CARD PURCHASE Example Shop');
  assert.equal(document.report!.opening,'10000');
  assert.equal(document.report!.closing,'45154');
  const report=await redactImport(trace,['read','pdf','parse'],document);
  assert.doesNotMatch(JSON.stringify([document,report,trace]),/test-only-123|wrong|SYN-001/);
  assert.doesNotMatch(JSON.stringify(report),/Example Shop|locked-bank|45154/);
});

test('rejects contradictory amounts, currency, date and period and blocks balancing by flipping a printed sign',async()=>{
  for(const [from,to] of [
    ['2.19','2.18'],['2.19','USD 2.19'],['Amount (SGD)','Amount (USD)'],['Currency: SGD','Currency: USD'],
    ['31 Oct','31/10/25'],['451.54',''],['31 Oct','31 Nov'],['12.43 DR','+12.43 DR']
  ]) await assert.rejects(extractDocumentLines(edit(lines,[from,to])));
  const conflict=edit(lines,['2.19','2.19 DR']);
  const result=await extractDocumentLines(conflict);
  assert.equal(result?.rows?.at(-1)?.amount,'-219');
  assert.deepEqual(result?.statementCheck,{discrepancy:'438',mismatch:['P1:R4','closing']});
  for(const line of conflict) for(const cell of line.cells) cell.confidence=99;
  assert.equal(await extractScan(conflict),null);
  const {document}=await prepareEvidenceFile(file('bank'),at);
  document!.statementCheck!.mismatch.push('printed-totals-P1');
  assert.throws(()=>correctBankRows(document!,[{row:'P1:R1',date:'2026-10-03',amount:'-1243',balance:'8757'}]),
    /bank_correction_unreconciled/);
});

test('credit-first tables use the printed columns, amount suffixes and statement-bounded short dates',async()=>{
  const rows=edit(lines,['POSB - Synthetic test statement','OCBC Bank'],['Amount (SGD)','Credit Amount'],['03 Oct','03/10/26'],
    ['12.43 DR','12.43'],['(12.43)','12.43'],['374.21 CR','374.21']);
  for(const row of rows) {
    if(row.cells.some(cell=>cell.text==='Credit Amount')) row.cells.splice(3,0,{x:420,text:'Debit Amount'});
    for(const cell of row.cells) if(cell.text==='12.43') cell.x=420;
  }
  const result=await extractDocumentLines(rows);
  assert.equal(result?.report?.institution,'OCBC');
  assert.deepEqual(result?.rows?.map(row=>row.amount),['-1243','-1243','37421','219']);
  assert.deepEqual(result?.statementCheck,{discrepancy:'0',mismatch:[]});
});

test('compact payslip keeps work months, shift, overtime and deduction, refusing unknown pay items and mismatched totals',async()=>{
  const {document,digest}=await prepareEvidenceFile(file('payroll'),at);
  const slip=document?.payroll?.slip;
  assert.ok(slip);
  assert.deepEqual([slip.paidOn.date,slip.currency,slip.gross,slip.net],['2026-10-22','SGD','39221','37421']);
  assert.deepEqual(slip.lines.map(line=>[line.workMonth,line.type,line.paid]),[
    ['2026-10','base','30000'],['2026-09','overtime','4875'],['2026-10','splitShift','4346'],['2026-10','deduction','1800']
  ]);
  assert.deepEqual([slip.lines[1].hours,slip.lines[1].multiplier],['3.25','1.5']);
  const source=await pdfLines(await file('payroll').arrayBuffer());
  for(const [from,to] of [['374.21','374.22'],['18.00-','18.01-'],['Union Dues','Other'],['Currency: SGD','Currency: EUR'],
    ['Credit Date: 22/10/2026','Credit Date: 32/10/2026'],['Sep 2026','']]) {
    await assert.rejects(extractDocumentLines(edit(source,[from,to]),digest));
  }
});

test('flattened text objects require both a transaction amount and independent balance on every line',async()=>{
  const flat=lines.map(line=>({...line,cells:[{x:30,text:line.cells.map(cell=>cell.text).join(' ')}]}));
  const parsed=await extractDocumentLines(flat);
  assert.deepEqual(parsed?.rows?.map(row=>[row.amount,row.observedBalance]),[
    ['-1243','8757'],['-1243','7514'],['37421','44935'],['219','45154']
  ]);
  assert.deepEqual(parsed?.statementCheck,{discrepancy:'0',mismatch:[]});
  const truncated=edit(flat,['31 Oct Interest earned 2.19 451.54','31 Oct Interest earned 2.19']);
  await assert.rejects(extractDocumentLines(truncated),/malformedStatementRow/);
});

test('broker cash PDFs decode both column orders, preserving references and blocking ambiguous cash directions',async()=>{
  for(const name of ['tiger','moomoo']) {
    const {document}=await prepareEvidenceFile(file(name),at);
    assert.ok(document&&cleanStatement(document));
    assert.deepEqual(document.rows!.map(row=>[row.reference,row.amount,row.type,row.currency]),[
      ['DIV-1','1000','dividend','USD'],['TAX-1','-300','tax','USD'],['FEE-1','-15','fee','USD']
    ]);
    const source=await pdfLines(await file(name).arrayBuffer());
    const bad=source.find(row=>row.cells.some(cell=>cell.text==='FEE-1'))!;
    bad.cells.push({x:name==='tiger'?321:255,text:'1.00'});
    const needsReview=await extractDocumentLines(source);
    assert.equal(needsReview?.brokerage?.cash?.[0].rows[2].amount,null);
    assert.equal(needsReview?.rows,undefined);
  }
});

test('a payslip without a bank reference only links a unique same-day salary',async()=>{
  const state=initial();
  const book=migrateLegacy(state.accounts,state.entries);
  for(const [dates,links] of [[['2026-10-22'],1],[['2026-10-23'],0],[['2026-10-22','2026-10-22'],0]] as const) {
    const rows=dates.map((date,index)=>['SYNTH-POSB','everyday','PAY-'+index,date,date,'','SGD','374.21','salary','Synthetic payroll','',''].join(','));
    const pending=await stageBatch(emptyEvidence(),[file('payroll'),new File([[bankHeader,...rows].join('\n')],'payments.csv')],'payslips',at,()=>{});
    const doc=pending.documents.find(item=>item.payroll);
    assert.ok(doc?.payroll);
    doc.payroll.account='everyday';
    const next=confirmBatch(book,pending,'payslips',at);
    assert.equal(next.book.events.length-book.events.length,dates.length);
    assert.equal(next.evidence.links.filter(link=>link.document===doc.id).length,links);
  }
});

test('UOB deposit table requires an unambiguous issuer, account, currency and reconciled printed balances in text or OCR',async()=>{
  const rows=edit(lines,['POSB - Synthetic test statement','United Overseas Bank Limited']);
  const bank=await extractDocumentLines(rows);
  assert.equal(bank?.report?.institution,'UOB');
  assert.equal(bank?.report?.closing,'45154');
  assert.ok(bank?.report?.account.startsWith('pdf-'));
  for(const line of rows) for(const cell of line.cells) cell.confidence=96;
  assert.deepEqual((await extractScan(rows))?.rows,bank?.rows);
  assert.equal(await extractScan(edit(rows,['2.19','2.18'])),null);
  rows.unshift({...rows[0],cells:[{text:'OCBC Bank',x:10,confidence:99}]});
  assert.equal(await extractScan(rows),null);
});
