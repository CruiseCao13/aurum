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
  if (!lines.length) return null;
  for (const parser of [bankStatement,geometryBankStatement,ocbcWealth,smrtPayslip,brokerStatement]) {
    try {return await protectBankAccount(parser(lines));}
    catch (error) {if (!(error instanceof UnsupportedLayout)) throw error;}
  }
  return null;
}
