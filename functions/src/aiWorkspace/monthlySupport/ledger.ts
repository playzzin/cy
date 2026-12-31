import {invalid} from '../routines/logic';
import {guard} from '../routines/storage';

export const practice='monthly-support-v1';
export const teams=[{id:'t1',name:'1팀'},{id:'t2',name:'2팀'},{id:'t3',name:'3팀'}];
export const sites=[{id:'s1',name:'A현장'},{id:'s2',name:'B현장'},{id:'s3',name:'C현장'}];
export const directions=['external','incoming','internalOut','internalIn'] as const;
export type Direction=typeof directions[number];
export type Filter={month:string;direction:Direction;team:string;sites:string[];accounts:boolean};
export const monthAt=(ms:number)=>new Date(ms+9*3600000).toISOString().slice(0,7);
export const shift=(month:string,by:number)=>new Date(Date.UTC(+month.slice(0,4),+month.slice(5)-1+by,1)).toISOString().slice(0,7);
const workers=['w1','w2','w3','w4'];
const teamIds=teams.map(t=>t.id);
const siteIds=sites.map(t=>t.id);
type Entry={id:string;day:number;site:string;from:string;to:string;worker:string;units:number;rate:number;expense:number};
export type Month={practice:string;companyId:string;month:string;entries:Entry[]};
const inGroup=(id:string)=>teamIds.includes(id);
const units=(n:number)=>Math.round(n*1000)/1000;
export function criteria(input:unknown,months:string[]):Filter{
  const c=input as Filter;
  if(!c||typeof c!=='object'||Object.keys(c).sort().join()!=='accounts,direction,month,sites,team'||
    !months.includes(c.month)||!directions.includes(c.direction)||(c.team!=='all'&&!inGroup(c.team))||
    !Array.isArray(c.sites)||c.sites.some(id=>!siteIds.includes(id))||new Set(c.sites).size!==c.sites.length||
    typeof c.accounts!=='boolean')return invalid('한 달, 지원 방향과 팀, 현장 선택을 다시 확인해 주세요.');
  return {month:c.month,direction:c.direction,team:c.team,sites:siteIds.filter(id=>c.sites.includes(id)),accounts:c.accounts};
}
// The two internal views describe the same work. Never sum the two views or include self-work.
export function matches(e:Entry,c:Filter){
  const out=inGroup(e.from),inside=inGroup(e.to);
  const team=c.direction==='external'||c.direction==='internalOut'?e.from:e.to;
  return e.from!==e.to&&(c.direction==='external'?out&&!inside:c.direction==='incoming'?!out&&inside:out&&inside)&&
    (c.team==='all'||c.team===team)&&(!c.sites.length||c.sites.includes(e.site));
}
export function report(source:Month,c:Filter){
  const end=+new Date(Date.parse(shift(c.month,1)+'-01')-86400000).toISOString().slice(8,10);
  guard(source?.practice===practice&&source.companyId==='home'&&source.month===c.month&&Array.isArray(source.entries)&&
    source.entries.length<=300,'월별 가상 일보 원본을 확인하세요.');
  const seen=new Set<string>();
  for(const e of source.entries){
    guard(e&&/^R\d{1,4}$/.test(e.id)&&!seen.has(e.id)&&siteIds.includes(e.site)&&workers.includes(e.worker)&&
      [e.from,e.to].every(id=>inGroup(id)||id==='outside')&&Number.isInteger(e.day)&&e.day>=1&&e.day<=end&&
      Number.isFinite(e.units)&&e.units>0&&e.units<=3&&units(e.units)===e.units&&
      Number.isSafeInteger(e.rate)&&e.rate>0&&e.rate<=10000000&&
      Number.isSafeInteger(e.expense)&&e.expense>=0&&e.expense<=10000000,'중복 또는 누락된 가상 일보를 확인하세요.');
    seen.add(e.id);
  }
  const team=(id:string)=>teams.find(t=>t.id===id)?.name||'가상 외부팀';
  const lines=source.entries.filter(e=>matches(e,c)).map(e=>({
    id:e.id,site:e.site,date:c.month+'-'+String(e.day).padStart(2,'0'),workerId:e.worker,
    workerName:'가상 작업자 '+e.worker,teamName:team(e.from),target:team(e.to),manDay:e.units,
    billingUnitPrice:e.rate,billingAmount:Math.round(e.units*e.rate),expense:e.expense,
  }));
  const sheets=sites.flatMap(site=>{
    const rows=lines.filter(l=>l.site===site.id);
    if(!rows.length)return [];
    const days=units(rows.reduce((n,l)=>n+l.manDay,0)),amount=rows.reduce((n,l)=>n+l.billingAmount,0);
    const extra=rows.reduce((n,l)=>n+l.expense,0);
    return [{...site,rows,days,amount,extra}];
  });
  return {sheets,workers:new Set(lines.map(e=>e.workerId)).size,count:lines.length,
    days:units(sheets.reduce((n,s)=>n+s.days,0)),amount:sheets.reduce((n,s)=>n+s.amount,0),
    extra:sheets.reduce((n,s)=>n+s.extra,0)};
}

export function sample(month:string,index:number):Month{
  const rate=[220000,230000,240000][index];
  const row=(seq:number,day:number,site:string,from:string,to:string,worker:string,n:number,price:number,expense=0):Entry=>
    ({id:'R'+seq,day,site,from,to,worker,units:n,rate:price,expense});
  return {practice,companyId:'home',month,entries:[
    row(1,2,'s1','t1','outside','w1',1.5,rate),row(2,7,'s1','t1','outside','w1',1.5,rate),
    row(3,12,'s2','t2','outside','w2',1,rate,15000),
    row(4,5,'s3','outside','t1','w3',1,205000,9000),
    row(5,8,'s3','t1','t2','w1',1,210000),row(6,10,'s2','t2','t1','w2',0.5,200000,4000),
    row(7,11,'s1','t1','t1','w4',1,250000)
  ]};
}
