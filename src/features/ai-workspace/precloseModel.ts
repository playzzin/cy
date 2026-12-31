import {callAgent,Feature} from './AgentAccess';
import {isLab} from './operations';

export const modes={once:'이번 한 번',monthly:'마감 전날',changed:'변경 시'};
export const kinds={work:'공수',rate:'지원단가',bill:'청구',pay:'지급',papers:'서류',source:'근거'};
export const status={confirmed:'확정',draft:'미확정',unavailable:'근거 확인'};
export type Group=keyof typeof kinds;
export type Mode=keyof typeof modes;
export type Conditions={mode:Mode;teamId:string;month:string;time:string;day:number};
type Team={id:string;name:string};
type Issue={group:Group;label:string;saved:string;live:string;reason:string;refs?:string[]};
export type Detail=Team&{state:keyof typeof status;at:string;confirmedAt:string;workers:number;reports:number;bills:number;issues:Issue[]};
export type Evidence={stamp:string;teamId:string;label:string;changed:Detail[];month:string;count:number;total:number;available:boolean;
  confirmed:number;drafts:number};
export type RecordView=Evidence&{id:string;mode:Mode;at:number};
export type Proof={id:string;c:Conditions;expires:number;due:{at:number;month:string;closing:string};example:RecordView};
export type Inspection={saved:RecordView;current:Evidence;stale:boolean;checkedAt:number};
export type Guide={group:Group;text:string}[];
export type Plan={id:string;c:Conditions;version:string;active:boolean;next:number;target:string;last:number;note:string;result:string};
export type Desk={company:string;teams:Team[];enabled:boolean;plans:Plan[];results:Omit<RecordView,'changed'|'stamp'|'confirmed'|'drafts'>[]};
export const initialSettings:Conditions={mode:'once',teamId:'all',month:'2026-09',day:0,time:''};
export const isAllowed=(features:Feature[])=>isLab&&(['read','save','schedule','preclose'] as const).every(f=>features.includes(f));
export const precloseIntent=(s:string)=>{
  if(!/정산/.test(s))return false;
  if(/마감\s*(하기\s*)?전|마감\s*(점검|확인|대조|검토)|정산\s*사전\s*점검/.test(s))return true;
  return /마감/.test(s)&&/공수|단가|청구|서류|지급|차이|누락/.test(s);
};
export const call=<T,>(action:string,params:object={})=>{
  if(!isLab)throw new Error('가상자료 실습 환경에서만 열 수 있습니다.');
  return callAgent<T>({action,...params},'aiAgentPreclose');
};
export const labelFor=(teams:Team[],id:string)=>id==='all'?'전체 팀':teams.find(t=>t.id===id)?.name||'팀 확인 필요';
export const schedule=(c:Conditions)=>c.mode==='monthly'?(c.day?'익월 '+c.day+'일':'당월 말일')+' 마감 전날 '+c.time:
  c.mode==='changed'?c.month+' 원장 변경 시':c.month+' 한 번';
export const time=(at:number|string)=>new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
