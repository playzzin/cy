import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,CalendarClock,Check,ChevronRight,Clock3,FileCheck2,Inbox,RefreshCw,ScanSearch,ShieldCheck} from 'lucide-react';
import {api,choices,Conditions,Desk,first,kst,nameOf,Parse,Plan,Preview,timed,Trigger,when} from './routineModel';
import {BoardSummary,ReportDetail,Scorecard} from './RoutineReport';
import './dailyRoutine.css';

const tabs=[['setup','점검 설정',CalendarClock],['desk','내 작업함',Inbox],['score','규칙 평가',ScanSearch]] as const;
type Tab=typeof tabs[number][0];
const example='평일 오전 8시에 전체 팀 미제출 일보 안내문 준비해 줘';
const errorText=(e:unknown)=>e instanceof Error?e.message:'작업함을 다시 확인해 주세요.';

export function DailyRoutine({close,initial=''}:{close:()=>void;initial?:string}){
  const [tab,setTab]=useState<Tab>('setup'),[desk,setDesk]=useState<Desk>();
  const [command,setCommand]=useState(initial),[hint,setHint]=useState('');
  const [value,setValue]=useState<Conditions>(first),[proof,setProof]=useState<Preview>();
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[note,setNote]=useState('');
  const [selected,select]=useState(''),[deleting,askDelete]=useState<Plan>();
  const lock=useRef(false),live=useRef(true),section=useRef<HTMLElement>(null);
  const active=desk?.plans.filter(p=>p.active).length||0;
  const go=(t:Tab)=>{
    setTab(t);setError('');setNote('');askDelete(undefined);setProof(undefined);
    section.current?.scrollIntoView?.({block:'start'});
  };
  const run=useCallback(async(label:string,work:()=>Promise<void>)=>{
    if(lock.current)return;
    lock.current=true;setBusy(label);setError('');setNote('');
    try{await work();}
    catch(e){
      if(live.current){
        if(/권한|계정|소속|시범 운영|로그인/.test(errorText(e))){setDesk(undefined);setProof(undefined);}
        setError(errorText(e));
      }
    }
    finally{lock.current=false;if(live.current)setBusy('');}
  },[]);
  const load=async()=>{
    const next=await api<Desk>('list');
    if(live.current)setDesk(next);
    return next;
  };
  useEffect(()=>{
    let valid=true;live.current=true;
    const init=async()=>{
      try{
        const d=await api<Desk>('list');
        if(!valid)return;
        if(initial){
          const result=await api<Parse>('parse',{question:initial});
          if(!valid)return;
          if(result.value){setValue(result.value);setCommand('');}
          setHint(result.question||'요청에서 찾은 조건입니다. 실행 전에 확인하세요.');
        }
        setDesk(d);
      }catch(e){if(valid)setError(errorText(e));}
    };
    void init();
    return ()=>{valid=false;live.current=false;};
  },[initial]);
  const refresh=()=>run('작업함 확인 중',async()=>{askDelete(undefined);setProof(undefined);await load();});
  const change=(next:Conditions)=>{setProof(undefined);setHint('');setError('');setNote('');setValue(next);};
  const parse=()=>run('조건 확인 중',async()=>{
    setProof(undefined);
    const result=await api<Parse>('parse',{question:command});
    if(result.value){change(result.value);setCommand('');}
    setHint(result.question||'조건을 채웠습니다. 실행 전에 검토하세요.');
  });
  const preview=()=>run('전날 배정표와 일보 대조 중',async()=>{
    setProof(undefined);
    const p=await api<Preview>('preview',{conditions:value});
    setProof(p);
  });
  const review=useRef<HTMLElement>(null);
  useEffect(()=>{if(proof){review.current?.focus({preventScroll:true});review.current?.scrollIntoView?.({block:'nearest'});}},[proof]);
  const confirm=()=>run('내 작업함 확인 중',async()=>{
    if(!proof)return;
    const answer=await api<{resultId?:string;planId?:string;reused:boolean}>('confirm',{id:proof.id,confirmed:true});
    setProof(undefined);select(answer.resultId||'');go('desk');
    setNote(answer.reused?'이미 처리한 조건입니다. 기존 기록을 확인하세요.':answer.resultId?'내 작업함에 결과를 저장했습니다.':'반복 점검을 예약했습니다.');
    await load();
  });
  const manage=(plan:Plan,remove=false)=>run('예약 변경 중',async()=>{
    await api(remove?'remove':'pause',{id:plan.id,version:plan.version,...(remove?{confirmed:true}:{})});
    askDelete(undefined);await load();setNote(remove?'예약만 삭제했습니다. 저장된 결과는 유지됩니다.':'예약을 중지했습니다.');
  });
  const frozen=!!busy,once=value.trigger==='once',needsTime=timed(value.trigger);
  const unresolved=!!command.trim();
  return <section ref={section} className="dr" aria-label="미제출 일보 반복 점검" aria-busy={frozen}>
    <div className="dr-between dr-top">
      <button disabled={frozen} onClick={close}><ArrowLeft size={15}/>AI 업무 도우미</button>
      <span><ShieldCheck size={15}/>가상 자료 전용</span>
    </div>
    <header className="dr-header">
      <div><span>일보 · 현장</span><h1>미제출 일보 반복 점검</h1>
        <p>전날 확정 배정과 일보를 대조해 누락된 현장과 팀별 안내문을 준비합니다.</p></div>
      <div className="dr-badge"><Clock3 size={17}/>{desk?'예약 중 '+active+'건':'불러오는 중'}</div>
    </header>
    <div className="dr-start">
      <nav aria-label="반복 업무 메뉴">{tabs.map(([id,title,Icon])=>
        <button key={id} aria-pressed={tab===id} disabled={frozen} onClick={()=>{go(id);if(id==='desk')void refresh();}}>
          <Icon size={17}/>{title}</button>)}</nav>
      {busy&&<p role="status" className="dr-info">{busy}…</p>}
      {error&&<div role="alert" className="dr-caution">{error} <button onClick={refresh} disabled={frozen}>새로고침</button></div>}
      {note&&<p role="status" className="dr-notice"><Check size={17}/>{note}</p>}
    </div>
    {!desk&&!error&&<p role="status">점검 권한과 회사를 확인하고 있습니다.</p>}
    {desk&&tab==='setup'&&<div className="dr-columns">
      <section className="dr-panel">
        <h2>어떻게 확인할까요?</h2>
        <form className="dr-prompt" onSubmit={e=>{e.preventDefault();if(!frozen&&unresolved)void parse();}}>
          <textarea aria-label="반복 업무 요청" rows={2} placeholder="평일 8시 전체 팀 미제출 일보 확인" maxLength={200} value={command} disabled={frozen}
            onChange={e=>{setCommand(e.target.value);setProof(undefined);setHint('');}}/>
          <button type="submit" disabled={frozen||!unresolved}>조건 채우기</button>
        </form>
        <button className="dr-example" disabled={frozen} onClick={()=>{setProof(undefined);setCommand(unresolved?'':example);setHint('');}}>
          {unresolved?'요청 지우고 직접 설정':'예시 요청 불러오기'}</button>
        {hint&&<p className="dr-info" role="status">{hint}</p>}
        <label className="dr-label">대상 팀 · {desk.company}
          <select disabled={frozen} value={value.teamId} onChange={e=>change({...value,teamId:e.target.value})}>
            <option value="all">전체 팀</option>{desk.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <fieldset disabled={frozen}><legend>실행 주기</legend><div className="dr-options">{(Object.keys(choices) as Trigger[]).map(t=>
          <button key={t} aria-pressed={value.trigger===t} onClick={()=>change({...value,trigger:t,time:timed(t)?value.time||'08:00':''})}>{choices[t]}</button>)}</div>
        </fieldset>
        {needsTime?<label className="dr-time">실행 시각 · 한국 시간<input aria-label="실행 시각" type="time" value={value.time}
          onChange={e=>change({...value,time:e.target.value})} disabled={frozen}/></label>:
          <p className="dr-dim">{once?'현재 기준으로 한 번만 확인합니다.':'약 1분마다 전날 자료를 확인해 대조 결과가 바뀔 때만 기록합니다.'}</p>}
        {value.trigger==='weekday'&&<p className="dr-dim">월요일부터 금요일까지 실행합니다. 공휴일도 포함합니다.</p>}
        {!once&&!desk.enabled&&<p className="dr-caution">자동 실행이 중지되어 있습니다.</p>}
        <label className="dr-check"><input type="checkbox" disabled={frozen} checked={value.draft} onChange={e=>change({...value,draft:e.target.checked})}/>
          미제출 팀별 안내문 초안 포함</label>
        <button className="dr-main dr-wide" disabled={frozen||unresolved||(!once&&!desk.enabled)||(needsTime&&!value.time)} onClick={preview}>
          {once?'점검 결과 미리보기':'예약 내용 미리보기'}<ArrowRight size={17}/></button>
      </section>
      <section ref={review} tabIndex={-1} className="dr-panel dr-preview" aria-label="검토 후 확인">
        <small className="dr-eyebrow">{proof?'확인 전 · 미저장':'실행 계획'}</small>
        <h2>{nameOf(desk,value.teamId)} · {when(value)}</h2>
        {proof?<>{!once&&<p>첫 확인 <b>{kst(proof.due)}</b></p>}<p>대상일 <b>{proof.target}</b></p>
          {!once&&<p className="dr-info">아래는 {proof.example.date} 기준 예시입니다. 실행 시점에 다시 조회합니다.</p>}
          <BoardSummary report={proof.example}/>
          {!!proof.example.messages.length&&<details><summary>팀별 초안 {proof.example.messages.length}개 보기</summary>
            {proof.example.messages.map(m=><p key={m.id}>{m.text}</p>)}</details>}
          <p className="dr-dim">내 작업함에만 저장합니다. 자동 발송은 하지 않습니다.</p>
          <p className="dr-dim">확인 기한 {kst(proof.expires)}</p>
          <button className="dr-main dr-wide" disabled={frozen} onClick={confirm}>
            <Check size={16}/>{once?'확인하고 작업함에 저장':'이 조건으로 예약 저장'}</button>
        </>:<><div className="dr-path">
          <div><CalendarClock/><p><b>전날 배정표 확인</b>휴무·취소·중복 배정을 제외합니다.</p></div>
          <div><FileCheck2/><p><b>현장과 담당팀 대조</b>현장 이름이 같아도 등록된 ID로 구분합니다.</p></div>
          <div><Inbox/><p><b>내 작업함에 결과 보관</b>{value.draft?'미제출 후보가 있는 팀만 초안을 만듭니다.':'비교 결과만 저장합니다.'}</p></div>
        </div><p className="dr-safe"><ShieldCheck size={17}/>원장 수정이나 메시지 발송은 하지 않습니다.</p></>}
      </section>
    </div>}
    {desk&&tab==='desk'&&<>
      <section className="dr-panel"><div className="dr-between"><h2>반복 예약 {desk.plans.length}건</h2>
        <button disabled={frozen} onClick={refresh}><RefreshCw size={14}/>새로고침</button></div>
        {!desk.plans.length&&<p className="dr-dim">저장한 예약이 없습니다.</p>}
        {desk.plans.map(p=><div className="dr-item" key={p.id}>
          <div className="dr-between"><b>{nameOf(desk,p.c.teamId)} · {when(p.c)}</b>
            <span className="dr-tag">{p.active&&desk.enabled?'예약 중':'중지됨'}</span></div>
          <p>{p.c.draft?'안내문 포함':'요약만'}{p.active&&desk.enabled?' · 다음 확인 '+kst(p.next):''}</p>
          {p.last&&<p>최근 실행 {kst(p.last)}</p>}{p.reason&&<p>{p.reason}</p>}
          <div className="dr-line">
            {p.active?<button disabled={frozen} onClick={()=>manage(p)}>예약 중지</button>:
              <button disabled={frozen} onClick={()=>{go('setup');change(p.c);setCommand('');}}>다시 설정</button>}
            <button disabled={frozen} onClick={()=>askDelete(p)}>예약 삭제</button></div>
          {deleting?.id===p.id&&<div className="dr-caution">저장된 결과를 유지하고 예약만 삭제할까요?
            <div className="dr-line"><button disabled={frozen} onClick={()=>askDelete(undefined)}>취소</button>
              <button disabled={frozen} onClick={()=>manage(p,true)}>예약 삭제 확인</button></div></div>}
        </div>)}
      </section>
      <section className="dr-panel"><h2>내 점검 결과</h2><p className="dr-dim">최근 30일 중 최대 30건 · 같은 조건의 동일한 결과는 한 번만 기록합니다.</p>
        {!desk.results.length&&<p>저장한 결과가 없습니다.</p>}
        {desk.results.map(r=><article key={r.id} className="dr-item">
          <button className="dr-row" aria-expanded={selected===r.id} disabled={frozen} onClick={()=>select(selected===r.id?'':r.id)}>
            <b>{r.date} · {r.team}</b><span>{r.summary?.checked?'미제출 후보 '+r.summary.count+'건':r.reason}</span><ChevronRight size={16}/></button>
          {selected===r.id&&<>
            <ReportDetail report={r} busy={frozen} run={run}/>
            {(r.teamId==='all'||desk.teams.some(t=>t.id===r.teamId))&&<button disabled={frozen} onClick={()=>{
              go('setup');change({trigger:'weekday',time:'08:00',teamId:r.teamId,draft:r.draft});setCommand('');
              setHint('이전 팀과 보고 형식을 불러왔습니다. 평일 오전 8시로 제안한 일정을 확인하세요.');
            }}>다음에도 이렇게</button>}
          </>}
        </article>)}
      </section>
    </>}
    {desk&&tab==='score'&&<Scorecard busy={frozen} run={run}/>}
  </section>;
}
