import {z} from 'zod';
import {base64} from './crypto.ts';
import {responseText,type Pending,type Quote,type MarketDataProvider} from './moomoo.ts';

const issuer='https://openapi-oauth2.tigerfintech.com';
const resource='https://mcp.tigerfintech.com/mcp';
const encode=new TextEncoder();
const url64=(bytes:Uint8Array)=>base64(bytes).replace(/=+$/,'').replaceAll('+','-').replaceAll('/','_');
const random=()=>url64(crypto.getRandomValues(new Uint8Array(32)));
const required='api.quote:read',basic='api.basic:read';
const grantSchema=z.object({access_token:z.string().min(1).max(8192),token_type:z.string().regex(/^bearer$/i),
  scope:z.string().max(500),expires_in:z.number().int().positive().max(15*86_400)});
const supportedQuoteScopes=(scope:string)=>{
  const scopes=scope.trim().split(/\s+/);
  return scopes.includes(required)&&scopes.every(value=>value===required||value===basic);
};

export async function beginTigerAuthorization(config:{clientId:string;redirectUri:string},now=Date.now()) {
  const redirect=new URL(config.redirectUri);
  if(redirect.protocol!=='https:'||redirect.username||redirect.password||redirect.search||redirect.hash) throw new Error('invalid_oauth_redirect');
  const pending:Pending={...config,state:random(),verifier:random(),until:now+300_000};
  const code=url64(new Uint8Array(await crypto.subtle.digest('SHA-256',encode.encode(pending.verifier))));
  const params=new URLSearchParams({client_id:config.clientId,redirect_uri:redirect.href,response_type:'code',
    scope:required+' '+basic,resource,state:pending.state,code_challenge:code,code_challenge_method:'S256'});
  return {url:issuer+'/oauth2/authorize?'+params,pending};
}

export async function exchangeTigerGrant(pending:Pending,code:string,state:string,transport:typeof fetch=fetch,now=Date.now()) {
  if(now>pending.until||state!==pending.state||!code||code.length>2048) throw new Error('invalid_oauth_callback');
  const response=await transport(issuer+'/oauth2/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
    body:new URLSearchParams({grant_type:'authorization_code',client_id:pending.clientId,code,
      redirect_uri:pending.redirectUri,code_verifier:pending.verifier,resource})});
  const grant=grantSchema.parse(JSON.parse(await responseText(response,32_768)));
  if(!supportedQuoteScopes(grant.scope)) throw new Error('unsafe_broker_scope');
  return {token:grant.access_token,expires:now+grant.expires_in*1000,scope:grant.scope};
}

const quoteRow=z.object({symbol:z.string().min(1).max(20),name:z.string().max(160).optional(),
  latest_price:z.string().regex(/^\d{1,14}(?:\.\d{1,14})?$/),
  latest_time:z.number().int().positive(),quote_type:z.string().max(48).optional()});
const resultSchema=z.object({id:z.number().optional(),result:z.unknown().optional()});
function precise(raw:string) {
  const parse=JSON.parse as (raw:string,replacer:(key:string,value:unknown,context?:{source?:string})=>unknown)=>unknown;
  return parse(raw,(key,value,context)=>key==='latest_price'&&typeof value==='number'?context?.source:value);
}
async function rpcResult(response:Response,id:number) {
  if(!response.ok) throw new Error('tiger_unavailable');
  if(!response.headers.get('content-type')?.includes('text/event-stream')) {
    const result=resultSchema.parse(precise(await responseText(response,256_000)));
    if(result.id!==id||result.result===undefined) throw new Error('tiger_unavailable');
    return result.result;
  }
  const reader=response.body?.getReader();
  if(!reader) throw new Error('tiger_unavailable');
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let buffered='',size=0;
  try {
    for(;;) {
      const part=await reader.read();
      if(part.done) break;
      size+=part.value.length;
      if(size>256_000) break;
      buffered+=decoder.decode(part.value,{stream:true});
      let boundary=buffered.indexOf('\n');
      while(boundary>=0) {
        const line=buffered.slice(0,boundary).trim();
        buffered=buffered.slice(boundary+1);
        if(line.startsWith('data:')) {
          const result=resultSchema.safeParse(precise(line.slice(5)));
          if(result.success&&result.data.id===id&&result.data.result!==undefined) return result.data.result;
        }
        boundary=buffered.indexOf('\n');
      }
    }
  } finally {void reader.cancel().catch(()=>{});}
  throw new Error('tiger_unavailable');
}

const toolResponse=z.object({isError:z.boolean().optional(),structuredContent:z.unknown().optional(),
  content:z.array(z.object({type:z.literal('text'),text:z.string()})).optional()});
const protocol='2025-03-26';
export function tigerQuoteProvider(session:{token:string;expires:number;scope:string},transport:typeof fetch=fetch):MarketDataProvider {
  if(!supportedQuoteScopes(session.scope)) throw new Error('unsafe_broker_scope');
  return {async quotes(symbols:string[]) {
    if(session.expires<=Date.now()) throw new Error('market_session_expired');
    const codes=z.array(z.string().regex(/^(US|HK)\.[A-Z0-9.-]{1,20}$/)).min(1).max(12).parse([...new Set(symbols)]);
    const headers=new Headers({Authorization:'Bearer '+session.token,'Content-Type':'application/json',
      Accept:'application/json, text/event-stream','MCP-Protocol-Version':protocol});
    const call=(method:string,params?:unknown,id?:number)=>transport(resource,{method:'POST',headers,redirect:'error',
      signal:AbortSignal.timeout(5000),body:JSON.stringify({jsonrpc:'2.0',method,params,id})});
    const initial=await call('initialize',{protocolVersion:protocol,capabilities:{},clientInfo:{name:'Aurum',version:'0.8'}},1);
    const agreed=z.object({protocolVersion:z.enum([protocol,'2025-06-18','2025-11-25'])}).parse(await rpcResult(initial,1));
    headers.set('MCP-Protocol-Version',agreed.protocolVersion);
    const channel=initial.headers.get('MCP-Session-Id');
    if(channel) headers.set('MCP-Session-Id',channel);
    if(!(await call('notifications/initialized')).ok) throw new Error('tiger_unavailable');
    const results:Quote[]=[];
    for(const market of ['US','HK'] as const) {
      const selected=codes.filter(code=>code.startsWith(market+'.'));
      if(!selected.length) continue;
      const result=toolResponse.parse(await rpcResult(await call('tools/call',{name:'get_quote',arguments:{
        symbols:selected.map(code=>code.slice(3)).join(','),sec_type:'STK',include_hour_trading:false,limit:selected.length
      }},2),2));
      if(result.isError) throw new Error('tiger_unavailable');
      const data=result.structuredContent??(result.content?.[0]?precise(result.content[0].text):null);
      const wrap=z.object({data:z.array(z.unknown())}).safeParse(data);
      const rows=z.array(quoteRow).max(12).parse(wrap.success?wrap.data.data:data);
      for(const row of rows) {
        const symbol=market+'.'+row.symbol;
        if(!selected.includes(symbol)||results.some(quote=>quote.symbol===symbol)||
           row.latest_time>Date.now()+60_000||/^0+(?:\.0+)?$/.test(row.latest_price)) continue;
        const time=new Date(row.latest_time).toISOString();
        const type=row.quote_type?.toLowerCase();
        results.push({symbol,name:row.name??row.symbol,date:time.slice(0,10),time,price:row.latest_price,currency:market==='US'?'USD':'HKD',
          freshness:Date.now()-row.latest_time>30*60_000?'stale':type==='delayed'?'delayed':type==='real_time'||type==='realtime'?'real-time':'unverified'});
      }
    }
    return results;
  }};
}
