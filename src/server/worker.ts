import type {D1Database,R2Bucket,Fetcher,ExecutionContext,ScheduledController} from '@cloudflare/workers-types';
import type {JWTVerifyGetKey} from 'jose';
import {currencies,type Currency} from '../core.ts';
import {authenticate,type IdentityConfig} from './auth.ts';
import {combineExchangeHoldings,exchangeSnapshots} from '../finance/exchange-portfolio.ts';
import {brokeragePerformance} from '../finance/broker.ts';
import {LedgerReads} from './ledger-reads.ts';
import {fileId,UnifiedEvidence} from './unified-evidence.ts';
import {wealthRanges,type WealthRange} from '../finance/wealth-history.ts';
import {day,decimalUnits,eventId} from '../finance/incremental.ts';
import {IncrementalLedger} from './incremental.ts';
import {archiveId,maxSegmentBytes,SegmentedArchives} from './segments.ts';
import {MarketVault,type Broker} from './market-vault.ts';
import {D1Repository} from './repository.ts';
import {HttpError,maxStateBytes,validateState} from './state.ts';
import {Encryption,KeyConfigurationError,sha256} from './crypto.ts';
import {privateStorageReadiness} from './readiness.ts';
import {verificationZipLimit} from '../backup-zip.ts';
import {LedgerManagement,prepareDataBody,confirmDataBody} from './ledger-management.ts';
import {ExchangeImport} from './exchange-import.ts';
import {exchangeLimit} from '../finance/exchange-schema.ts';
import {BackupPreferences} from './backup-preferences.ts';
import {z} from 'zod';
import {exportArchive,Files,maxArchiveBytes,maxFileBytes,maxUnifiedFileBytes,openArchive,supportedFile} from './archive.ts';

export interface Env extends IdentityConfig {
  ASSETS:Fetcher; LEDGER?:D1Database; PRIVATE_FILES?:R2Bucket;
  APP_ORIGIN?:string; FILE_KEY_ID?:string; FILE_KEYS?:string;
  BACKUP_KEY_ID?:string; BACKUP_KEYS?:string;
  SCHEDULED_BACKUPS?:string;
  MOOMOO_CONNECTION?:string;MOOMOO_ACCOUNT_CONNECTION?:string;MOOMOO_CLIENT_ID?:string;TIGER_CONNECTION?:string;TIGER_ACCOUNT_CONNECTION?:string;TIGER_CLIENT_ID?:string;MARKET_KEY_ID?:string;MARKET_KEYS?:string;
}
const csp="default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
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
function fileStore(env:Env,limit=maxFileBytes) {
  if(!env.PRIVATE_FILES)throw new HttpError(503,'storage_unavailable','r2_binding_missing');
  return new Files(env.PRIVATE_FILES,new Encryption('file',env.FILE_KEY_ID,env.FILE_KEYS),limit);
}
export function backupKey(env:Pick<Env,'FILE_KEYS'|'FILE_KEY_ID'|'BACKUP_KEYS'|'BACKUP_KEY_ID'>) {
  try {
    const backup=new Encryption('backup',env.BACKUP_KEY_ID,env.BACKUP_KEYS);
    backup.assertSeparate(env.FILE_KEYS,env.FILE_KEY_ID);
    return backup;
  } catch(error) {throw new HttpError(503,'backup_unavailable',error instanceof KeyConfigurationError?error.reason:undefined);}
}

function number(value:string|null) {
  if(value===null) return undefined;
  if(!/^\d{1,15}$/.test(value)) throw new HttpError(400,'invalid_cursor');
  return Number(value);
}
function segmented(env:Env,ledger:IncrementalLedger) {
  if(!env.PRIVATE_FILES) throw new HttpError(503,'storage_unavailable','r2_binding_missing');
  return new SegmentedArchives(ledger,env.PRIVATE_FILES,backupKey(env),
    env.FILE_KEYS?fileStore(env,maxUnifiedFileBytes):undefined);
}
function market(env:Env,broker:Broker,account=false) {
  const clientId=broker==='tiger'?env.TIGER_CLIENT_ID:env.MOOMOO_CLIENT_ID;
  const enabled=(broker==='tiger'?(account?env.TIGER_ACCOUNT_CONNECTION:env.TIGER_CONNECTION):account?env.MOOMOO_ACCOUNT_CONNECTION:env.MOOMOO_CONNECTION)==='enabled';
  if(!enabled||!env.LEDGER||!clientId||!env.APP_ORIGIN?.startsWith('https://')) return null;
  try {
    const encryption=new Encryption('market',env.MARKET_KEY_ID,env.MARKET_KEYS);
    encryption.assertSeparate(env.FILE_KEYS);
    encryption.assertSeparate(env.BACKUP_KEYS);
    return {vault:new MarketVault(env.LEDGER,encryption,fetch,broker,account?'account':'quotes'),clientId};
  } catch {throw new HttpError(503,'market_unavailable');}
}

async function incremental(request:Request,env:Env,path:string,identity:{subject:string;issuedAt:number}) {
  if(!env.LEDGER) throw new HttpError(503,'storage_unavailable');
  const ledger=new IncrementalLedger(env.LEDGER);
  const query=new URL(request.url).searchParams;
  if(request.method==='POST'&&['/accounts/delete','/transactions/change'].includes(path)) {
    if(Date.now()-identity.issuedAt*1000>15*60*1000) throw new HttpError(403,'fresh_access_required');
    requireType(request,'application/json');
    const op=operation(request,path),body=await bounded(request,4096);
    let input:unknown;
    try {input=JSON.parse(decoder.decode(body));} catch {throw new HttpError(400,'invalid_json');}
    const move={id:op.key,revision:op.base,hash:await sha256(body)};
    if(path==='/accounts/delete') {
      const args=z.strictObject({id:eventId}).safeParse(input);
      if(!args.success) throw new HttpError(422,'invalid_account');
      return json(await ledger.deleteAccount(move,args.data.id));
    }
    const args=z.discriminatedUnion('action',[
      z.strictObject({action:z.literal('delete'),id:eventId}),
      z.strictObject({action:z.literal('correct'),id:eventId,posted:day,amount:z.string().regex(/^[1-9]\d{0,28}$/),memo:z.string().max(400)})
    ]).safeParse(input);
    if(!args.success) throw new HttpError(422,'invalid_posting');
    return json(await ledger.changeManualEntry(move,args.data.id,args.data.action==='correct'?args.data:{}));
  }
  if(path==='/readiness'&&(request.method==='GET'||request.method==='POST')) {
    await ledger.assertReadable();
    return json(await privateStorageReadiness(env,request.method==='POST'));
  }
  if(path==='/accounts'&&request.method==='POST') {
    const op=operation(request,path);
    requireType(request,'application/json');
    const raw=await bounded(request,4096);
    let body:unknown;
    try {body=JSON.parse(decoder.decode(raw));} catch {throw new HttpError(400,'invalid_json');}
    return json(await ledger.editAccount({id:op.key,revision:op.base,hash:await sha256(raw)},body));
  }
  if(request.method==='POST'&&['/exchange/preview','/exchange/confirm'].includes(path)) {
    requireType(request,'application/json');
    const raw=await bounded(request,exchangeLimit);
    let name='Aurum Exchange.json';
    try {
      const supplied=decodeURIComponent(request.headers.get('X-Aurum-File-Name')??'');
      if(supplied.length<=200&&/^[^\u0000-\u001f\\/]+\.json$/i.test(supplied)) name=supplied;
    } catch { /* Keep the neutral display name for malformed input. */ }
    const exchange=new ExchangeImport(env.LEDGER,ledger);
    if(path==='/exchange/preview') return json(await exchange.preview(raw,name));
    const op=operation(request,path);
    return json(await exchange.commit({id:op.key,revision:op.base,hash:await sha256(raw)},raw,name,fileStore(env,maxUnifiedFileBytes)));
  }
  if(path==='/portfolio'&&request.method==='GET') {
    await ledger.assertReadable();
    const evidence=await new UnifiedEvidence(env.LEDGER,ledger).evidence();
    const approved=new Set(evidence.batches.filter(batch=>batch.status==='confirmed').flatMap(batch=>batch.documents));
    const groups=new Map<string,{first:string;last:string}>();
    for(const doc of evidence.documents) {
      if(!doc.brokerage||!approved.has(doc.id)) continue;
      const {broker,account,from,to}=doc.brokerage,key=broker+'/'+account;
      const group=groups.get(key);
      groups.set(key,{first:group&&group.first<from?group.first:from,last:group&&group.last>to?group.last:to});
    }
    const holdings=[...groups.entries()].flatMap(([key,{first,last}])=>
      brokeragePerformance(evidence,first,last).filter(row=>row.broker+'/'+row.account===key));
    const snapshots=exchangeSnapshots(evidence);
    return json({holdings:combineExchangeHoldings(holdings,snapshots),snapshots});
  }
  if(path==='/markets/quotes'&&request.method==='GET') {
    const symbols=[...new Set(query.getAll('symbol'))];
    if(!symbols.length||symbols.length>12||symbols.some(symbol=>!/^(US|HK)\.[A-Z0-9.-]{1,20}$/.test(symbol))) {
      throw new HttpError(400,'invalid_quote_symbols');
    }
    const quotes:Array<Awaited<ReturnType<MarketVault['quotes']>>[number]&{broker:Broker}>=[];
    let connected=false;
    for(const broker of ['tiger','moomoo'] as const) {
      const marketConfig=market(env,broker);
      const missing=symbols.filter(symbol=>!quotes.some(quote=>quote.symbol===symbol&&quote.freshness!=='stale'));
      if(!missing.length) break;
      if(!marketConfig||!await marketConfig.vault.connected()) continue;
      connected=true;
      const found=await marketConfig.vault.quotes(missing).catch(()=>[]);
      for(const quote of found) {
        const at=quotes.findIndex(current=>current.symbol===quote.symbol);
        if(at<0) quotes.push({...quote,broker});
        else if(quote.freshness!=='stale'||quote.time>quotes[at].time) quotes[at]={...quote,broker};
      }
    }
    return json({quotes,connected});
  }
  const marketRoute=/^\/markets\/(tiger|moomoo|tiger-account|moomoo-account)\/(status|connect|disconnect|callback|quotes|snapshot)$/.exec(path);
  if(marketRoute) {
    const account=marketRoute[1].endsWith('-account');
    const broker=marketRoute[1].startsWith('tiger')?'tiger':'moomoo',action=marketRoute[2];
    const configuration=market(env,broker,account);
    if(action==='status'&&request.method==='GET') return json({available:!!configuration,connected:configuration?await configuration.vault.connected():false});
    if(!configuration) throw new HttpError(503,'market_disabled');
    const {vault,clientId}=configuration;
    if(action==='connect'&&request.method==='POST') return json(await vault.begin(clientId,env.APP_ORIGIN!));
    if(action==='disconnect'&&request.method==='POST') {
      await vault.disconnect();
      return json({connected:false});
    }
    if(action==='callback'&&request.method==='GET') {
      await vault.accept(query.get('state')??'',query.get('code')??'');
      return new Response(null,{status:303,headers:privateHeaders({Location:'/#markets'})});
    }
    if(!account&&action==='quotes'&&request.method==='GET') return json({quotes:await vault.quotes(query.getAll('symbol'))});
    if(account&&action==='snapshot'&&request.method==='GET') return json(await vault.accountSnapshot());
    throw new HttpError(404,'not_found');
  }
  if(path.startsWith('/evidence')||path==='/migrate') {
    const evidence=new UnifiedEvidence(env.LEDGER,ledger);
    if(path==='/evidence'&&request.method==='GET') return json(await evidence.workspace());
    if(path==='/evidence/statements'&&request.method==='GET') {
      const account=eventId.safeParse(query.get('account'));
      if(!account.success) throw new HttpError(400,'invalid_account');
      return json(await evidence.statements(account.data));
    }
    if(path==='/evidence/links'&&request.method==='GET') {
      const event=eventId.safeParse(query.get('event'));
      if(!event.success) throw new HttpError(400,'invalid_event');
      return json(await evidence.links(event.data));
    }
    const original=/^\/evidence\/originals\/([^/]+)$/.exec(path);
    if(original&&request.method==='GET'&&fileId.safeParse(original[1]).success) {
      const record=await evidence.original(original[1]);
      if(!record) throw new HttpError(404,'not_found');
      return new Response(await fileStore(env,maxUnifiedFileBytes).read(record),{headers:privateHeaders({
        'Content-Type':'application/octet-stream','Content-Disposition':'attachment'
      })});
    }
    if(request.method==='POST'&&['/migrate','/evidence/stage','/evidence/action'].includes(path)) {
      const op=operation(request,path);
      const migration=path==='/migrate';
      requireType(request,migration?'application/octet-stream':'application/json');
      const raw=await bounded(request,migration?maxArchiveBytes:path==='/evidence/stage'?6*1024*1024:16384);
      const move={id:op.key,revision:op.base,hash:await sha256(raw)};
      if(migration) {
        let envelope:string;
        try {envelope=decoder.decode(raw);} catch {throw new HttpError(422,'invalid_archive');}
        const opened=await openArchive(envelope,backupKey(env));
        return json(await evidence.migrate(move,opened.state,opened.files,fileStore(env,maxUnifiedFileBytes)));
      }
      let body:unknown;
      try {body=JSON.parse(decoder.decode(raw));} catch {throw new HttpError(400,'invalid_json');}
      if(path==='/evidence/action'&&body&&typeof body==='object'&&'action' in body&&body.action==='delete'&&
         Date.now()-identity.issuedAt*1000>15*60*1000) throw new HttpError(403,'fresh_access_required');
      return json(path==='/evidence/stage'?await evidence.stage(move,body,fileStore(env,maxUnifiedFileBytes)):await evidence.action(move,body));
    }
    throw new HttpError(404,'not_found');
  }
  if(request.method==='GET'&&path==='/overview') {
    const view=await ledger.overview(query.get('month')??'');
    return json({api:2,...view},200,{ETag:`"${view.revision}"`});
  }
  if(request.method==='GET'&&path==='/transactions') {
    return json(await new LedgerReads(env.LEDGER,ledger).transactions({
      through:number(query.get('through')),cursor:query.get('cursor')??undefined,
      account:query.get('account')??undefined,currency:query.get('currency')??undefined,
      kind:query.get('kind')??undefined,search:query.get('search')??undefined
    }));
  }
  if(request.method==='GET'&&(path==='/snapshots'||path==='/wealth-history')) {
    const currency=query.get('currency') as Currency;
    if(!currencies.includes(currency)) throw new HttpError(400,'invalid_currency');
    const reads=new LedgerReads(env.LEDGER,ledger);
    if(path==='/snapshots') return json(await reads.snapshots(currency));
    const period=(query.get('range')??'1M') as WealthRange;
    if(!wealthRanges.includes(period)) throw new HttpError(400,'invalid_range');
    const history=await reads.wealthHistory(currency,period);
    return json(query.has('range')?history:history.points);
  }
  if(request.method==='GET'&&path==='/reports') {
    const result=await new LedgerReads(env.LEDGER,ledger).report(query.get('from')??'',query.get('to')??'');
    const evidence=await new UnifiedEvidence(env.LEDGER,ledger).evidence();
    if((await ledger.assertReadable()).revision!==result.revision) throw new HttpError(409,'revision_conflict');
    const snapshots=exchangeSnapshots(evidence,result.to);
    return json({...result,brokerage:combineExchangeHoldings(brokeragePerformance(evidence,result.from,result.to),snapshots),
      ...(snapshots.length?{brokerageSnapshots:snapshots}:undefined)});
  }
  if(request.method==='GET'&&path==='/events') {
    const raw=query.get('account');
    if(raw!==null&&!eventId.safeParse(raw).success) throw new HttpError(400,'invalid_account');
    return json(await ledger.activity({account:raw??undefined,before:number(query.get('before')),
      through:number(query.get('through')),limit:number(query.get('limit'))}));
  }
  if(request.method==='GET'&&path==='/reconciliation') {
    const account=eventId.safeParse(query.get('account')),from=day.safeParse(query.get('from')),to=day.safeParse(query.get('to'));
    if(!account.success||!from.success||!to.success||from.data>to.data) throw new HttpError(400,'invalid_range');
    const result=await ledger.reconciliation(account.data,from.data,to.data);
    const statement=query.get('closing');
    if(statement===null) return json(result);
    const closing=decimalUnits.safeParse(statement);
    if(!closing.success) throw new HttpError(400,'invalid_statement_balance');
    const difference=BigInt(result.closing)-BigInt(closing.data);
    return json({...result,statementClosing:closing.data,difference:String(difference),matched:difference===0n});
  }
  if(request.method==='POST'&&path==='/commands') {
    requireType(request,'application/json');
    const op=operation(request,path);
    const body=await bounded(request,256*1024);
    let input:unknown;
    try {input=JSON.parse(decoder.decode(body));} catch {throw new HttpError(400,'invalid_json');}
    return json(await ledger.commit({id:op.key,revision:op.base,hash:await sha256(body)},input));
  }
  if(path==='/restore/verify'||path.startsWith('/data/')) {
    const method=request.method;
    const recent=Date.now()-identity.issuedAt*1000<=15*60*1000;
    const readJson=async()=>{
      requireType(request,'application/json');
      const raw=await bounded(request,4096);
      try {return JSON.parse(decoder.decode(raw)) as unknown;} catch {throw new HttpError(400,'invalid_json');}
    };
    if(path==='/data/identity'&&method==='GET') return json({recent});
    if(path==='/data/current-backup'&&method==='GET') {
      const head=await ledger.assertReadable(),id=await ledger.currentBackup(head.revision);
      const archive=id?await segmented(env,ledger).status(id).catch(()=>null):null;
      return json({id:archive?.complete&&archive.revision===head.revision?id:null});
    }
    if(method!=='GET'&&['/data/prepare','/data/reset','/data/restore'].includes(path)&&!recent) throw new HttpError(403,'fresh_access_required');
    if(path==='/data/backups'||path==='/data/preferences'||path.startsWith('/data/backups/')) {
      const settings=new BackupPreferences(env.LEDGER,segmented(env,ledger));
      if(method==='GET'&&path==='/data/backups') {
        const cursor=query.get('cursor')??undefined;
        if(cursor&&cursor.length>1024) throw new HttpError(400,'invalid_cursor');
        return json(await settings.history(cursor));
      }
      if(path==='/data/preferences') {
        if(method==='GET') return json(await settings.preference(env.SCHEDULED_BACKUPS==='segmented'));
        if(method==='PUT') {
          const args=z.strictObject({automatic:z.boolean()}).safeParse(await readJson());
          if(!args.success) throw new HttpError(422,'invalid_settings');
          return json(await settings.setAutomatic(args.data.automatic));
        }
      }
      if(method==='PUT'&&path.startsWith('/data/backups/')) {
        const id=archiveId.safeParse(path.slice('/data/backups/'.length));
        const args=z.strictObject({hidden:z.boolean()}).safeParse(await readJson());
        if(!id.success||!args.success) throw new HttpError(422,'invalid_settings');
        return json(await settings.hide(id.data,args.data.hidden));
      }
      throw new HttpError(404,'not_found');
    }
    const store=new LedgerManagement(env.LEDGER,ledger,backupKey(env),env.PRIVATE_FILES?segmented(env,ledger):undefined,
      env.PRIVATE_FILES&&env.FILE_KEYS?fileStore(env,maxUnifiedFileBytes):undefined,identity.subject);
    if(method==='GET'&&path==='/data/empty') {
      const currency=query.get('currency') as Currency;
      const revision=number(query.get('revision'));
      if(!currencies.includes(currency)||revision===undefined) throw new HttpError(400,'invalid_reset_check');
      return json(await store.confirmEmpty(revision,currency));
    }
    if(method==='POST'&&(path==='/restore/verify'||path==='/data/restore')) {
      requireType(request,'application/zip');
      const payload=await bounded(request,verificationZipLimit+1024*1024).catch(error=>{
        if(error instanceof HttpError&&error.status===413) throw new HttpError(413,'verification_limit');
        throw error;
      });
      if(path==='/restore/verify') return json(await store.verify(payload));
      if(request.headers.get('X-Aurum-Confirm')!=='restore-ledger') throw new HttpError(422,'data_confirmation_required');
      return json(await store.apply('restore',request.headers.get('X-Aurum-Permit')??'',payload));
    }
    if(method==='POST'&&path==='/data/prepare') {
      const command=prepareDataBody.safeParse(await readJson());
      if(!command.success) throw new HttpError(422,'invalid_data_proof');
      return json(await store.prepare(command.data));
    }
    if(method==='POST'&&path==='/data/reset') {
      const command=confirmDataBody.safeParse(await readJson());
      if(!command.success) throw new HttpError(422,'data_confirmation_required');
      return json(await store.apply('reset',command.data.permit));
    }
    throw new HttpError(404,'not_found');
  }
  if(request.method==='POST'&&path==='/archives') {
    const id=request.headers.get('Idempotency-Key')??crypto.randomUUID();
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)) throw new HttpError(400,'invalid_archive_id');
    return json(await segmented(env,ledger).start(id),201);
  }
  const archiveStatus=/^\/archives\/([^/]+)$/.exec(path);
  if(archiveStatus&&request.method==='GET'&&archiveId.safeParse(archiveStatus[1]).success) {
    return json(await segmented(env,ledger).status(archiveStatus[1]));
  }
  const archive=/^\/(archives|restore)\/([^/]+)\/(\d{1,9})$/.exec(path);
  if(archive) {
    const [,action,id,rawPart]=archive;
    if(!archiveId.safeParse(id).success) throw new HttpError(404,'not_found');
    const part=Number(rawPart);
    const store=segmented(env,ledger);
    if(action==='archives'&&request.method==='PUT') return json(await store.writePart(id,part));
    if(action==='archives'&&request.method==='GET') {
      const object=await store.download(id,part);
      return new Response(object.body as unknown as ReadableStream<Uint8Array>,{headers:privateHeaders({'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+part+'.ae1"'})});
    }
    if(action==='restore'&&request.method==='PUT') {
      requireType(request,'application/octet-stream');
      const body=await bounded(request,maxSegmentBytes);
      let raw:string;
      try {raw=decoder.decode(body);} catch {throw new HttpError(422,'invalid_segment');}
      if(part===0) return json(await store.restoreHeader(id,raw,operation(request,path).base));
      return json(await store.restorePart(id,part,raw,operation(request,path).base));
    }
  }
  throw new HttpError(404,'not_found');
}

export function createWorker(localKeys?:JWTVerifyGetKey) {
  return {
    async fetch(request:Request,env:Env):Promise<Response> {
      const path=new URL(request.url).pathname;
      try {
        if(!env.APP_ORIGIN) throw new HttpError(503,'origin_unavailable');
        if(new URL(request.url).origin!==env.APP_ORIGIN) throw new HttpError(403,'origin_denied');
        const identity=await authenticate(request,env,localKeys);
        if(path!=='/api'&&!path.startsWith('/api/')) {
          if(request.method!=='GET'&&request.method!=='HEAD') throw new HttpError(405,'method_not_allowed');
          const raw=await env.ASSETS.fetch(request as never);
          const headers=privateHeaders(new Headers([...raw.headers]));
          if(/^\/assets\/ocr-script-[A-Za-z0-9_-]{8,}\.js$/.test(path)) {
            headers.set('Content-Security-Policy',csp.replace("script-src 'self'","script-src 'self' 'wasm-unsafe-eval'"));
          }
          return new Response(raw.body as ReadableStream<Uint8Array>|null,{
            status:raw.status,statusText:raw.statusText,headers
          });
        }
        if(!path.startsWith('/api/v1/')&&!path.startsWith('/api/v2/')) throw new HttpError(404,'not_found');
        const repo=repository(env);
        const read=request.method==='GET';
        if (!read) requireMutation(request,env);
        if(path==='/api/v2/readiness') await repo.throttle('readiness',6);
        else if(path.startsWith('/api/v2/exchange/')) await repo.throttle('exchange',12);
        else if(path==='/api/v2/restore/verify') await repo.throttle('verify-backup',6);
        else if(path.startsWith('/api/v2/data/')) await repo.throttle(read?'data-read':'data-write',read?30:20);
        else if(read&&path.startsWith('/api/v2/archives/')) await repo.throttle('backup-read',90);
        else if(!read&&(path==='/api/v2/archives'||path.startsWith('/api/v2/archives/'))) await repo.throttle('backup-write',30);
        else if(!read&&path.startsWith('/api/v2/restore/')) await repo.throttle('restore-write',30);
        else await repo.throttle(path==='/api/v1/backup'?'backup':read?'read':'write',path==='/api/v1/backup'?4:read?90:30);
        if(path.startsWith('/api/v2/markets/')&&(path.endsWith('/quotes')||path.endsWith('/snapshot'))) await repo.throttle('quotes',12);
        if(path.startsWith('/api/v2/')) return await incremental(request,env,path.slice(7),identity);
        if(env.LEDGER) {
          const head=await new IncrementalLedger(env.LEDGER).head();
          if(head.mode!=='empty'||head.revision>0) throw new HttpError(409,'use_incremental_api');
        }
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
        return json({error:safe.code,detail:safe instanceof KeyConfigurationError?safe.reason:safe.detail},safe.status,safe.status===429 ? {'Retry-After':'60'}:undefined);
      }
    },
    async scheduled(_event:ScheduledController,env:Env,context:ExecutionContext) {
      if(!env.PRIVATE_FILES)return;
      const bucket=env.PRIVATE_FILES;
      const day=new Date().toISOString().slice(0,10);
      if(env.LEDGER&&env.SCHEDULED_BACKUPS!=='enabled'&&env.BACKUP_KEYS) {
        const ledger=new IncrementalLedger(env.LEDGER);
        context.waitUntil(new BackupPreferences(env.LEDGER,segmented(env,ledger)).scheduled(day,env.SCHEDULED_BACKUPS==='segmented'));
        return;
      }
      if(env.SCHEDULED_BACKUPS!=='enabled')return;
      context.waitUntil((async()=>{
        const result=await exportArchive(repository(env),fileStore(env),backupKey(env));
        await bucket.put('backups/'+day+'.ae1',result,{onlyIf:{etagDoesNotMatch:'*'}});
      })());
    }
  };
}
export default createWorker();
