import React,{ReactNode,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {Check,CheckCircle2,ChevronRight,ShieldCheck} from 'lucide-react';
import {driveLab,Fields,finishDrive,FormPath,here,idle,snapshot,subscribe,Trip} from './driveState';
import {checkVisible,verifyMenu} from './menuCommands';
import {describeError,hubRequest} from './workHubModel';
import {explainFailure,Fault,Receipt,settleWrite} from './recovery';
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
  const [canUndo,setCanUndo]=useState(false);
  const [undoing,setUndoing]=useState(false);
  const [restored,setRestored]=useState(false);
  const [recovered,setRecovered]=useState(false);
  const [recheck,setRecheck]=useState(false);
  const [events,setEvents]=useState<string[]>([]);
  const [fault,setFault]=useState<Fault>('off');
  const training=driveLab&&new URL(trip.origin,window.location.origin).searchParams.get('recovery')==='1';
  const last=useRef<{review:Review;rollback:boolean}>();
  const panel=useRef<HTMLDialogElement>(null);
  const body=useRef<HTMLElement>(null);
  useEffect(()=>{if(body.current)body.current.scrollTop=0;},[review,error,done,undoing]);
  const lock=useRef(false),live=useRef(false);
  const generation=useRef(0);
  const edit=trip.mode==='edit';
  const pick={path,mode:edit?'edit' as const:'add' as const};
  useEffect(()=>{
    const dialog=panel.current!;
    dialog.showModal();
    let cancelled=false;
    live.current=true;
    const leave=()=>{if(document.hidden){generation.current++;setReview(undefined);setUndoing(false);}};
    document.addEventListener('visibilitychange',leave);
    void verifyMenu({path,mode:edit?'edit':'add'}).then(()=>{
      if(cancelled)return;
      if(!here(trip)||!trip.expires||Date.now()>=trip.expires)throw new Error('계획이 만료되거나 화면이 바뀌었습니다.');
      setValues(trip.fields!);setReady(true);
    }).catch(e=>{if(!cancelled){setError(describeError(e));setFailed(true);}})
      .finally(()=>{if(!cancelled)setBusy('');});
    return ()=>{cancelled=true;live.current=false;generation.current++;dialog.close();document.removeEventListener('visibilitychange',leave);};
  },[trip,path,edit]);
  const update=(key:string,value:string)=>{
    if(!lock.current&&!review&&Object.hasOwn(values,key))setValues(prev=>({...prev,[key]:value}));
  };
  const close=(back:boolean)=>{
    if(lock.current)return;
    if(!done&&!last.current)void hubRequest('driveCancel',{ticket:trip.ticket,path}).catch(()=>undefined);
    finishDrive(trip,back);
  };
  async function run(mode:'review'|'approve'|'undo'|'inspect'){
    if(!ready||lock.current||!here(trip))return;
    if(mode==='review'&&(review||last.current||failed))return;
    if(mode==='approve'&&(!review||!sameFields(values,review.fields)||last.current))return;
    if(mode==='undo'&&(!canUndo||!undoing||!last.current))return;
    if(mode==='inspect'&&(!last.current||!recheck))return;
    const epoch=generation.current;
    const current=()=>live.current&&here(trip)&&epoch===generation.current;
    const guard=()=>{
      if(!current())throw new Error('화면이 바뀌어 확인을 멈췄습니다.');
      checkVisible(pick);
    };
    lock.current=true;
    const reading=mode==='review';
    setBusy(reading?'변경 전후 확인 중…':mode==='undo'?'이전 값 복원 중…':mode==='inspect'?'저장된 원본만 확인 중…':'승인한 값 저장 중…');
    setError('');setEvents([]);setRecheck(false);
    try{
      guard();
      const fields=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.trim().normalize('NFKC')]));
      const request={ticket:trip.ticket,path,fields};
      if(reading){
        const answer=await hubRequest<Review>('driveReview',request);
        if(!current())return;
        checkVisible(pick);
        if(!answer.review||!sameFields(fields,answer.fields)||!sameFields(trip.before||null,answer.before))
          throw new Error('입력한 값과 검토 내용이 일치하지 않습니다.');
        setValues(fields);setReview(answer);
        return;
      }
      if(mode==='approve'&&review)last.current={review,rollback:false};
      if(mode==='undo'&&last.current)last.current={...last.current,rollback:true};
      const receipt=last.current!;
      const bound={...request,review:receipt.review.review};
      const proof={...bound,...(edit?{before:trip.before}:{})};
      const result=await settleWrite({
        rollback:receipt.rollback,inspectOnly:mode==='inspect',fault,check:guard,
        send:()=>hubRequest<{record:string;verified?:boolean}>(receipt.rollback?'driveUndo':'driveCommit',
          {...(receipt.rollback?proof:bound),confirmed:true}),
        inspect:()=>hubRequest<Receipt>('driveInspect',proof),
        notice:text=>{
          if(current()){
            setBusy(text);
            if(!text.startsWith('원본 대조 완료'))setEvents(rows=>[...rows,text]);
          }
        }
      });
      guard();
      setRestored(result.restored);setCanUndo(result.canUndo);setRecovered(result.recovered||mode==='inspect');
      setFailed(false);setDone(true);setReview(undefined);setUndoing(false);afterSave?.();
    }catch(e){
      if(!live.current||(!current()&&reading))return;
      const code=String((e as {code?:string}).code);
      const blocked=/permission-denied|aborted|unauthenticated|invalid-argument|failed-precondition/.test(code);
      setFailed(!reading||/permission-denied|aborted|unauthenticated/.test(code));
      setReview(undefined);setUndoing(false);setDone(false);
      const uncertain=!reading&&!!last.current&&!blocked;
      setRecheck(uncertain);
      setError(uncertain?'처리 여부를 확인하지 못했습니다. 연결이 돌아오면 ‘결과만 재확인’을 눌러 주세요. 다시 저장하지 않습니다.':explainFailure(e));
    }finally{
      lock.current=false;
      if(live.current)setBusy('');
    }
  }
  const action=restored?'되돌리기':edit?'수정':'등록';
  const comparing=undoing?values:review?.before;
  const display=undoing?trip.before!:values;
  const heading=recheck?'결과 확인 필요':failed?'처리 중단':undoing?'이전 값 확인':
    done?(restored?'복원 완료':'저장 완료'):last.current?'원본 대조 중':review?'최종 확인':edit?'수정안':'새 입력';
  return <dialog ref={panel} className="cy-drive-editor" aria-labelledby="cy-drive-heading" onCancel={e=>{e.preventDefault();close(false);}}>
    <header><span>Gemini · 가상 화면 조작</span><h2 id="cy-drive-heading">{trip.label} {heading}</h2>
      <ol>{['메뉴 이동','자동 입력','직접 승인','원본 대조'].map((label,i)=>{
        const index=done?4:last.current?3:review?2:1;
        return <li key={label} aria-current={index===i?'step':undefined}>{index>i?<Check size={14}/>:String(i+1)} {label}</li>;
      })}</ol>
    </header>
    <section className="cy-drive-body" ref={body}>
      {busy&&<p role="status">{busy}</p>}
      {error&&<p role="alert">{error}</p>}
      {!!events.length&&<ul className="cy-recover-events" aria-label="복구 내역">{events.map((text,i)=><li key={i}>{text}</li>)}</ul>}
      {done&&!undoing?<div role="status" className="cy-drive-done"><CheckCircle2 size={26}/><strong>{restored?trip.before?.title:values.title}</strong>
        <p>{action} 후 원본에서 입력값이 일치하는 것을 확인했습니다.</p>
        <small>{recovered?'복구 확인 완료 · ':''}저장 직후와 1.2초 뒤 원본 일치</small>
        {canUndo&&<button type="button" disabled={!!busy} onClick={()=>setUndoing(true)}>수정 전 값 확인</button>}</div>:
        ready&&!failed&&<>
          <p>{undoing?'기존 수정 항목만 되돌립니다. 이후 다른 변경이 있으면 중단합니다.':notes[path]}</p>
          {training&&!review&&!undoing&&<label className="cy-recovery-test">가상 장애 실습
            <select aria-label="가상 장애 실습" value={fault} disabled={!!busy} onChange={e=>setFault(e.target.value as Fault)}>
              <option value="off">정상 처리</option><option value="before">저장 요청 전 연결 끊김</option>
              <option value="response">저장 후 응답 누락</option><option value="check">원본 조회 한 번 실패</option>
              <option value="offline">저장 후 연결 끊김 · 수동 확인</option>
            </select></label>}
          {edit&&<p>수정 대상 · <b>{trip.before?.title}</b></p>}
          {!review&&!undoing?<fieldset disabled={!!busy} className="cy-drive-input">{children(values,update)}</fieldset>:
            <dl>{Object.keys(names).filter(k=>Object.hasOwn(display,k)).map(k=>{
              const v=display[k];
              return <div key={k}>
              <dt>{k==='title'&&path.includes('company')?'회사명':k==='title'&&path.includes('team-')?'팀명':names[k]}</dt>
              <dd>{edit&&comparing?.[k]!==v&&<><del>{comparing?.[k]||'미지정'}</del><ChevronRight size={14}/></>}
              <b>{v||'미지정'}</b></dd></div>;
            })}</dl>}
          <p>{undoing?'승인 시 오른쪽 값으로 복원합니다.':review?'지금 표시된 내용만 저장합니다.':'승인 전까지 저장되지 않습니다.'}</p>
        </>}
    </section>
    <footer>
      {undoing?<><button type="button" disabled={!!busy} onClick={()=>setUndoing(false)}>취소</button>
        <button type="button" className="cy-drive-go" disabled={!!busy} onClick={()=>void run('undo')}>승인하고 되돌리기</button></>:<>
      <button type="button" disabled={!!busy} onClick={()=>close(done||failed)}>{done||failed?'도우미로':'취소'}</button>
      {review&&<button type="button" disabled={!!busy} onClick={()=>setReview(undefined)}>다시 편집</button>}
      {recheck&&<button type="button" disabled={!!busy} onClick={()=>void run('inspect')}>결과만 재확인</button>}
      {done||failed?<button type="button" className="cy-drive-go" disabled={!!busy} onClick={()=>close(false)}>원본 보기</button>:
        review?<button key="approve" type="button" className="cy-drive-go" disabled={!!busy} onClick={()=>void run('approve')}><ShieldCheck size={16}/> 승인하고 저장</button>:
        <button key="review" type="button" className="cy-drive-go" disabled={!!busy||!ready||!values.title?.trim()} onClick={()=>void run('review')}>저장 전 검토 <ChevronRight size={16}/></button>}</>}
    </footer>
  </dialog>;
}
