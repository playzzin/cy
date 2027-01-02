import {useEffect,useState} from 'react';
import {today,monthRange} from './reports.mjs';
import {watchWorkSource} from './live.mjs';
import {stepSpec} from './work/planner.mjs';
import {permitted} from './work/catalog.mjs';
import {active,plus} from './work/common.mjs';
import {analyze} from './work/engine.mjs';
import {late} from './work/inventory.mjs';
import {serviceChecks} from './work/quality.mjs';
import {examplesForFlow} from './work/dialogue.mjs';

const signalsFor=access=>['S005','unclosed','S029','S066','late'].filter(k=>stepSpec(k).sources.every(s=>permitted(access,s)));
// Small, account-scoped signals only. No chat completion, background fetch,
// independent action or saved snapshot. The full briefing is user-initiated.
export function signalReport(access,day,readings){
  return signalsFor(access).flatMap(code=>{
    const {sources}=stepSpec(code);
    const label={S005:'오늘·기한 경과 업무',unclosed:'어제 미확정 일보',S029:'이달 미승인 경비',S066:'기성·청구 검토',late:'출고 반납 기한 경과'}[code];
    const item={label,code};
    if(sources.some(k=>readings[k]?.error))return [{...item,state:'연결 확인'}];
    if(sources.some(k=>!readings[k]?.rows))return [{...item,state:'조회 중'}];
    if(sources.every(k=>!readings[k].rows.length))return [{...item,state:'원장 0건'}];
    const data=Object.fromEntries(sources.map(k=>[k,readings[k].rows]));
    try{
      serviceChecks(data);
      if(code==='late'){
        const r=late(data,{day}),count=r.rows.length;
        return [{...item,count,state:count?count+'건':r.review?'기한 확인':'해당 없음'}];
      }
      const result=code==='unclosed'?null:analyze({id:code,day,...monthRange(day.slice(0,7))},data,access);
      if(code==='S066'&&!data.progress.length)return [{...item,state:'기성 0건'}];
      const count=code==='S066'?result.rows.filter(r=>r[4]!=='일치').length:code==='S005'?result.rows.filter(r=>['기한 지남','오늘'].includes(r[4])).length:
        code==='S029'?result.rows.reduce((n,r)=>n+r[1],0):
          data.daily.filter(r=>active(r)&&r.date===plus(day,-1)&&!['확정','confirmed'].includes(r.status)).length;
      return [{...item,count,state:count?count+'건':'해당 없음'}];
    }catch{return [{...item,state:'점검 보류'}];}
  });
}
export function morningSignals(access,signals){
  const order=/경리|회계|사무/.test(access.title)?['S029','S066','S005','unclosed','late']:
    /자재|창고/.test(access.title)?['late','S005','unclosed','S029','S066']:
    /대표|경영|이사/.test(access.title)?['S066','unclosed','S005','S029','late']:['unclosed','S005','S029','late','S066'];
  const score=s=>(s.count?0:/보류|연결|기한 확인/.test(s.state)?10:20)+order.indexOf(s.code);
  return [...signals].sort((a,b)=>score(a)-score(b));
}
export default function Briefing({access,run,disabled,focus}){
  const [day,setDay]=useState(today);
  useEffect(()=>{
    const tick=setInterval(()=>setDay(today()),30000);
    return ()=>clearInterval(tick);
  },[]);
  const [current,update]=useState({});
  useEffect(()=>{
    let active=true;
    const stops=[...new Set(signalsFor(access).flatMap(code=>stepSpec(code).sources))].map(k=>{
      const date=plus(day,-1);
      const range=k==='daily'?{from:date,to:date}:monthRange(day.slice(0,7));
      const notify=value=>{if(active)update(prev=>({...prev.day===day?prev:{},day,[k]:value}));};
      try{return watchWorkSource(access,k,range,notify);}
      catch{notify({error:true});return ()=>{};}
    });
    return ()=>{active=false;stops.forEach(off=>off?.());};
  },[access,day]);
  const signals=morningSignals(access,signalReport(access,day,current.day===day?current:{}));
  if(!signals.length)return null;
  return <section className="morning" aria-label="업무 알림">
    <b>오늘의 브리핑</b> <small>{day.slice(5).replace('-','.')}</small>
    {signals.map(s=><button className="signal-line" key={s.code} disabled={disabled||!focus||s.state==='조회 중'}
      onClick={()=>focus(s.code)}>{s.label}<strong className={s.count?'attention':''}>{s.state}</strong></button>)}
    <button disabled={disabled} onClick={()=>run(examplesForFlow.brief)}>업무 브리핑 열기 →</button>
  </section>;
}
