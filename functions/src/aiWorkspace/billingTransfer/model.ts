import {invalid} from '../routines/logic';
import type {Team} from '../routines/logic';

export const kinds=['room','vehicle','card'] as const;
export type Kind=typeof kinds[number];
export const labels={room:'숙소',vehicle:'차량',card:'카드'};
export const practice='billing-transfer-v1';
export const catalog=[
  {id:'BT-H01',kind:'room',name:'가상 해솔 401호'},
  {id:'BT-V01',kind:'vehicle',name:'가상 차량 01'},
  {id:'BT-C01',kind:'card',name:'가상 법인카드 01'},
  {id:'BT-C02',kind:'card',name:'가상 예비카드',attention:true}
] as const;
export type Choice={id:string;name:string;kind:Kind;attention?:boolean};
export type Conditions={day:string;from:string;to:string;ids:string[]};
export type Period={startDate:string;endDate:string;teamId:string};
export type Line={id:string;label:string;amount:number;sourceType:string;sourceStartDate?:string;sourceEndDate?:string;
  sourceId?:string;type?:string;field?:string;cancelled?:boolean;split?:boolean};
export type Bill={id:string;yearMonth:string;teamId:string;status:string;confirmedAt?:string;paidAt?:string;locked?:boolean;cancelledAt?:string;issuedToType:string;lineItems:Line[];totalAmount:number};
export type Evidence={id:string;amount:number;month:string;field:string;date?:string};
export type Asset=Choice&{history:Period[];bills:Bill[];sources:Evidence[]};
export type Context={teams:Team[];closed:Set<string>};
export const order=['BT-T1','BT-T2','BT-T3'];
export const first='2026-11-01',last='2027-01-31';
export const validDate=(day:unknown):day is string=>typeof day==='string'&&/^\d{4}-\d\d-\d\d$/.test(day)
  &&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;
export const shift=(day:string,n:number)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
export const monthOf=(day:string,offset=0)=>new Date(Date.UTC(+day.slice(0,4),+day.slice(5,7)-1+offset,1)).toISOString().slice(0,7);
export const endOf=(month:string)=>shift(monthOf(month,1)+'-01',-1);
export const dayCount=(start:string,end:string)=>1+(Date.parse(end)-Date.parse(start))/86400000;
export const activeAt=(h:Period[],day:string)=>h.find(p=>p.startDate<=day&&p.endDate>=day);
export const nameOf=(ctx:Context,id:string)=>ctx.teams.find(t=>t.id===id)?.name||'확인 필요';
export const key=(month:string,team:string)=>month+'|'+team;
export function clean(input:unknown,ctx:Context):Conditions{
  const x=input as Conditions;
  if(!x||typeof x!=='object'||Object.keys(x).some(k=>!['day','from','to','ids'].includes(k))||
    !validDate(x.day)||x.day<first||x.day>last||x.from===x.to||
    ![x.from,x.to].every(id=>ctx.teams.some(t=>t.id===id))||
    !Array.isArray(x.ids)||!x.ids.length||x.ids.length>catalog.length||new Set(x.ids).size!==x.ids.length||
    !x.ids.every(id=>catalog.some(a=>a.id===id)))return invalid('적용일과 다른 두 팀, 변경할 자산을 확인하세요.');
  return {day:x.day,from:x.from,to:x.to,ids:catalog.map(a=>a.id).filter(id=>x.ids.includes(id))};
}

// Limit free-text recognition to dates, resource classes and explicit team numbers.
// No model output, URL parameter, or text instruction can execute a write.
export function parseRequest(raw:unknown,ctx:Context):Partial<Conditions>{
  const bad=()=>invalid('적용일, 기존 팀과 새 팀을 직접 선택하세요. 변경된 자료는 없습니다.');
  if(typeof raw!=='string'||raw.length>140||/\d[·,ㆍ/\s]+\d/.test(raw.replace(/20\d\d[.-]\d\d[.-]\d\d/g,'')))return bad();
  let q=raw.replace(/\s+/g,'').replace(/[·,ㆍ/와과]/g,'');
  if(!q.includes('청구팀')||/소급|확정|전체|삭제|취소|승인|저장|일괄|빼고|말고|제외|하지마|예비|배정/.test(q))return bad();
  const dates=[...q.matchAll(/(20\d\d)[.-](\d{1,2})[.-](\d{1,2})|(?:(20\d\d)년)?(\d{1,2})월(?:(\d{1,2})일)?/g)];
  if(dates.length>1)return bad();
  let day:string|undefined;
  if(dates.length){
    const [token,y,m,d,yy,mm,dd]=dates[0];
    const month=m||mm;
    day=(y||yy||(+month===1?'2027':'2026'))+'-'+month.padStart(2,'0')+'-'+(d||dd||'1').padStart(2,'0');
    if(!validDate(day)||day<first||day>last)return bad();
    q=q.replace(token,'');
  }
  const ids=catalog.filter(a=>!('attention' in a)&&q.includes(labels[a.kind])).map(a=>a.id);
  const find=(pattern:RegExp)=>{
    const match=q.match(pattern);
    if(!match)return undefined;
    const t=ctx.teams.find(t=>t.name===match[1]);
    if(!t)return bad();
    q=q.replace(match[0],'');
    return t.id;
  };
  const from=find(/(\d+팀)에서/),to=find(/(\d+팀)(?:으로|로)/);
  if(from&&to===from)return bad();
  q=q.replace(/부터|숙소|차량|법인카드|카드|청구팀|변경해줘|변경|바꿔줘|바꾸기|옮겨줘|이전해줘|적용해줘|해줘|을|를|의|도|해|줘|에/g,'');
  if(q||!ids.length)return bad();
  return {ids,...(day&&{day}),...(from&&{from}),...(to&&{to})};
}

export const headings={lock:'마감·확정 보호',source:'원장 확인',history:'이력 경계 확인',split:'월 중간 분할',sum:'합계 대조'};
export type Check=keyof typeof headings;
export const tips:Record<Check,string>={
  lock:'기존 팀과 새 팀 양쪽의 마감 여부를 확인합니다. 확정된 청구는 그대로 둡니다.',
  source:'사용일과 연결 원본이 빠진 항목은 원장에서 먼저 확인하세요.',
  history:'기존 팀 종료일과 새 팀 시작일, 이미 예약된 다음 배정일을 비교하세요.',
  split:'월세는 구간 수, 전기·가스와 차량 월정액은 일수, 카드와 차량 경비는 사용일을 확인하세요.',
  sum:'이동 금액과 월 전체 합계를 구분하세요. 분할 시 건수가 늘어도 총액은 같습니다.'
};
