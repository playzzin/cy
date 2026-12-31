import {StatementMemo} from './StatementMemo';
import {allowStatementMemo,memoIntent} from './statementMemoModel';
import {BillingTasks} from './BillingConsult';
import {allowConsult,consultIntent} from './billingConsultModel';
import {allowedMonthly,monthlyIntent} from './monthlySupportModel';
import {MonthlySupport} from './MonthlySupport';
import {allowTransfer,transferIntent} from './billingTransferModel';
import {DailyCorrection} from './DailyCorrection';
import {allowCorrection,correctionIntent} from './dailyCorrectionModel';
import {PayrollClose} from './PayrollClose';
import {allowPayroll,payrollIntent} from './payrollCloseModel';
import {BalanceWatch} from './BalanceWatch';
import {allowed as allowBalance,balanceIntent} from './balanceModel';
import {Preclose} from './Preclose';
import {isAllowed as allowPreclose,precloseIntent} from './precloseModel';
import {MaterialSlip} from './MaterialSlip';
import {allowSlips,slipIntent} from './materialSlipModel';
import {DailyRoutine} from './DailyRoutine';
import {allowedRoutine,routineIntent} from './routineModel';
import {WorkerApplication} from './WorkerApplication';
import {workerIntent} from './workerRequestModel';
import {ReceiptBatch} from './ReceiptBatch';
import {batchIntent} from './receiptModel';
import React, { useEffect, useRef, useState } from 'react';
import { AI_GROUP_LABELS, AI_METRICS, AiPlan, AiResponse, AiResult, AiSavedAnalysis } from './contract';
import type { WorkspaceClient, WorkspaceFile } from './service';
import { SettlementMetrics, SettlementResults } from './SettlementResults';
import { ReconciliationMetrics, ReconciliationResults } from './ReconciliationResults';
import { SavedAnalyses } from './SavedAnalyses';
import { SavedMatches } from './SavedMatches';
import { ScheduledReports } from './ScheduledReports';
import { MissingBillingMetrics, MissingBillingResults } from './MissingBillingResults';
import { EvidenceMetrics, EvidenceResults } from './EvidenceResults';
import { Feature, featureLabels } from './AgentAccess';
import { AgentOfficeTools, OfficeKind, officeIntent, officeKinds } from './AgentOfficeTools';
import AgentReviews from './AgentReviews';
import {readReviewPage,reviewIntent,reviewKinds,ReviewPage,reviewNames} from './reviews';
import { AgentOperations } from './AgentOperations';
import { isLab, OperationPage, operationPage, operationIntent, operationKinds } from './operations';
import { ReceiptText, ContactRound } from 'lucide-react';
import { AgentIntakePanel } from './AgentIntakePanel';
import { IntakeKind, intakeIntent, intakeLabel } from './intake';
import { ActionResult, handleAgentAction } from './agentActions';
import './aiWorkspace.css';

type Message = { role: 'user' | 'assistant'; text: string };
type PreparedFile = { url: string; name: string; format: 'pdf' | 'xlsx' };
const formatNumber = (value: number) => value.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
const percentage = (value: number | null) => value === null ? '기준값 0' : `${value > 0 ? '+' : ''}${value}%`;
const fileUrl = (file: WorkspaceFile) => URL.createObjectURL(new Blob([Uint8Array.from(atob(file.base64), char => char.charCodeAt(0))], { type: file.contentType }));
const EXAMPLES = ['내가 저장한 분석 목록 보여줘', '지난달 확정 정산에 저장된 일보·지원비 근거를 점검해줘', '지난달 현장별 공수와 일보 금액을 보여줘', '이번 달 일별 공수 추이', '계좌가 등록되지 않은 작업자를 찾아줘', '지난달 팀별 확정 정산과 차감 비용을 보여줘', '지난달 확정 정산에 연결된 카드·숙소·차량 청구서를 대사해줘', '지난달 정산에 연결되지 않은 카드·숙소·차량 청구서를 찾아줘'];

export function AiWorkspace({ client, features, manage, starter, onReturn }: { client: WorkspaceClient; features?: Feature[]; manage?: boolean; starter?: string; onReturn?:()=>void }) {
  const can = (feature: Feature) => !features || features.includes(feature);
  const [reviewPage, setReviewPage] = useState<ReviewPage|undefined>(readReviewPage);
  const openReview = (next?:ReviewPage) => {
    const url=new URL(window.location.href);
    if (next) url.searchParams.set('review',next);
    else url.searchParams.delete('review');
    window.history.replaceState(window.history.state,'',url);
    setReviewPage(next);
  };
  const [page, setPage] = useState<OperationPage | undefined>(operationPage);
  const openOperation = (next?: OperationPage) => {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set('operation', next);
    else url.searchParams.delete('operation');
    window.history.replaceState(window.history.state, '', url);
    setPage(next);
  };
  const [preclose,setPreclose]=useState<string|undefined>(()=>new URLSearchParams(window.location.search).get('routine')==='preclose'?'':undefined);
  const [balance,setBalance]=useState<string|undefined>(()=>new URLSearchParams(window.location.search).get('routine')==='balance'?'':undefined);
  const [payroll,setPayroll]=useState<string|undefined>(()=>new URLSearchParams(window.location.search).get('routine')==='payroll'?'':undefined);
  const [consult,setConsult]=useState<string|undefined>(()=>new URLSearchParams(window.location.search).get('routine')==='consult'?'':undefined);
  const [monthly,setMonthly]=useState<string|undefined>(()=>new URLSearchParams(window.location.search).get('routine')==='monthly-support'?'':undefined);
  const openMonthly=(command='')=>{
    const url=new URL(window.location.href);
    url.searchParams.set('routine','monthly-support');
    url.searchParams.delete('case');
    window.history.replaceState(window.history.state,'',url);
    setMonthly(command);
  };
  const openConsult=(command='')=>{
    const url=new URL(window.location.href);
    url.searchParams.set('routine','consult');
    url.searchParams.delete('case');
    window.history.replaceState(window.history.state,'',url);
    setConsult(command);
  };
  const [statement,setStatement]=useState<string|undefined>(()=>new URLSearchParams(window.location.search).get('routine')==='statement'?'':undefined);
  const openStatement=(command='')=>{
    const url=new URL(window.location.href);
    url.searchParams.set('routine','statement');
    window.history.replaceState(window.history.state,'',url);
    setStatement(command);
  };
  const [transfer,setTransfer]=useState<string|undefined>(()=>new URLSearchParams(window.location.search).get('routine')==='transfer'?'':undefined);
  const openTransfer=(command='')=>{
    const url=new URL(window.location.href);
    url.searchParams.set('routine','transfer');
    window.history.replaceState(window.history.state,'',url);
    setTransfer(command);
  };
  const [correction,setCorrection]=useState<string|undefined>(()=>new URLSearchParams(window.location.search).get('routine')==='correction'?'':undefined);
  const openCorrection=(command='')=>{
    const url=new URL(window.location.href);
    url.searchParams.set('routine','correction');
    window.history.replaceState(window.history.state,'',url);
    setCorrection(command);
  };
  const openPayroll=(command='')=>{
    const url=new URL(window.location.href);
    url.searchParams.set('routine','payroll');
    window.history.replaceState(window.history.state,'',url);
    setPayroll(command);
  };
  const openBalance=(command='')=>{
    const url=new URL(window.location.href);
    url.searchParams.set('routine','balance');
    window.history.replaceState(window.history.state,'',url);
    setBalance(command);
  };
  const [slips,setSlips]=useState(()=>new URLSearchParams(window.location.search).get('slip')==='material');
  const closeSlips=()=>{
    setSlips(false);
    const url=new URL(window.location.href);
    url.searchParams.delete('slip');
    window.history.replaceState(window.history.state,'',url);
  };
  const [routine,setRoutine]=useState<string|undefined>(()=>new URLSearchParams(window.location.search).get('routine')==='daily'?'':undefined);
  const openPreclose=(command='')=>{
    const url=new URL(window.location.href);
    url.searchParams.set('routine','preclose');
    window.history.replaceState(window.history.state,'',url);
    setPreclose(command);
  };
  const closeRoutine=()=>{
    setRoutine(undefined);setPreclose(undefined);setBalance(undefined);setPayroll(undefined);setCorrection(undefined);setTransfer(undefined);setStatement(undefined);setConsult(undefined);setMonthly(undefined);
    const url=new URL(window.location.href);
    url.searchParams.delete('routine');url.searchParams.delete('case');
    url.searchParams.delete('checkMonth');url.searchParams.delete('checkTeam');
    window.history.replaceState(window.history.state,'',url);
  };
  const [workerRequest,setWorkerRequest]=useState(()=>new URLSearchParams(window.location.search).get('workerRequest')==='team');
  const closeWorker=()=>{
    setWorkerRequest(false);
    const url=new URL(window.location.href);
    url.searchParams.delete('workerRequest');
    window.history.replaceState(window.history.state,'',url);
  };
  const [batch,setBatch]=useState(()=>new URLSearchParams(window.location.search).get('batch')==='receipts');
  const closeBatch=()=>{
    setBatch(false);
    const url=new URL(window.location.href);
    url.searchParams.delete('batch');
    window.history.replaceState(window.history.state,'',url);
  };
  const [office, setOffice] = useState<OfficeKind>();
  const [intake, setIntake] = useState<IntakeKind | undefined>(() => {
    const value = new URLSearchParams(window.location.search).get('intake');
    return value === 'receipt' || value === 'worker' ? value : undefined;
  });
  const [action, setAction] = useState<ActionResult | null>(null);
  const [question, setQuestion] = useState(starter || '');
  const [messages, setMessages] = useState<Message[]>([]);
  const [result, setResult] = useState<AiResult | null>(null);
  const [pending, setPending] = useState<AiResponse | null>(null);
  const [busy, setBusy] = useState('');
  const [managing, setManaging] = useState(false);
  const isBusy = Boolean(busy) || managing;
  const [error, setError] = useState('');
  const [view, setView] = useState<'table' | 'chart' | 'sources' | 'report'>('table');
  const [files, setFiles] = useState<PreparedFile[]>([]);
  const outcomeRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if ((action || result || error) && !busy && window.innerWidth <= 850) {
      outcomeRef.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [action, result, busy, error]);
  const sequence = useRef(0), urls = useRef<string[]>([]), inFlight = useRef(false);
  useEffect(() => () => { sequence.current++; urls.current.forEach(url => URL.revokeObjectURL(url)); }, []);
  const clearFiles = () => { urls.current.forEach(url => URL.revokeObjectURL(url)); urls.current = []; setFiles([]); };
  const prepareFile = async (id: string, format: 'pdf' | 'xlsx', request: number) => {
    if (!can('export')) throw new Error('파일 출력 권한이 필요합니다.');
    const file = await client.exportFile(id, format);
    if (request !== sequence.current) return;
    const url = fileUrl(file); urls.current.push(url);
    setFiles(prev => [...prev.filter(value => value.format !== format), { url, name: file.fileName, format }]);
  };
  const submit = async (value: string, plan?: AiPlan, saved?: AiSavedAnalysis) => {
    if (!value.trim() || inFlight.current) return;
    if(features&&!plan&&!saved&&memoIntent(value)){
      if(allowStatementMemo(features)){setQuestion('');openStatement(value);}
      else setError('청구메모 추가는 가상자료 환경과 청구메모·저장 권한이 필요합니다.');
      return;
    }
    if(features&&!onReturn&&!plan&&!saved&&allowedMonthly(features)&&monthlyIntent(value)){
      setQuestion('');openMonthly(value);return;
    }
    if(features&&!plan&&!saved&&consultIntent(value)){
      if(allowConsult(features)){setQuestion('');openConsult(value);}
      else setError('담당자 확인은 청구팀 변경 및 확인 요청 권한이 있는 가상 환경에서 사용할 수 있습니다.');
      return;
    }
    if(features&&!plan&&!saved&&transferIntent(value)){
      if(allowTransfer(features)){setQuestion('');openTransfer(value);}
      else setError('청구팀 변경은 가상자료 환경과 숙소·카드 대조 및 저장 권한이 필요합니다.');
      return;
    }
    if(features&&!plan&&!saved&&correctionIntent(value)){
      if(allowCorrection(features)){setQuestion('');openCorrection(value);}
      else setError('일보 공수 정정은 가상자료 환경과 일보 편집·저장 권한이 필요합니다.');
      return;
    }
    if(features&&!plan&&!saved&&payrollIntent(value)){
      if(allowPayroll(features)){setQuestion('');openPayroll(value);}
      else setError('급여 마감 점검은 가상자료 환경과 급여·신고 점검 권한이 필요합니다.');
      return;
    }
    if(features&&!plan&&!saved&&balanceIntent(value)&&allowBalance(features)){
      setQuestion('');openBalance(value);return;
    }
    if(features&&!plan&&!saved&&precloseIntent(value)){
      if(allowPreclose(features)){setQuestion('');openPreclose(value);}
      else setError('정산 마감 점검은 가상자료 환경과 정산 점검 권한이 필요합니다.');
      return;
    }
    if(features&&!plan&&!saved&&slipIntent(value)){
      if(allowSlips(features)){setQuestion('');setSlips(true);}
      else setError('자재 입고 전표는 가상 연습 환경과 입고 권한이 필요합니다.');
      return;
    }
    if(features&&!plan&&!saved&&routineIntent(value)){
      if(allowedRoutine(features)){setQuestion('');setRoutine(value);}
      else setError('반복 일보 점검은 가상 연습 환경에서 해당 권한이 필요합니다.');
      return;
    }
    if(features&&!plan&&!saved&&workerIntent(value)){
      if(isLab&&can('workerRequest')){setQuestion('');setWorkerRequest(true);}
      else setError('팀 작업자 신청은 권한이 있는 가상 서류 연습 환경에서 열 수 있습니다.');
      return;
    }
    if(features&&!plan&&!saved&&batchIntent(value)){
      if(can('receiptBatch')){setQuestion('');setBatch(true);}
      else setError('영수증 묶음 신청 권한이 필요합니다.');
      return;
    }
    const review = features && !plan && !saved && reviewIntent(value);
    if (review && review!=='catalog') {
      setQuestion('');
      if(can(review)) openReview(review);
      else setError(reviewNames[review]+' 권한이 필요합니다.');
      return;
    }
    const operation = features && !plan && !saved && operationIntent(value);
    if (operation) {
      setQuestion('');
      if (can(operation)) openOperation(operation);
      else setError(featureLabels[operation] + ' 권한이 필요합니다.');
      return;
    }
    const tool = features && !plan && !saved && officeIntent(value);
    if (tool) {
      setQuestion('');
      if (can(tool)) setOffice(tool);
      else setError(featureLabels[tool] + ' 권한이 필요합니다.');
      return;
    }
    const kind = features && !plan && !saved && intakeIntent(value);
    if (kind) {
      setQuestion('');
      if (can(kind)) setIntake(kind);
      else setError(intakeLabel[kind] + ' 권한이 필요합니다.');
      return;
    }
    inFlight.current = true;
    const request = ++sequence.current;
    setAction(null); setQuestion(''); setError(''); setBusy('조건을 확인하고 자료를 분석하고 있습니다.'); clearFiles();
    if (saved) { setPending(null); setResult(null); setView('table'); }
    setMessages(prev => [...prev.slice(-19), { role: 'user', text: value.trim() }]);
    try {
      if (features && !saved && !plan) {
        const answer = await handleAgentAction(value, features, manage);
        if (request !== sequence.current) return;
        if (answer) {
          setResult(null); setPending(null); setView('table'); setAction(answer);
          setMessages(prev => [...prev, { role: 'assistant', text: answer.title }]);
          return;
        }
      }
      const response = saved ? await client.runSaved(saved.id, saved.revision)
        : await client.analyze({ question: value.trim(), previousId: result?.id, ...(plan ? { plan } : {}), ...(pending ? { contextPlan: pending.plan } : {}), ...(pending?.savedMatches ? { savedContextId: pending.savedMatches.contextId } : {}) });
      if (request !== sequence.current) return;
      if (response.status === 'saved' && response.savedMatches) {
        setPending(response); setResult(null); setView('table');
        setMessages(prev => [...prev, { role: 'assistant', text: response.message || '저장한 분석 목록을 확인해 주세요.' }]);
      } else if (response.status === 'clarification') {
        // Keep reviewed saved choices available when clarification asks the user to select one.
        // Their server token/revisions are still rechecked when execution is requested.
        setPending(response.plan.operation === 'clarify' && pending?.savedMatches
          ? { ...response, plan: pending.plan, savedMatches: pending.savedMatches } : response);
        setMessages(prev => [...prev, { role: 'assistant', text: response.message || '조회 조건을 확인해 주세요.' }]);
      } else if (response.result) {
        const next = response.result;
        setPending(null); setResult(next);
        setMessages(prev => [...prev, { role: 'assistant', text: next.summary }]);
        if (next.plan.report.format !== 'none') {
          setView('report'); setBusy('같은 분석 결과로 파일을 만들고 있습니다.');
          if (['pdf', 'both'].includes(next.plan.report.format)) await prepareFile(next.id, 'pdf', request);
          if (request === sequence.current && ['xlsx', 'both'].includes(next.plan.report.format)) await prepareFile(next.id, 'xlsx', request);
        }
      } else throw new Error('분석 결과를 확인하지 못했습니다.');
    } catch (e) { if (request === sequence.current) setError(e instanceof Error ? e.message : '분석을 완료하지 못했습니다.'); }
    finally { if (request === sequence.current) { setBusy(''); inFlight.current = false; } }
  };
  const exportFile = async (format: 'pdf' | 'xlsx') => {
    if (!result || inFlight.current) return;
    inFlight.current = true; const request = ++sequence.current;
    setError(''); setBusy(`${format.toUpperCase()} 파일을 만들고 있습니다.`);
    try { await prepareFile(result.id, format, request); }
    catch (e) { if (request === sequence.current) setError(e instanceof Error ? e.message : '파일을 만들지 못했습니다.'); }
    finally { if (request === sequence.current) { setBusy(''); inFlight.current = false; } }
  };
  const reset = () => {
    sequence.current++; inFlight.current = false; clearFiles(); setBusy(''); setPending(null); setResult(null); setMessages([]); setAction(null); setError(''); setQuestion('');
  };
  const stop = () => { sequence.current++; inFlight.current = false; setBusy(''); setError('응답 표시를 중지했습니다. 서버에서 진행 중인 분석은 잠시 후 종료됩니다.'); };
  const showAmount = result?.plan.report.includeAmount !== false;
  const rows = result?.rows || [], largest = Math.max(...rows.map(row => row.manDay), 1);
  useEffect(()=>{
    if(starter)document.getElementById('ai-workspace-question')?.focus();
  },[starter]);
  const closeIntake = () => {
    setIntake(undefined);
    const url = new URL(window.location.href);
    if (url.searchParams.has('intake')) {
      url.searchParams.delete('intake');
      window.history.replaceState(window.history.state, '', url);
    }
  };
  if(features&&statement!==undefined)return allowStatementMemo(features)?<StatementMemo command={statement} close={closeRoutine}/>:
    <p role="alert">가상 청구메모 환경과 직책 권한을 확인해 주세요. <button onClick={closeRoutine}>돌아가기</button></p>;
  if(features&&monthly!==undefined)return allowedMonthly(features)?<MonthlySupport command={monthly} close={closeRoutine}/>:
    <p role="alert">가상 지원 보고 환경과 직책 권한을 확인해 주세요. <button onClick={closeRoutine}>돌아가기</button></p>;
  if(features&&consult!==undefined)return allowConsult(features)?<BillingTasks command={consult} close={closeRoutine}/>:
    <p role="alert">담당자 확인 실습 환경과 직책 권한을 확인해 주세요. <button onClick={closeRoutine}>돌아가기</button></p>;
  if(features&&transfer!==undefined)return allowTransfer(features)?<BillingTasks direct canAsk={allowConsult(features)} command={transfer} close={closeRoutine}/>:
    <p role="alert">가상 청구팀 변경 환경과 직책 권한을 확인해 주세요. <button onClick={closeRoutine}>돌아가기</button></p>;
  if(features&&correction!==undefined)return allowCorrection(features)?<DailyCorrection command={correction} close={closeRoutine}/>:
    <p role="alert">일보 정정 실습 환경과 직책 권한을 확인해 주세요. <button onClick={closeRoutine}>돌아가기</button></p>;
  if(features&&payroll!==undefined)return allowPayroll(features)?<PayrollClose command={payroll} close={closeRoutine}/>:
    <p role="alert">급여 마감 실습 환경과 급여·신고 권한을 확인해 주세요. <button onClick={closeRoutine}>돌아가기</button></p>;
  if(features&&balance!==undefined)return allowBalance(features)?<BalanceWatch command={balance} close={closeRoutine}/>:
    <p role="alert">미수금 변동 추적 실습 환경과 직책 권한을 확인해 주세요. <button onClick={closeRoutine}>돌아가기</button></p>;
  if(features&&preclose!==undefined)return allowPreclose(features)?<Preclose initial={preclose} close={closeRoutine}/>:
    <p role="alert">정산 마감 점검 연습 환경과 직책 권한을 확인해 주세요. <button onClick={closeRoutine}>돌아가기</button></p>;
  if(features&&slips)return allowSlips(features)?<MaterialSlip close={closeSlips}/>:
    <p role="alert">자재 전표 연습 환경과 직책 권한을 확인해 주세요. <button onClick={closeSlips}>돌아가기</button></p>;
  if(features&&routine!==undefined)return allowedRoutine(features)?<DailyRoutine initial={routine} close={closeRoutine}/>:
    <p role="alert">반복 점검 연습 환경과 직책 권한을 확인해 주세요. <button onClick={closeRoutine}>돌아가기</button></p>;
  if(features&&workerRequest)return isLab&&can('workerRequest')?<WorkerApplication close={closeWorker}/>:
    <p role="alert">팀 작업자 신청의 연습 환경과 권한을 확인해 주세요. <button onClick={closeWorker}>돌아가기</button></p>;
  if (features && batch) return can('receiptBatch')?<ReceiptBatch close={closeBatch}/>:<p role="alert">영수증 묶음 신청 권한을 확인해 주세요. <button onClick={closeBatch}>돌아가기</button></p>;
  if (features && reviewPage && reviewKinds.some(can)) return <AgentReviews page={reviewPage} client={client} features={features} open={openReview}/>;
  if (features && page && operationKinds.some(can)) return <AgentOperations page={page} features={features} onOpen={openOperation} />;
  if (features && office && can(office)) return <AgentOfficeTools kind={office} close={() => setOffice(undefined)} />;
  if (features && intake && can(intake)) return <AgentIntakePanel key={intake} kind={intake} onClose={closeIntake} />;
  return <section className="ai-workspace" aria-label="AI 업무 도우미">
    <header className="ai-workspace__header"><div><h1>AI 업무 도우미</h1>
      {features && <span className="cy-agent-label">Gemini {process.env.REACT_APP_AGENT_LAB === 'true' && '· 가상 자료 전용'}</span>}<p>일보·인력·확정 정산을 질문하고 같은 결과를 보고서로 만드세요.</p></div><button type="button" onClick={reset} disabled={managing}>새 대화</button></header>
    {onReturn?<button type="button" disabled={isBusy} onClick={onReturn}>← 통합 업무로 돌아가기</button>:features&&can('workHub')&&
      <a className="cy-ops-launch" href="/reports/ai-workspace?hub=all">
        <strong>통합 업무 찾기</strong><span>Gemini 추천 · 즐겨찾기 · 내 작업함</span><b>열기 →</b>
      </a>}
    {features&&!onReturn&&allowedMonthly(features)&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>openMonthly()}>
      <strong>월별 지원 노무내역서</strong><span>월·팀·현장별 지원 내역과 엑셀 대조</span><b>조회하기 →</b>
    </button>}
    {features&&!onReturn&&allowConsult(features)&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>openConsult()}>
      <strong>청구팀 담당자 확인</strong><span>두 후보 확인 요청 · 회신함과 원장 재검토</span><b>요청하기 →</b>
    </button>}
    {features&&!onReturn&&allowStatementMemo(features)&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>openStatement()}>
      <strong>대납출력부 청구메모 추가</strong><span>월·팀별 원문 비교 · 승인 후 한 줄 추가와 되돌리기</span><b>메모 쓰기 →</b>
    </button>}
    {features&&!onReturn&&allowTransfer(features)&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>openTransfer()}>
      <strong>숙소·차량·카드 청구팀 변경</strong><span>세 달 비교 · 적용일별 이력 분할과 청구 초안 변경</span><b>비교하기 →</b>
    </button>}
    {features&&!onReturn&&allowCorrection(features)&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>openCorrection()}>
      <strong>출력일보 공수 정정</strong><span>선택 행의 공수·금액 대조 · 가상 원장 저장과 되돌리기</span><b>정정하기 →</b>
    </button>}
    {features&&!onReturn&&allowPayroll(features)&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>openPayroll()}>
      <strong>급여 마감 점검</strong><span>공수부터 신고까지 6개 항목 대조 · 작업자별 원본 확인</span><b>점검하기 →</b>
    </button>}
    {features&&!onReturn&&allowBalance(features)&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>openBalance()}>
      <strong>미수금 변동 추적</strong><span>완납 재등장 · 입금 연결 · 계산서 변경 이력</span><b>잔액 비교 →</b>
    </button>}
    {features&&!onReturn&&allowPreclose(features)&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>openPreclose()}>
      <strong>정산 마감 전 점검</strong><span>공수·지원단가·청구 비교 · 지급 및 서류 누락 확인</span><b>점검하기 →</b>
    </button>}
    {features&&!onReturn&&allowSlips(features)&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>setSlips(true)}>
      <strong>자재 입고 전표 대조</strong><span>Gemini 판독 · 주문 잔량 확인 · 선택 입고</span><b>연습하기 →</b>
    </button>}
    {features&&!onReturn&&allowedRoutine(features)&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>setRoutine('')}>
      <strong>미제출 일보 반복 점검</strong><span>전날 배정·일보 대조와 팀별 안내문</span><b>점검 설정 →</b>
    </button>}
    {isLab&&features&&!onReturn&&can('workerRequest')&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>setWorkerRequest(true)}>
      <strong>팀 작업자 등록 신청</strong><span>가상 신분증·통장 대조와 사무실 승인 확인</span><b>연습하기 →</b>
    </button>}
    {features&&!onReturn&&can('receiptBatch')&&<button type="button" className="cy-ops-launch" disabled={isBusy} onClick={()=>setBatch(true)}>
      <strong>영수증 묶음 신청</strong><span>최대 10장 · 중복 대조와 선택 접수</span><b>검토하기 →</b>
    </button>}
    {features && !onReturn && (can('receipt') || can('worker')) && <nav className="intake-launchers" aria-label="문서로 등록">
      {can('receipt') && <button disabled={isBusy} onClick={() => setIntake('receipt')}><ReceiptText size={26} />
        <span><strong>{intakeLabel.receipt}</strong><small>영수증을 읽고 사용팀·청구팀 확인</small></span></button>}
      {can('worker') && <button disabled={isBusy} onClick={() => setIntake('worker')}><ContactRound size={26} />
        <span><strong>{intakeLabel.worker}</strong><small>신분증과 통장을 읽고 등록 전 검토</small></span></button>}
    </nav>}
    {features && !onReturn && operationKinds.some(can) && <button type="button" className="cy-ops-launch" disabled={isBusy} onClick={() => openOperation('catalog')}>
      <strong>원장·현장 업무 {operationKinds.filter(can).length}개</strong><span>매출·청구, 자재, 일보, 견적과 급여 대조</span><b>업무 찾기 →</b>
    </button>}
    {features && !onReturn && reviewKinds.some(can) && <button type="button" className="cy-ops-launch cy-review-launch" disabled={isBusy} onClick={()=>openReview('catalog')}>
      <strong>승인 전 점검과 보고 예약</strong><span>이체·계정·계산서 점검, 안내문 작성과 정기 보고</span><b>업무 {reviewKinds.filter(can).length}개 →</b>
    </button>}
    {features && !onReturn && <nav className="cy-agent-tools" aria-label="빠른 업무">
      <button disabled={isBusy} onClick={() => void submit('지난달 현장별 공수와 일보 금액을 보여줘')}>현장별 공수</button>
      <button disabled={isBusy} onClick={() => void submit('어제 미제출 일보 확인')}>미제출 점검</button>
      {officeKinds.filter(can).map(tool => <button key={tool} disabled={isBusy} onClick={() => setOffice(tool)}>{featureLabels[tool]}</button>)}
      <button disabled={isBusy} onClick={() => void submit('메뉴 찾기')}>내 메뉴 찾기</button>
      {can('support') && <button disabled={isBusy} onClick={() => void submit('지난달 외부지원간곳 노무내역서' + (can('export') ? ' 엑셀' : ''))}>외부지원 노무내역서</button>}
      {can('usage') && <button disabled={isBusy} onClick={() => void submit('Gemini 사용량')}>사용량</button>}
      {manage && <a href="/admin/menu-manager?agent=positions">직책 권한 설정 ↗</a>}
    </nav>}
    <div className="ai-workspace__layout">
      <aside className="ai-workspace__conversation" aria-label="대화">
        <div className="ai-workspace__messages" aria-live="polite">{messages.map((message, index) => <div key={index} className={`ai-workspace__message ai-workspace__message--${message.role}`}><span>{message.role === 'user' ? '나' : 'CY'}</span><p>{message.text}</p></div>)}</div>
        {pending && <div className="ai-workspace__choices" aria-label="대상 선택">{pending.choices?.map(choice => <button key={choice.id} disabled={isBusy} onClick={() => {
          const plan = { ...pending.plan, filters: pending.plan.filters.map((filter, index) => index === choice.filterIndex ? { ...filter, id: choice.id, name: choice.name } : filter) };
          void submit(`${choice.label} 선택`, plan);
        }}>{choice.label}</button>)}</div>}
        <form onSubmit={event => { event.preventDefault(); void submit(question); }}>
          <label htmlFor="ai-workspace-question">업무 요청</label>
          <textarea id="ai-workspace-question" value={question} onChange={event => setQuestion(event.target.value)} maxLength={1200} rows={3} placeholder={messages.length ? '그중 A현장만, 팀별로 나눠줘' : '예) 지난달 현장별 공수와 일보 금액을 보여줘'} />
          <div className="ai-workspace__actions"><button className="ai-workspace__primary" disabled={isBusy || !question.trim()} type="submit">요청하기</button>{busy && <button type="button" onClick={stop}>응답 표시 중지</button>}</div>
        </form>
        <p className="ai-workspace__note">조회 범위는 현재 계정 권한을 따릅니다. 일보 산출액은 확정 정산액·실지급액과 다릅니다.</p>
        {can('save') && <SavedAnalyses client={client} result={result} disabled={isBusy}
          onRun={item => submit(`저장한 분석 “${item.name}” 다시 실행`, undefined, item)}
          onManaging={value => { inFlight.current = value; setManaging(value); }} />}
        {can('schedule') && <ScheduledReports canExport={can('export')} client={client} disabled={isBusy} onManaging={value => { inFlight.current = value; setManaging(value); }} />}
      </aside>
      <main ref={outcomeRef} className="ai-workspace__results" aria-label="업무 결과">
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert" className="ai-workspace__error">{error}</p>}
        {action ? <section className="cy-agent-outcome" aria-live="polite"><h2>{action.title}</h2><p>{action.description}</p>
          {action.items?.map((item, i) => <div key={i}>{item}</div>)}
          {action.links?.map(link => <a key={link.path} href={link.path}>{link.text} ↗</a>)}
        </section> : pending?.savedMatches ? <SavedMatches items={pending.savedMatches.items} disabled={isBusy} onRun={item => submit(`저장한 분석 “${item.name}” 다시 실행`, undefined, item)} /> : !result && !messages.length ? (<div className="ai-workspace__examples"><h2>이렇게 질문해 보세요</h2>{EXAMPLES.filter((_, i) => i > 0 || can('save')).map(example => <button key={example} disabled={isBusy} onClick={() => void submit(example)}>{example}</button>)}</div>) : !result ? <div className="ai-workspace__empty"><h2>질문에서 보고서까지</h2><p>조회 조건과 집계 기준, 원본 내역을 함께 확인할 수 있습니다.</p><p>예: 지난달 현장별 공수 → A현장만 팀별로 → PDF와 엑셀로</p></div> : <>
          <div className="ai-workspace__result-heading"><h2>{result.evidence ? '일보·지원비 저장 근거 점검' : result.missingBilling ? '정산 미연결 청구서 점검' : result.reconciliation ? '정산 청구서 대사' : result.plan.operation === 'search' ? '현재 인력 DB 검색' : `${AI_GROUP_LABELS[result.plan.groupBy]}별 분석`}</h2><span>{result.completeness === 'partial' ? '부분 결과' : '조회 완료'}</span></div>
          <div className="ai-workspace__conditions"><span>{result.plan.operation === 'search' ? '현재 마스터 기준' : `${result.plan.range.startDate} ~ ${result.plan.range.endDate}`}</span>{result.plan.comparison && <span>비교 {result.plan.comparison.startDate} ~ {result.plan.comparison.endDate}</span>}{result.plan.filters.map(filter => <span key={filter.entity}>{filter.name}</span>)}</div>
          {result.warnings.length > 0 && <ul className="ai-workspace__warnings">{result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
          {!result.settlement && result.plan.operation !== 'search' && <div className="ai-workspace__metrics"><div><span>공수</span><strong>{formatNumber(result.totals.manDay)}</strong></div><div><span>고유 작업자</span><strong>{formatNumber(result.totals.workers)}명</strong></div>{showAmount && <div><span>일보 산출액</span><strong>{formatNumber(result.totals.amount)}원</strong></div>}</div>}
          {result.settlement && !result.reconciliation && !result.missingBilling && !result.evidence && <SettlementMetrics result={result} />}
          {result.reconciliation && <ReconciliationMetrics result={result} />}
          {result.evidence && <EvidenceMetrics result={result} />}
          {result.missingBilling && <MissingBillingMetrics result={result} />}
          <nav className="ai-workspace__tabs" aria-label="분석 결과 보기">{(['table', 'chart', 'sources', 'report'] as const).map(key => <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>{({ table: '표', chart: '그래프', sources: '근거', report: '보고서' })[key]}</button>)}</nav>
          {!result.settlement && view === 'table' && <div className="ai-workspace__table-wrap">{result.plan.operation === 'search' ? <><p>전체 {result.records.length}건 · 화면에 최대 50건 표시</p><table><thead><tr><th>이름</th><th>소속팀</th><th>상태</th><th>계좌</th></tr></thead><tbody>{result.records.slice(0, 50).map(row => <tr key={row.id}><td>{row.name}<small>{row.id}</small></td><td>{row.teamName || '미지정'}</td><td>{row.status || '미지정'}</td><td>{row.accountRegistered === null ? '확인 대상 아님' : row.accountRegistered ? '등록' : '미등록'}</td></tr>)}</tbody></table>{!result.records.length && <p>조건에 맞는 자료가 없습니다.</p>}</> : <><p>전체 {rows.length}개 그룹 · 화면에 최대 50개 표시</p><table><thead><tr><th>{AI_GROUP_LABELS[result.plan.groupBy]}</th><th>공수</th><th>인원</th>{showAmount && <th>일보 산출액</th>}{result.previousTotals && <><th>전기 공수</th><th>공수 증감률</th>{showAmount && <><th>전기 산출액</th><th>금액 증감률</th></>}</>}</tr></thead><tbody>{rows.slice(0, 50).map(row => <tr key={row.id}><td>{row.name}</td><td>{formatNumber(row.manDay)}</td><td>{row.workers}명</td>{showAmount && <td>{formatNumber(row.amount)}원</td>}{result.previousTotals && <><td>{formatNumber(row.previous?.manDay || 0)}</td><td>{percentage(row.manDayChangePercent)}</td>{showAmount && <><td>{formatNumber(row.previous?.amount || 0)}원</td><td>{percentage(row.amountChangePercent)}</td></>}</>}</tr>)}</tbody></table>{!rows.length && <p>조건에 맞는 일보가 없습니다.</p>}</>}</div>}
          {!result.settlement && view === 'chart' && <div aria-label="그룹별 공수 막대그래프" className="ai-workspace__chart"><p>현재 정렬 기준 상위 10개 그룹 · 공수</p>{rows.slice(0, 10).map(row => <div key={row.id}><span>{row.name}</span><div><i style={{ width: `${Math.max(0, row.manDay) / largest * 100}%` }} /></div><b>{formatNumber(row.manDay)}</b></div>)}{!rows.length && <p>집계 결과가 있을 때 그래프를 표시합니다.</p>}</div>}
          {!result.settlement && view === 'sources' && <div><p>조회 시점: {new Date(result.createdAt).toLocaleString('ko-KR')}</p><p>결과 ID: {result.id}</p><p>원본 일보 {result.totals.reports}건 · 파일에는 전체 결과를 반영합니다.</p><dl>{AI_METRICS.map(metric => <React.Fragment key={metric.id}><dt>{metric.label}</dt><dd>{metric.definition}</dd></React.Fragment>)}</dl><a href="/reports/daily?tab=list-v2">일보 화면 열기</a><div className="ai-workspace__table-wrap"><table><thead><tr><th>일보 ID</th><th>일자</th><th>현장</th><th>작업자</th></tr></thead><tbody>{result.details.slice(0, 50).map((row, index) => <tr key={`${row.reportId}-${index}`}><td>{row.reportId}</td><td>{row.date}</td><td>{row.siteName}</td><td>{row.workerName}</td></tr>)}</tbody></table></div></div>}
          {result.settlement && !result.reconciliation && !result.missingBilling && !result.evidence && <SettlementResults result={result} view={view} />}
          {result.reconciliation && <ReconciliationResults result={result} view={view} />}
          {result.evidence && <EvidenceResults result={result} view={view} />}
          {result.missingBilling && <MissingBillingResults result={result} view={view} />}
          {view === 'report' && <div className="ai-workspace__report"><h3>{result.plan.report.title || '일보 분석 보고서'}</h3><p>{result.plan.report.includeDetails ? '상세 내역 포함' : '요약과 그룹별 결과'} · {showAmount ? '금액 포함' : '금액 제외'} · {result.plan.report.splitByGroup ? '그룹별 시트 분리' : '통합 시트'}</p><p>“금액 열 빼줘”, “상세 내역 포함”, “팀별 시트로 나눠줘”처럼 요청할 수 있습니다.</p>{can('export') && <div className="ai-workspace__actions"><button disabled={isBusy} onClick={() => void exportFile('pdf')}>PDF 만들기</button><button disabled={isBusy} onClick={() => void exportFile('xlsx')}>엑셀 만들기</button></div>}<p className="ai-workspace__note">계정별 최신 분석 결과를 1시간 동안 출력할 수 있습니다. 새 분석 또는 권한 변경 후에는 다시 조회해야 할 수 있습니다.</p></div>}
          {files.length > 0 && <div className="ai-workspace__files" aria-label="완성 파일">{files.map(file => <a key={file.format} href={file.url} download={file.name}>{file.format.toUpperCase()} 다운로드</a>)}</div>}
        </>}
      </main>
    </div>
  </section>;
}
