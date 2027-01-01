import {canSaveHere} from './localDelivery';
import type {Workflow} from './ChatWork';
import React from 'react';
import { ArrowRight, Check, CircleDashed, Download, FileCheck2, Loader2, Sparkles } from 'lucide-react';
import type {Delivery} from './agentDelivery';
import type { Feature } from './AgentAccess';
import type { Desk, Report } from './monthlySupportModel';
import './executionPlan.css';

export type ChatPlan = {
  status:'blocked'|'clarify'|'ready'|'review';
  intake?:'receipt'|'worker';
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
  delivery?:boolean;
  steps:{id:string;label:string}[];
  workflow?:Workflow;
  inlineTool?:boolean;
  transferReview?:boolean;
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
  deliveries:Delivery[];
  progress:string;
  incomplete?:boolean;
  emptyResult?:boolean;
  onReceive:(file:Delivery)=>void;
  onLocal?:(file:Delivery,choice:'save'|File)=>void;
};

export function ExecutionPlan({plan,loading,busy,pending,error,onReview,exported,deliveries,progress,incomplete,emptyResult,onReceive,onLocal}:Props) {
  if (loading) return <div className="cy-plan cy-plan--busy" role="status">
    <Loader2 aria-hidden="true" size={18}/>Gemini가 요청을 읽고 실행 순서를 정하고 있습니다.
  </div>;
  if (!plan) return null;
  if(plan.intake)return null;
  const needsReview=plan.status==='review';
  const waiting=pending||plan.status==='clarify';
  const empty=emptyResult||(!!plan.monthly&&!plan.monthly.report.count);
  const ready=deliveries.length>0;
  const verified=ready&&deliveries.every(f=>f.local?.state==='verified');
  const mismatch=deliveries.some(f=>f.local?.state==='mismatch');
  const unreadable=deliveries.some(f=>f.local?.state==='unknown');
  const requested=deliveries.some(file=>file.requested);
  const automatic=plan.delivery||ready;
  const waitingExport=!automatic&&!!plan.monthly&&plan.steps.some(s=>s.id==='excel')&&!exported&&!empty;
  const state=error?'처리 중단':busy?'진행 중':plan.status==='blocked'?'실행 안 함':waiting?'추가 질문':
    needsReview?'검토 필요':incomplete?'부분 결과':empty?'조회 0건':mismatch?'저장 파일 불일치':unreadable?'기기 파일 미확인':verified?'기기 파일 확인 완료':requested?'다운로드 요청됨':ready?'파일 준비 완료':waitingExport?'출력 확인 필요':exported?'다운로드 요청됨':plan.workflow?.kind==='transfer'?'변경안 준비':plan.workflow?.kind==='daily'&&plan.workflow.rows.some(r=>r.draft)?'안내문 준비':'조회 완료';
  return <section className="cy-plan" aria-label="실행 계획" data-attention={!!(error||incomplete||waiting||needsReview||waitingExport||mismatch||unreadable)}>
    <div className="cy-plan__heading">
      <Sparkles size={17} aria-hidden="true"/>
      <strong>{plan.title}</strong>
      <span className="cy-plan__state" role="status">{state}</span>
    </div>
    {plan.steps.length>0&&<ol>{plan.steps.map((step,i)=>{
      const output=['excel','pdf'].includes(step.id);
      const done=!needsReview&&!error&&!waiting&&plan.status==='ready'&&
        (output?exported||deliveries.some(f=>f.format===(step.id==='excel'?'xlsx':'pdf')):!busy||!!plan.monthly);
      return <li key={step.id} data-done={done}>
        {done?<Check size={14} aria-hidden="true"/>:<span>{i+1}</span>}{step.label}
      </li>;
    })}{(automatic&&!empty)&&['원본 대조','파일 전달'].map((label,index)=><li key={label} data-done={ready}>
      {ready?<Check size={14} aria-hidden="true"/>:<span>{plan.steps.length+index+1}</span>}{label}
    </li>)}</ol>}
    {plan.model&&<small>{plan.model} · 실행 계획</small>}
    {progress&&<div className="cy-plan__next cy-plan--busy" role="status"><Loader2 size={16} aria-hidden="true"/>{progress}</div>}
    {incomplete&&<p className="cy-plan__next">누락된 자료가 있어 확인한 범위만 표시합니다. 파일은 만들지 않았습니다.</p>}
    {empty&&<p className="cy-plan__next">조회된 자료가 없어 파일은 만들지 않았습니다.</p>}
    {ready&&<div className="cy-plan__files" aria-label="원본 대조를 마친 파일">
      {deliveries.map(file=><div key={file.format} className="cy-plan__delivery">
        <FileCheck2 aria-hidden="true" size={21}/>
        <div><strong>{file.name}</strong><small>{file.note} · 원본 일치</small></div>
        <button type="button" disabled={busy} onClick={()=>onReceive(file)}>
          <Download size={16} aria-hidden="true"/>{file.format==='xlsx'?'엑셀':'PDF'} {file.requested?'다시 받기':'받기'}
        </button>
        {onLocal&&<div className="cy-plan__local">
          {canSaveHere()&&<button type="button" disabled={busy} onClick={()=>onLocal(file,'save')}>
            {file.format==='xlsx'?'엑셀':'PDF'} 저장 위치 선택</button>}
          <label className={busy?'is-disabled':''}>저장 파일 확인
            <input type="file" disabled={busy} aria-label={file.name+' 저장 파일 확인'} accept={'.'+file.format}
              onChange={e=>{const chosen=e.currentTarget.files?.[0];e.currentTarget.value='';if(chosen)onLocal(file,chosen);}}/>
          </label>
          {file.local&&<small role="status" data-state={file.local.state}>{file.local.message}</small>}
        </div>}
      </div>)}
      {!verified&&!mismatch&&!unreadable&&<small role="status">{requested?'브라우저에 다운로드를 요청했습니다. 기기 저장 여부는 받은 파일을 선택해 확인하세요.':'파일을 받기 직전에 원본을 다시 확인합니다.'}</small>}
      {onLocal&&<small>저장 파일은 이 기기에서만 비교하며 서버로 보내지 않습니다.</small>}
    </div>}
    {needsReview&&<button type="button" disabled={busy} onClick={onReview}>
      {plan.steps.some(s=>s.id==='attach')?'증빙 첨부하기':'검토 화면 열기'}<ArrowRight size={15} aria-hidden="true"/>
    </button>}
    {waitingExport&&!error&&<div className="cy-plan__next"><CircleDashed size={15} aria-hidden="true"/>
      아래에서 금액과 출력 범위를 확인하면 엑셀을 받을 수 있습니다.</div>}
  </section>;
}
