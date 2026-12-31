import {callAgent,Feature} from './AgentAccess';
import {isLab} from './operations';

export const choices={once:'이번 한 번',weekday:'평일',daily:'매일',monthEnd:'월말',changed:'변경 시'};
export type Trigger=keyof typeof choices;
export type Conditions={teamId:string;trigger:Trigger;time:string;draft:boolean};
export type Parse={value?:Conditions;question?:string};
type Group={id:string;team:string;sites:{id:string;name:string}[]};
type Board={checked:number;received:number;count:number;excluded:{off:number;duplicate:number;uncertain:number};missing:Group[]};
type Evidence={date:string;available:boolean;reason:string;summary:Board|null};
export type Report=Evidence&{id:string;at:number;team:string;teamId:string;draft:boolean;attention:boolean;
  messages:{id:string;team:string;teamId:string;text:string}[]};
export type Preview={id:string;c:Conditions;due:number;target:string;expires:number;example:Report};
export type Plan={id:string;version:string;c:Conditions;active:boolean;next:number;last:number|null;lastResult:string;reason:string};
export type Desk={teams:{id:string;name:string}[];company:string;enabled:boolean;plans:Plan[];results:Report[];now:number};
export type Compare={changed:boolean;at:number;prior:Evidence;current:Evidence};
export type Assessment={version:number;score:number;median:number;p95:number;total:number;passed:number;
  rows:{group:string;input:string;expected:string;actual:string;pass:boolean}[]};
export const first:Conditions={teamId:'all',trigger:'once',time:'',draft:true};
export const timed=(t:Trigger)=>t!=='once'&&t!=='changed';
export const kst=(ms:number)=>new Date(ms).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
export const allowedRoutine=(features:Feature[])=>isLab&&(['read','save','schedule','notice','dailyRoutine'] as const).every(f=>features.includes(f));
export const routineIntent=(text:string)=>/반복\s*업무|미제출\s*일보\s*반복/.test(text)||
  (/일보/.test(text)&&/누락|미제출|미작성|빠진|안낸/.test(text)&&/매일|매월|매달|평일|월말|월[~∼]금|바뀔|변경|반복|자동|예약|이번\s*한\s*번/.test(text));
export const nameOf=(desk:Desk,id:string)=>id==='all'?'전체 팀':desk.teams.find(t=>t.id===id)?.name||'팀 확인 필요';
export const when=(c:Conditions)=>choices[c.trigger]+(c.time?' '+c.time:'');
export const api=<T,>(action:string,data:object={})=>{
  if(!isLab)throw new Error('가상 자료 검증 서버에서만 열 수 있습니다.');
  return callAgent<T>({action,...data},'aiAgentRoutines');
};
