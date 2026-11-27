import {useRef,useState} from 'react';
import type {Currency} from './core.ts';
import type {LedgerView} from './finance/incremental.ts';
import {describeLedgerError,requestV2} from './incremental-client.ts';
import {WorkspaceSheet,type Translate} from './WorkspaceForms.tsx';

type Verification={counts:{accounts:number;events:number;evidence:number;originals:number};proof:string|null};
const intent={'X-Aurum-Intent':'write'};
function post(body:unknown) {
  return {method:'POST',headers:{...intent,'Content-Type':'application/json'},body:JSON.stringify(body)};
}
export function BackupVerificationPanel({tr,currency,onReset,emptyRevision}:{tr:Translate;currency:Currency;onReset:(view:LedgerView)=>void;emptyRevision?:number}) {
  const [file,setFile]=useState<File>();
  const [verified,setVerified]=useState<Verification>();
  const [permit,setPermit]=useState('');
  const [agreed,setAgreed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [failure,setFailure]=useState('');
  const [cleared,setCleared]=useState<number>();
  const running=useRef(false);
  const zh=tr('en','zh')==='zh';
  async function perform(effect:()=>Promise<void>) {
    if(running.current) return;
    running.current=true;setBusy(true);setFailure('');
    try {await effect();}
    catch(error) {setMessage('');setFailure(describeLedgerError(error,zh));}
    finally {running.current=false;setBusy(false);}
  }
  function verify() {
    if(!file) return;
    void perform(async()=>{
      setVerified(undefined);setMessage(tr('Restoring into an isolated check…','正在独立试恢复…'));
      setVerified(await requestV2<Verification>('restore/verify',{method:'POST',headers:{...intent,'Content-Type':'application/zip'},body:file}));
      setMessage(tr('Independent recovery check passed.','独立恢复校验通过。'));
    });
  }
  function prepare() {
    if(!verified?.proof) return;
    void perform(async()=>{
      setAgreed(false);
      const result=await requestV2<{permit:string}>('test-ledger/prepare',post({proof:verified.proof}));
      setPermit(result.permit);
    });
  }
  function confirm() {
    if(!agreed||!permit) return;
    void perform(async()=>{
      const result=await requestV2<{revision:number}>('test-ledger/reset',post({permit,confirmation:'erase-test-ledger'}));
      setFile(undefined);setVerified(undefined);setPermit('');setAgreed(false);
      setCleared(result.revision);
      await inspect(result.revision);
    });
  }
  async function inspect(revision:number) {
    setMessage(tr('Test ledger cleared. Checking the empty workspace…','测试账本已清空，正在核验初始状态…'));
    try {
      const {view}=await requestV2<{view:LedgerView}>('test-ledger/empty?'+new URLSearchParams({currency,revision:String(revision)}));
      onReset(view);
      setMessage(tr('Accounts, transactions, evidence, chart and reports are empty.','账户、流水、凭证、资产曲线及财报均已核验为空。'));
      setCleared(undefined);
    } catch {
      setMessage(tr('Test ledger was cleared. The empty workspace check is incomplete.','测试账本已清空，初始状态核验尚未完成。'));
    }
  }
  const counts=verified?.counts;
  const recheck=cleared??emptyRevision;
  return <div className="form private-backup backup-verification">
    <h3>{tr('Check a downloaded backup','验证已下载的备份')}</h3>
    <p className="muted">{tr('Select your encrypted ZIP from Files. The check restores it separately from the current ledger.',
      '从「文件」选择已下载的加密 ZIP，独立试恢复，验证当前账本之外的备份副本。')}</p>
    <input type="file" className="file-choice" aria-label={tr('Select an encrypted ZIP to verify','选择要验证的加密 ZIP')}
      accept=".zip,application/zip" disabled={busy} onChange={event=>{
        const selected=event.currentTarget.files?.[0];
        event.currentTarget.value='';
        if(!selected) return;
        setFile(selected);setVerified(undefined);setMessage(selected.name);setFailure('');
      }}/>
    {file&&<button className="secondary" disabled={busy} onClick={verify}>{tr('Verify recovery','验证恢复')}</button>}
    {message&&<p className="message" role="status">{message}</p>}
    {failure&&<p className="message error" role="alert">{failure}</p>}
    {verified&&!verified.proof&&<p className="muted">{tr('Recovery verified. Reset is offered only for the current test ledger and before its one-time reset.',
      '已验证恢复。只有当前测试账本的备份可用于一次性清空。')}</p>}
    {counts&&<p className="muted">{tr(`${counts.accounts} accounts · ${counts.events} entries · ${counts.evidence} evidence records · ${counts.originals} originals`,
      `${counts.accounts} 个账户 · ${counts.events} 笔流水 · ${counts.evidence} 条凭证记录 · ${counts.originals} 份原件`)}</p>}
    {verified?.proof&&<button className="secondary reset-action" disabled={busy} onClick={prepare}>{tr('Review test ledger reset','准备清空测试账本')}</button>}
    {recheck!==undefined&&<button className="secondary" disabled={busy} onClick={()=>void perform(()=>inspect(recheck))}>{tr('Recheck empty workspace','重新核验初始状态')}</button>}
    {permit&&<WorkspaceSheet tr={tr} close={()=>{if(!busy){setPermit('');setAgreed(false);}}} title={tr('Clear test ledger?','确认清空测试账本？')}>
      <div className="form">
        <p>{tr('This one-time action clears accounts, transactions and evidence from the staging ledger. Keep the verified ZIP in Files.',
          '这项一次性操作将清空测试账本的账户、流水与凭证。请将已验证的 ZIP 保存在「文件」。')}</p>
        <label className="reset-agreement"><input type="checkbox" checked={agreed} disabled={busy} onChange={event=>setAgreed(event.target.checked)}/>
          {tr('This ledger contains only test data.','我确认此账本仅包含测试数据。')}</label>
        {failure&&<p className="message error" role="alert">{failure}</p>}
        <button className="primary reset-confirm" disabled={!agreed||busy} onClick={confirm}>{busy?tr('Clearing…','正在清空…'):tr('Confirm clear test ledger','确认清空测试账本')}</button>
      </div>
    </WorkspaceSheet>}
  </div>;
}
