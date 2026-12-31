import React,{useState} from 'react';
import {ArrowRight,CheckCircle2,ChevronDown,FileSearch,ShieldAlert,Sparkles} from 'lucide-react';
import {amount,causes,day,delta,Entry,Finding,Guide,kst,statuses,View} from './balanceModel';

const entry=(r:Entry|null)=>{
  if(!r)return '행 없음';
  const type=r.advance?'선수금':r.total<0?'감액':r.total>0?'계산서':'입금';
  return [r.deleted?'취소됨':'',type+' '+amount(r.total||r.paid),r.total>0&&r.paid?'자체 입금 '+amount(r.paid):'',
    r.target?'연결 '+r.target:!r.total?'연결 없음':'',r.date].filter(Boolean).join(' · ');
};
function Evidence({item}:{item:Finding}){
  return <div className="bw-evidence">
    <div className="bw-math">
      <b>금액 근거</b><b>저장 당시</b><b>비교 시점</b>
      {([['amount','계산서'],['paid','입금'],['credit','적용 감액'],['balance','잔액']] as const).map(([k,label])=>
        <React.Fragment key={k}><span>{label}</span><span>{amount(item.before?.[k])}</span><span>{amount(item.after?.[k])}</span></React.Fragment>)}
    </div>
    <strong>원장과 변경 이력</strong>
    {item.trace.map(t=><div className="bw-trace" key={t.id}>
      <div className="pc-line"><b>{t.id}</b><span>{!t.verified?'변경 근거 불충분':t.events.length?'변경 전후 일치':'기록 일치'}</span></div>
      <div>저장 당시 · {entry(t.old)}</div>
      {t.events.map(e=><div className="bw-event" key={e.id}>
        <div>{kst(e.at)} · {e.id}</div>
        {e.valid?<>{entry(e.before)}<br/>→ {entry(e.after)}</>:'이력과 거래 행의 ID를 확인하세요.'}
      </div>)}
      <div>비교 시점 · {entry(t.live)}</div>
    </div>)}
  </div>;
}
function Row({item}:{item:Finding}){
  const held=item.status==='hold';
  return <details className="pc-card bw-row" data-status={item.status}>
    <summary>
      <div className="bw-origin">
        <div><span className="bw-badge">{statuses[item.status]}</span><small>{item.invoice}</small></div>
        <strong>{item.name}</strong> <small>{item.partner}</small>
        <p>{item.causes.map(k=>causes[k]).join(' · ')||'거래 행 대조'}</p>
      </div>
      <div className="bw-sums">
        <div><small>저장 당시</small><b>{amount(item.before?.balance)}</b></div>
        <ArrowRight size={15} aria-hidden/>
        <div><small>{held?'잠정 잔액':'비교 잔액'}</small><b>{amount(item.after?.balance)}</b></div>
      </div>
      <span className="bw-expand">근거 <ChevronDown size={15} aria-hidden/></span>
      {held&&<div className="bw-reason"><ShieldAlert size={15}/>{item.reason} 합계에서 제외했습니다.</div>}
    </summary>
    <Evidence item={item}/>
  </details>;
}
const tabs={all:'전체',returned:'재등장 후보',hold:'정정 보류',other:'기타 변동'};
type Filter=keyof typeof tabs;
export function BalanceReport({view,guide,ask,busy}:{view:View;guide?:Guide;ask?:()=>void;busy:boolean}){
  const [filter,setFilter]=useState<Filter>('all');
  const counts={all:view.findings.length,returned:view.returned,hold:view.held,other:view.findings.length-view.held-view.returned};
  const filtered=view.findings.filter(x=>filter==='all'||(filter==='other'?!['returned','hold'].includes(x.status):filter===x.status));
  const diff=view.liveTotal-view.oldTotal;
  const onlyHeld=view.held>0&&view.held===view.findings.length&&view.unchanged===0;
  if(!view.available)return <div className="pc-card pc-empty"><FileSearch size={22}/>비교할 자료가 없습니다.</div>;
  return <div className="pc-report">
    <section className="bw-summary" aria-label="미수금 비교 요약">
      <div className="pc-line"><strong>{view.label}</strong><span>거래 기준일 {view.asOf}</span></div>
      {onlyHeld?<p className="bw-no-sum">확인 가능한 합계가 없습니다. 아래의 정정 보류 사유를 확인하세요.</p>:<div className="bw-amounts">
        <div><span>{day(view.baseAt)} 저장본</span><strong>{amount(view.oldTotal)}</strong></div>
        <ArrowRight aria-hidden size={19}/>
        <div><span>비교 잔액</span><strong>{amount(view.liveTotal)}</strong></div>
      </div>}
      <div className="pc-line bw-delta"><b>{onlyHeld?'증감 확인 보류':'증감 '+delta(diff)}</b><span>변동 없음 {view.unchanged}건 · 보류 {view.held}건 합계 제외</span></div>
    </section>
    <div className="pc-line">
      <h2>확인할 내역</h2>
      {ask&&view.findings.some(x=>x.causes.length>0)&&<button type="button" className="pc-gem" disabled={busy} onClick={ask}><Sparkles size={15}/>Gemini 확인 순서 추천</button>}
    </div>
    {guide&&<div className="pc-card pc-guide" role="status"><strong><Sparkles size={16}/>추천 확인 순서</strong>
      <ol>{guide.map(g=><li key={g.code}><b>{causes[g.code]}</b> · {g.text}</li>)}</ol>
      <p>항목 분류와 고정 설명만 사용했습니다. 금액과 판정은 바뀌지 않습니다.</p></div>}
    <div className="pc-filters" role="group" aria-label="결과 필터">{(Object.keys(tabs) as Filter[]).map(k=>
      <button type="button" key={k} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{tabs[k]} {counts[k]}</button>)}</div>
    {filtered.length?filtered.map(x=><Row key={x.invoice} item={x}/>):<div className="pc-card pc-empty">
      <CheckCircle2 size={22}/>{counts.all?'이 분류에 해당하는 거래가 없습니다.':'잔액 변동이나 확인이 필요한 거래가 없습니다.'}</div>}
    <p>완납은 계산서별 잔액 0원을 뜻합니다. 변경 이력은 원인 후보이며 실제 입금 여부는 별도 증빙으로 확인하세요.</p>
  </div>;
}
