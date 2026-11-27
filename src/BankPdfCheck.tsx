import {useRef,useState,type ChangeEvent} from 'react';
import {prepareEvidenceFile,rowLocator,type EvidenceDocument} from './finance/evidence.ts';
import {parseAmount,type Currency} from './core.ts';

export function BankPdfCheck({zh,format}:{zh:boolean;format:(value:bigint,currency:Currency)=>string}) {
  const tr=(en:string,han:string)=>zh?han:en;
  const [checks,setChecks]=useState<Array<{name:string;document?:EvidenceDocument;problem?:string}>>([]);
  const [busy,setBusy]=useState(false);
  const [expected,setExpected]=useState<Record<string,{count:string;closing:string}>>({});
  const running=useRef(false);
  async function read(event:ChangeEvent<HTMLInputElement>) {
    const files=Array.from(event.currentTarget.files??[]);
    event.currentTarget.value='';
    if(!files.length||running.current) return;
    running.current=true;setBusy(true);setChecks([]);setExpected({});
    try {
      if(files.length>12) {
        setChecks([{name:'',problem:tr('Choose up to 12 samples.','每次最多选择 12 份样本。')}]);return;
      }
      for(const file of files) {
        let result:{name:string;document?:EvidenceDocument;problem?:string};
        try {
          const {document}=await prepareEvidenceFile(file,new Date().toISOString());
          result=document?.report&&document.rows?{name:file.name,document}:
            {name:file.name,problem:tr('No readable bank transaction table found. If this PDF is image-only, the text parser cannot read its rows.',
              '未找到可读的银行流水表。纯图像 PDF 的流水无法由文字解析器读取。')};
        } catch {
          result={name:file.name,problem:tr('This PDF could not be read or did not contain a complete statement table.',
            '无法读取此 PDF，或未找到完整的流水表。')};
        }
        setChecks(previous=>[...previous,result]);
      }
    } finally {running.current=false;setBusy(false);}
  }
  const identified=checks.filter(item=>item.document).length;
  return <details className="unified-evidence-row">
    <summary>{tr('Verify bank PDFs on this device','在此设备核验银行 PDF')}</summary>
    <div className="form">
      <p className="muted">{tr('Choose statements from different months to compare extraction with the printed totals. Files stay on this device.',
        '可选择不同月份的账单，将提取结果与原账单核对。文件留在此设备。')}</p>
      <input className="file-choice" type="file" accept=".pdf,application/pdf" aria-label={tr('Choose PDFs for local verification','选择本地核验 PDF')}
        multiple disabled={busy} onChange={event=>void read(event)}/>
      {busy&&<p role="status">{tr('Reading PDFs on this device…','正在此设备读取 PDF…')}</p>}
      {!!checks.length&&<p>{tr('Readable bank tables','识别到银行流水表')} · {identified}/{checks.length}</p>}
      {checks.map(({name,document,problem},index)=>{
        const wanted=expected[index]??{count:'',closing:''};
        const update=(field:'count'|'closing',value:string)=>setExpected(previous=>({...previous,[index]:{...wanted,[field]:value}}));
        const count=document?.rows?.length??0,currency=document?.report?.currency;
        let closing:bigint|null=null;
        try {if(wanted.closing&&document?.report) closing=BigInt(document.report.closing)-parseAmount(wanted.closing);}
        catch { /* Leave comparison unavailable until the amount is complete. */ }
        return <div className="form" key={index}>
          <strong dir="auto">{name}</strong>
          {problem&&<p className="message error">{problem}</p>}
          {document?.report&&currency&&<>
            <p>{document.report.institution} · {document.report.from} → {document.report.to}</p>
            <p>{tr('Extracted rows','提取流水')} · {count}</p>
            <p>{tr('Opening balance','期初余额')} · {format(BigInt(document.report.opening),currency)}</p>
            <p>{tr('Closing balance','期末余额')} · {format(BigInt(document.report.closing),currency)}</p>
            <p>{tr('Statement totals difference','整期对账差额')} · {format(BigInt(document.statementCheck?.discrepancy??'0'),currency)}</p>
            {!!document.statementCheck?.mismatch.length&&<p className="message error">
              {tr('Rows or totals needing review','待核对行或汇总')} · {document.statementCheck.mismatch.join(' · ')}</p>}
            {document.rows?.length?<details className="unified-evidence-row">
              <summary>{tr('Compare individual transactions','逐笔核对流水')}</summary>
              <ol className="statement-lines">{document.rows.map((row,position)=><li key={rowLocator(row,position)}>
                <span>{row.posted} · {rowLocator(row,position)}</span>
                <span dir="auto">{row.description}</span>
                <strong>{format(BigInt(row.amount),row.currency)}</strong>
                <small>{tr('Printed balance','原件余额')} · {row.observedBalance===undefined?tr('Not printed','原件未列出'):
                  format(BigInt(row.observedBalance),row.currency)}</small>
              </li>)}</ol>
            </details>:null}
            <label>{tr('Expected printed transaction count','原账单实际流水笔数')}<input type="text" inputMode="numeric"
              value={wanted.count} onChange={event=>update('count',event.target.value)}/></label>
            {/^(?:0|[1-9]\d{0,4})$/.test(wanted.count)&&<p>{tr('Extracted / independently counted','提取 / 独立核对笔数')} · {count}/{wanted.count}</p>}
            <label>{tr('Expected printed closing balance','原账单实际期末余额')}<input type="text" inputMode="decimal"
              value={wanted.closing} onChange={event=>update('closing',event.target.value)}/></label>
            {closing!==null&&<p>{tr('Difference from independently recorded closing','与独立记录的期末余额差额')} · {format(closing,currency)}</p>}
          </>}
        </div>;
      })}
    </div>
  </details>;
}
