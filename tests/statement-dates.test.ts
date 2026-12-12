import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {extractDocumentLines} from '../src/finance/documents/index.ts';
import {pdfLines,type TextLine} from '../src/finance/documents/pdf-text.ts';
import {prepareEvidenceFile} from '../src/finance/evidence.ts';
import {cleanStatement} from '../src/finance/history.ts';
import {pdfStructure,redactImport,type ImportTrace} from '../src/finance/import-diagnostics.ts';

const sample=(name:string)=>new File([readFileSync('tests/fixtures/dbs-recovery/'+name+'.pdf')],'test.pdf');
const at='2025-01-01T00:00:00Z';

test('leading prior cut-off activity retains its year without inventing a booking date',async()=>{
  const {document}=await prepareEvidenceFile(sample('cutoff'),at);
  assert.ok(document&&cleanStatement(document));
  const first=document.rows![0];
  assert.equal(first.activity?.date,'2023-12-31');
  assert.equal(first.booking,undefined);
  assert.equal(first.allocation,'period-start');
  assert.equal(first.posted,'2024-01-01');
  assert.equal(document.rows![1].allocation,undefined);
  const lines=await pdfLines(await sample('cutoff').arrayBuffer());
  lines[0].cells[0].text='Statement Period: 20 Dec 2023 – 19 Jan 2024';
  const explicit=await extractDocumentLines(lines);
  assert.equal(explicit?.rows?.[0].posted,'2023-12-31');
  assert.equal(explicit?.rows?.[0].allocation,undefined);
  lines[0].cells[0].text='As at 31 Jan 2024';
  lines[4].cells[0].text='30 Dec';
  await assert.rejects(extractDocumentLines(lines),/invalidDocumentDate/);
  lines[4].cells[0].text='07 Jan';
  await assert.rejects(extractDocumentLines(lines),/invalidStatementBookingDate/);
});

test('invalid dates preserve preview only, with a narrow correction and fresh reconciliation',async()=>{
  const trace:ImportTrace={};
  const draft=await prepareEvidenceFile(sample('bad-date'),at,undefined,undefined,undefined,trace,()=>{});
  assert.equal(draft.document?.status,'unsupported');
  assert.equal(draft.document?.rows,undefined);
  assert.equal(draft.dateReview?.preview.length,2);
  assert.equal(draft.reason,'period');
  const report=await redactImport(trace,['read','pdf','parse']);
  assert.deepEqual(report.dateIssues,[{page:1,line:5,code:'invalidDocumentDate',field:'date'}]);
  assert.doesNotMatch(JSON.stringify(report),/EXAMPLE STORE|Salary|TEST-403|167\.70|32 Jan|12\.30/);
  await assert.rejects(draft.retryDates!(['2024-01-10']));
  await assert.rejects(draft.retryDates!(['2023-12-29']));
  const corrected=await draft.retryDates!(['2024-01-03']);
  assert.ok(cleanStatement(corrected));
  assert.equal(corrected.rows!.length,3);
  assert.equal(corrected.rows![0].dateFix,'date');
  assert.equal(corrected.rows![0].posted,'2024-01-03');
  assert.equal(corrected.rows![0].description,'Point-of-Sale Transaction EXAMPLE STORE');
  const layout=pdfStructure(Array.from({length:701},(_,i)=>({page:1+Math.floor(i/70),y:7,cells:[{x:10,text:'EXAMPLE STORE'}]})));
  assert.equal(layout.length,701);
  assert.equal(layout.at(-1)![0],11);
});

function wealth() {
  const entries=[
    ['OCBC Bank'],['For the period of 14 December 2024 – 13 January 2025'],['Transaction activity — deposits'],
    ['Value','Description','Withdrawal','Deposit','Balance'],['date','','SGD','SGD','SGD'],
    ['EXAMPLE SAVINGS ACCOUNT: 000000000'],['','Opening balance','','','120.00'],
    ['27 Dec','PAYMENT/TRANSFER','40.00'],['','TO TEST'],
    ['03 Jan','BONUS INTEREST','','0.50'],['','Total withdrawal / deposits','40.00','0.50'],
    ['','Total interest paid this month','','0.50'],['','Ending balance','','','80.50'],
    ['','Average balance','','','105.00']
  ];
  return entries.map((entry,i):TextLine=>({page:1,y:720-i*12,cells:entry.flatMap((text,j)=>text?
    [{x:[40,95,350,440,i===12?508:525][j],text}]:[])}));
}
test('OCBC split value header, explicit period and independent totals exclude non-cash summaries',async()=>{
  const parsed=await extractDocumentLines(wealth());
  assert.equal(parsed?.statementCheck?.discrepancy,'0');
  assert.deepEqual(parsed?.statementCheck?.mismatch,[]);
  assert.deepEqual(parsed?.rows?.map(r=>[r.value,r.amount,r.type]),[['2024-12-27','-4000','transfer'],['2025-01-03','50','interest']]);
  assert.doesNotMatch(JSON.stringify(parsed),/000000000/);
  const units=wealth();units[4].cells[1].text='USD';
  await assert.rejects(extractDocumentLines(units),/Currency/);
  const wrong=wealth();wrong[10].cells[1].text='40.01';
  assert.deepEqual((await extractDocumentLines(wrong))?.statementCheck?.mismatch,['printed-totals-P1']);
  await assert.rejects(extractDocumentLines(wealth().filter((_,i)=>i!==10)));
});

test('a separate reference line supports matching only when unambiguous',async()=>{
  const lines=wealth();
  lines[8].cells[0].text='Transfer Ref: TEST-ABC123';
  assert.equal((await extractDocumentLines(lines))?.rows?.[0].transferRef,'TEST-ABC123');
  lines[8].cells[0].text+=' Reference: TEST-ABC124';
  assert.equal((await extractDocumentLines(lines))?.rows?.[0].transferRef,undefined);
});

test('a missing interval is independent of balance equality and overlapping dates',async()=>{
  const {statementBoundary}=await import('../src/finance/history.ts');
  const prior={from:'2023-12-01',to:'2023-12-31',opening:'1',closing:'300'};
  const current={from:'2024-02-01',to:'2024-02-29',opening:'300',closing:'250'};
  assert.deepEqual(statementBoundary(current,[prior]),{kind:'gap',from:'2024-01-01',to:'2024-01-31',difference:0n});
  assert.equal(statementBoundary(current,[current])?.kind,'overlap');
  assert.equal(statementBoundary({...current,from:'2024-01-01'},[prior]),undefined);
  assert.deepEqual(statementBoundary({...current,from:'2024-01-01',opening:'301'},[prior]),{kind:'balance',difference:1n});
});

test('merchant overrides are restricted to expenses on the same source and currency',async()=>{
  const {classifyPurchases}=await import('../src/finance/purchase-rules.ts');
  const {document}=await prepareEvidenceFile(sample('cutoff'),at);
  const saved=classifyPurchases(document!,[],[{index:0,category:'education'}]);
  assert.equal(saved.rows![0].category,'education');
  assert.throws(()=>classifyPurchases(document!,[],[{index:1,category:'education'}]));
  const next=structuredClone(document!);
  next.rows![0].description+=' SGP 01JAN';
  assert.equal(classifyPurchases(next,saved.rows!).rows![0].category,'education');
  next.rows![0].sourceAccount='separate';
  assert.equal(classifyPurchases(next,saved.rows!).rows![0].category,undefined);
  next.rows![0].sourceAccount=undefined;
  next.rows![0].currency='USD';
  assert.equal(classifyPurchases(next,saved.rows!).rows![0].category,undefined);
});

test('card date cleanup retains branch digits and never categorizes ambiguous transfers',async()=>{
  const {merchantName,merchantCategory}=await import('../src/finance/documents/bank-common.ts');
  const {document}=await prepareEvidenceFile(sample('cutoff'),at);
  const row=document!.rows![0];
  const description='Debit Card Transaction SAMPLE RESTAURANT 09 SGP 03FEB';
  assert.equal(merchantName(description),'SAMPLE RESTAURANT 09');
  assert.equal(merchantCategory({...row,description}),'dining');
  assert.equal(merchantCategory({...row,type:'transfer',description}),undefined);
});

test('device-only verification reports the same safe date locator without a manual mapper',async()=>{
  const trace:ImportTrace={};
  const result=await prepareEvidenceFile(sample('bad-date'),at,undefined,undefined,undefined,trace);
  assert.equal(result.document?.status,'unsupported');
  assert.equal(trace.dateIssues?.[0].line,5);
  assert.equal(trace.dateRule,'invalidDocumentDate');
});
