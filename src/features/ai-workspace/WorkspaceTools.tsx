import type {Activity} from './executionTrace';
import React, {useEffect, useRef, useState} from 'react';
import type {Feature} from './AgentAccess';
import {StatementMemo} from './StatementMemo';
import {allowStatementMemo} from './statementMemoModel';
import {BillingTasks} from './BillingConsult';
import {allowedMonthly} from './monthlySupportModel';
import {allowConsult} from './billingConsultModel';
import {allowTransfer} from './billingTransferModel';
import {DailyCorrection} from './DailyCorrection';
import {allowCorrection} from './dailyCorrectionModel';
import {PayrollClose} from './PayrollClose';
import {allowPayroll} from './payrollCloseModel';
import {BalanceWatch} from './BalanceWatch';
import {allowed as allowBalance} from './balanceModel';
import {Preclose} from './Preclose';
import {isAllowed as allowPreclose} from './precloseModel';
import {MaterialSlip} from './MaterialSlip';
import {allowSlips} from './materialSlipModel';
import {DailyRoutine} from './DailyRoutine';
import {allowedRoutine} from './routineModel';
import {WorkerApplication} from './WorkerApplication';
import {ReceiptBatch} from './ReceiptBatch';
import {AgentIntakePanel} from './AgentIntakePanel';
import {AgentOfficeTools, OfficeKind, officeKinds} from './AgentOfficeTools';
import {AgentOperations} from './AgentOperations';
import {isLab, Operation, operationKinds, Values} from './operations';
import AgentReviews from './AgentReviews';
import {reviewKinds, ReviewPage} from './reviews';
import type {WorkspaceClient} from './service';
import {featureLabels} from './AgentAccess';
import {describeError,examples,HubState,hubRequest} from './workHubModel';
import {MenuActionReview} from './MenuAbility';
import type {ScreenContext} from './menuWork';

const routines:Record<string,Feature>={
  consult:'billingConsult',transfer:'billingTransfer',statement:'statementMemo',daily:'dailyRoutine',
  balance:'balanceWatch',preclose:'preclose',payroll:'payrollClose',correction:'dailyCorrection',
  'monthly-support':'monthlySupport'
};
const checks:Partial<Record<Feature,(features:Feature[])=>boolean>>={
  menuActions:f=>isLab&&f.includes('read')&&f.includes('workHub'),
  preclose:allowPreclose,balanceWatch:allowBalance,payrollClose:allowPayroll,dailyCorrection:allowCorrection,
  billingConsult:allowConsult,monthlySupport:allowedMonthly,billingTransfer:allowTransfer,statementMemo:allowStatementMemo,
  materialSlip:allowSlips,dailyRoutine:allowedRoutine,workerRequest:()=>isLab,schedule:f=>f.includes('save')
};
const panels=new Set<Feature>([...operationKinds,...reviewKinds,...officeKinds,...Object.values(routines),
  'receipt','worker','receiptBatch','workerRequest','materialSlip','menuActions']);
export const canOpen=(feature:Feature,features:Feature[])=>features.includes(feature)&&(checks[feature]?.(features)??true);
export const isReviewTool=(feature:Feature,features:Feature[])=>panels.has(feature)&&canOpen(feature,features);
export type Selection={title?:string;comparison?:boolean;chatRef?:{id:string;version:string};fromChat?:boolean;feature:Feature; command?:string; id?:string; data?:HubState};

// Deep links may request a review pane. They never supply data or approval.
export function requestedTask():Selection|undefined {
  const q=new URLSearchParams(window.location.search);
  const name=q.get('routine')||'';
  const feature=Object.hasOwn(routines,name)?routines[name]:
    q.get('workerRequest')==='team'?'workerRequest':q.get('batch')==='receipts'?'receiptBatch':
    q.get('slip')==='material'?'materialSlip':
    operationKinds.find(k=>k===q.get('operation'))||reviewKinds.find(k=>k===q.get('review'))||
    (['worker','receipt'] as const).find(k=>k===q.get('intake'));
  return feature?{feature}:undefined;
}
export function clearTaskUrl(){
  const url=new URL(window.location.href);
  for(const key of ['hub','task','operation','review','intake','routine','case','checkMonth','checkTeam','slip','batch','workerRequest']){
    url.searchParams.delete(key);
  }
  window.history.replaceState(window.history.state,'',url);
}

type MenuProps={features:Feature[]; disabled:boolean; question:string; choose:(s:Selection)=>void; fill:(s:string)=>void};
export function TaskMenu({features,question,disabled,choose,fill}:MenuProps){
  const [expanded,setExpanded]=useState(()=>{
    const query=new URLSearchParams(window.location.search);
    return query.has('hub')&&query.get('hub')!=='menus';
  });
  const [state,setState]=useState<HubState>();
  const [selected,setSelected]=useState('');
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  const serial=useRef(0);
  const hub=features.includes('workHub');
  const order=(id:string)=>state?.drafts.some(d=>d.id===id)?0:state?.pins.includes(id)?1:state?.recent.includes(id)?2:3;
  const candidates=hub?(state?.items||[]).filter(t=>canOpen(t.feature,features)&&(t.id!=='A06'||features.includes('export'))):
    [...panels].filter(f=>canOpen(f,features)).map(feature=>({id:feature,title:featureLabels[feature],feature}));
  // Document recognition and review share a single intake. Keep the actual authorized ID for the server.
  const keyFor=(task:{feature:Feature;id:string})=>panels.has(task.feature)?task.feature:task.id;
  const items=candidates.sort((a,b)=>order(a.id)-order(b.id))
    .filter((t,i,list)=>list.findIndex(o=>keyFor(o)===keyFor(t))===i);
  const draft=state?.drafts.find(d=>d.id===selected);
  const item=items.find(t=>t.id===selected);
  const pinned=!!state?.pins.includes(selected);
  const busy=loading||disabled;
  useEffect(()=>{
    if(!expanded||!hub)return;
    const request=++serial.current;
    setLoading(true);setError('');setState(undefined);setSelected('');
    void hubRequest('list').then(data=>{
      if(serial.current===request)setState(data);
    }).catch(e=>{if(serial.current===request)setError(describeError(e));})
      .finally(()=>{if(serial.current===request)setLoading(false);});
    return ()=>{serial.current++;};
  },[expanded,hub]);
  const run=async(action:'suggest'|'open'|'resume'|'forget'|'pin'|'clear')=>{
    if(busy)return;
    const request=++serial.current;
    setLoading(true);setError('');
    try{
      if(action==='suggest'){
        setSelected('');
        const response=await hubRequest<{id:string}>('suggest',{question:question.trim()});
        if(serial.current!==request)return;
        const target=candidates.find(t=>t.id===response.id);
        const match=target&&items.find(t=>keyFor(t)===keyFor(target));
        if(!match)throw new Error('허용된 업무를 다시 확인해 주세요.');
        setSelected(match.id);return;
      }
      if(action==='clear'){
        const data=await hubRequest('clear');
        if(serial.current===request)setState(data);
        return;
      }
      if(!item)return;
      const {id,feature}=item;
      const args=action==='pin'?{id,pinned:!pinned}:action==='resume'||action==='forget'?{id,revision:draft?.revision}:{id};
      const data=hub?await hubRequest(action,args):undefined;
      if(serial.current!==request)return;
      if(data&&!data.items.some(t=>t.id===id&&t.feature===feature))throw new Error('업무 권한이 변경됐습니다.');
      if(action==='forget'||action==='pin'){setState(data);return;}
      setExpanded(false);
      if(panels.has(feature))choose({id,feature,data,command:question.trim()});
      else fill(question.trim()||examples[id]||'');
    }catch(e){if(request===serial.current)setError(describeError(e));}
    finally{if(request===serial.current)setLoading(false);}
  };
  if(!hub&&!items.length)return null;
  return <>
    <button type="button" aria-expanded={expanded} disabled={busy} onClick={()=>setExpanded(!expanded)}>업무 선택</button>
    {expanded&&<div className="cy-task-menu" role="group" aria-label="사용 가능한 업무">
      <select aria-label="업무 목록" value={selected} disabled={busy} onChange={e=>setSelected(e.target.value)}>
        <option value="">{loading?'확인 중…':'업무를 선택하세요'}</option>
        {items.map(t=><option key={t.id} value={t.id}>
          {['보관 · ','★ ','최근 · ',''][order(t.id)]}{t.feature==='receipt'||t.feature==='worker'?featureLabels[t.feature]:t.title}
        </option>)}
      </select>
      {hub&&<button type="button" disabled={busy||!question.trim()||!state} onClick={()=>void run('suggest')}>Gemini 업무 추천</button>}
      {item&&<button type="button" disabled={busy} onClick={()=>void run('open')}>{panels.has(item.feature)?'열기':'요청문 채우기'}</button>}
      {draft&&<button type="button" disabled={busy} onClick={()=>void run('resume')}>이어하기</button>}
      {hub&&item&&<button type="button" disabled={busy} onClick={()=>void run('pin')}>{pinned?'즐겨찾기 해제':'즐겨찾기'}</button>}
      {draft&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm('이 업무의 보관 조건을 삭제할까요?'))void run('forget');}}>보관 조건 삭제</button>}
      {!!state?.recent.length&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm('최근 열람 기록을 비울까요?'))void run('clear');}}>최근 기록 지우기</button>}
      {hub&&<small>추천에는 개인정보를 제외한 짧은 업무 설명만 입력해 주세요. 추천만으로 업무가 실행되지 않습니다.</small>}
      {error&&<p role="alert">{error}</p>}
    </div>}
  </>;
}

type Props={features:Feature[];client:WorkspaceClient;active:Selection;activity?:Activity;onSummary?:(summary:string)=>void;back:()=>void;screen?:ScreenContext};
export function TaskReview({features,client,active,back,onSummary,activity,screen}:Props){
  const {feature,id,command='',data}=active;
  const [draft,setDraft]=useState(()=>data?.drafts.find(d=>d.id===id));
  const keep=async(values:Values,stamp:string)=>{
    const next=await hubRequest('keep',{id,revision:draft?.revision??null,values,stamp});
    setDraft(next.drafts.find(d=>d.id===id));
  };
  if(!canOpen(feature,features))return <p role="alert">현재 직책과 사용 환경에서 열 수 없는 업무입니다. <button onClick={back}>돌아가기</button></p>;
  if(feature==='menuActions')return <MenuActionReview command={command} features={features} screen={screen} back={back} summary={onSummary}/>;
  if(operationKinds.some(k=>k===feature))return <AgentOperations page={feature as Operation}
    features={features} onOpen={back} continuation={{activity,onSummary,
      compareAgain:active.comparison,
      remember:active.chatRef?async values=>{await hubRequest('keepComparison',{...active.chatRef,values});}:undefined,
      command:active.fromChat?command:undefined,initial:data?.restored,stamp:data?.restoredStamp,hasCondition:!!draft,keep:data?.canKeep?keep:undefined}}/>;
  if(reviewKinds.some(k=>k===feature))return <AgentReviews page={feature as ReviewPage} features={features} client={client} open={back}/>;
  if(officeKinds.some(k=>k===feature))return <AgentOfficeTools kind={feature as OfficeKind} close={back}/>;
  if(feature==='preclose')return <Preclose initial={command} close={back}/>;
  if(feature==='balanceWatch')return <BalanceWatch command={command} close={back}/>;
  if(feature==='payrollClose')return <PayrollClose command={command} close={back}/>;
  if(feature==='dailyCorrection')return <DailyCorrection command={command} close={back}/>;
  if(feature==='billingTransfer')return <BillingTasks direct command={command} canAsk={allowConsult(features)} close={back}/>;
  if(feature==='billingConsult')return <BillingTasks command={command} close={back}/>;
  if(feature==='statementMemo')return <StatementMemo command={command} close={back}/>;
  if(feature==='materialSlip')return <MaterialSlip close={back}/>;
  if(feature==='dailyRoutine')return <DailyRoutine initial={command} close={back}/>;
  if(feature==='workerRequest')return <WorkerApplication close={back}/>;
  if(feature==='receiptBatch')return <ReceiptBatch close={back}/>;
  if(feature==='receipt'||feature==='worker')return <AgentIntakePanel kind={feature} onClose={back}/>;
  return <button onClick={back}>대화로 돌아가기</button>;
}
