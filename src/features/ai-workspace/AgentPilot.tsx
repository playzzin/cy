import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowUpRight,Check,ChevronRight,CirclePause,FileDown,Loader2,ShieldCheck,Sparkles,Square,Workflow} from 'lucide-react';
import type {Feature} from './AgentAccess';
import {hubRequest} from './workHubModel';
import {visibleMenus} from './menuWork';
import {downloadFile,FileKind} from './reportModel';
import {ReportTable} from './ReportTable';
import ReportDesk from './ReportDesk';
import {PracticeMenu} from './PracticeMenu';
import HandoffPanel,{useHandoff} from './HandoffPanel';
import {explainFailure,recoveryReason,retryRead} from './recovery';
import {screenSelection,Selection,selectionEvent} from './screenSelection';
import {conversationTask,publicRequest,selectionRequest,accessible,advance,examples,fetchDocument,fileLabel,flowExample,flowExamples,PlanRun,Prepared,receiveFile,stopRun,verifyPlan} from './agentPlan';
import {Dictation} from './Dictation';
import {PublicRead} from './PublicRead';
import {ReportStyle} from './ReportStyle';
import {AgentInbox} from './AgentInbox';
import './agentPilot.css';

type Props={intake?:(value:string)=>void;initial?:string;back:()=>void;features:Feature[]};
const hold=new Set(['skip','empty','tie','different']);
const needsChoice=(r:PlanRun)=>r.results.some(step=>step.tool==='review'&&step.state==='ok');
const follow=/^(그중|이중|여기서|그결과|방금결과중|기존선택중|같은조건|이어서|다시|이번엔|이번에는|해당|그대로|그걸)/;
const describeScope=(r:PlanRun)=>r.criteria||[r.scope.month,r.scope.team,r.scope.site].filter(Boolean).join(' · ');
function reveal(key:string){
  const el=document.getElementById('cy-evidence-'+key) as HTMLDetailsElement|null;
  if(!el)return;
  el.open=true;
  el.querySelector('summary')?.focus({preventScroll:true});
  el.scrollIntoView({block:'center',behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
const cancelled='실행을 중단했습니다. 다시 요청하면 원본부터 확인합니다.';
export default function AgentPilot({initial='',back,features,intake}:Props){
  const [text,edit]=useState(()=>initial||(new URLSearchParams(window.location.search).get('flow')==='1'?flowExample:new URLSearchParams(window.location.search).get('flow')==='2'?'지난달 팀별 공수를 보여줘':''));
  const [before,priorScope]=useState('');
  const [external,openExternal]=useState(false);
  const [asked,ask]=useState('');
  const [run,show]=useState<PlanRun>();
  const [picked,pick]=useState<Selection>();
  const [selectionChanged,stale]=useState(false);
  const choice=useRef<Selection>();
  const native=useRef<Selection>();
  const toggle=(key:string,id:string)=>{
    const ids=picked?.key===key?picked.ids:[];
    const next=ids.includes(id)?ids.filter(x=>x!==id):[...ids,id];
    if(next.length>8){fail('최대 8개 행을 선택할 수 있습니다.');return;}
    changedSelection.current=true;stale(true);prepared.current.clear();
    choice.current=next.length?{key,ids:next}:undefined;pick(choice.current);
    if(next.length)edit('지금 선택한 '+next.length+'개 '+(key==='team'?'팀':'현장')+'만 엑셀로 뽑아줘');
    else edit('');
  };
  const save=useHandoff(run);
  const saving=save.locked;
  const [busy,wait]=useState('');
  const [paused,pauseUI]=useState(false);
  const [repair,markRepair]=useState(false);
  const changedSelection=useRef(false);
  const [canPause,enablePause]=useState(false);
  const [error,fail]=useState('');
  const [notice,say]=useState('');
  const [carry,keep]=useState(false);
  const version=useRef(0),lock=useRef(false),ticket=useRef(''),done=useRef<PlanRun>();
  const input=useRef<HTMLTextAreaElement>(null);
  const prepared=useRef(new Map<FileKind,Prepared>());

  const discard=useCallback(()=>{
    ++version.current;lock.current=false;
    pauseUI(false);enablePause(false);markRepair(false);changedSelection.current=false;
    choice.current=undefined;native.current=undefined;pick(undefined);stale(false);
    prepared.current.clear();
    stopRun(ticket.current);ticket.current='';done.current=undefined;
  },[]);
  const clear=useCallback((reason='')=>{
    discard();show(undefined);openExternal(false);priorScope('');ask('');edit('');keep(false);wait('');say('');fail(reason);
  },[discard]);
  const pause=useCallback(async()=>{
    if(changedSelection.current){fail('선택한 행으로 다시 조회한 뒤 진행해 주세요.');return;}
    if(!ticket.current||(!lock.current&&!done.current))return;
    edit('');wait('현재 단계에서 멈추는 중입니다.');
    const n=++version.current;
    lock.current=true;enablePause(false);prepared.current.clear();done.current=undefined;
    try{
      await hubRequest('agentPause',{id:ticket.current});
      if(n!==version.current)return;
      pauseUI(true);fail('');wait('');lock.current=false;
      say('멈췄습니다. 조건을 수정하거나 “다시 진행”을 입력하세요. 이전 파일과 승인은 사용할 수 없습니다.');
    }catch(e){if(n===version.current)clear(explainFailure(e));}
  },[clear]);
  const start=useCallback(async(question:string,reuse=false,download?:FileKind,mode?:'revise'|'resume'|'recover')=>{
    let q=question.trim();
    if(!q||lock.current||document.hidden)return;
    if(!mode&&!download&&publicRequest(q)){clear();openExternal(true);return;}
    openExternal(false);
    const previous=done.current;
    const n=++version.current;
    const guard=()=>{if(n!==version.current||document.hidden)throw Error(cancelled);};
    const progress=(s:string)=>{if(n===version.current)wait(s);};
    lock.current=true;fail('');say('');
    let working:PlanRun|undefined;
    try{
      if(download&&previous){
        wait('파일을 받기 전에 원본을 다시 확인합니다.');
        const name=await receiveFile(previous,download,guard,prepared.current.get(download));
        guard();say('다운로드 요청 완료 · '+name);return;
      }
      let reply:PlanRun;
      if(mode==='recover'){
        wait('저장된 진행 단계와 원본을 대조하고 있습니다.');
        const id=ticket.current;
        reply=await retryRead(()=>hubRequest<PlanRun>('agentCheck',{id}),guard,progress);
        guard();
        if(reply.id!==id)throw Error(cancelled);
        markRepair(false);
      }else if(mode){
        edit('');wait(mode==='resume'?'기존 단계와 원본을 다시 확인합니다.':'바뀐 조건으로 계획을 다시 세웁니다.');
        reply=await hubRequest<PlanRun>(mode==='resume'?'agentResume':'agentRevise',{id:ticket.current,...(mode==='revise'?{question:q}:{})});
        guard();ticket.current=reply.id;show(verifyPlan(reply));
        if(mode==='revise'){ask(prev=>prev+' → '+q);say('조건이 반영됐습니다. 범위를 확인하고 다시 진행하세요.');return;}
        pauseUI(false);
      }else{
      const shorthand=!!previous&&/^(?:(?:\d+팀|[a-c]현장)(?:이랑|과|와|은|는|을|를|도다시포함|다시포함|제외|만|,)|전체팀|전체현장|지난주|저번주|엑셀|pdf|피디에프)/i.test(q.replace(/\s/g,''));
      if(changedSelection.current&&!choice.current)throw Error('행 선택이 해제됐습니다. 대상을 다시 선택하거나 새 요청을 눌러 주세요.');
      if(choice.current&&!selectionRequest(q))q='선택한 '+choice.current.ids.length+'개 행만 '+q;
      const selection=selectionRequest(q)?choice.current||screenSelection():undefined;
      if(selectionRequest(q)&&!selection?.ids.length)throw Error('현재 보이는 현장 목록 또는 팀별·현장별 공수 표에서 행을 먼저 선택하세요.');
      const inherit=selection?selection.key!=='sites':reuse||follow.test(q.replace(/\s/g,''))||shorthand;
      if(selection?.key==='sites')native.current=selection;
      else if(!inherit)native.current=undefined;
      if(inherit&&(!previous||needsChoice(previous)))throw Error('먼저 이어서 확인할 조회를 실행해 주세요.');
      wait('Gemini가 요청을 분석하고 사용할 도구를 선택합니다.');
      priorScope(previous&&inherit?describeScope(previous):'');
      ask(q);edit('');show(undefined);keep(false);enablePause(false);
      reply=await hubRequest<PlanRun>('agentStart',{question:q,previous:inherit?previous?.id||'':'',...(selection?{selection}:{})});
      if(n!==version.current||document.hidden){stopRun(reply.id);return;}
      choice.current=undefined;pick(undefined);stale(false);changedSelection.current=false;
      stopRun(ticket.current);ticket.current=reply.id;done.current=undefined;
      }
      if(mode!=='recover')prepared.current.clear();
      let current=verifyPlan(reply);
      working=current;
      show(current);
      enablePause(!current.plan.some(s=>s.tool==='review'));
      while(!current.done){
        progress(current.turn?'이전 결과를 확인하고 다음 도구를 선택합니다.':'첫 번째 원본을 조회합니다.');
        current=await advance(current,guard,progress);
        guard();working=current;show(current);
      }
      if(current.files.length){
        for(const format of current.files){
          if(prepared.current.has(format))continue;
          progress('원본과 대조한 뒤 '+fileLabel(format)+' 파일을 생성합니다.');
          const file=await retryRead(()=>fetchDocument(current,format,guard),guard,progress);
          guard();
          prepared.current.set(format,file);
          if(!mode&&current.download&&current.files.length===1){
            downloadFile(file);say('다운로드 요청 완료 · '+file.name);
          }
        }
      }
      guard();done.current=current;
    }catch(e){
      if(n===version.current){
        if(mode&&!done.current&&mode==='revise'){edit(q);fail(explainFailure(e));return;}
        if((working||mode==='recover')&&recoveryReason(e)&&ticket.current){
          markRepair(true);enablePause(false);
          fail(recoveryReason(e)+' · '+(working?working.results.length+'단계 확인. ':'')+'원본을 다시 대조하고 끝나지 않은 단계만 이어갈 수 있습니다.');
          return;
        }
        markRepair(false);
        pauseUI(false);enablePause(false);
        if(download||ticket.current!==previous?.id){
          stopRun(ticket.current);ticket.current='';done.current=undefined;
          prepared.current.clear();
        }else show(previous);
        if(!done.current)show(undefined);
        edit(q);fail(explainFailure(e));
      }
    }finally{if(n===version.current){lock.current=false;wait('');}}
  },[clear]);
  useEffect(()=>{
    const leave=()=>{if(document.hidden&&lock.current)clear(cancelled);};
    const routes=()=>JSON.stringify(visibleMenus().map(m=>m.path).sort());
    let current=routes();
    const refresh=()=>{
      const next=routes();
      if(current===next)return;
      if((lock.current&&current!=='[]')||(done.current&&!accessible(done.current)))clear('메뉴 권한이 바뀌었습니다. 다시 요청하세요.');
      current=next;
    };
    const invalidate=()=>{if(native.current&&native.current!==screenSelection())clear('선택 행 또는 필터가 바뀌었습니다. 다시 요청하세요.');};
    window.addEventListener(selectionEvent,invalidate);
    const timer=initial?window.setTimeout(()=>void start(initial),0):undefined;
    document.addEventListener('visibilitychange',leave);
    window.addEventListener('cy-agent-menu-refresh',refresh);
    return ()=>{
      window.removeEventListener(selectionEvent,invalidate);
      window.clearTimeout(timer);discard();
      document.removeEventListener('visibilitychange',leave);
      window.removeEventListener('cy-agent-menu-refresh',refresh);
    };
  },[initial,clear,start,discard]);
  const finished=run?.done&&!busy&&!paused&&!repair;
  const review=finished&&needsChoice(run);
  const handoff=finished&&run.handoff;
  const verified=save.current?.state==='verified';
  const flagged=run?.results.some(s=>hold.has(s.state));
  const phase=external?'공개 조회':busy?'실행 중':repair?'재개 대기':paused?'일시 정지':saving?'저장 확인 중':verified?'원본 확인 완료':save.current?'결과 확인 필요':handoff?'승인 대기':review?'직접 확인 필요':flagged?'결과 확인 필요':finished?'실행 완료':'요청 대기';
  const resumable=/^(다시진행|이어서|재개|계속)(해줘|해주세요)?$/.test(text.replace(/\s/g,''));
  const submit=()=>{
    if(saving||repair)return;
    if(!paused&&canPause&&!save.current&&/^(잠깐|일단)?(멈춰|멈춰줘|일시정지|중지)$/.test(text.replace(/\s/g,''))){void pause();return;}
    if(!busy&&!paused&&!repair&&intake&&conversationTask(text)){
      // A fresh practice request picks its source from its own authorized form.
      // Never carry over selections (including a cleared one) from report tables.
      const newReview=!run&&!native.current&&!choice.current&&!screenSelection()?.ids.length&&conversationTask(text)==='bench';
      if(changedSelection.current||(selectionRequest(text)&&!newReview)||/^(?:그중|이중|그결과|같은조건)/.test(text.replace(/\s/g,''))){
        fail('기존 표의 선택을 다른 원장에 옮길 수 없습니다. 새 요청에서 기간과 대상을 명시해 주세요.');return;
      }
      clear();intake(text.trim());return;
    }
    if(!busy&&paused&&run&&!resumable)priorScope(describeScope(run));
    if(!busy)void start(text,carry,undefined,paused?(resumable?'resume':'revise'):undefined);
  };
  const [speechSession,resetSpeech]=useState(0);
  const reset=()=>{resetSpeech(n=>n+1);clear();input.current?.focus();};
  return <section className="cy-pilot" aria-label="Gemini 자율 실행">
    <header className="ap-header">
      <button type="button" className="ap-btn" disabled={saving} onClick={back}><ArrowLeft size={16}/>대화로</button>
      <span>가상 DEV</span>
      <button type="button" className="ap-btn" disabled={saving} onClick={reset}>새 요청</button>
    </header>
    <div className="ap-layout">
      <div className="ap-input">
        <h1><Sparkles size={22}/>Gemini 자율 실행</h1>
        <p>여러 메뉴의 자료를 한 번에 조회하고, 계산한 결과를 엑셀·PDF와 후속 업무로 연결하세요.</p>
        <form onSubmit={e=>{e.preventDefault();submit();}}>
          <textarea ref={input} aria-label="업무 요청" placeholder={finished&&!review?'다음 업무나 이어서 확인할 조건을 입력하세요':'지난달 팀별 공수와 현장별 공수를 대조하고 맞으면 엑셀로 만들어줘'}
            rows={4} maxLength={480} readOnly={(!!busy&&!canPause)||saving} value={text} onChange={e=>{resetSpeech(n=>n+1);edit(e.target.value);}}
            onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit();}}}/>
          <div>
            {finished&&!review?<label><input type="checkbox" checked={carry} onChange={e=>keep(e.target.checked)}/>이전 조건 유지</label>:<small>가상 자료 전용</small>}
            {canPause&&!save.current&&!paused&&!selectionChanged&&run&&<button type="button" className="ap-btn" onClick={()=>void pause()}>일시정지</button>}
            {busy?<button className="ap-btn ap-stop" type="button" onClick={()=>clear(cancelled)}><Square size={13}/>중단</button>:
              paused&&!text.trim()?<button type="button" className="ap-btn ap-main" onClick={()=>void start('다시 진행',false,undefined,'resume')}>다시 진행</button>:
              <button type="submit" className="ap-btn ap-main" disabled={saving||!text.trim()}>{paused?resumable?'다시 진행':'조건 반영':'실행'}<ArrowUpRight size={17}/></button>}
          </div>
        </form>
        <Dictation key={speechSession} disabled={saving||repair||(!!busy&&!canPause)} receive={edit} interrupt={canPause&&!selectionChanged&&!save.current?()=>void pause():undefined}/>
        {intake&&!run&&!busy&&!external&&!paused&&<PracticeMenu disabled={saving} choose={q=>{edit(q);input.current?.focus();}}/>}
        {intake&&!run&&!busy&&!external&&<div className="ap-files">
          <button className="ap-btn" type="button" onClick={()=>intake('영수증으로 경비 등록해줘')}>영수증 검토</button>
          <button className="ap-btn" type="button" onClick={()=>intake('신분증으로 작업자 등록해줘')}>신분증 검토</button>
        </div>}
        {picked&&<p role="status">{picked.ids.length}개 행 선택 · 기간을 입력하지 않으면 조회한 기간과 필터를 유지합니다.</p>}
        {error&&<p role="alert" className="ap-error">{error}</p>}
        {repair&&<button type="button" className="ap-btn ap-main" disabled={!!busy} onClick={()=>void start(asked,false,undefined,'recover')}>중단된 단계부터 재개</button>}
        {!paused&&!repair&&<PublicRead key={external?'public':'closed'} open={external} disabled={!!busy||saving}/>}
        {!paused&&!repair&&!selectionChanged&&!busy&&!saving&&features.includes('save')&&<ReportStyle run={run} play={()=>void start('지난번처럼')}/>}
        {features.includes('screenCheck')&&features.includes('save')&&<AgentInbox/>}
        {!paused&&features.includes('save')&&<details open={!busy&&!run} className="ap-examples ap-flows">
          <summary>여러 메뉴 연결하기</summary>
          <div>{flowExamples.map(([title,q])=><button type="button" key={q} disabled={!!busy||saving} className="ap-btn" title={q} onClick={()=>void start(q)}>
            {title}<ChevronRight size={14}/></button>)}</div>
        </details>}
        <details hidden={paused} open={!busy&&!run} className="ap-examples">
          <summary>예시로 실행하기</summary>
          <div>{examples.map(([title,q])=><button type="button" key={q} disabled={!!busy||saving} className="ap-btn" title={q} onClick={()=>void start(q)}>
            {title}<ChevronRight size={14}/></button>)}</div>
        </details>
        <small className="ap-note"><ShieldCheck size={16}/>저장·발급은 원본 선택과 확인을 거칩니다. 외부 발송은 실행하지 않습니다.</small>
      </div>
      <section className="ap-output" aria-label="실행 계획과 결과">
        <div className="ap-top"><h2><Workflow size={19}/>실행 계획</h2>
          <span className="ap-phase" data-warn={!!flagged||!!review||(!!handoff&&!verified)} data-done={!!finished}>{phase}</span></div>
        {asked&&<p className="ap-ask">{asked}</p>}
        <div role="status" className="ap-progress">{busy&&<><Loader2 size={16}/>{busy}</>}{notice}</div>
        {!run&&!busy&&<div className="ap-empty"><Workflow size={35}/><h3>요청한 업무가 여기에 펼쳐집니다</h3>
          <p>조회한 원본과 계산 결과를 단계별로 보여드립니다.<br/>요청한 조건에 맞으면 결과 파일도 준비합니다.</p></div>}
        {run&&<>
          <div className="ap-progress-count"><progress aria-label="확인한 실행 단계" value={run.results.length} max={run.plan.length}/>
            <span>{run.results.length} / {run.plan.length}단계</span></div>
          {before&&before!==describeScope(run)&&<small>변경 전 · {before}</small>}
          <div className="ap-context">{[run.selectionCount?('선택 '+run.selectionCount+'건'):'',run.criteria||[run.scope.month,run.scope.team,run.scope.site].filter(Boolean).join(' · '),run.when==='match'?'공수 일치 시 진행':run.when==='different'?'공수 불일치 시 진행':'',run.model].filter(Boolean).join(' · ')}</div>
          <ol>{run.plan.map((step,i)=>{
            const result=run.results.find(s=>s.tool===step.tool);
            const held=result&&hold.has(result.state);
            const evidence=finished&&!review&&run.reports.find(d=>d.key===step.tool);
            return <li key={step.tool} data-state={held?'held':result?'done':'pending'}>
              <span>{held?<CirclePause size={16}/>:result?<Check size={16}/>:i+1}</span>
              <div><strong>{step.title}</strong>{result&&<p>{verified&&step.tool.startsWith('draft')?'저장된 원본을 확인했습니다.':result.summary}</p>}
                {evidence&&<button type="button" className="ap-evidence" onClick={()=>reveal(evidence.key)}>근거 {evidence.rows.length}건 보기</button>}</div>
            </li>;
          })}</ol>
          {finished&&selectionChanged&&<p role="status">선택이 바뀌어 이전 파일을 닫았습니다. 받을 행을 확인하고 다시 실행하세요.</p>}
          {finished&&!selectionChanged&&<div className="ap-files">{run.files.map(f=>
            <button type="button" key={f} disabled={saving} className="ap-btn ap-main" onClick={()=>void start(asked,false,f)}><FileDown size={16}/>{fileLabel(f)} 받기</button>)}</div>}
          {handoff&&<HandoffPanel draft={handoff} save={save} cancel={reset}/>}
        </>}
      </section>
    </div>
    {finished&&run.joined&&<section className="cy-rp rp-embed ap-data ap-joined">
      <h2>{run.joined.title}</h2><p>{run.joined.note}</p>
      <ReportTable readOnly data={run.joined} choice="" disabled pick={()=>undefined}/>
    </section>}
    {finished&&run.reports.length>0&&(review?
      <ReportDesk key={run.id} features={features} path={run.reports[0].path} requestedScope={run.reports[0].scope}/>:
      <div className="cy-rp rp-embed ap-data">{run.reports.map(d=><details key={d.key} id={'cy-evidence-'+d.key}>
        <summary>{d.title} · {d.rows.length}건 원본 보기</summary>
        <p>{d.note}</p><ReportTable readOnly data={d} choice="" disabled={saving||!!busy} pick={()=>undefined}
          selected={picked?.key===d.key?picked.ids:[]}
          toggle={['site','team'].includes(d.key)&&!handoff?id=>toggle(d.key,id):undefined}/>
      </details>)}</div>)}
  </section>;
}
