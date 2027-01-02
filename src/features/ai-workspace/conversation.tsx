import React,{useEffect,useRef,useState} from 'react';
import {ArrowRight,ChevronDown,History,Play,RotateCcw,Trash2,X} from 'lucide-react';
import {describeError,hubRequest} from './workHubModel';
import './conversation.css';

export type ChatPoint={
  id:string;version:string;created:number;expires:number;task:string;title:string;detail:string;parent?:string;
  state:'planned'|'waiting'|'checked'|'review'|'paused';mode:'read'|'review'|'question'|'analysis'|'comparison'
};
export type HistoryResult={items:ChatPoint[];snapshot:string};
export const findHistory=()=>hubRequest<HistoryResult>('history');
export const pointRequest=({id,version}:ChatPoint)=>({id,version});
export const resumeText='저장한 조건으로 다시 조회';
export type Recall={point:ChatPoint;edit?:string};
// Only the opt-out flag survives a refresh of this tab, never chat or ERP data.
const preference='cy.chat.disableMemory';
export function useMemoryChoice(){
  const [enabled,set]=useState(()=>{try{return sessionStorage.getItem(preference)!=='yes';}catch{return true;}});
  const toggle=()=>{
    try{if(enabled)sessionStorage.setItem(preference,'yes');else sessionStorage.removeItem(preference);}catch{/* Local state still applies. */}
    set(!enabled);
  };
  return {enabled,toggle};
}
const labels={planned:'조회 전',waiting:'조건 대기',checked:'조회 조건',review:'검토 업무',paused:'중단됨'};
const time=new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Seoul'});
const resumeWords=/^(?:(?:방금|아까|이전|마지막|직전|최근|하던|멈춘|중단한|중단된|멈췄던|중단했던|하다만|아까하던)(?:에|한)?)*(?:작업|업무|대화|요청|거|조건)?(?:을|를|으로|부터|하던)?(?:다시)?(?:재개|이어(?:서|하기)?|계속|다시조회|다시실행|다시비교)(?:하기|해|해줘|해줘요|해주세요|진행해줘|진행해주세요|실행해줘)?$/;
export function memoryIntent(value:string){
  const q=value.normalize('NFKC').replace(/\s+/g,'').replace(/[.!?~]+$/,'');
  if(/^(원래대로|그전조건으로|이전조건으로|직전조건으로|방금전조건으로)(?:돌려줘|보여줘|다시조회해줘|다시해줘|조회해줘)?$/.test(q))return {parent:true};
  if(resumeWords.test(q))return {paused:/중단|멈춘|하다만/.test(q)};
  const named=q.match(/^(?:아까|이전|앞서|좀전|방금|저번)(?:에|의|봤던|조회한|확인한|했던)*(외부지원|내부지원|노무내역서|지원내역|카드명세|견적서|공수분석|미수금|정산|일보|청구팀)(?:내역|업무|대화|작업|변경안|조회|누락|근거)?(?:에서|중에|중|은|는|을|를|도)?(.*)$/);
  if(!named)return;
  const [,topic,edit]=named;
  const tasks=topic==='카드명세'?['A19']:topic==='견적서'?['A23']:topic==='공수분석'?['A03']:topic==='미수금'?['A38']:topic==='정산'?['A07']:topic==='일보'?['A04','A15']:topic==='청구팀'?['A41']:['A44'];
  return {tasks,direction:/^(외부|내부)/.test(topic)?topic:undefined,
    edit:edit&&!resumeWords.test(edit)&&!/^(다시)?(보여줘|조회해줘|열어줘|해줘)$/.test(edit)?edit:undefined};
}
export function resolveMemory(value:string,items:ChatPoint[],current?:ChatPoint):Recall{
  const intent=memoryIntent(value);
  if(!intent)throw new Error('이어갈 업무를 알려주세요.');
  const selected=intent.parent?items.find(p=>p.id===current?.parent):
    intent?.tasks?items.find(p=>intent.tasks?.includes(p.task)&&(!intent.direction||p.detail.includes(intent.direction))):
    intent?.paused?items.find(p=>p.state==='paused')||items.find(p=>p.state==='planned'):items[0];
  if(intent?.edit&&selected&&['review','comparison','analysis'].includes(selected.mode))throw new Error('먼저 이전 대화에서 다시 연 다음 조건을 변경해 주세요.');
  if(!selected)throw new Error('이어갈 조건을 찾지 못했습니다. 이전 대화를 열어 업무를 선택해 주세요.');
  return {point:selected,edit:intent?.edit};
}

type Props={
  enabled:boolean;toggle:()=>void;busy:boolean;point?:ChatPoint;selected?:ChatPoint;select:(p?:ChatPoint)=>void;
  resume:(p:ChatPoint)=>void;previous:()=>void;invalidate:(ids:string[])=>void;
};
export function ConversationMenu({enabled,toggle,busy,point,selected,select,resume,previous,invalidate}:Props){
  const [open,setOpen]=useState(false);
  const [working,setWorking]=useState(false);
  const [history,setHistory]=useState<HistoryResult>();
  const [confirm,setConfirm]=useState('');
  const [error,setError]=useState('');
  const seq=useRef(0);
  const close=()=>{seq.current++;setOpen(false);setHistory(undefined);setError('');setWorking(false);setConfirm('');};
  useEffect(()=>{if(busy)close();},[busy]);
  useEffect(()=>()=>{seq.current++;},[]);
  const load=async(remove?:ChatPoint|'all')=>{
    if(working||busy)return;
    const request=++seq.current;
    setError('');setWorking(true);setConfirm('');setOpen(true);
    try{
      const result=remove?await hubRequest<HistoryResult>(remove==='all'?'clearChats':'forgetChat',
        remove==='all'?{snapshot:history?.snapshot}:pointRequest(remove)):await findHistory();
      if(request!==seq.current)return;
      if(remove)invalidate(remove==='all'?history?.items.map(p=>p.id)||[]:[remove.id]);
      setHistory(result);
    }catch(e){if(request===seq.current){setError(describeError(e));setHistory(undefined);}}
    finally{if(request===seq.current)setWorking(false);}
  };
  return <section className="cy-memory" aria-label="대화 기억">
    <div className="cy-memory-bar">
      <button type="button" aria-expanded={open} disabled={busy} onClick={()=>open?close():void load()}>
        <History aria-hidden size={17}/>이전 대화<ChevronDown size={14} aria-hidden/>
      </button>
      {point?.parent&&!selected&&<button type="button" disabled={busy} onClick={previous}><RotateCcw size={14} aria-hidden/>이전 조건</button>}
      <label title="이 탭의 이후 요청에 적용"><input type="checkbox" checked={enabled} disabled={busy} onChange={toggle}/>조건 기억</label>
    </div>
    {open&&<div className="cy-memory-list">
      <p>내 계정의 최근 12개 조건을 최대 7일간 보관합니다. 원문·사진·파일·승인은 제외하고, 재개할 때 최신 원장을 다시 확인합니다.</p>
      {working&&<span role="status">이전 대화 확인 중…</span>}
      {error&&<div role="alert">{error} <button type="button" onClick={()=>void load()}>다시 확인</button></div>}
      {!working&&history&&!history.items.length&&<span>기억한 대화가 없습니다.</span>}
      {history&&history.items.length>0&&<>
        <ol>{history.items.map(p=><li key={p.id}>
          <div><strong>{p.title}</strong><time>{time.format(new Date(p.created))}</time></div>
          <p><span data-state={p.state}>{labels[p.state]}</span>{p.detail}</p>
          <div>
            <button type="button" disabled={working||busy} onClick={()=>{close();resume(p);}}><Play size={13} aria-hidden/>
              {p.state==='paused'||p.state==='planned'?'업무 재개':p.mode==='question'?'질문 이어가기':p.mode==='review'?'검토 다시 열기':p.mode==='comparison'?'다시 비교':'다시 조회'}</button>
            {(p.mode==='read'||p.mode==='question')&&<button type="button" disabled={working||busy} onClick={()=>{close();select(p);}}>
              조건 바꿔 요청<ArrowRight size={13} aria-hidden/></button>}
            <button type="button" aria-label={p.title+' 기억 삭제'} disabled={working||busy} onClick={()=>setConfirm(p.id)}><Trash2 size={15} aria-hidden/></button>
          </div>
          {confirm===p.id&&<ConfirmErase cancel={()=>setConfirm('')} remove={()=>void load(p)}/>}
        </li>)}</ol>
        {confirm==='all'?<ConfirmErase all cancel={()=>setConfirm('')} remove={()=>void load('all')}/>:
          <button type="button" onClick={()=>setConfirm('all')} disabled={working||busy}>기억 전체 삭제</button>}
      </>}
    </div>}
    {!open&&(selected?<div className="cy-memory-base"><span>이 조건에서 변경할 내용만 입력하세요<br/>{selected.title} · {selected.detail}</span>
      <button type="button" aria-label="이전 조건 선택 해제" disabled={busy} onClick={()=>select()}><X size={16} aria-hidden/></button></div>:
      !enabled?<small>이 탭의 새 요청은 이전 대화 목록에 남기지 않습니다.</small>:
        point?<small>기억한 조건 · {point.detail}</small>:<small>업무 조건만 최대 7일간 기억합니다. 사진과 승인 정보는 제외합니다.</small>)}
  </section>;
}
function ConfirmErase({all,cancel,remove}:{all?:boolean;cancel:()=>void;remove:()=>void}){
  return <div className="cy-memory-confirm">
    <span>{all?'기억한 조건을 모두':'이 조건을'} 삭제할까요? 원장은 그대로 유지됩니다.</span>
    <button type="button" onClick={cancel}>취소</button><button type="button" onClick={remove}>삭제 확인</button>
  </div>;
}

type Paused={point?:ChatPoint;waiting?:boolean;message?:string};
export function usePause(){
  const [paused,setPaused]=useState<Paused>();
  const current=useRef<Promise<ChatPoint|undefined>>();
  const sequence=useRef(0);
  const reset=React.useCallback(()=>{
    sequence.current++;current.current=undefined;setPaused(undefined);
  },[]);
  const watch=React.useCallback((point:Promise<ChatPoint|undefined>)=>{current.current=point;},[]);
  useEffect(()=>()=>{sequence.current++;current.current=undefined;},[]);
  const pause=React.useCallback(()=>{
    const pending=current.current;
    if(!pending)return;
    const seq=++sequence.current;
    current.current=undefined;
    setPaused({waiting:true});
    void pending.then(async p=>{
      if(seq!==sequence.current)return;
      if(!p){setPaused({message:'확정된 조건이 없습니다. 요청을 다시 입력해 주세요.'});return;}
      const response=await hubRequest<{point:ChatPoint}>('pauseChat',pointRequest(p));
      if(seq===sequence.current)setPaused({point:response.point});
    }).catch(()=>{if(seq===sequence.current)setPaused({message:'이전 대화에서 최신 조건을 확인해 주세요.'});});
  },[]);
  return {watch,paused,pause,reset};
}
export function PausedWork({paused,resume,busy}:{paused:Paused;resume:(p:ChatPoint)=>void;busy:boolean}){
  const p=paused.point;
  return <div className="cy-memory-paused">
    <span role="status">{p?<><strong>{p.title}</strong><br/>{p.detail}</>:paused.waiting?'실행을 멈췄습니다. 재개할 조건을 확인하고 있습니다.':paused.message}</span>
    {p&&<button type="button" disabled={busy} onClick={()=>resume(p)}><Play size={15} aria-hidden/>중단한 업무 재개</button>}
  </div>;
}
