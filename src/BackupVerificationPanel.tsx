import {useEffect,useRef,useState} from 'react';
import {singaporeDate,type Currency} from './core.ts';
import type {LedgerView} from './finance/incremental.ts';
import {describeLedgerError,LedgerHttpError,requestV2} from './incremental-client.ts';
import {WorkspaceSheet,type Translate} from './WorkspaceForms.tsx';
import {buildSafetyBackup,createBackupDownload,downloadBackup,type BackupInfo} from './backup-client.ts';
import {PrivateBackupPanel} from './PrivateBackupPanel.tsx';

type Verification={createdAt:string;counts:{accounts:number;events:number;evidence:number;originals:number};proof:string};
type BackupEntry=BackupInfo&{hidden:boolean};
type History={entries:BackupEntry[];cursor:string|null};
type Action='reset'|'restore';
const intent={'X-Aurum-Intent':'write'};
function write(method:string,body:unknown) {
  return {method,headers:{...intent,'Content-Type':'application/json'},body:JSON.stringify(body)};
}

export function BackupVerificationPanel({tr,currency,onReset,emptyRevision}:{tr:Translate;currency:Currency;onReset:(view:LedgerView)=>void;emptyRevision?:number}) {
  const [target,setTarget]=useState<{file:File;preview?:Verification}>();
  const [confirmation,setConfirmation]=useState<{action:Action;permit:string;recovery:string}>();
  const [agreed,setAgreed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [failure,setFailure]=useState('');
  const [history,setHistory]=useState<History>();
  const [automatic,setAutomatic]=useState<boolean>();
  const [showHidden,setShowHidden]=useState(false);
  const [cleared,setCleared]=useState<number>();
  const [download,setDownload]=useState<{url:string;name:string}>();
  const [signIn,setSignIn]=useState(false);
  const safety=useRef<{id:string;next:number}|undefined>(undefined);
  const running=useRef(false);
  const zh=tr('en','zh')==='zh';
  const date=new Intl.DateTimeFormat(zh?'zh-SG':'en-SG',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Singapore'});
  useEffect(()=>()=>{if(download) URL.revokeObjectURL(download.url);},[download]);
  useEffect(()=>{
    void requestV2<{automatic:boolean}>('data/preferences').then(data=>setAutomatic(data.automatic),()=>{});
  },[]);

  async function perform(effect:()=>Promise<void>) {
    if(running.current) return;
    running.current=true;setBusy(true);setFailure('');setSignIn(false);
    try {await effect();}
    catch(error) {
      setMessage('');
      if(error instanceof LedgerHttpError) {
        if(['data_revision_changed','recovery_backup_required'].includes(error.code??'')) {safety.current=undefined;setConfirmation(undefined);}
        if(error.code==='fresh_access_required') setSignIn(true);
      }
      setFailure(describeLedgerError(error,zh));
    }
    finally {running.current=false;setBusy(false);}
  }
  async function verify(file:File) {
    setMessage(tr('Checking the encrypted backup in isolation…','正在隔离校验加密备份…'));
    const preview=await requestV2<Verification>('restore/verify',{method:'POST',headers:{...intent,'Content-Type':'application/zip'},body:file});
    setTarget({file,preview});
    setMessage(tr('Independent recovery check passed.','独立恢复校验通过。'));
    return preview;
  }
  function loadHistory(cursor?:string) {
    void perform(async()=>{
      const page=await requestV2<History>('data/backups'+(cursor?'?'+new URLSearchParams({cursor}):''));
      setHistory(previous=>cursor&&previous?{entries:[...previous.entries,...page.entries],cursor:page.cursor}:page);
    });
  }
  function historyFile(entry:BackupEntry,preview:boolean) {
    void perform(async()=>{
      setMessage(tr('Reading the saved encrypted backup…','正在读取加密备份…'));
      const file=await downloadBackup(createBackupDownload(entry.id),false,(done,total)=>setMessage(tr(
        'Reading '+done+' of '+total,'读取 '+done+' / '+total+' 段')));
      if(!file) return;
      if(preview) {setTarget({file});await verify(file);}
      else {setDownload({url:URL.createObjectURL(file),name:file.name});setMessage(tr('Backup ready to download.','备份已就绪。'));}
    });
  }
  function prepare(action:Action) {
    if(action==='restore'&&!target?.preview) return;
    void perform(async()=>{
      const status=await requestV2<{recent:boolean}>('data/identity');
      if(!status.recent) throw new LedgerHttpError(403,'fresh_access_required');
      setAgreed(false);
      setMessage(tr('Creating a safety backup of your current ledger…','正在备份当前账本…'));
      const job=safety.current??{id:crypto.randomUUID(),next:1};
      safety.current=job;
      const current=await requestV2<{id:string|null}>('data/current-backup');
      const recovery=current.id??await buildSafetyBackup(job,(done,total)=>setMessage(tr(
        'Safety backup '+done+' of '+total,'安全备份 '+done+' / '+total+' 段')));
      const proof=action==='restore'?target?.preview?.proof:undefined;
      const result=await requestV2<{permit:string;recovery:string}>('data/prepare',write('POST',{action,recovery,target:proof}));
      setConfirmation({action,...result});
      setMessage(tr('Safety backup complete.','当前账本备份已完成。'));
    });
  }
  function confirm() {
    if(!agreed||!confirmation) return;
    void perform(async()=>{
      const {action,permit}=confirmation;
      let result:{revision:number;view?:LedgerView};
      if(action==='restore'&&target) result=await requestV2('data/restore',{method:'POST',
        headers:{...intent,'Content-Type':'application/zip','X-Aurum-Permit':permit,'X-Aurum-Confirm':'restore-ledger'},body:target.file});
      else if(action==='reset') result=await requestV2('data/reset',write('POST',{permit,confirmation:'reset-ledger'}));
      else return;
      setConfirmation(undefined);setAgreed(false);setTarget(undefined);setHistory(undefined);safety.current=undefined;
      if(action==='reset') {setCleared(result.revision);await inspect(result.revision);}
      else {
        setMessage(tr('Backup restored. Your safety backup is in Backup history.','备份已恢复。覆盖前的副本保留在备份历史。'));
        try {onReset(result.view??await requestV2<LedgerView>('overview?month='+singaporeDate().slice(0,7)));}
        catch {setMessage(tr('Backup restored. Reload to see the updated ledger.','备份已恢复，请刷新查看更新后的账本。'));}
      }
    });
  }
  async function inspect(revision:number) {
    setMessage(tr('Ledger reset. Checking the empty workspace…','账本已重置，正在核验初始状态…'));
    try {
      const {view}=await requestV2<{view:LedgerView}>('data/empty?'+new URLSearchParams({currency,revision:String(revision)}));
      onReset(view);
      setMessage(tr('Accounts, transactions, evidence, chart and reports are empty.','账户、流水、凭证、资产曲线及财报均已核验为空。'));
      setCleared(undefined);
    } catch {setMessage(tr('Ledger reset. The empty workspace check is incomplete.','账本已重置，初始状态核验尚未完成。'));}
  }

  const counts=target?.preview?.counts;
  const recheck=cleared??emptyRevision;
  const resetting=confirmation?.action==='reset';
  return <>
    <PrivateBackupPanel zh={zh} onBackup={()=>setHistory(undefined)}/>
    <section className="form backup-verification">
      <h3>{tr('Automatic backup','自动备份')}</h3>
      <label className="reset-agreement"><input className="switch" type="checkbox" checked={automatic??false} disabled={busy||automatic===undefined}
        onChange={event=>{
          const value=event.target.checked,prior=automatic;
          setAutomatic(value);
          void perform(async()=>{
            try {setAutomatic((await requestV2<{automatic:boolean}>('data/preferences',write('PUT',{automatic:value}))).automatic);}
            catch(error) {setAutomatic(prior);throw error;}
          });
        }}/>{tr('Back up changes automatically','自动备份更改')}</label>
      {automatic===undefined&&<button className="text-action" disabled={busy} onClick={()=>void perform(async()=>{
        setAutomatic((await requestV2<{automatic:boolean}>('data/preferences')).automatic);
      })}>{tr('Load backup settings','读取备份设置')}</button>}
      <h3>{tr('Backup history','备份历史')}</h3>
      <button className="secondary" disabled={busy} onClick={()=>loadHistory()}>{tr(history?'Refresh backups':'Show backup history',history?'刷新备份':'查看备份历史')}</button>
      {history&&<>
        <label className="reset-agreement"><input type="checkbox" checked={showHidden} onChange={event=>setShowHidden(event.target.checked)}/>
          {tr('Show hidden backups','显示已隐藏备份')}</label>
        <ul className="backup-history">{history.entries.filter(item=>showHidden||!item.hidden).map(entry=><li key={entry.id}>
          <time dateTime={entry.createdAt}>{date.format(new Date(entry.createdAt))}</time>
          <small>{entry.complete?tr(entry.through+' entries',entry.through+' 条账本事件'):tr('Incomplete','未完成')}</small>
          <div className="data-actions">
            <button className="secondary compact" disabled={busy||!entry.complete} onClick={()=>historyFile(entry,true)}>{tr('Preview backup','预览备份')}</button>
            <button className="secondary compact" disabled={busy||!entry.complete} onClick={()=>historyFile(entry,false)}>{tr('Download','下载')}</button>
            <button className="text-action" disabled={busy||!entry.complete} onClick={()=>void perform(async()=>{
              const {hidden}=await requestV2<{hidden:boolean}>('data/backups/'+entry.id,write('PUT',{hidden:!entry.hidden}));
              setHistory({...history,entries:history.entries.map(item=>item.id===entry.id?{...item,hidden}:item)});
            })}>{entry.hidden?tr('Show','取消隐藏'):tr('Hide','隐藏')}</button>
          </div>
        </li>)}</ul>
        {history.entries.length===0&&!history.cursor&&<p className="muted">{tr('No saved backups yet.','暂无备份。')}</p>}
        {history.cursor&&<button className="secondary compact" disabled={busy} onClick={()=>loadHistory(history.cursor??undefined)}>{tr('More backups','查看更早备份')}</button>}
      </>}
      {download&&<a className="secondary" href={download.url} download={download.name}>{tr('Download encrypted ZIP','下载加密 ZIP')}</a>}
    </section>
    <section className="form backup-verification">
      <h3>{tr('Verify or restore a backup','验证或恢复备份')}</h3>
      <p className="muted">{tr('Choose an encrypted ZIP from Files, or preview a backup from history.','从「文件」选择加密 ZIP，或从备份历史中预览。')}</p>
      <input type="file" className="file-choice" aria-label={tr('Select an encrypted ZIP to verify','选择要验证的加密 ZIP')}
        accept=".zip,application/zip,application/x-zip-compressed" disabled={busy} onChange={event=>{
          const file=event.currentTarget.files?.[0];
          event.currentTarget.value='';
          if(file) {setTarget({file});setMessage(file.name);setFailure('');}
        }}/>
      <div className="data-actions">
        <button className="secondary" disabled={busy||!target} onClick={()=>{if(target) void perform(()=>verify(target.file).then(()=>{}));}}>{tr('Verify recovery','验证恢复')}</button>
        <button className="secondary" disabled={busy||!target?.preview} onClick={()=>prepare('restore')}>{tr('Review restore','准备恢复')}</button>
      </div>
      {counts&&<p className="muted">{date.format(new Date(target!.preview!.createdAt))} · {tr(
        `${counts.accounts} accounts · ${counts.events} entries · ${counts.evidence} evidence records · ${counts.originals} originals`,
        `${counts.accounts} 个账户 · ${counts.events} 笔流水 · ${counts.evidence} 条凭证 · ${counts.originals} 份原件`)}</p>}
    </section>
    <section className="form backup-verification">
      <h3>{tr('Reset ledger','重置账本')}</h3>
      <p className="muted">{tr('Aurum creates a safety backup before clearing accounts, transactions and evidence.','清除账户、流水和凭证前，Aurum 会自动创建安全备份。')}</p>
      <button className="secondary reset-action" disabled={busy} onClick={()=>prepare('reset')}>{tr('Review ledger reset','准备重置账本')}</button>
      {recheck!==undefined&&<button className="secondary" disabled={busy} onClick={()=>void perform(()=>inspect(recheck))}>{tr('Recheck empty workspace','重新核验初始状态')}</button>}
      {message&&<p className="message" role="status">{message}</p>}
      {failure&&<p className="message error" role="alert">{failure}</p>}
      {signIn&&<a className="secondary" href="/cdn-cgi/access/logout">{tr('Sign in again to verify your identity','重新登录以验证身份')}</a>}
    </section>
    {confirmation&&<WorkspaceSheet tr={tr} close={()=>{if(!busy){setConfirmation(undefined);setAgreed(false);}}}
      title={resetting?tr('Reset ledger?','确认重置账本？'):tr('Replace ledger with this backup?','确认用此备份覆盖账本？')}>
      <div className="form">
        <p>{resetting?tr('All accounts, transactions and evidence will be cleared. The safety backup remains in Backup history.',
          '所有账户、流水及凭证将清空。安全备份保留在备份历史。'):
          tr('The selected backup will replace your current ledger. The safety backup can restore the current data.',
            '所选备份将覆盖当前账本。安全备份可用于恢复当前资料。')}</p>
        <label className="reset-agreement"><input type="checkbox" checked={agreed} disabled={busy} onChange={event=>setAgreed(event.target.checked)}/>
          {tr('I understand the effect on the current ledger.','我已核对本次操作对当前账本的影响。')}</label>
        {failure&&<p className="message error" role="alert">{failure}</p>}
        <button className="primary reset-confirm" disabled={!agreed||busy} onClick={confirm}>
          {busy?tr('Applying…','正在执行…'):resetting?tr('Confirm ledger reset','确认重置账本'):tr('Confirm restore','确认恢复')}</button>
      </div>
    </WorkspaceSheet>}
  </>;
}
