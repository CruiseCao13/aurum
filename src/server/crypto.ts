import {z} from 'zod';
import {HttpError} from './state.ts';

const utf8=new TextEncoder();
export const sha256=async (bytes:Uint8Array<ArrayBuffer>) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),value=>value.toString(16).padStart(2,'0')).join('');
const NativeBytes=Uint8Array as typeof Uint8Array&{fromBase64?(value:string):Uint8Array<ArrayBuffer>};
export function base64(bytes:Uint8Array) {
  const native=(bytes as Uint8Array&{toBase64?():string}).toBase64;
  if(native) return native.call(bytes);
  let value='';
  for(let offset=0;offset<bytes.length;offset+=8192) value+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
  return btoa(value);
}
export function decode(value:string) {
  if(NativeBytes.fromBase64) {
    const bytes=NativeBytes.fromBase64(value);
    if(base64(bytes)!==value) throw new Error('invalid_base64');
    return bytes;
  }
  const binary=atob(value);
  if(btoa(binary)!==value) throw new Error('invalid_base64');
  return Uint8Array.from(binary,byte=>byte.charCodeAt(0));
}
const envelopeSchema=z.strictObject({
  version:z.literal(1), kid:z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
  nonce:z.string().length(16), ciphertext:z.string()
});
export class Encryption {
  private keys:Record<string,string>;
  private readonly purpose:'file'|'backup'|'market';
  private readonly active:string;
  constructor(purpose:'file'|'backup'|'market',active:string|undefined,raw:string|undefined) {
    try {
      const keymap=z.record(z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),z.string()).parse(JSON.parse(raw??'{}'));
      if(!active || !Object.hasOwn(keymap,active) || Object.values(keymap).some(value=>decode(value).length!==32)) throw new Error();
      this.keys=keymap;this.purpose=purpose;this.active=active;
    } catch {throw new HttpError(503,'encryption_unavailable');}
  }
  private key(kid:string,usage:'encrypt'|'decrypt') {
    if(!Object.hasOwn(this.keys,kid)) throw new Error('key_missing');
    return crypto.subtle.importKey('raw',decode(this.keys[kid]),{name:'AES-GCM'},false,[usage]);
  }
  private binding(kid:string,id:string) {return utf8.encode(JSON.stringify(['aurum',1,this.purpose,kid,id]));}
  async seal(plain:Uint8Array<ArrayBuffer>,id:string) {
    const kid=this.active;
    const nonce=crypto.getRandomValues(new Uint8Array(12));
    const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,additionalData:this.binding(kid,id)},await this.key(kid,'encrypt'),plain);
    return JSON.stringify({version:1,kid,nonce:base64(nonce),ciphertext:base64(new Uint8Array(bytes))});
  }
  async open(raw:string,id:string) {
    const {kid,nonce,ciphertext}=envelopeSchema.parse(JSON.parse(raw));
    const vector=decode(nonce);
    if(vector.length!==12) throw new Error('invalid_nonce');
    return new Uint8Array(await crypto.subtle.decrypt({
      name:'AES-GCM',iv:vector,additionalData:this.binding(kid,id)
    },await this.key(kid,'decrypt'),decode(ciphertext)));
  }
}
