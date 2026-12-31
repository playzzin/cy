import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {areas,describeError,filterTasks,hubRequest,HubState,path,selectTasks,workspaceUrl} from './workHubModel';
import './screenTasks.css';

// Only the path selects candidates. No query parameters, form fields or selected rows are read.
export function ScreenTasks({pathname}:{pathname:string}){
  const [slot,setSlot]=useState<HTMLElement|null>(null);
  const [status,setStatus]=useState('');
  const [data,setData]=useState<HubState>();
  const [query,setQuery]=useState('');
  const trigger=useRef<HTMLButtonElement>(null);
  const dialog=useRef<HTMLDialogElement>(null),request=useRef(0);
  useEffect(()=>{
    setSlot(document.getElementById('cy-screen-tasks'));
    return ()=>{request.current++;};
  },[]);
  // Mobile Chrome can keep the layout viewport tall while the software keyboard covers it.
  useEffect(()=>{
    const viewport=window.visualViewport;
    if(!viewport||!slot)return;
    const fit=()=>{
      const panel=dialog.current;
      if(!panel||!panel.open||viewport.scale!==1)return;
      panel.style.setProperty('--visible-h',viewport.height+'px');
      panel.style.setProperty('--covered',Math.max(0,window.innerHeight-viewport.offsetTop-viewport.height)+'px');
      panel.toggleAttribute('data-short',viewport.height<460);
    };
    const panel=dialog.current;
    panel?.addEventListener('focusin',fit);
    viewport.addEventListener('resize',fit);
    viewport.addEventListener('scroll',fit);
    return ()=>{
      panel?.removeEventListener('focusin',fit);
      viewport.removeEventListener('resize',fit);
      viewport.removeEventListener('scroll',fit);
    };
  },[slot]);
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
  const items=data?.items||[];
  const choices=Object.prototype.hasOwnProperty.call(areas,page)?areas[page]:[];
  const related=selectTasks(items,choices);
  const own=selectTasks(items,Array.from(new Set([...(data?.pins||[]),...(data?.recent||[])])));
  const filtering=!!query.trim();
  const results=filtering?filterTasks(items,query,'',''):(related.length?related:own.length?own:items).slice(0,3);
  const open=async()=>{
    if(!dialog.current||dialog.current.open)return;
    dialog.current.showModal();
    const seq=++request.current;
    setQuery('');setData(undefined);setStatus('이 화면에서 가능한 업무를 확인하고 있습니다.');
    try{
      const next=await hubRequest('list');
      if(request.current!==seq)return;
      setData(next);setStatus(next.items.length?'':'현재 권한으로 추천할 업무가 없습니다.');
    }catch(e){if(request.current===seq)setStatus(describeError(e));}
  };
  const close=()=>dialog.current?.close();
  return <>
    {createPortal(<button ref={trigger} type="button" className="cy-task-trigger" title="AI 업무 도우미 (Alt+J)"
      aria-label="이 화면의 AI 업무" aria-haspopup="dialog" aria-keyshortcuts="Alt+J" onClick={()=>void open()}>AI</button>,slot)}
    {createPortal(<dialog ref={dialog} className="cy-task-dialog" aria-labelledby="cy-task-title"
      onClose={()=>{request.current++;setData(undefined);setQuery('');}}>
      <div className="cy-task-top"><strong id="cy-task-title">이 화면에서 할 수 있는 일</strong>
        <button aria-label="추천 업무 닫기" onClick={close}>닫기</button></div>
      <p>작업 중인 화면을 유지하고 새 탭에서 엽니다.</p>
      <input type="search" aria-label="이 화면에서 업무 찾기" placeholder="전체 업무 검색" value={query}
        maxLength={80} onChange={e=>setQuery(e.target.value)}/>
      {status?<p role="status">{status}</p>:<div className="cy-task-results">
        <p role="status">{filtering?'검색 결과 '+results.length+'개':related.length?'이 화면의 추천':own.length?'즐겨찾기와 최근 열람':'추천 업무'}</p>
        {results.map(item=><a key={item.id} target="_blank" rel="noopener noreferrer" href={path+'&task='+item.id} onClick={close}>
          <strong>{item.title} ↗</strong><span>{item.detail}</span>
        </a>)}
      </div>}
      <footer>
        <a href={path} target="_blank" rel="noopener noreferrer" onClick={close}>전체 업무 ↗</a>
        <a href={workspaceUrl+'inbox'} target="_blank" rel="noopener noreferrer" onClick={close}>
          내 작업함{data?' '+data.drafts.length:''} ↗
        </a>
      </footer>
    </dialog>,document.body)}
  </>;
}
