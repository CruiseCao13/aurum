import 'fake-indexeddb/auto';
import {strict as assert} from 'node:assert';
import {readdirSync,readFileSync} from 'node:fs';
import sqlJs from 'sql.js';
import {LocalDatabase,LocalVault} from '../src/local/vault.ts';
import {base64,sha256} from '../src/server/crypto.ts';

const sql=await sqlJs();
const migrations=readdirSync('migrations').filter(name=>name.endsWith('.sql')).sort().map(name=>readFileSync('migrations/'+name,'utf8'));
const passphrase='synthetic large archive test';
const db=new LocalDatabase('source-'+crypto.randomUUID()),copy=new LocalDatabase('target-'+crypto.randomUUID());
const started=performance.now();
try {
  const source=await LocalVault.open(db,sql,migrations,passphrase,true);
  const hashes:string[]=[];
  for(let index=0;index<10;index++) {
    const bytes=new Uint8Array(4*1024*1024);
    bytes.set(new TextEncoder().encode('%PDF-synthetic-original-for-size-only '+index));
    const id=await sha256(bytes);
    hashes.push(id);
    const response=await source.dispatch('/evidence/stage',new Request('https://local.invalid/api/v2/evidence/stage',{
      method:'POST',headers:{'Content-Type':'application/json','If-Match':'"'+index+'"','Idempotency-Key':crypto.randomUUID()},
      body:JSON.stringify({document:{id,name:'synthetic-'+index+'.pdf',importedAt:'2025-01-01T00:00:00Z',format:'pdf',status:'unsupported',parser:'none'},
        batch:'batch-'+index,bytes:base64(bytes),mime:'application/pdf'})
    }));
    assert.equal(response.status,200,await response.text());
  }
  const size=await source.exportBackup(passphrase);
  assert.ok(size.size>64*1024*1024);
  const target=await LocalVault.open(copy,sql,migrations,passphrase,true);
  const plan=await target.prepareBackup(size,passphrase);
  assert.equal(plan.originals,hashes.length);
  await plan.apply(passphrase);
  for(const id of hashes) {
    const response=await target.dispatch('/evidence/originals/'+id,new Request('https://local.invalid/api/v2/evidence/originals/'+id));
    assert.equal(response.status,200);
    assert.equal(await sha256(new Uint8Array(await response.arrayBuffer())),id);
  }
  console.log(JSON.stringify({files:hashes.length,archiveBytes:size.size,elapsedMs:Math.round(performance.now()-started),
    rssMiB:Math.round(process.memoryUsage().rss/1048576)}));
} finally {await db.delete();await copy.delete();}
