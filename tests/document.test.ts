import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyEvidence,rowLocator,stageBatch} from '../src/finance/evidence.ts';
import {payrollTotals} from '../src/finance/payroll.ts';

export const at = '2026-12-01T08:00:00+08:00';
export const file = (name:string,alias=name) => new File([readFileSync(new URL('./fixtures/round4/'+name,import.meta.url))],alias);

test('born-digital POSB PDF keeps exact rows, original references, banking dates, balances and page locators', async () => {
  const evidence = await stageBatch(emptyEvidence(),[file('posb-monthly.pdf'),file('posb-monthly.pdf','renamed.pdf')],'pdf',at,() => {});
  assert.equal(evidence.documents.length,1);
  const doc = evidence.documents[0];
  assert.equal(doc.status,'parsed');
  assert.deepEqual(doc.rows?.map((row,index) => [row.reference,row.amount,row.balance,rowLocator(row,index)]),[
    ['SYN-PUR-1','-1243','118757','P1:R1'],['SYN-PUR-2','-1243','117514','P1:R2'],
    ['SYN-SMRT-7','37421','154935','P1:R3'],['SYN-INT-01','219','155154','P2:R1']
  ]);
  assert.deepEqual(doc.rows?.[0].activity,{date:'2026-10-30'});
  assert.equal(doc.rows?.[0].posted,'2026-11-02');
  assert.equal(doc.rows?.[0].value,'2026-11-02');
  assert.equal(doc.rows?.[2].value,undefined);
  assert.deepEqual(doc.statementCheck,{discrepancy:'0',mismatch:[]});
});

test('DBS preserves an unexplained statement difference and running balance anomaly', async () => {
  const evidence = await stageBatch(emptyEvidence(),[file('dbs-difference.pdf')],'dbs',at,() => {});
  assert.deepEqual(evidence.documents[0]?.statementCheck,{discrepancy:'1',mismatch:['P2:R1','closing']});
  assert.equal(evidence.documents[0]?.report?.institution,'DBS');
});

test('OCBC reports original balances independently and SMRT preserves arrears and work months', async () => {
  const state = await stageBatch(emptyEvidence(),[file('ocbc-wealth.pdf'),file('smrt-payslip.pdf')],'providers',at,() => {});
  assert.deepEqual(state.documents[0]?.wealth?.positions.map(item => [item.currency,item.balance,item.locator]),[
    ['SGD','82011','P1:R1'],['SGD','852234','P1:R2'],['USD','19002','P1:R3']
  ]);
  const slip=state.documents[1]?.payroll?.slip;
  assert.ok(slip);
  assert.deepEqual(slip.lines.map(line => line.type),['base','overtime','arrears','deduction']);
  assert.equal(payrollTotals(slip).net,37421n);
  assert.deepEqual([...payrollTotals(slip).workMonths],[['2026-10',28200n],['2026-08',4875n],['2026-09',4346n]]);
});
