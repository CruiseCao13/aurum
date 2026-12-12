import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {BankRow,EvidenceDocument} from '../src/finance/evidence.ts';
import {merchantName,merchantCategory} from '../src/finance/documents/bank-common.ts';
import {classifyPurchases,merchantKey,purchaseGroups,purchaseRules,purchaseSelections,type PurchaseCategory} from '../src/finance/purchase-rules.ts';

const example:BankRow={account:'source-a',institution:'POSB',reference:'demo',currency:'SGD',type:'expense',
  amount:'-101',posted:'2025-12-30',description:'Point-of-Sale Transaction NETS QR Payment [redacted] EXAMPLE TENANT 03'};
function statement(name:string,rows:BankRow[]):EvidenceDocument {
  return {id:name.repeat(64),format:'pdf',name,importedAt:'2026-02-01T00:00:00Z',status:'parsed',parser:'sg-bank-columns-v2',rows};
}

test('only a network placeholder can be stripped from a QR envelope',()=>{
  assert.equal(merchantName(example.description),'EXAMPLE TENANT 03');
  for(const description of ['NETS QR PAYMENT [redacted]','NETS QR Payment [redacted] [redacted] STORE',
    'DEBIT CARD TRANSACTION [redacted] STORE','NETS QR PAYMENT [redacted] PAYMENT','NETS QR PAYMENT [redacted] 0123']) {
    assert.equal(merchantKey({...example,description}),undefined);
  }
  assert.notEqual(merchantKey(example),merchantKey({...example,description:example.description.replace('03','04')}));
  assert.equal(merchantCategory({...example,description:'NETS QR Payment [redacted] EXAMPLE CANTEEN'}),'dining');
  assert.equal(merchantCategory({...example,description:'CARD PURCHASE EXAMPLE VENDING'}),'vending');
  assert.equal(merchantCategory({...example,description:'CARD PURCHASE EXAMPLE TRADING'}),undefined);
  assert.equal(merchantCategory({...example,type:'transfer',description:'FAST TRANSFER TO EXAMPLE CANTEEN'}),undefined);
});

test('one scoped edit covers two months without combining identical transactions or crossing accounts',()=>{
  const repeated={...example,reference:'other'};
  const next={...example,reference:'again',posted:'2026-01-01',amount:'-9007199254740993'};
  const first=statement('a',[example,repeated,{...example,type:'transfer'},{...example,review:'overlap'}]);
  const second=statement('b',[next,{...next,account:'source-b'},{...next,currency:'USD'},{...next,institution:'OCBC'},
    {...next,description:'CARD PURCHASE [redacted]'}]);
  const {groups,ungrouped}=purchaseGroups([first,second,{...first,parser:'aurum-bank-v1'}],new Map());
  assert.equal(groups.length,4);
  assert.equal(ungrouped,1);
  assert.equal(groups[0].total,9007199254741195n);
  assert.deepEqual(groups[0].entries.map(e=>e.row.reference),['demo','other','again']);
  const choices=new Map<string,PurchaseCategory>([[groups[0].key,'shopping']]);
  assert.deepEqual(purchaseSelections(first,choices),[{index:0,category:'shopping'}]);
  assert.deepEqual(purchaseSelections(second,choices),[{index:0,category:'shopping'}]);
  assert.equal(purchaseSelections({...first,parser:'aurum-bank-v1'},choices),undefined);
  assert.equal(purchaseSelections(first,new Map()),undefined);
  const bound=statement('c',first.rows!.map(row=>({...row,sourceAccount:row.account,account:'wallet'})));
  const saved=classifyPurchases(bound,[],purchaseSelections(first,choices)).rows!;
  assert.deepEqual(saved.map(r=>r.category),['shopping','shopping',undefined,undefined]);
  assert.equal(saved.filter(r=>r.savedCategory).length,1);
  assert.equal(purchaseGroups([second],purchaseRules(saved)).groups.filter(g=>g.category==='shopping').length,1);
  assert.deepEqual(classifyPurchases(second,saved).rows!.map(r=>r.category),['shopping',undefined,undefined,undefined,undefined]);
});
