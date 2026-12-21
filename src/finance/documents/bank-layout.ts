import {BankDateError,type DateIssue} from './bank-dates.ts';
import {classify,statementDescription,accountAlias} from './bank-common.ts';
import {currencies,isDate,type Currency} from '../../core.ts';
import {geometryBankParser,type BankRow} from '../evidence.ts';
import type {ExtractedDocument} from './bank.ts';
import {amount,calendar,lineText} from './layout.ts';
import {UnsupportedLayout,type TextLine} from './pdf-text.ts';

type Role='date'|'activity'|'value'|'description'|'reference'|'amount'|'debit'|'credit'|'balance';
type Heading={x:number;role:Role;text:string;inline?:boolean};
type Range={from:string;to:string};
const dateToken='(?:\\d{4}[-/]\\d{2}[-/]\\d{2}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{4}|\\d{1,2}[- ](?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[- ]\\d{4})';
const accountPattern=/\b(?:account|a\/c|acct)\s*(?:no\.?|number|id|#)\s*[:.\-]?\s*([A-Z0-9*x•][A-Z0-9*x•-]{2,39})(?=\s|$)/i;
const payrollTitle=/^(?:details of (?:your )?)?POSB Payroll Account(?:\s+Account No\b|$)/i;
const payrollHead=/^date\s+details of transactions\s+withdrawal\s*\(\s*\$\s*\)\s+deposit\s*\(\s*\$\s*\)\s+balance\s*\(\s*\$\s*\)$/i;
const openingLabel=/\b(?:balance brought forward|brought forward balance|opening balance|beginning balance|balance b\/?f|balance brought fwd|previous balance)\b/i;
const closingLabel=/\b(?:(?:total )?balance carried fo(?:r)?ward|closing balance|ending balance|balance c\/?f|balance carried fwd|final balance)\b/i;
const footer=/^(?:messages? for|end of (?:statement|transactions?)|page \d+(?: of \d+)?|please (?:note|check)|total (?:withdrawal|debit|deposit|credit))\b/i;

// Ported from Seah Ying Cong's MIT-licensed bank_statement_parser: a continuation
// ends at a non-transaction marker. Preserve dates and balance cells separately.
const descriptionBoundary=/^(?:sub-total|subtotal|total|new transactions)\b/i;
function headingRole(label:string):Role|undefined {
  const cleaned=label.normalize('NFKC').toLowerCase().replace(/\p{Script=Han}/gu,'').replace(/\([^)]*\)/g,'')
    .replace(/[：:.]/g,'').replace(/[−–—]/g,'-').replace(/\s+/g,' ').trim();
  if(/^(?:transaction|transac\w*)(?: ?date)?$/.test(cleaned)) return 'activity';
  if(/^(?:(?:posting|posted|booking) ?)?date$/.test(cleaned)||cleaned==='posting') return 'date';
  if(/^value(?: date)?$/.test(cleaned)) return 'value';
  if(/^(?:description|particulars|transaction description|details|transactions? details|details of transactions|transaction particulars|narrative)$/.test(cleaned)) return 'description';
  if(/^(?:cheque|check|ref(?:erence)?|cheque no|transaction reference|reference no)$/.test(cleaned)) return 'reference';
  if(/^(?:(?:transaction|signed|net) )?amount(?: [a-z]{3})?$/.test(cleaned)) return 'amount';
  if(/^(?:withdrawals?|debits?|money out|amount debited|debit amount)(?:\s*-)?$/.test(cleaned)) return 'debit';
  if(/^(?:deposits?|credits?|money in|amount credited|credit amount)(?:\s*\+)?$/.test(cleaned)) return 'credit';
  if(/^(?:running )?balance(?: [a-z]{3})?$/.test(cleaned)) return 'balance';
}

// Some PDF producers flatten one printed line to a single text object.
// Recover the exact printed grammar only when column boundaries are gone.
// A normally positioned debit/credit table always keeps its printed signs.
const inlineHeader=/^((?:(?:posting|transaction|booking) )?date) (description|details|particulars) ((?:(?:net|transaction|signed) )?amount(?: \([a-z]{3}\))?) ((?:running )?balance(?: \([a-z]{3}\))?)$/i;
const joinedDeposit=/^((?:transaction |posting )?date) (description|particulars|transaction details) (withdrawals?\s*(?:\(\s*[-−–]\s*\))?\s+deposits?\s*(?:\(\s*\+\s*\))?) (balance(?:\s*\(\s*(?:[a-z]{3}|S\$)\s*\))?)$/i;
const inlineMoney=/(?:^|\s)((?:(?:SGD|USD|CNY|S\$)\s*)?(?:[-+\u2212]?\d[\d,]{0,16}\.\d{2}(?:\s*(?:CR|DR|[-+]))?|\(\d[\d,]{0,16}\.\d{2}\)))$/i;
function inlineCells(line:TextLine,deposit:boolean):Partial<Record<Role,string>> {
  const text=lineText(line).replace(/\s+/g,' ').trim();
  if(text.length>500) throw new Error('malformedStatementRow');
  const balance=inlineMoney.exec(text);
  if(!balance) {
    if(/^\d|[\d,]\.\d{2}/.test(text)) throw new Error('missingStatementBalance');
    return {description:text};
  }
  const body=text.slice(0,balance.index).trim();
  if(deposit&&closingLabel.test(body)) {
    const credit=inlineMoney.exec(body);
    const debit=credit&&inlineMoney.exec(body.slice(0,credit.index).trim());
    if(credit&&debit) {
      const label=body.slice(0,debit.index).trim();
      if(!closingLabel.test(label)||/\d/.test(label)) throw new Error('invalidStatementClosing');
      return {description:label,debit:debit[1],credit:credit[1],balance:balance[1]};
    }
  }
  if(openingLabel.test(body)||closingLabel.test(body)) {
    if(/^\d|[\d,]\.\d{2}/.test(body)) throw new Error('malformedStatementRow');
    return {description:body,balance:balance[1]};
  }
  const movement=inlineMoney.exec(body);
  const prefix=movement&&body.slice(0,movement.index).trim();
  const match=prefix&&/^(\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}(?:[ /-][a-z]{3}|[/-]\d{1,2})(?:[ /-](?:\d{4}|\d{2}))?)\s+(.+)$/i.exec(prefix);
  if(!movement||!match||/\d\.\d{2}/.test(match[2])||/\b(?:EUR|HKD|GBP|AUD|JPY)$/i.test(match[2]))
    throw new Error('malformedStatementRow');
  return {date:match[1],description:match[2],amount:movement[1],balance:balance[1]};
}

function tableHeading(page:TextLine[],index:number) {
  const current=page[index],headings:Heading[]=[];
  const header=lineText(current).replace(/\s+/g,' ').trim();
  const flattened=current.cells.length===1&&inlineHeader.exec(header);
  if(flattened) return (['date','description','amount','balance'] as const).map((role,i):Heading=>
    ({role,x:current.cells[0].x,text:flattened[i+1],inline:true}));
  const next=page[index+1];
  for(const cell of current.cells) {
    const adjacent=next&&next.page===current.page&&current.y-next.y<=15?
      next.cells.find(item=>Math.abs(item.x-cell.x)<=12&&/^date$/i.test(item.text)):undefined;
    const text=adjacent&&/^(?:transaction|posting|value)$/i.test(cell.text)?cell.text+' '+adjacent.text:cell.text;
    const role=headingRole(text);
    if(role) headings.push({x:cell.x,role,text});
  }
  // Some statements use one Date column, others print activity and posting.
  if(!headings.some(item=>item.role==='date')) {
    const onlyDate=headings.find(item=>item.role==='activity');
    if(onlyDate) onlyDate.role='date';
    else if(headings[0]?.role==='value'&&/^value date$/i.test(headings[0].text)) headings[0].role='date';
  }
  const roles=headings.map(item=>item.role);
  if(new Set(roles).size!==roles.length) return null;
  const mandatory=roles.filter(role=>!['value','activity','reference'].includes(role)).join('/');
  if(!['date/description/debit/credit/balance','date/description/credit/debit/balance',
    'date/description/amount/balance'].includes(mandatory)) {
    const joined=joinedDeposit.exec(header);
    if(!joined||roles.includes('debit')&&roles.includes('credit')) return null;
    return (['date','description','amount','balance'] as const).map((role,i):Heading=>
      ({role,x:current.cells[0].x,text:joined[i+1],inline:true}));
  }
  return headings;
}

function adjacentRange(range:Range):Range {
  const from=new Date(range.from+'T00:00:00Z');
  from.setUTCDate(from.getUTCDate()-45);
  return {from:from.toISOString().slice(0,10),to:range.to};
}

function tableCells(line:TextLine,headings:Heading[]) {
  if(headings[0].inline) return inlineCells(line,/^withdrawal/i.test(headings[2].text));
  const result:Partial<Record<Role,string>>={};
  const [left,right]=headings.filter(item=>['debit','credit','amount','balance'].includes(item.role));
  for(const cell of line.cells) {
    const column=headings.findLast(item=>cell.x>=item.x-(item===left?Math.min(32,(right.x-left.x)/2):7));
    if(!column) continue;
    result[column.role]=[result[column.role],cell.text].filter(Boolean).join(' ');
  }
  return result;
}

// Keep explicit direction separate from unsigned magnitudes. A plain amount
// in a single column is usable only with an independent printed balance.
function printedMoney(raw:string,currency:Currency) {
  const value=raw.trim().replace(/\u2212/g,'-').replace(/^(SGD|USD|CNY|S\$)\s*/i,(_,code:string)=>{
    if(code.toUpperCase().replace(/^S\$$/,'SGD')!==currency) throw new Error('unknownStatementCurrency');
    return '';
  });
  const suffix=/^([\d,.]+)\s*(DR|CR|-|\+)$/i.exec(value);
  if(suffix) return {units:amount(suffix[1])*(/^(?:DR|-)$/i.test(suffix[2])?-1n:1n),explicit:true};
  if(/^\(-/.test(value)||value.startsWith('+')&&!/^\+\d/.test(value)) throw new Error('invalidDocumentAmount');
  return {units:amount(value.replace(/^\+/,'')),explicit:/^[-+(]/.test(value)};
}

function singleAmount(raw:string,previous:bigint,observed:bigint|undefined,currency:Currency) {
  if(observed===undefined) throw new Error('missingStatementBalance');
  const {units,explicit}=printedMoney(raw,currency);
  if(explicit) return units;
  const change=observed-previous;
  if(units!==change&&units!==-change) throw new Error('invalidStatementDirection');
  return change;
}

const shortMonths=(text:string)=>text.replace(/\b(?:January|February|March|April|June|July|August|September|Sept|October|November|December)\b/gi,word=>word.slice(0,3));

function printedDate(value:string,range?:Range):string {
  value=shortMonths(value);
  value=value.trim().replace(/^(\d{1,2})([A-Za-z]{3})\b/,'$1 $2');
  const short=range&&/^(\d{1,2}[- /](?:[A-Za-z]{3}|\d{1,2}))[- /](\d{2})$/.exec(value);
  if(short) {
    const result=printedDate(short[1],range);
    if(result.slice(2,4)!==short[2]) throw new Error('invalidDocumentDate');
    return result;
  }
  const numeric=/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value.trim());
  if(numeric) {
    const day=numeric[3]+'-'+numeric[2].padStart(2,'0')+'-'+numeric[1].padStart(2,'0');
    if(isDate(day)) return day;
    throw new Error('invalidDocumentDate');
  }
  try {return calendar(value.trim());}
  catch(error) {
    if(!range||!/^\d{1,2}[- /](?:[A-Za-z]{3}|\d{1,2})$/.test(value.trim())) throw error;
    const possible=[];
    for(const year of new Set([range.from.slice(0,4),range.to.slice(0,4)])) {
      try {
        const date=/[A-Za-z]/.test(value)?calendar(value.replace(/[-/]/g,' ')+' '+year):printedDate(value.replace(/ /g,'/')+'/'+year);
        if(date>=range.from&&date<=range.to) possible.push(date);
      } catch { /* Invalid occurrences cannot establish a booking date. */ }
    }
    if(possible.length!==1) throw new Error('invalidDocumentDate');
    return possible[0];
  }
}

function statementRange(lines:TextLine[],payroll=false):Range {
  const content=lines.map(line=>shortMonths(lineText(line)).replace(/\s+/g,' '));
  const labelled=content.filter(line=>/^(?:statement period|for the period of)\b/i.test(line));
  if(labelled.length) {
    const ranges=labelled.map(line=>{
      const match=new RegExp('^(?:statement period|for the period of)\\s*:?\\s*('+dateToken+')\\s*(?:to|through|[–—-])\\s*('+dateToken+')$','i').exec(line);
      if(!match) throw new Error('invalidStatementPeriod');
      return {from:printedDate(match[1]),to:printedDate(match[2])};
    });
    const first=ranges[0];
    if(first.from>first.to) throw new Error('invalidStatementPeriod');
    if(ranges.some(r=>r.from!==first.from||r.to!==first.to)) throw new Error('ambiguousStatementPeriod');
    if(payroll&&content.some(line=>/^as at\b/i.test(line)&&printedDate(line.replace(/^as at\s*:?\s*/i,''))!==first.to))
      throw new Error('ambiguousStatementPeriod');
    return first;
  }
  if(payroll) {
    const asAt=new RegExp('^as at\\s*:?\\s*('+dateToken+')$','i');
    const dates=new Set(content.flatMap(text=>{
      const match=asAt.exec(text);
      return match?[printedDate(match[1])]:[];
    }));
    if(!dates.size) throw new Error('missingStatementPeriod');
    if(dates.size!==1) throw new Error('ambiguousStatementPeriod');
    const [to]=dates;
    const next=new Date(Date.parse(to)+86400000);
    if(next.getUTCDate()!==1) throw new Error('invalidStatementPeriod');
    return {from:to.slice(0,7)+'-01',to};
  }
  const explicit=content.flatMap(line=>{
    const match=new RegExp('('+dateToken+')\\s*(?:to|through|[–—]|\\s-\\s)\\s*('+dateToken+')','i').exec(line);
    return match?[{from:printedDate(match[1]),to:printedDate(match[2])}]:[];
  });
  if(explicit.length) {
    const first=explicit[0];
    if(first.from>first.to||explicit.some(item=>item.from!==first.from||item.to!==first.to)) throw new Error('ambiguousStatementPeriod');
    return first;
  }
  const dates=content.flatMap(line=>{
    const match=new RegExp('(?:statement (?:as of|as at|date)|account summary as (?:of|at))\\s*:?\\s*('+dateToken+')','i').exec(line);
    return match?[printedDate(match[1])]:[];
  });
  if(new Set(dates).size!==1) throw new Error('missingStatementPeriod');
  const to=dates[0],end=new Date(to+'T00:00:00Z');
  end.setUTCDate(end.getUTCDate()+1);
  if(end.getUTCDate()!==1) throw new Error('missingStatementPeriod');
  return {from:to.slice(0,7)+'-01',to};
}

export function geometryBankStatement(lines:TextLine[],confirmDbs=false,
  fixes?:ReadonlyMap<string,{field:DateIssue['field'];date:string}>):ExtractedDocument {
  const whole=lines.map(lineText);
  const imprint=lines.filter(line=>line.page===1).slice(0,26).flatMap(line=>line.cells.map(item=>item.text));
  const headers=new Map<number,Heading[]>();
  for(const index of lines.keys()) {
    const found=tableHeading(lines,index);
    if(found) headers.set(index,found);
  }
  const headerIndices=[...headers.keys()];
  if(!headerIndices.length) throw new UnsupportedLayout();
  // Consolidated statements can have a cover and an account summary before
  // the first deposit table. Limit issuer evidence to account headings and
  // issuer imprints. A transfer mentioning a bank is not a bank heading.
  const firstHeader=headerIndices[0];
  const lead=lines.slice(0,firstHeader).map(lineText);
  const masthead=lines.slice(0,firstHeader).flatMap(line=>line.cells.map(cell=>cell.text));
  const ocbc=masthead.some(text=>/^(?:OCBC(?: Bank)?\b|Oversea.Chinese Banking)/i.test(text));
  const uob=masthead.some(text=>/^(?:UOB(?: Bank| One Account| Statement)?(?:$| [–-])|United Overseas Bank\b)/i.test(text));
  if(uob&&lead.some(text=>/\b(?:card statement|credit card|card account|loan statement)\b/i.test(text))) throw new UnsupportedLayout();
  const payroll=lead.slice(-6).some(text=>payrollTitle.test(text))&&payrollHead.test(whole[firstHeader]);
  const brand=lead.slice(-8).findLast(text=>/^(?:POSB|DBS)\b/i.test(text)&&accountPattern.test(text));
  const dbs=payroll||!!brand||masthead.some(text=>/^(?:DBS|POSB)(?:\/POSB|\b)/i.test(text))||
    lead.some(text=>/^(?:DBS Bank (?:Ltd|Limited)\b|(?:www\.)?(?:dbs|posb)\.com\.sg(?:\/|$))/i.test(text));
  if(confirmDbs) {
    if(dbs||ocbc||uob||lead.some(text=>/\b(?:OCBC|UOB|HSBC|CITIBANK|STANDARD CHARTERED|MAYBANK|CARD STATEMENT)\b/i.test(text))||
      !headerIndices.every(index=>joinedDeposit.test(whole[index].replace(/\s+/g,' ').trim()))) throw new UnsupportedLayout();
  } else if([ocbc,dbs,uob].filter(Boolean).length!==1) throw new UnsupportedLayout();
  const firstDate=headers.get(firstHeader)!.find(column=>column.role==='date');
  const valueOnly=firstDate?.text.toLowerCase()==='value date';
  const wealthDeposits=ocbc&&valueOnly&&lead.some(text=>/^transaction activity\b.*\bdeposits\b/i.test(text));
  if(valueOnly&&!wealthDeposits) throw new UnsupportedLayout();
  const depositId=/\b(?:savings|current) account\s*:\s*([\d-]{6,30})$/i;
  const periodLines=wealthDeposits?lines.filter(line=>/^for the period of\b/i.test(lineText(line))):
    payroll?lines.slice(0,firstHeader):lines;
  const range=statementRange(periodLines,payroll);
  const activityRange=adjacentRange(range);
  // A single DATE on a monthly payroll statement can describe activity at
  // the previous cut-off. Keep the printed date. The ledger allocation is
  // distinct from a bank-confirmed booking date and requires user review.
  const cutoff=payroll&&!lead.some(text=>/^(?:statement period|for the period of)\b/i.test(text))?
    new Date(Date.parse(range.from)-86400000).toISOString().slice(0,10):undefined;
  const issues:DateIssue[]=[];
  let lastDate='',pageLine=0,skipContinuation=false;
  const accountBrand=lines.slice(Math.max(0,firstHeader-8),firstHeader)
    .filter(line=>line.page===lines[firstHeader].page&&accountPattern.test(lineText(line)))
    .map(line=>/^(DBS|POSB)\s/i.exec(lineText(line))?.[1].toUpperCase()).filter(Boolean).at(-1);
  const institution=uob?'UOB':ocbc?'OCBC':confirmDbs?'DBS/POSB':payroll?'POSB':accountBrand??(imprint.some(text=>/^POSB(?:$|[ \u2013\u2014-])/i.test(text))?'POSB':'DBS');
  const accountCodes=new Set<string>();
  const rows:BankRow[]=[];
  const mismatch:string[]=[];
  const occurrence=new Map<string,number>();
  let previous:bigint|undefined,opening:bigint|undefined,closing:bigint|undefined,reportLocator:string|undefined;
  let account='',currency:Currency|undefined,edges:Heading[]|null=null,entered=false,closed=false;
  let page=0,rowNumber=0,withdrawals=0n,deposits=0n,pageDebits=0n,pageCredits=0n,carryPage=0;
  let lastTablePage=0,totalPage=0,depositUnitRow=-1,depositAccountRow=-1;
  const cardRefs=new Set<string>();
  const explicitCurrencies=new Set<string>(whole.flatMap(text=>{
    const match=/\b(?:account )?currency(?: code)?(?:\s*:\s*|\s+)([A-Z]{3})(?=\s*$|[ \t]+(?:account|a\/c)\b)/i.exec(text);
    if(match) return [match[1].toUpperCase()];
    return /^(?:currency\s*:?\s*)?singapore dollars?$/i.test(text)?['SGD' as const]:[];
  }));
  for(const [index,line] of lines.entries()) {
    if(line.page!==page) {page=line.page;rowNumber=0;pageLine=0;edges=null;entered=false;pageDebits=0n;pageCredits=0n;}
    const text=lineText(line);
    pageLine++;
    if(wealthDeposits) {
      if(index===depositUnitRow||index===depositAccountRow) continue;
      if(depositId.test(text)&&lastTablePage) throw new Error('multipleBankSections');
    }
    const headingAccount=accountPattern.exec(text);
    if(headingAccount) {
      const next=headingAccount[1].toUpperCase();
      if(account!==next) {edges=null;entered=false;}
      account=next;
    }
    const heading=headers.get(index);
    if(heading) {
      const printed=new Set<string>(explicitCurrencies);
      if(wealthDeposits) {
        // Wealth reports print Value/date and the three units on separate
        // baselines. Only a full deposit table can create cash movements.
        const units=lines[index+1],title=lines[index+2];
        if(heading.map(cell=>cell.role).join('/')!=='date/description/debit/credit/balance'||
          !/^value date$/i.test(heading[0].text)||units?.page!==page||title?.page!==page||
          !/^date\s+[A-Z]{3}\s+[A-Z]{3}\s+[A-Z]{3}$/i.test(lineText(units))) throw new Error('incompleteStatementTable');
        for(const code of lineText(units).split(/\s+/).slice(1)) printed.add(code.toUpperCase());
        // Amounts are right aligned. Large values can start left of their headings.
        const margin=Math.min(32,(heading[4].x-heading[3].x)/3);
        for(const col of heading.slice(2)) col.x-=margin;
        const id=depositId.exec(lineText(title))?.[1];
        if(!id||!/[0-9]/.test(id)) throw new Error('missingStatementAccount');
        if(lastTablePage&&(id!==account||closed||page!==lastTablePage+1)) throw new Error('multipleBankSections');
        lastTablePage=page;
        account=id;
        depositUnitRow=index+1;
        depositAccountRow=index+2;
      }
      if(!account) throw new Error('missingStatementAccount');
      if(payroll) {
        // The bare dollar sign is scoped to this particular SGD product.
        // Never infer a currency from "$" on arbitrary bank statements.
        const title=lines.slice(Math.max(0,index-6),index).findLast(item=>item.page===page&&payrollTitle.test(lineText(item)));
        if(!title||!accountPattern.test(lineText(title))||!payrollHead.test(text)||!/\d/.test(account)||
          totalPage||lastTablePage&&(!closed||carryPage!==lastTablePage||page!==lastTablePage+1))
          throw new Error('incompleteStatementTable');
        lastTablePage=page;
        printed.add('SGD');
      }
      // PDF.js can emit "Balance" and "(SGD)" in separate cells.
      const units=/\(\s*([a-z]{3}|S\$)\s*\)|\b(?:balance|amount|withdrawal|deposit|debit|credit)\s+([a-z]{3}|S\$)(?=\s|$)/gi;
      for(const match of text.matchAll(units)) {
        const code=(match[1]??match[2]).toUpperCase();
        printed.add(code==='S$'?'SGD':code);
      }
      const [headingCurrency]=printed;
      if(printed.size!==1||!currencies.includes(headingCurrency as Currency)) throw new Error('unknownStatementCurrency');
      if(currency&&headingCurrency!==currency) throw new Error('multipleBankSections');
      currency=headingCurrency as Currency;
      edges=heading;
      entered=Boolean(opening!==undefined&&!closed&&accountCodes.has(account));
      continue;
    }
    if(!edges||!currency) continue;
    if(footer.test(text)&&!(wealthDeposits&&/^total withdrawals?\b/i.test(text))) {edges=null;continue;}
    if(!openingLabel.test(text)&&whole[index-1]&&headers.has(index-1)&&/^date(?:\s+date)?(?:\s+(?:SGD|USD|CNY))?$/i.test(text)) continue;
    const cells=tableCells(line,edges);
    const money=(value:string)=>printedMoney(value,currency!).units;
    const hasMovement=cells.debit||cells.credit||cells.amount;
    if(wealthDeposits&&/^total\s+interest\b/i.test(cells.description??'')&&totalPage&&!cells.date&&!cells.debit&&!cells.balance) continue;
    if((wealthDeposits&&/^total withdrawals?\s*\/\s*deposits?$/i.test(cells.description??''))||(payroll&&/^total\s*:?$/i.test(cells.description??''))) {
      if(!entered||totalPage||cells.date||cells.balance||!cells.debit||!cells.credit)
        throw new Error('invalidStatementTotals');
      if(money(cells.debit)!==withdrawals||money(cells.credit)!==deposits) mismatch.push('printed-totals-P'+page);
      totalPage=page;
      continue;
    }
    if((payroll||wealthDeposits)&&totalPage&&!closingLabel.test(text)) throw new Error('invalidStatementClosing');
    if(openingLabel.test(text)&&cells.balance&&(!cells.date||!/\d/.test(cells.date)&&openingLabel.test(cells.date))) {
      if(hasMovement) throw new Error('invalidStatementOpening');
      const reported=money(cells.balance);
      accountCodes.add(account);
      if(accountCodes.size!==1||closed&&(!carryPage||carryPage>=page)) throw new Error('multipleBankSections');
      closed=false;
      if(opening===undefined) {opening=reported;reportLocator='P'+page;}
      else if(previous!==reported) mismatch.push('page-opening-P'+page);
      previous=reported;entered=true;
      continue;
    }
    if(!entered) {
      if(cells.date&&hasMovement) throw new Error('missingStatementOpening');
      continue;
    }
    if(closingLabel.test(text)&&cells.balance&&(!cells.date||!/\d/.test(cells.date)&&closingLabel.test(cells.date))) {
      if(wealthDeposits&&(!totalPage||!/^ending balance$/i.test(cells.description??''))) throw new Error('invalidStatementClosing');
      if(cells.amount) throw new Error('invalidStatementClosing');
      const reported=money(cells.balance);
      const debit=cells.debit?money(cells.debit):undefined,credit=cells.credit?money(cells.credit):undefined;
      const totalOk=(debit===undefined||debit===withdrawals)&&(credit===undefined||credit===deposits);
      const pageOk=(debit===undefined||debit===pageDebits)&&(credit===undefined||credit===pageCredits);
      if(!totalOk&&!pageOk) mismatch.push('printed-totals-P'+page);
      if(previous!==reported) mismatch.push(payroll&&!totalPage?'page-closing-P'+page:'closing');
      closing=reported;closed=true;carryPage=/carried (?:fo(?:r)?ward|fwd)|balance c\/?f/i.test(text)?page:0;edges=null;continue;
    }
    if(!cells.date&&!hasMovement) {
      if(cells.activity||cells.value) throw new Error('missingStatementRowDate');
      if(skipContinuation&&!cells.balance) continue;
      if(cells.description&&!hasMovement&&!cells.balance&&rows.at(-1)?.location?.page===page) {
        if(!descriptionBoundary.test(cells.description)) {
          const previousRow=rows.at(-1)!;
          if(payroll&&/^debit card transaction\b/i.test(previousRow.description)) {
            // The card number and the transaction reference occupy different
            // continuation lines. Keep the latter as a fingerprint, not a memo.
            if(/^(?:\d{4}-){3}\d{4}$/.test(cells.description)) continue;
            if(/^\d{15}$/.test(cells.description)) {
              if(cardRefs.has(cells.description)||!previousRow.referenceKind) throw new Error('duplicateStatementReference');
              cardRefs.add(cells.description);
              previousRow.reference='posb-card/'+cells.description;
              previousRow.referenceKind=undefined;
              continue;
            }
          }
          previousRow.description=statementDescription(previousRow.description+' '+cells.description);
          previousRow.type=classify(previousRow.description,BigInt(previousRow.amount));
        }
      } else if(hasMovement||cells.balance) throw new Error('missingStatementRowDate');
      continue;
    }
    const observed=cells.balance?money(cells.balance):undefined;
    let signed:bigint;
    if(cells.amount) signed=singleAmount(cells.amount,previous!,observed,currency);
    else {
      const debit=cells.debit?money(cells.debit):0n,credit=cells.credit?money(cells.credit):0n;
      if(debit<0n||credit<0n||Boolean(debit)===Boolean(credit)) throw new Error('invalidStatementDirection');
      signed=credit-debit;
    }
    if(!signed) throw new Error('invalidStatementDirection');
    if(signed<0n) {withdrawals-=signed;pageDebits-=signed;}
    else {deposits+=signed;pageCredits+=signed;}
    const running=previous!+signed;
    const location={page,row:++rowNumber,y:Math.round(line.y)};
    if(observed!==undefined&&running!==observed) mismatch.push(`P${page}:R${rowNumber}`);
    previous=running;
    const description=statementDescription(cells.description??'');
    if(!description) throw new Error('malformedStatementRow');
    const fix=fixes?.get(page+':'+pageLine);
    if(fix) {
      if(!isDate(fix.date)||fix.date<range.from||fix.date>range.to) throw new Error('invalidDocumentDate');
      cells[fix.field]=fix.date;
    }
    let field:DateIssue['field']='date';
    let posted:string,activity:string|undefined,value:string|undefined,allocated=false;
    try {
      if(!cells.date) throw new Error('missingStatementRowDate');
      const date=printedDate(cells.date,cutoff?{from:cutoff,to:range.to}:range);
      allocated=date===cutoff&&!cells.activity&&!cells.value&&page===lines[firstHeader].page;
      if(date<lastDate||date>range.to||date<range.from&&!allocated) throw new Error('invalidStatementBookingDate');
      posted=allocated?range.from:date;
      lastDate=date;
      field='activity';
      activity=allocated?date:cells.activity?printedDate(cells.activity,activityRange):
        edges.find(edge=>edge.role==='date')?.text.toLowerCase().includes('transaction')?posted:undefined;
      field='value';
      value=wealthDeposits?date:cells.value?printedDate(cells.value,activityRange):undefined;
    } catch(error) {
      const code=error instanceof Error?error.message:'';
      if(code!=='invalidDocumentDate'&&code!=='invalidStatementBookingDate'&&code!=='missingStatementRowDate') throw error;
      issues.push({code,field,page,line:pageLine});
      skipContinuation=true;
      continue;
    }
    skipContinuation=false;
    const signature=(allocated?activity:posted)+'/'+String(signed)+'/'+String(running);
    const n=(occurrence.get(signature)??0)+1;
    occurrence.set(signature,n);
    const type=classify(description,signed);
    const referenceLabel=edges.find(item=>item.role==='reference')?.text??'';
    const bankReference=/ref/i.test(referenceLabel)&&/^[A-Z0-9][A-Z0-9_.:/-]{2,49}$/i.test(cells.reference??'')?cells.reference:undefined;
    rows.push({institution,account,reference:bankReference??'observed/'+signature+'/'+n,referenceKind:bankReference?undefined:'observed',
      posted,dateFix:fix?.field,activity:activity?{date:activity}:undefined,allocation:allocated?'period-start':undefined,
      value,currency,amount:String(signed),balance:String(running),
      observedBalance:observed===undefined?undefined:String(observed),type,description,location});
  }
  if(issues.length) throw new BankDateError(issues,rows,range,institution);
  if(rows.some(row=>row.allocation)&&rows.every(row=>row.allocation)) throw new Error('invalidStatementBookingDate');
  if(!closed||opening===undefined||closing===undefined||!currency||!reportLocator||accountCodes.size!==1||rows.length>1000||
    (payroll||wealthDeposits)&&(!totalPage||totalPage!==lastTablePage||!rows.length)) {
    throw new Error('incompleteStatementTable');
  }
  const id=[...accountCodes][0];
  if(rows.some(row=>row.account!==id)) throw new Error('multipleBankSections');
  const discrepancy=closing-opening-deposits+withdrawals;
  if((confirmDbs||uob)&&(!rows.length||!/\d/.test(id)||discrepancy!==0n||mismatch.length||
    rows.some(row=>row.observedBalance===undefined))) throw new Error('invalidStatementBalance');
  // Some exports place the shared transfer ID on a continuation line.
  // Conflicting identifiers cannot authorize an automatic match.
  for(const row of rows) if(row.type==='transfer') {
    const refs=new Set(Array.from(row.description.matchAll(/\b(?:transfer\s+)?ref(?:erence)?\s*[:#]\s*([A-Z0-9_.:-]{3,50})(?=\s|$)/gi),m=>m[1]));
    row.transferRef=refs.size===1?[...refs][0]:undefined;
  }
  return {parser:geometryBankParser,rows,reportLocator,statementCheck:{discrepancy:String(discrepancy),mismatch},
    report:{format:'aurum-balance-v1',institution,account:id,currency,...range,opening:String(opening),closing:String(closing)}};
}

export async function protectBankAccount(result:ExtractedDocument) {
  if(result.parser!==geometryBankParser||!result.report) return result;
  const {account,institution}=result.report;
  const alias=await accountAlias(institution,account);
  const rows=result.rows&&await Promise.all(result.rows.map(async row=>{
    const reference=/^posb-card\/\d{15}$/.test(row.reference)?
      'card/'+(await accountAlias(alias,row.reference)).slice(4):row.reference;
    return {...row,reference,account:alias};
  }));
  return {...result,report:{...result.report,account:alias},rows};
}
