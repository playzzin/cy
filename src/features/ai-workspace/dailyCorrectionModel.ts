import {callAgent,Feature} from './AgentAccess';
import {isLab} from './operations';

export type Edit={index:number;workerId:string;manDay:number};
export type Worker=Edit&{name:string;team:string;unitPrice:number};
export type Report={id:string;version:string;date:string;site:string;team:string;days:number;amount:number;rows:Worker[];blocked:string};
export type Changes=Record<number,string>;
export type Desk={reports:Report[];recent:{id:string;date:string;site:string;count:number;undo:boolean;at:number}[];
  selection?:{reportId:string;edits:Edit[]}};
export type Change=Edit&{name:string;team:string;before:number;price:number;difference:number};
export type Summary={id:string;date:string;site:string;team:string;undo:boolean;changes:Change[];
  beforeDays:number;beforeAmount:number;afterDays:number;afterAmount:number};
export type Draft={id:string;summary:Summary;expires:number};
export type Saved={id:string;summary:Summary;savedAt:number;logId:string;report:Report;verified:boolean;reused?:boolean};
export type Advice={code:string;label:string;text:string}[];
export const allowCorrection=(features:Feature[])=>isLab&&(['read','save','dailyEdit','dailyCorrection'] as const).every(k=>features.includes(k));
export const correctionIntent=(text:string)=>/일보/.test(text)&&/공수/.test(text)&&
  /정정|수정|고쳐|바꿔|변경/.test(text)&&!/수정\s*가능|단가|가능\s*여부/.test(text);
export function request<T>(action:string,data:object={}){
  if(!isLab)throw new Error('가상 일보 실습 환경에서만 열 수 있습니다.');
  return callAgent<T>({action,...data},'aiAgentDailyCorrection');
}
export const money=(v:number)=>v.toLocaleString('ko-KR')+'원';
export const delta=(v:number)=>(v>0?'+':'')+money(v);
export const stamp=(v:number)=>new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
export function selection(report:Report|undefined,values:Changes){
  const edits:Edit[]=[];
  if(!report||report.blocked||!Object.keys(values).length)return {edits,reason:'바꿀 행을 선택하세요.'};
  for(const row of report.rows){
    if(!Object.prototype.hasOwnProperty.call(values,row.index))continue;
    const raw=values[row.index];
    const manDay=Number(raw);
    if(!/^\d{1,2}(\.\d{1,2})?$/.test(raw)||manDay>24)
      return {edits,reason:(row.index+1)+'번 행에 0~24 사이의 공수를 소수 둘째 자리까지 입력하세요.'};
    if(manDay===row.manDay)return {edits,reason:(row.index+1)+'번 행의 새 공수를 입력하거나 선택을 해제하세요.'};
    edits.push({index:row.index,workerId:row.workerId,manDay});
  }
  return {edits,reason:edits.length===Object.keys(values).length?'':'일보가 바뀌었습니다. 다시 조회하세요.'};
}
