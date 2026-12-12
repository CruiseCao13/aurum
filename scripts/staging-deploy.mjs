import {readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';

const [flag,...rest]=process.argv.slice(2);
if(rest.length||(flag!==undefined&&flag!=='--dry-run')) throw new Error('Expected --dry-run or no arguments.');
const local=flag==='--dry-run';
const target={
  name:'aurum-staging',main:'src/server/worker.ts',compatibility_date:'2026-11-01',
  workers_dev:true,preview_urls:false,keep_vars:true,
  assets:{directory:'./dist',binding:'ASSETS',run_worker_first:true},
  d1_databases:[{binding:'LEDGER',database_name:'aurum-staging',database_id:'b214e574-00b5-4d9c-8be8-2c6eb17f75e7',migrations_dir:'migrations'}],
  r2_buckets:[{binding:'PRIVATE_FILES',bucket_name:'aurum-staging-files'}],
  triggers:{crons:['*/15 * * * *']},
  observability:{enabled:false}
};
if(!local&&(process.env.WORKERS_CI!=='1'||
  process.env.WORKERS_CI_BRANCH!=='codex/aurum-v0-7-staging'||process.env.AURUM_ENABLE_STAGING_DEPLOY!=='1')) {
  throw new Error('Staging deployment requires the approved Workers Builds branch and enable flag.');
}
if(process.env.AURUM_STAGING_D1_ID&&process.env.AURUM_STAGING_D1_ID!==target.d1_databases[0].database_id) {
  throw new Error('Unexpected staging D1 database.');
}
const config=JSON.parse(readFileSync('wrangler.staging.template.jsonc','utf8'));
if(!isDeepStrictEqual(config,target)) throw new Error('Unexpected staging deployment configuration.');
const {version}=JSON.parse(readFileSync('package.json','utf8'));
const html=readFileSync('dist/index.html','utf8');
if(!html.includes('<meta name="aurum-build" content="incremental-'+version+'">')) {
  throw new Error('Run npm run build:incremental before staging deployment.');
}
const path='.wrangler.staging.generated.json';
function run(...args) {
  const child=spawnSync('./node_modules/.bin/wrangler',args,{stdio:'inherit'});
  if(child.error||child.status!==0) throw new Error('Wrangler stopped at '+args.slice(0,2).join(' '));
}
if(!local) {
  // Only the deployment subprocess needs the existing Cloudflare build credentials.
  const env={CI:'true',WRANGLER_SEND_METRICS:'false'};
  for(const name of ['PATH','HOME','TMPDIR','NODE_OPTIONS','NODE_EXTRA_CA_CERTS','SSL_CERT_FILE','SSL_CERT_DIR']) {
    if(process.env[name]!==undefined) env[name]=process.env[name];
  }
  const gate=spawnSync('npm',['run','ci:staging'],{stdio:'inherit',env});
  if(gate.error||gate.status!==0) throw new Error('Staging quality checks failed; the database and Worker were not changed.');
}
writeFileSync(path,JSON.stringify(config,null,2));
try {
  run('deploy','--config',path,'--dry-run');
  if(!local) {
    // Code-only staging releases must not migrate or initialize an existing ledger.
    // Check the deployed migration inventory without reading financial records.
    const expected=readdirSync('migrations').filter(name=>/^\d+_.*\.sql$/.test(name)).sort();
    const check=spawnSync('./node_modules/.bin/wrangler',['d1','execute','LEDGER','--remote','--config',path,
      '--command','SELECT name FROM d1_migrations ORDER BY name','--json'],{encoding:'utf8'});
    if(check.error||check.status!==0) throw new Error('Unable to verify staging D1 schema. Deployment stopped.');
    let inventory;
    try {inventory=JSON.parse(check.stdout);}
    catch {throw new Error('Invalid D1 inventory response. Deployment stopped.');}
    if(!expected.length||!Array.isArray(inventory)||inventory.length!==1||inventory[0]?.success!==true||
      !Array.isArray(inventory[0]?.results)||!isDeepStrictEqual(inventory[0].results.map(item=>item.name),expected))
      throw new Error('Staging D1 migrations differ. No migration or deployment was performed.');
    run('deploy','--config',path);
  }
} finally {rmSync(path,{force:true});}
