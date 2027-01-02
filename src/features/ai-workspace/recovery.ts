// Only pure reads, or a single-use read ticket whose server refuses replays,
// may be retried here. Mutations require their own bound receipt protocol below.
export type Receipt={state:'pending'|'saved'|'undone';record?:string;canUndo?:boolean};
export type Notice=(text:string)=>void;
export type Fault='off'|'before'|'response'|'check'|'offline';
type Guard=()=>void;
const wait=(ms:number)=>new Promise<void>(resolve=>window.setTimeout(resolve,ms));
const codeOf=(e:unknown)=>String((e as {code?:string})?.code||'').split('/').pop();
const interrupted=(e:unknown)=>['unavailable','deadline-exceeded','network-request-failed'].includes(codeOf(e)||'');
export function recoveryReason(e:unknown){
  const code=codeOf(e);
  if(code==='deadline-exceeded')return '응답 지연';
  if(code==='network-request-failed'||code==='unavailable')return '연결 끊김';
  if(code==='internal'||code==='unknown')return '응답 미확인';
  return '';
}
const uncertain=(e:unknown)=>interrupted(e)||['internal','unknown','cancelled'].includes(codeOf(e)||'');
const conflict=()=>Object.assign(new Error('저장한 값과 최신 원본이 다릅니다. 원본을 다시 열어 변경 이력을 확인하세요.'),{code:'aborted'});
const unconfirmed=()=>Object.assign(new Error('저장 내역을 찾지 못했습니다. 추가 저장을 멈췄습니다.'),{code:'unknown'});
const simulated=()=>Object.assign(new Error('가상 연결 중단'),{code:'unavailable'});
export function explainFailure(e:unknown){
  switch(codeOf(e)){
    case 'permission-denied':case 'unauthenticated':return '접근 권한을 다시 확인하세요. 계정과 메뉴 권한을 확인한 후 원본을 열어 주세요.';
    case 'aborted':return '원본이 변경되었거나 검토가 만료됐습니다. 덮어쓰지 않고 중단했습니다. 원본에서 다시 확인해 주세요.';
    case 'resource-exhausted':return '조회 범위나 호출 한도를 확인한 후 범위를 줄여 요청해 주세요.';
    case 'unavailable':case 'deadline-exceeded':case 'network-request-failed':return '연결이 불안정합니다. 연결을 확인하고 중단된 항목을 다시 조회하세요.';
    default:return e instanceof Error?e.message:'작업을 완료하지 못했습니다. 원본에서 확인하세요.';
  }
}

export async function retryRead<T>(read:()=>Promise<T>,check:Guard,notice:Notice){
  check();
  let result:T;
  try{
    result=await read();
  }catch(error){
    if(!interrupted(error))throw error;
    check();
    notice('일시적인 연결 오류 · 중단된 조회만 다시 시도합니다');
    await wait(350);
    check();
    result=await read();
  }
  check();
  return result;
}

type Job={
  send:()=>Promise<{record:string;verified?:boolean}>;
  inspect:()=>Promise<Receipt>;
  check:Guard;
  notice:Notice;
  rollback?:boolean;
  inspectOnly?:boolean;
  fault?:Fault;
};
export const settleDelay=1200;
export async function recheckLater(check:Guard){
  await wait(settleDelay);
  check();
}
export async function settleWrite(job:Job){
  const {check,notice,rollback,inspectOnly}=job;
  const expected=rollback?'undone':'saved';
  const fault=inspectOnly||rollback?'off':job.fault;
  let record:string|undefined;
  let recovered=false,reads=0;
  const report=(message:string)=>{recovered=true;notice(message);};
  const inspect=async()=>{
    const r=await retryRead(()=>{
      if(fault==='offline'||(fault==='check'&&reads++===0))throw simulated();
      return job.inspect();
    },check,report);
    check();
    if(r.state===expected&&(!r.record||(record&&record!==r.record)))throw conflict();
    return r;
  };
  const send=async(first:boolean)=>{
    check();
    try{
      if(first&&fault==='before')throw simulated();
      const result=await job.send();
      if(first&&(fault==='response'||fault==='offline'))throw simulated();
      if(!result.record||result.verified===false)throw conflict();
      record=result.record;
      return true;
    }catch(error){
      if(!uncertain(error))throw error;
      check();
      report('응답이 끊겨 승인 내역과 원본부터 확인합니다.');
      return false;
    }
  };
  const confirmed=inspectOnly||await send(true);
  let proof=await inspect();
  if(!confirmed&&proof.state==='pending'&&!rollback){
    // Reuse the very same ticket. If the first request races this one,
    // the server transaction returns the original record instead of inserting.
    report('미저장을 확인해 같은 승인으로 한 번만 다시 저장합니다.');
    await wait(350);
    check();
    await send(false);
    proof=await inspect();
  }
  if(proof.state==='pending'&&(!confirmed||inspectOnly))throw unconfirmed();
  if(proof.state!==expected||!proof.record)throw conflict();
  record=proof.record;
  notice('원본 대조 완료 · 잠시 후 변경 여부를 다시 확인합니다.');
  await recheckLater(check);
  const stable=await inspect();
  if(stable.state!==expected||stable.record!==record)throw conflict();
  return {record,canUndo:stable.canUndo===true,recovered,restored:!!rollback};
}
