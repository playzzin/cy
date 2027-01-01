import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import './screenTasks.css';

export function ScreenTasks({pathname}:{pathname:string}){
  const [slot,setSlot]=useState<HTMLElement|null>(null);
  const trigger=useRef<HTMLAnchorElement>(null);
  useEffect(()=>{setSlot(document.getElementById('cy-screen-tasks'));},[]);
  const page=pathname.replace(/\/$/,'');
  const enabled=!!slot&&page!=='/reports/ai-workspace';
  useEffect(()=>{
    if(!enabled)return;
    const shortcut=(event:KeyboardEvent)=>{
      if(!event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.code!=='KeyJ'||
        event.repeat||event.defaultPrevented||event.isComposing||document.querySelector('dialog[open],[aria-modal="true"]')||
        (event.target instanceof HTMLElement&&event.target.closest('input,textarea,select,[contenteditable="true"],[role="textbox"]')))return;
      event.preventDefault();
      trigger.current?.focus();
      trigger.current?.click();
    };
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[enabled]);
  if(!enabled||!slot)return null;
  return createPortal(<a className="cy-task-trigger" href="/reports/ai-workspace" target="_blank" rel="noopener noreferrer"
    ref={trigger} title="AI 업무 도우미 (Alt+J)" aria-label="AI 업무 도우미 새 탭에서 열기" aria-keyshortcuts="Alt+J">AI</a>,slot);
}
