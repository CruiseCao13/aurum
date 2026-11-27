import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist/legacy/build/pdf.mjs';

export type Cell = {x:number;text:string};
export type TextLine = {page:number;y:number;cells:Cell[]};
export class UnsupportedLayout extends Error {}

export function pdfWorker(url:string) {GlobalWorkerOptions.workerSrc=url;}

export async function pdfLines(bytes:ArrayBuffer):Promise<TextLine[]> {
  const task = getDocument({
    data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:false,disableFontFace:true,
    useWasm:false,useWorkerFetch:false,disableRange:true,disableStream:true,disableAutoFetch:true,
    isOffscreenCanvasSupported:false,isImageDecoderSupported:false,stopAtErrors:true,verbosity:0
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const read = async () => {
    const document = await task.promise;
    if (document.numPages > 24) throw new Error('documentTooLong');
    const lines:TextLine[] = [];
    let textUnits=0;
    for (let page=1;page<=document.numPages;page++) {
      const content = await (await document.getPage(page)).getTextContent();
      if (content.items.length > 5000) throw new Error('documentTooLong');
      const ordered = content.items.flatMap(item => 'str' in item && item.str.trim()
        ? [{x:item.transform[4],y:item.transform[5],text:item.str.trim()}] : [])
        .sort((a,b) => b.y-a.y || a.x-b.x);
      textUnits+=ordered.reduce((sum,item)=>sum+item.text.length,0);
      if(textUnits>500_000) throw new Error('documentTooLong');
      const pageLines:TextLine[] = [];
      for (const item of ordered) {
        const last = pageLines.at(-1);
        if (last && Math.abs(item.y-last.y) <= 2) last.cells.push({x:item.x,text:item.text});
        else pageLines.push({page,y:item.y,cells:[{x:item.x,text:item.text}]});
      }
      lines.push(...pageLines.map(line => ({...line,cells:line.cells.sort((a,b) => a.x-b.x)})));
    }
    return lines;
  };
  try {
    return await Promise.race([read(),new Promise<never>((_,reject) => {
      timer=setTimeout(() => reject(new Error('documentTimeout')),12000);
    })]);
  } finally {
    clearTimeout(timer);
    await task.destroy();
  }
}
