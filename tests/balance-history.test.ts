import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountHistory,defaultPeriod,entryBalances,preferredBalance,trendWindow,type ChartHistory} from '../src/finance/balance-history.ts';
import type {JournalAccount} from '../src/finance/journal.ts';

const bank:JournalAccount={id:'account/example',role:'asset',currency:'SGD',profile:{kind:'bank'},
  ownership:{beneficial:'personal',registration:[],scope:'included',ppm:1000000,purpose:'bank'}};
const entry=(day:string,units:string)=>({account:bank.id,day,units});
const today='2026-04-10';

test('statement balances include opening and closing days and leave missing periods blank',()=>{
  const confirmed=[{from:'2025-12-31',to:'2026-01-31'},{from:'2026-03-01',to:'2026-03-31'}];
  const line=accountHistory(bank,[entry('2026-01-06','205'),entry('2026-03-09','-105')],today,confirmed)!;
  assert.deepEqual(line.points,[
    {date:'2025-12-31',balance:'0'},{date:'2026-01-06',balance:'205'},
    {date:'2026-01-31',balance:'205'},{date:'2026-02-01',balance:null},
    {date:'2026-03-01',balance:'205'},{date:'2026-03-09',balance:'100'},{date:'2026-03-31',balance:'100'}
  ]);
  assert.equal(accountHistory(bank,[],today,[]),undefined);
  assert.equal(accountHistory(bank,[entry('','500')],today,confirmed),undefined);
  assert.equal(accountHistory({...bank,ownership:{...bank.ownership!,scope:'excluded'}},[entry(today,'1')],today),undefined);
  assert.equal(accountHistory({...bank,role:'liability'},[entry(today,'1')],today),undefined);
});

test('choose an informative native balance when net is missing, never substitute it for a net point',()=>{
  const line=accountHistory(bank,[entry('2025-11-12','9007199254740993000'),entry('2025-11-13','2')],today)!;
  const history:ChartHistory={from:'2025-11-12',to:today,points:[{date:'2025-11-12',net:'20'},{date:'2025-11-13',net:null}],balances:[line]};
  assert.equal(preferredBalance(history,'USD')?.currency,'SGD');
  assert.equal(line.points[1].balance,'9007199254740993002');
  assert.equal(history.points[1].net,null);
  history.points[1].net='80';
  assert.equal(preferredBalance(history,'SGD'),undefined);
  assert.equal(defaultPeriod(history),'ALL');
  assert.deepEqual(trendWindow(history,'1M').points,[{date:'2026-03-10',net:'80'}]);
  history.points.push({date:'2026-04-09',net:'45'});
  assert.equal(defaultPeriod(history),'1M');
  assert.equal(trendWindow(history,'1M').points.length,2);
});

test('multiple same-day entries must reproduce the closing balance to produce a sequence',()=>{
  const line=accountHistory(bank,[entry(today,'150')],today)!;
  assert.deepEqual(entryBalances(line,[entry(today,'200'),entry(today,'-50')]),['200','150']);
  assert.equal(entryBalances(line,[entry(today,'150')]),undefined);
  assert.equal(entryBalances(line,[entry(today,'200'),entry(today,'-51')]),undefined);
  assert.equal(entryBalances(line,[entry('','200'),entry(today,'-50')]),undefined);
});

test('entries after the last statement are marked as ledger-only and leave intervening days unknown',()=>{
  const confirmed=[{from:'2026-01-01',to:'2026-01-31'}];
  const line=accountHistory(bank,[entry('2026-01-09','100'),entry('2026-03-12','20'),entry('2026-04-10','-10')],today,confirmed)!;
  assert.equal(line.lastStatementEnd,'2026-01-31');
  assert.deepEqual(line.points.slice(-5),[
    {date:'2026-01-31',balance:'100'},{date:'2026-02-01',balance:null},
    {date:'2026-03-12',balance:'120'},{date:'2026-03-13',balance:null},{date:'2026-04-10',balance:'110'}
  ]);
});
