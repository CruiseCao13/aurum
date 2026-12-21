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

test('one year of overlapping native exports agrees with an independent monthly ledger in both arrival orders',async()=>{
  const {stageBatch,emptyEvidence}=await import('../src/finance/evidence.ts');
  const {confirmBatch,exceptions}=await import('../src/finance/reconciliation.ts');
  const {balancesOn,accountKey}=await import('../src/finance/journal.ts');
  const {flowValues,summarizedReport}=await import('../src/finance/report.ts');
  let book:import('../src/finance/journal.ts').Book={version:2,accounts:[],events:[]};
  let history=emptyEvidence();
  const files:File[]=[];
  for(let n=1;n<=12;n++) {
    const month=String(n).padStart(2,'0'),ref='WIRE2025'+month;
    const debit=[
      'Account Details For:,POSB Savings 000-111111-2','Currency,SGD',
      'Transaction Date,Reference,Debit Amount,Credit Amount,Transaction Ref1,Transaction Ref2,Transaction Ref3',
      '02/'+month+'/2025,SAL,,300.00,GIRO Salary,,,',
      '03/'+month+'/2025,POS,2.00,,NETS Purchase,Example,,',
      '03/'+month+'/2025,POS,2.00,,NETS Purchase,Example,,',
      '10/'+month+'/2025,FT,100.00,,FAST TRANSFER REF: '+ref+',,'
    ];
    const credit=[
      'Account details for:,OCBC 360 Account 000-111111-333',
      'Transaction date,Description,Withdrawals (SGD),Deposits (SGD)',
      '11/'+month+'/2025,FAST TRANSFER REF: '+ref+',,100.00',
      '20/'+month+'/2025,INTEREST CREDIT,,1.00'
    ];
    const monthly=[debit,credit].map(lines=>new File([lines.join('\n')],'export.csv',{type:'text/csv'}));
    if(n===1) {
      for(const file of monthly) {
        const {document}=await prepareEvidenceFile(file,date);
        book.accounts.push({id:accountKey(document!.rows![0].account),role:'asset',currency:'SGD',
          ownership:{registration:[],beneficial:'personal',scope:'included',ppm:1000000,purpose:'cash'}});
      }
    }
    for(const file of n%2?monthly:monthly.reverse()) {
      const batch='history-'+files.length;
      files.push(file);
      history=await stageBatch(history,[file],batch,date,()=>{});
      ({book,evidence:history}=confirmBatch(book,history,batch,date));
    }
    const end='2025-'+month+'-28',start='2025-'+month+'-01';
    const balances=balancesOn(book,end);
    assert.deepEqual(book.accounts.slice(0,2).map(a=>balances.get(a.id)),[19600n*BigInt(n),10100n*BigInt(n)]);
    const flows=flowValues(book.accounts,book.events.filter(event=>event.posted!>=start&&event.posted!<=end),book.events);
    const report=summarizedReport(book.accounts,balances,flows,start,end);
    const row=report.currencies[0];
    assert.deepEqual([row.income,row.expenses,row.savings,row.confirmedNet],['30100','400','29700',String(29700*n)]);
    assert.equal(exceptions(book,history).length,0);
  }
  assert.equal(history.documents.flatMap(doc=>doc.rows??[]).length,72);
  assert.equal(book.events.filter(event=>event.kind==='classify'&&event.flow).length,12);
  for(const [i,file] of files.entries()) assert.equal(await stageBatch(history,[file],'replay-'+i,date,()=>{}),history);
});

test('split transfer codes are labels but payees and conflicting identifiers still prevent auto-settlement',async()=>{
  const header=['Account Details For:,DBS Savings 000-111111-2','Currency,SGD',
    'Transaction Date,Reference,Debit Amount,Credit Amount,Transaction Ref1,Transaction Ref2,Transaction Ref3'];
  const inspect=async(details:string)=>(await read([...header,'15/01/2025,FT,50.00,,'+details].join('\n'))).document!.rows![0];
  const plain=await inspect('FAST TRANSFER,Reference: WIRE0099,');
  assert.equal(plain.transferRef,'WIRE0099');
  assert.equal(plain.counterparty,undefined);
  assert.equal((await inspect('FAST TRANSFER,Example Company,Ref: WIRE0099')).counterparty,'FAST TRANSFER');
  assert.equal((await inspect('FAST TRANSFER,Ref: WIRE0099,Ref: WIRE0088')).transferRef,undefined);
});
