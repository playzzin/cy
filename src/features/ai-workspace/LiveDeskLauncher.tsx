import React, {useEffect, useRef, useState} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {deskRoute} from './deskRoutes';
import {useAuth} from '../../contexts/AuthContext';
import {isLiveDevelopment} from '../../config/deploymentEnvironment';
import './liveDeskLauncher.css';

type Range = {month:string; teamId?:string; end?:string; singleWorker?:boolean};
const name = 'cy:visible-ledger';
export function useDeskRange(month:string,teamId='',end=month,singleWorker=false) {
  useEffect(()=>{
    if(!isLiveDevelopment)return;
    const send=()=>window.dispatchEvent(new CustomEvent<Range>(name,{detail:{month,teamId,end,singleWorker}}));
    send();
    window.addEventListener('cy:read-range',send);
    return ()=>{window.removeEventListener('cy:read-range',send);window.dispatchEvent(new CustomEvent(name));};
  },[month,teamId,end,singleWorker]);
}
export function LiveDeskLauncher(){
  const {currentUser}=useAuth();
  const {pathname,search}=useLocation();
  const navigate=useNavigate();
  const [open,setOpen]=useState(false);
  const [created,create]=useState(false);
  const [range,setRange]=useState<Range>();
  const frame=useRef<HTMLIFrameElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const uid=currentUser?.uid;
  const allowed=isLiveDevelopment&&!!uid&&!currentUser?.isAnonymous&&!/^(dev-admin$|cy-preview-|cy-agent-demo-)/.test(uid)&&
    ['127.0.0.1','localhost'].includes(window.location.hostname);
  useEffect(()=>{
    const read=(event:Event)=>setRange((event as CustomEvent<Range>).detail||undefined);
    window.addEventListener(name,read);
    window.dispatchEvent(new Event('cy:read-range'));
    return ()=>window.removeEventListener(name,read);
  },[pathname,allowed]);
  const close=()=>{setOpen(false);trigger.current?.focus();};
  useEffect(()=>{
    if(!allowed||!created)return;
    const active=frame.current;
    const notify=()=>{
      const query=new URLSearchParams(search);
      active?.contentWindow?.postMessage({kind:'cy:context',uid,open,path:pathname,
        month:range?.month||query.get('yearMonth')||query.get('month')||'',
        teamId:range?.teamId??query.get('teamId')??'',siteId:query.get('siteId')||'',
        incomplete:!!range?.singleWorker||!!range?.end&&range.end!==range.month},window.location.origin);
    };
    const receive=(event:MessageEvent)=>{
      if(event.source!==active?.contentWindow||event.origin!==window.location.origin)return;
      if(event.data==='cy:ready')notify();
      if(event.data==='cy:close')close();
      const msg=event.data;
      if(open&&msg?.kind==='cy:open-ledger'&&msg.uid===uid&&typeof msg.key==='string'){
        const target=deskRoute(msg.key,msg.index);
        if(target){
          close();
          if(target!==pathname)navigate(target);
        }
      }
    };
    window.addEventListener('message',receive);
    notify();
    return ()=>window.removeEventListener('message',receive);
  },[created,allowed,open,uid,pathname,search,range,navigate]);
  if(!allowed)return null;
  return <>
    <button type="button" className="cy-ask-now" ref={trigger} aria-expanded={open} hidden={open}
      onClick={()=>{create(true);setOpen(true);}}>✦ AI에게 묻기</button>
    {created&&<aside className="cy-read-drawer" hidden={!open} aria-label="화면에서 업무 질문"
      onKeyDown={e=>{if(e.key==='Escape')close();}}>
      <div><strong>청연 업무 도우미</strong><button type="button" onClick={close}>닫기 ×</button></div>
      <iframe ref={frame} key={uid} title="운영 자료 조회 전용 도우미" src="/__cy-read-desk/"/>
    </aside>}
  </>;
}
