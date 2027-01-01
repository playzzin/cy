import React,{useState} from 'react';
import {ArrowUpRight,Check,ClipboardCopy,FileSearch,FileText,GitCompareArrows,ReceiptText,WalletCards} from 'lucide-react';
import {AI_EVIDENCE_STATUS_LABELS,AiEvidence,AiEvidenceRow,AiSettlementResult} from './contract';
import {Feature} from './AgentAccess';
import {View as Balance} from './balanceModel';
import {Plan as Transfer} from './billingTransferModel';
import {BalanceReport} from './BalanceReport';
import {TransferComparison} from './TransferComparison';
import './preclose.css';
import './billingTransfer.css';
import './balanceWatch.css';
import './chatWork.css';

type TeamNotice={team:string;sites:string[];draft:string};
export type Workflow=
  | {kind:'daily';subject:string;checked:number;missing:number;uncertain:number;notice:boolean;rows:TeamNotice[]}
  | {kind:'settlement';subject:string;settlement:AiSettlementResult;evidence:AiEvidence}
  | {kind:'balance';base:string;view:Balance}
  | {kind:'transfer';plan:Transfer};

const seriesExamples=[
  {title:'외부지원 엑셀 · 할 일 · 메모',icon:GitCompareArrows,needs:['read','monthlySupport','support','export','myRequests','myChecklist'],
    text:'지난달 외부지원간곳 노무내역서를 엑셀로 만들고, 내가 요청한 할 일 마감과 내 스마트 메모 미완료 항목도 확인해줘'},
  {title:'일보 안내문 · 정산 대조',icon:FileSearch,needs:['read','notice'],
    text:'2026년 12월 29일 일보 누락을 확인하고 팀별 안내문을 작성한 다음, 2026년 12월 1팀 확정 정산 근거도 대조해줘'},
  {title:'카드 명세 · 견적 비교',icon:WalletCards,needs:['cardCheck','estimateDiff'],
    text:'2026년 11월 가상 청명건설 카드 끝자리 0102 명세와 청구를 대조하고, 가상 송림 설치 견적 v1과 현재 저장본도 비교해줘'}
] as const;
const examples=[
  {title:'내 할 일 마감 점검',icon:ClipboardCopy,needs:['workHub','myRequests'],text:'내가 요청한 할 일 중 기한이 지난 건과 오늘 마감 건수를 확인해줘'},
  {title:'스마트 메모 미완료 점검',icon:FileSearch,needs:['workHub','myChecklist'],text:'내 스마트 메모에서 미완료 체크리스트 항목 수를 확인해줘'},
  {title:'외부지원 엑셀 검증',icon:FileText,needs:['read','monthlySupport','support','export'],text:'지난달 외부지원간 노무내역서를 엑셀로 정리해줘'},
  {title:'일보 누락과 안내문',icon:FileText,needs:['notice'],text:'2026년 12월 29일 일보 누락 확인하고 팀별 안내문 작성해줘'},
  {title:'정산 근거 대조',icon:FileSearch,needs:['read'],text:'2026년 12월 1팀 확정 정산 근거 대조해줘'},
  {title:'미수금 추적',icon:ReceiptText,needs:['receivable','balanceWatch','schedule','save'],text:'2026-10-15 저장본과 2026-11-11 기준 미수금 재등장 원인 추적해줘'},
  {title:'카드 명세 대조',icon:ReceiptText,needs:['cardCheck'],text:'2026년 11월 가상 청명건설 카드 끝자리 0102 명세와 청구를 대조해줘'},
  {title:'견적서 버전 비교',icon:FileSearch,needs:['estimateDiff'],text:'가상 송림 설치 견적 v1과 현재 저장본을 비교해줘'},
  {title:'자재 입고 검토',icon:FileText,needs:['material'],text:'2026년 11월 30일 가상 송림현장 가상 수평재 1,200 mm 입고 수량 5개 단가 1,200원 검토해줘'},
  {title:'청구팀 변경안',icon:GitCompareArrows,needs:['billingTransfer','lodging','cardCheck','save'],text:'12월 1일부터 숙소·차량·법인카드 청구팀을 1팀에서 2팀으로 바꾸는 변경안 보여줘'}
] as const;
export function WorkExamples({features,fill}:{features:Feature[];fill:(s:string)=>void}){
  const visible=examples.filter(item=>item.needs.every(f=>features.includes(f)));
  const series=seriesExamples.filter(item=>item.needs.every(f=>features.includes(f)));
  if(!visible.length&&!series.length)return null;
  return <>
    {!!series.length&&<section className="cy-series-examples" aria-label="복합 업무 예시">
      <strong>여러 업무를 한 번에</strong>
      <div>{series.map(({title,icon:Icon,text})=><button type="button" key={title} title={text}
        onClick={()=>{fill(text);document.getElementById('ai-workspace-question')?.focus();}}>
        <Icon size={17} aria-hidden/>{title}<ArrowUpRight size={16} aria-hidden/></button>)}</div>
    </section>}
    {!!visible.length&&<details className="cw-samples"><summary>가상 업무 예시 {visible.length}가지</summary>
    <div className="cw-examples" role="group" aria-label="가상 자료로 해볼 업무">
    {visible.map(({title,icon:Icon,text})=>
      <button type="button" key={title} onClick={()=>fill(text)} title={text}>
        <Icon size={18} aria-hidden/>{title}<ArrowUpRight size={15} aria-hidden/>
      </button>)}
    </div></details>}</>;
}
function Notice({row,notice}:{row:TeamNotice;notice:boolean}){
  const [text,setText]=useState(row.draft);
  const [status,setStatus]=useState('');
  const copy=async()=>{
    try{await navigator.clipboard.writeText(text);setStatus('복사 완료');}
    catch{setStatus('복사할 수 없습니다. 문구를 직접 선택해 주세요.');}
  };
  return <article className="cw-card">
    <div className="cw-line"><strong>{row.team}</strong><span>미제출 {row.sites.length}건</span></div>
    <p>{row.sites.join(' · ')}</p>
    {row.draft?<><textarea aria-label={row.team+' 안내문'} value={text} maxLength={Math.max(row.draft.length,2000)}
      onChange={e=>{setText(e.target.value);setStatus('');}} rows={5}/>
      <div className="cw-line"><span role="status">{status||'발송 전 초안'}</span>
        <button type="button" disabled={!text.trim()} onClick={copy} aria-label={row.team+' 안내문 복사'}>
          {status==='복사 완료'?<Check size={16}/>:<ClipboardCopy size={16}/>}문구 복사
        </button></div></>:notice&&<p>팀 또는 현장 이름을 확인한 뒤 작성해 주세요.</p>}
  </article>;
}
const won=(x:number|null)=>x===null?'확인 불가':x.toLocaleString('ko-KR')+'원';
function Evidence({row:r}:{row:AiEvidenceRow}){
  return <article className="cw-card" data-issue={r.status!=='matched'}>
    <div className="cw-line"><strong>{r.teamName} · {r.category}</strong><b>{AI_EVIDENCE_STATUS_LABELS[r.status]}</b></div>
    {(r.settledAmount!==null||r.evidenceAmount!==null)&&<dl className="cw-facts">
      <div><dt>정산서</dt><dd>{won(r.settledAmount)}</dd></div>
      <div><dt>저장 근거</dt><dd>{won(r.evidenceAmount)}</dd></div>
      <div><dt>근거 − 정산서</dt><dd>{r.difference!==null&&r.difference>0?'+':''}{won(r.difference)}</dd></div>
    </dl>}
    <p>{r.reason}</p>
    {r.settlementId&&<details><summary>근거 {r.evidenceCount===null?'확인 필요':r.evidenceCount+'건'} · 정산 문서 보기</summary>
      <p>{r.settlementId}</p>{r.lineIds.length>0&&<p>항목 {r.lineIds.join(' · ')}</p>}
      {r.capturedAt&&<p>기록 시각 {new Date(r.capturedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} (한국)</p>}
    </details>}
  </article>;
}
export function ChatWork({work}:{work:Workflow}){
  if(work.kind==='balance')return <section className="cw-result pc-lab bw-lab" aria-label="미수금 원장 대조">
    <h2>미수금 추적</h2>
    <p>{work.base} 저장본과 현재 원장 중 {work.view.asOf}까지의 거래를 비교했습니다. 이후 수정된 내역도 반영됩니다.</p>
    <BalanceReport view={work.view} busy={false}/>
  </section>;
  if(work.kind==='transfer')return <section className="cw-result pc-lab bt-lab" aria-label="청구팀 변경안">
    <h2>청구팀 변경안</h2>
    <p>검토용입니다. 청구 이력과 원장은 그대로입니다. 적용일이나 대상을 바꿔 다시 물어보세요.</p>
    <TransferComparison plan={work.plan} saved={false}/>
  </section>;
  if(work.kind==='daily')return <section className="cw-result" aria-label="일보 누락 확인">
    <h2>{work.subject}</h2>
    <p>확정 배정표와 현장·담당 팀이 같은 일보를 비교했습니다. 휴무와 취소 건은 제외합니다.</p>
    <dl className="cw-facts">
      <div><dt>확정 배정</dt><dd>{work.checked}건</dd></div>
      <div><dt>제출 확인</dt><dd>{work.checked-work.missing}건</dd></div>
      <div><dt>미제출</dt><dd>{work.missing}건</dd></div>
    </dl>
    {!!work.uncertain&&<p>팀이나 현장을 식별할 수 없는 배정 {work.uncertain}건은 별도 확인이 필요합니다.</p>}
    {!!work.rows.length&&<p>{work.notice?'문구는 수정 후 복사할 수 있습니다. 대화를 이어가기 전에 필요한 문구를 복사해 주세요.':'“안내문도 작성해줘”라고 이어서 요청할 수 있습니다.'}</p>}
    {work.rows.map((row,i)=><Notice key={i} row={row} notice={work.notice}/>)}
  </section>;
  const {evidence,settlement}=work;
  const comparable=evidence.counts.matched+evidence.counts.difference;
  return <section className="cw-result" aria-label="확정 정산 근거 대조">
    <h2>{work.subject} 정산 근거</h2>
    <p>확정 당시 저장된 지원비와 일보 목록을 확인했습니다. 금액 차이는 비교 가능한 항목의 절댓값 합계입니다.</p>
    <dl className="cw-facts">
      <div><dt>확정 정산서</dt><dd>{settlement.totals.documents}건</dd></div>
      <div><dt>일치</dt><dd>{evidence.counts.matched}건</dd></div>
      <div><dt>금액 차이 {evidence.counts.difference}건</dt><dd>{comparable?won(evidence.absoluteDifference):'비교 불가'}</dd></div>
    </dl>
    {settlement.totals.documents>0&&<details className="cw-card">
      <summary>정산서 계산 내역 · {won(settlement.totals.net)}</summary>
      {settlement.rows.map(row=><div key={row.id}>
        <strong>{row.name}</strong>
        <p>매출 {won(row.sales)} − 매입 {won(row.purchases)} − 차감 {won(row.deductions)} + 추가 {won(row.additions)} + 이월 {won(row.prevCarryover)} + 입금·조정 {won(row.deposit)} = {won(row.net)}</p>
      </div>)}
      <p>저장된 확정 정산서의 계산액입니다. 실제 지급액 확인은 별도로 필요합니다.</p>
    </details>}
    {[...evidence.rows].sort((a,b)=>Number(b.status==='difference')-Number(a.status==='difference')).map((r,i)=><Evidence key={i} row={r}/>)}
  </section>;
}
