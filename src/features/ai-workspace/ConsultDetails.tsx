import React,{useState} from 'react';
import {ArrowUpRight,CalendarClock,CheckCircle2,ExternalLink,FileSearch,RefreshCw,Send,ShieldCheck} from 'lucide-react';
import {Detail,Letter,openStatus,reviewLink,Row,stateLabels} from './billingConsultModel';
import {Desk,money,stamp} from './billingTransferModel';

export function LetterView({row}:{row:Letter}){
  return <section className="bc-letter">
    <div className="bc-flex"><h2><Send size={17}/>{row.reviewer}에게 보낼 내용</h2><span>가상 회신함 전용</span></div>
    <p>{row.body}</p>
    <div className="bc-tags"><span><CalendarClock size={16}/>회신 기한 {stamp(row.deadline)} KST</span>
      <span><FileSearch size={16}/>원본 링크 · 요청 {row.id.slice(0,8)}</span></div>
    <small>원본 링크는 지정한 계정에서 권한을 확인한 뒤 열립니다. 금액과 원장 본문은 요청문에 포함되지 않습니다.</small>
  </section>;
}
export function Badge({row}:{row:Row}){
  return <b className="bc-badge" data-phase={row.status}>{stateLabels[row.status]}</b>;
}
type Props={row:Detail;desk:Desk;busy:boolean;refresh:()=>void;reply:(choice:string)=>void;withdraw:()=>void;
  review:()=>void;receipt:()=>void;expired:boolean;stale:boolean};
export function ConsultDetails({row,desk,busy,refresh,reply,withdraw,review,receipt,expired,stale}:Props){
  const [choice,setChoice]=useState(''),[checked,setChecked]=useState(false),[asking,setAsking]=useState(false);
  const incoming=row.incoming,waiting=row.status==='waiting',canReview=row.status==='replied'||row.status==='reviewing';
  const team=(id:string)=>desk.teams.find(t=>t.id===id)?.name||'확인 필요';
  const selected=row.comparison.find(t=>t.id===choice);
  const link=reviewLink(row.id);
  const locked=busy||expired||stale;
  return <div className="bc-details">
    <div className="bc-flex">
      <div><h2><Badge row={row}/>{row.day} 적용 · {row.count}개 자산</h2>
        <p>요청 {row.id.slice(0,8)} · {stamp(row.sentAt)} 접수 · {stamp(row.deadline)}까지</p></div>
      <button disabled={busy} onClick={refresh}><RefreshCw size={15}/>{incoming?'원본 다시 확인':'회신 새로고침'}</button>
    </div>
    {expired?<p className="bc-alert">기한이 지났습니다. 새 요청으로 다시 확인하세요.</p>:
      openStatus(row)&&!incoming&&waiting?<section className="bc-launch">
        <div><h2>가상 담당자의 회신을 기다리고 있습니다</h2>
          <p>새 탭에서 후보를 선택하고 회신한 뒤, 이 화면에서 회신을 새로고침하세요.</p></div>
        {link&&<a className="bc-primary" href={link} target="_blank" rel="noreferrer noopener">담당자 탭 열기 <ExternalLink size={16}/></a>}
      </section>:null}
    {row.status==='declined'&&<p className="bc-alert">담당자가 반려했습니다. 원장은 변경되지 않았습니다.</p>}
    {row.status==='cancelled'&&<p className="bc-alert">요청자가 회수했습니다. 회신과 변경안 검토가 종료됐습니다.</p>}
    {row.status==='expired'&&<p className="bc-alert">회신 또는 검토 기한이 만료되었습니다. 이 요청으로는 저장할 수 없습니다.</p>}
    {row.answer&&<div className="bc-response"><CheckCircle2 size={18}/><div>
      <b>담당자 회신 · {row.answer}</b><p>{stamp(row.answeredAt)} 회신
        {row.status==='applied'?' · '+stamp(row.appliedAt)+' 반영 이력 있음':' · 회신만으로 원장은 바뀌지 않습니다.'}</p>
    </div></div>}
    {openStatus(row)&&(row.changed||row.afterReply)&&<div role="alert" className="bc-alert">
      {row.afterReply?'회신 후':'요청 후'} 청구 자료나 마감 상태가 바뀌었습니다. 아래는 최신 원장으로 다시 계산한 결과입니다.</div>}
    <section className="bc-original">
      <h2><FileSearch size={18}/>{row.status==='applied'?'현재 청구팀 · 요청 당시 ':'원본 대조 · 기존 '}{team(row.conditions.from)}</h2>
      <div className="bc-sources">{row.sources.map(s=>{
        const active=s.history.find(h=>h.startDate<=row.day&&row.day<=h.endDate);
        return <details key={s.id}><summary>{s.name} · {active?team(active.teamId):'이력 확인 필요'}</summary>
          {s.history.map(v=><p key={v.teamId+v.startDate}>{v.startDate} ~ {v.endDate} · {team(v.teamId)}</p>)}</details>;
      })}</div>
      {openStatus(row)&&!expired&&<>
        <p>적용 월 전후 세 달의 이동 예상액입니다. 마감·확정된 금액은 이동하지 않습니다.</p>
        <div className="bc-compare">{row.comparison.map(t=><section key={t.id} data-held={t.held>0}>
          <div className="bc-flex"><strong>{t.name}</strong><small>{t.held?'자산 '+t.held+'개 보류':'전체 검토 가능'}</small></div>
          <strong className="bc-amount">{money(t.moved)}</strong>
          {t.reasons.map(r=><p key={r}>{r}</p>)}
        </section>)}</div>
      </>}
    </section>
    {incoming&&waiting&&!expired&&<section className="bc-decision">
      <fieldset disabled={locked}><legend>어느 팀에 청구할까요?</legend>
        {[...row.options,{id:'decline',name:'반려'}].map(t=><label key={t.id} data-on={choice===t.id}>
          <input type="radio" name="billing-choice" value={t.id} checked={choice===t.id}
            onChange={()=>{setChoice(t.id);setChecked(false);}}/>{t.name}</label>)}
      </fieldset>
      {!!selected?.held&&<p className="bc-alert">선택한 팀에 보류 자산이 있습니다. 회신해도 마감 내역은 보호됩니다.</p>}
      <label className="bc-check"><input type="checkbox" disabled={locked||!choice} checked={checked}
        onChange={e=>setChecked(e.target.checked)}/>원본과 회신 내용을 확인했습니다.</label>
      <button className="bc-primary" disabled={locked||!choice||!checked} onClick={()=>reply(choice)}>
        {choice==='decline'?'반려 회신 보내기':selected?selected.name+' 선택 회신':'후보를 선택하세요'}</button>
    </section>}
    {!incoming&&canReview&&!expired&&<div className="bc-launch">
      <div><h2>최신 원장으로 새 변경안 만들기</h2>
        <p>기존 검토안은 만료 처리되며, 세 달 비교 후 직접 승인해야 반영됩니다.</p></div>
      <button className="bc-primary" disabled={locked} onClick={review}>회신 반영 후 다시 비교 <ArrowUpRight size={16}/></button>
    </div>}
    {!incoming&&row.appliedId&&<button className="bc-primary" disabled={busy} onClick={receipt}>
      <ShieldCheck size={16}/>반영 결과와 원장 대조</button>}
    {!incoming&&openStatus(row)&&!expired&&(asking?<div className="bc-actions">
      <b>회수하면 대기 중인 검토안도 사용할 수 없습니다.</b>
      <button disabled={busy} onClick={()=>setAsking(false)}>요청 유지</button>
      <button disabled={locked} onClick={withdraw}>회수 확인</button>
    </div>:<button disabled={locked} onClick={()=>setAsking(true)}>요청 회수</button>)}
  </div>;
}
