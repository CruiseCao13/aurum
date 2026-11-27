import {useEffect,useRef,useState} from 'react';
import {requestV2,LedgerHttpError} from './incremental-client.ts';

type Backup={id:string;parts:number;through:number};
const maxDownload=64*1024*1024;

export function PrivateBackupPanel({zh}:{zh:boolean}) {
  const [message,setMessage]=useState('');
  const [running,setRunning]=useState(false);
  const [download,setDownload]=useState<{url:string;name:string}|null>(null);
  const file=useRef<{id:string;parts:Uint8Array[];size:number}|null>(null);
  const current=useRef(false);
  const cancelled=useRef(false);
  const tr=(en:string,han:string)=>zh?han:en;
  useEffect(()=>{
    cancelled.current=false;
    return ()=>{cancelled.current=true;};
  },[]);
  useEffect(()=>()=>{if(download)URL.revokeObjectURL(download.url);},[download]);

  async function prepare() {
    if(current.current) return;
    current.current=true;setRunning(true);setDownload(null);
    const job=file.current??{id:crypto.randomUUID(),parts:[],size:0};
    file.current=job;
    const headers={'X-Aurum-Intent':'write','Idempotency-Key':job.id};
    setMessage(tr('Preparing an encrypted backup…','正在准备加密备份…'));
    try {
      const archive=await requestV2<Backup>('archives',{method:'POST',headers});
      for(let part=job.parts.length;part<archive.parts;part++) {
        if(cancelled.current) return;
        if(part) await requestV2('archives/'+archive.id+'/'+part,{method:'PUT',headers});
        const response=await fetch('/api/v2/archives/'+archive.id+'/'+part,{cache:'no-store',redirect:'manual'});
        if(!response.ok) throw new LedgerHttpError(response.type==='opaqueredirect'?401:response.status);
        const bytes=new Uint8Array(await response.arrayBuffer());
        if(job.size+bytes.length>maxDownload) {
          file.current=null;
          setMessage(tr('This backup exceeds the phone download limit. Use the segmented recovery procedure.',
            '备份超过手机打包上限。请使用分段备份流程。'));
          return;
        }
        job.size+=bytes.length;job.parts.push(bytes);
        setMessage(tr('Encrypted parts '+(part+1)+' of '+archive.parts,'已准备 '+(part+1)+' / '+archive.parts+' 段'));
      }
      const {zipSync}=await import('fflate');
      if(cancelled.current) return;
      const files=Object.fromEntries(job.parts.map((bytes,part)=>[archive.id+'/'+part+'.ae1',bytes]));
      const bundle=zipSync(files,{level:0});
      const name='aurum-'+new Date().toISOString().slice(0,10)+'-'+archive.id+'.zip';
      setDownload({url:URL.createObjectURL(new Blob([new Uint8Array(bundle)],{type:'application/zip'})),name});
      file.current=null;
      setMessage(tr('Backup ready. Save a copy to Files.','备份已就绪，请将副本存到「文件」。'));
    } catch(error) {
      if(cancelled.current) return;
      if(error instanceof LedgerHttpError&&[401,403].includes(error.status)) {
        setMessage(tr('Your session expired. Sign in again to continue.','登录已失效，请重新登录后继续。'));
      } else if(error instanceof LedgerHttpError&&error.status===429) {
        setMessage(tr('Pause for one minute, then resume preparing the same backup.','请等待一分钟，再继续准备同一份备份。'));
      } else {
        setMessage(tr('Backup paused. Resume after checking your connection.','备份已暂停。检查网络后可继续。'));
      }
    } finally {
      current.current=false;
      if(!cancelled.current) setRunning(false);
    }
  }

  return <section className="form private-backup">
    <p className="muted">{tr('Save a portable copy of the ledger and its original documents. Keep your recovery key separately.',
      '保存账本及原始凭证的可迁移副本。请单独保管恢复密钥。')}</p>
    <button className="secondary" disabled={running} onClick={()=>void prepare()}>
      {file.current&&!running?tr('Resume encrypted backup','继续加密备份'):tr('Prepare encrypted backup','准备加密备份')}
    </button>
    {message&&<p className="message" role="status">{message}</p>}
    {download&&<a className="secondary" href={download.url} download={download.name}>{tr('Download encrypted ZIP','下载加密 ZIP')}</a>}
  </section>;
}
