import {useEffect,useState} from 'react';
import {Star,History,Layers,ArrowUpRight} from 'lucide-react';
import {audiences} from './work/presentation.mjs';
import {previews} from './work/previews.mjs';
import {permitted} from './work/catalog.mjs';
import {workflows} from './work/planner.mjs';
import {examples} from './work/engine.mjs';
import {work} from './work/catalog.mjs';
import {examplesForFlow} from './work/dialogue.mjs';
import {today} from './reports.mjs';
import {canRun,saveCondition,restoreCondition,preferences,preferenceKey,recipe,suggestions,starters,routineFor} from './work/preferences.mjs';
import {replayEntry} from './work/memory.mjs';

export function usePreferences(access){
  const [value,set]=useState(()=>preferences(null,access));
  const [storage,ready]=useState({key:'',remember:false});
  const [warning,warn]=useState('');
  useEffect(()=>{
    let alive=true;
    preferenceKey(access).then(key=>{
      if(!alive||!key)return;
      let raw=null;
      try{raw=JSON.parse(localStorage.getItem(key));}catch{}
      ready({key,remember:!!raw});
      if(raw)set(preferences(raw,access));
    }).catch(()=>{});
    return ()=>{alive=false;};
  },[access]);
  const change=(patch,remember=storage.remember)=>{
    const safe=preferences({...value,...patch},access);
    set(safe);
    if(!storage.key)return;
    try{
      if(remember)localStorage.setItem(storage.key,JSON.stringify(safe));
      else if(storage.remember)localStorage.removeItem(storage.key);
      ready({...storage,remember});warn('');
    }catch{warn('이 기기의 저장 설정을 변경하지 못했습니다.');}
  };
  return {value,change,storage,warning};
}
const label=key=>key==='margin'?'팀별 정산 수익률':workflows[key]?.name||work[key]?.label;
const shortTitle={brief:'오늘 브리핑',pay:'급여 마감',margin:'팀별 수익률',site:'현장 손익',stock:'자재 입출고',
  S041:'외부지원',S029:'경비 검토',S013:'내일 부족 인원',S010:'중복 출역',S063:'매출 잔액'};
export function QuickStarts({access,run,month,favorites}){
  const keys=favorites?starters(access,favorites):['brief','pay','margin','stock'].filter(k=>canRun(k,access));
  if(favorites&&!favorites.length&&/팀장|반장/.test(access.title)&&access.views.includes('daily'))keys.splice(0,keys[0]==='S010'?1:0,'attendance');
  const actions=keys.slice(0,favorites?3:4).map(key=>[key,key==='attendance'?'오늘 출역 인원':shortTitle[key]||label(key)]);
  if(!actions.length)return null;
  return <div className="quick-start" role="group" aria-label="자주 쓰는 분석">
    {actions.map(([key,title])=><button type="button" key={key} onClick={()=>run(
      key==='attendance'?'오늘 출역 인원 보여줘':key==='brief'?examplesForFlow.brief:key==='margin'?month+' 전체 팀 수익률 보여줘':workflows[key]?month+' '+examplesForFlow[key]:
        key==='S041'?month+' 외부지원 내역을 현장별로 보여줘':key==='S029'?month+' 경비 중 확인이 필요한 것만 보여줘':examples.get(key).ask
    )}>{title}</button>)}
    {actions.some(([k])=>k!=='brief'&&(workflows[k]||['margin','S041','S029'].includes(k)))&&<small>월별 분석 기준 {month}</small>}
  </div>;
}

export default function Desk({access,trail,go,run,task,prefs,disabled,children,format}){
  const {value,change,storage,warning}=prefs;
  const {stars,audience}=value;
  const current=recipe(task);
  const routine=routineFor(task,access,current==='brief'?'today':'current',format);
  const condition=saveCondition(task,access);
  const savedJob=restoreCondition(value.condition,access,today());
  const launch=key=>run(key==='margin'?'팀별 정산 수익률 보여줘':examplesForFlow[key]||examples.get(key)?.ask);
  const star=k=>change({stars:stars.includes(k)?stars.filter(x=>x!==k):[k,...stars]});
  const group=keys=>keys.map(k=><div className="recipe" key={k}><button disabled={disabled} onClick={()=>launch(k)}>{label(k)}</button>
    <button disabled={!stars.includes(k)&&stars.length>=8} aria-label={label(k)+' 즐겨찾기'} aria-pressed={stars.includes(k)} onClick={()=>star(k)}><Star size={15}/></button></div>);
  return <aside className="panel side-tools" aria-label="내 업무">
    {value.routine&&<button type="button" className="usual" disabled={disabled} onClick={()=>run('평소처럼 해줘')}>평소처럼 · {label(value.routine.key)}
      <small>{{last:'지난달',current:'이번 달',today:'오늘',lastWeek:'지난주'}[value.routine.when]} · {audiences[value.routine.audience]}
      {{both:' · 엑셀과 PDF',pdf:' · PDF',xlsx:' · 엑셀'}[value.routine.format]}</small></button>}
    <details>
      <summary><Layers size={16}/> 내 업무 · {access.title||'개인'} </summary>
      <p>즐겨찾기　{stars.length} / 8</p>
      {routine&&<div className="routine-setup">
        <strong>‘평소처럼’으로 {label(current)} 반복</strong>
        <small>누를 때마다 최신 자료를 조회합니다. 자동 실행하지 않습니다.</small>
        <button type="button" disabled={disabled} onClick={()=>change({routine})}>{current==='brief'?'오늘 기준':'이번 달 기준'} 기억</button>
        {current!=='brief'&&<button type="button" disabled={disabled} onClick={()=>change({routine:{...routine,when:'last'}})}>지난달 기준 기억</button>}
        {current==='S041'&&<>
          <button type="button" disabled={disabled} onClick={()=>change({routine:{...routine,when:'today'}})}>오늘 기준 기억</button>
          <button type="button" disabled={disabled} onClick={()=>change({routine:{...routine,when:'lastWeek'}})}>지난주 기준 기억</button>
        </>}
      </div>}
      {value.routine&&<button className="save-fav" onClick={()=>change({routine:null})}>반복 업무 지우기</button>}
      {group(stars)}
      {current&&canRun(current,access)&&!stars.includes(current)&&stars.length<8&&
        <button className="save-fav" onClick={()=>star(current)}>＋ 현재 업무 추가</button>}
      <p>직책별 추천</p>{group(suggestions(access).filter(k=>!stars.includes(k)))}
      <details className="library"><summary>복합 분석 목록</summary>{group([...Object.keys(workflows),'margin'].filter(k=>canRun(k,access)))}</details>
      <details className="library"><summary>승인 전 미리보기</summary>
        <small>화면 전용 · 미반영</small>
        {Object.values(previews).filter(x=>permitted(access,x.source)).map(x=>
          <button className="recent" key={x.id} disabled={disabled} onClick={()=>run(x.label+' 승인 전 미리보기')}>{x.label}</button>)}
      </details>
      <label>기본 보고 양식<select value={audience} onChange={e=>change({audience:e.target.value})}>
        {Object.entries(audiences).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      {condition&&<button className="save-fav" disabled={disabled} onClick={()=>change({condition})}>현재 월·분석 조건 기억</button>}
      {savedJob&&<><button className="recent" disabled={disabled} onClick={()=>go(savedJob)}>{label(value.condition.key)}
        <small>{value.condition.month} 조건 다시 조회</small></button>
        <button className="save-fav" onClick={()=>change({condition:null})}>기억한 조건 삭제</button></>}
      <label className="memory-opt"><input type="checkbox" disabled={!storage.key} checked={storage.remember}
        onChange={e=>change({},e.target.checked)}/>이 기기에 즐겨찾기·반복 업무·양식·월 조건 기억</label>
      {warning&&<small role="alert">{warning}</small>}
      {!!trail.length&&<><p><History size={14}/> 이 대화의 이전 결과</p>
        {trail.slice(0,5).map((x,i)=><button className="recent" key={i} disabled={disabled} onClick={()=>go(replayEntry(x))}>
          {x.title} <ArrowUpRight size={13}/><small>{x.query.from} 기준 다시 조회</small></button>)}</>}
    </details>
    {children}
  </aside>;
}
