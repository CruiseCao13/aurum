import type {LedgerPage,LedgerPort,LedgerView} from './finance/incremental.ts';

export async function requestV2<T>(path:string,init?:RequestInit,transport:typeof fetch=fetch):Promise<T> {
    const controller=init?.signal?null:new AbortController();
    const timer=controller?setTimeout(()=>controller.abort(),24_000):undefined;
    try {
      const response=await transport('/api/v2/'+path,{...init,signal:init?.signal??controller?.signal,credentials:'same-origin',cache:'no-store',redirect:'manual'});
      if(!response.ok) {
        const body:unknown=await response.json().catch(()=>null);
        const code=body&&typeof body==='object'&&'error' in body&&typeof body.error==='string'?body.error:undefined;
        const detail=body&&typeof body==='object'&&'detail' in body&&typeof body.detail==='string'&&/^[a-z_0-9]{1,64}$/.test(body.detail)?body.detail:undefined;
        throw new LedgerHttpError(response.type==='opaqueredirect'?401:response.status,code,response.headers.get('cf-ray')?.split('-')[0],detail);
      }
      return await response.json() as T;
    } finally {clearTimeout(timer);}
}
export function ledgerHttp(transport:typeof fetch=fetch):LedgerPort {
  const request=<T>(path:string,init?:RequestInit)=>requestV2<T>(path,init,transport);
  return {
    overview:(month)=>request<LedgerView>('overview?'+new URLSearchParams({month})),
    activity(input) {
      const query=new URLSearchParams();
      for(const [key,value] of Object.entries(input)) if(value!==undefined) query.set(key,String(value));
      return request<LedgerPage>('events?'+query);
    },
    async append(command,revision,key) {
      const init:RequestInit={method:'POST',body:JSON.stringify(command),headers:{
        'Content-Type':'application/json','X-Aurum-Intent':'write','If-Match':`"${revision}"`,'Idempotency-Key':key
      }};
      try {return await request('commands',init);}
      catch(error) {
        if(error instanceof LedgerHttpError && error.status<500) throw error;
        return request('commands',init);
      }
    }
  };
}
export class LedgerHttpError extends Error {
  readonly status:number;
  readonly code?:string;
  readonly trace?:string;
  readonly detail?:string;
  constructor(status:number,code?:string,trace?:string,detail?:string) {
    super('Private ledger request failed');this.status=status;this.code=code;this.trace=trace;this.detail=detail;
  }
}

export async function unifiedWrite(path:string,revision:number,body:unknown) {
  const init:RequestInit={method:'POST',body:JSON.stringify(body),headers:{
    'Content-Type':'application/json','X-Aurum-Intent':'write','If-Match':`"${revision}"`,'Idempotency-Key':crypto.randomUUID()
  }};
  try {return await requestV2<{revision:number}>(path,init);}
  catch(error) {
    if(error instanceof LedgerHttpError&&(error.status<500||error.status===503&&Boolean(error.code))) throw error;
    return requestV2<{revision:number}>(path,init);
  }
}

export function describeLedgerError(error:unknown,zh:boolean) {
  const text=(en:string,cn:string)=>zh?cn:en;
  if(!(error instanceof LedgerHttpError)) return text('The connection was interrupted. Check your network and try again.','连接中断。请检查网络后重试。');
  if(error.code==='origin_denied') return text('Open the workspace from its original address and try again.','请使用工作区的原始网址打开并重试。');
  if([401,403].includes(error.status)) return text('Your session has expired. Reload and sign in again.','会话已失效，请重新加载并登录。');
  if(error.code==='invalid_account') return text('This account change is not allowed. Check the name and account type.','无法保存此账户更改。请核对名称和账户类型。');
  if(error.code==='invalid_posting') return text('The ledger could not verify this entry. Check the date, amount and accounts.','无法核对这笔交易。请检查日期、金额和账户。');
  if(error.code==='statement_account_mismatch') return text('Choose an active account with the same currency as the statement.','请选择与账单币种相同的未归档账户。');
  const detail=error.detail?' · '+error.detail:'';
  if(['storage_unavailable','encryption_unavailable','r2_get_failed','r2_put_failed'].includes(error.code??'')) return text(
    'Private document storage is unavailable. Your file has not been posted.','私有文件存储暂不可用，文件未入账。')+(detail||' · '+error.code);
  if(error.code==='backup_unavailable') return text('Encrypted backup is unavailable.','加密备份暂不可用。')+detail;
  if(error.code==='invalid_verification_backup') return text('Recovery failed. Check that the ZIP is complete and its recovery key is available.',
    '试恢复失败。请核对 ZIP 是否完整、对应备份密钥是否可用。');
  if(error.code==='verification_limit') return text(
    'This request exceeds the size limit. For larger backups, use segmented recovery.','本次请求超过容量上限。较大的备份请使用分段恢复。');
  if(error.code==='reset_proof_expired'||error.code==='reset_revision_changed') return text(
    'The confirmation expired or the ledger changed. Download and verify the latest backup.','确认已过期或账本已变更。请下载并验证最新备份。');
  if(error.code==='test_reset_used') return text('The one-time test ledger reset has already been used.','测试账本的一次性清空已经完成。');
  if(error.code==='legacy_workspace') return text('This workspace needs its saved records migrated before use.','此工作区需要先迁移已保存的记录。');
  if(error.code==='restore_in_progress') return text('A backup restore is unfinished. Re-select that backup to continue.','备份恢复尚未完成。请重新选择同一备份继续。');
  if(error.status===409) return text('The workspace changed. Reload the latest balances and try again.','工作区已更新，请刷新余额后重试。');
  if(error.status===413) return text('This file or its extracted records exceed the upload limit. Try a smaller statement.','文件或提取记录超过上传上限，请尝试较小的账单。');
  if(error.status===415||error.status===422) return text('The document could not be verified. Check its format and try again.','无法核对文件。请检查文件格式后重试。');
  if(error.status===429) return text('Too many requests. Wait one minute and retry.','操作过于频繁，请等一分钟后重试。');
  return text('The server could not finish this request. Try again with a smaller file or check Workspace status.',
    '服务器未能处理请求。请尝试较小的文件，或到「工作区状态」检查。')+(error.trace?' · '+error.trace:'');
}
