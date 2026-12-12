import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {bankExport,bindBankExport} from '../src/finance/documents/bank-csv.ts';
import {prepareEvidenceFile,bankSource} from '../src/finance/evidence.ts';

const date='2026-11-18T03:00:00Z';
const sample=(name:string)=>readFileSync('tests/fixtures/monthly/'+name+'.csv','utf8');
const read=(text:string)=>prepareEvidenceFile(new File([text],'export.csv'),date);

test('POSB and DBS exports preserve repeated transaction codes and require an account when currency is missing',async()=>{
  const {currencySource,document}=await read('\uFEFF'+sample('posb'));
  assert.ok(currencySource&&document);
  assert.equal(document.status,'unsupported');
  assert.equal(document.rows,undefined);
  const bound=bindBankExport(document,currencySource,'SGD');
  assert.equal(bound.report,undefined);
  assert.equal(new Set(bound.rows!.map(bankSource)).size,3);
  assert.deepEqual(bound.rows!.map(row=>[row.posted,row.type,row.amount]),[
    ['2026-10-03','expense','-1243'],['2026-10-03','expense','-1243'],['2026-10-22','salary','37421']]);
  assert.doesNotMatch(JSON.stringify(bound),/000-111111-2/);
  const dbs=await read('Currency:,SGD\n'+sample('posb').replace('POSB','DBS'));
  assert.equal(dbs.document?.rows?.[0].account,bound.rows![0].account);
  assert.equal(dbs.document?.rows?.[0].institution,'DBS');
});

test('OCBC statement joins continuations and preserves dates, decimal precision and printed currency',async()=>{
  const {document}=await read(sample('ocbc'));
  assert.deepEqual(document?.rows?.map(row=>[row.value,row.type,row.amount,row.currency]),[
    ['2026-10-22','salary','137421','SGD'],['2026-10-29','expense','-1870','SGD'],['2026-10-31','interest','219','SGD']]);
  assert.equal(document?.rows?.[0].counterparty,'TEST SERVICES');
  assert.doesNotMatch(JSON.stringify(document),/5555555555555555/);
  const withBalance=sample('ocbc').replace('Deposits (SGD)','Deposits (SGD),Balance (SGD)')
    .replace(',,2.19',',,2.19,1357.70').replace('18.70,','18.70,,1355.51').replace('"1,374.21"','"1,374.21",1374.21');
  assert.equal((await read(withBalance)).document?.rows?.[2].observedBalance,'135770');
  await assert.rejects(read(withBalance.replace('1357.70','1357.71')));
});

test('ambiguous, multi-account and partial data stay outside automatic posting',async()=>{
  for(const [key,replacement] of [['(SGD)','(USD)'],['18.70,','18.70,2.00'],['31/10','32/10'],
    ['INTEREST CREDIT,,2.19','INTEREST CREDIT,,'],['360 Account','Unrelated'],['Available Balance','Account details for:']]) {
    const bad=sample('ocbc').replace(key,replacement);
    await assert.rejects(read(bad));
    const parsed=await prepareEvidenceFile(new File([bad],'export.csv'),date,undefined,undefined,undefined,undefined,()=>{});
    assert.equal(parsed.document?.status,'unsupported');
    assert.equal(parsed.document?.rows,undefined);
  }
  assert.equal(await bankExport('day,amount\n1.1.26,32','a'.repeat(64)),undefined);
});
