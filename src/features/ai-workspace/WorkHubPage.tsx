import React, {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowUpRight, ArrowRight, Boxes, BriefcaseBusiness, CalendarDays, Check,
  ChevronRight, Clock3, FolderOpen, Landmark, LayoutGrid, RefreshCw, Search, Sparkles, Star, Users, X} from 'lucide-react';
import type {Feature} from './AgentAccess';
import {StatementMemo} from './StatementMemo';
import {allowStatementMemo,memoIntent} from './statementMemoModel';
import {BillingTasks} from './BillingConsult';
import {allowedMonthly,monthlyIntent} from './monthlySupportModel';
import {MonthlySupport} from './MonthlySupport';
import {allowConsult,consultIntent} from './billingConsultModel';
import {allowTransfer} from './billingTransferModel';
import {DailyCorrection} from './DailyCorrection';
import {allowCorrection} from './dailyCorrectionModel';
import {PayrollClose} from './PayrollClose';
import {allowPayroll} from './payrollCloseModel';
import {BalanceWatch} from './BalanceWatch';
import {allowed as allowBalance} from './balanceModel';
import {Preclose} from './Preclose';
import {isAllowed as allowPreclose} from './precloseModel';
import {MaterialSlip} from './MaterialSlip';
import {allowSlips} from './materialSlipModel';
import {DailyRoutine} from './DailyRoutine';
import {allowedRoutine} from './routineModel';
import {WorkerApplication} from './WorkerApplication';
import {ReceiptBatch} from './ReceiptBatch';
import {AgentIntakePanel} from './AgentIntakePanel';
import {AgentOfficeTools, OfficeKind, officeKinds} from './AgentOfficeTools';
import {AgentOperations} from './AgentOperations';
import {isLab, Operation, operationKinds, Values} from './operations';
import AgentReviews from './AgentReviews';
import {reviewKinds, ReviewPage} from './reviews';
import {AiWorkspace} from './AiWorkspace';
import type {WorkspaceClient} from './service';
import {describeError, examples, filterTasks, HubItem, hubRequest, HubState, selectTasks} from './workHubModel';
import './workHub.css';

type Props={features:Feature[]; manage:boolean; client:WorkspaceClient};
const tabs=[
  ['all','전체 업무',LayoutGrid],['pinned','즐겨찾기',Star],['inbox','내 작업함',FolderOpen],['recent','최근 열람',Clock3],
] as const;
type Tab=typeof tabs[number][0];
const groups:Record<string,typeof Boxes>={
  '일보·현장':CalendarDays,'일반':LayoutGrid,'매출·청구':BriefcaseBusiness,'급여·정산':Landmark,'인력':Users,'경비·서류':Boxes
};
const date=(ms:number)=>new Date(ms).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'});
const initialTab=():Tab=>tabs.find(([key])=>key===new URLSearchParams(window.location.search).get('hub'))?.[0]||'all';
type Selection={item:HubItem; initial?:Values;stamp?:string};

export function WorkHub({client,features,manage}:Props){
  const [state,setState]=useState<HubState>();
  const [active,setActive]=useState<Selection>();
  const [tab,setTab]=useState<Tab>(initialTab);
  const [group,setGroup]=useState(''),[mode,setMode]=useState(''),[query,setQuery]=useState('');
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [recommend,setRecommend]=useState(()=>new URLSearchParams(window.location.search).get('task')||'');
  const [ask,setAsk]=useState(''), [match,setMatch]=useState(false);
  const request=useRef(0),lock=useRef(false),backTo=useRef('');
  const heading=useRef<HTMLHeadingElement>(null);
  const items=(state?.items||[]).filter(item=>features.includes(item.feature)&&
    (item.id!=='A37'||allowPreclose(features))&&
    (item.id!=='A38'||allowBalance(features))&&
    (item.id!=='A39'||allowPayroll(features))&&
    (item.id!=='A40'||allowCorrection(features))&&
    (item.id!=='A43'||allowConsult(features))&&
    (item.id!=='A44'||allowedMonthly(features))&&
    (item.id!=='A41'||allowTransfer(features))&&
    (item.id!=='A42'||allowStatementMemo(features))&&
    (item.id!=='A36'||allowSlips(features))&&(item.id!=='A35'||allowedRoutine(features))&&(item.id!=='A06'||features.includes('export'))&&(item.id!=='A32'||features.includes('save')));
  const pinned=state?.pins||[], drafts=state?.drafts||[], recent=state?.recent||[];
  const recommendation=items.find(t=>t.id===recommend);
  const visible=tab==='all'?items:selectTasks(items,tab==='recent'?recent:tab==='inbox'?drafts.map(d=>d.id):pinned);
  const results=filterTasks(visible,query,group,mode);
  const clearFilters=()=>{setQuery('');setMode('');setGroup('');setMatch(false);setRecommend('');setAsk('');setMessage('');setError('');};
  const changeTab=(next:Tab)=>{
    clearFilters();setTab(next);
    const url=new URL(window.location.href);
    url.searchParams.set('hub',next);url.searchParams.delete('task');
    window.history.replaceState(window.history.state,'',url);
  };
  const run=async(action:string,extra:object={},enter?:string)=>{
    if(lock.current)return;
    const seq=++request.current;
    lock.current=true;setBusy(action);setError('');setAsk('');setMessage('');
    try{
      if(action==='suggest'){
        const result=await hubRequest<{id:string}>(action,extra);
        if(seq!==request.current)return;
        if(!items.some(item=>item.id===result.id))throw new Error('추천을 확인할 수 없습니다. 업무 목록을 다시 불러오세요.');
        setRecommend(result.id);setMatch(true);
      }else{
        const data=await hubRequest(action,extra);
        if(seq!==request.current)return;
        const {restored,restoredStamp,...next}=data;
        setState(next);
        if(enter){
          const item=next.items.find(t=>t.id===enter);
          if(!item||!features.includes(item.feature))throw new Error('허용되지 않은 업무입니다.');
          backTo.current=enter;setActive({item,initial:restored,stamp:restoredStamp});
        }
        if(action==='forget')setMessage('보관 조건을 삭제했습니다. 원본은 유지됩니다.');
        if(action==='clear')setMessage('최근 열람 목록을 비웠습니다.');
      }
    }catch(e){
      if(seq===request.current){
        setError(describeError(e));
        if(/permission-denied|unauthenticated/.test(String((e as {code?:string})?.code)))setState(undefined);
      }
    }finally{if(seq===request.current){setBusy('');lock.current=false;}}
  };
  useEffect(()=>{
    void run('list');
    return ()=>{request.current++;lock.current=false;};
  },[]);
  useEffect(()=>{
    if(active)document.getElementById('wh-active')?.scrollIntoView?.({block:'start'});
    else if(backTo.current){
      const target=document.getElementById('hub-open-'+backTo.current);
      (target||heading.current)?.focus();
      backTo.current='';
    }
  },[active]);
  const launch=(item:HubItem,resume=false)=>{
    const draft=drafts.find(d=>d.id===item.id);
    if(resume&&!draft)return;
    void run(resume?'resume':'open',{id:item.id,...(resume?{revision:draft?.revision}:{})},item.id);
  };
  const back=()=>{setActive(undefined);};
  if(active){
    const {item,initial}=active;
    const draft=drafts.find(d=>d.id===item.id);
    const keep=async(values:Values,stamp:string)=>{
      const result=await hubRequest('keep',{id:item.id,revision:draft?.revision??null,values,stamp});
      setState(result);
    };
    const panel=()=>{
      if(operationKinds.some(k=>k===item.feature))return <AgentOperations key={item.id} page={item.feature as Operation}
        features={features} onOpen={back} continuation={{initial,stamp:active.stamp,hasCondition:!!draft,keep:state?.canKeep?keep:undefined}}/>;
      if(reviewKinds.some(k=>k===item.feature))return <AgentReviews page={item.feature as ReviewPage} features={features} client={client} open={back}/>;
      if(officeKinds.some(k=>k===item.feature))return <AgentOfficeTools kind={item.feature as OfficeKind} close={back}/>;
      if(item.feature==='preclose')return <Preclose close={back}/>;
      if(item.feature==='balanceWatch')return <BalanceWatch close={back}/>;
      if(item.feature==='payrollClose')return <PayrollClose close={back}/>;
      if(item.feature==='dailyCorrection')return <DailyCorrection close={back}/>;
      if(item.feature==='billingTransfer')return <BillingTasks direct canAsk={allowConsult(features)} close={back}/>;
      if(item.feature==='billingConsult')return <BillingTasks command={consultIntent(query)?query:''} close={back}/>;
      if(item.feature==='monthlySupport')return <MonthlySupport command={monthlyIntent(query)?query:''} close={back}/>;
      if(item.feature==='statementMemo')return <StatementMemo command={memoIntent(query)?query:''} close={back}/>;
      if(item.feature==='materialSlip')return <MaterialSlip close={back}/>;
      if(item.feature==='dailyRoutine')return <DailyRoutine close={back}/>;
      if(item.feature==='workerRequest')return isLab?<WorkerApplication close={back}/>:<button onClick={back}>연습 환경 전용 · 돌아가기</button>;
      if(item.feature==='receiptBatch')return <ReceiptBatch close={back}/>;
      if(item.feature==='receipt'||item.feature==='worker')return <AgentIntakePanel kind={item.feature} onClose={back}/>;
      return <AiWorkspace client={client} features={features} manage={manage} starter={examples[item.id]} onReturn={back}/>;
    };
    return <div id="wh-active" style={{scrollMarginTop:72}}>{panel()}</div>;
  }
  const short=(id:string)=>{
    const item=items.find(t=>t.id===id);
    return item&&<button key={id} type="button" disabled={!!busy} onClick={()=>launch(item)}>{item.title}<ArrowUpRight size={14}/></button>;
  };
  return <section className="wh-page" aria-label="통합 업무 찾기">
    <div className="wh-top"><a href="/reports/ai-workspace"><ArrowLeft size={16}/>AI 업무 도우미</a>
      {isLab&&<span>가상 자료 전용</span>}
      <button type="button" disabled={!!busy} onClick={()=>void run('list')}><RefreshCw size={15}/>새로고침</button>
    </div>
    <header className="wh-hero">
      <div className="wh-kicker"><Sparkles size={17}/> 청연 ERP · Gemini</div>
      <h1 ref={heading} tabIndex={-1}>어떤 업무를 하시겠어요?</h1>
      <div className="wh-bar" role="search">
        <div className="wh-search"><Search size={19}/><input type="search" value={query} maxLength={120}
          placeholder="예) 완납한 미수금" aria-label="업무 찾기" aria-describedby="wh-hint"
          disabled={!!busy} onChange={e=>{setQuery(e.target.value);setMatch(false);setRecommend('');setError('');}}/></div>
        <button className="wh-ai" type="button" onClick={()=>void run('suggest',{question:query.trim()})} disabled={!!busy||!query.trim()||!state}><Sparkles size={17}/>{busy==='suggest'?'추천 중…':'Gemini 추천'}</button>
      </div>
      <p id="wh-hint">입력하면 바로 검색됩니다. ‘Gemini 추천’을 누르면 입력한 문장을 보냅니다. 이름과 개인정보는 빼주세요.</p>
    </header>
    {error&&<p className="wh-error" role="alert">{error}</p>}
    {message&&<p className="wh-success" role="status"><Check size={16}/>{message}</p>}
    {busy==='list'&&<p className="wh-empty" role="status">사용할 수 있는 업무를 확인하고 있습니다.</p>}
    {recommendation&&<aside className="wh-recommend" aria-label="추천 업무" aria-live="polite">
      <div><small>{match?'Gemini 추천':'이 화면에서 추천하는 업무'}</small>
        <h2>{recommendation.title}</h2><p>{recommendation.detail}</p></div>
      <button className="wh-main" disabled={!!busy} onClick={()=>launch(recommendation)}>업무 열기 <ArrowRight size={16}/></button>
      <button aria-label="추천 닫기" onClick={()=>setRecommend('')}><X size={18}/></button>
    </aside>}
    {state&&<>
      <nav className="wh-tabs" aria-label="업무 보기">{tabs.map(([key,title,Icon])=>
        <button key={key} disabled={!!busy} aria-pressed={key===tab} onClick={()=>changeTab(key)}><Icon size={17}/>{title}
          <span>{key==='all'?items.length:key==='pinned'?pinned.length:key==='inbox'?drafts.length:recent.length}</span></button>)}
      </nav>
      {tab==='inbox'&&<div className="wh-info">
        <p>{state.canKeep?'원장·현장 업무에서 보관한 조건을 7일간 이어갈 수 있습니다. 열 때마다 원본을 다시 확인하세요.':'조건 보관은 분석 저장 권한이 필요합니다.'}</p>
        <div>{short('A44')}{short('A43')}{short('A42')}{short('A41')}{short('A40')}{short('A39')}{short('A38')}{short('A37')}{short('A36')}{short('A35')}{short('A34')}{short('A33')}{short('A08')}{short('A32')}</div></div>}
      <div className="wh-filters">
        <h2>{query||mode||group?'검색 결과':tabs.find(([id])=>id===tab)?.[1]} <span>{results.length}개</span></h2>
        {tab==='recent'&&!!recent.length&&<button onClick={()=>setAsk('clear')}>목록 비우기</button>}
        <select aria-label="업무 분야" value={group} onChange={e=>setGroup(e.target.value)}>
          <option value="">모든 분야</option>{Array.from(new Set(items.map(t=>t.group))).map(v=><option key={v}>{v}</option>)}
        </select>
        <select aria-label="처리 방식" value={mode} onChange={e=>setMode(e.target.value)}>
          <option value="">모든 방식</option>{Array.from(new Set(items.map(t=>t.mode))).map(v=><option key={v}>{v}</option>)}
        </select>
      </div>
      {ask==='clear'&&<div className="wh-ask">최근 열람 목록을 비울까요?
        <button disabled={!!busy} onClick={()=>void run('clear')}>비우기 확인</button><button onClick={()=>setAsk('')}>취소</button></div>}
      {!results.length&&<div className="wh-empty">
        <p>{query||mode||group?'조건에 맞는 업무가 없습니다.':tab==='inbox'?'원장·현장 업무에서 ‘작업함에 조건 보관’을 눌러 보세요.':tab==='pinned'?'업무 카드의 별을 눌러 자주 쓰는 업무를 추가하세요.':tab==='recent'?'최근에 열어 본 업무가 없습니다.':'사용할 수 있는 업무가 없습니다.'}</p>
        <button onClick={()=>changeTab('all')}>전체 업무 보기</button>
      </div>}
      <div className="wh-grid">{results.map(t=>{
        const Icon=groups[t.group]||LayoutGrid, pin=pinned.includes(t.id);
        const draft=drafts.find(d=>d.id===t.id);
        return <article key={t.id} className="wh-card">
          <div className="wh-row"><span className="wh-icon"><Icon size={18}/></span>
            <span>{t.group}</span><small>{t.mode}</small>
            <button className="wh-star" disabled={!!busy} aria-pressed={pin} aria-label={t.title+' 즐겨찾기'} onClick={()=>void run('pin',{id:t.id,pinned:!pin})}>
              <Star size={18} fill={pin?'currentColor':'none'}/></button>
          </div>
          <button className="wh-open" id={'hub-open-'+t.id} disabled={!!busy} onClick={()=>launch(t)}>
            <strong>{t.title}<ChevronRight size={17}/></strong><span>{t.detail}</span>
          </button>
          {draft&&<div className="wh-resume">
            <span>{date(draft.updatedAt)} 보관 · {date(draft.expires)} 만료</span>
            <button className="wh-main" disabled={!!busy} onClick={()=>launch(t,true)}>이어하기</button>
            <button disabled={!!busy} onClick={()=>setAsk(t.id)}>보관 해제</button>
            {ask===t.id&&<div className="wh-ask">이 업무의 보관 조건만 삭제할까요?
              <button disabled={!!busy} onClick={()=>void run('forget',{id:t.id,revision:draft.revision})}>조건 삭제</button>
              <button onClick={()=>setAsk('')}>취소</button></div>}
          </div>}
        </article>;
      })}</div>
    </>}
  </section>;
}
