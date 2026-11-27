import {mkdir,open,readFile,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Encryption} from '../src/server/crypto.ts';
import {IncrementalLedger} from '../src/server/incremental.ts';
import {archiveId,maxSegmentBytes,SegmentedRestorer} from '../src/server/segments.ts';
import {LocalLedgerStorage} from './local-ledger-storage.ts';

// Files laid out as <archiveId>/0.ae1, 1.ae1, … from the private archive API or R2.
async function restore(folder:string,id:string,keyFile:string,output:string) {
  archiveId.parse(id);
  const keyInfo=await stat(keyFile);
  if(!keyInfo.isFile()||(keyInfo.mode&0o077)!==0||keyInfo.size>65_536) throw new Error('key_file');
  async function read(part:number) {
    const path=join(folder,id,part+'.ae1');
    const info=await stat(path);
    if(!info.isFile()||info.size>maxSegmentBytes) throw new Error('archive_limit');
    return readFile(path,'utf8');
  }
  const header=await read(0);
  const key=new Encryption('backup',JSON.parse(header).kid,await readFile(keyFile,'utf8'));
  const file=await open(output,'wx',0o600);
  await file.close();
  const storage=new LocalLedgerStorage(output);
  try {
    for(const name of ['0001_private_ledger.sql','0002_incremental_ledger.sql','0004_unified_evidence.sql','0005_report_projection.sql','0006_larger_originals.sql','0007_account_profile.sql','0008_wealth_history.sql','0009_test_ledger_reset.sql','0010_ledger_lifecycle.sql']) {
      storage.execute(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
    }
    const ledger=new IncrementalLedger(storage);
    let originalDir=false;
    const runner=new SegmentedRestorer(ledger,key,{async save(record,bytes) {
      const folder=output+'.originals';
      if(!originalDir) {await mkdir(folder,{mode:0o700});originalDir=true;}
      await writeFile(join(folder,record.id),bytes,{mode:0o600,flag:'wx'});
    }});
    const start=await runner.restoreHeader(id,header);
    let revision=start.revision;
    for(let part=1;part<start.parts;part++) revision=(await runner.restorePart(id,part,await read(part),revision)).revision;
    const result=await ledger.head();
    console.log(JSON.stringify({verified:true,events:result.sequence,segments:start.parts}));
  } finally {storage.close();}
}
const [folder,id,keyFile,output]=process.argv.slice(2);
try {
  if(!folder||!id||!keyFile||!output) throw new Error('arguments');
  await restore(folder,id,keyFile,output);
} catch {
  console.error('Restore incomplete. Keep the isolated destination separate and confirm the archive sequence and keys.');
  process.exitCode=1;
}
