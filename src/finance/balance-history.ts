import type {Currency} from '../core.ts';
import type {JournalAccount} from './journal.ts';
import {dateAt,dayIndex,wealthPointOn,wealthRangeStart,type DailyPosting,type WealthHistory,type WealthRange} from './wealth-history.ts';

export type Coverage={from:string;to:string};
export type BalanceHistory={
  account:string;currency:Currency;statement:boolean;
  points:{date:string;balance:string|null}[];
  entries?:string[];
  lastStatementEnd?:string;
};
export type ChartHistory=WealthHistory&{balances?:BalanceHistory[]};

export function cashAccount(item:JournalAccount) {
  const kind=item.profile?.kind??item.ownership?.purpose;
  return item.role==='asset'&&!item.componentOf&&!item.security&&!item.profile?.deletedAt&&!item.profile?.archived&&
    item.ownership?.scope==='included'&&item.ownership.beneficial==='personal'&&item.ownership.ppm===1_000_000&&
    (kind==='bank'||kind==='cash'||kind==='savings');
}

// Rows are ordered by posting day. A missing coverage list denotes a ledger
// without statement restrictions. An empty list denotes a failed check.
export function accountHistory(account:JournalAccount,rows:DailyPosting[],today:string,coverage?:Coverage[]):BalanceHistory|undefined {
  if(!cashAccount(account)||coverage?.length===0) return;
  const daily:WealthHistory['points']=[];
  let running=0n,undated=false;
  for(const row of rows) {
    if(row.day>today||row.account!==account.id) continue;
    running+=BigInt(row.units);
    if(!row.day) {undated=running!==0n;continue;}
    if(!undated) daily.push({date:row.day,net:String(running)});
  }
  if(undated&&!coverage) daily.push({date:today,net:String(running)});
  if(undated&&coverage) return;
  const points:BalanceHistory['points']=[];
  let lastStatementEnd:string|undefined;
  if(coverage) {
    // A verified zero opening may not have generated an opening journal entry.
    // Preserve the exact closing day even when no transaction occurred on it.
    const boundaries=new Set(daily.map(point=>point.date));
    for(const interval of coverage) {
      boundaries.add(interval.from);
      boundaries.add(interval.to);
      boundaries.add(dateAt(dayIndex(interval.to)+1));
    }
    let index=0;
    for(const date of [...boundaries].sort()) {
      if(date>today) break;
      while(index<coverage.length&&date>coverage[index].to) index++;
      if(index===coverage.length) break;
      if(date<coverage[index].from) {
        if(points.at(-1)?.balance!=null) points.push({date,balance:null});
        continue;
      }
      points.push({date,balance:wealthPointOn(daily,date)?.net??'0'});
    }
    // Later ledger entries are visible on their posting days only. The
    // preceding statement cannot establish coverage of the days between.
    const end=points.at(-1)?.date;
    if(end) for(const point of daily) {
      if(point.date<=end) continue;
      lastStatementEnd=end;
      const next=dateAt(dayIndex(points.at(-1)!.date)+1);
      if(next<point.date) points.push({date:next,balance:null});
      points.push({date:point.date,balance:point.net});
    }
  } else {
    for(const p of daily) points.push({date:p.date,balance:p.net});
  }
  return points.length?{account:account.id,currency:account.currency,statement:!!coverage,points,lastStatementEnd}:undefined;
}

// Never manufacture an intraday time or an initial zero. Each value is the
// actual balance after a live event, in the order it entered the ledger.
export function entryBalances(line:BalanceHistory,updates:DailyPosting[]) {
  if(line.statement||line.points.length!==1||updates.length<2) return;
  let balance=0n;
  const entries:string[]=[];
  for(const entry of updates) {
    if(entry.day!==line.points[0].date||entry.account!==line.account) return;
    balance+=BigInt(entry.units);
    entries.push(String(balance));
  }
  return entries.at(-1)===line.points[0].balance?entries:undefined;
}

export function balanceWindow(line:BalanceHistory):WealthHistory {
  const points=line.points.map(p=>({date:p.date,net:p.balance}));
  return {from:points[0].date,to:points.at(-1)!.date,points};
}

// The ranges for an account end on its last recorded date. Keep null markers
// so an older balance is never carried across a known statement gap.
export function trendWindow(history:WealthHistory,range:WealthRange):WealthHistory {
  const start=wealthRangeStart(range,history.to);
  if(!start||start<=history.from) return history;
  const prior=wealthPointOn(history.points,start);
  const points=history.points.filter(p=>p.date>=start);
  if(prior&&prior.date!==start) points.unshift({date:start,net:prior.net});
  return {from:start,to:history.to,points};
}

function hasMovement(points:WealthHistory['points']) {
  return points.some((p,i)=>i>0&&p.net!==null&&points[i-1].net!==null&&p.net!==points[i-1].net);
}

export function defaultPeriod(history:WealthHistory) {
  return hasMovement(trendWindow(history,'1M').points)?'1M':'ALL';
}

export function preferredBalance(history:ChartHistory,currency:Currency) {
  if(history.points.at(-1)?.net!=null&&hasMovement(history.points)) return;
  const candidates=(history.balances??[]).filter(line=>line.entries||hasMovement(balanceWindow(line).points));
  if(!candidates.length&&history.points.some(p=>p.net!==null)) return;
  const usable=candidates.length?candidates:[...(history.balances??[])];
  return usable.sort((a,b)=>Number(b.currency===currency)-Number(a.currency===currency)||
    b.points.at(-1)!.date.localeCompare(a.points.at(-1)!.date)||b.points.length-a.points.length)[0];
}
