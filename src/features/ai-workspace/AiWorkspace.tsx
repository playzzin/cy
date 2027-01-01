import {ChatPoint,ConversationMenu,memoryIntent,PausedWork,Recall,useMemoryChoice,usePause} from './conversation';
import {Activity,createTrace,ExecutionTrace,Trace} from './executionTrace';
import {checkedRead} from './checkedRead';
import {Progress,runBatch} from './compoundRun';
import {BatchProgress} from './BatchProgress';
import {ChatWork,WorkExamples} from './ChatWork';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AI_GROUP_LABELS, AI_METRICS, AiPlan, AiResponse, AiResult, AiSavedAnalysis } from './contract';
import type { WorkspaceClient, WorkspaceFile } from './service';
import { SettlementMetrics, SettlementResults } from './SettlementResults';
import { ReconciliationMetrics, ReconciliationResults } from './ReconciliationResults';
import { SavedAnalyses } from './SavedAnalyses';
import { SavedMatches } from './SavedMatches';
import { MissingBillingMetrics, MissingBillingResults } from './MissingBillingResults';
import { EvidenceMetrics, EvidenceResults } from './EvidenceResults';
import type { Feature } from './AgentAccess';
import type { IntakeTicket } from './intake';
import { AgentIntakePanel, IntakeResult } from './AgentIntakePanel';
import { MonthlySupport } from './MonthlySupport';
import { RequestComposer } from './RequestComposer';
import {BillingTransfer,FollowUp} from './BillingTransfer';
import type {Receipt,Review} from './billingTransferModel';
import {saveLocal,verifyLocal,LocalResult} from './localDelivery';
import { isReviewTool, canOpen, clearTaskUrl, requestedTask, TaskMenu, TaskReview, Selection } from './WorkspaceTools';
import { ActionResult, handleAgentAction } from './agentActions';
import { isLab } from './operations';
import {agentOptions,nativeOptions,driveLab,enabled as canDrive,initialDrive,shouldDrive,startDrive} from './driveState';
import {DriveCatalog} from './DriveCatalog';
import {currentMenu} from './menuCommands';
import './drive.css';
import { hubRequest } from './workHubModel';
import {checkMonthlySource,createRun,Delivery,prepareAnalysisDelivery,prepareMonthlyDelivery,requestFile,Run,wantsDownload} from './agentDelivery';
import {retryRead} from './recovery';
import {pcQuestion} from './pcModel';
import {FileText,Monitor,Workflow} from 'lucide-react';
import {Dictation} from './Dictation';
import {InquiryPanel} from './InquiryPanel';
import {Command as BookCommand,workbookCommand,unsupportedBook} from './dailyWorkbook';
import {BenchPanel} from './BenchPanel';
import {benchRequest,JobRequest,Review as LabReview} from './benchRequest';
import {DailyWorkshop} from './DailyWorkshop';
import {Ask,Inquiry,Waiting,inquiryRequest,repeatCurrentMonth} from './inquiry';
import {PracticeMenu} from './PracticeMenu';
import {conversationTask,planRequest} from './agentPlan';
import {reportCommand} from './reportCatalog';
import { Batch, ChatPlan, ExecutionPlan } from './ExecutionPlan';
import { MenuDesk } from './MenuDesk';
import { contextualRequest, ScreenContext } from './menuWork';
import { Inspection, inspectScreen, inspectionMode } from './screenInspection';
import './aiWorkspace.css';

const heldPoint=(ids:string[],p?:ChatPoint)=>!!p&&ids.includes(p.id);
type Message = { role: 'user' | 'assistant'; text: string; ticket?: IntakeTicket };
type PreparedFile = { url: string; name: string; format: 'pdf' | 'xlsx' };
const formatNumber = (value: number) => value.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
const percentage = (value: number | null) => value === null ? '기준값 0' : `${value > 0 ? '+' : ''}${value}%`;
const reportCount=(r:AiResult)=>r.evidence?.rows.length??r.missingBilling?.teams.length??r.reconciliation?.rows.length??
  r.settlement?.rows.length??(r.plan.operation==='search'?r.records.length:r.rows.length);
const fileUrl = (file: WorkspaceFile) => URL.createObjectURL(new Blob([Uint8Array.from(atob(file.base64), char => char.charCodeAt(0))], { type: file.contentType }));

const PCDesk=React.lazy(()=>import('./PCDesk'));
const ReportDesk=React.lazy(()=>import('./ReportDesk'));
const AgentPilot=React.lazy(()=>import('./AgentPilot'));
export function AiWorkspace({ client, features, manage, screen, pcDev }: { client: WorkspaceClient; features?: Feature[]; manage?: boolean; screen?: ScreenContext; pcDev?:boolean }) {
  const [active, setActive] = useState<Selection | undefined>(() => features && !screen ? requestedTask() : undefined);
  const [billing,setBilling]=useState<FollowUp>();
  const receipt=useRef<Receipt>();
  const toolSummary=useRef('');
  const rememberSummary=useCallback((value:string)=>{toolSummary.current=value;},[]);
  const toolHeading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(active?.fromChat||billing)toolHeading.current?.focus();},[active,billing]);
  const can = (feature: Feature) => !features || features.includes(feature);
  const [action, setAction] = useState<ActionResult | null>(null);
  const [inspection,setInspection]=useState<Inspection>();
  const automatic = isLab && !!features?.includes('workHub') && features.includes('read');
  const memoryAllowed=automatic&&can('save');
  const driveAvailable=automatic&&canDrive(features);
  const pcAvailable=driveLab&&pcDev&&driveAvailable&&can('monthlySupport')&&can('support')&&can('export')&&can('save');
  const reportsAvailable=driveLab&&pcDev&&driveAvailable;
  const [pilot,setPilot]=useState<string|undefined>(()=>reportsAvailable&&!screen&&new URLSearchParams(window.location.search).get('hub')==='agent'?'':undefined);
  const [reportAsk,setReportAsk]=useState<string|undefined>(()=>reportsAvailable&&!screen&&new URLSearchParams(window.location.search).get('hub')==='reports'?'':undefined);
  const [pc,setPC]=useState<string|undefined>(()=>pcAvailable&&!screen&&new URLSearchParams(window.location.search).get('pc')==='1'?'':undefined);
  const [driving,setDriving]=useState(initialDrive);
  const {enabled:remember,toggle:toggleMemory}=useMemoryChoice();
  const [selected,setSelected]=useState<ChatPoint>();
  const {paused,pause,watch,reset:clearPause}=usePause();
  const [execution, setExecution] = useState<ChatPlan|null>(null);
  const [batch,setBatch]=useState<Progress>();
  const [attach,setAttach]=useState(false);
  const [editing,setEditing]=useState(false);
  const [reportLock,setReportLock]=useState(false);
  const [downloaded,setDownloaded]=useState(false);
  const [deliveries,setDeliveries]=useState<Delivery[]>([]);
  const [trace,setTrace]=useState<Trace>([]);
  const activity=useRef<Activity>();
  const clearTrace=useCallback(()=>{
    activity.current?.close();activity.current=undefined;setTrace([]);
  },[]);
  const running=useRef<Run|null>(null);
  const halt=useCallback(()=>{running.current?.stop();running.current=null;},[]);
  const initialRequest=useRef('');
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const lastFormat=useRef<{resultId:string;id:string;revision:number}>();
  const [result, setResult] = useState<AiResult | null>(null);
  const [pending, setPending] = useState<AiResponse | null>(null);
  const [busy, setBusy] = useState('');
  const [review,setReview]=useState<LabReview>();
  const [book,setBook]=useState<BookCommand>();
  const [answer,setAnswer]=useState<Inquiry>();
  const [waiting,setWaiting]=useState<Waiting>();
  const [showSaved,setShowSaved] = useState(false);
  const [menuVersion,setMenuVersion] = useState(0);
  const [managing, setManaging] = useState(false);
  const isBusy = Boolean(busy) || managing || reportLock;
  const driveOnly=driveAvailable&&driving&&!active&&!batch&&!selected;
  const offerNative=driveLab&&pcDev&&can('save');
  const examples=offerNative?[...nativeOptions,...agentOptions]:agentOptions;
  const recoveryDemo=driveOnly&&new URLSearchParams(window.location.search).get('recovery')==='1';
  const [error, setError] = useState('');
  const [view, setView] = useState<'table' | 'chart' | 'sources' | 'report'>('table');
  const [files, setFiles] = useState<PreparedFile[]>([]);
  const outcomeRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if ((((inspection || action || result || error || execution?.workflow) && !busy && !deliveries.length) ||
      !!batch?.batch.id) && (screen || window.innerWidth <= 850)) {
      outcomeRef.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [action, result, busy, error,deliveries.length,execution?.workflow,inspection,screen,batch?.batch.id]);
  const history = useRef<HTMLDivElement>(null);
  useEffect(() => { if (history.current) history.current.scrollTop = history.current.scrollHeight; }, [messages]);
  const sequence = useRef(0), urls = useRef<string[]>([]), inFlight = useRef(false);
  useEffect(() => () => { activity.current?.close();halt(); sequence.current++; urls.current.forEach(url => URL.revokeObjectURL(url)); }, [halt]);
  const clearFiles = () => { setDeliveries([]);urls.current.forEach(url => URL.revokeObjectURL(url)); urls.current = []; setFiles([]); };
  const invalidate = useCallback((message:string)=>{
    setReview(undefined);setBook(undefined);setAnswer(undefined);setWaiting(undefined);
    if(!message)clearTrace();
    else {
      activity.current?.finish('stopped','요청 종료 · 후속 실행 중단');
      activity.current?.close();
    }
    setBatch(undefined);setAttach(false);
    setSelected(undefined);setBilling(undefined);setActive(undefined);receipt.current=undefined;toolSummary.current='';
    halt();setDeliveries([]);sequence.current++; inFlight.current=false; urls.current.forEach(url=>URL.revokeObjectURL(url));urls.current=[];
    lastFormat.current=undefined;initialRequest.current='';setReportLock(false);setFiles([]);setBusy('');setPending(null);setResult(null);setMessages([]);
    setAction(null);setInspection(undefined);setExecution(null);setError(message);setQuestion('');setDownloaded(false);setEditing(false);
  },[halt,clearTrace]);
  useEffect(()=>{
    const leave=()=>{
      if(document.hidden&&running.current){
        pause();
        invalidate('화면이 바뀌어 남은 작업을 중단했습니다.');
      }
    };
    document.addEventListener('visibilitychange',leave);
    return ()=>document.removeEventListener('visibilitychange',leave);
  },[invalidate,pause]);
  useEffect(()=>{
    if(batch||!execution?.validForMs||execution.intake)return; // A batch shares one deadline.
    const timer=window.setTimeout(()=>invalidate('대화가 만료됐습니다. 업무를 다시 요청해 주세요.'),execution.validForMs);
    return ()=>window.clearTimeout(timer);
  },[execution,invalidate,batch]);
  const batchId=batch?.batch.id;
  useEffect(()=>{
    if(!batchId)return;
    const timer=window.setTimeout(()=>invalidate('복합 업무가 만료됐습니다. 원본을 다시 조회해 주세요.'),600000);
    return ()=>window.clearTimeout(timer);
  },[batchId,invalidate]);
  const changeText=(value:string)=>{
    setQuestion(value);setEditing(true);setDownloaded(false);
    if(deliveries.length)setDeliveries([]);
  };
  const prepareFile = async (id: string, format: 'pdf' | 'xlsx', request: number) => {
    if (!can('export')) throw new Error('파일 출력 권한이 필요합니다.');
    const file = await client.exportFile(id, format);
    if (request !== sequence.current) return;
    const url = fileUrl(file); urls.current.push(url);
    setFiles(prev => [...prev.filter(value => value.format !== format), { url, name: file.fileName, format }]);
  };
  const deliver = (filesToSend:Delivery[],command:string,run:Run) => {
    run.check();
    if(!filesToSend.length)return;
    // Browsers may suppress scripted downloads. Always leave a verified item in the conversation.
    setDeliveries(filesToSend);
    if(filesToSend.length===1&&wantsDownload(command)){
      try{
        activity.current?.stage('브라우저에 다운로드 요청','파일 대조 통과');
        setDeliveries([requestFile(filesToSend[0],run)]);
        activity.current?.finish('done','다운로드 요청 · 기기 저장 미확인');
      }
      catch{activity.current?.finish('attention','직접 받기 필요');setError('브라우저에서 자동 다운로드를 시작하지 못했습니다. 파일 받기를 눌러 주세요.');}
    }else activity.current?.finish('done','검증한 파일 '+filesToSend.length+'개 준비');
  };
  const receive = async (file:Delivery,choice?:File|'save') => {
    if(inFlight.current||!execution||!deliveries.includes(file)||!can('export'))return;
    clearPause();
    if(execution.point)watch(Promise.resolve(execution.point));
    const run=createRun(45000,2);
    running.current=run;
    inFlight.current=true;
    const request=++sequence.current;
    setBusy('최신 원본과 출력 권한을 다시 확인하고 있습니다.');setError('');
    const log=activity.current;
    const refresh=async()=>{
      log?.stage('원본과 출력 권한 재확인');
      const notice=(note:string)=>log?.stage(note);
      if(execution.monthly)await retryRead(()=>run.step(()=>checkMonthlySource(execution)),run.check,notice);
      else if(result){
        const receipt=await retryRead(()=>run.step(()=>client.verifyDelivery(result.id)),run.check,notice);
        if(receipt.verifiedId!==result.id)throw new Error('분석 결과가 바뀌었습니다. 다시 조회해 주세요.');
      }
      else throw new Error('다시 조회해 주세요.');
      log?.stage(choice==='save'?'파일 저장과 재열람':choice?'선택한 파일의 전체 내용 대조':'브라우저 다운로드 요청');
    };
    try{
      let local:LocalResult|undefined;
      if(choice==='save'){
        log?.stage('저장 위치 선택');
        setBusy('저장 위치를 선택하면 원본을 다시 확인하고 파일을 저장합니다.');
        local=await saveLocal(file,run,refresh);
      }else{
        await refresh();
        if(choice){
          try{local=await verifyLocal(file,choice,run);}
          catch{local={state:'unknown',message:'파일을 읽지 못했습니다. 다시 선택해 주세요.'};}
        }
      }
      if(request!==sequence.current)return;
      run.check();
      const sent=local?{...file,local}:requestFile(file,run);
      setBatch(prev=>prev&&({...prev,items:prev.items.map(item=>item.files.includes(file)?
        {...item,files:item.files.map(f=>f===file?sent:f)}:item)}));
      setDeliveries(prev=>prev.map(f=>f===file?sent:f));
      if(!local)log?.finish('done','다운로드 요청 · 기기 저장 미확인');
      else if(local.state==='cancelled')log?.finish('stopped','위치 선택 취소');
      else if(local.state==='verified')log?.finish('done','기기에서 읽은 파일과 전체 내용 일치');
      else log?.finish('attention',local.state==='mismatch'?'다른 파일이 선택됨':'저장 확인 필요');
    }catch(e){
      log?.finish('failed','파일 전달 중단');
      if(request===sequence.current)invalidate(e instanceof Error?e.message:'출력 범위를 다시 확인해 주세요.');
    }finally{
      if(request===sequence.current){halt();inFlight.current=false;setBusy('');}
    }
  };
  const showPart=(progress:Progress,index:number)=>{
    const item=progress.items[index];
    if(!item)return;
    const plan=item.plan;
    initialRequest.current=progress.batch.jobs[index].text;
    setBatch({...progress,selected:index});setQuestion('');setEditing(false);setAttach(false);
    setExecution(item.state==='closed'?null:plan);setPending(item.pending||null);setResult(item.result||null);
    setAction(item.action||null);setDeliveries(item.files);setView('table');setError('');
    setSelected(undefined);setFiles([]);setInspection(undefined);setShowSaved(false);setDownloaded(false);
  };
  const executeBatch=async (list:Batch,request:number,run:Run,log:Activity,prior?:Progress)=>{
    if(!features)return;
    const keep=prior?.remember??(memoryAllowed&&remember);
    setBusy('업무를 순서대로 확인하고 있습니다.');
    setError('');setExecution(null);setDeliveries([]);setAction(null);setResult(null);setPending(null);setEditing(false);
    const done=await runBatch(list,{client,features,manage,run,log,remember:keep,watch:keep?watch:undefined,
      publish:progress=>{if(sequence.current===request)setBatch(progress);}
    },prior?.items);
    if(request!==sequence.current)return;
    const completed=done.items.filter(r=>r.state==='done'||r.state==='attention').length;
    const wait=done.items.at(-1)?.state;
    const index=wait==='review'||wait==='clarify'?done.selected:done.items.findIndex(i=>i.files.length);
    showPart(done,index<0?done.selected:index);
    const note=wait==='review'?' · 직접 검토 대기':wait==='clarify'?' · 조건 확인 필요':'';
    setMessages(prev=>[...prev.slice(-19),{role:'assistant',text:list.jobs.length+'개 업무 중 '+completed+'개 완료'+note+'\n'+
      done.items.map((item,i)=>(i+1)+'. '+item.summary).join('\n')}]);
  };
  const proceed=async()=>{
    if(!batch||isBusy||inFlight.current||batch.items.length>=batch.batch.jobs.length||
      !['closed','review'].includes(batch.items.at(-1)?.state||''))return;
    inFlight.current=true;
    const request=++sequence.current;
    const run=createRun(150000,42);
    const log=createTrace(setTrace);
    clearTrace();clearPause();running.current=run;activity.current=log;
    try{await executeBatch(batch.batch,request,run,log,batch);}
    catch(e){
      if(request===sequence.current)invalidate(e instanceof Error?e.message:'남은 업무를 중단했습니다.');
    }finally{if(request===sequence.current){halt();inFlight.current=false;setBusy('');}}
  };
  const closeReview=(summary:string)=>{
    setAttach(false);
    setBatch(prev=>{
      if(!prev||prev.items[prev.selected]?.state!=='review')return prev;
      return {...prev,items:prev.items.map((item,i)=>i===prev.selected?{...item,state:'closed',summary}:item)};
    });
  };
  const example=(value:string)=>{
    changeText(value);
    document.getElementById('ai-workspace-question')?.focus();
  };
  const workbench=async(value:string,request:JobRequest,action='agentBench')=>{
    if(inFlight.current||reportLock)return;
    const id=++sequence.current;
    inFlight.current=true;
    clearPause();clearTrace();clearFiles();setPending(null);setExecution(null);setBatch(undefined);setAction(null);
    setResult(null);setSelected(undefined);setShowSaved(false);setAnswer(undefined);setWaiting(undefined);setEditing(false);
    setBook(undefined);setBusy('가상 원장을 대조하고 있습니다.');setError('');setQuestion('');
    if(!request.previous)setReview(undefined);
    setMessages(prev=>[...prev.slice(-18),{role:'user',text:value}]);
    try{
      if(action==='agentBenchFile'){
        const file=await hubRequest<WorkspaceFile>(action,request);
        if(id!==sequence.current)return;
        if(!review?.plan.file||file.verifiedId!==review.id||review.id!==request.previous||
          !file.fileName.endsWith('.'+review.plan.file)||!file.base64.startsWith(review.plan.file==='pdf'?'JVBER':'UEsD'))
          throw new Error('파일과 조회 조건을 다시 확인하세요.');
        const a=document.createElement('a');
        a.download=file.fileName;
        a.href=fileUrl(file);
        try{a.click();}finally{window.setTimeout(()=>URL.revokeObjectURL(a.href),30000);}
        setMessages(prev=>[...prev,{role:'assistant',text:'조회한 원장을 다시 대조했습니다. '+file.fileName+' 다운로드를 요청했습니다.'}]);
        return;
      }
      let reply=await hubRequest<LabReview>(action,action==='agentBenchApprove'?{...request,confirmed:true}:request);
      if(id!==sequence.current)return;
      if(action==='agentBenchApprove'){
        setReview(reply);
        reply=await hubRequest<LabReview>('agentBenchRead',request);
      }
      if(id!==sequence.current)return;
      setReview(reply);
      setMessages(prev=>[...prev,{role:'assistant',text:reply.plan.title+' · '+(reply.verified?'가상 원장 재조회 일치':reply.plan.note)}]);
    }catch(e){
      if(id===sequence.current){
        if(action==='agentBenchApprove')setReview(old=>old?{...old,receipt:old.receipt||'확인 필요',plan:{...old.plan,approval:undefined}}:undefined);
        else if(action!=='agentBenchRead')setReview(undefined);
        setError(e instanceof Error?e.message:'처리 결과를 확인할 수 없습니다.');
      }
    }finally{if(id===sequence.current){inFlight.current=false;setBusy('');}}
  };
  const inquire=async(value:string,query:Ask)=>{
    if(inFlight.current||reportLock)return;
    const id=++sequence.current;
    inFlight.current=true;
    clearPause();clearTrace();clearFiles();setPending(null);setExecution(null);setBatch(undefined);setAction(null);
    setResult(null);setSelected(undefined);setShowSaved(false);setAnswer(undefined);setWaiting(undefined);setEditing(false);
    setBusy('현재 권한과 원장 근거를 대조하고 있습니다.');setError('');setQuestion('');
    setMessages(prev=>[...prev.slice(-18),{role:'user',text:value}]);
    try{
      const next=await hubRequest<Inquiry>('agentInquiry',query);
      if(id!==sequence.current)return;
      if(next.kind!==query.kind||!next.id||!next.sheet)throw new Error('조회 조건을 다시 확인해 주세요.');
      // Retain only the visible scope of a successful follow-up. Server tickets
      // remain authoritative and are revalidated before every actual read.
      const previous=query.previous&&answer?.id===query.previous?answer:undefined;
      setAnswer(query.kind==='externalSides'?{...next,activeTeam:query.pick??previous?.activeTeam,
        activePart:query.part??previous?.activePart}:next);
      setMessages(prev=>[...prev,{role:'assistant',text:next.sheet.title+' · '+next.sheet.note}]);
    }catch(e){if(id===sequence.current)setError(e instanceof Error?e.message:'원본을 확인하지 못했습니다.');}
    finally{if(id===sequence.current){inFlight.current=false;setBusy('');}}
  };
  const submit = async (value: string, plan?: AiPlan, saved?: Pick<AiSavedAnalysis,'id'|'revision'>&{thisMonth?:boolean}, recall?:Recall, fresh=false) => {
    if (!value.trim() || inFlight.current || reportLock) return;
    // The explicit choice can be repeated only for the visible result. Never reuse its files or approval.
    const choice=lastFormat.current;
    lastFormat.current=undefined;
    if(choice&&result?.id===choice.resultId&&reportsAvailable&&automatic&&!driveOnly&&!fresh&&!recall&&!plan&&!saved&&
      !selected&&!book&&!review&&!answer&&!waiting&&repeatCurrentMonth(value)){
      saved={id:choice.id,revision:choice.revision,thisMonth:true};
    }
    const planning=automatic&&!saved&&!plan;
    if(reportsAvailable&&planning&&!recall&&!selected&&!driveOnly){
      const job=benchRequest(value,fresh?undefined:review);
      if(job?.job==='hold'){
        setBook(prev=>prev?{...prev,blocked:true}:prev);
        clearFiles();
        setQuestion(value);
        setError('요청한 대상이나 조건을 모두 확인할 수 없어 실행하지 않았습니다. 조건을 바꾸거나 검토를 닫고 새로 요청하세요.');
        return;}
      if(job?.refine&&review?.receipt)return workbench(value,{job:review.job,previous:review.id},'agentBenchRead');
      if(job)return workbench(value,job);
      const workbook=workbookCommand(value,!fresh&&!!book);
      if(!workbook&&(unsupportedBook(value)||(!fresh&&book&&!conversationTask(value)))){
        setBook(prev=>prev?{...prev,blocked:true}:prev);
        setQuestion(value);setError('열과 행에 적용할 조건을 확인할 수 없어 전체 파일 처리를 멈췄습니다.');return;
      }
      if(review&&!fresh&&!workbook&&!conversationTask(value)){
        setQuestion(value);
        setError('이 조건을 앞선 검토에 적용할 수 없습니다. 이어서 물을 예시를 고르거나 검토를 닫고 다시 요청하세요.');
        return;
      }
      setReview(undefined);
      if(workbook){
        clearPause();clearTrace();clearFiles();setExecution(null);setAction(null);setBatch(undefined);setShowSaved(false);
        setResult(null);setPending(null);setQuestion('');setError('');setAnswer(undefined);setWaiting(undefined);
        setBook(workbook);setMessages(prev=>[...prev.slice(-18),{role:'user',text:value},
          {role:'assistant',text:'출역표 검토에서 '+({template:'일보 양식',mapping:'열 연결',errors:'오류 행',draft:'일보 초안'})[workbook.stage]+'을 확인하세요. 원본은 변경하지 않습니다.'}]);
        return;
      }
      setBook(undefined);
      const query=inquiryRequest(value,fresh?undefined:answer,fresh?undefined:waiting);
      if(query){
        if('error' in query){setError(query.error);return;}
        if('askMonth' in query){
          clearFiles();clearTrace();setExecution(null);setAction(null);setBatch(undefined);setShowSaved(false);setResult(null);setPending(null);
          setQuestion('');setError('');setAnswer(undefined);setWaiting(query);
          setMessages(prev=>[...prev.slice(-18),{role:'user',text:value},{role:'assistant',text:'조회할 월을 선택해 주세요.'}]);return;
        }
        return inquire(value,query);
      }
    }
    setAnswer(undefined);setWaiting(undefined);
    const compact=value.normalize('NFKC').replace(/\s/g,'');
    if(planning&&!recall&&!fresh&&/^(?:이|지금|현재|이대로|같은|현재이)?(?:형식|방식|보고서형식|분석조건|양식)(?:을|으로)?(?:저장|저장해줘|저장해|저장해주세요)[.!]?$/i.test(compact)){
      if(!can('save')||!result||result.completeness!=='complete'||!execution||execution.operation!=='analysis'){
        setError('저장 권한과 원본 대조를 마친 분석 결과가 필요합니다.');return;
      }
      setQuestion('');setShowSaved(true);setError('');
      setMessages(prev=>[...prev.slice(-18),{role:'user',text:value.trim()},
        {role:'assistant',text:'조회 조건과 보고서 형식을 불러왔습니다. 저장 이름과 기간을 확인하고 아래에서 직접 저장해 주세요. 이전 파일과 승인은 저장되지 않습니다.'}]);
      return;
    }
    const specialist=conversationTask(value);
    if(planning&&!recall&&specialist==='dailyAmounts'&&/노무비|금액/.test(compact)&&!/일보|산출액|단가/.test(compact)){
      setError('금액 기준을 확인해 주세요. 일보 단가 × 공수 기준으로 보시려면 입력한 조건을 확인한 뒤 요청해 주세요.');
      setQuestion(value.replace(/노무비|금액/g,'일보 산출액'));return;
    }
    if(planning&&!fresh&&result?.plan.dataset==='dailyReports'&&/팀별/.test(compact)&&!/소속팀|담당팀|시트/.test(compact)&&/^(그중|이중|그결과|팀별로|여기서)/.test(compact)){
      setQuestion(value);setError('작업자 소속팀과 현장 담당팀 중 어느 기준인가요? 입력한 팀별 조건을 원하는 기준으로 바꿔 주세요.');return;
    }
    const followAnalysis=!fresh&&execution?.task==='A03'&&!!result&&
      /^(그중|이중|그결과|여기서|같은조건|그걸|이걸|보고용|엑셀|pdf|팀별로|현장별로|작업자소속팀|소속팀)/i.test(value.replace(/\s/g,''));
    if(!specialist&&!followAnalysis&&pcAvailable&&planning&&!recall&&!selected&&!driveOnly&&pcQuestion(value)){
      setPC(value.trim());setQuestion('');return;
    }
    if(!followAnalysis&&reportsAvailable&&planning&&!recall&&!selected&&!driveOnly&&planRequest(value)){
      setPilot(value.trim());setQuestion('');return;
    }
    if(!specialist&&!followAnalysis&&reportsAvailable&&planning&&!recall&&!selected&&!driveOnly&&reportCommand(value)){
      setReportAsk(value.trim());setQuestion('');return;
    }
    if((driveOnly||(!specialist&&!followAnalysis))&&driveAvailable&&features&&planning&&!recall&&!selected&&shouldDrive(value,driveOnly)){
      const request=++sequence.current;
      inFlight.current=true;
      setError('');setBusy('Gemini가 사용 가능한 메뉴와 입력 항목을 찾고 있습니다.');
      try{
        await startDrive(value.trim(),screen?currentMenu()?.path||'':'',features,()=>request===sequence.current);
      }catch(e){
        if(request===sequence.current)setError(e instanceof Error?e.message:'이동할 메뉴와 입력할 값을 확인해 주세요.');
      }finally{
        if(request===sequence.current){inFlight.current=false;setBusy('');}
      }
      return;
    }
    if(screen&&planning&&!recall&&!selected)value=contextualRequest(value.trim(),screen.path);
    const mode=!plan&&!saved&&!recall?inspectionMode(value.trim()):undefined;
    if(mode){
      if(!screen||!features?.includes('screenCheck')||!features.includes('workHub')){
        setError('화면 점검 권한을 확인하고 원본 메뉴 상단의 AI 버튼으로 요청해 주세요.');return;
      }
      const request=++sequence.current;
      inFlight.current=true;setBatch(undefined);setAttach(false);setError('');setInspection(undefined);setQuestion('');setAction(null);
      setBusy('현재 화면 점검 권한을 확인하고 있습니다.');
      try{
        // No page path, fields, cell text or local user query are transmitted.
        const grant=await hubRequest<{allowed:boolean}>('screenCheck');
        if(request!==sequence.current)return;
        const root=document.getElementById('main-content');
        if(!grant.allowed||!root||document.hidden)throw new Error('열어 둔 ERP 화면을 다시 확인해 주세요.');
        const summary=inspectScreen(root,mode,value.trim());
        setInspection(summary);setEditing(true);setShowSaved(false);
        setMessages(prev=>[...prev.slice(-18),{role:'user',text:'현재 화면 점검'},{role:'assistant',text:summary.title}]);
      }catch(e){
        if(request===sequence.current)setError(e instanceof Error?e.message:'현재 화면을 점검하지 못했습니다.');
      }finally{if(request===sequence.current){inFlight.current=false;setBusy('');}}
      return;
    }
    const intent=planning&&memoryAllowed?memoryIntent(value):undefined;
    if(planning&&memoryAllowed&&!recall){
      if(intent?.paused&&paused?.waiting)return;
      if(intent?.paused&&paused?.point)recall={point:paused.point};
      else if(selected&&!intent)recall={point:selected,edit:value.trim()};
    }
    // Separate a calendar day followed by a numbered team before checking long digit runs.
    const safeText=value.normalize('NFKC').replace(/(20\d\d-\d\d-\d\d)\s+(?=\d{1,2}\s*팀)/g,'$1일');
    if(planning&&/(?:\d[.\s()/-]*){9}|@|비밀번호|주민(등록)?번호|계좌번호|(?:메모|문자|메일)(?:내용|본문)/.test(safeText.replace(/\s+/g,''))){
      setError('개인정보와 문서 원문을 제외하고 업무만 설명해 주세요. 증빙은 검토 화면에서 첨부할 수 있습니다.');
      return;
    }
    inFlight.current = true;
    const request = ++sequence.current;
    setBatch(undefined);setAttach(false);
    const run=createRun(90000,8);
    clearPause();setSelected(undefined);
    clearTrace();
    const log=planning?createTrace(setTrace):undefined;
    if(log){
      running.current=run;activity.current=log;
      log.stage(recall||intent?'이전 대화와 현재 권한 확인':execution?.token?'이전 조건과 이번 요청 확인':'권한 확인과 Gemini 실행 계획 수립');
    }
    setInspection(undefined);setAction(null); setQuestion(''); setError(''); clearFiles();
    setBusy(planning?'planning':'조건을 확인하고 자료를 분석하고 있습니다.');
    setEditing(false); setExecution(null);setDownloaded(false);
    if(planning){setPending(null);setResult(null);setView('table');setShowSaved(false);}
    if (saved) { setPending(null); setResult(null); setView('table'); }
    setMessages(prev => [...prev.slice(-19), { role: 'user', text: recall?.edit?recall.point.detail+' → '+value.trim():value.trim() }]);
    try {
      let nextPlan:ChatPlan|undefined;
      if (log && features) {
        initialRequest.current=value.trim();
        nextPlan=await checkedRead(value.trim(),fresh?undefined:execution?.token,features,run,log,{
          remember:memoryAllowed&&remember,recall,current:fresh?undefined:execution?.point,
          watch:memoryAllowed&&(remember||!!recall||!!intent)?watch:undefined
        });
        if(request!==sequence.current)return;
        if(nextPlan.batch){
          const groupRun=createRun(150000,42);
          running.current=groupRun;
          await executeBatch(nextPlan.batch,request,groupRun,log);
          return;
        }
        // Restored work never reuses a document, previous approval, raw command, or download intent.
        if((recall&&!recall.edit)||(intent&&!intent.edit))initialRequest.current='';
        if(nextPlan.intake&&(!can(nextPlan.intake)||nextPlan.feature!==nextPlan.intake||
          nextPlan.status!=='review'||nextPlan.operation!=='prepare'||!nextPlan.token||
          !(nextPlan.intake==='receipt'?['A09','A10']:['A11','A12']).includes(nextPlan.task||'')))
          throw new Error('등록 업무와 권한을 다시 확인해 주세요.');
        if(nextPlan.inlineTool){
          const {feature,task,title}=nextPlan;
          if(!feature||!task||nextPlan.status!=='review'||nextPlan.operation!=='prepare'||!nextPlan.token||
            nextPlan.intake||nextPlan.workflow||!isReviewTool(feature,features))throw new Error('검토할 업무와 권한을 확인해 주세요.');
          log.stage('업무별 접근 범위 재확인');
          setBusy('현재 직책과 업무별 접근 범위를 확인하고 있습니다.');
          const data=await run.step(()=>hubRequest('list'));
          if(request!==sequence.current)return;
          if(!data.items.some(item=>item.id===task&&item.feature===feature))throw new Error('현재 열 수 없는 업무입니다.');
          setMessages(prev=>[...prev.slice(-19),{role:'assistant',text:title+' 업무를 열었습니다.'}]);
          toolSummary.current='';
          log.finish('waiting','업무 조건 검토');
          const comparison=nextPlan.comparison;
          const compare=feature==='cardCheck'||feature==='estimateDiff';
          if(comparison&&(!compare||!nextPlan.point||nextPlan.point.mode!=='comparison'))throw new Error('비교 대상을 다시 확인해 주세요.');
          const chatRef=compare&&!comparison&&nextPlan.point?{id:nextPlan.point.id,version:nextPlan.point.version}:undefined;
          setActive({id:task,feature,command:initialRequest.current||'검토 재개',title,chatRef,
            data:comparison?{...data,restored:comparison}:data,comparison:!!comparison,fromChat:true});
          return;
        }
        setExecution(nextPlan);
        if(nextPlan.status==='blocked')log.finish('stopped','허용되지 않은 요청');
        if(nextPlan.status==='review'||nextPlan.status==='clarify')log.finish('waiting',nextPlan.intake?'증빙 선택 및 동의':'조건 확인 필요');
        if(nextPlan.workflow||nextPlan.status!=='ready'||nextPlan.operation==='report'){
          const monthly=nextPlan.monthly;
          const summary=monthly ? monthly.report.count
            ? monthly.report.filter.month+' · '+monthly.report.sheets.length+'개 현장 · '+monthly.report.days+'공수 · '+formatNumber(monthly.report.amount+monthly.report.extra)+'원입니다.'
            : '선택하신 조건에 맞는 지원 내역이 없습니다.' : nextPlan.message;
          if(monthly&&nextPlan.delivery){
            if(!can('export'))throw new Error('파일 출력 권한이 필요합니다.');
            const file=await prepareMonthlyDelivery(nextPlan,run,text=>{log.stage(text);setBusy(text);});
            if(request!==sequence.current)return;
            deliver([file],initialRequest.current,run);
          }
          setMessages(prev=>[...prev,{role:'assistant',text:summary}]);
          return;
        }
        log.stage(nextPlan.operation==='analysis'?'분석 범위 확인과 원본 집계':'권한 내 업무 조회');
        setBusy('계획에 따라 원본을 조회하고 있습니다.');
      }
      if (features && !saved && !plan && (!nextPlan || nextPlan.operation==='lookup')) {
        const lookup=()=>handleAgentAction(value,features,manage,nextPlan?.task);
        const answer = planning?await run.step(lookup):await lookup();
        if (request !== sequence.current) return;
        if (answer?.monthly && canOpen('monthlySupport', features)) {
          setPending(null); setResult(null); setView('table');
          log?.finish('waiting','지원 조건 검토');
          setShowSaved(false); setActive({feature:'monthlySupport', command:value.trim()});
          return;
        }
        if (answer) {
          log?.finish('done','조회 결과 표시');
          setResult(null); setPending(null); setView('table'); setAction(answer);
          setMessages(prev => [...prev, { role: 'assistant', text: answer.title }]);
          return;
        }
      }
      if(nextPlan&&nextPlan.operation!=='analysis')throw new Error('지원 범위를 확인해 주세요.');
      const continuing=!nextPlan||(!fresh&&!recall&&!intent&&nextPlan.follow);
      const resumeAnalysis=nextPlan?.resumedAnalysis;
      const analyze=()=>saved ? (saved.thisMonth?client.runSaved(saved.id,saved.revision,true):client.runSaved(saved.id,saved.revision))
        : client.analyze({ question: value.trim(), previousId: continuing ? result?.id : undefined,
          ...(nextPlan?.point?{conversationToken:nextPlan.token}:{}),
          ...(resumeAnalysis?{plan:resumeAnalysis}:plan?{plan}:{}), ...(continuing&&pending ? { contextPlan: pending.plan } : {}), ...(continuing&&pending?.savedMatches ? { savedContextId: pending.savedMatches.contextId } : {}) });
      const response=planning?await run.step(analyze):await analyze();
      if (request !== sequence.current) return;
      if (response.status==='saved'||response.status==='clarification')log?.finish('waiting','분석 대상 선택 필요');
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
        if(saved?.thisMonth&&next.completeness==='complete'){
          lastFormat.current={resultId:next.id,id:saved.id,revision:saved.revision};
        }
        const format=next.plan.report.format;
        if(nextPlan||saved?.thisMonth){
          const outputs=nextPlan?nextPlan.steps.flatMap(step=>step.id==='excel'?['xlsx' as const]:step.id==='pdf'?['pdf' as const]:[]):(['xlsx','pdf'] as const).filter(k=>format===k||format==='both');
          if(next.completeness!=='complete'){log?.finish('attention','일부 자료 미포함 · 자동 출력 생략');return;}
          if(!reportCount(next)){log?.finish('done','조회 0건 · 파일 생성 생략');return;}
          if(!outputs.length){log?.finish('done','분석 결과 표시');return;}
          if(!can('export'))throw new Error('파일 출력 권한이 필요합니다.');
          const prepared:Delivery[]=[];
          for(const kind of outputs){
            log?.stage((kind==='xlsx'?'엑셀':'PDF')+' 생성과 원본 대조');
            setBusy((kind==='xlsx'?'엑셀':'PDF')+' 생성 · 파일 재검사와 원본 대조 중');
            prepared.push(await prepareAnalysisDelivery(client,next,kind,run));
          }
          if(request===sequence.current){if(saved?.thisMonth){
            setFiles([]);setExecution({operation:'analysis',status:'ready',task:'A03',title:'저장한 형식으로 이번 달 조회',message:next.summary,
              steps:outputs.map(k=>({id:k==='xlsx'?'excel':'pdf',label:k==='xlsx'?'엑셀':'PDF'}))});
          }deliver(prepared,saved?.thisMonth?'':initialRequest.current,run);}
          return;
        }
        const pdf=['pdf','both'].includes(format);
        const xlsx=['xlsx','both'].includes(format);
        if (pdf||xlsx) {
          setView('report'); setBusy('같은 분석 결과로 파일을 만들고 있습니다.');
          if (pdf) await prepareFile(next.id, 'pdf', request);
          if (request === sequence.current && xlsx) await prepareFile(next.id, 'xlsx', request);
        }
      } else throw new Error('분석 결과를 확인하지 못했습니다.');
    } catch (e) {
      if(request!==sequence.current)return;
      log?.finish('failed','후속 작업 중단');
      const message=e instanceof Error?e.message:'분석을 완료하지 못했습니다.';
      if(planning&&/시간이 초과/.test(message))pause();
      if(planning&&/aborted|unauthenticated|permission-denied|failed-precondition/.test(String((e as {code?:string})?.code)))invalidate(message);
      else {setDeliveries([]);setExecution(null);setError(message);}
    }
    finally { if (request === sequence.current) { halt();setBusy(''); inFlight.current = false; } }
  };
  const exportFile = async (format: 'pdf' | 'xlsx') => {
    if (!result || inFlight.current) return;
    inFlight.current = true; const request = ++sequence.current;
    setError(''); setBusy(`${format.toUpperCase()} 파일을 만들고 있습니다.`);
    try { await prepareFile(result.id, format, request); }
    catch (e) { if (request === sequence.current) setError(e instanceof Error ? e.message : '파일을 만들지 못했습니다.'); }
    finally { if (request === sequence.current) { setBusy(''); inFlight.current = false; } }
  };
  const back = () => {
    if(batch?.items[batch.selected]?.state==='review'){
      closeReview(toolSummary.current||'검토 화면을 닫았습니다. 등록 여부는 원장에서 확인해 주세요.');
      setExecution(null);
    }
    if(billing||active?.fromChat){
      activity.current?.leaveReview();
      const saved=receipt.current;
      const summary=saved?('청구팀 '+(saved.plan.reverse?'되돌리기':'변경')+(saved.verified?' 결과 대조 완료':' 결과 재확인 필요')+' · 처리 번호 '+saved.id)
        :billing?'청구팀 검토를 닫았습니다.':toolSummary.current||(active?.data?.items.find(i=>i.id===active.id)?.title||'업무')+' 화면을 닫았습니다.';
      setMessages(prev=>[...prev.slice(-19),{role:'assistant',text:summary}]);
      initialRequest.current='';receipt.current=undefined;toolSummary.current='';setBilling(undefined);setExecution(null);
    }
    if(!screen)clearTaskUrl();
    setActive(undefined);
  };
  const beginTransfer=async()=>{
    if(inFlight.current||!features||editing||execution?.task!=='A41'||execution.feature!=='billingTransfer'||
      execution.workflow?.kind!=='transfer'||!execution.transferReview||!execution.token||!canOpen('billingTransfer',features))return;
    inFlight.current=true;const request=++sequence.current;
    activity.current?.stage('변경안과 청구 원장 재대조');
    setBusy('변경안과 현재 원장을 다시 대조하고 있습니다.');setError('');
    try{
      const draft=await hubRequest<Review>('transferReview',{token:execution.token});
      if(request!==sequence.current)return;
      receipt.current=undefined;
      activity.current?.finish('waiting','변경 조건 일치 · 직접 승인 전');
      setBilling({draft,source:'chat',notice:'대화에서 확인한 변경안과 현재 원장이 일치합니다. 적용일과 금액을 다시 확인해 주세요.'});
      setExecution(null);
    }catch(e){if(request===sequence.current)invalidate(e instanceof Error?e.message:'변경안을 다시 요청해 주세요.');}
    finally{if(request===sequence.current){inFlight.current=false;setBusy('');}}
  };
  const choose = (selection:Selection,record=true) => {
    if(!batch||selection.id!==execution?.task||batch.items[batch.selected]?.state!=='review')setBatch(undefined);
    setInspection(undefined);
    clearPause();setSelected(undefined);clearTrace();
    setExecution(null);setEditing(false);setDownloaded(false);
    const text = selection.command;
    if (text&&record) setMessages(prev=>[...prev.slice(-19),{role:'user',text}]);
    clearFiles(); setQuestion(''); setError(''); setPending(null); setResult(null); setAction(null); setView('table');
    setShowSaved(false); setActive(selection);
  };
  const openReview = async () => {
    if(inFlight.current||!features||execution?.status!=='review'||!execution.feature||!execution.task)return;
    const {task,feature}=execution;
    if(batch&&execution.intake){
      if(canOpen(feature,features)&&execution.intake===feature)setAttach(true);
      return;
    }
    inFlight.current=true;const request=++sequence.current;
    setBusy('검토 권한을 다시 확인하고 있습니다.');setError('');
    try{
      const data=await hubRequest('open',{id:task});
      if(request!==sequence.current)return;
      if(!data.items.some(item=>item.id===task&&item.feature===feature)||!canOpen(feature,features)){
        throw new Error('열 수 없는 업무입니다. 직책과 접근 권한을 확인해 주세요.');
      }
      choose({id:task,feature,data,command:initialRequest.current,fromChat:!!batch},false);
    }catch(e){if(request===sequence.current)invalidate(e instanceof Error?e.message:'검토 권한을 확인해 주세요.');}
    finally{if(request===sequence.current){inFlight.current=false;setBusy('');}}
  };
  const reset = () => {
    clearPause();setSelected(undefined);setMenuVersion(value=>value+1); setShowSaved(false);
    back(); setView('table'); invalidate('');
  };
  const stop = () => {
    if(running.current){
      pause();invalidate('작업을 중단했습니다. 남은 조회와 파일 전달은 실행하지 않습니다.');
      if(batch?.running!==undefined)setBatch({...batch,failed:batch.running,running:undefined,selected:-1});
      return;
    }
    activity.current?.finish('stopped','응답 표시 중지 · 후속 실행 중단');
    activity.current?.close();
    sequence.current++;inFlight.current=false;setExecution(null);setBusy('');
    setError('응답 표시를 중지했습니다. 서버에서 진행 중인 분석은 잠시 후 종료됩니다.');
  };
  const resume=(point:ChatPoint)=>{
    if(isBusy)return;
    void submit('이전 대화 재개 · '+point.title+' · '+point.detail,undefined,undefined,{point});
  };
  const shownPlan=editing?null:execution;
  const currentPoint=execution?.point;
  const memoryPoint=currentPoint&&result&&execution?.operation==='analysis'&&!execution.workflow?
    {...currentPoint,detail:result.plan.range.startDate+' ~ '+result.plan.range.endDate+' · '+
      (result.plan.filters.length?'지정 조건 '+result.plan.filters.length+'개':'전체 범위')}:currentPoint;
  const intake=automatic&&!busy&&(!batch||attach)&&shownPlan?.intake;
  const showManualExport=can('export')&&(!automatic||!result||(result.completeness==='complete'&&!!reportCount(result)));
  const showAmount = result?.plan.report.includeAmount !== false;
  if(reportsAvailable&&pilot!==undefined&&features)return <React.Suspense fallback={<p role="status">사용 가능한 도구 확인 중…</p>}>
    <AgentPilot initial={pilot} features={features} intake={value=>{setPilot(undefined);void submit(value,undefined,undefined,undefined,true);}} back={()=>{setPilot(undefined);setReportAsk(undefined);}}/>
  </React.Suspense>;
  if(reportsAvailable&&reportAsk!==undefined&&features)return <React.Suspense fallback={<p role="status">원본 메뉴 확인 중…</p>}>
    <ReportDesk initial={reportAsk} features={features} back={()=>setReportAsk(undefined)}/>
  </React.Suspense>;
  if(pcAvailable&&pc!==undefined)return <React.Suspense fallback={<p role="status">PC 연결 확인 중…</p>}>
    <PCDesk initial={pc} back={()=>{setPC(undefined);setDriving(false);}}/>
  </React.Suspense>;
  const rows = result?.rows || [], largest = Math.max(...rows.map(row => row.manDay), 1);
  if(features&&(active?.fromChat||billing)){
    return <section className="cy-chat-tool" aria-label="대화에서 업무 검토">
      <header><span>청연 AI · {billing?'청구팀 변경 검토':'업무 도구'}</span>
        <h1 tabIndex={-1} ref={toolHeading}>{active?.command==='검토 재개'?active.title:active?.command||initialRequest.current}</h1>
        <p>요청에서 확인한 조건을 사용합니다. 등록이나 변경은 내용을 확인한 뒤 직접 승인해 주세요.</p>
      </header>
      <ExecutionTrace rows={trace}/>
      {billing&&canOpen('billingTransfer',features)?<BillingTransfer activity={activity.current} followUp={billing} close={back} onReceipt={data=>{receipt.current=data;}}/>
        :active?<TaskReview screen={screen} activity={activity.current} onSummary={rememberSummary} active={active} client={client} features={features} back={back}/>:<button type="button" onClick={back}>대화로 돌아가기</button>}
    </section>;
  }
  if (active && features && (active.feature !== 'monthlySupport' || !canOpen(active.feature,features))) {
    return <TaskReview screen={screen} active={active} client={client} features={features} back={back}/>;
  }
  return <section className="ai-workspace" aria-label="AI 업무 도우미">
    <header className="ai-workspace__header"><div><h1>AI 업무 도우미</h1>
      {features && <span className="cy-agent-label">{automatic?'Gemini · 가상 자료 전용':process.env.REACT_APP_AGENT_LAB === 'true' ? '가상 자료 전용' : '내 직책 권한 적용'}</span>}</div><button type="button" onClick={reset} disabled={managing||!!intake}>새 대화</button></header>
    <div className={'ai-workspace__layout'+(batch&&!intake&&!screen?' cy-series-layout':'')}>
      <aside className="ai-workspace__conversation" aria-label="대화">
        {reportsAvailable&&!active&&!intake&&!batch&&!selected&&!driveOnly&&
          <button type="button" className="cy-drive-ask cy-pc-entry" disabled={isBusy} onClick={()=>setPilot('')}>
            <Workflow size={18}/> Gemini 자율 실행 <small>계획 · 도구 선택 · 원본 검증</small>
          </button>}
        {reportsAvailable&&!active&&!intake&&!batch&&!selected&&!driveOnly&&
          <button type="button" className="cy-drive-ask cy-pc-entry" disabled={isBusy} onClick={()=>setReportAsk('')}>
            <FileText size={18}/> 보고서·증명서 <small>일보 · 청구 · 자재 · 견적 전환</small>
          </button>}
        {pcAvailable&&!active&&!intake&&!batch&&!selected&&!driveOnly&&
          <button type="button" className="cy-drive-ask cy-pc-entry" disabled={isBusy} onClick={()=>setPC('')}>
            <Monitor size={18}/> PC 작업 <small>폴더 · 엑셀 · PDF · 가상 발송</small>
          </button>}
        {driveAvailable&&!active&&!intake&&!batch&&!selected&&<section className="cy-drive-ask" aria-label="화면 직접 조작">
          <button type="button" aria-pressed={driving} disabled={isBusy} onClick={()=>{setDriving(!driving);setError('');setShowSaved(false);}}>
            <span>화면 직접 조작</span><strong>{driving?'일반 대화로':'체험하기'}</strong></button>
          {driveOnly&&<>
            {recoveryDemo?<p><b>자동 복구 실습</b> · 할 일 등록을 요청하고, 원본에서 ‘저장 후 응답 누락’을 선택하세요. 승인 후 한 건만 남는지 확인합니다.</p>:
              <p>Gemini가 화면을 찾아 입력합니다. 검토 후 승인해야 저장됩니다.</p>}
            <RequestComposer disabled={isBusy} value={question} limit={480} onChange={changeText} onSend={value=>void submit(value)}
              placeholder={examples[0][1]}>
              {busy&&<button type="button" onClick={stop}>요청 중단</button>}
            </RequestComposer>
            {busy&&<p role="status">{busy}</p>}
            {error&&<p role="alert" className="ai-workspace__error">{error}</p>}
            <small>가상 자료로 연습하기 · 예시를 누르면 요청을 편집할 수 있습니다.</small>
            <div>{examples.map(([label,text])=><button type="button" disabled={isBusy} key={label} title={text} onClick={()=>{
              changeText(text);document.getElementById('ai-workspace-question')?.focus();
            }}>{label}</button>)}</div>
            {offerNative&&<DriveCatalog key={menuVersion} fill={changeText} busy={isBusy}/>}
            <small>한 번에 한 가지씩 요청하세요. 따옴표 안의 값은 Gemini에 보내지 않습니다. {offerNative&&'자재 수정 예시는 자재 등록 후 사용하세요.'}</small>
          </>}
        </section>}
        {!active&&!intake&&features?.includes('workHub')&&features.includes('read')&&!(driveAvailable&&driving)&&
          <MenuDesk key={'desk'+menuVersion} screen={screen} features={features} started={!!messages.length} busy={isBusy}
            choose={choose} fill={changeText} inspect={text=>void submit(text)}/>}
        {memoryAllowed&&!active&&!intake&&!(driveAvailable&&driving)&&<ConversationMenu key={menuVersion} enabled={remember} toggle={toggleMemory}
          busy={isBusy} point={memoryPoint} selected={selected}
          select={p=>{setSelected(p);document.getElementById('ai-workspace-question')?.focus();}}
          resume={resume} previous={()=>void submit('이전 조건으로')}
          invalidate={ids=>{
            if(heldPoint(ids,paused?.point))clearPause();
            if(heldPoint(ids,selected))setSelected(undefined);
            if(heldPoint(ids,execution?.point)||batch?.items.some(item=>heldPoint(ids,item.plan.point)))invalidate('');
          }}/>}
        {memoryAllowed&&paused&&<PausedWork paused={paused} busy={isBusy} resume={resume}/>}
        <div ref={history} className="ai-workspace__messages" aria-live="polite">{messages.map((message, index) => <div key={index} className={`ai-workspace__message ai-workspace__message--${message.role}`}><span>{message.role === 'user' ? '나' : 'CY'}</span><p>{message.text}</p>{message.ticket&&<IntakeResult key={message.ticket.draftId} ticket={message.ticket}/>}</div>)}</div>
        {automatic&&!editing&&<ExecutionTrace rows={trace}/>}
        {automatic&&!batch&&<ExecutionPlan plan={shownPlan} loading={busy==='planning'&&!trace.length} busy={!!busy} pending={!!pending}
          error={!!error} onReview={()=>void openReview()} exported={downloaded||files.length>0}
          progress={busy==='planning'||trace.length?'':busy} deliveries={deliveries} onReceive={file=>void receive(file)} onLocal={(file,choice)=>void receive(file,choice)}
          incomplete={result?.completeness==='partial'} emptyResult={!!result&&!reportCount(result)}/>}
        {pending && <div className="ai-workspace__choices" aria-label="대상 선택">{pending.choices?.map(choice => <button key={choice.id} disabled={isBusy} onClick={() => {
          const plan = { ...pending.plan, filters: pending.plan.filters.map((filter, index) => index === choice.filterIndex ? { ...filter, id: choice.id, name: choice.name } : filter) };
          void submit(`${choice.label} 선택`, plan);
        }}>{choice.label}</button>)}</div>}
        {intake&&shownPlan ? <AgentIntakePanel activity={activity.current} key={shownPlan.token} kind={intake} command={initialRequest.current}
          onClose={(outcome,ticket)=>{
            closeReview(outcome||'등록 검토를 닫았습니다.');
            initialRequest.current='';
            setExecution(null);
            setMessages(previous=>[...previous,{role:'assistant',text:outcome||'등록 검토를 닫았습니다.',ticket}]);
          }}/> : active ? <MonthlySupport command={active.command} close={back}
          onSend={value=>setMessages(prev=>[...prev.slice(-19),{role:'user',text:value}])}/> : <>
          {reportsAvailable&&!driveOnly&&!review&&!book&&!answer&&!waiting&&!selected&&!screen&&<PracticeMenu disabled={isBusy} choose={example}/>}
          {reportsAvailable&&review&&<BenchPanel key={review.id} value={review} busy={isBusy} choose={example}
            recheck={()=>void workbench('선택한 근거와 검토 권한 재확인',{job:review.job,previous:review.id})}
            pending={!!question.trim()||!!error}
            close={()=>{setReview(undefined);setError('');}} change={(field,value)=>void workbench('검토 조건 변경',{job:review.job,previous:review.id,field,value})}
            output={()=>void workbench('원장 대조 후 파일 받기',{job:review.job,previous:review.id},'agentBenchFile')}
            approve={()=>void workbench('가상 반영 승인',{job:review.job,previous:review.id},'agentBenchApprove')}
            read={()=>void workbench('접수 결과 재확인',{job:review.job,previous:review.id},'agentBenchRead')}/>}
          {reportsAvailable&&book&&<DailyWorkshop cmd={book} close={()=>setBook(undefined)}/>}
          {reportsAvailable&&(answer||waiting)&&<InquiryPanel answer={answer} waiting={waiting} busy={isBusy||!!error}
            ask={q=>void submit(q)} pick={(value,label)=>{
              if(!answer||isBusy)return;
              if(answer.kind==='savedMonth'){
                const [id,revision]=value.split('@');
                void submit(label.split(" · ")[0]+" · 이번 달로 다시 실행",undefined,{id,revision:Number(revision),thisMonth:true});return;
              }
              void inquire(label,{kind:answer.kind,previous:answer.id,pick:value});
            }}/>}
          {!driveOnly&&reportsAvailable&&<Dictation receive={changeText} disabled={isBusy||reportLock}/>}
          {!driveOnly&&<RequestComposer disabled={isBusy} value={question} limit={automatic?480:1200} onChange={changeText} onSend={value=>void submit(value)}
            placeholder={screen&&!messages.length?'이 화면 표 집계해줘, 지난달 일보 분석해줘':automatic?(messages.length?'추가 조건이나 다음 업무를 입력하세요':'내 할 일 마감과 스마트 메모 미완료 항목을 함께 확인해줘'):messages.length ? '그중 A현장만, 팀별로 나눠줘' : '지난달 현장별 공수와 일보 금액을 보여줘'}>
            {busy && <button type="button" onClick={stop}>{running.current?'작업 중단':'응답 표시 중지'}</button>}
            {!driveOnly&&can('save') && <button type="button" aria-expanded={showSaved} disabled={isBusy}
              onClick={()=>setShowSaved(!showSaved)}>{showSaved?'저장한 분석 닫기':'저장한 분석'}</button>}
            {!driveOnly&&features && !isBusy && <TaskMenu key={menuVersion} features={features} disabled={isBusy} question={question} choose={choose} fill={changeText}/>}
          </RequestComposer>}
          {automatic&&!driveOnly&&!messages.length&&<p className="ai-workspace__note">한 문장으로 최대 5개 업무를 요청할 수 있습니다. 개인정보 없이 업무만 입력해 주세요. 파일은 원본 대조 후 전달하고 등록과 변경은 직접 확인 후 진행합니다.</p>}
          {automatic&&!driveOnly&&features&&!messages.length&&!isBusy&&<WorkExamples features={features} fill={changeText}/>}
          {(!automatic||!!result)&&<p className="ai-workspace__note">조회 범위는 현재 계정 권한을 따릅니다. 일보 산출액은 확정 정산액·실지급액과 다릅니다.</p>}
          {shownPlan?.monthly&&!busy&&!error&&<MonthlySupport key={shownPlan.token} prepared={shownPlan.monthly} close={reset}
            automaticFile={!!shownPlan.delivery} startManual={()=>{
              setDeliveries([]);setExecution({...shownPlan,delivery:false});
            }}
            onTranscript={changeText} onLock={setReportLock} onExport={setDownloaded} onInvalid={invalidate}/>}
        {showSaved && can('save') && <SavedAnalyses client={client} result={result} disabled={isBusy}
          onRun={item => submit(`저장한 분석 “${item.name}” 다시 실행`, undefined, item)}
          onManaging={value => { inFlight.current = value; setManaging(value); }} />}
        </>}
      </aside>
      <main ref={outcomeRef} className="ai-workspace__results" aria-label="업무 결과">
        {batch&&!intake&&<>
          {batch.running!==undefined&&isBusy&&<button type="button" onClick={stop}>남은 업무 중단</button>}
          <BatchProgress state={batch} busy={isBusy} select={i=>showPart(batch,i)} proceed={()=>void proceed()}
            retry={text=>{changeText(text);document.getElementById('ai-workspace-question')?.focus();}}/>
          {shownPlan&&<ExecutionPlan plan={shownPlan.intake?{...shownPlan,intake:undefined}:shownPlan} loading={false} busy={isBusy}
            pending={!!pending} error={!!error} exported={downloaded} deliveries={deliveries} progress=""
            onReview={()=>void openReview()} onReceive={file=>void receive(file)} onLocal={(file,choice)=>void receive(file,choice)}/>}
        </>}
        {busy && busy!=='planning' && !shownPlan && <p role="status">{busy}</p>}
        {error && (!driveOnly||intake) && <p role="alert" className="ai-workspace__error">{error}</p>}
        {inspection&&screen&&<section className="cy-agent-outcome" aria-live="polite">
          <h2>{inspection.title}</h2><p>{inspection.description}</p>
          {inspection.items.map((item,i)=><div key={i}>{item}</div>)}
          <section className="ai-workspace__actions">{inspection.targets.map(({label,element})=>
            <button type="button" key={label} onClick={()=>{
              if(!element.isConnected){setError('원본 화면이 바뀌었습니다. 다시 점검해 주세요.');return;}
              screen.showSource(element);
            }}>{label}</button>)}</section>
        </section>}
        {!inspection&&execution?.workflow&&!busy&&!error&&<>
          <ChatWork key={execution.token} work={execution.workflow}/>
          {!editing&&execution.transferReview&&execution.task==='A41'&&execution.feature==='billingTransfer'&&execution.workflow.kind==='transfer'&&
            features&&canOpen('billingTransfer',features)&&<button type="button" className="cw-return cw-review" onClick={()=>void beginTransfer()}>청구팀 변경 승인 검토</button>}
          <button type="button" className="cw-return" onClick={()=>document.getElementById('ai-workspace-question')?.focus()}>이어서 요청하기</button>
        </>}
        {inspection?null:action ? <section className="cy-agent-outcome" aria-live="polite"><h2>{action.title}</h2><p>{action.description}</p>
          {action.items?.map((item, i) => <div key={i}>{item}</div>)}
          {action.links?.map(link => <a key={link.path} href={link.path} target={screen?'_blank':undefined} rel="noopener noreferrer">{link.text} ↗</a>)}
        </section> : pending?.savedMatches ? <SavedMatches items={pending.savedMatches.items} disabled={isBusy} onRun={item => submit(`저장한 분석 “${item.name}” 다시 실행`, undefined, item)} /> : !result ? null : <>
          <div className="ai-workspace__result-heading"><h2>{result.evidence ? '일보·지원비 저장 근거 점검' : result.missingBilling ? '정산 미연결 청구서 점검' : result.reconciliation ? '정산 청구서 대사' : result.plan.operation === 'search' ? '현재 인력 DB 검색' : `${AI_GROUP_LABELS[result.plan.groupBy]}별 분석`}</h2><span>{result.completeness === 'partial' ? '부분 결과' : '조회 완료'}</span></div>
          <div className="ai-workspace__conditions"><span>{result.plan.operation === 'search' ? '현재 마스터 기준' : `${result.plan.range.startDate} ~ ${result.plan.range.endDate}`}</span>{result.plan.comparison && <span>비교 {result.plan.comparison.startDate} ~ {result.plan.comparison.endDate}</span>}{result.plan.filters.map(filter => <span key={filter.entity}>{filter.name}</span>)}</div>
          {result.warnings.length > 0 && <ul className="ai-workspace__warnings">{result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
          {!result.settlement && result.plan.operation !== 'search' && <div className="ai-workspace__metrics"><div><span>공수</span><strong>{formatNumber(result.totals.manDay)}</strong></div><div><span>고유 작업자</span><strong>{formatNumber(result.totals.workers)}명</strong></div>{showAmount && <div><span>일보 산출액</span><strong>{formatNumber(result.totals.amount)}원</strong></div>}</div>}
          {result.settlement && !result.reconciliation && !result.missingBilling && !result.evidence && <SettlementMetrics result={result} />}
          {result.reconciliation && <ReconciliationMetrics result={result} />}
          {result.evidence && <EvidenceMetrics result={result} />}
          {result.missingBilling && <MissingBillingMetrics result={result} />}
          <nav className="ai-workspace__tabs" aria-label="분석 결과 보기">{(['table', 'chart', 'sources', 'report'] as const).map(key => <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>{({ table: '표', chart: '그래프', sources: '근거', report: '보고서' })[key]}</button>)}</nav>
          {!result.settlement && view === 'table' && <div className="ai-workspace__table-wrap">{result.plan.operation === 'search' ? <><p>전체 {result.records.length}건 · 화면에 최대 50건 표시</p><table><thead><tr><th>이름</th><th>소속팀</th><th>상태</th><th>계좌</th></tr></thead><tbody>{result.records.slice(0, 50).map(row => <tr key={row.id}><td>{row.name}<small>{row.id}</small></td><td>{row.teamName || '미지정'}</td><td>{row.status || '미지정'}</td><td>{row.accountRegistered === null ? '확인 대상 아님' : row.accountRegistered ? '등록' : '미등록'}</td></tr>)}</tbody></table>{!result.records.length && <p>조건에 맞는 자료가 없습니다.</p>}</> : <><p>{result.completeness==='partial'?'확인한':'전체'} {rows.length}개 그룹 · 화면에 최대 50개 표시</p><table><thead><tr><th>{AI_GROUP_LABELS[result.plan.groupBy]}</th><th>공수</th><th>인원</th>{showAmount && <th>일보 산출액</th>}{result.previousTotals && <><th>전기 공수</th><th>공수 증감률</th>{showAmount && <><th>전기 산출액</th><th>금액 증감률</th></>}</>}</tr></thead><tbody>{rows.slice(0, 50).map(row => <tr key={row.id}><td>{row.name}</td><td>{formatNumber(row.manDay)}</td><td>{row.workers}명</td>{showAmount && <td>{formatNumber(row.amount)}원</td>}{result.previousTotals && <><td>{formatNumber(row.previous?.manDay || 0)}</td><td>{percentage(row.manDayChangePercent)}</td>{showAmount && <><td>{formatNumber(row.previous?.amount || 0)}원</td><td>{percentage(row.amountChangePercent)}</td></>}</>}</tr>)}</tbody></table>{!rows.length && <p>조건에 맞는 일보가 없습니다.</p>}</>}</div>}
          {!result.settlement && view === 'chart' && <div aria-label="그룹별 공수 막대그래프" className="ai-workspace__chart"><p>현재 정렬 기준 상위 10개 그룹 · 공수</p>{rows.slice(0, 10).map(row => <div key={row.id}><span>{row.name}</span><div><i style={{ width: `${Math.max(0, row.manDay) / largest * 100}%` }} /></div><b>{formatNumber(row.manDay)}</b></div>)}{!rows.length && <p>집계 결과가 있을 때 그래프를 표시합니다.</p>}</div>}
          {!result.settlement && view === 'sources' && <div><p>조회 시점: {new Date(result.createdAt).toLocaleString('ko-KR')}</p><p>결과 ID: {result.id}</p><p>원본 일보 {result.totals.reports}건 · {result.completeness==='partial'?'일부 자료가 제외됐습니다.':'파일에는 전체 결과를 반영합니다.'}</p><dl>{AI_METRICS.map(metric => <React.Fragment key={metric.id}><dt>{metric.label}</dt><dd>{metric.definition}</dd></React.Fragment>)}</dl><a href="/reports/daily?tab=list-v2">일보 화면 열기</a><div className="ai-workspace__table-wrap"><table><thead><tr><th>일보 ID</th><th>일자</th><th>현장</th><th>작업자</th></tr></thead><tbody>{result.details.slice(0, 50).map((row, index) => <tr key={`${row.reportId}-${index}`}><td>{row.reportId}</td><td>{row.date}</td><td>{row.siteName}</td><td>{row.workerName}</td></tr>)}</tbody></table></div></div>}
          {result.settlement && !result.reconciliation && !result.missingBilling && !result.evidence && <SettlementResults result={result} view={view} />}
          {result.reconciliation && <ReconciliationResults result={result} view={view} />}
          {result.evidence && <EvidenceResults result={result} view={view} />}
          {result.missingBilling && <MissingBillingResults result={result} view={view} />}
          {view === 'report' && <div className="ai-workspace__report"><h3>{result.plan.report.title || '일보 분석 보고서'}</h3><p>{result.plan.report.includeDetails ? '상세 내역 포함' : '요약과 그룹별 결과'} · {showAmount ? '금액 포함' : '금액 제외'} · {result.plan.report.splitByGroup ? '그룹별 시트 분리' : '통합 시트'}</p><p>“금액 열 빼줘”, “상세 내역 포함”, “팀별 시트로 나눠줘”처럼 요청할 수 있습니다.</p>{showManualExport && <div className="ai-workspace__actions"><button disabled={isBusy} onClick={() => void exportFile('pdf')}>PDF 만들기</button><button disabled={isBusy} onClick={() => void exportFile('xlsx')}>엑셀 만들기</button></div>}<p className="ai-workspace__note">계정별 최신 분석 결과를 1시간 동안 출력할 수 있습니다. 새 분석 또는 권한 변경 후에는 다시 조회해야 할 수 있습니다.</p></div>}
          {files.length > 0 && <div className="ai-workspace__files" aria-label="완성 파일">{files.map(file => <a key={file.format} href={file.url} download={file.name}>{file.format.toUpperCase()} 다운로드</a>)}</div>}
        </>}
      </main>
    </div>
  </section>;
}
