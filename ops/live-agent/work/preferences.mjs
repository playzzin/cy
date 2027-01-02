import {monthRange,period} from '../reports.mjs';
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
  const routine=checkedRoutine(raw?.routine,access);
  return {...(routine?{routine}:{}),...(condition?{condition:saveCondition(condition,access)}:{}),stars:[...new Set(list.filter(key=>canRun(key,access)))].slice(0,8),
    audience:typeof raw?.audience==='string'&&Object.hasOwn(audiences,raw.audience)?raw.audience:'standard'};
}
function checkedRoutine(raw,access){
  if(!raw||!canRun(raw.key,access)||!['current','last','today','lastWeek'].includes(raw.when))return;
  if(raw.key!=='S041'&&(raw.when==='lastWeek'||(raw.key==='brief')!==(raw.when==='today')))return;
  const format=['xlsx','pdf','both'].includes(raw.format)?raw.format:'';
  const audience=Object.hasOwn(audiences,raw.audience)?raw.audience:'standard';
  if(raw.key==='brief')return {key:'brief',when:'today',format,audience};
  if(raw.key==='S041')return {key:raw.key,when:raw.when,format,audience,detail:!!raw.detail,
    direction:['간 곳','온 곳'].includes(raw.direction)?raw.direction:''};
  if(raw.key==='S029')return {key:raw.key,when:raw.when,format,audience,expenseReview:!!raw.expenseReview,narrow:!!raw.narrow};
  const condition=restoreCondition(raw.condition,access);
  if(!condition||recipe(condition)!==raw.key)return;
  return {key:raw.key,when:raw.when,format,audience,condition:saveCondition(condition,access)};
}
export function routineFor(job,access,when,format){
  if(!job||job.preview||job.documentsOnly||job.flow==='brief'&&(job.focus||job.issues||job.tabular))return;
  if(!job.flow&&['S041','S029'].includes(job.id)){
    if(job.team||job.selectedTeamId||job.siteName||job.selectedSiteId||job.basisOnly||job.monthCompare||job.tabular)return;
    return checkedRoutine({...job,key:job.id,when,format},access);
  }
  return checkedRoutine({key:recipe(job),when,format,audience:job.audience,condition:saveCondition(job,access)},access);
}
export function usual(raw,access,day,format){
  const item=checkedRoutine(raw,access);
  if(!item)return;
  const month=item.when==='last'?new Date(Date.parse(day.slice(0,7)+'-01')-86400000).toISOString().slice(0,7):day.slice(0,7);
  if(['S041','S029'].includes(item.key)){
    const range=item.when==='today'?period('오늘',day):item.when==='lastWeek'?period('지난주',day):monthRange(month);
    const options=item.key==='S041'?{detail:item.detail,direction:item.direction}:{expenseReview:item.expenseReview,narrow:item.narrow};
    return {id:item.key,...range,...options,day,follow:false,audience:item.audience,format:format||item.format};
  }
  const job=item.key==='brief'?{flow:'brief',id:workflows.brief.items[0],...monthRange(month),day,follow:false}:
    restoreCondition({...item.condition,month},access,day);
  return {...job,audience:item.audience,format:format||item.format};
}
export const isRoutine=q=>/^(?:(?:늘|항상)하던대로|평소처럼|평소대로|내반복업무|저번처럼)(?:다시)?(?:해줘|분석해줘|보여줘|부탁해)?$/.test(q.replace(/\s+/g,'').replace(/[.!?~]+$/,''));
export function suggestions(access){
  const keys=/근로자|작업자/.test(access.title)?['S006','S016','S005']:
    /자재/.test(access.title)?['stock','S037','S040','brief']:
    /대표|경영/.test(access.title)?['margin','site','S063','brief']:
    /관리이사|공무/.test(access.title)?['site','cost','margin','brief']:
    /회계|경리|정산|사무/.test(access.title)?['pay','S041','S029','S049','S062','cost','trade','brief']:
    /현장|팀장|반장/.test(access.title)?['S010','S013','S029','cost','brief','S040']:['pay','S041','S029','brief','margin','site','stock'];
  return [...new Set([...keys,...Object.keys(workflows),'S005','S029','S040','S099'])].filter(k=>canRun(k,access)).slice(0,4);
}
export function starters(access,favorites=[]){
  const pinned=preferences({stars:favorites},access).stars;
  return [...new Set([...pinned,...suggestions(access)])].slice(0,3);
}

// Persist only an allowlisted analysis recipe. Never copy a free-form field,
// attachment, role name, source record ID, raw prompt or completed result.
export function saveCondition(job,access){
  if(!job||job.preview||job.documentsOnly||job.basisOnly||job.tabular||job.team||job.selectedTeamId||job.siteName||job.selectedSiteId||job.monthCompare)return;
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
