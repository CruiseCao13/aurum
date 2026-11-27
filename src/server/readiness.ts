import type {R2Bucket} from '@cloudflare/workers-types';
import {CryptoKeyImportError,Encryption,KeyConfigurationError} from './crypto.ts';

interface PrivateStorage {
  PRIVATE_FILES?:R2Bucket;
  FILE_KEY_ID?:string;
  FILE_KEYS?:string;
  BACKUP_KEY_ID?:string;
  BACKUP_KEYS?:string;
}
const safeReason=(error:unknown,fallback:string)=>error instanceof KeyConfigurationError?error.reason:fallback;

async function keyCheck(purpose:'file'|'backup',id:string|undefined,raw:string|undefined) {
  let engine:Encryption;
  try {engine=new Encryption(purpose,id,raw);}
  catch(error) {return {code:safeReason(error,'crypto_init_failed')};}
  const data=new TextEncoder().encode('aurum-readiness-v1');
  const binding='readiness/'+purpose;
  let sealed;
  try {sealed=await engine.seal(data,binding);}
  catch(error) {return {code:error instanceof CryptoKeyImportError?'crypto_key_import_failed':'crypto_encrypt_failed',engine};}
  try {
    const opened=await engine.open(sealed,binding);
    if(opened.length!==data.length||!opened.every((byte,i)=>byte===data[i])) return {code:'crypto_roundtrip_mismatch',engine};
    return {code:'ok',engine};
  } catch(error) {
    return {code:error instanceof CryptoKeyImportError?'crypto_key_import_failed':'crypto_decrypt_failed',engine};
  }
}

async function r2Check(bucket:R2Bucket|undefined,active:boolean) {
  if(!bucket) return ['r2_binding_missing'];
  if(typeof bucket.head!=='function'||typeof bucket.put!=='function'||
     typeof bucket.get!=='function'||typeof bucket.delete!=='function') return ['r2_binding_invalid'];
  const object='aurum-readiness/'+crypto.randomUUID();
  try {await bucket.head(object);}
  catch {return ['r2_head_failed'];}
  if(!active) return [];

  // The active probe writes only an empty object under an isolated random name.
  // No ledger, file index, user data, or key material is involved.
  const faults:string[]=[];
  let cleanup=true;
  try {
    const written=await bucket.put(object,new Uint8Array(),{onlyIf:{etagDoesNotMatch:'*'}});
    if(!written) {
      cleanup=false;
      faults.push('r2_put_failed');
    }
  } catch {faults.push('r2_put_failed');}
  if(!faults.length) {
    try {
      const stored=await bucket.get(object);
      if(!stored) faults.push('r2_probe_missing');
      else if((await stored.arrayBuffer()).byteLength!==0) faults.push('r2_probe_mismatch');
    } catch {faults.push('r2_get_failed');}
  }
  if(cleanup) {
    try {await bucket.delete(object);}
    catch {faults.push('r2_delete_failed');}
  }
  return faults;
}

export async function privateStorageReadiness(env:PrivateStorage,active:boolean) {
  const [r2,file,backup]=await Promise.all([
    r2Check(env.PRIVATE_FILES,active),
    keyCheck('file',env.FILE_KEY_ID,env.FILE_KEYS),
    keyCheck('backup',env.BACKUP_KEY_ID,env.BACKUP_KEYS)
  ]);
  let separation='key_separation_not_tested';
  if(file.engine&&backup.engine) {
    try {
      backup.engine.assertSeparate(env.FILE_KEYS,env.FILE_KEY_ID);
      separation='ok';
    } catch(error) {separation=safeReason(error,'key_separation_not_tested');}
  }
  const originals=r2.length===0&&file.code==='ok';
  return {ledger:true,originals,backup:originals&&backup.code==='ok'&&separation==='ok',
    checks:{r2,mode:active?'read_write':'head_only',file:file.code,backup:backup.code,separation}};
}
