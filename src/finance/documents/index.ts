import {geometryBankStatement,protectBankAccount} from './bank-layout.ts';
import {brokerStatement} from './broker.ts';
import {bankStatement,type ExtractedDocument} from './bank.ts';
import {ocbcWealth,smrtPayslip} from './wealth-payroll.ts';
import {pdfLines,pdfWorker,UnsupportedLayout} from './pdf-text.ts';

export async function extractPdf(bytes:ArrayBuffer,workerUrl?:string,ready?:()=>void,
  textLayer?:(present:boolean)=>void):Promise<ExtractedDocument | null> {
  if (workerUrl) pdfWorker(workerUrl);
  const lines = await pdfLines(bytes,ready);
  textLayer?.(lines.length>0);
  return extractDocumentLines(lines);
}

export async function extractDocumentLines(lines:import('./pdf-text.ts').TextLine[]):Promise<ExtractedDocument | null> {
  if (!lines.length) return null;
  // The legacy parser requires exact metadata labels. A valid statement using
  // alternate labels or inline opening/closing rows must still reach the
  // geometry parser. Never fall back for contradictory metadata or balances.
  try {return await protectBankAccount(bankStatement(lines));}
  catch(error) {
    if(!(error instanceof UnsupportedLayout)) {
      const text=lines.map(line=>line.cells.map(cell=>cell.text).join(' '));
      const values=['Account ID:','Currency:','Statement Period:','Balance Brought Forward:','Balance Carried Forward:']
        .map(prefix=>text.filter(line=>line.startsWith(prefix)).map(line=>line.slice(prefix.length).trim()));
      if(!(error instanceof Error)||error.message!=='invalidDocumentHeader'||
        !values.some(items=>items.length===0)||values.some(items=>new Set(items).size>1||items.some(value=>!value))) throw error;
      try {
        const candidate=geometryBankStatement(lines);
        if(candidate.rows?.length&&candidate.report&&candidate.statementCheck?.discrepancy==='0'&&
          candidate.statementCheck.mismatch.length===0&&candidate.rows.every(row=>row.observedBalance!==undefined)) {
          return await protectBankAccount(candidate);
        }
      } catch { /* Preserve the original validation error. */ }
      throw error;
    }
  }
  for (const parser of [geometryBankStatement,ocbcWealth,smrtPayslip,brokerStatement]) {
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
