import { active, choices, Data, dateOf, need, Source, text } from './common';
import { Kind } from './routing';
import { partners } from './billing';
import { editableReport } from './schedule';
import { reviewPackages } from './documents';

export async function options(src:Source,kind:Kind,d:Data) {
  const list=async(name:string,fields:string[]=[],current=false)=>(await src.list(name,[],
    ['name','isActive','status','deletedAt',...fields],10000)).filter(r=>current?active(r):!r.deletedAt);
  const teams=async()=>choices(await list('teams'));
  const sites=async()=>choices(await list('sites'));
  const company=async()=>choices(await list('companies'));
  switch(kind){
    case 'receivable': return {partner:await partners(src,text(d.tenant))};
    case 'lodging': {
      const items=await teams();
      return {room:choices(await list('accommodations')),oldTeam:items,newTeam:items};
    }
    case 'cardCheck': {
      const cards=await list('cards',['companyId','last4']);
      return {company:await company(),card:cards.filter(c=>c.companyId&&!/\d{12}/.test(c.id.replace(/\D/g,''))).map((r,i)=>({
        id:r.id,group:r.companyId,label:'카드 '+(i+1)+' · •••• '+(text(r.last4).replace(/\D/g,'').slice(-4)||'끝자리 미등록')
      }))};
    }
    case 'material':return {site:choices(await list('sites',[],true)),product:choices(await list('materials',['itemName','spec','unit'],true),
      r=>[r.itemName||r.name,r.spec,r.unit].filter(Boolean).join(' · '))};
    case 'dispatch':return {site:await sites(),support:await teams()};
    case 'dailyEdit': {
      const reports=await src.list('daily_reports',[['date','==',dateOf(d.date)]],['teamName','siteName','deletedAt','status']);
      return {report:choices(reports.filter(r=>!r.deletedAt),r=>[r.siteName,r.teamName,r.status,r.id].filter(Boolean).join(' · '))};
    }
    case 'estimateDiff':{
      const entries=await list('estimates',['documentType','title','projectName','estimateNo','issueDate']);
      return {estimate:choices(entries.filter(r=>!r.documentType||r.documentType==='estimate'),
        r=>[r.title||r.projectName,r.estimateNo,r.issueDate,r.id].filter(Boolean).join(' · '))};
    }
    case 'planReview':return {site:await sites(),plan:(await list('constructionPlans',['title','siteId']))
      .filter(p=>p.siteId).map(p=>({id:p.id,label:(p.title||p.id)+' · '+p.id,group:p.siteId}))};
    case 'wageSource':
    case 'declaration':return {worker:choices(await list('workers',['teamName']),r=>[r.name,r.teamName,r.id].filter(Boolean).join(' · ')),
      ...(kind==='declaration'?{team:await teams()}:{company:await company()})};
  }
}

export async function details(src:Source,kind:Kind,d:Data){
  if(kind==='estimateDiff'){
    const e=await src.get('estimates',d.estimate);
    need(!e.documentType||e.documentType==='estimate','견적서만 선택해 주세요.');
    const saved=await src.list('estimates/'+e.id+'/versions',[],['revision','deletedAt']);
    const items=[{id:'current',label:'현재 저장본'},...choices(saved.filter(r=>!r.deletedAt&&r.id!=='current'))];
    return {base:items,snapshot:items};
  }
  if(kind==='planReview'){
    const plan=await src.get('constructionPlans',d.plan);
    need(plan.siteId===d.site,'현장을 확인해 주세요.');
    return {package:await reviewPackages(src,plan)};
  }
  need(kind==='dailyEdit','상세 조회를 지원하지 않습니다.');
  const {report,workers,version}=await editableReport(src,d.report);
  need(report.date===dateOf(d.date),'일보 일자가 일치하지 않습니다.');
  return {version,index:workers.map((w,i)=>({id:String(i),label:(i+1)+'. '+(text(w.name)||text(w.workerName)||text(w.workerId))+
    ' · '+(w.manDay??'미입력')+'공수 · '+(w.unitPrice??'미입력')+'원'}))};
}
