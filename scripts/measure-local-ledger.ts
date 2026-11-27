import 'fake-indexeddb/auto';
import {readdirSync,readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import sqlJs from 'sql.js';
import {BrowserLedgerStorage} from '../src/local/sqlite.ts';
import {LocalDatabase,LocalVault} from '../src/local/vault.ts';
import {IncrementalLedger} from '../src/server/incremental.ts';
import {systemAccount,type JournalEvent} from '../src/finance/journal.ts';
import {pair} from '../src/finance/operations.ts';

const count=Number(process.argv[2]);
if(![10_000,50_000,100_000].includes(count)) throw new Error('Specify 10000, 50000 or 100000.');
const migrations=readdirSync('migrations').filter(name=>name.endsWith('.sql')).sort().map(name=>readFileSync('migrations/'+name,'utf8'));
const sql=await sqlJs();
const storage=new BrowserLedgerStorage(sql,migrations);
const ledger=new IncrementalLedger(storage);
const wallet={id:'account/bench',role:'asset' as const,currency:'SGD' as const,
  ownership:{registration:[],beneficial:'personal' as const,ppm:1_000_000,scope:'included' as const,purpose:'bench'}};
const income=systemAccount('income','SGD');
const started=performance.now();
const at='2025-02-04T00:00:00Z';
const entry=(i:number):JournalEvent=>pair({id:'bench-'+i,posted:'2025-02-'+String(1+i%28).padStart(2,'0'),
  recordedAt:at,sourceKeys:['manual/bench-'+i],memo:'Synthetic scale case'},'income',wallet,income,1299n);
let rev=0;
for(let i=0;i<count;i+=128) {
  await ledger.commit({id:'seed-'+i,revision:rev,hash:'seed-'+i},{accounts:i?[]:[wallet,income],
    events:Array.from({length:Math.min(128,count-i)},(_,j)=>entry(i+j))});
  rev++;
}
const seedMs=Math.round(performance.now()-started);
const snapshot=storage.snapshot();
storage.close();
const db=new LocalDatabase('bench-'+crypto.randomUUID());
const passphrase='synthetic scale test';
try {
  const vault=await LocalVault.open(db,sql,migrations,passphrase,true);
  const record=(await db.vault.get('ledger'))!;
  const {localKey,sealLocal}=await import('../src/local/crypto.ts');
  const key=await localKey(passphrase,record.salt);
  await db.vault.put({...record,...await sealLocal(key,snapshot,'aurum/db/1/'+record.generation)});
  const measurements:Record<string,unknown>={count,seedMs,sqliteBytes:snapshot.length};
  async function measured<T>(name:string,run:()=>Promise<T>) {
    const start=performance.now();
    try {return await run();}
    finally {measurements[name+'Ms']=Math.round(performance.now()-start);measurements[name+'RssMiB']=Math.round(process.memoryUsage().rss/1048576);}
  }
  const get=(path:string)=>vault.dispatch(path.split('?')[0],new Request('https://local.invalid/api/v2'+path));
  const overview=await measured('overview',()=>get('/overview?month=2025-02'));
  assert.equal((await overview.json()).balances.find((row:{account:string})=>row.account===wallet.id).units,String(1299n*BigInt(count)));
  const report=await measured('report',()=>get('/reports?from=2025-02-01&to=2025-02-28'));
  assert.equal((await report.json()).currencies[0].net,String(1299n*BigInt(count)));
  const path='/commands';
  const committed=await measured('oneWrite',()=>vault.dispatch(path,new Request('https://local.invalid/api/v2'+path,{
    method:'POST',headers:{'Content-Type':'application/json','If-Match':'"'+rev+'"','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({accounts:[],events:[entry(count)]})
  })));
  assert.equal(committed.status,200,await committed.text());
  const archive=await measured('backup',()=>vault.exportBackup(passphrase));
  const recovery=await measured('verifyBackup',()=>vault.prepareBackup(archive,passphrase));
  assert.equal(recovery.events,count+1);
  await measured('restore',()=>recovery.apply(passphrase));
  const restored=await get('/overview?month=2025-02');
  assert.equal((await restored.json()).balances.find((row:{account:string})=>row.account===wallet.id).units,String(1299n*BigInt(count+1)));
  measurements.backupBytes=archive.size;
  console.log(JSON.stringify(measurements));
} finally {await db.delete();}
