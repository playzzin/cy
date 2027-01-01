// Only synthetic training data may reach these handlers. Each query is
// computed from the current revision. No model or browser supplies an amount.
export type Cell=number|string;
export type Row=Record<string,Cell>&{id:string};
export type Data=Record<string,Row[]>;
export type Fields=Record<string,string>;
export type Option={key:string;title:string;options?:[string,string][];multi?:boolean;hint?:string};
export type Page={issued?:{file:string;version:string;digest?:string;pages?:number;bytes?:Buffer};title:string;note:string;columns:string[];rows:Cell[][];total:Cell[]};
export type Inspector={id:string;title:string;facts:[string,Cell][]};
export type Plan={sources?:{id:string;digest:string}[];inspector?:Inspector;pages?:Page[];title:string;note:string;columns:string[];rows:Cell[][];controls?:Option[];
  change?:{table:string;rows:Row[];replace?:boolean;description:string};file?:'xlsx'|'pdf'};
export type Context={asOf?:string;data:Data;f:Fields;narrow:boolean;day:string;uid:string};
export type Task={space?:string;access:string[];init:(day:string,uid:string)=>Data;run:(ctx:Context)=>Plan;write?:boolean};
export type Tasks=Record<string,Task>;
export const table=(title:string,note:string,cols:string,rows:Cell[][],controls?:Option[]):Plan=>({
  title,note,columns:cols.split('|'),rows,...(controls?{controls}:{})
});
export const pick=(key:string,title:string,items:Row[],name='name',multi=false):Option=>({
  key,title,options:items.map(r=>[r.id,String(r[name])]),multi
});
export const entry=(key:string,title:string,hint:string):Option=>({key,title,hint});
export const plus=(day:string,count:number)=>new Date(Date.parse(day+'T00:00:00Z')+count*86400000).toISOString().slice(0,10);
export const sum=(items:Row[],key:string)=>Math.round(items.reduce((n,r)=>n+Number(r[key]),0)*1000)/1000;
export const ids=(s:string|undefined)=>s?s.split(','):[];
export const group=(items:Row[],key:string)=>[...new Set(items.map(r=>String(r[key])))].map(id=>({id,items:items.filter(r=>String(r[key])===id)}));
export const distinct=(v:Cell[])=>new Set(v).size;
export const number=(s:string)=>/^[1-9]\d{0,8}$/.test(s)?Number(s):0;
export const build=(access:string[],init:Task['init'],run:Task['run'],write=false):Task=>({access,init,run,write});
