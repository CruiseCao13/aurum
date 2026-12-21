import assert from 'node:assert/strict';
import {test} from 'node:test';
import {append,balancesOn,emptyBook,systemAccount,type JournalAccount,type JournalEvent} from '../src/finance/journal.ts';
import {exchange,movement,pair,securityTrade,valueOn} from '../src/finance/operations.ts';
import {cashStatement,flowValues,summarizedReport} from '../src/finance/report.ts';
import {ledgerProjection} from '../src/server/incremental.ts';
import {planTransfers} from '../src/finance/transfer-plan.ts';

function wallet(name:string,purpose='bank'):JournalAccount {
  return {id:'account/'+name,role:'asset',currency:'SGD',
    ownership:{registration:[],beneficial:'personal',scope:'included',ppm:1000000,purpose}};
}
const first=wallet('A'),second=wallet('B'),broker=wallet('broker','investment');
const head=(id:string,posted='2025-01-31')=>({id,posted,sourceKeys:['manual/'+id],recordedAt:posted+'T12:00:00Z'});
const equity=systemAccount('equity','SGD');
const opening=pair(head('start'),'opening',first,equity,200000n);

test('cross-month transfer in flight, broker funding and trades reconcile to an independent cash and wealth schedule',()=>{
  const sent=movement(head('out'),'send',first,'wire',100000n);
  const received=movement(head('in','2025-02-01'),'receive',second,'wire',100000n);
  const funding=pair(head('fund','2025-02-02'),'transfer',broker,second,80000n);
  const position={...wallet('position','investment'),security:{wallet:broker.id,symbol:'EXAMPLE'}};
  const buy=securityTrade(head('purchase','2025-02-03'),broker,position,'buy','EXAMPLE','10','50');
  const sale=securityTrade(head('sell','2025-02-04'),broker,position,'sell','EXAMPLE','2','60',10000n);
  const events=[opening,...sent.events,...received.events,funding,...buy.events,...sale.events];
  const chart=[first,second,broker,position,equity,...sent.accounts,...sale.accounts];
  const book=append(emptyBook(),chart,events);
  // Independent schedule in cents. Cash excludes unsettled transfers and shares.
  const expected=[
    ['2025-01-31','100000','200000','0'],['2025-02-01','200000','200000','0'],
    ['2025-02-02','200000','200000','0'],['2025-02-03','150000','200000','0'],
    ['2025-02-04','162000','202000','2000']
  ];
  for(const [date,cash,wealth,gain] of expected) {
    const balances=balancesOn(book,date);
    const flows=flowValues(chart,events.filter(e=>e.posted!<=date),events);
    const row=summarizedReport(chart,balances,flows,'2025-01-01',date).currencies[0];
    assert.deepEqual([row.assets,row.confirmedNet,row.income,row.expenses,row.savings,row.realized],[wealth,wealth,'0','0','0',gain]);
    assert.equal(cashStatement(chart,new Map(),balances)[0].closing,cash);
    assert.equal(valueOn(book,date,'SGD',{quote:()=>undefined}).total,BigInt(wealth));
  }
  assert.equal(ledgerProjection(book,events).months.size,0);
});

test('a balanced exchange journal still has to agree with the actual execution and both legs',()=>{
  const debit=movement(head('out'),'send',first,'wire',10000n);
  const converted=exchange(head('change'),'wire','SGD','CNY',10000n,52000n,'5.20','bank');
  const base=append(emptyBook(),[first,equity,...debit.accounts,...converted.accounts],[opening,...debit.events]);
  const original=converted.events[0];
  assert.doesNotThrow(()=>append(base,[],[original]));
  for(const fx of [{...original.fx!,rate:'5.21'},{...original.fx!,received:'52520',rate:'5.252'},{...original.fx!,source:' '}])
    assert.throws(()=>append(base,[],[{...original,fx}]),/invalidExchange/);
  const mismatch:JournalEvent={...original,flow:'other-wire'};
  assert.throws(()=>append(base,[],[mismatch]),/invalidExchange/);
});

test('a reference alone never settles an archived, joint or unverified owner account',()=>{
  const rows=['A','B'].map((account,i)=>({row:{account,posted:'2025-02-03',amount:i?'100':'-100',institution:'DBS',reference:'id'+i,
    currency:'SGD' as const,description:'Transfer',type:'transfer' as const,transferRef:'WIRE-001'}}));
  const plans=(to:JournalAccount)=>planTransfers(rows,{version:2,accounts:[first,to],events:[]});
  assert.equal(plans(second).length,1);
  for(const beneficial of ['unknown','joint','custodial'] as const)
    assert.equal(plans({...second,ownership:{...second.ownership!,beneficial}}).length,0);
  assert.equal(plans({...second,profile:{kind:'bank',archived:true}}).length,0);
});
