import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

const args=process.argv.slice(2);
const local=args.length===1&&args[0]==='--dry-run';
if(args.length&&!local) throw new Error('Expected --dry-run or no arguments.');
if(!local&&(process.env.WORKERS_CI_BRANCH!=='codex/aurum-v0-6-staging'||
            process.env.AURUM_ENABLE_STAGING_DEPLOY!=='1')) {
  throw new Error('Staging deployment requires the approved Workers Builds branch and enable flag.');
}
const placeholder='AURUM_STAGING_D1_ID';
const id=local?process.env.AURUM_STAGING_D1_ID??'00000000-0000-4000-8000-000000000001':process.env.AURUM_STAGING_D1_ID;
if(!id||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) throw new Error('Set the existing staging D1 database UUID.');
const template=readFileSync('wrangler.staging.template.jsonc','utf8');
const config=JSON.parse(template.replace(placeholder,id));
if(config.name!=='aurum-staging'||config.keep_vars!==true||config.preview_urls!==false||
   config.d1_databases.length!==1||config.d1_databases[0].database_name!=='aurum-staging'||
   config.d1_databases[0].binding!=='LEDGER'||config.r2_buckets.length!==1||
   config.r2_buckets[0].bucket_name!=='aurum-staging-files'||config.r2_buckets[0].binding!=='PRIVATE_FILES'||
   config.routes||config.vars||config.env) throw new Error('Unexpected staging deployment configuration.');
const path='.wrangler.staging.generated.json';
writeFileSync(path,JSON.stringify(config,null,2));
function run(...args) {
  const child=spawnSync('./node_modules/.bin/wrangler',args,{stdio:'inherit'});
  if(child.status!==0) process.exit(child.status??1);
}
if(!local) run('d1','migrations','apply','LEDGER','--remote','--config',path);
run('deploy','--config',path,...(local?['--dry-run']:[]));
