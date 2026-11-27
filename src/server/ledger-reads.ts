import {z} from 'zod';
import {currencies,valuation,type Currency,type Fx} from '../core.ts';
import {eventSchema,type JournalAccount,type JournalEvent} from '../finance/journal.ts';
import {day,eventId} from '../finance/incremental.ts';
import {ledgerReport} from '../finance/report.ts';
import type {LedgerStorage} from './ledger-storage.ts';
import type {IncrementalLedger} from './incremental.ts';
import {legacySchema} from './unified-evidence.ts';
import {HttpError} from './state.ts';

const cursor=z.tuple([z.string().max(10),z.string().max(24),z.number().int().positive().max(100_000_000)]);
const querySchema=z.strictObject({
  through:z.number().int().min(0).max(100_000_000).optional(),cursor:z.string().max(140).optional(),
  account:eventId.optional(),currency:z.enum(currencies).optional(),kind:eventSchema.shape.kind.optional(),
  search:z.string().trim().min(1).max(100).optional()
});
type EventRow={seq:number;payload:string;day:string;instant:string};
const dateKey="coalesce(json_extract(e.payload,'$.dates.activity.date'),e.posted,'')";
const stampKey="coalesce(strftime('%Y-%m-%dT%H:%M:%fZ',json_extract(e.payload,'$.dates.activity.instant')),'')";

export class LedgerReads {
  private readonly storage:LedgerStorage;
  private readonly ledger:IncrementalLedger;
  constructor(storage:LedgerStorage,ledger:IncrementalLedger) {this.storage=storage;this.ledger=ledger;}
  async transactions(input:unknown) {
    const args=querySchema.safeParse(input);
    if(!args.success) throw new HttpError(400,'invalid_filters');
    const {search,currency,account,kind}=args.data;
    const head=await this.ledger.assertReadable(),through=args.data.through??head.sequence;
    if(through>head.sequence) throw new HttpError(400,'invalid_cursor');
    let before:[string,string,number]|undefined;
    try {if(args.data.cursor) before=cursor.parse(JSON.parse(args.data.cursor));}
    catch {throw new HttpError(400,'invalid_cursor');}
    const clauses=['e.seq<=?'];
    const params:Array<string|number>=[through];
    if(kind) {clauses.push("json_extract(e.payload,'$.kind')=?");params.push(kind);}
    if(account) {clauses.push('EXISTS(SELECT 1 FROM ledger_line l WHERE l.account=? AND l.seq=e.seq)');params.push(account);}
    if(currency) {
      clauses.push("EXISTS(SELECT 1 FROM json_each(e.payload,'$.postings') p JOIN ledger_chart c ON c.id=p.value->>'$.account' WHERE c.payload->>'$.currency'=?)");
      params.push(currency);
    }
    if(search) {
      clauses.push("instr(lower(coalesce(json_extract(e.payload,'$.memo'),'') || ' ' || json_extract(e.payload,'$.sourceKeys')),lower(?))>0");
      params.push(search);
    }
    if(before) {clauses.push(`(${dateKey},${stampKey},e.seq)<(?,?,?)`);params.push(...before);}
    const session=this.storage.withSession('first-primary');
    const result=await session.prepare(`SELECT e.seq,e.payload,${dateKey} AS day,${stampKey} AS instant FROM ledger_event e
      WHERE ${clauses.join(' AND ')} ORDER BY ${dateKey} DESC,${stampKey} DESC,e.seq DESC LIMIT 51`)
      .bind(...params).all<EventRow>();
    const rows=result.results.slice(0,50),last=rows.at(-1);
    return {through,cursor:result.results.length>50&&last?JSON.stringify([last.day,last.instant,last.seq]):null,
      events:rows.map(row=>({seq:row.seq,event:JSON.parse(row.payload) as JournalEvent}))};
  }
  async snapshots(currency:Currency) {
    await this.ledger.assertReadable();
    const raw=await this.storage.withSession('first-primary').prepare('SELECT payload FROM ledger_legacy_metadata').first<string>('payload');
    if(!raw) return [];
    return legacySchema.parse(JSON.parse(raw)).snapshots.slice().sort((a,b)=>
      b.date.localeCompare(a.date)||b.recordedAt.localeCompare(a.recordedAt)).slice(0,100).map(item=>{
      const rates:Fx=Object.fromEntries(Object.entries(item.fx).map(([key,value])=>[key,BigInt(value)]));
      const calculated=valuation(item.balances,currency,rates);
      const missing=calculated.missing.filter(code=>item.balances.some(value=>value.currency===code&&BigInt(value.opening)!==0n));
      return {id:item.id,date:item.date,currency,net:missing.length?null:String(calculated.total),missing};
    });
  }
  async report(from:string,to:string) {
    if(!day.safeParse(from).success||!day.safeParse(to).success||from>to) throw new HttpError(400,'invalid_range');
    const session=this.storage.withSession('first-primary');
    const [head,legacy,chart,daily,range,originals]=await session.batch<Record<string,unknown>>([
      session.prepare('SELECT revision,mode FROM ledger_head'),
      session.prepare('SELECT revision FROM workspace'),
      session.prepare('SELECT payload FROM ledger_chart ORDER BY id'),
      session.prepare('SELECT account,units FROM ledger_day WHERE day<=? LIMIT 100001').bind(to),
      session.prepare('SELECT payload FROM ledger_event WHERE posted BETWEEN ? AND ? ORDER BY posted,seq LIMIT 10001').bind(from,to),
      session.prepare('SELECT src.payload FROM ledger_event reversal JOIN ledger_event src ON src.id=reversal.reverses WHERE reversal.posted BETWEEN ? AND ? LIMIT 10001').bind(from,to)
    ]);
    if(head.results[0].mode==='restoring'||Number(legacy.results[0].revision)>0) throw new HttpError(409,'workspace_unavailable');
    if(daily.results.length>100000||range.results.length>10000) throw new HttpError(413,'report_window_limit');
    const balances=new Map<string,bigint>();
    for(const row of daily.results) {
      const account=String(row.account);
      balances.set(account,(balances.get(account)??0n)+BigInt(String(row.units)));
    }
    return {revision:Number(head.results[0].revision),...ledgerReport(
      chart.results.map(row=>JSON.parse(String(row.payload)) as JournalAccount),balances,
      range.results.map(row=>JSON.parse(String(row.payload)) as JournalEvent),
      originals.results.map(row=>JSON.parse(String(row.payload)) as JournalEvent),from,to)};
  }
}
