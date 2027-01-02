import {randomUUID} from 'node:crypto';
import {Memory,names,Sequence,toolFor,type Decision} from './chatPlan';
import {tasks,TaskId} from './workCatalog';
import type {AiPlan} from './contract';
import {catalog,labels} from './billingTransfer/model';
import {digest,reject} from './intakeFields';

export type Access={scope:string;ids:TaskId[];canExport:boolean;canKeep?:boolean};
export type Authorize=(tx:FirebaseFirestore.Transaction)=>Promise<Access>;
export const revisionOf=(a:Access)=>digest(JSON.stringify([a.scope,a.ids,a.canExport]));
export const expired=():never=>reject('aborted','대화가 만료됐거나 권한·원본이 바뀌었습니다. 이전 대화를 다시 확인해 주세요.');
export const validId=(id:unknown):id is string=>typeof id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
export const resumeText='저장한 조건으로 다시 조회';
export type Point={
  id:string; version:string; scope:string; created:number; expires:number; parent?:string;
  memory:Memory; state:'planned'|'waiting'|'checked'|'review'|'paused'; steps:Sequence[number]['id'][];
  analysis?:AiPlan;comparison?:Record<string,string>;
};
export const keepTime=7*24*60*60*1000;
export const maxPoints=12;
export const ensureKeep=(a:Access)=>{
  if(!a.canKeep)reject('permission-denied','이전 대화는 업무 저장 권한이 필요합니다.');
};
export const pointAllowed=(p:Point,access:Access,scope:string,now:number)=>access.canKeep&&p.scope===scope&&
  p.expires>now&&access.ids.includes(p.memory.task)&&(!p.memory.excel||access.canExport)&&
  (!p.memory.work||p.memory.work.kind!=='daily'||access.ids.includes('A04'));
export function choosePoint(points:Point[],id:unknown,version:unknown){
  if(!validId(id)||!validId(version))return expired();
  const p=points.find(v=>v.id===id&&v.version===version);
  if(!p)return expired();
  return p;
}

// Only server-validated selectors and fixed captions. Never store model text, ERP rows,
// files, contact details, receipts, or an authorization / approval token in a checkpoint.
export function checkpoint(scope:string,now:number,memory:Memory,decision:Omit<Decision,'memory'>,parent?:string):Point|undefined{
  const op=toolFor(memory.task).operation;
  if(!memory.scope&&!memory.work&&op!=='prepare'&&op!=='analysis')return undefined;
  const state=memory.gap?'waiting':op==='prepare'&&!memory.work?'review':'planned';
  return {id:randomUUID(),version:randomUUID(),scope,created:now,expires:now+keepTime,memory,
    ...(parent?{parent}:{}),state,steps:decision.steps.map(s=>s.id)};
}

const team=(t:string)=>t==='all'?'전체 팀':!t||t==='?'?'팀 확인':t;
export function pointLabel(point:Point){
  const {scope:s,work:w,excel}=point.memory;
  if(s)return [s.month||'월 확인',s.area==='internal'?'내부지원':'외부지원',s.flow==='out'?'나간 곳':s.flow==='in'?'받은 곳':'방향 확인',
    s.team==='전체'?'전체 팀':s.team,s.sites.length?s.sites.join('·'):'전체 현장',excel?'엑셀':'화면 조회'].join(' · ');
  if(w?.kind==='daily')return [w.day||'일자 확인',team(w.team),w.notice?'안내문 작성':'누락 조회'].join(' · ');
  if(w?.kind==='settlement')return [w.month||'월 확인',team(w.team),'근거 대조'].join(' · ');
  if(w?.kind==='balance')return [w.base||'저장일 확인',w.asOf||'기준일 확인',w.partner==='all'?'전체 거래처':w.partner||'거래처 확인'].join(' · ');
  if(w?.kind==='transfer')return [w.day||'적용일 확인',catalog.filter(x=>w.ids.includes(x.id)).map(x=>'attention'in x?'예비카드':labels[x.kind]).join('·')||'대상 확인','변경안만 조회'].join(' · ');
  if(point.comparison)return point.memory.task==='A19'?point.comparison.month+' · 카드 원장 다시 대조':'선택한 두 버전 다시 비교';
  if(point.analysis){
    const a=point.analysis;
    return a.range.startDate+' ~ '+a.range.endDate+' · '+(a.filters.length?'지정 조건 '+a.filters.length+'개':'전체 범위')+
      (point.steps.includes('excel')?' · 엑셀':'')+(point.steps.includes('pdf')?' · PDF':'');
  }
  return toolFor(point.memory.task).operation==='prepare'?'새 검토 화면 · 첨부와 승인 제외':'분석 조건 확인 필요';
}
export const describePoint=(p:Point)=>({
  id:p.id,version:p.version,created:p.created,expires:p.expires,state:p.state,task:p.memory.task,
  title:tasks[p.memory.task][1],detail:pointLabel(p),...(p.parent?{parent:p.parent}:{}),
  mode:p.comparison?'comparison':p.memory.gap?'question':p.memory.scope||p.memory.work?'read':p.analysis?'analysis':
    toolFor(p.memory.task).operation==='prepare'?'review':'question'
});

export function restoration(p:Point){
  const {task,gap}=p.memory;
  const [feature,title]=tasks[task];
  const steps=p.steps.map(id=>({id,label:names[id]}));
  const base={task,feature,title,steps,model:'이전 대화',follow:false};
  const op=toolFor(task).operation;
  if(gap||(!p.analysis&&op==='analysis'&&!p.memory.work)){
    const message=gap==='month'?'조회할 월을 알려주세요.':gap==='team'?'조회할 팀을 알려주세요.':gap==='site'?'조회할 현장을 알려주세요.':
      gap==='direction'?'지원 나간 곳인가요, 지원 받은 곳인가요?':p.memory.work?.kind==='daily'?'누락을 확인할 날짜와 팀을 알려주세요.':
      p.memory.work?.kind==='settlement'?'정산 월과 팀을 알려주세요.':p.memory.work?.kind==='balance'?'저장본 날짜와 기준일, 거래처를 확인해 주세요.':
      p.memory.work?.kind==='transfer'?'청구 대상과 적용일, 기존 팀과 새 팀을 알려주세요.':'이전에 확정하지 못한 조건을 다시 입력해 주세요.';
    return {...base,status:'clarify' as const,message};
  }
  if(p.analysis)return {...base,status:'ready' as const,operation:'analysis' as const,resumedAnalysis:p.analysis,message:'저장한 분석 조건으로 원장을 다시 읽습니다.'};
  if(p.memory.scope||p.memory.work)return {...base,status:'ready' as const,operation:p.memory.scope?'report' as const:'lookup' as const,message:'현재 원장에서 다시 조회합니다.'};
  if(op!=='prepare')return expired();
  return {...base,status:'review' as const,operation:'prepare' as const,message:'검토 화면을 열었습니다. 첨부와 승인 내용을 다시 확인해 주세요.',
    ...(feature==='receipt'||feature==='worker'?{intake:feature}:{inlineTool:true})};
}
