import {useState} from 'react';
import {describeLedgerError,requestV2} from './incremental-client.ts';
import type {Translate} from './WorkspaceForms.tsx';

type Segment={id:string;parts:Uint8Array[]};
const sizeLimit=64*1024*1024;

export function PrivateRestorePanel({tr}:{tr:Translate}) {
  const [archive,setArchive]=useState<Segment|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const zh=tr('en','zh')==='zh';
  async function preview(file:File) {
    setArchive(null);setBusy(true);setMessage('');
    try {
      if(file.size>sizeLimit+1024*1024) throw new Error();
      const {unzipSync}=await import('fflate');
      let total=0;
      const files=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
        if(entry.name.endsWith('/')) return false;
        total+=entry.originalSize;
        if(entry.compression!==0||entry.originalSize>8*1024*1024||total>sizeLimit||
           !/^(?:[a-f0-9-]{36}|daily-\d{4}-\d{2}-\d{2})\/(?:0|[1-9]\d{0,8})\.ae1$/.test(entry.name)) throw new Error();
        return true;
      }});
      const names=Object.keys(files);
      const id=names[0]?.split('/')[0];
      if(!id||names.length<2||names.length>10_000) throw new Error();
      const parts=names.map((_,index)=>files[id+'/'+index+'.ae1']);
      if(parts.some(item=>!item?.length)) throw new Error();
      setArchive({id,parts});
    } catch {setMessage(tr('Choose a complete Aurum encrypted ZIP.','请选择完整的 Aurum 加密 ZIP。'));}
    finally {setBusy(false);}
  }
  async function restore() {
    if(!archive||busy) return;
    setBusy(true);setMessage(tr('Checking the backup…','正在核对备份…'));
    const write=(index:number,revision:number)=>requestV2<{revision:number;part?:number;parts?:number}>('restore/'+archive.id+'/'+index,{
      method:'PUT',headers:{'Content-Type':'application/octet-stream','X-Aurum-Intent':'write','If-Match':'"'+revision+'"','Idempotency-Key':crypto.randomUUID()},
      body:new Blob([new Uint8Array(archive.parts[index])])
    });
    try {
      const initial=await write(0,0);
      if(initial.parts!==archive.parts.length) throw new Error();
      let revision=initial.revision;
      for(let part=(initial.part??0)+1;part<archive.parts.length;part++) {
        setMessage(tr('Restoring '+part+' of '+(archive.parts.length-1),'正在恢复 '+part+' / '+(archive.parts.length-1)+' 段'));
        revision=(await write(part,revision)).revision;
      }
      setArchive(null);
      setMessage(tr('Backup restored. Reload to view the recovered workspace.','备份已恢复，重新加载即可查看恢复后的工作区。'));
    } catch(error) {setMessage(describeLedgerError(error,zh));}
    finally {setBusy(false);}
  }
  return <div className="form private-backup">
    <label>{tr('Restore an encrypted ZIP','恢复加密 ZIP')}<input type="file" accept=".zip,application/zip" disabled={busy} onChange={event=>{
      const file=event.currentTarget.files?.[0];event.currentTarget.value='';
      if(file) void preview(file);
    }}/></label>
    {archive&&<button className="secondary" disabled={busy} onClick={()=>void restore()}>{tr('Verify and restore backup','验证并恢复备份')}</button>}
    {message&&<p role="status" className="message">{message}</p>}
  </div>;
}
