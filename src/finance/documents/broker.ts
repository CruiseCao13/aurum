import {amount,cellsFor,columns,documentMoment,field,lineText,period,timeZone} from './layout.ts';
import {UnsupportedLayout,type TextLine} from './pdf-text.ts';
import {brokerageSchema,type BrokerageStatement} from '../broker.ts';
import type {Currency} from '../../core.ts';

const dialects=[
  {name:'Tiger',title:/^Tiger Brokers (?:Monthly |Account )Statement$/i,
    fills:['Trade Date','Symbol','Side','Quantity','Price','Fees','Currency','Trade ID']},
  {name:'Moomoo',title:/^Moomoo (?:Monthly |Account )Statement$/i,
    fills:['Transaction Date','Stock Code','Direction','Quantity','Trade Price','Commission','Currency','Deal ID']}
] as const;
const holdings=['Symbol','Currency','Opening Quantity','Closing Quantity','Market Value'];
export function brokerStatement(lines:TextLine[]) {
  const dialect=dialects.find(item=>lines.some(line=>item.title.test(lineText(line))));
  if(!dialect) throw new UnsupportedLayout();
  const range=period(field(lines,'Statement Period:'));
  const zone=timeZone(lines);
  const fills:BrokerageStatement['fills']=[],positions:BrokerageStatement['positions']=[];
  let table:null|{kind:'fills'|'positions';edges:number[]}=null;
  let currentPage=0,lineIndex=0,fillHeader=false,holdingsHeader=false;
  for(const line of lines) {
    if(currentPage!==line.page) {currentPage=line.page;lineIndex=0;table=null;}
    lineIndex++;
    const order=columns(line,dialect.fills),marks=columns(line,holdings);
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
  return {parser:dialect.name.toLowerCase()+'-statement-text-v1',
    brokerage:brokerageSchema.parse({broker:dialect.name,account:field(lines,'Account ID:'),...range,fills,positions})};
}
