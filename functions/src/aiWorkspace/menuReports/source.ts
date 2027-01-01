import * as admin from 'firebase-admin';
import {validDate,catalog as assets} from '../billingTransfer/model';
import {owner,read} from '../billingTransfer/store';
import {context} from '../monthlySupport/access';
import {criteria,Direction,teams as supportTeams,sites as supportSites} from '../monthlySupport/ledger';
import {supportPreview} from '../monthlySupport/preview';
import {practice as slipPractice} from '../materialSlips/samples';
import {labName as payrollPractice} from '../payrollClose/store';
import {ReportKey,person,practice,documents,documentId,library} from './catalog';
import {columns,table,check,number,text,Line,dayAt} from './table';
import {hash} from '../routines/storage';
import {accepts,identityGuard,checkCoverage,Range} from '../agentLoop/range';

// Only the separate billing-transfer lab uses BT-T* ids. This explicit fixture
// crosswalk is confined to that lab. Unknown keys must not match by name.
const billingLabTeams=new Map([['BT-T1','t1'],['BT-T2','t2'],['BT-T3','t3']]);

type Data=FirebaseFirestore.DocumentData;
type Doc=FirebaseFirestore.DocumentSnapshot;
const db=()=>admin.firestore();
export const version=(d:Doc)=>[d.ref.path,d.updateTime?.seconds,d.updateTime?.nanoseconds];
const active=(v:Data)=>v&&!v.deletedAt&&!v.isDeleted&&v.status!=='cancelled'&&v.status!=='deleted';
const labor=(value:number)=>Math.round(value*1000)/1000;

export function documentRow(d:Data,id:string){
  check(d.practice===practice&&d.companyId==='home'&&validDate(d.issueDate)&&
    ['draft','approved','sent','rejected'].includes(d.status)&&['estimate','transaction'].includes(d.documentType)&&
    ['standard','detailed'].includes(d.templateType)&&!d.discount&&!d.optionalSubtotal&&d.estimateMode==='standard'&&
    Array.isArray(d.items)&&d.items.length>0&&d.items.length<=60);
  const parts=d.items.map((x:Data)=>{
    const qty=number(x.quantity),price=number(x.finalUnitPrice),amount=number(x.amount);
    check(!x.isOptional&&qty>0&&price===x.unitPrice&&amount===Math.round(qty*price));
    // The standard transaction editor reads category. Its native XLSX prefers section.
    const category=x.category&&x.category!=='일반'?text(x.category):'';
    const label=text(x.label||category);
    const name=d.documentType==='transaction'?category||label:
      category&&category!==label?text(category+' · '+label):label;
    return [name,text(x.unit),qty,price,amount];
  });
  check(number(d.subtotal)===parts.reduce((n:number,p:any[])=>n+p[4],0)&&
    number(d.total)===d.subtotal+number(d.tax)&&d.includeVat===true&&d.vatRate===10&&d.tax===Math.round(d.subtotal/10));
  const status:Record<string,string>={draft:'초안',approved:'승인',sent:'발송',rejected:'반려'};
  return {id,parts,cells:[d.issueDate,text(d.estimateNo),text(d.projectName||d.title),text(d.clientCompany),status[d.status],d.subtotal,d.tax,d.total]};
}

export async function readSource(tx:FirebaseFirestore.Transaction,uid:string,key:ReportKey,month:string,now:number,cross?:{team:string;site:string},range?:Range){
  const versions:unknown[]=[];
  const start=range?.from||month+'-01',end=range?.to||month+'-31';
  const inPeriod=(date:unknown)=>typeof date==='string'&&date>=start&&date<=end;
  const load=async(name:string,fields:string[],scope:'demo'|'day'|'material'='demo')=>{
    const ref=db().collection(name);
    let q:FirebaseFirestore.Query=scope==='day'?ref.where('date','>=',start).where('date','<=',end):
      ref.where('practice','in',scope==='material'?[practice,slipPractice]:[practice]);
    const snapshot=await tx.get(q.select(...new Set([...fields,'practice','companyId','isDeleted','deletedAt','status'])).limit(501));
    check(snapshot.size<=500,'한 번에 원본 500건까지 조회합니다. 원본 화면에서 범위를 좁혀 주세요.');
    versions.push(...snapshot.docs.map(version));
    return snapshot.docs.filter(d=>{
      const r=d.data();
      if(!active(r))return false;
      if(scope!=='day')return r.companyId==='home';
      // Payroll-close exercises share this collection but have no job site.
      // Don't count them as site attendance or drop incomplete real attendance rows silently.
      if(name==='daily_reports'&&r.practice===payrollPractice)return false;
      return r.companyId==='home'||(!r.companyId&&(name==='daily_reports'?/^(r[123]|lab20\d\d-\d\d-\d\d)$/.test(d.id):d.id===r.date));
    }).map(d=>({id:d.id,data:d.data()}));
  };
  const rows:Line[]=[];
  const teams=new Set<string>(),sites=new Set<string>();
  const daily=['daily','site','team'].includes(key);
  const allowTeam=identityGuard([cross?.team||'',...range?.teams||[],...range?.omitTeams||[]],range?.teamPins);
  const allowSite=identityGuard([cross?.site||'',...range?.sites||[],...range?.omitSites||[]],range?.sitePins);
  const done=(data:ReturnType<typeof table>)=>{
    if(range&&!daily){
      data.rows=data.rows.filter(r=>{
        if(r.team)teams.add(r.team);
        if(r.site)sites.add(r.site);
        return accepts(range,r.team,r.site)&&(!range.item||key==='card'&&String(r.cells[2]).includes(range.item));
      });
    }
    checkCoverage(range,teams,sites);
    return {...data,revision:hash(versions)};
  };
  if(['daily','site','team'].includes(key)){
    const docs=await load('daily_reports',['date','siteId','siteName','teamId','teamName','workers'],'day');
    const matched=new Set<string>();
    const groups=new Map<string,{title:string;reports:Set<string>;people:Set<string>;units:number}>();
    for(const {data:d,id} of docs){
      if(d.status!=='confirmed')continue;
      check(validDate(d.date)&&Array.isArray(d.workers)&&d.workers.length<=500);
      const site=text(d.siteName);
      for(const [i,w] of d.workers.entries()){
        if(!active(w))continue;
        const team=text(w.teamName||(!w.teamId||w.teamId===d.teamId?d.teamName:w.teamId==='t1'?'1팀':w.teamId==='t2'?'2팀':''));
        const units=number(w.manDay),worker=text(w.workerId);
        const okTeam=allowTeam(team,w.teamId||d.teamId),okSite=allowSite(site,d.siteId);
        if(!okTeam||!okSite)continue;
        teams.add(team);sites.add(site);
        if(!accepts(range,team,site)||cross?.team&&cross.team!==team||cross?.site&&cross.site!==site)continue;
        matched.add('team/'+(w.teamId||d.teamId));matched.add('site/'+d.siteId);
        if(key==='daily'){
          rows.push({id:id+'-'+i,team,site,cells:[d.date,site,team,text(w.name),units]});
        }else{
          // Filter before grouping so one team's site totals (or vice versa)
          // are calculated from the same worker rows as the other report.
          if(key==='site'&&cross?.team&&team!==cross.team||key==='team'&&cross?.site&&site!==cross.site)continue;
          const group=key==='team'?text(w.teamId||d.teamId):text(d.siteId);
          const label=key==='team'?team:site;
          const g=groups.get(group)||{title:label,reports:new Set<string>(),people:new Set<string>(),units:0};
          check(g.title===label);
          g.reports.add(id);g.people.add(worker);g.units+=units;
          groups.set(group,g);
        }
      }
    }
    check(!range?.teamPins?.some(p=>!matched.has('team/'+p.id))&&!range?.sitePins?.some(p=>!matched.has('site/'+p.id)),
      '선택한 원본 중 해당 기간과 필터에 맞는 일보가 없는 행이 있습니다.');
    for(const [id,g] of groups)rows.push({id,...(key==='site'&&cross?.team?{team:cross.team}:{}),
      ...(key==='team'&&cross?.site?{site:cross.site}:{}),[key]:g.title,cells:[g.title,g.reports.size,g.people.size,labor(g.units)]});
    return done(key==='daily'?table('확정 일보의 작업자별 기록입니다. 미확정·취소 자료와 급여 마감용 모의 일보는 제외합니다.',
      columns('일자','현장','소속팀','작업자','공수|공수'),rows):
      table('확정 일보 기준입니다. 급여 마감용 모의 일보는 제외하고 그룹 안에서 작업자 ID로 실인원을 셉니다.',
        columns(key==='team'?'팀':'현장','일보 수','실인원','공수|공수'),rows));
  }
  if(key==='calendar'){
    const docs=await load('schedule_confirmation_boards',['date','assignments'],'day');
    for(const {id,data:d} of docs){
      if(d.status!=='confirmed')continue;
      check(validDate(d.date)&&Array.isArray(d.assignments));
      d.assignments.forEach((a:Data,i:number)=>{
        if(!active(a))return;
        const site=text(a.siteName),team=text(a.teamName);
        allowTeam(team,a.teamId);allowSite(site,a.siteId);
        const names=(a.supportTeams||[]).map((t:Data)=>text(t.name));
        rows.push({id:id+'-'+i,site,team,cells:[d.date,site,team,names.join(', ')||(a.supportTeamIds?.length?'원본 확인':'없음')]});
      });
    }
    return done(table('일정 확정판의 현장·팀별 배정입니다. 같은 지원팀도 현장별로 따로 표시합니다.',columns('일자','현장','배정팀','지원팀'),rows));
  }
  if(['external','incoming','internalOut','internalIn'].includes(key)){
    for(const t of supportTeams)allowTeam(t.name,t.id);
    for(const s of supportSites)allowSite(s.name,s.id);
    const a=await context(tx,uid,now);
    const data=supportPreview(a,criteria({month,team:'all',sites:[],accounts:false,direction:key as Direction},a.months));
    versions.push(data.proof);
    for(const sheet of data.sheets)for(const r of sheet.rows){
      const team=key==='external'||key==='internalOut'?r.teamName:r.target;
      rows.push({id:r.id,site:sheet.name,team,cells:[r.date,sheet.name,r.teamName,r.target,r.workerName,r.manDay,r.billingAmount,r.expense,r.billingAmount+r.expense]});
    }
    rows.sort((a,b)=>(a.team||'').localeCompare(b.team||'','ko',{numeric:true})||String(a.cells[0]).localeCompare(String(b.cells[0])));
    return done(table('월별 지원 원장의 한 방향만 집계합니다. 전체 금액은 노무비와 경비를 합한 값입니다.',
      columns('일자','현장','보낸 팀','받은 팀','작업자','공수|공수','노무비|원','경비|원','합계|원'),rows));
  }
  if(['room','card','vehicle'].includes(key)){
    const access=await owner(tx,uid);
    const found=await read(access,assets.filter(a=>a.kind===key).map(a=>a.id));
    versions.push(found.version);
    for(const a of found.assets)for(const b of a.bills){
      if(b.yearMonth!==month||b.cancelledAt||['CANCELLED','CANCELED'].includes(b.status))continue;
      const team=access.ctx.teams.find(t=>t.id===b.teamId)?.name;
      check(team&&b.issuedToType==='team'&&['DRAFT','CONFIRMED'].includes(b.status));
      const lines=b.lineItems.filter(x=>!x.cancelled);
      check(lines.reduce((n,x)=>n+number(x.amount),0)===b.totalAmount,'청구서 합계와 세부 항목이 다릅니다. 원본에서 대조하세요.');
      const teamId=billingLabTeams.get(b.teamId);
      allowTeam(team!,b.teamId);
      if(cross)check(teamId,'실습용 청구팀의 일보 연결 정보를 확인해 주세요.');
      for(const line of lines)rows.push({id:b.id+'_'+line.id,team,...(cross?{teamId}:{}),cells:[a.name,team,text(line.label),
        b.status==='CONFIRMED'?'확정':'초안',line.sourceStartDate||'일자 확인 필요',line.amount]});
    }
    return done(table('해당 월 청구서의 팀 기준으로 초안과 확정을 함께 표시합니다. 취소 항목은 제외합니다.',
      columns('대상','청구팀','항목','상태','적용일','청구액|원'),rows));
  }
  if(person(key)){
    const docs=await load('workers',['name','teamName','joinDate','retirementDate','isActive']);
    const today=dayAt(now);
    for(const {data:d,id} of docs){
      const retired=d.status==='퇴사'&&d.isActive===false&&validDate(d.retirementDate)&&d.retirementDate<=today;
      const current=d.status==='재직'&&d.isActive===true&&!d.retirementDate;
      if(!(key==='retired'?retired:current))continue;
      const end=retired?d.retirementDate:today;
      check(validDate(d.joinDate)&&d.joinDate<=end);
      rows.push({id,team:text(d.teamName),cells:[text(d.name),text(d.teamName),d.joinDate,end,retired?'해촉':'재직']});
    }
    return done(table('소속과 재직 기간이 확인된 가상 작업자입니다. 한 명을 직접 선택하면 제출 효력이 없는 PDF를 만듭니다.',
      columns('성명','소속팀','입사일',key==='retired'?'해촉일':'기준일','상태'),rows));
  }
  if(documents(key)){
    const docs=await load('estimates',['issueDate','estimateNo','title','projectName','clientCompany','subtotal','tax','total','items','documentType','templateType',
      'estimateMode','discount','optionalSubtotal','vatRate','includeVat']);
    for(const {data:d,id} of docs){
      if(!inPeriod(d.issueDate)||(key==='transaction'?d.documentType!=='transaction':
        d.documentType!=='estimate'||d.templateType!==(key==='detail'?'detailed':'standard')))continue;
      const line:Line=documentRow(d,id);
      if(key!=='transaction'){
        const existing=await tx.get(db().doc('estimates/'+documentId(id)));
        versions.push(version(existing));line.created=existing.exists;
      }
      rows.push(line);
    }
    return done(table('가상 문서의 저장된 공급가액·세액·합계를 품목과 대조했습니다. 행을 선택하면 품목을 확인할 수 있습니다.',
      columns('일자','번호','공사명','거래처','상태','공급가액|원','세액|원','합계|원'),rows));
  }
  if(key==='directory'){
    const schema=library.find((d):d is Extract<typeof library[number],{key:'directory'}>=>d.key==='directory')!.editor;
    const snapshot=await tx.get(db().collection(schema.collection).select(schema.props.현장명,'status','companyId','isDeleted','deletedAt').limit(501));
    check(snapshot.size<=500);
    for(const doc of snapshot.docs){
      const value=doc.data();
      if(!active(value)||value.companyId&&value.companyId!=='home'||!value.companyId&&!/^s[123]$/.test(doc.id)&&!/^가상/.test(value.name))continue;
      versions.push(version(doc));
      rows.push({id:doc.id,cells:[text(value.name),value.status==='completed'?'종료':value.status==='active'?'진행':'상태 확인']});
    }
    return done(table('가상 현장 등록 원본 기준입니다. 주소와 담당자 정보는 포함하지 않습니다.',columns(...schema.columns),rows));
  }
  if(key==='materials'){
    const schema=library.find((d):d is Extract<typeof library[number],{key:'materials'}>=>d.key==='materials')!.editor;
    for(const {id,data:d} of await load(schema.collection,[...Object.values(schema.props),'isActive'],'material')){
      if(d.isActive!==false)rows.push({id,cells:[text(d.itemName),text(d.spec),text(d.unit),text(d.category)]});
    }
    return done(table('활성 상태인 가상 자재의 규격과 단위입니다.',columns(...schema.columns),rows));
  }
  for(const [kind,collection] of [['inbound','materialInbounds'],['outbound','materialOutbounds']]){
    if(key!==kind&&key!=='trades')continue;
    const docs=await load(collection,['itemName','spec','quantity','unit','unitPrice','siteName','transactionDate','amount'],'material');
    for(const {id,data:d} of docs){
      if(!inPeriod(d.transactionDate))continue;
      check(validDate(d.transactionDate)&&number(d.amount)===Math.round(number(d.quantity)*number(d.unitPrice)));
      const site=text(d.siteName);
      rows.push({id:kind+'-'+id,site,cells:[d.transactionDate,kind==='inbound'?'입고':'출고',site,text(d.itemName),text(d.unit),d.quantity,d.unitPrice,
        kind==='inbound'?d.amount:0,kind==='outbound'?d.amount:0]});
    }
  }
  return done(table('입고액과 출고액을 각각 표시합니다. 단위가 다른 자재의 수량은 합산하지 않습니다.',
    columns('일자','구분','현장','품명','단위','수량','단가','입고액|원','출고액|원'),rows));
}
