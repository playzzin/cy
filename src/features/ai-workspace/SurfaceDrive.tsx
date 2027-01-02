import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft,CheckCircle2,ChevronDown,ChevronUp,Loader2,ShieldCheck,X} from 'lucide-react';
import {checkVisible,verifyMenu} from './menuCommands';
import {finishDrive,here,Trip} from './driveState';
import {hubRequest} from './workHubModel';
import {editors,Entry,openControl,proofHash,stage} from './surfaceControls';
import './surfaceDrive.css';

type Draft=ReturnType<typeof stage>;
type Review={proof:string;review:string;fields:Entry[]};
type Bound=Review&{match:string;path:string;ticket?:string};
type Phase='scan'|'draft'|'review'|'authorizing'|'sent'|'verified'|'paused';
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
const issue=(e:unknown)=>e instanceof Error?e.message:'화면과 입력값을 다시 확인해 주세요.';
const advice='열려 있는 원본에서 입력 양식과 저장 버튼 한 개를 확인하지 못했습니다. 등록 또는 수정 양식을 직접 열고 다시 찾아보세요.';
const base=(t:Trip)=>({ticket:t.ticket,path:t.path});
const request=(t:Trip)=>({path:t.path,mode:t.mode==='edit'?'edit' as const:'add' as const});

export default function SurfaceDrive({trip}:{trip:Trip}){
  const [phase,change]=useState<Phase>('scan');
  const [message,note]=useState('메뉴 권한과 현재 양식을 확인하고 있습니다.');
  const [compact,fold]=useState(false);
  const [fields,fill]=useState<Entry[]>([]);
  const [failure,fail]=useState('');
  const [revision,retry]=useState(0);
  const state=useRef<{draft:Draft;match:string;review?:Review;unlock:()=>void}>();
  const delivery=useRef<Bound>();
  const releaseReview=()=>{
    const item=state.current;
    if(!sent.current&&item?.review){
      const {review}=item.review;
      item.review=undefined;
      return hubRequest('surfaceReset',{...base(trip),match:item.match,review});
    }
  };
  const epoch=useRef(0),lock=useRef(false),sent=useRef(false),opened=useRef(false);
  const check=(n:number)=>{
    if(n!==epoch.current||!here(trip)||Date.now()>=(trip.expires||0))throw Error('작업 시간이나 화면이 바뀌었습니다. 새로 요청하세요.');
    checkVisible(request(trip));
  };
  useEffect(()=>{
    const n=++epoch.current;
    const live=()=>check(n);
    const pause=(reason:string)=>{
      if(epoch.current!==n||sent.current)return;
      ++epoch.current;
      void releaseReview()?.catch(()=>undefined);
      state.current?.unlock();state.current?.draft.cancel();state.current=undefined;
      lock.current=false;change('paused');fail(reason);fill([]);note('입력 중단 · 저장 요청 없음');fold(false);
    };
    const hide=()=>{if(document.hidden)pause('다른 탭으로 이동해 검토를 취소했습니다.');};
    const recheck=()=>{try{live();}catch(e){pause(issue(e));}};
    const init=async()=>{
      try{
        await verifyMenu(request(trip));live();
        if(revision && opened.current && trip.mode==='edit' && trip.path==='/materials/master'){
          opened.current=false;
          note('최신 자재 목록을 읽고 변경 전 값을 다시 확인합니다.');
          window.dispatchEvent(new Event('cy-agent-reload-material'));
          await delay(100);live();
        }
        let found=editors(trip,opened.current);
        for(let i=0;!found.length&&i<36;i++){
          live();
          if(!opened.current){
            const open=openControl(trip);
            if(open&&!open.dataset.cyWait){
              if(open.dataset.cyManual)throw Error('먼저 원본에서 '+open.dataset.cyManual+' 항목을 준비한 뒤 다시 찾아 주세요.');
              opened.current=true;open.click();
              note('원본 양식을 열었습니다. 화면의 입력 항목을 확인합니다.');
            }
          }
          await delay(210);live();found=editors(trip,opened.current);
        }
        if(found.length!==1)throw Error(found.length?'양식이 여러 개입니다. 한 개만 열어 주세요.':advice);
        const editor=found[0];
        const {root}=editor;
        const missing=root.matches('[data-cy-manual]')?root:root.querySelector<HTMLElement>('[data-cy-manual]');
        if(missing){
          missing.scrollIntoView?.({block:'center'});
          throw Error('원본에서 '+missing.dataset.cyManual+' 항목을 먼저 확인하고 채운 뒤 ‘양식 다시 찾기’를 눌러 주세요.');
        }
        const stop=(e:Event)=>{e.preventDefault();e.stopImmediatePropagation();};
        const blocked=['click','keydown','beforeinput','submit','paste','drop','pointerdown','input','change','blur','focusout'];
        const release=()=>{
          for(const name of blocked)root.removeEventListener(name,stop,true);
          root.removeAttribute('data-cy-locked');
        };
        const labels=editor.fields.map(f=>f.label);
        const scope=root.dataset.cyScope;
        const scopeHash=scope?await proofHash(scope):'';
        live();
        note('Gemini가 '+labels.length+'개 항목에서 요청한 입력 위치를 찾고 있습니다.');
        const answer=await hubRequest<{match:string;fields:Entry[]}>('surfaceMatch',{
          ...base(trip),surface:trip.surface,labels,...(scopeHash?{scopeHash}:{}),...(trip.mode==='edit'&&editor.key?{record:editor.key}:{})});
        live();
        const next=editors(trip,opened.current);
        const expected=trip.surface!.slots.filter((_,index)=>index!==trip.surface!.target);
        if(!answer.match||root.dataset.cyScope!==scope||next.length!==1||next[0].root!==root||next[0].submit!==editor.submit||next[0].key!==editor.key||
          JSON.stringify(expected.sort())!==JSON.stringify(answer.fields.map(f=>f.value).sort()))throw Error('입력할 값이나 화면이 바뀌었습니다.');
        const required=next[0].fields.filter(f=>f.el.required&&!f.el.value&&!answer.fields.some(a=>a.label===f.label));
        if(required.length)throw Error('필수 항목인 '+required.map(f=>f.label).join(', ')+'을 원본에 입력한 뒤 다시 찾아 주세요.');
        const draft=stage(next[0],trip,answer.fields);
        state.current={draft,match:answer.match,unlock:release};
        for(const name of blocked)root.addEventListener(name,stop,true);
        root.dataset.cyLocked='true';
        draft.values[0].el.scrollIntoView?.({block:'center'});
        fill(answer.fields);change('draft');note('원본에 입력한 미리보기입니다. 아래에서 값을 고칠 수 있습니다.');
      }catch(e){pause(issue(e));}
    };
    const timer=window.setTimeout(()=>void init(),0);
    const timeout=window.setTimeout(()=>pause('입력 시간이 만료됐습니다. 새로 요청하세요.'),Math.max(0,(trip.expires||0)-Date.now()));
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('cy-agent-menu-refresh',recheck);
    return ()=>{
      ++epoch.current;
      window.clearTimeout(timer);window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange',hide);
      window.removeEventListener('cy-agent-menu-refresh',recheck);
      void releaseReview()?.catch(()=>undefined);
      state.current?.unlock();state.current?.draft.cancel();state.current=undefined;
    };
  },[trip,revision]);
  const close=(back:boolean)=>{
    if(lock.current)return;
    if(!sent.current)void hubRequest('surfaceCancel',base(trip)).catch(()=>undefined);
    state.current?.unlock();state.current?.draft.cancel();state.current=undefined;finishDrive(trip,back);
  };
  async function revise(){
    if(lock.current||!state.current?.review)return;
    const n=epoch.current;
    lock.current=true;change('authorizing');
    try{
      await releaseReview();
      check(n);change('draft');note('값을 고친 뒤 다시 검토해 주세요.');
    }catch(e){
      if(epoch.current===n){
        state.current?.unlock();state.current?.draft.cancel();state.current=undefined;
        change('paused');fail(issue(e));note('이전 검토를 해제하지 못했습니다. 원본을 다시 확인하세요.');
      }
    }finally{lock.current=false;}
  }
  async function verifyResult(n:number,delays:number[]){
    for(const ms of delays){
      await delay(ms);check(n);
      const outcome=await hubRequest<{state:string}>('surfaceCheck',delivery.current!);
      check(n);
      if(outcome.state==='matched'){
        change('verified');note('저장 완료 · 원본을 다시 읽고 승인한 값이 모두 일치하는지 확인했습니다.');return;
      }
    }
    change('sent');note('저장 요청을 전달했습니다. 원본의 처리 결과를 확인하세요. 자동으로 재시도하지 않습니다.');
  }
  async function recheck(){
    if(lock.current||!delivery.current)return;
    const n=epoch.current;
    lock.current=true;fail('');change('authorizing');note('다시 저장하지 않고 원본만 조회합니다.');
    try{await verifyResult(n,[0]);}
    catch(e){if(epoch.current===n){change('sent');fail(issue(e));note('저장 결과를 확인할 수 없습니다.');}}
    finally{lock.current=false;}
  }
  async function apply(){
    const item=state.current;
    if(!item||sent.current||lock.current)return;
    const {draft,match,review}=item;
    const n=epoch.current,guard=()=>check(n);
    lock.current=true;fail('');change('authorizing');
    try{
      guard();
      const changes=fields.map(f=>({...f,value:f.value.normalize('NFKC').trim()}));
      if(!review)draft.preview(changes);
      const proof=await draft.proof();
      guard();
      const input={...base(trip),match,proof,fields:changes};
      if(!review){
        note('입력한 값과 원본을 대조하고 있습니다.');
        const result=await hubRequest<{review:string}>('surfaceReview',input);
        guard();
        if(!result.review||proof!==await draft.proof())throw Error('검토 중 원본이 달라졌습니다.');
        guard();item.review={proof,fields:changes,review:result.review};
        fill(changes);change('review');note('변경 전후를 확인하세요. 승인하면 원본의 저장 버튼을 한 번 누릅니다.');
        return;
      }
      if(proof!==review.proof||JSON.stringify(changes)!==JSON.stringify(review.fields))throw Error('검토 이후 입력이 달라졌습니다.');
      note('최종 권한과 화면을 확인합니다.');
      const bound={...input,review:review.review};
      const permit=await hubRequest<{approved:boolean;review:string;verify:boolean}>('surfaceApprove',{...bound,confirmed:true});
      guard();
      if(!permit.approved||permit.review!==review.review||proof!==await draft.proof())throw Error('승인한 원본과 화면이 일치하지 않습니다.');
      guard();item.unlock();sent.current=true;
      draft.commit(guard);
      note('원본에 저장을 요청했습니다. 결과를 확인합니다.');
      if(permit.verify)delivery.current=bound;
      await verifyResult(n,permit.verify?[400,850,1600,2700,3700]:[]);
    }catch(e){
      if(epoch.current!==n)return;
      if(sent.current){change('sent');note('저장 완료를 확인하지 못했습니다. 원본을 확인하세요.');}
      else if(review||String((e as {code?:string})?.code||'').split('/').pop()==='aborted'){
        item.unlock();draft.cancel();state.current=undefined;fill([]);change('paused');
        note(trip.mode==='edit'&&trip.path==='/materials/master'
          ?'저장을 중단했습니다. 양식 다시 찾기를 누르면 최신 자재를 불러옵니다.'
          :'저장 요청을 중단했습니다. 원본을 다시 확인하세요.');
      }
      else {change('draft');note('입력값을 확인한 뒤 다시 검토하세요.');}
      fail(issue(e));
    }finally{lock.current=false;}
  }
  const waiting=phase==='authorizing',progress=phase==='scan'||waiting;
  const finished=phase==='verified'||phase==='sent';
  return createPortal(<aside aria-label="원본 화면 직접 조작" className="cy-surface" data-phase={phase}>
    <header><strong>{trip.label} · {trip.mode==='edit'?'수정':'등록'}</strong>
      <button type="button" aria-label={compact?'펼치기':'접기'} onClick={()=>fold(!compact)}>{compact?<ChevronUp/>:<ChevronDown/>}</button>
      <button type="button" aria-label="닫기" onClick={()=>close(false)} disabled={waiting}><X/></button></header>
    {!compact&&<>
      <div className="cy-sur-body">
        <small>가상 DEV · {trip.model}</small>
        <p role="status">{progress?<Loader2 className="cy-sur-spin"/>:phase==='verified'?<CheckCircle2/>:<ShieldCheck/>}{message}</p>
        {trip.surface!.target>=0&&<p>수정 대상 · {trip.surface!.slots[trip.surface!.target]}</p>}
        {state.current?.draft.summary&&<p>원본 선택 · {state.current.draft.summary}</p>}
        {fields.map((f,i)=><label key={f.label}>{f.label}
          {phase==='draft'?<input value={f.value} maxLength={180} onChange={e=>fill(fields.map((v,k)=>i===k?{...v,value:e.target.value}:v))}/>:
          <span>{!finished&&<>{state.current?.draft.values[i]?.beforeLabel||'비어 있음'} → </>}<b>{state.current?.draft.values[i]?.el.dataset.cyMoney?state.current.draft.values[i].after+'원':f.value}</b></span>}</label>)}
        {phase==='review'&&<small>목록 외 항목은 원본에 표시된 설정과 기본값을 그대로 사용합니다.</small>}
        {failure&&<p role="alert">{failure}</p>}
      </div>
      <footer>
        <button type="button" disabled={waiting} onClick={()=>close(true)}><ArrowLeft/>도우미로</button>
        {phase==='review'&&<button type="button" onClick={()=>void revise()}>다시 편집</button>}
        {phase==='sent'&&delivery.current&&<button type="button" onClick={()=>void recheck()}>결과만 재확인</button>}
        {phase==='paused'&&<button type="button" onClick={()=>{fail('');change('scan');note('원본 양식을 다시 확인합니다.');retry(v=>v+1);}}>양식 다시 찾기</button>}
        {!finished&&phase!=='paused'&&<button type="button" disabled={waiting} onClick={()=>close(false)}>취소</button>}
        {(phase==='draft'||phase==='review')&&<button type="button" className="cy-sur-primary" onClick={()=>void apply()}>{phase==='review'?'승인하고 저장':'저장 전 검토'}</button>}
        {finished&&<button type="button" onClick={()=>close(false)}>원본 보기</button>}
      </footer>
    </>}
  </aside>,document.body);
}
