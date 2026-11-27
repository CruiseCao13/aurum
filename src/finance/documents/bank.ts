import type {BankRow,EvidenceDocument} from '../evidence.ts';
import {amount,calendar,cellsFor,columns,field,lineText,period} from './layout.ts';
import {UnsupportedLayout,type TextLine} from './pdf-text.ts';
import {currencies, type Currency} from '../../core.ts';

const header = ['Transaction Date','Posting Date','Value Date','Transaction Reference','Description','Withdrawal','Deposit','Balance'];
const accountId = /^[a-zA-Z0-9_.:-]{1,80}$/;

export type ExtractedDocument = Pick<EvidenceDocument,'parser'|'rows'|'report'|'payroll'|'observations'|'wealth'|'statementCheck'|'reportLocator'>;

export function bankStatement(lines:TextLine[]):ExtractedDocument {
  const posb = lines.some(line => /^POSB (?:Bank )?Statement of Account$/i.test(lineText(line)));
  const dbs = lines.some(line => /^DBS (?:Bank )?Statement of Account$/i.test(lineText(line)));
  if (!posb && !dbs) throw new UnsupportedLayout();
  if (posb && dbs) throw new Error('ambiguousStatementIssuer');
  const institution = posb ? 'POSB' : 'DBS';
  const account = field(lines,'Account ID:');
  const currency = field(lines,'Currency:') as Currency;
  if (!accountId.test(account) || !currencies.includes(currency)) throw new Error('invalidStatementAccount');
  const range = period(field(lines,'Statement Period:'));
  const opening = amount(field(lines,'Balance Brought Forward:'));
  const closing = amount(field(lines,'Balance Carried Forward:'));
  const report = {format:'aurum-balance-v1' as const,institution,account,currency,...range,opening:String(opening),closing:String(closing)};
  const rows:BankRow[] = [];
  const mismatch:string[] = [];
  let previous = opening;
  let page = 0;
  let row = 0;
  let edges:number[] | null = null;
  let headers = 0;
  let lastDay = range.from;
  for (const line of lines) {
    if (page !== line.page) {page=line.page;row=0;edges=null;}
    const found = columns(line,header);
    if (found) {edges=found;headers++;continue;}
    const text = lineText(line);
    if (/^(?:Balance Carried Forward:|Page \d+ of \d+|End of Statement)/.test(text)) {edges=null;continue;}
    if (!edges) continue;
    const [trade,posted,value,reference,description,withdrawal,deposit,balance] = cellsFor(line,edges);
    if (!trade && !posted && !value && !reference && !withdrawal && !deposit && !balance && description && rows.at(-1)?.location?.page === page) {
      rows.at(-1)!.description += ' '+description;
      continue;
    }
    if (!accountId.test(reference) || Boolean(withdrawal) === Boolean(deposit)) throw new Error('malformedStatementRow');
    const activity = calendar(trade);
    const booking = calendar(posted);
    if (booking < range.from || booking > range.to || booking < lastDay) throw new Error('invalidStatementBookingDate');
    lastDay = booking;
    const delta = amount(withdrawal || deposit);
    if (delta <= 0n) throw new Error('invalidStatementDirection');
    const signed = withdrawal ? -delta : delta;
    const running = amount(balance);
    const locator = `P${page}:R${++row}`;
    if (previous+signed !== running) mismatch.push(locator);
    previous = running;
    const type = /^SALARY\b/i.test(description) && signed > 0n ? 'salary' :
      /^INTEREST\b/i.test(description) && signed > 0n ? 'interest' :
      /^CARD PURCHASE\b/i.test(description) && signed < 0n ? 'expense' : 'unknown';
    rows.push({institution,account,reference,activity:{date:activity},posted:booking,value:value ? calendar(value) : undefined,
      currency,amount:String(signed),balance:String(running),type,description,location:{page,row,y:Math.round(line.y)}});
  }
  if (!headers || rows.length > 250 || new Set(rows.map(row => row.reference)).size !== rows.length) throw new Error('invalidStatementTable');
  const discrepancy = closing-opening-rows.reduce((sum,row) => sum+BigInt(row.amount),0n);
  if (previous !== closing) mismatch.push('closing');
  return {parser:'dbs-posb-text-v1',rows,report,reportLocator:'P'+lines.find(line => lineText(line).startsWith('Balance Brought Forward:'))!.page,
    statementCheck:{discrepancy:String(discrepancy),mismatch}};
}
