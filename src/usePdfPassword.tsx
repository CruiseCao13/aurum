import {useEffect,useRef,useState} from 'react';
import type {RequestPdfPassword} from './finance/evidence.ts';
import {WorkspaceSheet,type Translate} from './WorkspaceForms.tsx';

export function usePdfPassword(tr:Translate) {
  const waiting=useRef<((password?:string)=>void)|undefined>(undefined);
  const mounted=useRef(true);
  const [prompt,setPrompt]=useState<{name:string;retry:boolean}>();
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;waiting.current?.();waiting.current=undefined;};
  },[]);
  const requestPassword:RequestPdfPassword=(name,retry)=>new Promise(resolve=>{
    if(!mounted.current||waiting.current) {resolve(undefined);return;}
    waiting.current=resolve;
    setPrompt({name,retry});
  });
  function finish(password?:string) {
    waiting.current?.(password);
    waiting.current=undefined;
    setPrompt(undefined);
  }
  const dialog=prompt&&<WorkspaceSheet title={tr('Unlock PDF','解锁 PDF')} tr={tr} close={()=>finish()}>
    <form className="form workspace-form" autoComplete="off" onSubmit={event=>{
      event.preventDefault();
      const input=event.currentTarget.querySelector('input')!;
      finish(input.value);
      input.value='';
    }}>
      <strong dir="auto" style={{overflowWrap:'anywhere'}}>{prompt.name}</strong>
      <p className="muted">{tr('Used only on this device to open this file. Aurum does not save the password.',
        '密码仅在本机用于打开这份文件，Aurum 不保存密码。')}</p>
      {prompt.retry&&<p className="message error" role="alert">{tr('Incorrect password. Try again.','密码有误，请重试。')}</p>}
      <label>{tr('PDF password','PDF 密码')}<input type="password" autoComplete="off" autoCapitalize="none" autoFocus required/></label>
      <button className="primary" type="submit">{tr('Unlock and read','解锁并识别')}</button>
      <button className="secondary" type="button" onClick={()=>finish()}>{tr('Skip this file','跳过此文件')}</button>
    </form>
  </WorkspaceSheet>;
  return {requestPassword,dialog};
}
