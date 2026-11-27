import type {D1Database,R2Bucket,Fetcher,ExecutionContext,ScheduledController} from '@cloudflare/workers-types';
import type {JWTVerifyGetKey} from 'jose';
import {authenticate,type IdentityConfig} from './auth.ts';
import {D1Repository} from './repository.ts';
import {HttpError,maxStateBytes,validateState} from './state.ts';
import {Encryption,sha256} from './crypto.ts';
import {exportArchive,Files,maxArchiveBytes,maxFileBytes,openArchive,supportedFile} from './archive.ts';

export interface Env extends IdentityConfig {
  ASSETS:Fetcher; LEDGER?:D1Database; PRIVATE_FILES?:R2Bucket;
  APP_ORIGIN?:string; FILE_KEY_ID?:string; FILE_KEYS?:string;
  BACKUP_KEY_ID?:string; BACKUP_KEYS?:string;
  SCHEDULED_BACKUPS?:string;
}
const csp="default-src 'none'; script-src 'self' 'sha256-nZawsLVTkwdI+TFGMxLW1/jRKSZcR5Q4i6cyMq2ypM8='; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const decoder=new TextDecoder('utf-8',{fatal:true});
function security(headers:Headers) {
  headers.set('Content-Security-Policy',csp);
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('Referrer-Policy','no-referrer');
  headers.set('X-Frame-Options','DENY');
  headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  return headers;
}
function privateHeaders(extra?:HeadersInit) {
  const headers=security(new Headers(extra));
  headers.set('Cache-Control','private, no-store');
  headers.set('Cloudflare-CDN-Cache-Control','no-store');
  return headers;
}
function json(value:unknown,status=200,extra?:HeadersInit) {
  const headers=privateHeaders(extra);
  headers.set('Content-Type','application/json; charset=utf-8');
  return new Response(JSON.stringify(value),{status,headers});
}
async function bounded(request:Request,max:number) {
  if (!request.body) throw new HttpError(400,'body_required');
  if(Number(request.headers.get('Content-Length'))>max) throw new HttpError(413,'body_limit');
  const input=request.body.getReader();
  const parts:Uint8Array[]=[];
  let size=0;
  while(true) {
    const chunk=await input.read();
    if(chunk.done) break;
    size+=chunk.value.length;
    if(size>max) {
      await input.cancel();
      throw new HttpError(413,'body_limit');
    }
    parts.push(chunk.value);
  }
  const data=new Uint8Array(size);
  let offset=0;
  for(const part of parts) {data.set(part,offset);offset+=part.length;}
  return data;
}
function requireMutation(request:Request,env:Env) {
  if(!env.APP_ORIGIN || new URL(request.url).origin!==env.APP_ORIGIN ||
     request.headers.get('Origin')!==env.APP_ORIGIN || request.headers.get('X-Aurum-Intent')!=='write' ||
     ![null,'same-origin'].includes(request.headers.get('Sec-Fetch-Site'))) throw new HttpError(403,'origin_denied');
}
function requireType(request:Request,mime:string) {
  if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!==mime) throw new HttpError(415,'unsupported_type');
}
function operation(request:Request,path:string) {
  const id=request.headers.get('Idempotency-Key');
  const match=/^"(0|[1-9]\d{0,14})"$/.exec(request.headers.get('If-Match')??'');
  if(!id || !/^[a-zA-Z0-9_-]{16,96}$/.test(id) || !match) throw new HttpError(428,'write_precondition_required');
  return {key:path+'/'+id,base:Number(match[1])};
}
function repository(env:Env) {
  if(!env.LEDGER) throw new HttpError(503,'storage_unavailable');
  return new D1Repository(env.LEDGER);
}
function fileStore(env:Env) {
  if(!env.PRIVATE_FILES)throw new HttpError(503,'storage_unavailable');
  return new Files(env.PRIVATE_FILES,new Encryption('file',env.FILE_KEY_ID,env.FILE_KEYS));
}
function backupKey(env:Env) {
  if(!env.BACKUP_KEY_ID || env.BACKUP_KEY_ID===env.FILE_KEY_ID) throw new HttpError(503,'backup_unavailable');
  // Reject reuse even if the same key material is assigned another identifier.
  const old=Object.values(JSON.parse(env.FILE_KEYS??'{}'));
  if(Object.values(JSON.parse(env.BACKUP_KEYS??'{}')).some(value=>old.includes(value))) throw new HttpError(503,'backup_unavailable');
  return new Encryption('backup',env.BACKUP_KEY_ID,env.BACKUP_KEYS);
}

export function createWorker(localKeys?:JWTVerifyGetKey) {
  return {
    async fetch(request:Request,env:Env):Promise<Response> {
      const path=new URL(request.url).pathname;
      if(path!=='/api' && !path.startsWith('/api/')) {
        const raw=await env.ASSETS.fetch(request as never);
        const headers=new Headers([...raw.headers]);
        const html=headers.get('Content-Type')?.startsWith('text/html');
        return new Response(raw.body as ReadableStream<Uint8Array>|null,{
          status:raw.status,statusText:raw.statusText,headers:html?privateHeaders(headers):security(headers)
        });
      }
      try {
        if(!path.startsWith('/api/v1/')) throw new HttpError(404,'not_found');
        await authenticate(request,env,localKeys);
        const repo=repository(env);
        const read=request.method==='GET';
        if (!read) requireMutation(request,env);
        await repo.throttle(path==='/api/v1/backup'?'backup':read?'read':'write',path==='/api/v1/backup'?4:read?90:30);
        if(read && path==='/api/v1/state') {
          const result=await repo.read();
          return json({api:1,...result},200,{ETag:`"${result.revision}"`});
        }
        if(request.method==='PUT' && path==='/api/v1/state' || request.method==='POST' && path==='/api/v1/migrate') {
          requireType(request,'application/json');
          const command=operation(request,path);
          const body=await bounded(request,maxStateBytes);
          let input:unknown;
          try {input=JSON.parse(decoder.decode(body));} catch {throw new HttpError(400,'invalid_json');}
          const fresh=path.endsWith('/migrate');
          return json(await repo.commit({...command,digest:await sha256(body),state:validateState(input,fresh),fresh}));
        }
        if(path==='/api/v1/backup' && read) {
          const raw=await exportArchive(repo,fileStore(env),backupKey(env));
          return new Response(raw,{headers:privateHeaders({'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="aurum-backup.ae1"'})});
        }
        if(path==='/api/v1/restore' && request.method==='POST') {
          requireType(request,'application/octet-stream');
          const command=operation(request,path);
          if(command.base!==0) throw new HttpError(409,'restore_requires_empty_workspace');
          const body=await bounded(request,maxArchiveBytes);
          const result=await openArchive(decoder.decode(body),backupKey(env));
          const objects=fileStore(env);
          // Uncommitted objects have no database index and are unreachable through the API.
          for(const {file,bytes} of result.files) await objects.save(file,bytes);
          return json(await repo.commit({...command,digest:await sha256(body),fresh:true,state:result.state,files:result.files.map(item=>item.file)}));
        }
        const fileMatch=/^\/api\/v1\/files\/([a-f0-9]{64})$/.exec(path);
        if(fileMatch && (read || request.method==='PUT')) {
          const id=fileMatch[1];
          if(read) {
            const record=await repo.file(id);
            if(!record)throw new HttpError(404,'not_found');
            return new Response(await fileStore(env).read(record),{headers:privateHeaders({
              'Content-Type':record.mime,'Content-Disposition':'attachment'
            })});
          }
          if(!(await repo.read()).state.evidence?.documents.some(doc=>doc.id===id))throw new HttpError(404,'not_found');
          const mime=request.headers.get('Content-Type')??'';
          const bytes=await bounded(request,maxFileBytes);
          if(!supportedFile(bytes,mime))throw new HttpError(415,'unsupported_file');
          const record={id,mime,size:bytes.length,stored_at:new Date().toISOString()};
          await fileStore(env).save(record,bytes);
          await repo.attach(record);
          return json({id,stored:true},201);
        }
        throw new HttpError(404,'not_found');
      } catch(error) {
        const safe=error instanceof HttpError ? error : new HttpError(500,'operation_failed');
        return json({error:safe.code},safe.status,safe.status===429 ? {'Retry-After':'60'}:undefined);
      }
    },
    async scheduled(_event:ScheduledController,env:Env,context:ExecutionContext) {
      if(env.SCHEDULED_BACKUPS!=='enabled' || !env.PRIVATE_FILES)return;
      const bucket=env.PRIVATE_FILES;
      const day=new Date().toISOString().slice(0,10);
      context.waitUntil((async()=>{
        const result=await exportArchive(repository(env),fileStore(env),backupKey(env));
        await bucket.put('backups/'+day+'.ae1',result,{onlyIf:{etagDoesNotMatch:'*'}});
      })());
    }
  };
}
export default createWorker();
