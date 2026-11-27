import {isDate,parseAmount} from '../../core.ts';
import type {TextLine} from './pdf-text.ts';

export const lineText = (line:TextLine) => line.cells.map(cell => cell.text).join(' ');
const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];

export function calendar(value:string) {
  if (isDate(value)) return value;
  const match = /^(\d{1,2})[- ]([a-z]{3})[- ](\d{4})$/i.exec(value);
  if (!match) throw new Error('invalidDocumentDate');
  const month = months.indexOf(match[2].toUpperCase())+1;
  const day = `${match[3]}-${String(month).padStart(2,'0')}-${match[1].padStart(2,'0')}`;
  if (!month || !isDate(day)) throw new Error('invalidDocumentDate');
  return day;
}

export function amount(value:string) {
  const raw = value.trim().replace(/^\((.+)\)$/,'-$1');
  if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(raw)) throw new Error('invalidDocumentAmount');
  return parseAmount(raw.replaceAll(',',''));
}

export function field(lines:TextLine[],prefix:string) {
  const values = lines.map(lineText).filter(text => text.startsWith(prefix)).map(text => text.slice(prefix.length).trim());
  if (new Set(values).size !== 1 || !values[0]) throw new Error('invalidDocumentHeader');
  return values[0];
}

export function columns(line:TextLine,header:readonly string[]) {
  if (line.cells.length !== header.length || line.cells.some((cell,index) => cell.text.toLowerCase() !== header[index].toLowerCase())) return null;
  return line.cells.map(item => item.x-3);
}

export function cellsFor(line:TextLine,edges:number[]) {
  const result = Array<string>(edges.length).fill('');
  for (const cell of line.cells) {
    const index = edges.findLastIndex(edge => edge <= cell.x);
    if (index < 0) throw new Error('unexpectedTableCell');
    result[index] = (result[index] ? result[index]+' ' : '')+cell.text;
  }
  return result;
}

export function period(value:string) {
  const dates = value.split(/\s+to\s+/i);
  if (dates.length !== 2) throw new Error('invalidStatementPeriod');
  const [from,to] = dates.map(calendar);
  if (from > to) throw new Error('invalidStatementPeriod');
  return {from,to};
}
