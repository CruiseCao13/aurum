import {exportSegmented,importSegmented,isSegmentedBackup} from './segmented-backup.ts';
import Dexie,{type Table} from 'dexie';
import type {SqlJsStatic} from 'sql.js';
import {maxUnifiedFileBytes,supportedFile,type OriginalFiles} from '../server/archive.ts';
import {sha256} from '../server/crypto.ts';
import {IncrementalLedger} from '../server/incremental.ts';
import {ledgerApi} from '../server/ledger-api.ts';
import type {FileRecord} from '../server/repository.ts';
import {HttpError} from '../server/state.ts';
import {UnifiedEvidence} from '../server/unified-evidence.ts';
import type {JournalEvent} from '../finance/journal.ts';
import {emptyState} from '../store.ts';
import {BrowserLedgerStorage} from './sqlite.ts';
import {localKey,newSalt,openLocal,sealLocal,type Sealed} from './crypto.ts';
import {decryptBackup,localPacket,packOriginal,readPacket,type LocalPacket} from './backup.ts';

type VaultRecord=Sealed & {id:'ledger';format:1;salt:Uint8Array<ArrayBuffer>;generation:string};
type OriginalRecord=Sealed & {id:string};
type RecoveryRecord={id:'previous';vault:VaultRecord;originals:OriginalRecord[]};
type VaultSnapshot={record:VaultRecord;originals:OriginalRecord[]};
const storedLimit=64*1024*1024;
const stateContext=(value:Pick<VaultRecord,'format'|'generation'>)=>'aurum/db/'+value.format+'/'+value.generation;
const fileContext=(id:string)=>'aurum/file/1/'+id;

export class LocalDatabase extends Dexie {
  vault!:Table<VaultRecord,'ledger'>;
  originals!:Table<OriginalRecord,string>;
  recovery!:Table<RecoveryRecord,'previous'>;
  constructor(name='aurum.private.vault') {
    super(name);
    this.version(1).stores({vault:'id',originals:'id',recovery:'id'});
  }
  async exists() {return Boolean(await this.vault.get('ledger'));}
}

const json=(data:unknown,status=200,headers?:HeadersInit)=>{
  const responseHeaders=new Headers(headers);
  responseHeaders.set('Cache-Control','no-store');
  return Response.json(data,{status,headers:responseHeaders});
};

export class LocalVault {
  private active=true;
  private readonly db:LocalDatabase;
  private readonly sql:SqlJsStatic;
  private readonly migrations:readonly string[];
  private readonly salt:Uint8Array<ArrayBuffer>;
  private readonly key:CryptoKey;
  private constructor(db:LocalDatabase,sql:SqlJsStatic,migrations:readonly string[],salt:Uint8Array<ArrayBuffer>,key:CryptoKey) {
    this.db=db;this.sql=sql;this.migrations=migrations;this.salt=salt;this.key=key;
  }

  static async open(db:LocalDatabase,sql:SqlJsStatic,migrations:readonly string[],password:string,create=false) {
    const previous=await db.vault.get('ledger');
    if(!previous&&!create) throw new Error('local_missing');
    if(previous&&create) throw new Error('local_exists');
    const salt=previous?.salt??newSalt();
    const vault=new LocalVault(db,sql,migrations,salt,await localKey(password,salt));
    if(previous) {
      const storage=await vault.load(previous);
      try {if(storage.migrated) await vault.store(previous,storage,new Map());}
      finally {storage.close();}
    } else {
      const storage=new BrowserLedgerStorage(sql,migrations);
      try {await db.vault.add(await vault.sealed(storage));}
      finally {storage.close();}
    }
    return vault;
  }

  lock() {this.active=false;}
  private assertOpen() {if(!this.active) throw new HttpError(423,'local_locked');}
  private record() {
    this.assertOpen();
    return this.db.vault.get('ledger').then(result=>{
      if(!result||result.format!==1||result.salt.some((part,index)=>part!==this.salt[index])) throw new Error('local_corrupt');
      return result;
    });
  }
  private async load(record:VaultRecord) {
    this.assertOpen();
    const plain=await openLocal(this.key,record,stateContext(record));
    try {return new BrowserLedgerStorage(this.sql,this.migrations,plain);}
    finally {plain.fill(0);}
  }
  private async sealed(db:BrowserLedgerStorage):Promise<VaultRecord> {
    const values={id:'ledger' as const,format:1 as const,generation:crypto.randomUUID(),salt:this.salt};
    const raw=db.snapshot();
    try {
      if(raw.length>storedLimit) throw new HttpError(413,'local_storage_limit');
      return {...values,...await sealLocal(this.key,raw,stateContext(values))};
    } finally {raw.fill(0);}
  }
  private async store(before:VaultRecord,storage:BrowserLedgerStorage,originals:Map<string,OriginalRecord>,backup?:VaultSnapshot) {
    await this.persist(before,await this.sealed(storage),originals,backup);
  }

  private async persist(before:VaultRecord,record:VaultRecord,originals:Map<string,OriginalRecord>,backup?:VaultSnapshot) {
    await this.db.transaction('rw',this.db.vault,this.db.originals,this.db.recovery,async()=>{
      this.assertOpen();
      if((await this.db.vault.get('ledger'))?.generation!==before.generation) throw new HttpError(409,'revision_conflict');
      if(backup) {
        await this.db.recovery.put({id:'previous',vault:backup.record,originals:backup.originals});
        await this.db.originals.clear();
      }
      await this.db.originals.bulkPut([...originals.values()]);
      await this.db.vault.put(record);
      this.assertOpen();
    });
  }

  private originals(pending:Map<string,OriginalRecord>,find:(id:string)=>Promise<OriginalRecord|undefined>):OriginalFiles {
    const read=async(file:FileRecord)=>{
      const record=pending.get(file.id)??await find(file.id);
      if(!record) throw new HttpError(404,'original_missing');
      const bytes=await openLocal(this.key,record,fileContext(file.id));
      if(bytes.length!==file.size||await sha256(bytes)!==file.id) throw new HttpError(422,'invalid_integrity');
      return bytes;
    };
    return {read,save:async(file,bytes)=>{
      if(!supportedFile(bytes,file.mime,maxUnifiedFileBytes)||bytes.length!==file.size||await sha256(bytes)!==file.id) throw new HttpError(422,'invalid_original');
      pending.set(file.id,{id:file.id,...await sealLocal(this.key,bytes,fileContext(file.id))});
    }};
  }

  async dispatch(path:string,request:Request) {
    try {
      this.assertOpen();
      if(path==='/markets/quotes'&&request.method==='GET') return json({quotes:[],connected:false});
      if(/^\/markets\/(?:tiger|moomoo)(?:-account)?\/status$/.test(path)&&request.method==='GET')
        return json({available:false,connected:false});
      if(path==='/readiness') return json({ledger:true,originals:true,backup:true});
      const record=await this.record();
      const storage=await this.load(record);
      try {
        const changes=storage.changes(), pending=new Map<string,OriginalRecord>();
        const files=this.originals(pending,id=>this.db.originals.get(id));
        const result=await ledgerApi(request,path,storage,()=>files,json,()=>this.active);
        if(!result) return json({error:'local_not_available'},404);
        if(result.ok&&(storage.changes()!==changes||storage.migrated)) await this.store(record,storage,pending);
        this.assertOpen();
        return result;
      } finally {storage.close();}
    } catch(error) {
      if(error instanceof HttpError) return json({error:error.code},error.status);
      if(error instanceof Error&&error.name==='QuotaExceededError') return json({error:'local_storage_limit'},413);
      return json({error:'local_storage_failed'},503);
    }
  }

  private snapshot():Promise<VaultSnapshot> {
    return this.db.transaction('r',this.db.vault,this.db.originals,async()=>({
      record:await this.record(),originals:await this.db.originals.toArray()
    }));
  }

  async exportBackup(password:string) {
    const record=await this.record();
    const storage=await this.load(record);
    try {
      const result=await exportSegmented(new IncrementalLedger(storage),
        this.originals(new Map(),id=>this.db.originals.get(id)),password);
      if((await this.record()).generation!==record.generation) throw new HttpError(409,'backup_source_changed');
      return result;
    } finally {storage.close();}
  }

  private async rebaseRestore(storage:BrowserLedgerStorage,revision:number) {
    const db=storage.withSession();
    await db.batch([
      db.prepare('DELETE FROM ledger_receipt'),
      db.prepare('UPDATE ledger_head SET revision=?').bind(revision)
    ]);
  }

  async prepareBackup(file:Blob,credential:string) {
    const anchor=await this.record();
    const previous=await this.load(anchor);
    let revision:number;
    try {revision=(await new IncrementalLedger(previous).assertReadable()).revision;}
    finally {previous.close();}
    const recovered=new BrowserLedgerStorage(this.sql,this.migrations);
    const originals=new Map<string,OriginalRecord>();
    const files=this.originals(originals,async()=>undefined);
    try {
      const ledger=new IncrementalLedger(recovered);
      if(await isSegmentedBackup(file)) {
        await importSegmented(file,ledger,files,credential);
      } else {
        const {data,originals}=await decryptBackup(file,credential);
        await new UnifiedEvidence(recovered,ledger).migrate({id:crypto.randomUUID(),hash:crypto.randomUUID(),revision:0},
          {...(data.legacy??emptyState()),journal:data.book,evidence:data.evidence},originals,files);
      }
      const manifest=await ledger.backupStart();
      await this.rebaseRestore(recovered,revision+1);
      const prepared=await this.sealed(recovered);
      return {
        events:manifest.through,originals:manifest.originals?.length??0,
        accounts:manifest.accounts.filter(account=>!account.componentOf&&['asset','liability'].includes(account.role)).length,
        apply:async(password:string)=>{
          const backup=await this.snapshot();
          if(backup.record.generation!==anchor.generation) throw new HttpError(409,'revision_conflict');
          (await openLocal(await localKey(password,this.salt),anchor,stateContext(anchor))).fill(0);
          await this.persist(anchor,prepared,originals,backup);
        }
      };
    } finally {recovered.close();}
  }

  async exportPacket():Promise<LocalPacket> {
    const source=await this.snapshot();
    const storage=await this.load(source.record);
    try {
      const ledger=new IncrementalLedger(storage);
      const manifest=await ledger.backupStart();
      const events:JournalEvent[]=[];
      while(events.length<manifest.through) {
        const next=await ledger.backupEvents(events.length,manifest.through);
        if(!next.length) throw new Error('local_corrupt');
        events.push(...next);
      }
      const result=localPacket({version:2,accounts:manifest.accounts,events},manifest.evidence,manifest.legacy as LocalPacket['legacy']);
      let size=0;
      const originals=new Map(source.originals.map(file=>[file.id,file]));
      const files=this.originals(new Map(),async id=>originals.get(id));
      for(const file of manifest.originals??[]) {
        size+=Math.ceil(file.size/3)*4;
        if(size>storedLimit) throw new Error('local_backup_size');
        result.files.push(packOriginal(file,await files.read(file)));
      }
      this.assertOpen();
      return result;
    } finally {storage.close();}
  }

  async replace(packet:LocalPacket,expectedGeneration:string,password:string) {
    const validated=await readPacket(packet);
    const backup=await this.snapshot();
    if(backup.record.generation!==expectedGeneration) throw new HttpError(409,'revision_conflict');
    await openLocal(await localKey(password,this.salt),backup.record,stateContext(backup.record));
    const previous=await this.load(backup.record);
    try {
      const revision=(await new IncrementalLedger(previous).assertReadable()).revision;
      const storage=new BrowserLedgerStorage(this.sql,this.migrations);
      try {
        const pending=new Map<string,OriginalRecord>(),ledger=new IncrementalLedger(storage);
        const bytes=crypto.getRandomValues(new Uint8Array(32));
        await new UnifiedEvidence(storage,ledger).migrate({id:crypto.randomUUID(),hash:await sha256(bytes),revision:0},
          {...(validated.data.legacy??emptyState()),journal:validated.data.book,evidence:validated.data.evidence},
          validated.originals,this.originals(pending,async()=>undefined));
        await this.rebaseRestore(storage,revision+1);
        await this.store(backup.record,storage,pending,backup);
      } finally {storage.close();}
    } finally {previous.close();}
  }

  async restorePoint() {return (await this.record()).generation;}
  async hasRecovery() {return Boolean(await this.db.recovery.get('previous'));}

  async recoverPrevious(password:string) {
    const current=await this.snapshot();
    const previous=await this.db.recovery.get('previous');
    if(!previous) throw new Error('local_missing');
    await openLocal(await localKey(password,this.salt),current.record,stateContext(current.record));
    const existing=await this.load(current.record);
    const restore=await this.load(previous.vault);
    try {
      const revision=(await new IncrementalLedger(existing).assertReadable()).revision;
      await this.rebaseRestore(restore,revision+1);
      await this.store(current.record,restore,new Map(previous.originals.map(file=>[file.id,file])),current);
    } finally {existing.close();restore.close();}
  }
}
