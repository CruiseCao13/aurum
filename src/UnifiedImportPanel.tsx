import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {momentInstant,type JournalAccount} from './finance/journal.ts';
import {asDecimal} from './core.ts';
import {emptyEvidence,maxEvidenceFile,stageBatch,type Evidence} from './finance/evidence.ts';
import type {Exception} from './finance/reconciliation.ts';
import {LedgerHttpError,requestV2,unifiedWrite} from './incremental-client.ts';

type ReviewView={evidence:Evidence;originals:string[];exceptions:Exception[];reports:Array<{id:string;canAnchor:boolean;result:{difference:string;status:string}|null}>};
const encode=async (file:File)=>{
  const bytes=new Uint8Array(await file.arrayBuffer());
  const native=(bytes as Uint8Array&{toBase64?():string}).toBase64;
  if(native) return native.call(bytes);
  let binary='';
  for(let index=0;index<bytes.length;index+=8192) binary+=String.fromCharCode(...bytes.subarray(index,index+8192));
  return btoa(binary);
};
const mimes:Record<string,string>={pdf:'application/pdf',csv:'text/csv',json:'application/json',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'};

export function UnifiedImportPanel({revision,refresh,zh,masked,chart}:{revision:number;refresh:()=>Promise<void>;zh:boolean;masked:boolean;chart:JournalAccount[]}) {
  const [context,setContext]=useState<ReviewView|null>(null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [visible,setVisible]=useState(20);
  const active=useRef(false);
  const tr=(en:string,han:string)=>zh?han:en;
  useEffect(()=>{
    let mounted=true;
    void requestV2<ReviewView>('evidence').then(next=>{if(mounted)setContext(next);},
      ()=>{if(mounted)setMessage(zh?'暂时无法读取凭证。请稍后重试。':'Evidence is unavailable. Try again later.');});
    return ()=>{mounted=false;};
  },[zh]);

  async function synchronize() {
    await refresh();
    setContext(await requestV2<ReviewView>('evidence'));
  }
  async function perform(effect:()=>Promise<void>) {
    if(active.current) return;
    active.current=true;setBusy(true);setMessage('');
    try {await effect();}
    catch {setMessage(tr('The request failed. Refresh before trying again.','请求失败。请刷新后重试。'));}
    finally {active.current=false;setBusy(false);}
  }
  function upload(event:ChangeEvent<HTMLInputElement>) {
    const selector=event.currentTarget;
    const files=Array.from(selector.files??[]);
    selector.value='';
    void perform(async()=>{
      if(!files.length||files.length>30) {
        setMessage(tr('Choose up to 30 files at a time.','每次最多选择 30 份文件。'));return;
      }
      let nextRevision=revision,saved=0,skipped=0;
      for(const file of files) {
        const mime=mimes[file.name.split('.').at(-1)?.toLowerCase()??''];
        if(!mime||!file.size||file.size>maxEvidenceFile) {skipped++;continue;}
        const batch=crypto.randomUUID();
        setMessage(tr('Checking '+file.name,'检查 '+file.name));
        const parsed=await stageBatch(emptyEvidence(),[file],batch,new Date().toISOString(),()=>{});
        if(!parsed.documents.length) {skipped++;continue;}
        try {
          const result=await unifiedWrite('evidence/stage',nextRevision,{batch,mime,document:parsed.documents[0],
            bytes:await encode(file)});
          nextRevision=result.revision;saved++;
        } catch(error) {
          if(error instanceof LedgerHttpError&&error.code==='duplicate_original') {skipped++;continue;}
          if(error instanceof LedgerHttpError && error.status===409) {
            await synchronize();
            setMessage(tr('Stopped after '+saved+' files. Another session changed your data.',
              '已保存 '+saved+' 份文件。其他会话变更了数据，请刷新后继续。'));
            return;
          }
          await synchronize();
          if(error instanceof LedgerHttpError&&error.code==='evidence_metadata_limit') {
            setMessage(tr('The evidence workspace is full. Keep an encrypted backup before adding more files.','凭证空间已满。请保留加密备份，暂缓导入。'));
            return;
          }
          setMessage(tr('Stopped after '+saved+' files. Re-select the remaining files.',
            '已保存 '+saved+' 份文件。请重新选择剩余文件。'));
          return;
        }
      }
      await synchronize();
      setMessage(tr('Saved '+saved+' files · '+skipped+' skipped','已保存 '+saved+' 份 · 跳过 '+skipped+' 份'));
    });
  }
  function action(body:unknown) {
    void perform(async()=>{
      await unifiedWrite('evidence/action',revision,body);
      await synchronize();
      setMessage(tr('Ledger updated.','账本已更新。'));
    });
  }
  return <section className="panel incremental-section">
    <h2 className="section-title">{tr('Statements and evidence','账单与凭证')}</h2>
    <div className="form">
      <label>{tr('Upload statements','上传账单')}<input type="file" multiple accept=".pdf,.csv,.json,.png,.jpg,.jpeg"
        disabled={busy||!context} onChange={upload}/></label>
      <p className="muted">{tr('PDF, CSV and images up to 4 MiB. Images are kept as originals. Review extracted data before posting.','支持 4 MiB 以内的 PDF、CSV 和图片。图片作为原件保留，提取结果入账前需确认。')}</p>
      {message&&<p className="message" role="status">{message}</p>}
      <button className="secondary compact" disabled={busy} onClick={()=>void perform(synchronize)}>{tr('Refresh evidence','刷新凭证')}</button>
    </div>
    {context?.evidence.batches.slice(-visible).reverse().map(batch=>{
      const documents=context.evidence.documents.filter(doc=>batch.documents.includes(doc.id));
      const images=documents.length>0&&documents.every(doc=>doc.format==='image');
      return <details className="unified-evidence-row" key={batch.id}>
        <summary>{documents.map(doc=>doc.name).join(', ')} <small>{batch.status==='pending'?tr('Pending review','待确认'):batch.status==='reversed'?tr('Reversed','已冲销'):tr('Confirmed','已确认')}</small></summary>
        <div className="form">
          {documents.map(doc=>{
            const report=context.reports.find(item=>item.id===doc.id);
            const error=report?.result?.status==='unresolved' || !!doc.statementCheck?.mismatch.length;
            return <div key={doc.id}>
              {context.originals.includes(doc.id)?<a className="secondary compact" href={'/api/v2/evidence/originals/'+doc.id} download={doc.name}>{tr('Download original','下载原件')}</a>:
                <p className="muted">{tr('Original unavailable','原件缺失')}</p>}
              <p>{doc.status==='parsed'?
                doc.brokerage?tr(doc.brokerage.broker+' · '+doc.brokerage.fills.length+' executions',doc.brokerage.broker+' · '+doc.brokerage.fills.length+' 笔成交'):
                doc.payroll?tr('Payroll evidence','工资凭证'):
                doc.wealth?tr(doc.wealth.positions.length+' reported positions',doc.wealth.positions.length+' 项报告余额'):
                doc.imageExtract?tr('Text observation for an existing transaction','已有交易的文字观察'):
                tr((doc.rows?.length??0)+' extracted transaction rows','提取 '+(doc.rows?.length??0)+' 笔交易'):
                doc.format==='image'?tr('Image original. No transaction will be created.','图片原件，不会生成流水。'):tr('Needs manual review','需人工核对')}</p>
              {error&&<p className="message error">{tr('Statement has an unreconciled difference.','账单存在未对平差额。')}</p>}
              {report?.canAnchor&&<button className="secondary compact" disabled={busy} onClick={()=>action({action:'anchor',id:doc.id})}>
                {tr('Use verified opening balance','采用已核对期初余额')}</button>}
              {doc.rows?.slice(0,10).map(row=><p className="muted" key={row.reference}>{momentInstant(row.activity)??row.activity.date} · {row.description} · {masked?'••••':row.currency+' '+asDecimal(BigInt(row.amount))}</p>)}
              {(doc.rows?.length??0)>10&&<p className="muted">{tr('First 10 rows shown.','此处预览前 10 笔。')}</p>}
            </div>;
          })}
          {batch.status==='pending'&&(images||documents.some(doc=>doc.status==='parsed'))&&<button className="primary" disabled={busy}
            onClick={()=>action({action:'confirm',id:batch.id})}>{images?tr('Keep as evidence','保留图片凭证'):tr('Confirm statement','确认入账')}</button>}
        </div>
      </details>;
    })}
    {context&&context.evidence.batches.length>visible&&<div className="form">
      <button className="secondary compact" onClick={()=>setVisible(value=>value+20)}>{tr('Show earlier statements','查看更早账单')}</button>
    </div>}
    {context?.exceptions.length? <div className="form">
      <h3>{tr('Needs your review','待确认异常')}</h3>
      {context.exceptions.map(item=><div key={item.id}>
        <p>{item.row?.description??tr('Unmatched source document','尚未匹配的凭证')} · {item.row?.reference??item.locator}</p>
        {(item.reason==='unknown'||item.reason==='transfer')&&item.row&&<button className="secondary compact" disabled={busy}
          onClick={()=>action({action:'resolve',id:item.id,choice:BigInt(item.row!.amount)<0n?'expense':'income'})}>
          {BigInt(item.row.amount)<0n?tr('Classify as expense','确认为支出'):tr('Classify as income','确认为收入')}</button>}
        {(item.reason==='unknown'||item.reason==='transfer')&&item.row&&<details className="unified-evidence-row">
          <summary>{tr('Other options','其他处理方式')}</summary>
          <form className="form" onSubmit={event=>{
            event.preventDefault();
            const counter=new FormData(event.currentTarget).get('counter');
            if(counter) action({action:'resolve',id:item.id,choice:'loan',counter});
          }}>
            <label>{tr('Loan counter-account','借贷对应账户')}<select name="counter" required>
              <option value="">{tr('Choose an account','请选择账户')}</option>
              {chart.filter(account=>account.currency===item.row?.currency&&account.id!=='account/'+item.row?.account&&
                (BigInt(item.row!.amount)<0n?account.ownership?.purpose==='receivable':account.role==='liability')).map(account=>
                <option key={account.id} value={account.id}>{account.label??account.id}</option>)}
            </select></label>
            <button className="secondary compact" disabled={busy}>{tr('Classify as loan','确认为借贷')}</button>
          </form>
        </details>}
      </div>)}
    </div>:null}
  </section>;
}
