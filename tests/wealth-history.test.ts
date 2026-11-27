import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dailyWealth,wealthPointOn,wealthRangeStart,wealthRanges} from '../src/finance/wealth-history.ts';
import {systemAccount,type JournalAccount} from '../src/finance/journal.ts';

const bank:JournalAccount={id:'account/daily',currency:'SGD',role:'asset',
  ownership:{registration:[],beneficial:'personal',scope:'included',ppm:1000000,purpose:'cash'}};
const foreign:JournalAccount={...bank,id:'account/foreign',currency:'USD'};

test('wealth ranges use seven days, calendar months, year-to-date, and all recorded dates',()=>{
  assert.deepEqual(wealthRanges.map(range=>wealthRangeStart(range,'2028-03-31')),
    ['2028-03-25','2028-02-29','2027-12-31','2027-09-30','2028-01-01','2027-03-31',null]);
  const year=dailyWealth([bank],'SGD','2028-01-01','YTD');
  year.add({account:bank.id,day:'2027-12-30',units:'150'});
  assert.deepEqual(year.finish().points,[{date:'2028-01-01',net:'150'}]);
});

test('a single dated record survives; balances carry forward by day without inventing prior values',()=>{
  const history=dailyWealth([bank],'SGD','2026-11-07','1W');
  history.add({account:bank.id,day:'2026-11-04',units:'900719925474099312345'});
  const {from,to,points}=history.finish();
  assert.equal(from,'2026-11-01');
  assert.equal(to,'2026-11-07');
  assert.deepEqual(points,[{date:'2026-11-04',net:'900719925474099312345'}]);
  assert.equal(wealthPointOn(points,'2026-11-03'),undefined);
  assert.equal(wealthPointOn(points,'2026-11-06')?.net,'900719925474099312345');
  assert.deepEqual(dailyWealth([bank],'SGD','2026-11-07','ALL').finish().points,[]);
});

test('dated currency gaps stay unknown until foreign exposure closes; zero balances can be observed',()=>{
  const history=dailyWealth([bank,foreign],'SGD','2026-11-27','ALL');
  history.add({account:bank.id,day:'2026-10-31',units:'121000'});
  history.add({account:foreign.id,day:'2026-11-01',units:'30000'});
  history.add({account:bank.id,day:'2026-11-03',units:'-121000'});
  history.add({account:foreign.id,day:'2026-11-06',units:'-30000'});
  const {points}=history.finish();
  assert.deepEqual(points,[
    {date:'2026-10-31',net:'121000'},{date:'2026-11-01',net:null},{date:'2026-11-03',net:null},{date:'2026-11-06',net:'0'}]);
  assert.equal(wealthPointOn(points,'2026-11-05')?.net,null);
});

test('an undated opening is known in the current ledger and cannot be assigned to earlier dates',()=>{
  const history=dailyWealth([bank],'SGD','2026-11-27','ALL');
  history.add({account:bank.id,day:'',units:'10000'});
  history.add({account:bank.id,day:'2026-11-12',units:'2000'});
  history.add({account:bank.id,day:'2026-11-27',units:'-500'});
  assert.deepEqual(history.finish().points,[{date:'2026-11-12',net:null},{date:'2026-11-27',net:'11500'}]);
  const onlyCurrent=dailyWealth([bank],'SGD','2026-11-27','ALL');
  onlyCurrent.add({account:bank.id,day:'',units:'10000'});
  assert.deepEqual(onlyCurrent.finish().points,[{date:'2026-11-27',net:'10000'}]);
});

test('daily history respects partial ownership, suspense and liabilities',()=>{
  const joint:JournalAccount={...bank,ownership:{...bank.ownership!,ppm:500000}};
  const liability:JournalAccount={...bank,role:'liability',id:'account/liability'};
  const suspense=systemAccount('suspense','SGD');
  const history=dailyWealth([joint,liability,suspense],'SGD','2026-11-27','3M');
  history.add({account:joint.id,day:'2026-11-12',units:'2000'});
  history.add({account:liability.id,day:'2026-11-12',units:'-500'});
  history.add({account:suspense.id,day:'2026-11-20',units:'300'});
  assert.deepEqual(history.finish().points,[{date:'2026-11-12',net:'500'},{date:'2026-11-20',net:null}]);
});
