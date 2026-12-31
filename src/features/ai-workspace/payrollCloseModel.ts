import {callAgent,Feature} from './AgentAccess';
import {isLab} from './operations';

export const labels={days:'공수',price:'단가',advance:'가불',deduction:'공제',proxy:'위임',filing:'신고'};
export type Code=keyof typeof labels;
export type Filter={month:string;teamId:string};
export type Summary=Filter&{id:string;at:number;count:number};
export type Desk={teams:{id:string;name:string}[];sampleMonth:string;canSave:boolean;recent:Summary[]};
export type Item={id:string;name:string;team:string;state:string;code:Code;title:string;detail:string};
export type View=Filter&{label:string;people:number;affected:number;held:number;findings:Item[];
  byTeam:{id:string;name:string;people:number;count:number;affected:number}[]};
export type Review={view:View;proof:Filter&{id:string;at:number};expires:number;changed?:boolean};
export type Original={id:string;advice:string;lines:{title:string;ref:string;value:string}[]};
export type Guide={code:Code;text:string}[];
export const allowPayroll=(features:Feature[])=>isLab&&(['read','wageSource','declaration','payrollClose'] as const).every(f=>features.includes(f));
export const payrollIntent=(q:string)=>/(급여|임금)/.test(q)&&/(마감|공제.*누락|위임.*누락|급여\s*점검)/.test(q);
export const request=<T,>(action:string,params:object={})=>{
  if(!isLab)throw new Error('가상 자료 연습 환경에서만 열 수 있습니다.');
  return callAgent<T>({action,...params},'aiAgentPayrollClose');
};
export const clock=(at:number)=>new Date(at).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false});
export function matches(view:View,code:Code|'all',text:string,guide?:Guide){
  const key=text.trim().toLowerCase();
  const list=view.findings.filter(f=>(code==='all'||code===f.code)&&
    [f.name,f.team,f.title,labels[f.code]].some(v=>v.toLowerCase().includes(key)));
  if(guide)list.sort((a,b)=>guide.findIndex(c=>c.code===a.code)-guide.findIndex(c=>c.code===b.code));
  return list;
}
