import {useEffect,useMemo,useRef,useState} from 'react';
import {Check,ChevronDown,FileText,MessagesSquare,Table2} from 'lucide-react';
import {highlights,valueText} from './work/presentation.mjs';
import {pdfBytes} from './work/files.mjs';
import {reportChecks} from './work/quality.mjs';
import {logo} from './work/entry.mjs';

export function Steps({sources,loaded,blocked,error,report,waiting}){
  const result=!!report&&!error&&!blocked&&!waiting;
  const missing=!!report?.missing?.length,rows=report?.rows?.length||0;
  const checked=useMemo(()=>result&&rows&&!missing?reportChecks(report):null,[result,report,rows,missing]);
  const steps=[
    ['권한',blocked?'제한':'확인',!blocked],
    ['원장',error?'오류':blocked?'중지':sources?loaded+' / '+sources:'로컬',result],
    ['분석',result?(missing?'입력 필요':rows+'행'):'대기',result&&!missing],
    ['점검',checked?checked.failures?'보류':checked.unresolved?'확인 필요':'검사 완료':result&& !rows?'자료 확인':'대기',checked&&!checked.failures&&!checked.unresolved],
  ];
  return <ol className="task-steps" aria-label="작업 진행" aria-live="polite">
    {steps.map(([label,state,ok],i)=><li key={label} className={ok?'done':''}>
      <span>{ok?<Check size={14}/>:i+1}</span><div>{label}<b>{state}</b></div></li>)}
  </ol>;
}
export function Overview({report,requested=false}){
  const {headline,chart,scale,compare}=useMemo(()=>highlights(report),[report]);
  const [expanded,set]=useState(!!requested);
  useEffect(()=>{if(requested)set(true);},[requested,report]);
  if(!headline||report.separateCounts||!compare&&chart.length<2)return requested?
    <p role="status">비교 가능한 수치가 둘 이상 있는 표에서 그래프를 볼 수 있습니다.</p>:null;
  return <section className="data-insight">
    <button type="button" aria-expanded={expanded} onClick={()=>set(!expanded)}>
      <span>{headline.name}</span><strong>{headline.total!=null?'합계 '+valueText(headline.total):valueText(headline.min)+' ~ '+valueText(headline.max)}</strong>
      <small>그래프 {expanded?'닫기':'보기'}</small><ChevronDown size={15}/>
    </button>
    {expanded&&<div className="metric-bars">
      <p>표 순서 앞 {chart.length}개 수치 · 막대는 절댓값 기준{compare?' · 회색 전월 → 기준 월':''}{headline.gap?' · 미확인 '+headline.gap+'행 제외':''}</p>
      {chart.map(({index,label,value,prior})=><div key={index}>
        <span>{label}</span><svg viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden="true">
          <rect width="200" height="10" rx="5" fill="#e4ecf0"/>
          {Number.isFinite(prior)&&<rect width={Math.abs(prior)*200/scale} height="4" rx="2" fill="#728ca8"/>}
          <rect width={Math.abs(value)*200/scale} y={compare?5:0} height={compare?5:10} rx="3" fill={value<0?'#b54738':'#097f79'}/>
        </svg><b>{compare&&((Number.isFinite(prior)?valueText(prior):'미확인')+' → ')}{valueText(value)}</b></div>)}
    </div>}
  </section>;
}
export function Preview({report,auto=false}){
  const [open,toggle]=useState(auto);
  const [zoom,changeZoom]=useState(false);
  useEffect(()=>{toggle(auto);},[auto]);
  const [page,show]=useState(null);
  useEffect(()=>{
    if(!open)return;
    let alive=true;
    show(null);changeZoom(false);
    const valid=()=>alive&&!document.hidden&&navigator.onLine;
    pdfBytes(report,undefined,valid,image=>{if(valid())show({image,report});})
      .catch(()=>{if(valid())show({report,error:true});});
    return ()=>{alive=false;};
  },[open,report]);
  return <div className="preview-block">
    <button type="button" aria-expanded={open} onClick={()=>toggle(!open)}><FileText size={16}/>{open?'미리보기 닫기':'문서 미리보기'}</button>
    {open&&page?.image&&page.report===report&&<button type="button" onClick={()=>changeZoom(!zoom)}>{zoom?'폭에 맞추기':'크게 보기'}</button>}
    {open&&(page?.report!==report?<p role="status">보고서 첫 장을 준비하고 있습니다.</p>:page.error?<p role="alert">미리보기를 만들 수 없습니다.</p>:
      <figure><div><button type="button" className="zoom-page" aria-pressed={zoom} aria-label={zoom?'문서 축소':'문서 확대'} onClick={()=>changeZoom(!zoom)}>
        <img className="preview-page" src={page.image} alt={report.title+' 보고서 첫 장'}/>
        <img className="preview-logo" src={logo} alt=""/></button></div>
        <figcaption>첫 장을 누르면 {zoom?'축소':'확대'}됩니다. 엑셀에 상세 내역과 보고 요약 시트{report.sections?.length?', 점검표 '+report.sections.length+'개':''}가 포함됩니다.</figcaption></figure>)}
  </div>;
}
export function ChatLog({messages,history,clear}){
  const node=useRef(null);
  useEffect(()=>{if(node.current)node.current.scrollTop=node.current.scrollHeight;},[messages,history]);
  if(!messages.length&&!history.length)return null;
  return <section className="chat-log">
    <div><b>이 대화</b><button type="button" onClick={clear}>새 대화</button></div>
    <div role="log" ref={node} aria-label="대화 내역">
      {messages.length?messages.map((x,i)=><p key={i} className={x.me?'ask':'reply'}>{x.text}</p>):
        history.map((x,i)=><p key={i} className="reply">{x}</p>)}
    </div>
  </section>;
}
export function MobileTabs({page,select,docs}){
  return <div className="mobile-pages" role="group" aria-label="작업 화면">
    <button aria-pressed={page==='chat'} onClick={()=>select('chat')}><MessagesSquare size={16}/>업무 대화</button>
    <button aria-pressed={page==='result'} onClick={()=>select('result')}><Table2 size={16}/>분석 결과</button>
    <button aria-pressed={page==='docs'} disabled={!docs} onClick={()=>select('docs')}><FileText size={16}/>문서</button>
  </div>;
}
