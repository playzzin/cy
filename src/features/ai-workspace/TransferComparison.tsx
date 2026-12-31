import React,{useState} from 'react';
import {ArrowRight,Building2,CarFront,ChevronDown,CreditCard,LockKeyhole} from 'lucide-react';
import {Choice,Entry,group,labels,money,Period,Plan,View} from './billingTransferModel';

export const symbols={room:Building2,vehicle:CarFront,card:CreditCard};
export const explanation:Record<Choice['kind'],string>={
  room:'월세·관리비·인터넷은 구간별 균등, 전기·가스·수도는 일수 비례',
  vehicle:'월정액은 계약 구간의 일수 비례, 경비는 사용일 기준',
  card:'카드 승인일 기준. 사용일이 불명확한 건은 보류'
};
const statuses={fixed:'확정·마감',hold:'보류',move:'이동',split:'분할',keep:'유지'};
function countText(t:{count:number;afterCount:number},reverse:boolean){
  const [from,to]=reverse?[t.afterCount,t.count]:[t.count,t.afterCount];
  return from===to?from+'건':from+'건 → '+to+'건';
}
const dates=(p:Period)=>p.start===p.end?p.start||'일자 미상':p.start+' ~ '+p.end;
function Timeline({name,periods}:{name:string;periods:Period[]}){
  return <div className="bt-track"><strong>{name}</strong>{periods.map(p=>
    <span key={p.start}><b>{p.team}</b> {dates(p)}</span>)}</div>;
}
function Movement({entry:e,reverse}:{entry:Entry;reverse:boolean}){
  const before=<span>{e.from} · {money(e.amount)}</span>;
  const after=<div>{e.parts.map(p=><span key={p.start}>{p.team} · {money(p.amount)} <small>{dates(p)}</small></span>)}</div>;
  return <li className="bt-row">
    <div><b>{e.label}</b> <em data-state={e.state}>{e.moved&&reverse?'복원':statuses[e.state]}</em><small>{e.reason}</small></div>
    {e.moved>0?<div className="bt-change">{reverse?after:before}<ArrowRight size={15} aria-label="변경 후"/>{reverse?before:after}</div>:after}
  </li>;
}
function AssetDetails({v,reverse,saved}:{v:View;reverse:boolean;saved:boolean}){
  const Icon=symbols[v.kind];
  return <section className="bt-detail" aria-label={v.name+' 상세'}>
    <div className="bt-inline"><Icon size={20}/><h2>{v.name}</h2>
      <em data-state={v.hold?'hold':'move'}>{v.hold?'보류':reverse?'복원'+(saved?' 기록':' 예정'):saved?'반영 기록':'반영 예정'}</em></div>
    {v.hold&&<p className="bt-warn">{v.hold} · 이 자산은 청구팀 이력과 청구 내역을 모두 유지합니다.</p>}
    <p>{explanation[v.kind]}</p>
    <div className="bt-timeline">
      <Timeline name="변경 전" periods={reverse?v.after:v.before}/>
      {!v.hold&&<Timeline name={reverse?'복원 후':'변경 후'} periods={reverse?v.before:v.after}/>}
    </div>
    {v.totals.map((t,i)=><details key={t.month} open={i===1}>
      <summary><span><b>{t.month}</b> · {countText(t,reverse)}
        <small>확정·마감 {t.fixed}건 · {money(t.amount)}</small></span>
        <strong>{reverse?'복원':'이동'} {money(t.moved)}</strong><ChevronDown size={16}/></summary>
      <div className="bt-breakdown">{t.teams.map(g=><span key={g.team}><b>{g.team}</b> {money(reverse?g.after:g.before)} → {money(reverse?g.before:g.after)}</span>)}</div>
      {!t.count?<p>이 달의 청구가 없습니다.</p>:<ul>{v.entries.filter(e=>e.month===t.month).map((e,index)=>
        <Movement key={index} entry={e} reverse={reverse}/>)}</ul>}
    </details>)}
  </section>;
}
export function TransferComparison({plan,saved}:{plan:Plan;saved:boolean}){
  const [index,setIndex]=useState(0);
  const {months,ready,held,moved}=group(plan);
  const {views,reverse}=plan;
  return <>
    <div className="bt-banner">
      <div><span>{plan.day} 적용 · {reverse?'되돌리기':saved?'승인 내역':'변경안'}</span>
        <strong>{reverse?plan.to:plan.from} <ArrowRight size={20} aria-label="에서"/> {reverse?plan.from:plan.to}</strong></div>
      <div><span>세 달 합산 {reverse?'복원':'이동'} 금액</span><strong aria-label="세 달 합산 금액">{money(moved)}</strong></div>
    </div>
    <div className="bt-months" aria-label="선택한 자산의 세 달 합계">
      {months.map((m,i)=><div key={m.month} className={i===1?'bt-current':''}>
        <div><b>{m.month}</b><small>{['이전 달','변경 월','다음 달'][i]}</small></div>
        <strong>{money(m.amount)}</strong>
        <small>{countText(m,reverse)} · 확정·마감 {m.fixed}건</small>
        <span>{reverse?'복원':'이동'} {money(m.moved)}</span>
      </div>)}
    </div>
    <p className="bt-rule"><LockKeyhole size={15}/>청구 총액은 유지됩니다. {reverse?'분할한 청구는 복원 시 원래 건수로 합쳐집니다.':'월 중간에 나뉜 항목은 두 건으로 집계합니다.'}</p>
    <div className="bt-section-head"><h2>자산별 대조</h2><b>{reverse?'복원':saved?'반영':'변경 가능'} {ready}건 · 보류 {held}건</b></div>
    <div className="bt-tabs" role="group" aria-label="자산별 상세 선택">{views.map((v,i)=>{
      const Icon=symbols[v.kind];
      return <button key={v.id} type="button" aria-pressed={index===i} onClick={()=>setIndex(i)}>
        <Icon size={17}/>{v.name}<strong>{v.hold?'보류':money(v.totals.reduce((n,t)=>n+t.moved,0))}</strong>
      </button>;
    })}</div>
    {views.filter(v=>v.hold).map(v=><p className="bt-warn" key={v.id}>{labels[v.kind]} · {v.name} 보류 — {v.hold}</p>)}
    <AssetDetails key={views[index].id} v={views[index]} reverse={reverse} saved={saved}/>
  </>;
}
