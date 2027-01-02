import {active,arr,dailyRows,dateOf,group,masked,identifySite,num,plus,round,siteName,sub,sum,table,txt,within} from './common.mjs';
import {ledgers} from './catalog.mjs';
import {inventory,late} from './inventory.mjs';
import {teamBillCheck} from './portfolio.mjs';
import {extraWork,stepSpec} from './planner.mjs';

const money=(rows,field)=>sum(rows.map(r=>r[field]));
const validDoc=x=>x&&active(x);
const single=a=>a.length===1?a[0]:null;
function wages(d){
  const labor=dailyRows(d).map(r=>({...r,kind:'day',workerId:r.worker,teamId:r.team}));
  const paid=d.payroll.filter(active).flatMap(p=>arr(p.rows).filter(r=>r.isValid!==false).map(r=>({...r,kind:'pay',
    teamId:r.teamId||p.teamId,teamName:r.teamName||p.teamName})));
  const items=[...paid,...labor,...d.advances.filter(active).map(r=>({...r,kind:'advance'}))];
  let orphan=0;
  return table('팀|대상|일보 공수|급여 공수|차이|가불 공제(원)|급여 총액(원)|급여 공제(원)|실지급(원)|검토',
    group(items,r=>r.teamId&&r.workerId?JSON.stringify([r.teamId,r.workerId]):'missing'+(++orphan)).map(([,v],i)=>{
      const list=k=>v.filter(x=>x.kind===k);
      const days=list('day'),salaries=list('pay'),advances=list('advance');
      const salary=single(salaries),a=single(advances),r=v[0];
      const units=money(days,'unit'),count=num(salary?.totalManDay);
      const gross=num(salary?.grossAmount??salary?.paymentSnapshot?.grossAmount),deduct=num(salary?.totalDeduction);
      const paid=num(salary?.netAmount),advance=num(a?.totalDeduction);
      const issues=[(!r.teamId||!r.workerId)&&'연결 키 없음',salaries.length>1&&'복수 급여',advances.length>1&&'복수 가불',
        (units==null||count==null)?'공수 미확인':count!==units&&'공수 차이',advance==null?'가불 미확인':deduct!=null&&advance>deduct&&'가불이 총공제 초과',
        [gross,paid,deduct].includes(null)?'지급액 미확인':sub(gross,deduct)!==paid&&'지급 산식 검토'].filter(Boolean);
      return [r.teamName,masked(r.workerName||r.name)+' · '+(i+1),units,count,sub(count,units),advance,gross,deduct,paid,issues.join(' · ')||'대조 완료'];
    }),'같은 팀과 작업자 ID만 연결했습니다. 가불은 총공제에 포함될 수 있어 다시 차감하지 않습니다. 세금 등 별도 공제는 급여 원본을 확인하세요.');
}
// Match stable IDs first. Name-only documents may suggest a link, never resolve
// an ambiguous name, or merge separate sites into a single profit figure.
function bySite(groups,render){
  const rows=Object.entries(groups).flatMap(([kind,items])=>items.filter(validDoc).map(item=>({kind,item})));
  const identify=identifySite(rows.map(x=>x.item));
  return group(rows,x=>identify(x.item)).map(([key,items])=>{
    const list=k=>items.filter(x=>x.kind===k).map(x=>x.item);
    const site=siteName(items.find(x=>siteName(x.item))?.item||{});
    const state=key.startsWith('unknown:')?'현장 식별 보류':items.every(x=>x.item.siteId)?'현장 ID 기준':'현장명 대조 후보';
    return render(site,list,state);
  });
}
const handlers={
  wages,billCheck:teamBillCheck,
  expenseCopies(d){
    const items=d.expenses.filter(r=>active(r)&&r.id);
    const pairs=group(items,r=>{
      const team=r.chargeToTeamId||r.payerTeamId||r.teamId;
      if(r.sourceRequestId)return JSON.stringify(['request',r.sourceRequestId]);
      if(!team||!r.date||num(r.amount)==null||!r.category||!r.siteId)return 'skip';
      return JSON.stringify([team,r.date,num(r.amount),r.category,r.siteId]);
    }).filter(([k,v])=>k!=='skip'&&v.length>1);
    return table('일자|팀|현장|분류|문서 수|검토',pairs.map(([,v])=>{
      const r=v[0];
      return [r.date,r.chargeToTeamName||r.payerTeamName||r.teamName,siteName(r),r.category,v.length,
        r.sourceRequestId?'같은 신청에 복수 청구 후보':'동일 팀·일자·현장·분류·금액 후보'];
    }),'동일한 원본 신청 또는 여러 조건의 일치 여부를 비교합니다. 증빙 확인 전까지 차감하지 않습니다.');
  },
  overlap(d){
    const rows=dailyRows(d);
    return table('일자|대상|일보 행|현장 수|공수 합|검토',
      group(rows.filter(r=>r.worker&&r.day),r=>JSON.stringify([r.day,r.worker])).filter(([,v])=>v.length>1)
        .map(([,v],i)=>[v[0].day,masked(v[0].name)+' · '+(i+1),v.length,new Set(v.map(x=>x.site).filter(Boolean)).size,money(v,'unit'),'복수 출역 후보']),
      '같은 날 여러 건은 분할 근무일 수 있습니다. 날짜나 작업자 ID 미등록 '+rows.filter(r=>!r.worker||!r.day).length+'행은 제외했습니다.');
  },
  unclosed(d){
    return table('일자|현장|담당 팀|상태',d.daily.filter(r=>active(r)&&!['확정','confirmed'].includes(r.status))
      .map(r=>[r.date,r.siteName,r.responsibleTeamName||r.teamName,r.status||'상태 미확인']),'확정 표시가 없는 일보입니다.');
  },
  inventory,late,
  documents(d,c,file){
    const checks=new Map(group(arr(file?.rows).filter(x=>txt(x['작업자ID'])),x=>txt(x['작업자ID'])));
    return table('팀|대상|신분증|통장 사본|근로계약서|검토',d.workers.filter(r=>active(r)&&!r.retiredAt).map((r,i)=>{
      const a=r.fileNameSaved||r.idCardPhotoId,b=r.bankPhotoId||r.directPayBankPhotoId;
      const match=checks.get(r.id)||[];
      const contract=!file?'미첨부':match.length>1?'복수 원본 확인 필요':!match.length?'미연결':
        ['등록','미등록','체결','미체결'].includes(match[0]['근로계약서'])?match[0]['근로계약서']:'상태 미확인';
      return [r.teamName,masked(r.name||r.workerName)+' · '+(i+1),a?'등록':'미확인',b?'등록':'미확인',contract,
        a&&b&&['등록','체결'].includes(contract)?'등록 확인':'서류 확인 필요'];
    }),'파일 등록 여부만 봅니다. 계약서는 첨부한 확인표를 작업자 ID로만 대조합니다. 신청자 이름으로 계정을 연결하지 않습니다.');
  },
  siteMargin(d){
    const applicable=d.expenses.filter(r=>active(r)&&['settled','charged','paid','approved','지급','승인'].includes(r.status));
    return table('현장|매출(원)|일보 노무비(원)|청구 경비(원)|잔액(원)|잔액률(%)|근거',
      bySite({sales:d.income.filter(r=>r.transactionType==='매출'),labor:dailyRows(d).map(r=>({...r,siteId:r.site})),expense:applicable},
        (site,list,state)=>{
          const a=money(list('sales'),'totalAmount'),b=money(list('labor'),'amount'),c=money(list('expense'),'amount');
          const balance=sub(sub(a,b),c);
          return [site,a,b,c,balance,balance!=null&&a>0?round(100*balance/a):null,state+(balance==null?' · 미연결':'')];
        }),'매출에서 일보 노무비와 청구·정산 경비만 차감한 참고 잔액입니다. 미연결 원장은 0원으로 간주하지 않습니다. 세금·기타 비용과 현장명 후보를 확인하세요.');
  },
  chain(d){
    return table('현장|견적서|거래명세서|기성|매출|견적액|거래액|청구 매출|근거',
      bySite({quote:d.estimates.filter(r=>r.documentType!=='transaction'),tx:d.estimates.filter(r=>r.documentType==='transaction'),
        claim:d.progress,sales:d.income.filter(r=>r.transactionType==='매출')},(site,list,state)=>{
        const a=list('quote'),b=list('tx'),c=list('claim'),e=list('sales');
        return [site,a.length,b.length,c.length,e.length,money(a,'total'),money(b,'total'),money(e,'totalAmount'),
          state+([a,b,c,e].some(x=>!x.length)?' · 미연결':'')];
      }),'월·현장별 문서 수와 각 문서의 합계입니다. 복수 견적에 개정본이 있을 수 있습니다. 개별 증빙의 대응이나 미수금을 확정하지 않습니다.');
  }
};
const always=['S053','S033','S029','S091','S008','overlap','unclosed','late'];
function issue(code,r){
  if(always.includes(code))return true;
  if(code==='S005')return ['기한 지남','오늘','기한 없음'].includes(r[4]);
  if(code==='S013')return r[4]!==0;
  if(code==='S046')return r[3]!==0;
  if(code==='S037')return r[7]!=='출고 없음'&&r[7]!==0;
  if(code==='S040')return r[4]!==r[6];
  return r.some(x=>typeof x==='string'&&/미확인|미확정|차이|미연결|확인 필요|보류|후보|검토|복수|초과|미승인/.test(x));
}
export function linkReports(job,data,access,spec,analyze,file){
  if(file&&job.flow==='stock'&&!['현장ID 자재ID 단위 기초수량 실사수량','출고ID 반납기한'].some(set=>set.split(' ').every(k=>file.headers.includes(k))))throw Error('inventory');
  const d={...data};
  const notes=[];
  if(d.estimates){
    const missing=d.estimates.filter(x=>!dateOf(x.issueDate)).length;
    if(missing)notes.push('발행일 미등록 '+missing+'건 제외');
    d.estimates=d.estimates.filter(x=>within(dateOf(x.issueDate),job));
  }
  if(job.flow==='brief'){
    if(d.daily)d.daily=d.daily.filter(x=>x.date===plus(job.day,-1));
    notes.push('내 미결·승인, 어제 일보, 내일 배치와 이번 달 경비·출고·청구 중 조회 가능한 항목만 표시');
  }
  const meta={from:job.from,to:job.to,draft:false,missing:[],controls:[]};
  const sections=spec.order.map(code=>{
    const source=stepSpec(code);
    const scope=code==='S013'?{from:plus(job.day,1),to:plus(job.day,1)}:
      job.flow==='brief'&&source.sources.includes('daily')?{from:plus(job.day,-1),to:plus(job.day,-1)}:{from:job.from,to:job.to};
    const part=Object.hasOwn(extraWork,code)?handlers[code](d,job,file):
      analyze({...scope,id:code,day:job.day,narrow:false},d,access);
    if(code==='documents'&&file&&!['작업자ID','근로계약서'].every(k=>file.headers.includes(k)))throw Error('contract');
    const count=part.rows.filter(row=>issue(code,row)).length;
    const rows=job.issues?part.rows.filter(row=>issue(code,row)):part.rows;
    const emptySources=source.sources.filter(k=>!d[k].length).map(k=>ledgers[k].name);
    if(['inventory','late'].includes(code)&&file)part.sources=[...source.sources.map(k=>ledgers[k].name),'선택한 실사·반납 확인표'];
    if(code==='documents'&&file)part.sources=['작업자','선택한 계약 확인표'];
    const sourceStatus=!emptySources.length?'':emptySources.length===source.sources.length&&!part.rows.length?'원장 0건':'일부 자료 없음';
    const sourceCounts=source.sources.map(k=>ledgers[k].name+' '+d[k].length+'건').join(' · ');
    const detail=sourceStatus?sourceCounts:!rows.length?'해당 조건 결과 없음':'';
    if(!rows.length){
      if(sourceStatus)part.emptyMessage=sourceStatus+' · '+sourceCounts;
      else if(job.issues&&part.rows.length)part.emptyMessage='검토 후보에 해당하는 행이 없습니다.';
      else if(!part.emptyMessage)part.emptyMessage='조건에 해당하는 항목이 없습니다.';
    }
    const note=[part.note,detail,job.issues?'검토 후보만 표시':''].filter(Boolean).join(' ');
    return {...meta,...part,...scope,code,rows,note,count,emptySources,sourceStatus,sourceCounts,controls:[],title:source.label,sources: part.sources||source.sources.map(k=>ledgers[k].name)};
  });
  if(sections.reduce((n,p)=>n+p.rows.length,0)>20000)throw Error('limit');
  if(job.focus)return sections.find(x=>x.code===job.focus);
  const rows=sections.map(s=>[s.title,s.rows.length,s.count,s.sourceStatus||(s.count?'검토 후보':s.review?'확인 필요':s.rows.length?'조회 완료':'조건 결과 없음'),
    s.sourceStatus?s.sourceCounts:s.summary||s.note||'상세표 참조']);
  return {...meta,...table('점검 항목|결과 행|검토 후보|상태|확인 사항',rows,
    [...notes,job.issues?'검토 후보만 표시합니다':'','항목별 집계 기준이 다릅니다. 검토 후보는 중복될 수 있으며 오류로 확정되지 않았습니다.'].filter(Boolean).join('. ')),
    title:spec.label,sources:[...new Set(sections.flatMap(s=>s.sources))],sections,separateCounts:true};
}
