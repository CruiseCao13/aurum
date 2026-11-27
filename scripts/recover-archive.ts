import {createReadStream} from 'node:fs';
import {mkdir,readFile,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {maxArchiveBytes,openArchive} from '../src/server/archive.ts';
import {Encryption} from '../src/server/crypto.ts';

async function recover(archive:string,keyPath:string,output:string) {
  const permissions=await stat(keyPath);
  if(!permissions.isFile() || (permissions.mode & 0o077) !== 0 || permissions.size>65_536) throw new Error();
  if((await stat(archive)).size>maxArchiveBytes) throw new Error();
  const parts:Buffer[]=[];
  let size=0;
  for await(const part of createReadStream(archive)) {
    size+=part.length;
    if(size>maxArchiveBytes) throw new Error();
    parts.push(part);
  }
  const raw=Buffer.concat(parts).toString('utf8');
  const key=await readFile(keyPath,'utf8');
  const {state,files,manifest}=await openArchive(raw,new Encryption('backup',JSON.parse(raw).kid,key));
  await mkdir(output,{mode:0o700});
  await mkdir(join(output,'files'),{mode:0o700});
  for(const {file,bytes} of files) await writeFile(join(output,'files',file.id),bytes,{mode:0o600,flag:'wx'});
  await writeFile(join(output,'ledger.json'),JSON.stringify(state),{mode:0o600,flag:'wx'});
  await writeFile(join(output,'manifest.json'),JSON.stringify(manifest),{mode:0o600,flag:'wx'});
  await writeFile(join(output,'VERIFIED'),'',{mode:0o600,flag:'wx'});
}
const [archive,key,output]=process.argv.slice(2);
try {
  if(!archive || !key || !output) throw new Error();
  await recover(archive,key,output);
  console.log('Archive integrity verified and extracted.');
} catch {
  console.error('Recovery did not finish. Check the archive, key permissions, and a new output path. Treat output without VERIFIED as incomplete.');
  process.exitCode=1;
}
