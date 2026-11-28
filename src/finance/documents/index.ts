import {geometryBankStatement,protectBankAccount} from './bank-layout.ts';
import {brokerStatement} from './broker.ts';
import {bankStatement,type ExtractedDocument} from './bank.ts';
import {ocbcWealth,smrtPayslip} from './wealth-payroll.ts';
import {pdfLines,pdfWorker,UnsupportedLayout} from './pdf-text.ts';

export async function extractPdf(bytes:ArrayBuffer,workerUrl?:string,ready?:()=>void,
  textLayer?:(present:boolean)=>void,layout?:(lines:import('./pdf-text.ts').TextLine[])=>void,pages?:(count:number)=>void):Promise<ExtractedDocument | null> {
  if (workerUrl) pdfWorker(workerUrl);
  const lines = await pdfLines(bytes,ready,pages);
  textLayer?.(lines.length>0);
  layout?.(lines);
  if (!lines.length) return null;
  for (const parser of [bankStatement,geometryBankStatement,ocbcWealth,smrtPayslip,brokerStatement]) {
    try {return await protectBankAccount(parser(lines));}
    catch (error) {if (!(error instanceof UnsupportedLayout)) throw error;}
  }
  return null;
}

export async function extractScan(lines:import('./pdf-text.ts').TextLine[]) {
  if(!lines.length||lines.some(line=>line.cells.some(cell=>/\d/.test(cell.text)&&(cell.confidence??0)<70))) return null;
  try {
    const extracted=await protectBankAccount(geometryBankStatement(lines));
    if(!extracted.rows?.length||!extracted.report||extracted.statementCheck?.discrepancy!=='0'||
       extracted.statementCheck.mismatch.length||extracted.rows.some(row=>row.observedBalance===undefined)) return null;
    return extracted;
  } catch {return null;}
}
