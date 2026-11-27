import {brokerStatement} from './broker.ts';
import {bankStatement,type ExtractedDocument} from './bank.ts';
import {ocbcWealth,smrtPayslip} from './wealth-payroll.ts';
import {pdfLines,pdfWorker,UnsupportedLayout} from './pdf-text.ts';

export async function extractPdf(bytes:ArrayBuffer,workerUrl?:string):Promise<ExtractedDocument | null> {
  if (workerUrl) pdfWorker(workerUrl);
  const lines = await pdfLines(bytes);
  for (const parser of [bankStatement,ocbcWealth,smrtPayslip,brokerStatement]) {
    try {return parser(lines);}
    catch (error) {if (!(error instanceof UnsupportedLayout)) throw error;}
  }
  return null;
}
