import type {LedgerSession,LedgerStorage} from './ledger-storage.ts';
import {beginQuoteAuthorization,exchangeQuoteGrant,quoteProvider,type Pending} from './moomoo.ts';
import {Encryption,sha256} from './crypto.ts';
import {HttpError} from './state.ts';

const utf8=new TextEncoder();
const text=new TextDecoder('utf-8',{fatal:true});
const grantId='moomoo/quote-grant';
type Grant=Awaited<ReturnType<typeof exchangeQuoteGrant>>;

export class MarketVault {
  private readonly db:LedgerSession;
  private readonly key:Encryption;
  private readonly transport:typeof fetch;
  constructor(database:LedgerStorage,key:Encryption,transport:typeof fetch=fetch) {
    this.db=database.withSession('first-primary');this.key=key;this.transport=transport;
  }
  async begin(clientId:string,host:string) {
    const generation=await this.db.prepare('SELECT generation FROM market_control').first<number>('generation');
    const result=await beginQuoteAuthorization({clientId,redirectUri:new URL('/api/v2/markets/moomoo/callback',host).href});
    const id='moomoo/pending/'+await sha256(utf8.encode(result.pending.state));
    const sealed=await this.key.seal(utf8.encode(JSON.stringify({...result.pending,generation})),id);
    await this.db.batch([
      this.db.prepare('DELETE FROM market_vault WHERE expires<=?').bind(Date.now()),
      this.db.prepare('INSERT INTO market_vault SELECT ?,?,? FROM market_control WHERE generation=?').bind(id,result.pending.until,sealed,generation)
    ]);
    return {url:result.url};
  }
  async accept(state:string,code:string) {
    if(!/^[A-Za-z0-9_-]{43}$/.test(state)||!code||code.length>2048) throw new HttpError(400,'invalid_callback');
    const id='moomoo/pending/'+await sha256(utf8.encode(state));
    const row=await this.db.prepare('DELETE FROM market_vault WHERE id=? AND expires>? RETURNING sealed')
      .bind(id,Date.now()).first<{sealed:string}>();
    if(!row) throw new HttpError(400,'invalid_callback');
    const pending=JSON.parse(text.decode(await this.key.open(row.sealed,id))) as Pending&{generation:number};
    const grant=await exchangeQuoteGrant(pending,code,state,this.transport).catch(()=>{throw new HttpError(403,'quote_grant_denied');});
    const sealed=await this.key.seal(utf8.encode(JSON.stringify(grant)),grantId);
    const saved=await this.db.prepare('INSERT INTO market_vault SELECT ?,?,? FROM market_control WHERE generation=? ON CONFLICT(id) DO UPDATE SET expires=excluded.expires,sealed=excluded.sealed RETURNING id')
      .bind(grantId,grant.expires,sealed,pending.generation).first();
    if(!saved) throw new HttpError(409,'quote_disconnected');
  }
  async connected() {
    const record=await this.db.prepare('SELECT id FROM market_vault WHERE id=? AND expires>?').bind(grantId,Date.now()).first();
    return Boolean(record);
  }
  async quotes(symbols:string[]) {
    if(symbols.length<1||symbols.length>12||symbols.some(symbol=>!/^(US|HK)\.[A-Z0-9.-]{1,20}$/.test(symbol))) {
      throw new HttpError(400,'invalid_quote_symbols');
    }
    const record=await this.db.prepare('SELECT sealed FROM market_vault WHERE id=? AND expires>?')
      .bind(grantId,Date.now()).first<{sealed:string}>();
    if(!record) throw new HttpError(409,'quote_not_connected');
    const grant=JSON.parse(text.decode(await this.key.open(record.sealed,grantId))) as Grant;
    try {return await quoteProvider(grant,this.transport).quotes(symbols);}
    catch {throw new HttpError(502,'quote_unavailable');}
  }
  async disconnect() {
    // Remove outstanding authorization attempts as well as the current grant.
    await this.db.batch([
      this.db.prepare('UPDATE market_control SET generation=generation+1'),
      this.db.prepare("DELETE FROM market_vault WHERE id LIKE 'moomoo/%'")
    ]);
  }
}
