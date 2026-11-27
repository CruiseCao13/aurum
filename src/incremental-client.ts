import type {LedgerPage,LedgerPort,LedgerView} from './finance/incremental.ts';

export async function requestV2<T>(path:string,init?:RequestInit,transport:typeof fetch=fetch):Promise<T> {
    const response=await transport('/api/v2/'+path,{...init,credentials:'same-origin',cache:'no-store',redirect:'manual'});
    if(!response.ok) {
      const body:unknown=await response.json().catch(()=>null);
      const code=body&&typeof body==='object'&&'error' in body&&typeof body.error==='string'?body.error:undefined;
      throw new LedgerHttpError(response.type==='opaqueredirect'?401:response.status,code);
    }
    return response.json() as Promise<T>;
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
  constructor(status:number,readonly code?:string) {super('Private ledger request failed');this.status=status;}
}

export async function unifiedWrite(path:string,revision:number,body:unknown) {
  const init:RequestInit={method:'POST',body:JSON.stringify(body),headers:{
    'Content-Type':'application/json','X-Aurum-Intent':'write','If-Match':`"${revision}"`,'Idempotency-Key':crypto.randomUUID()
  }};
  try {return await requestV2<{revision:number}>(path,init);}
  catch(error) {
    if(error instanceof LedgerHttpError&&error.status<500) throw error;
    return requestV2<{revision:number}>(path,init);
  }
}
