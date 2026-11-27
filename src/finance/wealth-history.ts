import type {Currency} from '../core.ts';
import type {JournalAccount} from './journal.ts';
import {valueOn} from './operations.ts';

export const wealthRanges=['1W','1M','3M','6M','YTD','1Y','ALL'] as const;
export type WealthRange=typeof wealthRanges[number];
export type WealthPoint={date:string;net:string|null};
export type WealthHistory={from:string;to:string;points:WealthPoint[]};
export type DailyPosting={account:string;day:string;units:string};

const millisecondsPerDay=86_400_000;
export const dayIndex=(date:string)=>Date.parse(date+'T00:00:00Z')/millisecondsPerDay;
export const dateAt=(index:number)=>new Date(index*millisecondsPerDay).toISOString().slice(0,10);

export function wealthRangeStart(range:WealthRange,today:string):string|null {
  if(range==='ALL') return null;
  if(range==='1W') return dateAt(dayIndex(today)-6);
  if(range==='YTD') return today.slice(0,4)+'-01-01';
  const date=new Date(today+'T00:00:00Z'),day=date.getUTCDate();
  const months={ '1M':1,'3M':3,'6M':6,'1Y':12 }[range];
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth()-months);
  const end=new Date(date);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  date.setUTCDate(Math.min(day,end.getUTCDate()));
  return date.toISOString().slice(0,10);
}

export function wealthPointOn(points:readonly WealthPoint[],date:string):WealthPoint|undefined {
  let low=0,high=points.length;
  while(low<high) {
    const middle=Math.floor((low+high)/2);
    if(points[middle].date<=date) low=middle+1;
    else high=middle;
  }
  return points[low-1];
}

// Receive account/day projections ordered by day. Keep exact money and one complete balance
// per posting date, with an extra point at the range boundary when a prior balance exists.
export function dailyWealth(chart:JournalAccount[],currency:Currency,today:string,range:WealthRange) {
  const book={version:2 as const,accounts:chart,events:[]};
  const balances=new Map<string,bigint>();
  const undated=new Map<string,bigint>();
  const start=wealthRangeStart(range,today);
  const points:WealthPoint[]=[];
  let date='',unknownOpening=false;
  function net(day:string) {
    if(day!==today&&unknownOpening) return null;
    const value=valueOn(book,day,currency,{quote:()=>undefined},balances).total;
    return value===null?null:String(value);
  }
  function complete(next:string) {
    if(date&&(start===null||date>=start)) points.push({date,net:net(date)});
    if(start&&date&&date<start&&start<next) points.push({date:start,net:net(start)});
  }
  return {
    add(row:DailyPosting) {
      const units=BigInt(row.units);
      if(!row.day) {undated.set(row.account,units);unknownOpening ||= units!==0n;return;}
      if(row.day!==date) {complete(row.day);date=row.day;}
      balances.set(row.account,(balances.get(row.account)??0n)+units);
    },
    finish():WealthHistory {
      if(unknownOpening) {
        if(date<today) complete(today);
        for(const [account,units] of undated) balances.set(account,(balances.get(account)??0n)+units);
        points.push({date:today,net:net(today)});
      } else if(date) complete(dateAt(dayIndex(today)+1));
      return {from:start??points[0]?.date??today,to:today,points};
    }
  };
}
