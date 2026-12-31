import {callAgent,Feature} from './AgentAccess';
import {isLab} from './operations';

export type Kind='mixed'|'normal'|'repeat';
export type Mode='gemini'|'source';
export type Row={line:number;itemName:string;spec:string;quantity:number;unit:string;unitPrice:number};
export type Match={line:number;issue:string;registered:boolean;ordered:number|null;received:number|null;
  remaining:number|null;amount:number};
export type Overview={id:string;invoice:string;amount:number;at:number;count:number};
export type Desk={company:string;items:{serial:string;kind:Kind}[];results:Overview[]};
type Header={invoice:string;order:string;date:string;site:string;supplier:string};
export type Source=Header&{image:string;rows:Row[]};
export type Analysis={id:string;expires:number;mode:Mode;sheet:Header&{rows:Row[]};matches:Match[]};
export type Preview={id:string;invoice:string;expires:number;rows:(Row&Match)[];amount:number};
export type RecordView={id:string;invoice:string;order:string;date:string;site:string;ok:boolean;at:number;mode:Mode;
  rows:(Row&Match&{id:string;ok:boolean})[];amount:number};
export const money=(v:number)=>v.toLocaleString('ko-KR')+'원';
export const stamp=(n:number)=>new Date(n).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
export const kinds={mixed:'정상과 예외',normal:'정상 입고',repeat:'기입고 전표'};
export const allowSlips=(features:Feature[])=>isLab&&features.includes('read')&&features.includes('material')&&features.includes('materialSlip');
export const slipIntent=(q:string)=>/입고|납품|자재/.test(q)&&/전표|납품서|주문서|발주서|거래명세|주문\s*잔량/.test(q)&&!/출고|영수증|경비/.test(q);
export function slipApi<T>(action:string,data:object={}){
  if(!isLab)throw new Error('가상 자료 전용입니다.');
  return callAgent<T>({action,...data},'aiAgentMaterialSlips');
}
