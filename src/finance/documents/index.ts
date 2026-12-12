import {geometryBankStatement,protectBankAccount} from './bank-layout.ts';
import {brokerStatement} from './broker.ts';
import {bankStatement,type ExtractedDocument} from './bank.ts';
import {ocbcWealth,smrtPayslip} from './wealth-payroll.ts';
import {pdfLines,pdfWorker,UnsupportedLayout} from './pdf-text.ts';

export async function extractPdf(bytes:ArrayBuffer,workerUrl?:string,ready?:()=>void,
  textLayer?:(present:boolean)=>void,layout?:(lines:import('./pdf-text.ts').TextLine[])=>void,pages?:(count:number)=>void,
  options?:{password?:string;digest?:string}):Promise<ExtractedDocument | null> {
  if (workerUrl) pdfWorker(workerUrl);
  const lines = await pdfLines(bytes,ready,pages,options?.password);
  textLayer?.(lines.length>0);
  layout?.(lines);
  return extractDocumentLines(lines,options?.digest);
}

export async function extractDocumentLines(lines:import('./pdf-text.ts').TextLine[],digest?:string):Promise<ExtractedDocument | null> {
  if(!lines.length) return null;
  try {return await protectBankAccount(bankStatement(lines));}
  catch(error) {
    if(!(error instanceof UnsupportedLayout)) {
      const text=lines.map(line=>line.cells.map(cell=>cell.text).join(' '));
      const fields=['Account ID:','Currency:','Statement Period:','Balance Brought Forward:','Balance Carried Forward:']
        .map(prefix=>text.filter(line=>line.startsWith(prefix)).map(line=>line.slice(prefix.length).trim()));
      if(!(error instanceof Error)||error.message!=='invalidDocumentHeader'||
        !fields.some(values=>!values.length)||fields.some(values=>new Set(values).size>1||values.some(value=>!value))) throw error;
      try {
        const candidate=geometryBankStatement(lines);
        if(candidate.rows?.length&&candidate.report&&candidate.statementCheck&&
          candidate.rows.every(row=>row.observedBalance!==undefined)) return await protectBankAccount(candidate);
      } catch { /* Preserve the original failure code when geometry cannot establish the table. */ }
      throw error;
    }
  }
  for(const parser of [geometryBankStatement,ocbcWealth,(rows:typeof lines)=>smrtPayslip(rows,digest),brokerStatement]) {
    try {return await protectBankAccount(parser(lines));}
    catch(error) {if(!(error instanceof UnsupportedLayout)) throw error;}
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

// Called only for a previously unrecognised text PDF. The result is a local
// suggestion, separate from the document that can be staged for posting.
export async function suggestDbsTable(lines:import('./pdf-text.ts').TextLine[]) {
  if(!lines.length) return;
  try {return await protectBankAccount(geometryBankStatement(lines,true));}
  catch {return;}
}
