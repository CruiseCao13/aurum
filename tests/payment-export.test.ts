import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bankExport} from '../src/finance/documents/bank-csv.ts';
import {prepareEvidenceFile} from '../src/finance/evidence.ts';

const wechat=[
  '微信支付账单明细','微信昵称：[示例]','交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注',
  '2025-12-30 20:00:01,商户消费,示例,商品,支出,￥15.00,零钱,支付成功,ORDER001,,',
  '2025-12-30 20:00:02,商户消费,示例,商品,支出,￥15.00,零钱,支付成功,ORDER002,,',
  '2025-12-30 20:00:03,商户消费,示例,商品,支出,￥15.00,银行卡,支付成功,ORDER003,,',
  '2025-12-30 20:00:04,商户消费,示例,商品,支出,￥15.00,零钱,已退款,ORDER004,,',
  '2025-12-30 20:00:05,转账,示例,商品,收入,￥10.00,零钱,已收款,ORDER005,,'
].join('\n');

test('wallet exports retain same-price orders, isolate external funding and never turn a transfer into income',async()=>{
  const parse=async(text:string)=>(await prepareEvidenceFile(new File([text],'payments.csv'),'2026-01-01T00:00:00Z')).document!;
  const doc=await parse(wechat);
  assert.deepEqual(doc.rows?.map(row=>[row.type,row.amount,row.currency]),[
    ['expense','-1500','CNY'],['expense','-1500','CNY'],['transfer','1000','CNY']]);
  assert.deepEqual(doc.paymentReview?.held,[{row:6,reason:'external'},{row:7,reason:'status'}]);
  assert.equal(doc.rows![0].account,'unbound-wallet');
  assert.equal(new Set(doc.rows!.map(row=>row.reference)).size,3);
  assert.doesNotMatch(JSON.stringify(doc),/ORDER00/);
  const invalid=await parse(wechat.replace('￥10.00','￥1O.00').replace('2025-12-30','2025-02-30'));
  assert.equal(invalid.rows?.length,1);
  assert.equal(invalid.paymentReview?.held.length,4);
  await assert.rejects(parse(wechat.replace('微信昵称','币种：USD\n微信昵称')));
  await assert.rejects(parse(wechat.replace('ORDER002','ORDER001')));
});

test('UOB CSV recognizes reverse order, validates running balances, rejects contradictory metadata',async()=>{
  const csv=['United Overseas Bank','Account Number,012-345-678','Currency,SGD',
    'Transaction Date,Value Date,Transaction Description,Debit Amount,Credit Amount,Running Balance',
    '02/01/2026,02/01/2026,INTEREST,,1.25,95.25','31/12/2025,01/01/2026,CARD PURCHASE Example,6.00,,94.00'].join('\n');
  const rows=await bankExport(csv,'fixture');
  assert.equal(rows?.institution,'UOB');
  assert.deepEqual(rows?.entries.map(item=>[item.posted,item.amount,item.observedBalance]),[
    ['2025-12-31','-600','9400'],['2026-01-02','125','9525']]);
  await assert.rejects(bankExport(csv.replace('United Overseas Bank','UOB Credit Card Account'),'fixture'));
  await assert.rejects(bankExport(csv.replace('95.25','95.26'),'fixture'));
  await assert.rejects(bankExport(csv.replace('United','OCBC United'),'fixture'));
});
