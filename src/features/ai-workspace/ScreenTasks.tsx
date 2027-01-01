import React,{lazy,Suspense,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowUpRight,Expand,Shrink,X} from 'lucide-react';
import './screenTasks.css';

const Assistant=lazy(()=>import('../../pages/report/AiWorkspacePage'));

function ScreenPanel({path,close}:{path:string;close:(target?:HTMLElement)=>void}){
  const panel=useRef<HTMLDialogElement>(null);
  const [wide,setWide]=useState(false);
  useEffect(()=>{
    const node=panel.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  return <dialog className={'cy-screen-panel'+(wide?' is-wide':'')} aria-label="현재 메뉴에서 AI 업무 처리" ref={panel}
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>e.stopPropagation()}>
    <div className="cy-screen-bar">
      <span><b>CY</b> 현재 메뉴에서 작업 중</span>
      <a href="/reports/ai-workspace" target="_blank" rel="noopener noreferrer" title="새 탭에서 도우미 열기" aria-label="새 탭에서 도우미 열기"><ArrowUpRight size={19}/></a>
      <button className="cy-screen-wide" type="button" aria-label={wide?'너비 줄이기':'너비 넓히기'} onClick={()=>setWide(!wide)}>
        {wide?<Shrink size={17}/>:<Expand size={17}/>}</button>
      <button type="button" onClick={()=>close()} aria-label="도우미 닫기"><X size={20}/></button>
    </div>
    <div className="cy-screen-content">
      <Suspense fallback={<p role="status">업무 도우미 준비 중…</p>}>
        <Assistant screen={{path,showSource:close}}/>
      </Suspense>
    </div>
  </dialog>;
}

export function ScreenTasks({pathname,enabledInPlace=false}:{pathname:string;enabledInPlace?:boolean}){
  const [slot,setSlot]=useState<HTMLElement|null>(null);
  const trigger=useRef<HTMLAnchorElement>(null);
  const inPlace=useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    const leave=()=>setOpen(false);
    window.addEventListener('cy-drive-going',leave);
    return ()=>window.removeEventListener('cy-drive-going',leave);
  },[]);
  const close=(target?:HTMLElement)=>{
    setOpen(false);
    if(!target)return;
    requestAnimationFrame(()=>{
      if(!target.isConnected||!document.getElementById('main-content')?.contains(target))return;
      target.scrollIntoView?.({block:'center',inline:'nearest'});
      if(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
        target.animate?.([{outline:'3px solid #00ad92',outlineOffset:'3px'},{outline:'3px solid transparent'}],{duration:2000});
      }
    });
  };
  useEffect(()=>{setSlot(document.getElementById('cy-screen-tasks'));},[]);
  const page=pathname.replace(/\/$/,'');
  const enabled=!!slot&&page!=='/reports/ai-workspace';
  useEffect(()=>{
    if(enabled&&enabledInPlace&&process.env.NODE_ENV==='development'&&process.env.REACT_APP_AGENT_LAB==='true'&&
      /^#cy-menu-(read|add|edit|output)$/.test(window.location.hash))setOpen(true);
  },[enabled,enabledInPlace]);
  useEffect(()=>{
    if(!enabled)return;
    const shortcut=(event:KeyboardEvent)=>{
      if(!event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.code!=='KeyJ'||
        event.repeat||event.defaultPrevented||event.isComposing||document.querySelector('dialog[open],[aria-modal="true"]')||
        (event.target instanceof HTMLElement&&event.target.closest('input,textarea,select,[contenteditable="true"],[role="textbox"]')))return;
      event.preventDefault();
      const target=inPlace.current||trigger.current;
      target?.focus();
      target?.click();
    };
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[enabled]);
  if(!enabled||!slot)return null;
  return <>
    {createPortal(enabledInPlace?
      <button className="cy-task-trigger" type="button" ref={inPlace} onClick={e=>{e.stopPropagation();setOpen(true);}}
        title="AI 업무 도우미 (Alt+J)" aria-label="AI 업무 도우미 열기" aria-haspopup="dialog" aria-expanded={open} aria-keyshortcuts="Alt+J">AI</button>:
      <a className="cy-task-trigger" href="/reports/ai-workspace" target="_blank" rel="noopener noreferrer"
        ref={trigger} title="AI 업무 도우미 (Alt+J)" aria-label="AI 업무 도우미 새 탭에서 열기" aria-keyshortcuts="Alt+J">AI</a>,slot)}
    {open&&enabledInPlace&&createPortal(<ScreenPanel path={page} close={close}/>,document.body)}
  </>;
}
