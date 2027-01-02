import {active,arr,dailyRows,group,masterLookup,identifySite,num,pending,siteName,sum,table,within} from './common.mjs';
import {ledgers} from './catalog.mjs';
import {resolveReportPayType} from '../../../src/utils/payType.ts';

// Only a separate evidence view may show a source breakdown when the original
// report has no result. It cannot fill a missing field, grant access or prove payment.
function advanceBasis(c){
  const worker=masterLookup(c.data.workers),team=masterLookup(c.data.teams);
  const rows=[];
  let incomplete=0;
  for(const r of dailyRows(c.data)){
    if(!r.worker||!r.team||!r.day||r.day<c.from||r.day>c.to||!(r.unit>0))continue;
    const person=worker(r.worker);
    const type=resolveReportPayType({salaryModel:r.payType},person);
    if(!type){incomplete++;continue;}
    const salary=type.replace(/\s+/g,'');
    const kind=/용역|인력|소개|agency/i.test(salary)?'용역팀':/일급|일당/.test(salary)?'일급제':'';
    if(!kind)continue;
    const groupTeam=team(r.team);
    const rate=r.price>0?r.price:num(person?.unitPrice);
    const amount=rate>0?rate*r.unit:r.amount>0?r.amount:null;
    rows.push({id:groupTeam?.id||r.team,name:groupTeam?.name||r.teamName,day:r.day,kind,unit:r.unit,amount});
  }
  if(!rows.length)return;
  return table('팀|급여 구분|'+(c.basisDaily?'일자|':'')+'출역 행|공수|노무액 근거(원)',
    group(rows,r=>JSON.stringify([r.id,r.kind,c.basisDaily?r.day:''])).map(([,v])=>
      [v[0].name,v[0].kind,...(c.basisDaily?[v[0].day]:[]),v.length,sum(v.map(r=>r.unit)),sum(v.map(r=>r.amount))]),
    '대납출력부의 일급제·용역팀 출역 근거입니다. 일보 단가, 작업자 단가, 일보 금액 순으로 계산합니다. 급여 구분 미확인 '+incomplete+
    '행은 제외했습니다. 대납 지급액과 증빙은 매입매출장부에서 별도로 확인해야 합니다.');
}
function internalBasis(c){
  const team=masterLookup(c.data.teams),company=masterLookup(c.data.companies);
  const lines=[];
  for(const r of dailyRows(c.data)){
    const a=team(r.team),b=team(r.target);
    if(!(r.unit>0)||!within(r.day,c)||!a?.id||!b?.id||a.id===b.id)continue;
    const owner=company(a.companyId);
    if(owner?.isMyCompany!==true||owner!==company(b.companyId))continue;
    lines.push({...r,a,b});
  }
  if(!lines.length)return;
  return table('소속 팀|담당 팀|'+(c.basisDaily?'일자|':'')+'출역 행|일보 공수',
    group(lines,r=>JSON.stringify([r.a.id,r.b.id,c.basisDaily?r.day:''])).map(([,v])=>
      [v[0].a.name,v[0].b.name,...(c.basisDaily?[v[0].day]:[]),v.length,sum(v.map(r=>r.unit))]),
    '소속과 담당 팀이 서로 다른 자사 일보를 한 번씩 집계했습니다. 두 팀의 확정 정산 내역이 필요하므로 상대팀 공수와 차액은 계산하지 않습니다.');
}
function siteBasis(c){
  const docs=c.data.estimates.filter(r=>active(r)&&siteName(r));
  if(!docs.length)return;
  const missing=group(docs,identifySite(docs)).map(([,v])=>{
    const slips=v.filter(x=>x.documentType==='transaction').length;
    return [siteName(v[0]),v.length-slips,slips,slips?'견적서 확인':'거래명세표 확인'];
  }).filter(r=>!r[1]||!r[2]);
  if(!missing.length)return;
  return table('현장|견적서 건수|거래명세표 건수|추가 자료',missing,
    '조회된 견적 관리 원장 전체에서 같은 현장명으로 양쪽 문서가 연결되지 않은 경우입니다. 표기 차이를 확인하세요. 비슷한 이름을 임의로 연결하지 않습니다.');
}

function measurements(c){
  const d=c.data;
  const count=(items,filter)=>items.filter(filter).length;
  switch(c.id){
    case 'S046':
      if(c.portfolio)return [['정산 대상 팀',new Set(d.settlement.filter(x=>active(x)&&x.teamId&&x.yearMonth===c.month).map(x=>x.teamId)).size,
        '정산 원본의 매출과 비용 근거가 있어야 수익률을 계산합니다. 다른 원장의 금액으로 대체하지 않습니다.']];
      return [['확정 정산',count(d.settlement,r=>r.confirmedAt),'확정일이 있는 팀 정산만 대조 가능']];
    case 'S043':case 'S047':
      return [['확정 정산',count(d.settlement,r=>r.confirmedAt),'확정일이 있는 팀 정산만 대조 가능']];
    case 'S013':case 'S014':case 'S017':case 'S018':case 'S019':
      return [['현장 요청 대상',count(d.shifts,r=>active(r)&&r.siteId&&r.siteId!=='__date_off_duty__'),'휴무와 취소·삭제 건 제외']];
    case 'S016':return [['본인 작업자 연결',c.access.workerIds?.length||0,'로그인 계정에 연결된 작업자만 확인']];
    case 'S093':return [['사용 기록',d.usage.length,'본인 계정의 최근 7일 요청만 조회']];
    case 'S029':return [['미승인 경비',count(d.expenses,r=>active(r)&&(!r.status||r.status==='draft'||pending(r))),'삭제·취소·반려 제외']];
    case 'S036':{
      const live=d.cards.filter(r=>!r.cancelledAt&&!/^(?:cancelled|canceled|취소)$/i.test(r.status));
      return [['유효 사용 기록',live.length,'무효 처리된 대장 제외'],['취소 금액 후보',count(live,r=>num(r.amount)<0||num(r.cancelAmount)>0),'음수 거래 또는 양수 취소액']];
    }
    case 'S052':return [['대납 명시 행',count(d.income,r=>active(r)&&within(r.date,c)&&/대납|daily_advance/.test([r.sourceType,r.description,r.transactionType].join(' '))),'매입매출장부에서 대납으로 명시한 행']];
    case 'S054':return [['해당 월 지급 기록',count(d.freelancePay,r=>Number(r.month)===Number(c.month.slice(5))&&(!r.year||Number(r.year)===Number(c.month.slice(0,4)))),'선택 연도 안에서 해당 월 확인']];
    case 'S091':return [['연결 신청',count(d.links,r=>r.entityType==='worker'&&pending(r)),'작업자 연결 대기 상태']];
    case 'S005':case 'S007':return [['연결된 업무',new Set([...d.tasks,...d.requested].filter(r=>r.assignee===c.access.uid||r.createdById===c.access.uid).map(r=>r.id)).size,'본인 계정 ID 기준 중복 제거, 표시명만 일치한 건 제외']];
    case 'S006':case 'S075':return [['본인 반려 건',count(d.applications,r=>r.requesterUid===c.access.uid&&/rejected|반려/i.test(r.status)),'가불 신청의 반려 상태만 확인']];
    case 'S004':return [['확정 배정 행',d.boards.filter(active).reduce((n,b)=>n+arr(b.assignments).filter(active).length,0),'확정표가 있어야 누락 판정 가능']];
    case 'S073':return [['기한 필드 존재',count(d.memos,r=>r.userId===c.access.uid&&(r.dueDate||r.deadline||r.endDate)),'완료 건을 포함한 본인 메모 기준']];
    case 'S069':return [['명시적 기한 필드',count(d.cases,r=>r.createdByUid===c.access.uid&&(r.dueDate||r.deadline)),'사건 발생일과 등록일은 기한으로 사용하지 않음']];
    case 'S068':return [['거래명세표',count(d.estimates,r=>active(r)&&r.documentType==='transaction'),'동일 현장명이 있는 견적서만 자동으로 연결']];
    case 'S066':return [['매출 자료',count(d.income,r=>active(r)&&r.transactionType==='매출'),'기성 자료가 있어야 미청구 판정 가능']];
    case 'S080':return [['개정 근거',count(d.plans,p=>p.revisionReason&&(p.sourceRevisionNo!=null||p.supersedesPlanId)),'사유와 이전 개정 번호 또는 원본이 함께 있는 도면']];
    case 'S079':return [['발행 식별 정보',count(d.plans,p=>p.issuedExportId&&p.issuedExportSha256),'발행 ID와 PDF 지문이 모두 있는 문서']];
    case 'S087':return [['기한 입력 건',count(d.homepage,r=>active(r)&&r.dueDate),'기한이 있는 요청만 지연 판정 가능']];
    case 'S095':case 'S096':return [['일시 필드 존재',count(d.logs,r=>r.createdAt),'실패와 지연의 시간 비교에 사용']];
    case 'S099':{
      const configured=new Set(d.menus.map(r=>r.path)),live=new Set(c.access.paths);
      return [['등록 경로',configured.size,'직책별 중복 제외'],['내 메뉴 경로',live.size,'현재 권한에 따른 메뉴'],['공통 경로',[...configured].filter(path=>live.has(path)).length,'두 목록에 모두 있는 경로']];
    }
    default:return [];
  }
}
export function sourceAnalysis(c,report){
  if(report.rows.length&&!report.missing.length)return;
  const metrics=measurements(c);
  if(!metrics.length)return;
  // An ambiguous or stale team/site selection cannot expand to all teams or sites.
  if((c.portfolio||['S052','S029'].includes(c.id))&&(c.team||c.selectedTeamId||c.fields.team||c.missing.length))return;
  if(c.id==='S068'&&c.fields.site)return;
  const extra=c.id==='S052'&&c.data.daily?advanceBasis(c):c.id==='S043'&&c.data.daily?internalBasis(c):c.id==='S068'?siteBasis(c):null;
  const origin=Object.keys(c.data).filter(k=>!['events','attachment','local','history'].includes(ledgers[k].filter));
  const counts=['S016','S093'].includes(c.id)?[]:origin.map(k=>[ledgers[k].name,c.data[k].length,
    k==='priorSettlement'?'선택 월의 직전 달 원장 행':['date','yearMonth','recent','settlement'].includes(ledgers[k].filter)?'조회 기간의 원장 행':ledgers[k].filter==='year'?'조회 연도의 원장 행':'기간과 무관한 허용 범위 전체']);
  const why=report.missing.join(' · ')||report.review||report.summary||report.emptyMessage;
  const basis=extra||table('구분|건수|집계 범위',[...counts,...metrics],why);
  if(basis.rows.length>20000)return;
  return {...basis,title:report.title+' · 조회 근거 분석',from:c.from,to:c.to,missing:[],controls:[],
    note:'원본 업무 결과와 별도로 집계했습니다. '+basis.note,sources:origin.map(k=>ledgers[k].name),basisOnly:true,
    separateCounts:!extra,canGroupDays:!!extra&&['S043','S052'].includes(c.id)};
}
