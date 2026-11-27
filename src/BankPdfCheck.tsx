import {scanInBrowser} from './evidence-scans.ts';
import {useRef,useState,type ChangeEvent} from 'react';
import {EvidenceReadError,prepareEvidenceFile,rowLocator,type EvidenceDocument} from './finance/evidence.ts';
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
          const {document,scan}=await prepareEvidenceFile(file,new Date().toISOString(),undefined,new Set(),scanInBrowser);
          result=document?.status==='parsed'?{name:file.name,document}:
            {name:file.name,problem:scan?.status==='failed'?tr('This scan could not be read wholly on this device.','此设备未能完整识别扫描件。'):
              tr('These tables did not provide enough verifiable data for import. Keep the original and check its printed fields.',
                '没有找到足以入账的数据。请保留原件并核对原件所列字段。')};
        } catch(error) {
          result={name:file.name,problem:error instanceof EvidenceReadError&&error.message==='pdf_password'?
            tr('Open the password-protected PDF first.','请先解锁受密码保护的 PDF。'):
            tr('The PDF or its statement fields could not be verified.','无法核验 PDF 或账单字段。')};
        }
        setChecks(previous=>[...previous,result]);
      }
    } finally {running.current=false;setBusy(false);}
  }
  const identified=checks.filter(item=>item.document?.report).length;
  return <details className="unified-evidence-row">
    <summary>{tr('Verify bank PDFs on this device','在此设备核验银行 PDF')}</summary>
    <div className="form">
      <p className="muted">{tr('Check bank statements, payslips and brokerage reports against the original. Files stay on this device.',
        '可用银行账单、工资单和券商报告对照原件。文件留在此设备。')}</p>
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
          {document?.payroll&&<div className="form">
            <p>{document.payroll.institution} · {document.payroll.slip.paidOn.date}</p>
            <p>{tr('Gross pay','税前金额')} · {format(BigInt(document.payroll.slip.gross),document.payroll.slip.currency)}</p>
            <p>{tr('Net pay','实发金额')} · {format(BigInt(document.payroll.slip.net),document.payroll.slip.currency)}</p>
            <p>{tr('Extracted payroll items','提取工资明细')} · {document.payroll.slip.lines.length}</p>
          </div>}
          {document?.brokerage&&<div className="form">
            <p>{document.brokerage.broker} · {document.brokerage.from} → {document.brokerage.to}</p>
            <p>{tr('Extracted trades','提取成交')} · {document.brokerage.fills.length}</p>
            <p>{tr('Reported positions','报告持仓')} · {document.brokerage.positions.length}</p>
          </div>}
          {document?.wealth&&<p>OCBC · {document.wealth.asOf} · {document.wealth.positions.length} {tr('reported balances','项报告余额')}</p>}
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
