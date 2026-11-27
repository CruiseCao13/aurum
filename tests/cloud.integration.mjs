import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {request as httpRequest} from 'node:http';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {exportJWK, generateKeyPair, SignJWT} from 'jose';
import {emptyState} from '../src/server/state.ts';
import {append, balancesOn} from '../src/finance/journal.ts';
import {migrateLegacy} from '../src/finance/migration.ts';
import {bankHeader,stageBatch} from '../src/finance/evidence.ts';
import {confirmBatch,decide,exceptions} from '../src/finance/reconciliation.ts';
import {valueOn} from '../src/finance/operations.ts';

const host='http://127.0.0.1:3195';
const issuer='https://synthetic.cloudflareaccess.com';
const audience='synthetic-audience';
const owner='synthetic-owner';
const database='00000000-0000-4000-8000-000000000001';
const date='2026-11-27';
const asOf=date+'T00:00:00.000Z';

function accountState() {
  const state=emptyState();
  state.accounts.push({id:'synthetic-bank',name:'Synthetic staging',kind:'bank',currency:'SGD',opening:'0'});
  return state;
}
function post(state,id,units) {
  const journal=state.journal??migrateLegacy(state.accounts,state.entries);
  return {...state,journal:append(journal,[{id:'synthetic-income',role:'income',currency:'SGD'}],[{
    id,kind:'income',posted:date,recordedAt:asOf,sourceKeys:['synthetic/'+id],
    postings:[{account:'account/synthetic-bank',units:String(units)},{account:'synthetic-income',units:String(-units)}]
  }])};
}
const token=(key,claims={})=>new SignJWT({sub:owner,iss:issuer,aud:audience,iat:Math.floor(Date.now()/1000),
  exp:Math.floor(Date.now()/1000)+600,...claims}).setProtectedHeader({alg:'RS256',kid:'synthetic'}).sign(key);

test('D1 Worker authentication, migration, guarded batches, replay, recovery and encrypted file restore',async () => {
  const temporary=mkdtempSync(join(tmpdir(),'aurum-cloud-synthetic-'));
  const sandbox=join(temporary,'worker.mjs');
  const cli='./node_modules/.bin/wrangler';
  const running=new Set();
  const fixture=readFileSync('tests/fixtures/round4/posb-monthly.pdf');
  const fileId=createHash('sha256').update(fixture).digest('hex');
  const firstKeys=await generateKeyPair('RS256',{extractable:true});
  const forged=await generateKeyPair('RS256');
  const publicKey={...await exportJWK(firstKeys.publicKey),kid:'synthetic',alg:'RS256'};
  const valid=await token(firstKeys.privateKey);
  const fileKey=randomBytes(32).toString('base64');
  const backupKey=randomBytes(32).toString('base64');
  function boot(location,readingKey=fileKey,filesKeyId='f1',browser=false) {
    const root=join(temporary,location);
    const runtime=new Miniflare(convertV4MiniflareOptions({
      resourcePersistencePath:join(root,'v3'),...(browser?{host:'127.0.0.1',port:3195}:{}),workers:[{name:'aurum-test',modules:[{type:'ESModule',path:'worker.mjs',contents:readFileSync(sandbox,'utf8')}],compatibilityDate:'2026-11-01',
      d1Databases:{LEDGER:database},
      r2Buckets:{PRIVATE_FILES:'aurum-local-synthetic'},
      bindings:{
        APP_ORIGIN:host,ACCESS_ISSUER:issuer,ACCESS_AUDIENCE:audience,ACCESS_OWNER_SUB:owner,
        SYNTHETIC_JWKS:JSON.stringify({keys:[publicKey]}),
        FILE_KEY_ID:filesKeyId,FILE_KEYS:JSON.stringify({[filesKeyId]:readingKey}),
        BACKUP_KEY_ID:'b1',BACKUP_KEYS:JSON.stringify({b1:backupKey})
      },
      serviceBindings:{ASSETS:request=>{
        if(!browser) return new Response('<title>Aurum</title>',{headers:{'Content-Type':'text/html'}});
        const pathname=new URL(request.url).pathname;
        const file=pathname==='/'?'index.html':pathname.slice(1);
        if(!/^(?:(?:assets|brand)\/)?[\w.-]+$/.test(file)) return new Response(null,{status:404});
        const types={html:'text/html; charset=utf-8',js:'text/javascript',mjs:'text/javascript',css:'text/css',png:'image/png',webmanifest:'application/manifest+json'};
        try {return new Response(new Uint8Array(readFileSync(join(process.env.AURUM_CLOUD_DIST??'dist',file))),{headers:{'Content-Type':types[file.split('.').at(-1)]??'application/octet-stream'}});}
        catch {return new Response(null,{status:404});}
      }}
    }]}));
    running.add(runtime);
    return runtime;
  }
  function migrate(location) {
    const cwd=process.cwd();
    execFileSync(cli,['d1','migrations','apply','LEDGER','--local','--config','wrangler.local.toml','--persist-to',join(temporary,location)],{
      cwd,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'},stdio:'pipe'
    });
  }
  const request=(where,path,init={})=>where.dispatchFetch(host+'/api/v1/'+path,init);
  const headers=(jwt=valid)=>({'Cf-Access-Jwt-Assertion':jwt});
  const change=(where,path,rev,body,opts={})=>request(where,path,{
    method:opts.method??'PUT',headers:{...headers(),Origin:host,'X-Aurum-Intent':'write',
      'If-Match':`"${rev}"`,'Idempotency-Key':opts.id??randomUUID(),'Content-Type':opts.type??'application/json',...opts.headers},
    body:opts.type?body:JSON.stringify(body)
  });
  const read=async where=>{
    const response=await request(where,'state',{headers:headers()});
    assert.equal(response.status,200);
    assert.match(response.headers.get('cache-control'),/no-store/);
    return response.json();
  };

  try {
    execFileSync('./node_modules/.bin/esbuild',['tests/cloud-worker.ts','--bundle','--format=esm','--platform=browser','--outfile='+sandbox],{stdio:'pipe'});
    migrate('source');
    let source=boot('source');
    const db=await source.getD1Database('LEDGER');
    assert.equal((await request(source,'state')).status,401);
    assert.equal((await request(source,'state',{headers:{'Cf-Access-Authenticated-User-Email':'synthetic@example.test'}})).status,401);
    assert.equal((await request(source,'files/'+fileId)).status,401);
    assert.equal((await request(source,'state',{method:'PUT',body:'{}'})).status,401);
    for(const claim of [{exp:1},{iat:Math.floor(Date.now()/1000)+86400},{aud:'other'},{iss:'https://wrong.cloudflareaccess.com'}])
      assert.equal((await request(source,'state',{headers:headers(await token(firstKeys.privateKey,claim))})).status,401);
    assert.equal((await request(source,'state',{headers:headers(await token(forged.privateKey))})).status,401);
    assert.equal((await request(source,'state',{headers:headers(await token(firstKeys.privateKey,{sub:'other-member'}))})).status,403);
    const initial=await read(source);
    assert.equal(initial.revision,0);
    assert.deepEqual(initial.state.accounts,[]);
    assert.equal((await change(source,'migrate',0,{}, {method:'POST',headers:{Origin:'https://other.test'}})).status,403);
    assert.equal((await change(source,'state',0,'not JSON',{type:'application/json'})).status,400);
    const local=await source.ready;
    const tooLarge=await new Promise((resolve,reject)=>{
      const probe=httpRequest(new URL('/api/v1/state',local),{method:'PUT',headers:{
        ...headers(),Host:new URL(host).host,Origin:host,'X-Aurum-Intent':'write','If-Match':'"0"',
        'Idempotency-Key':randomUUID(),'Content-Type':'application/json','Content-Length':1_500_001
      }},response=>{
        resolve(response.statusCode);response.resume();response.on('end',()=>probe.destroy());
      });
      probe.once('error',reject);
      probe.setTimeout(3000,()=>probe.destroy(new Error('Oversize body was not rejected from its headers')));
      probe.flushHeaders();
    });
    assert.equal(tooLarge,413);
    assert.match((await source.dispatchFetch(host)).headers.get('Content-Security-Policy'),/worker-src 'self'/);

    const legacy=accountState();
    delete legacy.journal;
    assert.equal((await change(source,'migrate',0,legacy,{method:'POST'})).status,200);
    const ready=(await read(source)).state;
    const left=post(ready,'first',10001),right=post(ready,'competing',875);
    const id=randomUUID();
    const results=await Promise.all([change(source,'state',1,left,{id}),change(source,'state',1,right)]);
    assert.deepEqual(results.map(item=>item.status).sort(),[200,409]);
    const winner=results[0].status===200?left:right;
    assert.deepEqual((await read(source)).state.journal.events,winner.journal.events);
    assert.equal((await change(source,'state',1,results[0].status===200?right:left)).status,409);
    const replayKey=randomUUID();
    const stable=post(winner,'replay',36);
    assert.equal((await change(source,'state',2,stable,{id:replayKey})).status,200);
    assert.deepEqual(await (await change(source,'state',2,stable,{id:replayKey})).json(),{revision:3,replayed:true});
    assert.equal((await change(source,'state',2,winner,{id:replayKey})).status,409);
    assert.equal((await change(source,'state',3,winner)).status,409);
    assert.equal((await change(source,'state',3,{...stable,journal:{...stable.journal,events:stable.journal.events.map(event=>({...event,postings:event.postings.slice(0,1)}))}})).status,422);

    await db.prepare("CREATE TRIGGER synthetic_abort BEFORE INSERT ON posting WHEN NEW.event_id='forced-failure' BEGIN SELECT RAISE(ABORT,'synthetic FK-like fault'); END").run();
    const failed=post(stable,'forced-failure',55);
    const failureKey=randomUUID();
    assert.equal((await change(source,'state',3,failed,{id:failureKey})).status,500);
    assert.equal((await read(source)).revision,3);
    assert.equal(await db.prepare("SELECT count(*) n FROM event WHERE id='forced-failure'").first('n'),0);
    assert.equal(await db.prepare('SELECT count(*) n FROM operation WHERE id=?').bind('/api/v1/state/'+failureKey).first('n'),0);
    await db.prepare('DROP TRIGGER synthetic_abort').run();
    assert.equal((await change(source,'state',3,failed,{id:failureKey})).status,200);

    const evidence={version:1,documents:[{id:fileId,name:'synthetic.pdf',importedAt:asOf,format:'pdf',parser:'none',status:'unsupported'}],
      batches:[{id:'synthetic',at:asOf,documents:[fileId],status:'pending',events:[]}],links:[],decisions:[]};
    const statement=new File([[bankHeader,'POSB,synthetic-bank,SYNTH-1,2026-11-02,2026-11-02,,SGD,1.00,interest,Synthetic interest,,',
      'POSB,synthetic-bank,SYNTH-2,2026-11-03,2026-11-03,,SGD,-0.25,unknown,Synthetic exception,,'].join('\n')],'independent.csv');
    const staged=await stageBatch(evidence,[statement],'independent',asOf,()=>{});
    const confirmed=confirmBatch(failed.journal,staged,'independent',asOf);
    const issue=exceptions(confirmed.book,confirmed.evidence).find(item=>item.row?.reference==='SYNTH-2');
    assert.ok(issue);
    const reviewed=decide(confirmed.book,confirmed.evidence,issue.id,'expense','synthetic-review',asOf);
    assert.ok(reviewed.evidence.links.length>=2);
    const withSource={...failed,journal:reviewed.book,evidence:reviewed.evidence};
    assert.equal((await change(source,'state',4,withSource)).status,200);
    const archived={...withSource,accounts:withSource.accounts.map(account=>({...account,archived:true}))};
    assert.equal((await (await change(source,'state',5,archived)).json()).error,'archive_balance');
    const literal="synthetic ' ; SELECT";
    assert.equal((await change(source,'state',5,post(withSource,literal,77))).status,200);
    assert.equal(await db.prepare('SELECT count(*) n FROM event WHERE id=?').bind(literal).first('n'),1);
    assert.equal((await change(source,'files/'+fileId,5,new Uint8Array([0,1]),{type:'application/pdf'})).status,415);
    assert.equal((await change(source,'files/'+fileId,5,fixture,{type:'application/pdf'})).status,201);
    assert.equal((await change(source,'files/'+fileId,5,fixture,{type:'application/pdf'})).status,201);
    const bucket=await source.getR2Bucket('PRIVATE_FILES');
    const encrypted=await (await bucket.get('files/'+fileId)).text();
    assert.equal(JSON.parse(encrypted).kid,'f1');
    assert.ok(!encrypted.includes('%PDF-'));
    const original=await read(source);
    const exported=await request(source,'backup',{headers:headers()});
    const backup=await exported.text();
    assert.equal(exported.status,200);
    assert.match(exported.headers.get('cache-control'),/no-store/);
    assert.ok(!backup.includes('Synthetic staging'));
    assert.equal(JSON.parse(backup).kid,'b1');
    const archivePath=join(temporary,'portable.ae1'), keyPath=join(temporary,'keys.json'), output=join(temporary,'standalone');
    writeFileSync(archivePath,backup,{mode:0o600});
    writeFileSync(keyPath,JSON.stringify({b1:backupKey}),{mode:0o600});
    execFileSync(process.execPath,['--experimental-transform-types','scripts/recover-archive.ts',archivePath,keyPath,output],{stdio:'pipe'});
    assert.deepEqual(JSON.parse(readFileSync(join(output,'ledger.json'),'utf8')),original.state);
    assert.deepEqual(readFileSync(join(output,'files',fileId)),fixture);
    assert.equal(JSON.parse(readFileSync(join(output,'manifest.json'),'utf8')).revision,original.revision);

    await source.dispose();running.delete(source);
    source=boot('source');
    assert.deepEqual(await read(source),original);
    assert.deepEqual(Buffer.from(await (await request(source,'files/'+fileId,{headers:headers()})).arrayBuffer()),fixture);
    migrate('isolated-restore');
    const recovered=boot('isolated-restore',randomBytes(32).toString('base64'),'f2');
    const spoiled=JSON.parse(backup);
    spoiled.ciphertext=(spoiled.ciphertext[0]==='A'?'B':'A')+spoiled.ciphertext.slice(1);
    assert.equal((await change(recovered,'restore',0,JSON.stringify(spoiled),{method:'POST',type:'application/octet-stream'})).status,422);
    assert.equal((await read(recovered)).revision,0);
    assert.equal((await change(recovered,'restore',0,backup,{method:'POST',type:'application/octet-stream'})).status,200);
    const result=await read(recovered);
    assert.deepEqual(result.state,original.state);
    assert.deepEqual(balancesOn(result.state.journal),balancesOn(original.state.journal));
    assert.deepEqual(balancesOn(result.state.journal,'2026-10-31'),balancesOn(original.state.journal,'2026-10-31'));
    assert.deepEqual(valueOn(result.state.journal,date,'SGD',{quote:()=>undefined}),
      valueOn(original.state.journal,date,'SGD',{quote:()=>undefined}));
    assert.deepEqual(result.state.evidence.decisions,reviewed.evidence.decisions);
    assert.deepEqual(result.state.evidence.links,reviewed.evidence.links);
    assert.equal((await request(recovered,'files/'+fileId)).status,401);
    const restored=await request(recovered,'files/'+fileId,{headers:headers()});
    assert.equal(restored.status,200);
    assert.match(restored.headers.get('cache-control'),/no-store/);
    assert.deepEqual(Buffer.from(await restored.arrayBuffer()),fixture);
    assert.equal((await change(recovered,'restore',1,backup,{method:'POST',type:'application/octet-stream'})).status,409);
    console.log('Workerd/D1 migration, competing writers, rollback/retry, encrypted R2, restart and independently keyed restore passed.');
    if(process.env.AURUM_CLOUD_BROWSER) {
      migrate('browser');
      const live=boot('browser',fileKey,'f1',true);
      await live.ready;
      const {chromium,webkit}=await import('@playwright/test');
      const browser=process.env.AURUM_WEBKIT
        ? await webkit.launch({executablePath:process.env.WEBKIT_PATH})
        : await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
      try {
        const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,
          extraHTTPHeaders:headers(),locale:'en-SG',colorScheme:'light',reducedMotion:'reduce'});
        const page=await context.newPage();
        page.setDefaultTimeout(8000);
        const output=process.env.EVIDENCE_DIR??'test-results/screenshots-private';
        mkdirSync(output,{recursive:true});
        await page.goto(host,{waitUntil:'networkidle'});
        await page.getByRole('button',{name:'Open workspace'}).waitFor();
        await page.screenshot({path:join(output,'00-private-login.png')});
        await page.getByRole('button',{name:'Open workspace'}).click();
        await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
        await page.locator('.top-brand img').evaluate(image=>image.decode());
        assert.equal(await page.locator('.net-number').textContent(),'—');
        assert.equal(await page.evaluate(()=>localStorage.getItem('aurum.v1')),null);
        assert.deepEqual(await page.evaluate(async()=>await caches.keys()),[]);
        await page.screenshot({path:join(output,'01-private-empty-overview.png')});
        assert.equal((await change(live,'migrate',0,legacy,{method:'POST'})).status,200);
        await page.reload();
        await page.getByRole('button',{name:'Open workspace'}).click();
        await page.locator('nav a[href="#capture"]').click();
        const timings=[];
        for(const [type,value] of [['Income','12345.67'],['Expenses','40.00']]) {
          await page.getByRole('button',{name:type,exact:true}).click();
          await page.getByLabel('Amount',{exact:true}).fill(value);
          await page.getByRole('button',{name:'Review entry',exact:true}).click();
          await page.getByRole('dialog').waitFor();
          let release;
          const gate=new Promise(resolve=>{release=resolve;});
          let observed;
          const seen=new Promise(resolve=>{observed=resolve;});
          await page.route('**/api/v1/state',async route=>{
            if(route.request().method()!=='PUT') return route.continue();
            observed();await gate;await route.continue();
          });
          await page.evaluate(()=>{
            window.aurumTestPending=new Promise(resolve=>{
              document.addEventListener('click',()=>{
                const start=performance.now();
                const timer=new MutationObserver(()=>{
                  if(!document.querySelector('dialog [role="status"]')) return;
                  timer.disconnect();
                  resolve(performance.now()-start);
                });
                timer.observe(document.body,{childList:true,subtree:true});
              },{once:true,capture:true});
            });
          });
          await page.getByRole('dialog').getByRole('button',{name:'Confirm and post'}).click();
          await seen;
          await page.getByRole('dialog').getByRole('status').waitFor();
          const pendingMs=+(await page.evaluate(()=>window.aurumTestPending)).toFixed(1);
          await page.screenshot({path:join(output,'02-private-sync-'+type.toLowerCase()+'.png')});
          const start=performance.now();
          release();
          await page.getByText('Entry posted',{exact:false}).first().waitFor();
          timings.push({type,pendingMs,convergenceMs:+(performance.now()-start).toFixed(1)});
          await page.unroute('**/api/v1/state');
        }
        await page.locator('nav a[href="#overview"]').click();
        const net=await page.locator('.net-number').textContent();
        assert.match(net,/12,306/);
        const fresh=await context.newPage();
        await fresh.goto(host);
        await fresh.getByRole('button',{name:'Open workspace'}).click();
        assert.equal(await fresh.locator('.net-number').textContent(),net);
        await page.screenshot({path:join(output,'03-private-confirmed-overview.png')});
        await page.locator('nav a[href="#capture"]').click();
        await page.getByLabel('Amount',{exact:true}).fill('88.00');
        await page.getByRole('button',{name:'Review entry',exact:true}).click();
        const competing=await read(live);
        assert.equal((await change(live,'state',competing.revision,{...competing.state,prefs:{...competing.state.prefs,privacy:true}})).status,200);
        await page.getByRole('dialog').getByRole('button',{name:'Confirm and post'}).click();
        await page.getByRole('dialog').getByRole('alert').filter({hasText:'Another session'}).waitFor();
        await page.screenshot({path:join(output,'06-private-conflict-recovery.png')});
        await page.getByRole('dialog').getByRole('button',{name:'Load latest data'}).click();
        await page.getByRole('dialog').waitFor({state:'hidden'});
        assert.equal((await read(live)).revision,competing.revision+1);
        await page.getByLabel('Choose evidence files').setInputFiles('tests/fixtures/round4/posb-monthly.pdf');
        await page.getByText('Ready for confirmation',{exact:true}).waitFor();
        const pdf=page.locator('details.evidence-file').filter({hasText:'posb-monthly.pdf'});
        assert.match(await pdf.textContent(),/Parsed/);
        await page.waitForResponse(response=>response.url().endsWith('/files/'+fileId)&&response.request().method()==='PUT'
          && response.status()===201,{timeout:3000}).catch(async()=>{
          assert.equal((await request(live,'files/'+fileId,{headers:headers()})).status,200);
        });
        await page.screenshot({path:join(output,'04-private-evidence-preview.png')});
        await context.setOffline(true);
        await page.getByText(/offline.*server confirmation/i).waitFor();
        await page.screenshot({path:join(output,'05-private-offline.png')});
        await context.setOffline(false);
        const current=await read(live);
        const hostile='<img src=x onerror=alert(1)>';
        const xss={...current.state,accounts:current.state.accounts.map(account=>({...account,name:hostile}))};
        assert.equal((await change(live,'state',current.revision,xss)).status,200);
        await page.reload();
        await page.getByRole('button',{name:'Open workspace'}).click();
        await page.locator('nav a[href="#assets"]').click();
        await page.getByText(hostile,{exact:true}).waitFor();
        assert.equal(await page.locator('.asset-groups img[src="x"]').count(),0);
        console.log(JSON.stringify({browser:browser.version(),viewport:'390×844',timings}));
      } finally {await browser.close();}
    }
  } finally {
    await Promise.all([...running].map(runtime=>runtime.dispose()));
    rmSync(temporary,{force:true,recursive:true});
  }
});
