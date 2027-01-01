import {reject} from '../intakeFields';
import {monthAt,shift} from '../monthlySupport/ledger';
import {person,ReportKey} from './catalog';

export type Cell=string|number;
export type Line={id:string;cells:Cell[];team?:string;teamId?:string;site?:string;parts?:Cell[][];created?:boolean};
export type Column={label:string;sum?:string};
export type Scope={month:string;team:string;site:string};
export type Report={title:string;path:string;key:ReportKey;day:string;scope:Scope;criteria?:string;note:string;proof:string;
  columns:Column[];rows:Line[];totals:Cell[];teams:string[];sites:string[];periods:string[];issuer:string};
export const invalid=(s='원본과 조회 조건을 확인하세요.'):never=>reject('invalid-argument',s);
export const denied=():never=>reject('permission-denied','가상 DEV 계정과 해당 메뉴의 권한을 확인하세요.');
export const changed=():never=>reject('aborted','원본 또는 권한이 바뀌었습니다. 최신 자료로 다시 조회하세요.');
export function check(ok:unknown,reason='원본에 누락되거나 일치하지 않는 값이 있습니다. 원본 화면에서 확인하세요.'):asserts ok{
  if(!ok)reject('failed-precondition',reason);
}
export function text(x:unknown){
  check(typeof x==='string'&&x.trim().length>0&&x.length<=90&&!/[\p{Cc}\p{Cf}<>@]|(?:\d[. ()-]*){10}/u.test(x));
  return x.trim();
}
export function number(x:unknown){
  check(typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1e11&&Math.round(x*1000)/1000===x);
  return x;
}
export const dayAt=(now:number)=>new Date(now+9*3600000).toISOString().slice(0,10);
export function periods(key:ReportKey,now:number){
  if(person(key)||key==='materials'||key==='directory')return [];
  if(['room','card','vehicle'].includes(key))return ['2026-10','2026-11','2026-12','2027-01','2027-02'];
  return [-2,-1,0].map(v=>shift(monthAt(now),v));
}
export function defaultMonth(key:ReportKey,now:number){
  const months=periods(key,now),prefer=shift(monthAt(now),key==='calendar'?0:-1);
  return months.includes(prefer)?prefer:months.at(-1)||'';
}
export function readScope(value:unknown,key:ReportKey,now:number):Scope{
  const s=value as Scope,months=periods(key,now);
  if(!s||typeof s!=='object'||Object.keys(s).sort().join()!=='month,site,team'||
     !(s.month===''||months.includes(s.month))||![s.team,s.site].every(v=>typeof v==='string'&&v.length<=50))return invalid('지원하는 월과 팀·현장 조건을 다시 선택하세요.');
  return {month:s.month||defaultMonth(key,now),team:s.team,site:s.site};
}
export const columns=(...names:string[]):Column[]=>names.map(label=>{
  const [title,sum]=label.split('|');
  return sum?{label:title,sum}:{label:title};
});
export const sums=(c:Column[],rows:Line[]):Cell[]=>c.map((col,i)=>col.sum?
  Math.round(rows.reduce((a,r)=>a+number(r.cells[i]),0)*1000)/1000:i===0?'합계':'');
export function table(note:string,columns:Column[],rows:Line[]){
  check(rows.length<=500&&rows.every(r=>r.cells.length===columns.length)&&new Set(rows.map(r=>r.id)).size===rows.length,
    '중복되거나 500건을 초과한 결과입니다. 원본 화면에서 확인하세요.');
  return {note,columns,rows};
}
