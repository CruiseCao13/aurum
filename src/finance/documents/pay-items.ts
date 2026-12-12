import {currencies} from '../../core.ts';
import {payroll,payrollTotals,type Payroll} from '../payroll.ts';
import type {ExtractedDocument} from './bank.ts';
import {amount,calendar,cellsFor,lineText} from './layout.ts';
import {UnsupportedLayout,type TextLine} from './pdf-text.ts';

type Item=Payroll['lines'][number];
type Column='label'|'month'|'quantity'|'paid'|'deduct';
const columnTypes:Record<Column,RegExp>={
  label:/^(?:wage type(?: text)?|description|pay item|earnings description|payment description)$/i,
  month:/^(?:month|period|(?:earned|work|pay|for|earning) (?:period|month))$/i,
  quantity:/^(?:dys\s*\/\s*hrs|days\s*\/\s*hours|hours|hrs)$/i,
  paid:/^(?:amount|paid amount|earnings|payments?)$/i,
  deduct:/^deductions?$/i
};

const items:Array<[RegExp,Item['type']]>=[
  [/^(?:basic (?:pay|salary|wage)|base salary)$/i,'base'],
  [/^(?:salary arrears|arrears|back pay|backdated salary|retroactive pay|retro pay|basic salary arrears)$/i,'arrears'],
  [/^split shift(?: (?:allowance|allw|all))?$/i,'splitShift'],
  [/^(?:(?:night|early|late) )?shift(?: allowance)?$/i,'shift'],
  [/^off[ -]?day (?:ot|overtime)(?: \d+(?:\.\d+)?x?)?$/i,'offDayOvertime'],
  [/^rest[ -]?day(?: pay| ot| overtime)?$/i,'restDay'],
  [/^(?:ot|overtime)(?: hours| pay)?(?: (?:x\s*)?\d+(?:\.\d+)?x?)?$/i,'overtime'],
  [/^(?:aws|13th month|thirteenth month|annual wage supplement)$/i,'thirteenth'],
  [/^(?:vb|variable bonus(?: \(vb\))?|(?:performance |annual )?bonus)$/i,'bonus'],
  [/^fixed allowance$/i,'fixedAllowance'],
  [/^(?:(?:housing|transport|meal|travel|attendance|food|mobile|uniform|roster|special|monthly|laundry|productivity|night duty) )?allowance$/i,'allowance'],
  [/^(?:deduction|(?:employee )?cpf(?: deduction| contribution)?|union (?:dues|fees?|subscription)|ntwu|cdac|sinda|mbmf|insurance premium|staff loan deduction|unpaid leave|income tax)$/i,'deduction']
];

function monthOf(value:string) {
  if(/^\d{4}-\d{2}$/.test(value)) return value;
  const numeric=/^(\d{1,2})[-/](\d{4})$/.exec(value);
  if(numeric) return numeric[2]+'-'+numeric[1].padStart(2,'0');
  const named=/^(January|February|March|April|May|June|July|August|September|October|November|December|[a-z]{3})[ -](\d{4})$/i.exec(value);
  if(!named) throw new Error('invalidPayslipMonth');
  return calendar('01 '+named[1].slice(0,3)+' '+named[2]).slice(0,7);
}

function table(line:TextLine) {
  const labels=line.cells.map(cell=>cell.text.replace(/\s*\((?:SGD|USD|CNY|S\$)\)$/i,'').trim());
  const roles=labels.map(label=>(Object.keys(columnTypes) as Column[]).find(key=>columnTypes[key].test(label)));
  if(roles.includes(undefined)||new Set(roles).size!==roles.length||!roles.includes('label')||!roles.includes('paid')) return;
  return {roles,edges:line.cells.map(cell=>cell.x-4)};
}

function unique(lines:string[],pattern:RegExp,optional=false) {
  const values=new Set(lines.flatMap(text=>{const match=pattern.exec(text);return match?[match[1].trim()]:[];}));
  if(optional&&!values.size) return '';
  if(values.size!==1) throw new Error('invalidPayslipHeader');
  return [...values][0];
}

// Compact time/pay tables can omit internal payroll and bank IDs. Use the
// document digest for identity and let the user confirm the destination account.
export function itemisedPay(lines:TextLine[],digest:string):ExtractedDocument {
  const header=lines.findIndex(line=>table(line));
  if(header<0) throw new UnsupportedLayout();
  const texts=lines.map(lineText);
  const codes=new Set(texts.flatMap(text=>[...text.matchAll(/\b(?:SGD|USD|CNY)\b|S\$|\bcurrency\s*:?\s*([A-Z]{3})\b/gi)]
    .map(match=>match[1]?.toUpperCase()??(match[0].toUpperCase()==='S$'?'SGD':match[0].toUpperCase()))));
  const currency=currencies.find(code=>codes.has(code));
  if(codes.size!==1||!currency) throw new Error('invalidPayslipCurrency');
  const money=(raw:string)=>amount(raw.replace(/^(?:SGD|USD|CNY|S\$)\s*/i,'').replace(/^([\d.,]+)-$/,'-$1'));
  const meta=texts.slice(0,header);
  const date=unique(meta,/^(?:paid on|(?:credit|payment|pay|bank credit) date)\s*:?\s*(\d{1,4}[- /](?:\d{1,2}|[a-z]{3})[- /]\d{2,4})(?:\s|$)/i);
  const numeric=/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(date);
  const paidOn=calendar(numeric?numeric[3]+'-'+numeric[2].padStart(2,'0')+'-'+numeric[1].padStart(2,'0'):date);
  const month=unique(meta,/^(?:pay(?:roll)? period|salary month|pay month)\s*:?\s*([A-Za-z]+[ -]\d{4}|\d{4}-\d{2}|\d{1,2}[-/]\d{4})(?:\s|$)/i,true);
  const bankReference=unique(meta,/^bank reference\s*:?\s*([A-Za-z0-9_.:-]+)$/i,true);
  const total=/^(?:gross (?:earnings|pay|salary)|total (?:earnings|payments|deductions)|deductions|net (?:pay|salary|payment))\b/i;
  const gross=money(unique(texts,/^(?:gross (?:earnings|pay|salary)|total (?:earnings|payments))\s*:?\s+(.+)$/i));
  const net=money(unique(texts,/^net (?:pay|salary|payment)\s*:?\s+(.+)$/i));
  const deductions=money(unique(texts,/^(?:total )?deductions\s*:?\s+(.+)$/i));
  if(gross-net!==(deductions<0n?-deductions:deductions)) throw new Error('invalidPayslipDeductions');

  const entries:Item[]=[];
  let columns:ReturnType<typeof table>;
  for(const line of lines.slice(header)) {
    const found=table(line);
    if(found) {columns=found;continue;}
    if(total.test(lineText(line))) {columns=undefined;continue;}
    if(!columns) continue;
    const values=cellsFor(line,columns.edges);
    const field=(name:Column)=>values[columns!.roles.indexOf(name)]??'';
    const label=field('label');
    const type=items.find(([pattern])=>pattern.test(label))?.[1];
    const earning=field('paid'),deduction=field('deduct');
    if(!type||!!earning===!!deduction||columns.roles.includes('deduct')&&(type==='deduction')!==!!deduction)
      throw new Error('invalidPayslipLine');
    const paid=money(earning||deduction);
    if(paid<0n&&type!=='deduction') throw new Error('invalidPayslipLine');
    const period=field('month')||(!columns.roles.includes('month')?month:'');
    const hours=['overtime','offDayOvertime'].includes(type)?field('quantity')||undefined:undefined;
    const multiplier=hours?/\b(\d+(?:\.\d+)?)x?$/i.exec(label)?.[1]:undefined;
    entries.push({workMonth:monthOf(period),type,hours,multiplier,paid:String(paid<0n?-paid:paid)});
  }
  const slip=payroll.parse({id:'pdf/'+digest,currency,paidOn:{date:paidOn},bankReference:bankReference||'unmatched/'+digest,
    gross:String(gross),net:String(net),lines:entries});
  payrollTotals(slip);
  return {parser:'smrt-payroll-items-v2',payroll:{format:'aurum-payroll-v1',institution:'SMRT',account:'unassigned/'+digest,slip}};
}
