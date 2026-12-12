import {rowLocator,type Evidence} from './evidence.ts';
import type {Currency} from '../core.ts';
import {payrollTotals,type Payroll} from './payroll.ts';

type Line=Payroll['lines'][number];
const bucket=()=>({base:0n,overtime:0n,split:0n,allowances:0n,aws:0n,bonus:0n,arrears:0n,deductions:0n,gross:0n,net:0n,hours:0n,missingHours:false});
type Totals=ReturnType<typeof bucket>;
function count(total:Totals,line:Line) {
  const value=BigInt(line.paid);
  if(line.type==='deduction') {total.deductions+=value;total.net-=value;return;}
  total.gross+=value;total.net+=value;
  if(['overtime','offDayOvertime','restDay'].includes(line.type)) {
    total.overtime+=value;
    if(!line.hours) total.missingHours=true;
    else {
      const [whole,fraction='']=line.hours.split('.');
      total.hours+=BigInt(whole+fraction.padEnd(16,'0'));
    }
  } else if(line.type==='base') total.base+=value;
  else if(line.type==='thirteenth') total.aws+=value;
  else if(line.type==='splitShift') total.split+=value;
  else if(line.type==='arrears') total.arrears+=value;
  else if(line.type==='bonus') total.bonus+=value;
  else total.allowances+=value;
}
function printable(total:Totals) {
  const {missingHours,hours,...amounts}=total;
  const text=String(hours).padStart(17,'0');
  return {...Object.fromEntries(Object.entries(amounts).map(([key,value])=>[key,String(value)])) as Record<keyof typeof amounts,string>,
    hours:missingHours?null:(text.slice(0,-16)+'.'+text.slice(-16)).replace(/\.?0+$/,'')};
}
const signature=(slip:Payroll)=>JSON.stringify([slip.currency,slip.paidOn.date,slip.gross,slip.net,
  slip.lines.map(line=>JSON.stringify([line.workMonth,line.type,line.paid,line.hours,line.multiplier,line.rate])).sort()]);

// Only a confirmed bank credit establishes a cash inflow. Multiple versions
// of its slip must agree before any component can be attributed to it.
export function payrollReport(evidence:Evidence,from:string,to:string) {
  const active=new Set(evidence.batches.filter(batch=>batch.status==='confirmed').flatMap(batch=>batch.documents));
  const linked=new Map<string,Set<string>>();
  for(const link of evidence.links) if(active.has(link.document)) {
    const key=link.document+'/'+link.locator;
    if(!linked.has(key)) linked.set(key,new Set());
    linked.get(key)!.add(link.event);
  }
  const credits=new Map<string,Set<string>>();
  const groups=new Map<string,Payroll[]>();
  const pending:Payroll[]=[];
  const inPeriod=(date:string)=>date>=from&&date<=to;
  for(const doc of evidence.documents) {
    if(!active.has(doc.id)) continue;
    doc.rows?.forEach((row,i)=>{
      if(row.type!=='salary') return;
      for(const event of linked.get(doc.id+'/'+rowLocator(row,i))??[]) {
        if(!credits.has(event)) credits.set(event,new Set());
        credits.get(event)!.add(JSON.stringify([row.currency,row.amount,row.posted]));
      }
    });
    if(!doc.payroll) continue;
    const slip=doc.payroll.slip,ids=linked.get(doc.id+'/P1');
    if(!ids||ids.size!==1) {
      if(inPeriod(slip.paidOn.date)) pending.push(slip);
      continue;
    }
    const [id]=ids;
    if(!groups.has(id)) groups.set(id,[]);
    groups.get(id)!.push(slip);
  }
  const summaries=new Map<Currency,{total:Totals;months:Map<string,Totals>;payments:number;unmatched:number;conflicts:number}>();
  function summary(currency:Currency) {
    if(!summaries.has(currency)) summaries.set(currency,{total:bucket(),months:new Map(),payments:0,unmatched:0,conflicts:0});
    return summaries.get(currency)!;
  }
  for(const slip of pending) summary(slip.currency).unmatched++;
  for(const [id,slips] of groups) {
    const bank=credits.get(id);
    if(!bank||bank.size!==1) {
      if(inPeriod(slips[0].paidOn.date)) summary(slips[0].currency).conflicts++;
      continue;
    }
    const [currency,net,posted]=JSON.parse([...bank][0]) as [Currency,string,string];
    if(!inPeriod(posted)) continue;
    const result=summary(currency),slip=slips[0];
    if(currency!==slip.currency||slip.net!==net||new Set(slips.map(signature)).size!==1) {result.conflicts++;continue;}
    payrollTotals(slip);
    result.payments++;
    for(const item of slip.lines) {
      count(result.total,item);
      if(!result.months.has(item.workMonth)) result.months.set(item.workMonth,bucket());
      count(result.months.get(item.workMonth)!,item);
    }
  }
  return [...summaries].map(([currency,s])=>({currency,payments:s.payments,unmatched:s.unmatched,conflicts:s.conflicts,
    totals:printable(s.total),months:[...s.months].sort(([a],[b])=>a.localeCompare(b)).map(([month,value])=>({month,...printable(value)}))}));
}

export type PayBreakdown=ReturnType<typeof payrollReport>[number];
