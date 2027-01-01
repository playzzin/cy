import React from 'react';
import { ArrowRight, Check, CircleDashed, Loader2, Sparkles } from 'lucide-react';
import type { Feature } from './AgentAccess';
import type { Desk, Report } from './monthlySupportModel';
import './executionPlan.css';

export type ChatPlan = {
  status:'blocked'|'clarify'|'ready'|'review';
  operation?:'analysis'|'lookup'|'report'|'prepare';
  title:string;
  message:string;
  model?:string;
  token?:string;
  validForMs?:number;
  task?:string;
  feature?:Feature;
  follow?:boolean;
  output?:string;
  steps:{id:string;label:string}[];
  monthly?:{desk:Desk;report:Report};
};

type Props = {
  plan:ChatPlan|null;
  loading:boolean;
  busy:boolean;
  pending:boolean;
  error:boolean;
  onReview:()=>void;
  exported:boolean;
};

export function ExecutionPlan({plan,loading,busy,pending,error,onReview,exported}:Props) {
  if (loading) return <div className="cy-plan cy-plan--busy" role="status">
    <Loader2 aria-hidden="true" size={18}/>Gemini가 요청을 읽고 실행 순서를 정하고 있습니다.
  </div>;
  if (!plan) return null;
  const needsReview=plan.status==='review';
  const waiting=pending||plan.status==='clarify';
  const empty=!!plan.monthly&&!plan.monthly.report.count;
  const waitingExport=!!plan.monthly&&plan.steps.some(s=>s.id==='excel')&&!exported&&!empty;
  const state=error?'처리 중단':busy?'진행 중':plan.status==='blocked'?'실행 안 함':waiting?'추가 질문':
    needsReview?'검토 필요':empty?'조회 0건':waitingExport?'출력 확인 필요':exported?'다운로드 요청됨':'조회 완료';
  return <section className="cy-plan" aria-label="실행 계획" data-attention={error||waiting||needsReview||waitingExport}>
    <div className="cy-plan__heading">
      <Sparkles size={17} aria-hidden="true"/>
      <strong>{plan.title}</strong>
      <span className="cy-plan__state" role="status">{state}</span>
    </div>
    {plan.steps.length>0&&<ol>{plan.steps.map((step,i)=>{
      const output=['excel','pdf'].includes(step.id);
      const done=!needsReview&&!error&&!waiting&&!busy&&plan.status==='ready'&&(!output||exported);
      return <li key={step.id} data-done={done}>
        {done?<Check size={14} aria-hidden="true"/>:<span>{i+1}</span>}{step.label}
      </li>;
    })}</ol>}
    {plan.model&&<small>{plan.model} · 실행 계획</small>}
    {needsReview&&<button type="button" disabled={busy} onClick={onReview}>
      {plan.steps.some(s=>s.id==='attach')?'증빙 첨부하기':'검토 화면 열기'}<ArrowRight size={15} aria-hidden="true"/>
    </button>}
    {waitingExport&&!error&&<div className="cy-plan__next"><CircleDashed size={15} aria-hidden="true"/>
      아래에서 금액과 출력 범위를 확인하면 엑셀을 받을 수 있습니다.</div>}
  </section>;
}
