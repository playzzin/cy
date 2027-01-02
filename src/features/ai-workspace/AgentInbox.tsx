import React,{useCallback,useEffect,useRef,useState} from 'react';
import {hubRequest} from './workHubModel';
import {explainFailure} from './recovery';

type Rule={daily:boolean;duplicate:boolean;gap:boolean;hour:number};
const defaults={daily:true,duplicate:true,gap:true,hour:17};
type Inbox={restricted?:boolean;revision:string;enabled:boolean;due:boolean;boardAvailable:boolean;rule?:Rule;
  items:{count:number;basis:string;amount:number;id:string;read:boolean}[]};
export function AgentInbox(){
  const [box,show]=useState<Inbox>(),[error,fail]=useState(''),[saving,wait]=useState(false);
  const [draft,edit]=useState<Rule>(defaults);
  const turn=useRef(0),lock=useRef(false);
  const refresh=useCallback(async(reset=false)=>{
    if(document.hidden||lock.current)return;
    const n=++turn.current;
    try{
      const state=await hubRequest<Inbox>('agentWatch');
      if(n!==turn.current||document.hidden)return;
      if(!Array.isArray(state?.items))throw Error('작업함 조회를 확인해 주세요.');
      show(state);fail('');
      if(state.restricted||reset)edit(state.rule||defaults);
    }catch(e){if(n===turn.current){show(undefined);fail(explainFailure(e));}}
  },[]);
  useEffect(()=>{
    const sync=()=>{turn.current++;show(undefined);if(!document.hidden)void refresh(true);};
    void refresh(true);
    const timer=window.setInterval(()=>void refresh(),300000);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('cy-agent-menu-refresh',sync);
    return ()=>{turn.current++;clearInterval(timer);document.removeEventListener('visibilitychange',sync);window.removeEventListener('cy-agent-menu-refresh',sync);};
  },[refresh]);
  const apply=async(action:string,extra:object)=>{
    if(lock.current||!box||document.hidden)return;
    lock.current=true;wait(true);++turn.current;
    try{
      await hubRequest(action,{revision:box.revision,...extra});
      lock.current=false;await refresh(true);
    }catch(e){fail(explainFailure(e));show(undefined);}finally{lock.current=false;wait(false);}
  };
  const unread=box?.items.filter(i=>!i.read).length||0;
  return <details className="ap-examples">
    <summary>내 작업함 · {box?.enabled?'안 읽음 '+unread+'건':'알림 설정'}</summary>
    <p>이 화면을 보는 동안 매일 지정한 한국 시각부터 5분 간격으로 확인합니다. 원본별로 묶어 표시하며 외부 발송은 없습니다.</p>
    {error&&<p role="alert">{error}</p>}
    {box&&<div className="ap-prefs">
      {box.items.map(i=><article key={i.id}><b>{i.basis}</b><p>{i.count}건 {i.amount>0?i.amount.toLocaleString('ko-KR')+'원':''}</p>
        {i.read?'읽음':<button className="ap-btn" disabled={saving} type="button" onClick={()=>void apply('agentWatchRead',{id:i.id})}>읽음 표시</button>}
      </article>)}
      {box.restricted?<p>조회 권한이 변경되어 알림 확인을 멈췄습니다. 기존 알림을 중지할 수 있습니다.</p>:<>
      {box.enabled&&(!box.due?<p>다음 조회 시간 대기</p>:box.rule?.daily&&!box.boardAvailable?<p>오늘의 확정 배정이 없어 미제출 판단을 보류했습니다.</p>:!box.items.length?<p>확인한 항목에 이상 없음</p>:null)}
      <label>확인 시작 시각<select value={draft.hour} onChange={e=>edit({...draft,hour:Number(e.target.value)})}>{Array.from({length:24},(_,n)=><option key={n} value={n}>{n}시</option>)}</select></label>
      {([['daily','당일 미제출 일보'],['duplicate','이달 카드 중복 청구'],['gap','이달 카드 합계 차이']] as const).map(([key,label])=>
        <label key={key}><input type="checkbox" checked={draft[key]} onChange={e=>edit({...draft,[key]:e.target.checked})}/>{label}</label>)}
      <button type="button" className="ap-btn" disabled={saving} onClick={()=>void apply('agentWatchSet',{rule:draft,confirmed:true})}>{box.enabled?'조건 변경':'알림 신청'}</button>
      </>}
      {box.enabled&&<button type="button" className="ap-btn" disabled={saving} onClick={()=>void apply('agentWatchOff',{confirmed:true})}>알림 중지</button>}
    </div>}
    <button type="button" className="ap-btn" disabled={saving} onClick={()=>void refresh(true)}>작업함 새로고침</button>
  </details>;
}
