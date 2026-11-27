import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {brokeragePerformance,indicatedHoldingValue,type BrokerPerformance} from '../src/finance/broker.ts';
import {stageBatch,emptyEvidence,validateEvidence} from '../src/finance/evidence.ts';
import {emptyBook} from '../src/finance/journal.ts';
import {confirmBatch} from '../src/finance/reconciliation.ts';
import {bankStatement} from '../src/finance/documents/bank.ts';

test('both synthetic PDF variants preserve fills and use statement-date holdings for exact FIFO',async()=>{
  const files=['tiger','moomoo'].map(name=>new File([readFileSync(new URL('./fixtures/round8/'+name+'-sample.pdf',import.meta.url))],name+'.pdf'));
  const at='2026-11-27T12:00:00.000Z';
  const pending=await stageBatch(emptyEvidence(),files,'broker-fixture',at,()=>{});
  assert.equal(pending.documents.length,2);
  assert.equal(pending.documents[0].brokerage?.fills[0].reference,'T-QA-001');
  assert.deepEqual(pending.documents[1].brokerage?.fills[0].activity,{date:'2026-11-05',instant:'2026-11-05T12:30:09-05:00',zone:'America/New_York'});
  assert.equal(brokeragePerformance(pending,'2026-11-01','2026-11-27').length,0);
  const {book,evidence}=confirmBatch(emptyBook(),pending,'broker-fixture',at);
  assert.equal(book.events.length,0);
  assert.equal(validateEvidence(evidence,book).documents.length,2);
  const result=brokeragePerformance(evidence,'2026-11-01','2026-11-27');
  assert.deepEqual(result.map(({broker,cost,realized,unrealized})=>[broker,cost,realized,unrealized]),
    [['Tiger','60120','9820','20880'],['Moomoo','4100','0','400']]);
  assert.equal(brokeragePerformance(evidence,'2026-11-01','2026-11-28')[0].unrealized,null);
  assert.equal(brokeragePerformance(evidence,'2026-10-01','2026-11-27')[0].realized,null);
  const proof=evidence.documents[0].brokerage!;
  proof.positions[0].opening='2';
  assert.equal(brokeragePerformance(evidence,'2026-11-01','2026-11-27')[0].realized,null);
});

test('bank tables preserve explicit activity and booking times and leave date-only cells unchanged',()=>{
  const values=['2026-10-31 23:58:02+08:00','2026-11-01 12:03:11+08:00','2026/11/02','B-QA-1',
    'INTERNAL TRANSFER TO reserve REF qa-1','1.25','','8.75'];
  const line=(cells:string[],y:number)=>({page:1,y,cells:cells.map((text,index)=>({x:24+index*170,text}))});
  const lines=[
    'POSB Statement of Account','Account ID: fake','Time Zone: Asia/Singapore','Currency: SGD',
    'Statement Period: 01 Nov 2026 to 30 Nov 2026','Balance Brought Forward: 10.00',
  ].map((item,index)=>line([item],500-index*10));
  lines.push(line(['Transaction Date','Posting Date','Value Date','Transaction Reference','Description',
    'Withdrawal','Deposit','Balance'],390),line(values,375),line(['Balance Carried Forward: 8.75'],360));
  const extracted=bankStatement(lines);
  assert.deepEqual(extracted.rows?.[0].activity,{date:'2026-10-31',instant:'2026-10-31T23:58:02+08:00',zone:'Asia/Singapore'});
  assert.equal(extracted.rows?.[0].booking?.date,'2026-11-01');
  assert.equal(extracted.rows?.[0].value,'2026-11-02');
  assert.equal(extracted.rows?.[0].type,'transfer');
  assert.equal(extracted.rows?.[0].transferRef,'qa-1');
  assert.deepEqual(extracted.statementCheck,{discrepancy:'0',mismatch:[]});
  values[0]='2026-10-31 23:58:02+09:00';
  lines[7]=line(values,375);
  assert.throws(()=>bankStatement(lines),/inconsistentDocumentTimeZone/);
});

test('indicative valuations use exact quantities and exclude stale, mismatched and contradictory sources',()=>{
  const holding:BrokerPerformance={broker:'Tiger',account:'synthetic',symbol:'US.AAPL',currency:'USD',asOf:'2026-11-25',quantity:'1.005',
    status:'verified',source:'synthetic',marketValue:'101',cost:'95',realized:'0',unrealized:'6'};
  const time='2026-11-26T15:35:00Z';
  const quote={symbol:'US.AAPL',currency:'USD',price:'1',date:'2026-11-26',time,freshness:'delayed'};
  const now=Date.parse(time)+900_000;
  assert.equal(indicatedHoldingValue(holding,quote,now),101n);
  assert.equal(indicatedHoldingValue(holding,{...quote,price:'1.99999999999999'},now),201n);
  assert.equal(indicatedHoldingValue(holding,quote,now+900_001),null);
  assert.equal(indicatedHoldingValue(holding,{...quote,freshness:'stale'},now),null);
  assert.equal(indicatedHoldingValue(holding,{...quote,currency:'HKD'},now),null);
  assert.equal(indicatedHoldingValue(holding,{...quote,symbol:'US.MSFT'},now),null);
  assert.equal(indicatedHoldingValue(holding,{...quote,date:holding.asOf},now),null);
  assert.equal(indicatedHoldingValue({...holding,status:'conflicting_statements'},quote,now),null);
  assert.equal(indicatedHoldingValue({...holding,quantity:'0'},quote,now),null);
});
