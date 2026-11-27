import {amount,cellsFor,namedColumns,documentMoment,field,lineText,period,timeZone} from './layout.ts';
import {UnsupportedLayout,type TextLine} from './pdf-text.ts';
import {brokerageSchema,type BrokerageStatement} from '../broker.ts';
import type {Currency} from '../../core.ts';

const fillsHeader=[
  ['trade date','transaction date','trade time'],['symbol','stock code','ticker'],['side','direction','action'],
  ['quantity','filled quantity','executed quantity'],['price','trade price','execution price'],
  ['fees','commission','total fees'],['currency','settlement currency'],['trade id','deal id','execution id']
] as const;
const holdings=[
  ['symbol','stock code'],['currency'],['opening quantity','beginning quantity'],
  ['closing quantity','ending quantity'],['market value','closing market value']
] as const;

export function brokerStatement(lines:TextLine[]) {
  const imprint=lines.filter(line=>line.page===1).slice(0,32).map(lineText);
  const tiger=imprint.some(text=>/^Tiger(?: Brokers)?\b/i.test(text));
  const moomoo=imprint.some(text=>/^Moomoo\b/i.test(text));
  if(tiger===moomoo||!imprint.some(text=>/\b(?:statement|trade confirmation|monthly report)\b/i.test(text))||
    !lines.some(line=>namedColumns(line,fillsHeader)||namedColumns(line,holdings))) throw new UnsupportedLayout();
  const broker=tiger?'Tiger':'Moomoo';
  const range=period(field(lines,'Statement Period:'));
  const zone=timeZone(lines);
  const fills:BrokerageStatement['fills']=[],positions:BrokerageStatement['positions']=[];
  let table:null|{kind:'fills'|'positions';edges:number[]}=null;
  let currentPage=0,lineIndex=0,fillHeader=false,holdingsHeader=false;
  for(const line of lines) {
    if(currentPage!==line.page) {currentPage=line.page;lineIndex=0;table=null;}
    lineIndex++;
    const order=namedColumns(line,fillsHeader),marks=namedColumns(line,holdings);
    if(order) {table={kind:'fills',edges:order};fillHeader=true;continue;}
    if(marks) {table={kind:'positions',edges:marks};holdingsHeader=true;continue;}
    if(/^(?:Page \d|End of|Totals|Holdings|Transactions|Cash Activity)\b/i.test(lineText(line))) {table=null;continue;}
    if(!table) continue;
    const fields=cellsFor(line,table.edges);
    const locator=`P${line.page}:R${lineIndex}`;
    if(table.kind==='fills') {
      const [date,symbol,direction,quantity,price,fee,currency,reference]=fields;
      const side=direction.toLowerCase();
      if(side!=='buy'&&side!=='sell') throw new Error('unsupportedBrokerAction');
      fills.push({reference,symbol,side,quantity,price,fee:String(amount(fee)),currency:currency as Currency,activity:documentMoment(date,zone),locator});
    } else {
      const [symbol,currency,opening,closing,value]=fields;
      positions.push({symbol,currency:currency as Currency,opening,closing,marketValue:String(amount(value)),locator});
    }
  }
  if(!fillHeader||!holdingsHeader||(!fills.length&&!positions.length)) throw new UnsupportedLayout();
  return {parser:broker.toLowerCase()+'-statement-text-v1',
    brokerage:brokerageSchema.parse({broker,account:field(lines,'Account ID:'),...range,fills,positions})};
}
