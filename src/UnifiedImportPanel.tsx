import {CheckCircle2,FileText,Upload} from 'lucide-react';
import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {momentInstant,type JournalAccount} from './finance/journal.ts';
import {asDecimal} from './core.ts';
import {emptyEvidence,maxEvidenceFile,stageBatch,type Evidence,type EvidenceDocument} from './finance/evidence.ts';
import type {Exception} from './finance/reconciliation.ts';
import {describeLedgerError,LedgerHttpError,requestV2,unifiedWrite} from './incremental-client.ts';

type Draft={file:File;doc:EvidenceDocument;mime:string;id:string};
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

export function UnifiedImportPanel({revision,refresh,zh,masked,chart,newAccount}:{revision:number;refresh:()=>Promise<void>;zh:boolean;masked:boolean;chart:JournalAccount[];newAccount?:()=>void}) {
  const [context,setContext]=useState<ReviewView|null>(null);
  const [drafts,setDrafts]=useState<Draft[]>([]);
  const [assigned,setAssigned]=useState<Record<string,string>>({});
  const [failed,setFailed]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [visible,setVisible]=useState(20);
  const active=useRef(false);
  const tr=(en:string,han:string)=>zh?han:en;
  useEffect(()=>{
    let mounted=true;
    void requestV2<ReviewView>('evidence').then(next=>{if(mounted)setContext(next);},
      error=>{if(mounted)setFailed(describeLedgerError(error,zh));});
    return ()=>{mounted=false;};
  },[zh]);

  async function synchronize() {
    await refresh();
    setContext(await requestV2<ReviewView>('evidence'));
  }
  async function perform(effect:()=>Promise<void>) {
    if(active.current) return;
    active.current=true;setBusy(true);setMessage('');setFailed('');
    try {await effect();}
    catch(error) {setFailed(describeLedgerError(error,zh));}
    finally {active.current=false;setBusy(false);}
  }
  const candidates=(doc:EvidenceDocument)=>chart.filter(item=>item.role==='asset'&&!item.componentOf&&!item.profile?.archived&&
    !!doc.rows?.length&&doc.rows.every(row=>row.currency===item.currency));
  const single=(doc:EvidenceDocument)=>!!doc.rows?.length&&new Set(doc.rows.map(row=>row.account)).size===1;
  const previousRows=context?.evidence.documents.flatMap(doc=>doc.rows??[])??[];
  function selection(draft:Draft) {
    if(Object.hasOwn(assigned,draft.id)) return assigned[draft.id];
    const first=draft.doc.rows?.[0];
    if(!first) return '';
    const mapped=previousRows.find(row=>row.institution===first.institution&&(row.sourceAccount??row.account)===first.account)?.account??first.account;
    const available=candidates(draft.doc);
    return available.find(item=>item.id==='account/'+mapped)?.id??'';
  }
  function upload(event:ChangeEvent<HTMLInputElement>) {
    const selector=event.currentTarget,files=Array.from(selector.files??[]);
    selector.value='';
    if(!files.length) return;
    void perform(async()=>{
      setDrafts([]);setAssigned({});
      if(files.length>10) {setFailed(tr('Choose up to 10 files at a time.','每次最多选择 10 份文件。'));return;}
      const parsed:Draft[]=[],unread:string[]=[];
      for(const file of files) {
        const mime=mimes[file.name.split('.').at(-1)?.toLowerCase()??''];
        if(!mime||!file.size||file.size>maxEvidenceFile) {unread.push(file.name);continue;}
        const id=crypto.randomUUID();
        setMessage(tr('Reading ','正在读取 ')+file.name);
        const result=await stageBatch(emptyEvidence(),[file],id,new Date().toISOString(),()=>{});
        if(!result.documents.length) {unread.push(file.name);continue;}
        parsed.push({file,doc:result.documents[0],mime,id});
      }
      setDrafts(parsed);setMessage(parsed.length?tr('Review the files and confirm the matching account.','请核对文件及对应账户。'):'');
      if(unread.length) setFailed(tr('Could not read these files. Check the format or 4 MiB limit: ','这些文件无法读取，请检查格式及 4 MiB 上限：')+unread.join('、'));
    });
  }
  function saveDrafts() {
    void perform(async()=>{
      let nextRevision=revision,saved=0,skipped=0;
      const done=new Set<string>();
      try {
        for(const draft of drafts) {
          const account=single(draft.doc)?selection(draft):undefined;
          if(single(draft.doc)&&!account) throw new LedgerHttpError(422,'statement_account_mismatch');
          setMessage(tr('Securing ','正在安全保存 ')+draft.file.name);
          try {
            const result=await unifiedWrite('evidence/stage',nextRevision,{batch:draft.id,mime:draft.mime,account:account||undefined,
              document:draft.doc,bytes:await encode(draft.file)});
            nextRevision=result.revision;saved++;
          } catch(error) {
            if(error instanceof LedgerHttpError&&error.code==='duplicate_original') skipped++;
            else throw error;
          }
          done.add(draft.id);
        }
      } finally {
        setDrafts(previous=>previous.filter(draft=>!done.has(draft.id)));
        try {await synchronize();}
        catch(error) {setFailed(describeLedgerError(error,zh));}
      }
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
  return <section className="panel statement-workflow">
    <div className="form statement-intro">
      <div className="statement-header"><span className="visual-icon"><Upload size={20}/></span><div><h2>{tr('Upload statements','上传账单')}</h2>
        <p className="muted">{tr('Text PDF, CSV or images up to 4 MiB. Images are saved as evidence.','支持 4 MiB 以内的文本 PDF、CSV 或图片。图片可作为凭证保留。')}</p></div></div>
      <label className="file-choice"><span>{tr('Choose files','选择文件')}</span><input aria-label={tr('Choose files','选择文件')} type="file" multiple accept=".pdf,.csv,.json,.png,.jpg,.jpeg"
        disabled={busy} onChange={upload}/></label>
      {message&&<p className="message" role="status">{message}</p>}
      {failed&&<p className="message error" role="alert">{failed}</p>}
      {!context&&!busy&&failed&&<button className="secondary compact" onClick={()=>void perform(synchronize)}>{tr('Retry loading statements','重新加载账单')}</button>}
    </div>
    {drafts.length>0&&<div className="form statement-preview">
      <h3>{tr('Review files','核对文件')}</h3>
      {drafts.map(draft=><div className="draft-file" key={draft.id}>
        <p><FileText size={17}/><strong>{draft.doc.name}</strong></p>
        <small>{draft.doc.report?.institution??draft.doc.payroll?.institution??draft.doc.brokerage?.broker??draft.doc.rows?.[0]?.institution??
          (draft.doc.wealth?'OCBC':draft.doc.format==='image'?tr('Image original','图片原件'):tr('Layout not recognized','未识别版式'))}
          {draft.doc.rows?.length?' · '+draft.doc.rows.length+tr(' transactions',' 笔交易'):''}</small>
        {single(draft.doc)&&<label>{tr('Statement account','账单对应账户')}<select value={selection(draft)} disabled={busy} onChange={event=>setAssigned({...assigned,[draft.id]:event.target.value})}>
          <option value="">{tr('Choose an account','选择账户')}</option>
          {candidates(draft.doc).map(item=><option value={item.id} key={item.id}>{item.label??item.id} · {item.currency}</option>)}
        </select></label>}
        {single(draft.doc)&&!candidates(draft.doc).length&&newAccount&&<button className="secondary compact" onClick={newAccount}>{tr('Add a matching account','添加同币种账户')}</button>}
        {draft.doc.status==='unsupported'&&draft.doc.format!=='image'&&<p className="muted">{tr('The file can be kept as an original. Its contents cannot be posted automatically.','可保留文件原件，内容暂不能自动入账。')}</p>}
        {draft.doc.rows?.slice(0,3).map(row=><p className="muted draft-line" key={row.reference}><span>{row.description}</span><span>{masked?'••••':row.currency+' '+asDecimal(BigInt(row.amount))}</span></p>)}
      </div>)}
      <button className="primary" onClick={saveDrafts} disabled={busy||drafts.some(draft=>single(draft.doc)&&!selection(draft))}>{tr('Save for confirmation','保存待确认账单')}</button>
    </div>}
    {!!context?.evidence.batches.length&&<h3 className="section-title">{tr('Statement history','账单记录')}</h3>}
    {context?.evidence.batches.slice(-visible).reverse().map(batch=>{
      const documents=context.evidence.documents.filter(doc=>batch.documents.includes(doc.id));
      const originalsOnly=documents.length>0&&documents.every(doc=>doc.status==='unsupported');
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
              {report?.result?.status==='verified'&&!error&&<p className="verified-note"><CheckCircle2 size={16}/>{tr('Balance reconciled','余额已对账')}</p>}
              {report?.canAnchor&&<button className="secondary compact" disabled={busy} onClick={()=>action({action:'anchor',id:doc.id})}>
                {tr('Use verified opening balance','采用已核对期初余额')}</button>}
              {doc.rows?.slice(0,10).map(row=><p className="muted" key={row.reference}>{momentInstant(row.activity)??row.activity.date} · {row.description} · {masked?'••••':row.currency+' '+asDecimal(BigInt(row.amount))}</p>)}
              {(doc.rows?.length??0)>10&&<p className="muted">{tr('First 10 rows shown.','此处预览前 10 笔。')}</p>}
            </div>;
          })}
          {batch.status==='pending'&&(originalsOnly||documents.some(doc=>doc.status==='parsed'))&&<button className="primary" disabled={busy}
            onClick={()=>action({action:'confirm',id:batch.id})}>{originalsOnly?tr('Keep original','保留原件'):tr('Confirm statement','确认入账')}</button>}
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
