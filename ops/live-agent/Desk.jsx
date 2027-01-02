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
import {canRun,saveCondition,restoreCondition,preferences,preferenceKey,recipe,suggestions} from './work/preferences.mjs';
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
export function QuickStarts({access,run,month}){
  const quick=[['brief','오늘 브리핑'],['pay','급여 마감'],['margin','팀별 수익률'],['stock','자재 입출고']];
  const actions=quick.filter(([key])=>canRun(key,access));
  if(!actions.length)return null;
  return <div className="quick-start" role="group" aria-label="자주 쓰는 분석">
    {actions.map(([key,title])=><button type="button" key={key} onClick={()=>run(
      key==='brief'?examplesForFlow.brief:month+' '+(key==='margin'?'전체 팀 수익률 보여줘':examplesForFlow[key])
    )}>{title}</button>)}
    {actions.some(([k])=>k!=='brief')&&<small>월별 분석 기준 {month}</small>}
  </div>;
}

export default function Desk({access,trail,go,run,task,prefs,disabled,children}){
  const {value,change,storage,warning}=prefs;
  const {stars,audience}=value;
  const current=recipe(task);
  const condition=saveCondition(task,access);
  const savedJob=restoreCondition(value.condition,access,today());
  const launch=key=>run(key==='margin'?'팀별 정산 수익률 보여줘':examplesForFlow[key]||examples.get(key)?.ask);
  const star=k=>change({stars:stars.includes(k)?stars.filter(x=>x!==k):[k,...stars]});
  const group=keys=>keys.map(k=><div className="recipe" key={k}><button disabled={disabled} onClick={()=>launch(k)}>{label(k)}</button>
    <button disabled={!stars.includes(k)&&stars.length>=8} aria-label={label(k)+' 즐겨찾기'} aria-pressed={stars.includes(k)} onClick={()=>star(k)}><Star size={15}/></button></div>);
  return <aside className="panel side-tools" aria-label="내 업무">
    {children}
    <details open={typeof window!=='undefined'&&window.matchMedia?.('(min-width: 1200px)').matches}>
      <summary><Layers size={16}/> 내 업무 · {access.title||'개인'} </summary>
      <p>즐겨찾기　{stars.length} / 8</p>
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
        onChange={e=>change({},e.target.checked)}/>이 기기에 즐겨찾기·양식·선택 월과 조건 기억</label>
      {warning&&<small role="alert">{warning}</small>}
      {!!trail.length&&<><p><History size={14}/> 이 대화의 이전 결과</p>
        {trail.slice(0,5).map((x,i)=><button className="recent" key={i} disabled={disabled} onClick={()=>go(replayEntry(x))}>
          {x.title} <ArrowUpRight size={13}/><small>{x.query.from} 기준 다시 조회</small></button>)}</>}
    </details>
  </aside>;
}
