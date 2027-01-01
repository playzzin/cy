import type {LocalResult} from './localDelivery';
import {saveAs} from 'file-saver';
import type {AiResult} from './contract';
import type {ChatPlan} from './ExecutionPlan';
import type {Report} from './monthlySupportModel';
import type {WorkspaceClient} from './service';
import {hubRequest} from './workHubModel';
import {retryRead} from './recovery';

export type Delivery={name:string;blob:Blob;format:'xlsx'|'pdf';note:string;requested?:boolean;local?:LocalResult};
export type Progress=(message:string)=>void;

// One budget covers planning, the ERP read, rendering and the final comparison.
// Cancellation discards late network/worker results and blocks any subsequent side effects.
export function createRun(milliseconds=90000,maxSteps=6){
  const controller=new AbortController();
  const deadline=Date.now()+milliseconds;
  let remaining=maxSteps;
  const active=()=>!controller.signal.aborted&&Date.now()<deadline;
  const stop=()=>controller.abort();
  const check=()=>{
    if(controller.signal.aborted)throw new Error('작업을 중단했습니다.');
    if(!active())throw new Error('작업 시간이 초과되어 파일 전달을 중단했습니다. 범위를 좁혀 다시 요청해 주세요.');
  };
  const step=async <T,>(task:()=>Promise<T>):Promise<T>=>{
    check();
    if(remaining--<=0)throw new Error('처리 단계가 많아 중단했습니다. 업무를 나눠 요청해 주세요.');
    let expired:ReturnType<typeof setTimeout>|undefined;
    let abort=()=>{};
    const limit=new Promise<never>((_,reject)=>{
      abort=()=>reject(new Error('작업을 중단했습니다.'));
      controller.signal.addEventListener('abort',abort,{once:true});
      expired=setTimeout(()=>{
        reject(new Error('작업 시간이 초과되어 중단했습니다. 범위를 좁혀 다시 요청해 주세요.'));
        stop();
      },deadline-Date.now());
    });
    try{
      const result=await Promise.race([task(),limit]);
      check();
      return result;
    }finally{
      clearTimeout(expired);
      controller.signal.removeEventListener('abort',abort);
    }
  };
  return {active,check,step,stop};
}
export type Run=ReturnType<typeof createRun>;

export function wantsDownload(question:string,wholeRequest=question){
  const value=question.normalize('NFKC').replace(/\s+/g,'');
  const all=wholeRequest.normalize('NFKC').replace(/\s+/g,'');
  return !/말고|말아|하지|취소|않고|없이|저장한|수있|필요없|미리보기|준비만|다운로드안|저장안|안해|방법|어떻게|싶지|[?]/.test(all)
    && /(?:저장|다운로드)(?:해|좀|부탁|하자|받|하겠|(?:하고)?[,;.!]*$)/.test(value);
}

export function requestFile(file:Delivery,run:Run){
  run.check();
  if(document.hidden)throw new Error('화면이 바뀌어 다운로드를 중단했습니다.');
  saveAs(file.blob,file.name);
  return {...file,requested:true,local:undefined};
}

// Firestore and the callable SDK can return fields in a different order.
function signature(r:Report){
  return JSON.stringify([r.proof,r.filter.month,r.filter.direction,r.filter.team,r.filter.sites,r.filter.accounts,
    r.days,r.workers,r.count,r.amount,r.extra,r.sheets.map(s=>[s.id,s.name,s.days,s.amount,s.extra,
      s.rows.map(x=>[x.id,x.site,x.date,x.workerId,x.workerName,x.teamName,x.target,x.manDay,x.billingUnitPrice,x.billingAmount,x.expense])])]);
}

export async function checkMonthlySource(plan:ChatPlan){
  const report=plan.monthly?.report;
  if(plan.task!=='A44'||!plan.token||!plan.delivery||!plan.monthly?.desk.canExport||
    !report?.proof||report.filter.accounts||!report.count)throw new Error('자동 출력 범위와 권한을 확인해 주세요.');
  const fresh=await hubRequest<Report>('delivery',{token:plan.token,proof:report.proof});
  if(!fresh||fresh.filter.accounts||signature(fresh)!==signature(report))
    throw Object.assign(new Error('대조한 원본이 달라 파일을 전달하지 않았습니다. 다시 조회해 주세요.'),{code:'aborted'});
}

export async function prepareMonthlyDelivery(plan:ChatPlan,run:Run,progress:Progress):Promise<Delivery>{
  if(plan.status!=='ready'||plan.operation!=='report'||!plan.monthly||!plan.delivery||!plan.token||
    !plan.steps.some(step=>step.id==='excel'))throw new Error('엑셀을 요청한 계획을 확인해 주세요.');
  const {desk,report}=plan.monthly;
  if(!desk.canExport||report.filter.accounts||!report.count)
    throw new Error('계좌를 제외한 조회 결과만 자동 출력할 수 있습니다.');
  progress('현장별 엑셀 생성과 시트·수식 검사');
  const writer=await run.step(()=>import('./monthlySupportFile'));
  const file=await run.step(()=>writer.buildMonthly(desk,report,async()=>{
    run.check();
    progress('엑셀과 최신 원장 재대조');
    await retryRead(()=>run.step(()=>checkMonthlySource(plan)),run.check,progress);
  },run.active));
  return {...file,format:'xlsx',note:report.sheets.length+'개 시트 · '+report.count+'건 · '+report.days+'공수 · 계좌 제외'};
}

export async function prepareAnalysisDelivery(client:WorkspaceClient,result:AiResult,format:'pdf'|'xlsx',run:Run):Promise<Delivery>{
  if(result.completeness!=='complete')throw new Error('일부 원본이 제외되어 자동 출력을 중단했습니다.');
  const file=await run.step(()=>client.exportFile(result.id,format,true));
  const mime=format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if(file.verifiedId!==result.id||file.contentType!==mime||!file.base64||!file.fileName.endsWith('.'+format))
    throw new Error('분석 결과와 파일의 대조 내역을 확인할 수 없습니다.');
  const bytes=Uint8Array.from(atob(file.base64),char=>char.charCodeAt(0));
  if(bytes.length>5242880||(format==='pdf'?!file.base64.startsWith('JVBERi0'):!file.base64.startsWith('UEsD')))
    throw new Error('파일 형식 또는 크기를 확인해 주세요.');
  const note=result.plan.operation==='search'?'검색 결과':result.plan.range.startDate+' ~ '+result.plan.range.endDate;
  return {name:file.fileName,format,blob:new Blob([bytes],{type:mime}),note};
}
