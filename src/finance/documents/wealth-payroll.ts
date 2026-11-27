import {currencies,type Currency} from '../../core.ts';
import {payroll,payrollTotals} from '../payroll.ts';
import type {ExtractedDocument} from './bank.ts';
import {amount,calendar,cellsFor,columns,field,lineText} from './layout.ts';
import {UnsupportedLayout,type TextLine} from './pdf-text.ts';

export function ocbcWealth(lines:TextLine[]):ExtractedDocument {
  if (!lines.some(line => /^OCBC Wealth Report$/i.test(lineText(line)))) throw new UnsupportedLayout();
  const asOf = calendar(field(lines,'Report Date:'));
  const positions:NonNullable<ExtractedDocument['wealth']>['positions'] = [];
  let edges:number[] | null = null;
  let page = 0;
  let row = 0;
  for (const line of lines) {
    if (line.page !== page) {page=line.page;row=0;edges=null;}
    const found = columns(line,['Account ID','Product','Currency','Reported Balance']);
    if (found) {edges=found;continue;}
    if (/^(?:End of Wealth Report|Page \d+)/.test(lineText(line))) {edges=null;continue;}
    if (!edges) continue;
    const [account,product,currency,value] = cellsFor(line,edges);
    if (!account || !product || !currencies.includes(currency as Currency)) throw new Error('invalidWealthRow');
    positions.push({account,product,currency:currency as Currency,balance:String(amount(value)),locator:`P${page}:R${++row}`});
  }
  if (!positions.length || positions.length > 250) throw new Error('invalidWealthReport');
  return {parser:'ocbc-wealth-text-v1',wealth:{asOf,positions}};
}

const payTypes = {
  'basic pay':'base','fixed allowance':'fixedAllowance','overtime':'overtime','off day overtime':'offDayOvertime',
  'rest day':'restDay','shift':'shift','split shift':'splitShift','allowance':'allowance','bonus':'bonus',
  'thirteenth month':'thirteenth','salary arrears':'arrears','deduction':'deduction'
} as const;
export function smrtPayslip(lines:TextLine[]):ExtractedDocument {
  if (!lines.some(line => line.page === 1 && /^SMRT Payslip$/i.test(lineText(line)))) throw new UnsupportedLayout();
  if (lines.some(line => line.page !== 1)) throw new Error('unsupportedPayslipPages');
  const payLines = [];
  let edges:number[] | null = null;
  for (const line of lines) {
    const found = columns(line,['Description','Work Month','Hours','Multiplier','Rate','Amount']);
    if (found) {edges=found;continue;}
    if (/^(?:Gross Pay:|Deductions:|Net Pay:|Page \d+)/.test(lineText(line))) {edges=null;continue;}
    if (!edges) continue;
    const [description,workMonth,hours,multiplier,rate,value] = cellsFor(line,edges);
    const type = payTypes[description.toLowerCase() as keyof typeof payTypes];
    const paid = amount(value);
    if (!type || paid < 0n) throw new Error('invalidPayslipLine');
    payLines.push({type,workMonth,hours:hours || undefined,multiplier:multiplier || undefined,rate:rate || undefined,paid:String(paid)});
  }
  const slip = payroll.parse({
    id:field(lines,'Payroll ID:'),currency:field(lines,'Currency:'),paidOn:{date:calendar(field(lines,'Paid On:'))},
    bankReference:field(lines,'Bank Reference:'),gross:String(amount(field(lines,'Gross Pay:'))),
    net:String(amount(field(lines,'Net Pay:'))),lines:payLines
  });
  const totals=payrollTotals(slip);
  if (totals.gross-totals.net !== amount(field(lines,'Deductions:'))) throw new Error('invalidPayslipDeductions');
  return {parser:'smrt-payroll-text-v1',payroll:{format:'aurum-payroll-v1',institution:'SMRT',account:field(lines,'Account ID:'),slip}};
}
