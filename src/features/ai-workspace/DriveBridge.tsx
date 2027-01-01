import React,{useCallback,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {createPortal} from 'react-dom';
import {bindDrive,clearDrive,finishDrive,here,idle,snapshot,subscribe,Trip} from './driveState';
import {verifyMenu} from './menuCommands';
import './drive.css';
const SurfaceDrive=React.lazy(()=>import('./SurfaceDrive'));

// Only standard list searches are eligible. Never edit table cells, a draft,
// a submitted form or an existing filter, and never dispatch Enter or submit.
export function searchInputs(root:HTMLElement){
  return Array.from(root.querySelectorAll<HTMLInputElement>('input[type=search],input[placeholder*="검색"]'))
    .filter(e=>e.isConnected&&!e.disabled&&!e.readOnly&&['text','search'].includes(e.type)&&
      !e.closest('dialog,[aria-modal=true],[contenteditable],form,[hidden],[inert],[aria-hidden=true],table,[role=grid],.ai-workspace')&&
      e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).opacity!=='0');
}
export function fillSearch(root:HTMLElement,control:HTMLInputElement,text:string){
  if(!text||!searchInputs(root).includes(control)||control.value||
     (control.maxLength>0&&text.length>control.maxLength))throw new Error('현재 검색어를 비우고 다시 시도해 주세요.');
  const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;
  if(!set)throw new Error('이 화면에서는 검색어를 직접 입력해 주세요.');
  set.call(control,text);
  control.dispatchEvent(new Event('input',{bubbles:true}));
  control.scrollIntoView?.({block:'center'});
}
function SearchArrival({trip}:{trip:Trip}){
  const [notes,setNotes]=useState('메뉴 권한과 원본 화면을 확인하고 있습니다.');
  const [choices,setChoices]=useState<HTMLInputElement[]>([]);
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  const handled=useRef(false);
  const apply=useCallback(async (field:HTMLInputElement,live:()=>boolean=()=>true)=>{
    setBusy(true);
    try{
      await verifyMenu({path:trip.path,mode:'read'});
      const root=document.getElementById('main-content');
      if(!root||!live()||!here(trip))return;
      if(field.value!==trip.query)fillSearch(root,field,trip.query);
      handled.current=true;
      setChoices([]);
      await new Promise(resolve=>setTimeout(resolve,350));
      if(!live())return;
      setNotes(root.contains(field)&&field.value===trip.query?'검색어 입력을 확인했습니다. 결과는 원본 화면에서 확인하세요.':'입력값을 다시 확인해 주세요.');
    }catch(e){if(live())setNotes(e instanceof Error?e.message:'검색할 수 없습니다.');}
    finally{if(live())setBusy(false);}
  },[trip]);
  useEffect(()=>{
    let disposed=false;
    const present=()=>!disposed;
    const run=async()=>{
      setChoices([]);
      try{
        await verifyMenu({path:trip.path,mode:'read'});
        if(disposed||!here(trip))return;
        if(trip.mode==='open'){setNotes('원본 메뉴로 이동했습니다.');return;}
        for(let i=0;i<32;i++){
          await new Promise(resolve=>setTimeout(resolve,250));
          if(disposed||!here(trip))return;
          const root=document.getElementById('main-content');
          if(!root)continue;
          const found=searchInputs(root);
          if(!found.length)continue;
          if(found.length!==1){
            setNotes('검색창이 여러 개입니다. 입력할 곳을 선택해 주세요.');setChoices(found);return;
          }
          await apply(found[0],present);return;
        }
        setNotes('자동으로 입력할 수 있는 검색창이 보이지 않습니다. 원본에서 검색 조건을 확인하세요.');
      }catch(e){if(!disposed)setNotes(e instanceof Error?e.message:'원본을 다시 확인해 주세요.');}
    };
    const resume=()=>{if(!document.hidden&&!handled.current)setRevision(v=>v+1);};
    document.addEventListener('visibilitychange',resume);
    void run();
    return ()=>{disposed=true;document.removeEventListener('visibilitychange',resume);};
  },[trip,revision,apply]);
  return createPortal(<aside className="cy-drive-hint" aria-label="화면 직접 조작">
    <strong>{trip.label}</strong><p role="status">{notes}</p>
    {choices.map((field,i)=><button key={i} type="button" disabled={busy} onClick={()=>void apply(field)}>
      {i+1}. {field.placeholder||'검색창'}</button>)}
    <button type="button" onClick={()=>finishDrive(trip,true)}>도우미로</button>
    <button type="button" onClick={()=>finishDrive(trip)}>닫기</button>
  </aside>,document.body);
}
export function DriveBridge({owner}:{owner:string}){
  const navigate=useNavigate(),location=useLocation();
  const trip=useSyncExternalStore(subscribe,snapshot,idle);
  useLayoutEffect(()=>bindDrive({owner,go:(url,id)=>navigate(url,{state:id?{cyDrive:id}:null})},location.state?.cyDrive),[owner,navigate,location]);
  useEffect(()=>{
    window.addEventListener('cy-agent-role-change',clearDrive);
    window.addEventListener('pagehide',clearDrive);
    return ()=>{window.removeEventListener('cy-agent-role-change',clearDrive);window.removeEventListener('pagehide',clearDrive);};
  },[]);
  if(!trip||trip.owner!==owner||trip.fields)return null;
  if(trip.surface)return <React.Suspense fallback={null}><SurfaceDrive key={trip.id} trip={trip}/></React.Suspense>;
  return <SearchArrival key={trip.id} trip={trip}/>;
}
