import {monthRange} from '../reports.mjs';
import {resumeKey} from './resume.mjs';
import {work,permitted} from './catalog.mjs';
import {workflowSpec,workflows} from './planner.mjs';
import {audiences} from './presentation.mjs';

export const preferenceKey=async access=>(await resumeKey(access)).replace(/^cy\.check\.v1\./,'cy.desk.v1.');
export const recipe=job=>!job||job.preview?'':job.flow|| (job.portfolio?'margin':job.id);
export function canRun(key,access){
  if(typeof key!=='string'||!access?.uid)return false;
  if(Object.hasOwn(workflows,key)){
    try{return workflowSpec({id:workflows[key].items[0],flow:key},access).sources.every(k=>permitted(access,k));}
    catch{return false;}
  }
  const sources=key==='margin'?['settlement','payroll','rooms','cars','expenses']:Object.hasOwn(work,key)?work[key].sources:null;
  return !!sources?.every(k=>permitted(access,k));
}
// No chat text, entered values, customer IDs, exact days or record selections are persisted.
export function preferences(raw,access){
  const list=Array.isArray(raw?.stars)?raw.stars:[];
  const condition=restoreCondition(raw?.condition,access);
  return {...(condition?{condition:saveCondition(condition,access)}:{}),stars:[...new Set(list.filter(key=>canRun(key,access)))].slice(0,8),
    audience:typeof raw?.audience==='string'&&Object.hasOwn(audiences,raw.audience)?raw.audience:'standard'};
}
export function suggestions(access){
  const keys=/근로자|작업자/.test(access.title)?['S006','S016','S005']:
    /자재/.test(access.title)?['stock','S037','S040','brief']:
    /대표|경영/.test(access.title)?['margin','site','S063','brief']:
    /관리이사|공무/.test(access.title)?['site','cost','margin','brief']:
    /회계|경리|정산|사무/.test(access.title)?['pay','S049','S029','S062','cost','trade','brief']:
    /현장|팀장/.test(access.title)?['S013','cost','brief','S029','S040']:['brief','margin','pay','site','stock'];
  return [...new Set([...keys,...Object.keys(workflows),'S005','S029','S040','S099'])].filter(k=>canRun(k,access)).slice(0,4);
}

// Persist only an allowlisted analysis recipe. Never copy a free-form field,
// attachment, role name, source record ID, raw prompt or completed result.
export function saveCondition(job,access){
  if(!job||job.preview||job.documentsOnly||job.basisOnly||job.tabular||job.team||job.selectedTeamId)return;
  const key=recipe(job);
  if(!canRun(key,access)||!job.portfolio&&!job.flow||key==='brief')return;
  const month=typeof job.from==='string'&&job.from.slice(0,7);
  if(!month||!/^20\d\d-(0[1-9]|1[012])$/.test(month))return;
  if(job.portfolio){
    if(job.id!=='S046'||!['sales','summary','why','proof'].includes(job.mode))return;
    const n=job.rank?.n;
    if(n!=null&&(!Number.isInteger(n)||n<=0||n>99&&n!==2500))return;
    return {key,month,mode:job.mode,compare:!!job.compare,loss:!!job.loss,rank:n?{n,desc:!!job.rank.desc}:null};
  }
  const flow=workflows[key];
  if(!flow||job.id!==flow.items[0]||job.focus&&!flow.items.includes(job.focus))return;
  return {key,month,focus:job.focus||'',issues:!!job.issues};
}
export function restoreCondition(raw,access,day){
  if(!raw||typeof raw.key!=='string'||typeof raw.month!=='string'||!/^20\d\d-(0[1-9]|1[012])$/.test(raw.month))return;
  const range=monthRange(raw.month);
  const {key,mode,compare,loss,rank,focus,issues}=raw;
  const candidate=key==='margin'?{id:'S046',portfolio:true,mode,compare,loss,rank}:{
    id:workflows[key]?.items?.[0],flow:key,focus,issues};
  const safe=saveCondition({...candidate,...range},access);
  if(!safe)return;
  const job=key==='margin'?{id:'S046',portfolio:true,mode:safe.mode,compare:safe.compare,loss:safe.loss,rank:safe.rank}:
    {id:workflows[key].items[0],flow:key,focus:safe.focus,issues:safe.issues};
  return {...job,...range,day,follow:false,format:''};
}
