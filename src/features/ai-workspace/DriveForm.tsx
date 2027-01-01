import React,{ReactNode,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {Check,CheckCircle2,ChevronRight,ShieldCheck} from 'lucide-react';
import {driveLab,Fields,finishDrive,FormPath,here,idle,snapshot,subscribe,Trip} from './driveState';
import {checkVisible,verifyMenu} from './menuCommands';
import {describeError,hubRequest} from './workHubModel';
import './drive.css';

type Input=(values:Fields,update:(key:string,value:string)=>void)=>ReactNode;
type Props={path:FormPath;children:Input;afterSave?:()=>void};
type Review={before:Fields|null;fields:Fields;review:string};
const names:Fields={title:'제목',detail:'내용',category:'회사 구분',priority:'중요도',date:'마감일'};
const notes:Record<FormPath,string>={
  '/todo':'내 할 일로 등록하며 자동 실행과 알림은 꺼져 있습니다.',
  '/memos':'비공개 메모입니다. 승인 전에는 자동 저장하지 않습니다.',
  '/database/company-db':'회사명과 구분만 저장합니다. 계좌 등 다른 정보는 변경하지 않습니다.',
  '/manpower/team-management':'외부팀 소속 지원팀으로 기록합니다. 팀원·급여는 변경하지 않습니다.',
};
export const sameFields=(a:Fields|null,b:Fields|null):boolean=>a&&b?
  Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]):a===b;
export function DriveForm(props:Props){
  const trip=useSyncExternalStore(subscribe,snapshot,idle);
  if(!driveLab||trip?.path!==props.path||!trip.fields||!trip.ticket)return null;
  return createPortal(<Editor {...props} key={trip.id} trip={trip}/>,document.body);
}

// Use the destination's own fields with separate, non-autosaving state.
// The interactive draft is discarded on navigation, reload or account change.
function Editor({trip,path,afterSave,children}:Props&{trip:Trip}){
  const [values,setValues]=useState<Fields>({});
  const [ready,setReady]=useState(false);
  const [review,setReview]=useState<Review>();
  const [busy,setBusy]=useState('원본 메뉴 권한 확인 중…');
  const [error,setError]=useState('');
  const [done,setDone]=useState(false);
  const [failed,setFailed]=useState(false);
  const panel=useRef<HTMLDialogElement>(null);
  const body=useRef<HTMLElement>(null);
  useEffect(()=>{if(body.current)body.current.scrollTop=0;},[review,error,done]);
  const lock=useRef(false),live=useRef(false);
  const edit=trip.mode==='edit';
  const pick={path,mode:edit?'edit' as const:'add' as const};
  useEffect(()=>{
    const dialog=panel.current!;
    dialog.showModal();
    let cancelled=false;
    live.current=true;
    const leave=()=>{if(document.hidden)setReview(undefined);};
    document.addEventListener('visibilitychange',leave);
    void verifyMenu({path,mode:edit?'edit':'add'}).then(()=>{
      if(cancelled)return;
      if(!here(trip)||!trip.expires||Date.now()>=trip.expires)throw new Error('계획이 만료되거나 화면이 바뀌었습니다.');
      setValues(trip.fields!);setReady(true);
    }).catch(e=>{if(!cancelled){setError(describeError(e));setFailed(true);}})
      .finally(()=>{if(!cancelled)setBusy('');});
    return ()=>{cancelled=true;live.current=false;dialog.close();document.removeEventListener('visibilitychange',leave);};
  },[trip,path,edit]);
  const update=(key:string,value:string)=>{
    if(!lock.current&&!review&&Object.hasOwn(values,key))setValues(prev=>({...prev,[key]:value}));
  };
  const close=(back:boolean)=>{
    if(lock.current)return;
    if(!done)void hubRequest('driveCancel',{ticket:trip.ticket,path}).catch(()=>undefined);
    finishDrive(trip,back);
  };
  async function run(approve:boolean){
    if(!ready||failed||done||lock.current||!here(trip)||approve!==!!review)return;
    lock.current=true;
    setBusy(approve?'승인한 값 저장 후 원본 대조 중…':'변경 전후 확인 중…');setError('');
    try{
      checkVisible(pick);
      const fields=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.trim().normalize('NFKC')]));
      const request={ticket:trip.ticket,path,fields};
      if(!approve){
        const answer=await hubRequest<Review>('driveReview',request);
        if(!live.current||!here(trip))return;
        checkVisible(pick);
        if(!answer.review||!sameFields(fields,answer.fields)||!sameFields(trip.before||null,answer.before))
          throw new Error('입력한 값과 검토 내용이 일치하지 않습니다.');
        setValues(fields);setReview(answer);
      }else if(review&&sameFields(fields,review.fields)){
        const saved=await hubRequest<{verified:boolean;record:string}>('driveCommit',
          {...request,review:review.review,confirmed:true});
        if(!live.current)return;
        if(!saved.record||!saved.verified)throw new Error('저장한 값과 원본을 대조하지 못했습니다. 원본에서 확인하세요.');
        setDone(true);setReview(undefined);afterSave?.();
      }
    }catch(e){
      if(!live.current)return;
      const code=String((e as {code?:string}).code);
      setFailed(approve||/permission-denied|aborted|unauthenticated/.test(code));
      setReview(undefined);setError(describeError(e)+(approve?' 다시 등록하기 전에 원본을 확인해 주세요.':''));
    }finally{
      lock.current=false;
      if(live.current)setBusy('');
    }
  }
  const action=edit?'수정':'등록';
  return <dialog ref={panel} className="cy-drive-editor" aria-labelledby="cy-drive-heading" onCancel={e=>{e.preventDefault();close(false);}}>
    <header><span>Gemini · 가상 화면 조작</span><h2 id="cy-drive-heading">{trip.label} {done?'저장 완료':review?'최종 확인':edit?'수정안':'새 입력'}</h2>
      <ol>{['메뉴 이동','자동 입력','직접 승인','원본 대조'].map((label,i)=>{
        const index=done?4:review?2:1;
        return <li key={label} aria-current={index===i?'step':undefined}>{index>i?<Check size={14}/>:String(i+1)} {label}</li>;
      })}</ol>
    </header>
    <section className="cy-drive-body" ref={body}>
      {busy&&<p role="status">{busy}</p>}
      {error&&<p role="alert">{error}</p>}
      {done?<div role="status" className="cy-drive-done"><CheckCircle2 size={26}/><strong>{values.title}</strong>
        <p>{action} 후 원본에서 입력값이 일치하는 것을 확인했습니다.</p></div>:
        ready&&!failed&&<>
          <p>{notes[path]}</p>
          {edit&&<p>수정 대상 · <b>{trip.before?.title}</b></p>}
          {!review?<fieldset disabled={!!busy} className="cy-drive-input">{children(values,update)}</fieldset>:
            <dl>{Object.keys(names).filter(k=>Object.hasOwn(values,k)).map(k=>{
              const v=values[k];
              return <div key={k}>
              <dt>{k==='title'&&path.includes('company')?'회사명':k==='title'&&path.includes('team-')?'팀명':names[k]}</dt>
              <dd>{edit&&review.before?.[k]!==v&&<><del>{review.before?.[k]||'미지정'}</del><ChevronRight size={14}/></>}
              <b>{v||'미지정'}</b></dd></div>;
            })}</dl>}
          <p>{review?'지금 표시된 내용만 저장합니다.':'승인 전까지 저장되지 않습니다.'}</p>
        </>}
    </section>
    <footer>
      <button type="button" disabled={!!busy} onClick={()=>close(done||failed)}>{done||failed?'도우미로':'취소'}</button>
      {review&&<button type="button" disabled={!!busy} onClick={()=>setReview(undefined)}>다시 편집</button>}
      {done||failed?<button type="button" className="cy-drive-go" onClick={()=>close(false)}>원본 보기</button>:
        review?<button key="approve" type="button" className="cy-drive-go" disabled={!!busy} onClick={()=>void run(true)}><ShieldCheck size={16}/> 승인하고 저장</button>:
        <button key="review" type="button" className="cy-drive-go" disabled={!!busy||!ready||!values.title?.trim()} onClick={()=>void run(false)}>저장 전 검토 <ChevronRight size={16}/></button>}
    </footer>
  </dialog>;
}
