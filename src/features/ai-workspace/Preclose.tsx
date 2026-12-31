import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,CalendarCheck2,Check,ChevronRight,Clock3,Inbox,RefreshCw,ScanSearch,ShieldCheck} from 'lucide-react';
import {call,Conditions,Desk,Guide,initialSettings,Inspection,labelFor,Mode,modes,Plan,Proof,schedule,time} from './precloseModel';
import {PrecloseReport} from './PrecloseReport';
import './preclose.css';

type Tab='setup'|'inbox';
type Done={resultId?:string;planId?:string;reused:boolean};
type Props={close:()=>void;initial?:string};
export function Preclose({close,initial=''}:Props){
  const [tab,setTab]=useState<Tab>('setup'),[desk,setDesk]=useState<Desk>();
  const [value,setValue]=useState(initialSettings),[proof,setProof]=useState<Proof>(),[guide,setGuide]=useState<Guide>();
  const [record,setRecord]=useState<Inspection>(),[older,setOlder]=useState(false);
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[note,setNote]=useState(''),[remove,setRemove]=useState('');
  const token=useRef(0),lock=useRef(false),target=useRef<HTMLDivElement>(null);
  const clear=useCallback(()=>{
    setProof(undefined);setRecord(undefined);setGuide(undefined);setRemove('');setOlder(false);setNote('');setError('');
  },[]);
  const run=useCallback(async(label:string,fn:(alive:()=>boolean)=>Promise<void>)=>{
    if(lock.current)return;
    lock.current=true;
    const id=++token.current,alive=()=>token.current===id;
    setBusy(label);setError('');setNote('');
    try{await fn(alive);}
    catch(e){
      if(!alive())return;
      const why=e instanceof Error?e.message:'연결 상태를 확인해 주세요.';
      if(/권한|계정|로그인|소속/.test(why)){clear();setDesk(undefined);}
      else if(/바뀌|변경됐|기한/.test(why)){setProof(undefined);setGuide(undefined);setRecord(undefined);}
      setError(why);
    }finally{if(alive()){setBusy('');lock.current=false;}}
  },[clear]);
  const init=useCallback(()=>run('가상 정산 원장을 확인하고 있습니다',async alive=>{
    const next=await call<Desk>('list');if(!alive())return;
    setDesk(next);setTab('setup');clear();
    const params=new URLSearchParams(window.location.search);
    const team=params.get('checkTeam'),month=params.get('checkMonth');
    const saved=params.get('routine')==='preclose'&&month&&/^20\d\d-(0[1-9]|1[0-2])$/.test(month)&&team&&
      (team==='all'||next.teams.some(t=>t.id===team))?{...initialSettings,month,teamId:team}:initialSettings;
    const settings=initial?await call<Conditions>('parse',{month:initialSettings.month,question:initial}):saved;
    if(!alive())return;
    setValue(settings);
    const p=await call<Proof>('preview',{settings});
    if(alive())setProof(p);
  }),[run,initial,clear]);
  useEffect(()=>{
    void init();
    return ()=>{token.current++;lock.current=false;};
  },[init]);

  // Restore only the last verified filters after visiting a source. Never persist request text.
  useEffect(()=>{
    const view=record?.current||proof?.example;
    const url=new URL(window.location.href);
    if(!view||url.searchParams.get('routine')!=='preclose')return;
    if(view.month===initialSettings.month&&view.teamId==='all'){
      url.searchParams.delete('checkMonth');url.searchParams.delete('checkTeam');
    }else{
      url.searchParams.set('checkMonth',view.month);url.searchParams.set('checkTeam',view.teamId);
    }
    window.history.replaceState(window.history.state,'',url);
  },[record,proof]);
  const move=()=>requestAnimationFrame(()=>target.current?.scrollIntoView?.({block:'start'}));
  const change=(patch:Partial<Conditions>)=>{clear();setValue(old=>({...old,...patch}));};
  const preview=(settings:Conditions)=>{
    clear();setValue(settings);setTab('setup');
    void run('원장을 다시 대조하고 있습니다',async alive=>{
      const next=await call<Proof>('preview',{settings});
      if(alive()){setProof(next);move();}
    });
  };
  const reload=()=>{clear();setTab('inbox');void run('내 작업함을 불러옵니다',async alive=>{
    const next=await call<Desk>('list');if(alive())setDesk(next);
  });};
  const inspect=(id:string)=>{clear();void run('저장 당시와 현재 원장을 비교합니다',async alive=>{
    const next=await call<Inspection>('inspect',{id});
    if(alive()){setRecord(next);move();}
  });};
  const ask=()=>proof&&run('Gemini가 점검 순서를 정리합니다',async alive=>{
    const steps=await call<Guide>('guide',{id:proof.id});
    if(alive()){setGuide(steps);move();}
  });
  const confirm=()=>proof&&run('내 작업함에 저장합니다',async alive=>{
    const answer=await call<Done>('confirm',{id:proof.id,confirmed:true});
    if(!alive())return;
    clear();setTab('inbox');
    const next=await call<Desk>('list');
    if(!alive())return;
    setDesk(next);
    if(answer.resultId){
      const view=await call<Inspection>('inspect',{id:answer.resultId});
      if(!alive())return;
      setRecord(view);
    }
    setNote(answer.reused?'같은 내용이 있어 기존 항목을 열었습니다.':answer.planId?'예약을 등록했습니다. 점검 결과는 내 작업함에서 확인하세요.':'점검 결과를 저장했습니다. 원장은 그대로 유지됩니다.');
  });
  const manage=(plan:Plan,action:'pause'|'remove')=>run('예약을 변경합니다',async alive=>{
    await call(action,{id:plan.id,version:plan.version,...(action==='remove'?{confirmed:true}:{})});
    if(!alive())return;
    const next=await call<Desk>('list');
    if(alive()){setDesk(next);setRemove('');setNote(action==='remove'?'예약만 삭제했습니다. 기존 결과는 남아 있습니다.':'예약을 중지했습니다.');}
  });
  const frozen=!!busy,monthly=value.mode==='monthly',scheduled=value.mode!=='once';
  const once=(month:string,teamId:string)=>preview({...initialSettings,month,teamId});
  return <section className="pc-lab" aria-label="정산 마감 전 점검">
    <div className="pc-top">
      <button type="button" onClick={close} className="pc-back"><ArrowLeft size={16}/> AI 업무 도우미</button>
      <span><ShieldCheck size={15}/>가상자료 전용</span>
    </div>
    <div className="pc-head">
      <div><h1>정산 마감 전 점검</h1><p>차이가 있는 팀을 먼저 확인하고, 마감은 기존 정산 화면에서 진행하세요.</p></div>
      <nav aria-label="점검 메뉴">
        <button type="button" disabled={frozen} aria-pressed={tab==='setup'} onClick={()=>tab!=='setup'&&preview(value)}>
          <ScanSearch size={17}/>점검하기</button>
        <button type="button" disabled={frozen} aria-pressed={tab==='inbox'} onClick={reload}><Inbox size={17}/>내 작업함
          {!!desk?.results.length&&<b>{desk.results.length}</b>}</button>
      </nav>
    </div>
    <div role="status" aria-live="polite" className="pc-message">{busy||note}</div>
    {error&&<div role="alert" className="pc-alert">{error} <button onClick={()=>!desk?init():tab==='inbox'?reload():preview(value)} type="button">{desk&&tab==='setup'?'새로 점검':'다시 불러오기'}</button></div>}
    {desk&&<div className="pc-layout">
      {tab==='setup'?<>
        <aside>
          <div className="pc-card pc-settings">
            <h2><CalendarCheck2 size={19}/>점검 조건</h2>
            <fieldset disabled={frozen}>
              <div className="pc-modes">{(Object.keys(modes) as Mode[]).map(mode=><button key={mode} type="button"
                aria-pressed={mode===value.mode} disabled={mode!=='once'&&!desk.enabled}
                onClick={()=>mode!==value.mode&&change({mode,day:0,time:mode==='monthly'?'08:00':''})}>{modes[mode]}</button>)}</div>
              <div className="pc-fields">
                <label>{monthly?'예행연습 월':'정산 월'}<input aria-label={monthly?'예행연습 월':'정산 월'} type="month" value={value.month} onChange={e=>change({month:e.target.value})}/></label>
                <label>점검 대상<select value={value.teamId} onChange={e=>change({teamId:e.target.value})}>
                  <option value="all">전체 팀</option>{desk.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                {monthly&&<>
                  <label>마감일<select value={value.day} onChange={e=>change({day:+e.target.value})}>
                    <option value={0}>당월 말일</option>{Array.from({length:28},(_,i)=><option key={i} value={i+1}>익월 {i+1}일</option>)}</select></label>
                  <label>전날 실행 시각<input type="time" value={value.time} onChange={e=>change({time:e.target.value})}/></label>
                </>}
              </div>
              {monthly&&<p>선택한 월로 미리 보고, 예약은 매월 마감 하루 전 한국 시간으로 실행합니다. 해당 월의 가상 원장이 없으면 자료 없음으로 표시합니다.</p>}
              {value.mode==='changed'&&<p>선택한 정산 월의 원장을 1분마다 비교하고 변경된 경우에만 저장합니다.</p>}
              {!desk.enabled&&<p>관리자가 예약 실행을 중지했습니다.</p>}
              <button type="button" className={proof?'pc-outline':'pc-primary'} disabled={!value.month||(monthly&&!value.time)}
                onClick={()=>preview(value)}><RefreshCw size={15}/>{proof?'원장 다시 점검':scheduled?'예약 내용 미리보기':'선택한 조건으로 점검'}</button>
              {value.month!==initialSettings.month&&<button type="button" className="pc-sample" onClick={()=>preview(initialSettings)}>2026년 9월 예제 열기</button>}
            </fieldset>
            {proof&&<div className="pc-confirm">
              {scheduled&&<><b>{schedule(proof.c)}</b><p>{monthly?proof.due.month+' 정산 · 마감일 '+proof.due.closing:'변경 감시 시작'}<br/>다음 점검 {time(proof.due.at)}</p></>}
              <button disabled={frozen||(!proof.example.available&&!scheduled)} type="button" className="pc-primary" onClick={confirm}>
                {scheduled?<Clock3 size={17}/>:<Check size={17}/>}{scheduled?'확인하고 예약 저장':'내 작업함에 결과 저장'}</button>
              <p>정산 확정·수정이나 송금은 실행하지 않습니다.</p>
            </div>}
          </div>
          <details className="pc-card pc-notes"><summary>점검 기준과 가상자료 범위</summary>
            <p>기본 예제는 2026년 9월입니다. 실습용 정산과 원장만 비교합니다. 공수는 담당 현장, 지원단가는 방향별 상세와 월별 설정, 청구는 확정된 카드·숙소·차량별 연결을 확인합니다. 미확정 원본은 기존 화면에서 최신 자료로 재집계될 수 있습니다.</p>
            <p>지급은 확정 급여의 지급 행 기준입니다. 신분증과 통장은 가상 접수 표시만 봅니다. 실제 이체나 서류 진위는 별도 확인하세요.</p>
            <p>Gemini에는 선택한 점검 항목의 종류만 전송합니다. 점검은 10분 안에 저장할 수 있습니다. 예약은 실습 서버가 실행 중일 때 작동합니다.</p>
          </details>
        </aside>
        <div ref={target} className="pc-main">
          {proof?<PrecloseReport key={proof.id} title={scheduled?'예약 미리보기':'현재 점검 결과'} data={proof.example} disabled={frozen} ask={ask} guide={guide}/>:
            <div className="pc-card pc-empty"><ScanSearch size={30}/><h2>{busy||'변경한 조건으로 점검해 주세요'}</h2></div>}
        </div>
      </>:<>
        <aside className="pc-inbox">
          <div className="pc-card"><div className="pc-line"><h2>예약 {desk.plans.length}개</h2><button type="button" disabled={frozen} onClick={reload}><RefreshCw size={14}/>새로고침</button></div>
            {!desk.plans.length&&<p>등록한 예약이 없습니다.</p>}
            {desk.plans.map(p=><div key={p.id} className="pc-plan">
              <strong>{labelFor(desk.teams,p.c.teamId)} · {p.active?'실행 중':'중지됨'}</strong>
              <p>{schedule(p.c)}</p>{p.active&&<p>다음 점검 {time(p.next)}</p>}{p.note&&<p>{p.note}</p>}
              <div className="pc-line">{remove===p.id?<><button type="button" disabled={frozen} onClick={()=>manage(p,'remove')}>예약 삭제 확인</button>
                <button type="button" disabled={frozen} onClick={()=>setRemove('')}>취소</button></>:<>
                {p.active?<button type="button" disabled={frozen} onClick={()=>manage(p,'pause')}>중지</button>:
                  <button type="button" disabled={frozen} onClick={()=>preview(p.c)}>다시 설정</button>}
                <button type="button" disabled={frozen} onClick={()=>setRemove(p.id)}>예약 삭제</button></>}</div></div>)}
          </div>
          <div className="pc-card"><h2>저장한 점검 {desk.results.length}건</h2><p>최근 30일 · 최대 30건</p>
            {desk.results.map(r=><button type="button" key={r.id} className="pc-history" aria-pressed={record?.saved.id===r.id} disabled={frozen} onClick={()=>inspect(r.id)}>
              <span><strong>{r.month} · {r.label}</strong><small>{modes[r.mode]} · {r.available?r.count+'건 확인':'자료 없음'}</small><small>{time(r.at)}</small></span>
              <ChevronRight size={17}/></button>)}
          </div>
        </aside>
        <div ref={target} className="pc-main">
          {record?<>{record.stale?<div className="pc-alert">저장 이후 원장이 변경됐습니다. {older?'저장 당시 자료입니다.':'현재 원장으로 다시 비교했습니다.'}
            <button disabled={frozen} type="button" onClick={()=>setOlder(!older)}>{older?'현재 원장 보기':'저장 당시 보기'}</button></div>:
            <div className="pc-match"><Check size={16}/>저장 당시와 현재 원장이 일치합니다.</div>}
            <div className="pc-line pc-review-time"><p>{time(record.checkedAt)} 재확인</p><button type="button" disabled={frozen}
              onClick={()=>once(record.saved.month,record.saved.teamId)}>이 조건으로 새로 점검</button></div>
            <PrecloseReport key={record.saved.id+String(older)} data={older?record.saved:record.current} title={older?'저장 당시':'현재 원장'} disabled={frozen} link={!older}/>
          </>:<div className="pc-card pc-empty"><Inbox size={30}/><h2>{desk.results.length?'저장한 점검을 선택하세요':'저장한 점검이 없습니다'}</h2><p>선택하면 현재 원장과 다시 대조합니다.</p></div>}
        </div>
      </>}
    </div>}
  </section>;
}
