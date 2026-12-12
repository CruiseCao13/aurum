import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {rowLocator,emptyEvidence,prepareEvidenceFile} from '../src/finance/evidence.ts';
import {payrollReport} from '../src/finance/payroll-report.ts';
import {pdfLines} from '../src/finance/documents/pdf-text.ts';
import {extractDocumentLines} from '../src/finance/documents/index.ts';

const at='2026-11-27T00:00:00Z';
const sample=(name:string)=>new File([readFileSync('tests/fixtures/autofill/'+name+'.pdf')],name+'.pdf');
async function scenario() {
  const evidence=emptyEvidence();
  const {document:bank}=await prepareEvidenceFile(sample('bank'),at);
  const {document:pay}=await prepareEvidenceFile(sample('payroll'),at);
  assert.ok(bank?.rows&&pay?.payroll);
  const alias={...pay,id:'f'.repeat(64)};
  evidence.documents.push(bank,pay,alias);
  evidence.batches.push({id:'one',at,documents:evidence.documents.map(doc=>doc.id),status:'confirmed',events:['salary']});
  evidence.links.push({event:'salary',document:bank.id,locator:rowLocator(bank.rows[2],2)},
    ...[pay,alias].map(doc=>({event:'salary',document:doc.id,locator:'P1'})));
  return evidence;
}
test('monthly, quarterly and annual salary reports use one credited payment, preserving prior work months',async()=>{
  const evidence=await scenario();
  for(const [from,to] of [['2026-10-01','2026-10-31'],['2026-10-01','2026-12-31'],['2026-01-01','2026-12-31']]) {
    const [row]=payrollReport(evidence,from,to);
    assert.equal(row.payments,1);
    assert.deepEqual([row.totals.gross,row.totals.net,row.totals.split,row.totals.deductions],['39221','37421','4346','1800']);
    assert.deepEqual(row.months.map(item=>[item.month,item.overtime,item.hours]),[['2026-09','4875','3.25'],['2026-10','0','0']]);
  }
  assert.deepEqual(payrollReport(evidence,'2026-09-01','2026-09-30'),[]);
  evidence.batches[0].status='reversed';
  assert.deepEqual(payrollReport(evidence,'2026-01-01','2026-12-31'),[]);
});

test('inconsistent or unlinked payslips never add an unverified breakdown',async()=>{
  const evidence=await scenario();
  const alternate=structuredClone(evidence.documents[2]);
  alternate.payroll!.slip.lines[0].type='arrears';
  evidence.documents[2]=alternate;
  const [conflicting]=payrollReport(evidence,'2026-10-01','2026-10-31');
  assert.deepEqual([conflicting.payments,conflicting.conflicts,conflicting.totals.net],[0,1,'0']);
  evidence.links=[];
  const [pending]=payrollReport(evidence,'2026-10-01','2026-10-31');
  assert.deepEqual([pending.payments,pending.unmatched,pending.totals.net],[0,2,'0']);
});

test('additional compact SMRT labels preserve pay categories and fail closed on unknown deductions',async()=>{
  for(const [label,type] of [['AWS','thirteenth'],['VB','bonus'],['Variable Bonus (VB)','bonus'],['Salary Arrears','arrears'],['Meal Allowance','allowance']]) {
    const lines=await pdfLines(await sample('payroll').arrayBuffer());
    lines.flatMap(row=>row.cells).find(cell=>cell.text==='Basic Salary')!.text=label;
    const doc=await extractDocumentLines(lines,'a'.repeat(64));
    assert.equal(doc?.payroll?.slip.lines[0].type,type);
  }
});
