import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {prepareEvidenceFile} from '../src/finance/evidence.ts';
import {cleanStatement} from '../src/finance/history.ts';
import {pdfLines} from '../src/finance/documents/pdf-text.ts';
import {extractDocumentLines,suggestDbsTable} from '../src/finance/documents/index.ts';
import {redactImport,type ImportTrace} from '../src/finance/import-diagnostics.ts';

const file=(name:string)=>new File([readFileSync('tests/fixtures/dbs-recovery/'+name+'.pdf')],name+'.pdf');
const at='2026-12-01T03:00:00Z';
const read=(name:string,trace?:ImportTrace)=>prepareEvidenceFile(file(name),at,undefined,undefined,undefined,trace,()=>{});

test('a cover page and joined deposit columns retain the two separate debits and reconcile the printed totals',async()=>{
  for(const name of ['late-issuer','joined-columns']) {
    const {document:doc}=await read(name);
    assert.ok(doc&&cleanStatement(doc));
    assert.deepEqual([doc.report?.institution,doc.report?.from,doc.report?.to,doc.report?.opening,doc.report?.closing],
      ['POSB','2026-11-01','2026-11-30','10000','22300']);
    assert.deepEqual(doc.rows?.map(row=>[row.posted,row.amount,row.observedBalance,row.location?.page]),[
      ['2026-11-02','-1200','8800',2],['2026-11-02','-1200','7600',2],['2026-11-19','14700','22300',2]]);
    assert.doesNotMatch(JSON.stringify(doc),/TEST-521-99/);
  }
});

test('a logo-only deposit table is a separate suggestion, never an automatically staged document',async()=>{
  const trace:ImportTrace={};
  const {document,bankCandidate}=await read('logo-only',trace);
  assert.equal(document?.status,'unsupported');
  assert.equal(document?.rows,undefined);
  assert.equal(bankCandidate?.report?.institution,'DBS/POSB');
  assert.equal(bankCandidate?.report?.account,(await read('late-issuer')).document?.report?.account);
  assert.ok(bankCandidate&&cleanStatement(bankCandidate));
  assert.equal(trace.pages,2);
  const report=await redactImport(trace,['read','pdf','parse']);
  assert.doesNotMatch(JSON.stringify(report),/TEST-521-99|logo-only|223\.00|SALARY|02\/11\/2026/);
  const rows=await pdfLines(await file('logo-only').arrayBuffer());
  for(const [before,after] of [['Savings Account','UOB Savings Account'],['88.00','88.01'],['88.00',''],
    ['Account No. TEST-521-99',''],['24.00','24.01'],['30 November','29 November'],['Balance (SGD)','Balance']]) {
    const altered=structuredClone(rows);
    const cell=altered.flatMap(row=>row.cells).find(c=>c.text.includes(before))!;
    cell.text=cell.text.replace(before,after);
    assert.equal(await suggestDbsTable(altered),undefined,before);
  }
});

test('joined output cannot cover up an extra amount, missing balance, conflicting sign or false total',async()=>{
  const lines=await pdfLines(await file('joined-columns').arrayBuffer());
  for(const [before,after] of [['88.00','88.01'],['12.00 88.00','12.00'],['12.00 88.00','1.23 12.00 88.00']]) {
    const changed=structuredClone(lines);
    const cell=changed.flatMap(row=>row.cells).find(c=>c.text.includes(before))!;
    cell.text=cell.text.replace(before,after);
    await assert.rejects(extractDocumentLines(changed));
  }
  for(const [before,after] of [['147.00 223.00','147.00 DR 223.00'],['24.00','25.00']]) {
    const changed=structuredClone(lines);
    const cell=changed.flatMap(row=>row.cells).find(c=>c.text.includes(before))!;
    cell.text=cell.text.replace(before,after);
    const result=await extractDocumentLines(changed);
    assert.ok(result?.statementCheck?.mismatch.length);
  }
});

test('a user-requested raster pass is confined to unreadable layouts and never overrides a valid text table',async()=>{
  let scans=0;
  const scan=async()=>{scans++;return {text:'test image',pages:2,lines:[]};};
  const retry=(name:string)=>prepareEvidenceFile(file(name),at,undefined,undefined,scan,undefined,()=>{},undefined,true);
  assert.equal((await retry('late-issuer')).scan,undefined);
  assert.equal((await retry('logo-only')).scan?.status,'read');
  assert.equal(scans,1);
});
