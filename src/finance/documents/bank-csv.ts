import {walletExport,type HeldPayment} from './wallet-csv.ts';
import Papa from 'papaparse';
import {currencies,isDate,type Currency} from '../../core.ts';
import type {BankRow,EvidenceDocument} from '../evidence.ts';
import {accountAlias,classify,statementDescription,transferReference} from './bank-common.ts';
import {amount,calendar} from './layout.ts';

export const nativeBankParser='sg-bank-csv-v1';
type Entry=Omit<BankRow,'currency'>;
export type BankExport={institution:string;account:string;currency?:Currency;entries:Entry[];held?:HeldPayment[]};
const norm=(value:string)=>value.trim().toLowerCase().replace(/\s+/g,' ');
const required=(ok:unknown)=>{if(!ok) throw new Error('invalidBankExport');};
function day(text:string) {
  const parts=/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if(!parts) return calendar(text);
  const value=parts[3]+'-'+parts[2].padStart(2,'0')+'-'+parts[1].padStart(2,'0');
  required(isDate(value));
  return value;
}
const value=(raw:string)=>!raw||raw==='-'||raw==='0'?0n:amount(raw);
const ident=(raw:string)=>raw.replace(/\s/g,'').toUpperCase();
const empty=(line:string[])=>line.every(item=>!item);
const accountPattern=/(?:^|\s)([0-9*x•][\d*x• -]{5,30})$/i;

// DBS's Reference column is often a repeated transaction code. Treat it as
// descriptive text, never as a unique movement ID. A snapshot of the current
// available or ledger balance cannot prove the opening of a selected export.
export async function bankExport(text:string,digest:string):Promise<BankExport|undefined> {
  const parsed=Papa.parse<string[]>(text,{delimiter:',',skipEmptyLines:'greedy'});
  const lines=parsed.data.map(row=>row.map(s=>s.trim()));
  if(!parsed.errors.length&&lines.length<=1100) {
    const wallet=await walletExport(lines);
    if(wallet) return wallet;
  }
  const start=lines.findIndex(row=>/^(?:transaction|posting) date$/i.test(row[0]));
  if(start<0||start>50) return;
  const codes=new Set<string>();
  const columns=lines[start].map(value=>norm(value).replace(/\s*\(([a-z]{3}|s\$)\)$/i,(_,unit:string)=>{
    codes.add(unit==='s$'?'SGD':unit.toUpperCase());return '';
  }));
  while(columns.at(-1)==='') columns.pop();
  const heading=columns.join(',');
  const dbs=/^transaction date,reference,debit amount,credit amount,transaction ref ?1,transaction ref ?2,transaction ref ?3(?:,balance)?$/.test(heading);
  const ocbc=/^(?:transaction|posting) date,(?:value date,)?description,withdrawals?,deposits?(?:,(?:running )?balance)?$/.test(heading);
  const uob=/^(?:transaction|posting) date,(?:value date,)?(?:transaction description|description),(?:withdrawal|debit)(?: amount)?,(?:deposit|credit)(?: amount)?,(?:running |ledger )?balance$/.test(heading);
  if(!dbs&&!ocbc&&!uob) return;
  required(!parsed.errors.length&&lines.length<=2100);
  const meta=lines.slice(0,start);
  const labels=meta.filter(row=>/^account (?:details for|number|no\.?)\s*:?$/i.test(row[0]));
  required(labels.length===1);
  const label=labels[0].slice(1).join(' ').trim();
  const acct=accountPattern.exec(label)?.[1];
  required(acct&&/\d/.test(acct)&&ident(acct).length>=6);
  const brand=meta.flat().join(' ');
  const isOCBC=/\b(?:OCBC|360 Account|FRANK Account)\b/i.test(brand);
  const isDBS=/\b(?:DBS|POSB)\b/i.test(brand);
  const isUOB=/\b(?:UOB|United Overseas Bank)\b/i.test(brand);
  required([isDBS,isOCBC,isUOB].filter(Boolean).length===1&&(isDBS?dbs:isOCBC?ocbc:uob));
  required(!/\b(?:credit card|card (?:statement|account)|loan (?:statement|account))\b/i.test(brand));
  const institution=isUOB?'UOB':dbs?(/\bPOSB\b/i.test(label)?'POSB':'DBS'):'OCBC';
  const account=await accountAlias(institution,ident(acct!));
  for(const row of meta) {
    if(/^(?:account )?currency\s*:?$/i.test(row[0])) codes.add(row[1]?.toUpperCase());
    for(const match of row.join(' ').matchAll(/\b(SGD|USD|CNY|HKD|AUD|EUR|GBP|JPY|MYR)\b/gi)) codes.add(match[1].toUpperCase());
  }
  const currency=currencies.find(item=>codes.has(item));
  required(codes.size===0||codes.size===1&&currency);
  const debit=dbs?2:columns.findIndex(text=>text.endsWith('description'))+1;
  const running=columns.findIndex(key=>key.endsWith('balance'));
  const entries:Entry[]=[];
  for(const [i,line] of lines.slice(start+1).entries()) {
    if(empty(line)) continue;
    required(empty(line.slice(columns.length)));
    const previous=entries.at(-1);
    if(!dbs&&!line[0]&&line[debit-1]&&empty(line.slice(0,debit-1))&&empty(line.slice(debit))) {
      required(previous);
      const next=statementDescription(line[debit-1]);
      if(!previous!.counterparty&&next&&!/^[*\d]/.test(next)) previous!.counterparty=next.slice(0,100);
      previous!.description=statementDescription(previous!.description+' '+next);
      continue;
    }
    const posted=day(line[0]);
    const out=value(line[debit]),inc=value(line[debit+1]);
    required(out>=0n&&inc>=0n&&!!out!==!!inc);
    const delta=inc-out;
    const details=dbs?line.slice(4,7).filter(Boolean):[line[debit-1]];
    const code=dbs?line[1]:'';
    const description=statementDescription(details.join(' ')||code);
    required(description&&entries.length<1000);
    const observedBalance=running>=0?String(amount(line[running])):undefined;
    const valueDate=!dbs&&debit===3&&line[1]?day(line[1]):undefined;
    entries.push({institution,account,posted,value:valueDate,description,amount:String(delta),observedBalance,
      type:classify(description,delta),reference:'csv/'+digest+'/'+(start+i+2),referenceKind:'observed',
      counterparty:dbs&&details[0]&&!/^[*\d]/.test(details[0])?statementDescription(details[0]).slice(0,100)||undefined:undefined});
    if(inc&&/^(?:SAL|SALA|SALARY|PAYROLL)$/i.test(code)) entries.at(-1)!.type='salary';
  }
  required(entries.length);
  for(const row of entries) {
    if(row.type==='unknown') row.type=classify(row.description,BigInt(row.amount));
    if(row.type==='transfer') {
      row.transferRef=transferReference(row.description);
      // DBS Ref1 can contain the complete movement label. Only remove
      // that label when it is exactly the transfer narrative, never a payee.
      if(dbs&&row.transferRef&&row.counterparty&&
        /^(?:FAST |PAYNOW |FUNDS |INTERNAL |INTERBANK )?TRANSFER\s+REF(?:ERENCE)?\s*[:#]\s*[A-Z0-9_.:-]{3,50}$/i.test(row.description))
        delete row.counterparty;
    }
  }
  const ordered=(rows:Entry[])=>rows.every((item,index)=>!index||item.posted>=rows[index-1].posted&&
    (running<0||BigInt(rows[index-1].observedBalance!)+BigInt(item.amount)===BigInt(item.observedBalance!)));
  if(!ordered(entries)) {entries.reverse();required(ordered(entries));}
  return {institution,account,currency,entries};
}

export function bindBankExport(doc:EvidenceDocument,source:BankExport,currency:Currency):EvidenceDocument {
  required(!source.currency||source.currency===currency);
  const paymentReview=source.held?.length?{institution:source.institution,held:source.held}:undefined;
  if(!source.entries.length) return {...doc,paymentReview,status:'unsupported'};
  return {...doc,paymentReview,parser:nativeBankParser,status:'parsed',rows:source.entries.map(row=>({...row,currency}))};
}
