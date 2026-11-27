import {z} from 'zod';
import type {R2Bucket} from '@cloudflare/workers-types';
import {chartAccount} from '../finance/journal.ts';
import {commandSchema,pageLimit} from '../finance/incremental.ts';
import {Encryption,sha256} from './crypto.ts';
import type {IncrementalLedger} from './incremental.ts';
import {HttpError} from './state.ts';

export const archiveId=z.string().regex(/^(?:[a-f0-9-]{36}|daily-\d{4}-\d{2}-\d{2})$/);
const index=z.number().int().nonnegative().max(100_000_000);
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const header=z.strictObject({
  format:z.literal('aurum-segmented-1'),createdAt:z.iso.datetime(),through:index,accounts:z.array(chartAccount).max(512)
});
const segment=z.strictObject({
  part:index,previous:digest,after:index,command:commandSchema.nullable()
});
const ascii=new TextEncoder();
const utf8=new TextDecoder('utf-8',{fatal:true});
const keyFor=(id:string,part:number)=>'segmented/'+id+'/'+part+'.ae1';
export const maxSegmentBytes=8*1024*1024;
function counts(snapshot:z.infer<typeof header>) {
  const chart=Math.ceil(snapshot.accounts.length/pageLimit);
  return {chart,last:chart+Math.ceil(snapshot.through/pageLimit)+1};
}
async function open<T>(crypt:Encryption,schema:z.ZodType<T>,id:string,part:number,raw:string):Promise<T> {
    try {
      return schema.parse(JSON.parse(utf8.decode(await crypt.open(raw,id+'/'+part))));
    } catch {throw new HttpError(422,'invalid_segment');}
  }
export class SegmentedArchives {
  private readonly database:IncrementalLedger;
  private readonly bucket:R2Bucket;
  private readonly crypt:Encryption;
  constructor(database:IncrementalLedger,bucket:R2Bucket,crypt:Encryption) {
    this.database=database;this.bucket=bucket;this.crypt=crypt;
  }
  async download(id:string,part:number) {
    const blob=await this.bucket.get(keyFor(id,part));
    if(!blob) throw new HttpError(404,'segment_missing');
    return blob;
  }
  private async text(id:string,part:number) {
    const blob=await this.download(id,part);
    if(blob.size>maxSegmentBytes) throw new HttpError(422,'archive_limit');
    return blob.text();
  }
  private async save(id:string,part:number,payload:unknown) {
    const bytes=ascii.encode(JSON.stringify(payload));
    const raw=await this.crypt.seal(bytes,id+'/'+part);
    if(raw.length>maxSegmentBytes) throw new HttpError(413,'archive_limit');
    await this.bucket.put(keyFor(id,part),raw,{onlyIf:{etagDoesNotMatch:'*'}});
  }
  async start(id:string) {
    if(!await this.bucket.head(keyFor(id,0))) {
      const state=await this.database.backupStart();
      await this.save(id,0,{format:'aurum-segmented-1',createdAt:new Date().toISOString(),...state});
    }
    return this.status(id);
  }
  async status(id:string) {
    const state=await open(this.crypt,header,id,0,await this.text(id,0));
    const last=counts(state).last;
    return {id,parts:last+1,through:state.through,complete:Boolean(await this.bucket.head(keyFor(id,last)))};
  }
  async writePart(id:string,part:number) {
    const snapshot=await open(this.crypt,header,id,0,await this.text(id,0));
    const {chart,last}=counts(snapshot);
    if(!Number.isSafeInteger(part)||part<1||part>last) throw new HttpError(400,'invalid_segment_index');
    if(!await this.bucket.head(keyFor(id,part))) {
      const previous=await sha256(ascii.encode(await this.text(id,part-1)));
      const after=Math.max(0,(part-1-chart)*pageLimit);
      const command=part<=chart ? {accounts:snapshot.accounts.slice((part-1)*pageLimit,part*pageLimit),events:[]}
         : part===last ? null : {accounts:[],events:await this.database.backupEvents(after,snapshot.through)};
      if(command && part>chart && command.events.length!==Math.min(pageLimit,snapshot.through-after)) throw new HttpError(409,'backup_source_changed');
      await this.save(id,part,{part,previous,after:Math.min(after,snapshot.through),command});
    }
    return {part,complete:part===last};
  }
  restoreHeader(id:string,raw:string) {return new SegmentedRestorer(this.database,this.crypt).restoreHeader(id,raw);}
  restorePart(id:string,part:number,raw:string,revision:number) {return new SegmentedRestorer(this.database,this.crypt).restorePart(id,part,raw,revision);}
  async tick(day:string) {
    const id='daily-'+day;
    const {parts}=await this.start(id);
    const pointer='segmented/'+id+'/next';
    const raw=await this.bucket.get(pointer);
    const next=raw?Number(await raw.text()):1;
    if(next>=parts) return;
    await this.writePart(id,next);
    await this.bucket.put(pointer,String(next+1),{onlyIf:raw?{etagMatches:raw.etag}:{etagDoesNotMatch:'*'}});
  }
}

export class SegmentedRestorer {
  private readonly database:IncrementalLedger;
  private readonly crypt:Encryption;
  constructor(database:IncrementalLedger,crypt:Encryption) {this.database=database;this.crypt=crypt;}
  async restoreHeader(id:string,raw:string) {
    const snapshot=await open(this.crypt,header,id,0,raw);
    if(new Set(snapshot.accounts.map(item=>item.id)).size!==snapshot.accounts.length) throw new HttpError(422,'invalid_segment');
    const head=await this.database.startRestore(id,await sha256(ascii.encode(raw)),snapshot.through,counts(snapshot).chart);
    return {revision:head.revision,part:head.restore_part,parts:counts(snapshot).last+1};
  }
  async restorePart(id:string,part:number,raw:string,revision:number) {
    if(!Number.isSafeInteger(part)||part<1) throw new HttpError(400,'invalid_segment_index');
    const item=await open(this.crypt,segment,id,part,raw);
    const hash=await sha256(ascii.encode(raw));
    const move={id:'restore/'+id+'/'+part,hash,revision};
    const state=await this.database.head();
    // A response can be lost after a segment commits, including the final segment.
    if(state.revision>revision) {
      const prior=await this.database.replay(move);
      if(prior) return prior;
    }
    if(state.mode!=='restoring'||state.restore_id!==id||state.restore_part+1!==part||
       state.restore_hash!==item.previous||item.after!==state.sequence||item.part!==part) throw new HttpError(409,'restore_sequence');
    const through=state.restore_through!, chart=state.restore_chart_parts!;
    const last=chart+Math.ceil(through/pageLimit)+1;
    if(part>last||(part===last)!==(item.command===null)) throw new HttpError(422,'invalid_segment');
    if(item.command && (part<=chart
      ? item.command.events.length!==0||item.command.accounts.length===0
      : item.command.accounts.length!==0||item.command.events.length!==Math.min(pageLimit,through-state.sequence))) throw new HttpError(422,'invalid_segment');
    return this.database.commit(move,item.command??{accounts:[],events:[]},{id,part,hash,final:part===last});
  }
}
