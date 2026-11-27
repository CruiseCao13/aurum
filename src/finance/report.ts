import {roundRatio,type JournalAccount,type JournalEvent} from './journal.ts';
import type {Currency} from '../core.ts';

type Amounts={assets:bigint;liabilities:bigint;income:bigint;expenses:bigint;investmentCash:bigint;salary:bigint};
export function ledgerReport(chart:JournalAccount[],balances:Map<string,bigint>,events:JournalEvent[],
  originals:JournalEvent[],from:string,to:string) {
  const index=new Map(chart.map(account=>[account.id,account]));
  const originalById=new Map(originals.map(event=>[event.id,event]));
  const currencies=new Map<Currency,Amounts>();
  const breakdown=new Map<string,bigint>();
  const figures=(currency:Currency)=>{
    const row=currencies.get(currency)??{assets:0n,liabilities:0n,income:0n,expenses:0n,investmentCash:0n,salary:0n};
    currencies.set(currency,row);
    return row;
  };
  let unclassified=0;
  for(const account of chart) {
    if(account.componentOf||account.ownership?.scope==='excluded') continue;
    const amount=balances.get(account.id)??0n;
    if(!amount) continue;
    if(account.role==='suspense') {unclassified++;continue;}
    if(account.role!=='asset'&&account.role!=='liability'&&account.role!=='transit') continue;
    const share=account.role==='transit'?1_000_000:account.ownership?.ppm;
    if(share===null||share===undefined) {unclassified++;continue;}
    const selected=roundRatio(amount*BigInt(share),1_000_000n);
    if(account.role==='liability') figures(account.currency).liabilities-=selected;
    else figures(account.currency).assets+=selected;
  }
  for(const event of events) {
    const source=event.reverses?originalById.get(event.reverses):event;
    if(source?.kind==='trade'||source?.kind==='exchange') continue;
    const investment=event.postings.some(line=>index.get(line.account)?.ownership?.purpose==='investment');
    for(const line of event.postings) {
      const account=index.get(line.account);
      if(!account||(account.role!=='income'&&account.role!=='expense')) continue;
      const figure=figures(account.currency),units=-BigInt(line.units);
      if(investment||account.id.endsWith('/income/dividend')) figure.investmentCash+=units;
      else if(account.role==='income') {
        figure.income+=units;
        if(account.id.endsWith('/salary')) figure.salary+=units;
      }
      else {
        figure.expenses-=units;
        const key=JSON.stringify([account.currency,account.label??account.id.split('/').at(-1)!]);
        breakdown.set(key,(breakdown.get(key)??0n)-units);
      }
    }
  }
  return {from,to,unclassified,currencies:[...currencies].sort(([a],[b])=>a.localeCompare(b)).map(([currency,row])=>{
    const savings=row.income-row.expenses;
    return {currency,...Object.fromEntries(Object.entries(row).map(([key,value])=>[key,String(value)])) as Record<keyof Amounts,string>,
      net:String(row.assets-row.liabilities),savings:String(savings),
      savingsBasisPoints:row.income>0n?String(roundRatio(savings*10000n,row.income)):null};
  }),categories:[...breakdown].map(([key,units])=>{
    const [currency,category]=JSON.parse(key) as [Currency,string];
    return {currency,category,units:String(units)};
  })};
}
export type FinancialReport=ReturnType<typeof ledgerReport>;
