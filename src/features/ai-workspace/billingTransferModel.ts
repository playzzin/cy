import {callAgent,Feature} from './AgentAccess';
import {isLab} from './operations';

export type Choice={id:string;name:string;kind:'room'|'vehicle'|'card';attention?:boolean;
  history:{teamId:string;startDate:string;endDate:string}[]};
export type Conditions={day:string;from:string;to:string;ids:string[]};
export type Desk={teams:{id:string;name:string}[];assets:Choice[];selection?:Partial<Conditions>;
  history:{id:string;at:number;day:string;from:string;to:string;reverse:boolean;done:number;held:number}[]};
export type Period={team:string;start:string;end:string};
export type Entry={month:string;label:string;from:string;amount:number;reason:string;moved:number;
  state:'keep'|'fixed'|'move'|'split'|'hold';parts:(Period&{amount:number})[]};
export type Totals={month:string;count:number;afterCount:number;amount:number;moved:number;changed:number;fixed:number;held:number;
  teams:{team:string;before:number;after:number}[]};
export type View={id:string;name:string;kind:Choice['kind'];hold:string;entries:Entry[];totals:Totals[];limit:string;
  before:Period[];after:Period[]};
export type Plan={from:string;to:string;day:string;views:View[];reverse:boolean};
export type Review={id:string;plan:Plan;expires:number};
export type Receipt={id:string;plan:Plan;savedAt:number;verified:boolean;reused?:boolean};
export type Tips={code:string;label:string;text:string}[];
export const labels={room:'숙소',vehicle:'차량',card:'카드'};
export const money=(v:number)=>v.toLocaleString('ko-KR')+'원';
export const stamp=(v:number)=>new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit'});
export const allowTransfer=(features:Feature[])=>isLab&&(['read','save','cardCheck','lodging','billingTransfer'] as const)
  .every(f=>features.includes(f));
export const transferIntent=(q:string)=>/청구\s*팀/.test(q)&&/숙소|차량|카드/.test(q)&&/변경|바꿔|이전|옮겨|바꾸/.test(q)&&
  !/미리보기|변경안만|가능\s*여부/.test(q);
export function request<T>(action:string,args:object={}){
  if(!isLab)throw new Error('가상 청구 실습 환경에서만 열 수 있습니다.');
  return callAgent<T>({action,...args},'aiAgentBillingTransfer');
}
export function initial(d:Desk,question:string):Conditions{
  const defaults=question?{ids:[],day:'',from:'',to:''}:
    {ids:d.assets.filter(a=>!a.attention).map(a=>a.id),day:'2026-12-01',from:d.teams[0]?.id||'',to:d.teams[1]?.id||''};
  return {...defaults,...d.selection};
}
export function issue(c:Conditions){
  if(!c.day||c.day<'2026-11-01'||c.day>'2027-01-31')return '2026년 11월부터 2027년 1월 사이의 날짜를 지정하세요.';
  if(!c.from||!c.to)return '기존 팀과 새 팀을 선택하세요.';
  if(c.from===c.to)return '기존 팀과 다른 팀을 선택하세요.';
  if(!c.ids.length)return '변경할 자산을 한 개 이상 선택하세요.';
  return '';
}
export function group(plan:Plan){
  const ready=plan.views.filter(v=>!v.hold);
  const months=plan.views[0].totals.map((t,i)=>{
    const list=plan.views.map(v=>v.totals[i]);
    const total=(key:'count'|'afterCount'|'amount'|'moved'|'changed'|'fixed'|'held')=>list.reduce((n,v)=>n+v[key],0);
    return {month:t.month,count:total('count'),afterCount:total('afterCount'),amount:total('amount'),moved:total('moved'),
      changed:total('changed'),fixed:total('fixed'),held:total('held')};
  });
  return {ready:ready.length,held:plan.views.length-ready.length,months,moved:months.reduce((n,t)=>n+t.moved,0)};
}
