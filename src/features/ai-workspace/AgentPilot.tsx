import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowUpRight,Check,ChevronRight,CirclePause,FileDown,Loader2,ShieldCheck,Sparkles,Square,Workflow} from 'lucide-react';
import type {Feature} from './AgentAccess';
import {hubRequest} from './workHubModel';
import {visibleMenus} from './menuWork';
import {downloadFile,FileKind} from './reportModel';
import {ReportTable} from './ReportTable';
import ReportDesk from './ReportDesk';
import HandoffPanel,{useHandoff} from './HandoffPanel';
import {explainFailure} from './recovery';
import {accessible,advance,examples,fetchDocument,fileLabel,flowExample,flowExamples,PlanRun,Prepared,receiveFile,stopRun,verifyPlan} from './agentPlan';
import './agentPilot.css';

type Props={initial?:string;back:()=>void;features:Feature[]};
const hold=new Set(['skip','empty','tie','different']);
const needsChoice=(r:PlanRun)=>r.results.some(step=>step.tool==='review'&&step.state==='ok');
const follow=/^(그중|그결과|같은조건|이어서|다시|이번엔|이번에는|해당|그대로|그걸)/;
const cancelled='실행을 중단했습니다. 다시 요청하면 원본부터 확인합니다.';
export default function AgentPilot({initial='',back,features}:Props){
  const [text,edit]=useState(()=>initial||(new URLSearchParams(window.location.search).get('flow')==='1'?flowExample:''));
  const [asked,ask]=useState('');
  const [run,show]=useState<PlanRun>();
  const save=useHandoff(run);
  const saving=save.locked;
  const [busy,wait]=useState('');
  const [error,fail]=useState('');
  const [notice,say]=useState('');
  const [carry,keep]=useState(false);
  const version=useRef(0),lock=useRef(false),ticket=useRef(''),done=useRef<PlanRun>();
  const input=useRef<HTMLTextAreaElement>(null);
  const prepared=useRef(new Map<FileKind,Prepared>());

  const discard=useCallback(()=>{
    ++version.current;lock.current=false;
    prepared.current.clear();
    stopRun(ticket.current);ticket.current='';done.current=undefined;
  },[]);
  const clear=useCallback((reason='')=>{
    discard();show(undefined);ask('');edit('');keep(false);wait('');say('');fail(reason);
  },[discard]);
  const start=useCallback(async(question:string,reuse=false,download?:FileKind)=>{
    const q=question.trim();
    if(!q||lock.current||document.hidden)return;
    const previous=done.current;
    const n=++version.current;
    const guard=()=>{if(n!==version.current||document.hidden)throw Error(cancelled);};
    const progress=(s:string)=>{if(n===version.current)wait(s);};
    lock.current=true;fail('');say('');
    try{
      if(download&&previous){
        wait('파일을 받기 전에 원본을 다시 확인합니다.');
        const name=await receiveFile(previous,download,guard,prepared.current.get(download));
        guard();say('다운로드 요청 완료 · '+name);return;
      }
      const inherit=reuse||follow.test(q.replace(/\s/g,''));
      if(inherit&&(!previous||needsChoice(previous)))throw Error('먼저 이어서 확인할 조회를 실행해 주세요.');
      wait('Gemini가 요청을 분석하고 사용할 도구를 선택합니다.');
      ask(q);edit('');show(undefined);keep(false);
      const reply=await hubRequest<PlanRun>('agentStart',{question:q,previous:inherit?previous?.id||'':''});
      if(n!==version.current||document.hidden){stopRun(reply.id);return;}
      stopRun(ticket.current);ticket.current=reply.id;done.current=undefined;
      prepared.current.clear();
      let current=verifyPlan(reply);
      show(current);
      while(!current.done){
        progress(current.turn?'이전 결과를 확인하고 다음 도구를 선택합니다.':'첫 번째 원본을 조회합니다.');
        current=await advance(current,guard,progress);
        guard();show(current);
      }
      if(current.files.length){
        for(const format of current.files){
          progress('원본과 대조한 뒤 '+fileLabel(format)+' 파일을 생성합니다.');
          const file=await fetchDocument(current,format,guard);
          guard();
          prepared.current.set(format,file);
          if(current.download&&current.files.length===1){
            downloadFile(file);say('다운로드 요청 완료 · '+file.name);
          }
        }
      }
      guard();done.current=current;
    }catch(e){
      if(n===version.current){
        if(download||ticket.current!==previous?.id){
          stopRun(ticket.current);ticket.current='';done.current=undefined;
          prepared.current.clear();
        }else show(previous);
        if(!done.current)show(undefined);
        edit(q);fail(explainFailure(e));
      }
    }finally{if(n===version.current){lock.current=false;wait('');}}
  },[]);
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
    const timer=initial?window.setTimeout(()=>void start(initial),0):undefined;
    document.addEventListener('visibilitychange',leave);
    window.addEventListener('cy-agent-menu-refresh',refresh);
    return ()=>{
      window.clearTimeout(timer);discard();
      document.removeEventListener('visibilitychange',leave);
      window.removeEventListener('cy-agent-menu-refresh',refresh);
    };
  },[initial,clear,start,discard]);
  const finished=run?.done&&!busy;
  const review=finished&&needsChoice(run);
  const handoff=finished&&run.handoff;
  const verified=save.current?.state==='verified';
  const flagged=run?.results.some(s=>hold.has(s.state));
  const phase=busy?'실행 중':saving?'저장 확인 중':verified?'원본 확인 완료':save.current?'결과 확인 필요':handoff?'승인 대기':review?'직접 확인 필요':flagged?'결과 확인 필요':finished?'실행 완료':'요청 대기';
  const submit=()=>{if(!saving)void start(text,carry);};
  const reset=()=>{clear();input.current?.focus();};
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
            rows={4} maxLength={480} readOnly={!!busy||saving} value={text} onChange={e=>edit(e.target.value)}
            onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit();}}}/>
          <div>
            {finished&&!review?<label><input type="checkbox" checked={carry} onChange={e=>keep(e.target.checked)}/>이전 조건 유지</label>:<small>가상 자료 전용</small>}
            {busy?<button className="ap-btn ap-stop" type="button" onClick={()=>clear(cancelled)}><Square size={13}/>중단</button>:
              <button type="submit" className="ap-btn ap-main" disabled={saving||!text.trim()}>실행<ArrowUpRight size={17}/></button>}
          </div>
        </form>
        {error&&<p role="alert" className="ap-error">{error}</p>}
        {features.includes('save')&&<details open={!busy&&!run} className="ap-examples ap-flows">
          <summary>여러 메뉴 연결하기</summary>
          <div>{flowExamples.map(([title,q])=><button type="button" key={q} disabled={!!busy||saving} className="ap-btn" title={q} onClick={()=>void start(q)}>
            {title}<ChevronRight size={14}/></button>)}</div>
        </details>}
        <details open={!busy&&!run} className="ap-examples">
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
          <div className="ap-context">{[run.scope.month,run.scope.team,run.scope.site,run.when==='match'?'공수 일치 시 진행':run.when==='different'?'공수 불일치 시 진행':'',run.model].filter(Boolean).join(' · ')}</div>
          <ol>{run.plan.map((step,i)=>{
            const result=run.results.find(s=>s.tool===step.tool);
            const held=result&&hold.has(result.state);
            return <li key={step.tool} data-state={held?'held':result?'done':'pending'}>
              <span>{held?<CirclePause size={16}/>:result?<Check size={16}/>:i+1}</span>
              <div><strong>{step.title}</strong>{result&&<p>{verified&&step.tool.startsWith('draft')?'저장된 원본을 확인했습니다.':result.summary}</p>}</div>
            </li>;
          })}</ol>
          {finished&&<div className="ap-files">{run.files.map(f=>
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
      <div className="cy-rp rp-embed ap-data">{run.reports.map(d=><details key={d.key}>
        <summary>{d.title} · {d.rows.length}건 원본 보기</summary>
        <p>{d.note}</p><ReportTable readOnly data={d} choice="" disabled pick={()=>undefined}/>
      </details>)}</div>)}
  </section>;
}
