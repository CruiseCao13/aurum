import assert from 'node:assert/strict';
import {test} from 'node:test';
import {emptyEvidence,type BankRow} from '../src/finance/evidence.ts';
import {accountKey,append,balancesOn,emptyBook,systemAccount,type JournalAccount} from '../src/finance/journal.ts';
import {pair} from '../src/finance/operations.ts';
import {confirmBatch} from '../src/finance/reconciliation.ts';
import {changeTransfer,reviewableTransfers} from '../src/finance/transfer-review.ts';

test('correcting a cross-year FX match rewinds its original dates and validates explicit rates on rematch',()=>{
  const at='2026-01-31T02:00:00Z';
  const wallet=(id:string,currency:JournalAccount['currency']):JournalAccount=>({id:accountKey(id),role:'asset',currency,
    ownership:{registration:[],beneficial:'personal',ppm:1_000_000,scope:'included',purpose:'cash'}});
  const cash=wallet('cash','SGD'),right=wallet('right','CNY'),wrong=wallet('wrong','CNY'),different=wallet('different','CNY');
  const equity=systemAccount('equity','SGD');
  let book=append(emptyBook(),[cash,right,wrong,different,equity],[
    pair({id:'prior-savings',posted:'2025-12-01',recordedAt:at,sourceKeys:[]},'opening',cash,equity,20000n)
  ]);
  let evidence=emptyEvidence();
  const rows:BankRow[]=[
    {institution:'POSB',account:'cash',reference:'send',posted:'2025-12-31',currency:'SGD',amount:'-10000',type:'transfer',
      description:'Synthetic transfer',transferRef:'MATCH-001',counterparty:'wrong',fx:{rate:'5.2',source:'synthetic instruction'}},
    {institution:'OCBC',account:'wrong',reference:'receipt-a',posted:'2026-01-02',currency:'CNY',amount:'52000',type:'transfer',
      description:'Observed wrong receipt',transferRef:'MATCH-001',counterparty:'cash'},
    {institution:'OCBC',account:'right',reference:'receipt-b',posted:'2026-01-03',currency:'CNY',amount:'52000',type:'transfer',
      description:'Observed right receipt'},
    {institution:'OCBC',account:'different',reference:'receipt-c',posted:'2026-01-03',currency:'CNY',amount:'52500',type:'transfer',
      description:'Different converted amount'}
  ];
  for(const [index,row] of rows.entries()) {
    const id=String(index+1).repeat(64),batch='synthetic-'+index;
    evidence={...evidence,documents:[...evidence.documents,{id,name:batch+'.csv',format:'csv',parser:'aurum-bank-v1',status:'parsed',
      importedAt:at,rows:[row]}],batches:[...evidence.batches,{id:batch,at,documents:[id],status:'pending',events:[]}]};
    ({book,evidence}=confirmBatch(book,evidence,batch,at));
  }
  const movementBalances=(input:typeof book,date:string)=>[cash,right,wrong,different].map(wallet=>balancesOn(input,date).get(wallet.id));
  const dates=['2025-12-31','2026-01-02','2026-01-03'];
  const baseline=dates.map(date=>movementBalances(book,date));
  const flow=reviewableTransfers(book,evidence).matched[0];
  const historicalExchange=book.events.find(event=>event.flow===flow.id&&event.kind==='exchange')!;
  ({book,evidence}=changeTransfer(book,evidence,{action:'unmatch-transfer',flow:flow.id},'correction',at));
  assert.ok(book.events.some(event=>event.reverses===historicalExchange.id&&event.posted==='2025-12-31'));
  assert.deepEqual(dates.map(date=>movementBalances(book,date)),baseline);
  const pending=reviewableTransfers(book,evidence).pending;
  const key=(account:string)=>pending.find(row=>row.account===account)!.key;
  assert.throws(()=>changeTransfer(book,evidence,{action:'rematch-transfer',keys:[key('cash'),key('different')]},'rejected',at));
  ({book,evidence}=changeTransfer(book,evidence,{action:'rematch-transfer',keys:[key('cash'),key('right')]},'verified-rematch',at));
  assert.ok(book.events.some(event=>event.flow==='verified-rematch'&&event.kind==='exchange'&&event.posted==='2025-12-31'));
  assert.deepEqual(dates.map(date=>movementBalances(book,date)),baseline);
  assert.deepEqual(reviewableTransfers(book,evidence).matched[0].rows.map(row=>row.account),['cash','right']);
  assert.deepEqual(append(emptyBook(),book.accounts,book.events).events,book.events);
});

test('only a unique named broker transfer can settle automatically without a reference',async()=>{
  const {transferPairs}=await import('../src/finance/transfer-plan.ts');
  const at='2026-11-01T01:00:00Z';
  const wallet=(id:string,kind:'bank'|'investment'):JournalAccount=>({id:accountKey(id),role:'asset',currency:'SGD',profile:{kind},
    ownership:{registration:[],beneficial:'personal',ppm:1000000,scope:'included',purpose:kind}});
  const cash=wallet('cash','bank'),broker=wallet('invest','investment');
  const base=append(emptyBook(),[cash,broker],[]);
  const bank:BankRow={account:'cash',posted:'2026-10-12',currency:'SGD',reference:'OUT',institution:'DBS',amount:'-30000',
    type:'transfer',description:'FAST TRANSFER TO TIGER BROKERS'};
  const receipt:BankRow={account:'invest',posted:'2026-10-13',currency:'SGD',reference:'IN',institution:'Tiger',amount:'30000',
    type:'transfer',description:'Cash Deposit'};
  const candidates=(...rows:BankRow[])=>transferPairs(rows.map(row=>({row})),base);
  assert.equal(candidates(bank,receipt)[0].namedBroker,true);
  assert.equal(candidates(bank,receipt,{...receipt,reference:'ALSO'}).length,0);
  assert.equal(candidates(bank,{...receipt,currency:'USD'}).length,0);
  assert.equal(candidates(bank,{...receipt,posted:'2026-10-16'}).length,0);
  assert.equal(candidates({...bank,transferRef:'x'},{...receipt,transferRef:'y'}).length,0);
  for(const named of [true,false]) {
    let book=base,evidence=emptyEvidence();
    for(const [index,row] of [{...bank,description:named?bank.description:'FAST TRANSFER'},receipt].entries()) {
      const id=String(index+1).repeat(64),batch='fund-'+index;
      evidence.documents.push({id,name:batch+'.csv',format:'csv',parser:'aurum-bank-v1',status:'parsed',importedAt:at,rows:[row]});
      evidence.batches.push({id:batch,at,documents:[id],status:'pending',events:[]});
      ({book,evidence}=confirmBatch(book,evidence,batch,at));
    }
    const review=reviewableTransfers(book,evidence);
    assert.equal(review.matched.length,named?1:0);
    assert.equal(review.suggestions.length,named?0:1);
    if(!named) {
      ({book,evidence}=changeTransfer(book,evidence,{action:'rematch-transfer',keys:review.suggestions[0].map(row=>row.key)},'selected',at));
      assert.equal(reviewableTransfers(book,evidence).matched.length,1);
    }
    assert.equal(balancesOn(book).get(cash.id),-30000n);
    assert.equal(balancesOn(book).get(broker.id),30000n);
    assert.ok(!book.events.some(item=>item.kind==='income'||item.kind==='expense'));
  }
});

test('ambiguous cross-year receipts remain reviewable and one confirmation consumes both legs',async()=>{
  const {transferCandidates,transferPairs}=await import('../src/finance/transfer-plan.ts');
  const wallet=(id:string):JournalAccount=>({id:accountKey(id),role:'asset',currency:'SGD',profile:{kind:'bank'},
    ownership:{registration:[],beneficial:'personal',ppm:1000000,scope:'included',purpose:'bank'}});
  let book=append(emptyBook(),[wallet('from'),wallet('first'),wallet('second')],[]),evidence=emptyEvidence();
  const out:BankRow={institution:'POSB',reference:'A',posted:'2025-12-31',currency:'SGD',amount:'-2050',
    account:'from',description:'FAST TRANSFER',type:'transfer'};
  const incoming:BankRow={...out,institution:'OCBC',account:'first',posted:'2026-01-02',reference:'B',amount:'2050'};
  const other:BankRow={...incoming,account:'second',reference:'C',posted:'2026-01-03'};
  const wrap=(...rows:BankRow[])=>rows.map(row=>({row}));
  const options=(...rows:BankRow[])=>transferCandidates(wrap(...rows),book);
  assert.equal(options(out,incoming)[0].unique,true);
  assert.equal(options(out,other,incoming)[0].receipts.length,2);
  assert.equal(options(out,{...out,reference:'other'},incoming).every(g=>!g.unique),true);
  assert.equal(transferPairs(wrap(out,incoming,other),book).length,0);
  assert.equal(options(out,{...incoming,account:'from'},{...incoming,posted:'2026-01-04'},
    {...incoming,review:'overlap'},{...incoming,type:'income'}).length,0);
  assert.equal(options({...out,transferRef:'TEST123'},{...incoming,transferRef:'TEST456'}).length,0);
  const dense=options(out,...Array.from({length:50},(_,i)=>({...incoming,reference:String(i)})))[0];
  assert.ok(dense.truncated&&!dense.unique&&dense.receipts.length===12);
  const at='2026-03-01T01:00:00Z';
  const id='e'.repeat(64);
  evidence.documents.push({id,name:'demo.csv',format:'csv',parser:'aurum-bank-v1',status:'parsed',importedAt:at,rows:[out,incoming,other]});
  evidence.batches.push({id:'demo',at,documents:[id],status:'pending',events:[]});
  ({book,evidence}=confirmBatch(book,evidence,'demo',at));
  const review=reviewableTransfers(book,evidence);
  assert.equal(review.suggestions.length,0);
  assert.equal(review.alternatives.length,1);
  const choice=review.alternatives[0];
  assert.equal(choice.receipts.length,2);
  const keys=[choice.sent,choice.receipts[0]];
  ({book,evidence}=changeTransfer(book,evidence,{action:'rematch-transfer',keys},'confirmed',at));
  assert.equal(reviewableTransfers(book,evidence).pending.length,1);
  assert.equal(reviewableTransfers(book,evidence).alternatives.length,0);
  assert.throws(()=>changeTransfer(book,evidence,{action:'rematch-transfer',keys:[choice.sent,choice.receipts[1]]},'reuse',at));
  assert.ok(!book.events.some(event=>event.kind==='income'||event.kind==='expense'));
});
