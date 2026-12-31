import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,CalendarClock,Check,ChevronRight,Clock3,Inbox,RefreshCw,ScanSearch,ShieldCheck,SlidersHorizontal} from 'lucide-react';
import {BalanceReport} from './BalanceReport';
import {Config,delta,Desk,Guide,History,initial,interval,kst,modes,Proof,request,Watch} from './balanceModel';
import './preclose.css';
import './balanceWatch.css';

type Props={close:()=>void;command?:string};
type Answer={resultId?:string;planId?:string;reused:boolean};
export function BalanceWatch({close,command=''}:Props){
  const [desk,setDesk]=useState<Desk>(),[value,setValue]=useState(initial),[inbox,setInbox]=useState(false);
  const [proof,setProof]=useState<Proof>(),[guide,setGuide]=useState<Guide>(),[history,setHistory]=useState<History>();
  const [selected,setSelected]=useState(''),[fresh,setFresh]=useState(false),[removing,setRemoving]=useState('');
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState('');
  const target=useRef<HTMLDivElement>(null),token=useRef(0),locked=useRef(false);
  const clear=useCallback(()=>{
    setProof(undefined);setGuide(undefined);setHistory(undefined);setSelected('');setFresh(false);setRemoving('');setMessage('');setError('');
  },[]);
  const run=useCallback(async(note:string,fn:(live:()=>boolean)=>Promise<void>)=>{
    if(locked.current)return;
    locked.current=true;
    const id=++token.current,alive=()=>id===token.current;
    setBusy(note);setError('');setMessage('');
    try{await fn(alive);}
    catch(e){
      if(!alive())return;
      const why=e instanceof Error?e.message:'연결을 확인해 주세요.';
      if(/권한|소속|로그인|계정|사용이 중지/.test(why)){clear();setDesk(undefined);}
      else if(/기한|바뀌었|원장 범위/.test(why))clear();
      setError(why);
    }finally{if(alive()){locked.current=false;setBusy('');}}
  },[clear]);
  const move=()=>requestAnimationFrame(()=>target.current?.scrollIntoView?.({block:'start'}));
  const init=useCallback(()=>run('저장본과 현재 원장을 불러오고 있습니다',async alive=>{
    const state=await request<Desk>('list');
    if(!alive())return;
    clear();setDesk(state);setInbox(false);
    const settings=command?await request<Config>('parse',{question:command}):initial;
    if(!alive())return;
    setValue(settings);
    const review=await request<Proof>('preview',{settings});
    if(alive())setProof(review);
  }),[command,clear,run]);
  useEffect(()=>{void init();return ()=>{token.current++;locked.current=false;};},[init]);
  const update=(patch:Partial<Config>)=>{clear();setValue(prev=>({...prev,...patch}));};
  const preview=(settings:Config)=>{
    clear();setValue(settings);setInbox(false);
    void run('변경 이력을 대조하고 있습니다',async alive=>{
      const review=await request<Proof>('preview',{settings});
      if(alive()){setProof(review);if(review.c.mode==='once')move();}
    });
  };
  const reload=()=>{clear();setInbox(true);void run('내 작업함을 불러옵니다',async alive=>{
    const state=await request<Desk>('list');if(alive())setDesk(state);
  });};
  const inspect=(id:string)=>{clear();void run('보관한 결과를 원장과 다시 대조합니다',async alive=>{
    const record=await request<History>('inspect',{id});
    if(alive()){setHistory(record);setSelected(id);move();}
  });};
  const ask=()=>proof&&run('Gemini가 확인 순서를 정리합니다',async alive=>{
    const result=await request<Guide>('guide',{id:proof.id});
    if(alive()){setGuide(result);move();}
  });
  const confirm=()=>proof&&run('내 작업함에 저장합니다',async alive=>{
    const answer=await request<Answer>('confirm',{id:proof.id,confirmed:true});
    if(!alive())return;
    clear();setInbox(true);
    const next=await request<Desk>('list');
    if(!alive())return;
    setDesk(next);
    if(answer.resultId){
      const record=await request<History>('inspect',{id:answer.resultId});
      if(!alive())return;
      setHistory(record);setSelected(answer.resultId);
    }
    setMessage(answer.reused?'이미 저장된 항목입니다.':answer.planId?'자동 점검을 등록했습니다. 결과는 내 작업함에서 확인하세요.':'비교 결과를 내 작업함에 저장했습니다.');
  });
  const manage=(plan:Watch,action:'pause'|'remove')=>run('예약을 변경하고 있습니다',async alive=>{
    await request(action,{id:plan.id,version:plan.version,...(action==='remove'?{confirmed:true}:{})});
    if(!alive())return;
    const next=await request<Desk>('list');
    if(alive()){setDesk(next);setRemoving('');setMessage(action==='pause'?'예약을 중지했습니다.':'예약을 삭제했습니다. 기존 결과는 남아 있습니다.');}
  });
  const disabled=!!busy,scheduled=value.mode!=='once',timed=value.mode==='daily'||value.mode==='monthEnd';
  const label=(id:string)=>id==='all'?'전체 거래처':desk?.choices.partners.find(p=>p.id===id)?.name+' · '+id;
  return <section className="pc-lab bw-lab" aria-label="미수금 잔액 변동 추적">
    <div className="pc-top">
      <button type="button" onClick={close} className="pc-back"><ArrowLeft size={16}/> AI 업무 도우미</button>
      <span><ShieldCheck size={15}/>가상자료 · 원장 읽기 전용</span>
    </div>
    <div className="pc-head">
      <div><h1>미수금 변동 추적</h1><p>완납 후 잔액이 다시 생긴 계산서를 찾고, 입금과 감액 이력을 대조합니다.</p></div>
      <nav aria-label="미수금 점검 메뉴">
        <button type="button" disabled={disabled} aria-pressed={!inbox} onClick={()=>inbox&&preview(value)}><ScanSearch size={17}/>잔액 비교</button>
        <button type="button" disabled={disabled} aria-pressed={inbox} onClick={reload}><Inbox size={17}/>내 작업함
          {!!desk?.results.length&&<b>{desk.results.length}</b>}</button>
      </nav>
    </div>
    <div role="status" aria-live="polite" className="pc-message">{busy||message}</div>
    {error&&<div role="alert" className="pc-alert">{error}
      <button type="button" onClick={()=>!desk?init():inbox?reload():preview(value)}>{!desk||inbox?'다시 불러오기':'현재 조건으로 비교'}</button></div>}
    {desk&&<div className="pc-layout">
      {!inbox?<><aside>
        <div className="pc-card pc-settings">
          <div className="pc-line"><h2><SlidersHorizontal size={17}/>비교 조건</h2><small>{desk.company}</small></div>
          <fieldset disabled={disabled}>
            <div className="pc-fields">
              <label>이전 저장본<select value={value.base} onChange={e=>update({base:e.target.value})}>
                {desk.choices.dates.map(d=><option key={d}>{d}</option>)}</select></label>
              <label>거래 기준일<input type="date" min={value.base} value={value.asOf} onChange={e=>update({asOf:e.target.value})}/></label>
              <label className="bw-wide">거래처<select value={value.partner} onChange={e=>update({partner:e.target.value})}>
                <option value="all">전체 거래처</option>
                {desk.choices.partners.map(p=><option key={p.id} value={p.id}>{p.name} · {p.id}</option>)}</select></label>
              <label>실행 방식<select value={value.mode} onChange={e=>{
                const mode=e.target.value as Config['mode'];update({mode,time:mode==='daily'||mode==='monthEnd'?'08:00':''});
              }}>{(Object.keys(modes) as Config['mode'][]).map(m=><option value={m} key={m} disabled={m!=='once'&&!desk.enabled}>{modes[m]}</option>)}</select></label>
              {timed&&<label>한국 시간<input type="time" value={value.time} onChange={e=>update({time:e.target.value})}/></label>}
              <button type="button" className={proof?'':'pc-primary'} onClick={()=>preview(value)}><RefreshCw size={15}/>
                {scheduled?'예약 미리보기':proof?'다시 비교':'잔액 비교하기'}</button>
            </div>
          </fieldset>
          {proof&&<section className="pc-confirm">
            {scheduled&&<><h2><CalendarClock size={17}/>예약 전 확인</h2>
              <p>{label(value.partner)} · {value.asOf} 거래분까지</p>
              <p>{interval(value)} · 다음 검사 {kst(proof.next)}</p>
              <p>{timed?'선택한 저장본과 비교한 결과를 내 작업함에 남깁니다.':'등록 당시부터 계산서별 잔액을 1분마다 대조합니다. 실제 변동이 있을 때만 직전 잔액과의 차이를 내 작업함에 남깁니다.'}</p></>}
            <button type="button" className="pc-primary" disabled={disabled||!proof.view.available} onClick={confirm}>
              <Check size={17}/>{scheduled?'확인 후 예약 등록':'내 작업함에 결과 저장'}</button>
            <p>{scheduled?'실습 서버가 켜져 있을 때만 실행됩니다.':'자동 정정이나 입금 연결 변경은 하지 않습니다.'}</p>
          </section>}
        </div>
        <details className="pc-card pc-notes"><summary>비교 기준과 정정 보류</summary>
          <p>이전 저장본과 현재 장부에 같은 거래 기준일을 적용합니다. 기준일 이후 입력한 소급 수정도 현재 장부에 반영됩니다.</p>
          <p>잔액은 계산서 합계에서 연결된 입금과 적용 감액을 차감하고 0원 미만은 0원으로 표시합니다.</p>
          <p>거래처 ID와 거래 행 ID를 대조합니다. 자동 매칭, 선수금 사용, 변경 근거가 불명확한 건은 양쪽 합계에서 제외합니다.</p>
        </details>
      </aside>
      <div ref={target} className="pc-main">{proof?<BalanceReport key={proof.id} view={proof.view} ask={ask} busy={disabled} guide={guide}/>:
        !busy&&<div className="pc-card pc-empty"><ScanSearch/>선택한 조건으로 {scheduled?'예약을 미리 확인하세요.':'잔액을 비교하세요.'}</div>}</div>
      </>:<><aside className="pc-inbox">
        <div className="pc-card">
          <h2><Clock3 size={17}/>자동 점검 {desk.plans.length}건</h2>
          {!desk.plans.length&&<p>잔액 비교에서 실행 방식을 선택해 예약하세요.</p>}
          {desk.plans.map(p=><div className="pc-plan" key={p.id}>
            <div className="pc-line"><b>{label(p.c.partner)}</b><span>{p.active?'사용 중':'중지됨'}</span></div>
            <small>{p.c.asOf} 거래분까지 · {interval(p.c)}</small>
            {p.active&&<span>다음 검사 {kst(p.next)}</span>}{p.note&&<small>{p.note}</small>}
            {p.result&&desk.results.some(r=>r.id===p.result)&&<button type="button" disabled={disabled} onClick={()=>inspect(p.result)}>최근 결과 열기</button>}
            <div className="pc-line">
              {removing===p.id?<><span>예약만 삭제할까요?</span>
                <button type="button" disabled={disabled} onClick={()=>setRemoving('')}>취소</button>
                <button type="button" disabled={disabled} onClick={()=>manage(p,'remove')}>삭제 확인</button></>:<>
                {p.active?<button type="button" disabled={disabled} onClick={()=>manage(p,'pause')}>중지</button>:
                  <button type="button" disabled={disabled} onClick={()=>preview(p.c)}>다시 설정</button>}
                <button type="button" disabled={disabled} onClick={()=>setRemoving(p.id)}>예약 삭제</button></>}
            </div>
          </div>)}
        </div>
        <div className="pc-card">
          <h2><Inbox size={17}/>보관한 결과</h2><p>최근 30일 · 최대 30건</p>
          {desk.results.map(r=><button className="pc-history" key={r.id} type="button" disabled={disabled}
            aria-pressed={selected===r.id} onClick={()=>inspect(r.id)}>
            <span><small>{kst(r.at)} · {interval(r.c)}</small><b>{r.label} · {r.delta===null?'증감 확인 보류':delta(r.delta)}</b>
              <small>재등장 {r.returned}건 · 보류 {r.held}건</small></span><ChevronRight size={16}/></button>)}
        </div>
      </aside>
      <div ref={target} className="pc-main">{history?<><div className="pc-card pc-review-time">
        <div className="pc-line"><b>{fresh?'현재 원장':'저장한 결과'}</b><small>{kst(history.at)} 저장</small></div>
        <p>비교 시작 {kst(history.saved.baseAt)} · {interval(history.c)}</p>
        {history.stale?<div className="pc-line"><span>저장 이후 근거가 바뀌었습니다.</span><button type="button"
          onClick={()=>setFresh(!fresh)}>{fresh?'저장 당시 보기':'현재 원장 보기'}</button></div>:<p>저장 결과와 현재 근거가 일치합니다.</p>}
      </div><BalanceReport key={selected+fresh} view={fresh?history.current:history.saved} busy={disabled}/></>:
        <div className="pc-card pc-empty"><Inbox/>{desk.results.length?'보관한 결과를 선택하세요.':'보관한 비교 결과가 없습니다.'}</div>}</div>
      </>}
    </div>}
  </section>;
}
