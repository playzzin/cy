import {getVehicleMonthlyFee,VEHICLE_LEASE_MONTH_PATTERN} from '../../../src/utils/vehicleMonthlyFee.ts';
import {arr, choice, dailyRows, distinct, group, num, sub, sum, table, txt, active, input, proof, dateOf, monthAfter, plus, closed, pending, field, teamChoice} from './common.mjs';

const assignments=c=>c.data.boards.filter(active).flatMap(b=>arr(b.assignments).filter(active).map(r=>({...r,date:b.date})));
const needs=c=>c.data.shifts.filter(r=>active(r)&&r.siteId&&r.siteId!=='__date_off_duty__');
const headcount=rows=>new Set(rows.flatMap(x=>arr(x.workerIds)).filter(Boolean)).size;
function vacancy(c) {
  const lines=assignments(c);
  return group(needs(c),r=>JSON.stringify([r.date,r.siteId])).map(([,v])=>{
    const {date,siteId,siteName}=v[0], demand=sum(v.map(r=>r.requestedHeadcount));
    const count=c.data.boards.some(x=>x.date===date)?headcount(lines.filter(x=>x.date===date&&x.siteId===siteId)):null;
    const gap=sub(demand,count);
    return {id:siteId,date,name:siteName,demand,count,gap:gap==null?null:Math.max(gap,0)};
  });
}
const key=r=>r.date+'|'+r.siteId+'|'+(r.teamId||r.responsibleTeamId);
export const operations={
  S013(c) {
    const rows=vacancy(c);
    return table('일자|현장|요청|배정|부족',rows.filter(r=>!c.narrow||r.gap>0)
      .map(r=>[r.date,r.name,r.demand,r.count,r.gap]),'요청 인원 또는 확정보드 미확인 '+rows.filter(r=>r.gap==null).length+'건은 부족 인원 집계에서 제외합니다.');
  },
  S017(c) {
    const region=input(c,'region','시·도 또는 시·군·구');
    const teams=c.data.teams.filter(t=>active(t)&&t.status!=='closed'&&region&&
      [t.region,t.address,t.area,...arr(t.regions)].some(a=>txt(a).includes(region)));
    return table('요청일|현장|지역|후보 팀|일정',needs(c).filter(r=>txt(r.siteAddress).includes(region))
      .flatMap(r=>teams.filter(t=>!arr(t.offDays).includes(r.date)).map(t=>[r.date,r.siteName,region,t.name,
        arr(t.availableDates).includes(r.date)?'일정 일치':'지원 가능 여부 확인 필요'])),
      '주소와 활동 지역이 겹치는 팀만 표시합니다. 미등록 일정은 가용 인원에 넣지 않습니다.');
  },
  S014(c) {
    const rows=vacancy(c);
    const a=choice(c,'first','첫 현장',rows.map(x=>({...x,id:x.date+x.id})),r=>r.date+' '+r.name);
    const b=choice(c,'second','두 번째 현장',rows.filter(r=>a&&r.date===a.date&&r.date+r.id!==a.id),r=>r.name);
    const team=choice(c,'team','지원 팀',c.data.teams.filter(active),r=>r.name);
    const total=num(input(c,'count','가용 인원','number'));
    const first=num(input(c,'split','첫 현장 인원','number'));
    const allocated=first==null?null:first+(c.narrow?1:0);
    if (total!=null&&allocated!=null&&(!Number.isInteger(total)||!Number.isInteger(allocated)||allocated>total)) c.missing.push('총 인원 이내 정수 배정');
    return table('지원 팀|일자|현장|부족|제안 인원|남은 부족',a&&b&&team&&!c.missing.length?[a,b].map((r,i)=>{
      const n=i?total-allocated:allocated;
      return [team.name,r.date,r.name,r.gap,n,r.gap==null?null:Math.max(0,r.gap-n)];
    }):[],'가용 인원을 입력해 두 현장으로 나누는 가정입니다. 실제 배정은 하지 않습니다.');
  },
  S019(c) {
    const r=choice(c,'request','모집할 현장',needs(c),r=>r.date+' '+r.siteName);
    const n=num(input(c,'count','인원 변경','number',!c.narrow))??num(r?.requestedHeadcount);
    if (n!=null&&(!Number.isInteger(n)||n<1)) c.missing.push('모집 인원 확인');
    return table('문서|초안',r&&n?[['모집공고',r.date+' '+r.siteName+' 근무자 '+n+'명을 모집합니다. 근무 조건을 확인해 주세요.'],
      ['지원 요청',r.date+' '+r.siteName+'에 '+n+'명 지원 가능한지 회신 부탁드립니다.']]:[]);
  },
  S018(c) {
    const daily=dailyRows(c.data).filter(w=>w.worker&&w.unit>0);
    return table('일자|협력팀|현장|요청|출역|부족',group(needs(c),key).map(([,v])=>{
      const r=v[0], id=r.teamId||r.responsibleTeamId;
      const count=id?new Set(daily.filter(w=>w.team===id&&w.day===r.date&&w.site===r.siteId).map(w=>w.worker)).size:null;
      const demand=sum(v.map(x=>x.requestedHeadcount));
      return [r.date,r.teamName||r.responsibleTeamName,r.siteName,demand,count,count==null||demand==null?null:Math.max(0,demand-count)];
    }).filter(r=>!c.narrow||r[5]>0),'요청 팀 ID와 출역 작업자의 소속 팀 ID 기준입니다.');
  },
  S016(c) {
    const ids=c.access.workerIds||[];
    if (!ids.length) c.missing.push('본인 작업자 연결 확인');
    const booked=assignments(c).filter(a=>a.date===c.from&&arr(a.workerIds).some(id=>ids.includes(id)));
    const off=c.data.shifts.some(r=>r.date===c.from&&active(r)&&arr(r.offDutyWorkerIds).some(id=>ids.includes(id)));
    if(c.narrow)return table('기준일|겹치는 현장|상태',booked.map(a=>[a.date,a.siteName,'기존 배정']),
      c.data.boards.some(b=>b.date===c.from)?'해당 일자의 본인 배정만 표시합니다.':'해당 날짜의 확정보드가 없어 배정 여부를 확인할 수 없습니다.');
    return table('휴무 희망일|기존 휴무|겹치는 배정',[[c.from,off?'신청 있음':'등록 내역 없음',
      booked.map(x=>x.siteName).join(', ')||(c.data.boards.some(b=>b.date===c.from)?'배정 없음':'확정보드 없음')]],c.from+' 기준의 본인 검토안입니다. 휴무를 신청하지 않습니다.');
  },
  S028(c) {
    const sites=distinct([...c.data.daily,...c.data.progress].filter(active),r=>r.siteId).map(x=>({...x,id:x.siteId}));
    const site=choice(c,'site','마감 현장',sites,r=>r.siteName);
    const open=r=>site&&r.siteId===site.id&&active(r)&&!closed(r);
    const reports=c.data.daily.filter(r=>open(r)&&!['confirmed','확정'].includes(r.status));
    const claims=c.data.progress.filter(r=>open(r)&&!closed({status:r.paymentStatus}));
    return table('구분|기준일|현장|상태',[
      ...(!c.narrow?reports.map(r=>['확정 표시 없는 일보',r.date,r.siteName,r.status]):[]),
      ...claims.map(r=>['기성 청구',r.yearMonth,r.siteName,r.paymentStatus||r.status])]);
  },
  S004(c) {
    const filed=new Set(c.data.daily.filter(active).map(key));
    const missing=assignments(c).filter(x=>!filed.has(key(x)));
    const day=plus(c.day,7-((new Date(c.day).getUTCDay()+6)%7));
    return table('미제출 후보 일자|현장|팀|배정 인원',missing.map(x=>[x.date,x.siteName,x.teamName,headcount([x])]),
      '확정 배정과 일보의 일자·현장·팀 기준입니다. 다음 월요일 '+day+'부터 확인할 보고안입니다. 예약은 생성하지 않으며 대화를 지우면 초안이 사라집니다.');
  },
};

const teamName=r=>r.chargeToTeamName||r.teamName;
function chargeRows(c) {
  const lines=[];
  for (const [kind,list] of [['숙소',c.data.rooms],['차량',c.data.cars]]) {
    for (const row of list.filter(active)) {
      const asset=row.accommodationId||row.vehicleId;
      const monthEnd=Number(c.to.slice(-2));
      const team=row.teamId||row.assignedTeamId;
      const periods=arr(row.lineItems).filter(x=>x.sourceStartDate||x.startDate);
      for (const x of periods.length?periods:[row]) {
        const start=dateOf(x.sourceStartDate||x.startDate), end=dateOf(x.sourceEndDate||x.endDate);
        lines.push({kind,asset,team,teamName:row.teamName||row.assignedTeamName,
          label:row.accommodationName||row.vehiclePlate||kind,id:row.id,
          from:start?Math.max(1,start<c.from?1:Number(start.slice(-2))):1,
          to:end?Math.min(monthEnd,end>c.to?monthEnd:Number(end.slice(-2))):monthEnd,
          known:Boolean(start&&end),outside:(end&&end<c.from)||(start&&start>c.to)});
      }
    }
  }
  const valid=lines.filter(x=>x.asset&&x.team&&!x.outside);
  const result=new Map();
  for (const [,v] of group(valid,r=>JSON.stringify([r.kind,r.team,r.asset]))) {
    for(let i=0;i<v.length;i++) for(let j=i+1;j<v.length;j++) {
      const a=v[i],b=v[j];
      const lo=Math.max(a.from,b.from),hi=Math.min(a.to,b.to);
      if (a.id===b.id||lo>hi) continue;
      const known=a.known&&b.known;
      const k=JSON.stringify([a.id,b.id,a.kind,lo,hi]);
      const reason=known?'동일 자산·팀의 서로 다른 청구 기간 겹침':'같은 월에 복수 문서';
      const period=r=>r.known?r.from+'~'+r.to+'일':'기간 미확인';
      result.set(k,c.narrow?[a.kind,a.teamName,a.label,period(a),period(b),known?hi-lo+1:null,reason]:
        [a.kind,a.teamName,a.label,known?lo+'~'+hi+'일':'기간 확인',reason]);
      if (result.size>2500) throw Error('limit');
    }
  }
  return table(c.narrow?'구분|팀|자산|첫 문서 기간|둘째 문서 기간|겹친 일수|후보 근거':'구분|팀|자산|겹치는 기간|후보 근거',[...result.values()],
    '같은 문서의 세부 비용과 겹치지 않는 분할 기간은 제외합니다. 자산·팀 또는 기간 범위 미확인 '+(lines.length-valid.length)+'행입니다. 실제 이중 지급 여부는 원본을 대조하세요.');
}
const net=s=>num(s.sourceSnapshot?.totals?.net??s.summary?.net);
const confirmed=c=>c.data.settlement.filter(r=>r.confirmedAt);
const unapproved=r=>!r.status||r.status==='draft'||pending(r);
function expenseReview(c){
  const ledger=c.data.expenses.filter(active);
  const key=r=>r.chargeToTeamId||r.teamId||r.payerTeamId;
  const name=r=>teamName(r)||r.payerTeamName;
  const team=teamChoice(c,'검토 팀',distinct(ledger,key).map(r=>({id:key(r),name:name(r)})));
  const list=c.missing.length?[]:ledger.filter(r=>!team||team.id===key(r));
  const duplicates=new Set();
  for(const fn of [r=>r.sourceRequestId,r=>key(r)&&r.date&&r.siteId&&r.category&&num(r.amount)!=null&&
      JSON.stringify([key(r),r.date,r.siteId,r.category,num(r.amount)])]){
    for(const [id,items] of group(list,fn))if(id&&items.length>1)items.forEach(r=>duplicates.add(r));
  }
  const vouchers=new Map();
  for(const entry of arr(c.data.office).filter(x=>active(x)&&x.source==='expense_ledger')){
    const ids=new Set([entry.expenseId,entry.claimId,entry.sourceId,txt(entry.id).match(/^expense_ledger_(.+)$/)?.[1]]);
    for(const id of ids)if(id){
      if(!vouchers.has(id))vouchers.set(id,[]);
      vouchers.get(id).push(entry.amount);
    }
  }
  const rows=[];
  for(const r of list){
    const reasons=[],amount=num(r.amount);
    if(unapproved(r))reasons.push('미승인');
    if(amount==null)reasons.push('청구액 확인');
    if(!arr(r.attachments).some(x=>x?.fullPath||x?.url))reasons.push('증빙 미확인');
    if(duplicates.has(r))reasons.push('중복 청구 후보');
    if(c.data.office&&!unapproved(r)){
      const linked=vouchers.get(r.id);
      if(!linked)reasons.push('연결 전표 미확인');
      else if(sum(linked)!==amount)reasons.push('전표 금액 확인');
    }
    if(reasons.length)rows.push([r.date,name(r),r.siteName,r.category,amount,reasons.join(' · ')]);
  }
  if(c.narrow)rows.sort((a,b)=>(b[4]??-Infinity)-(a[4]??-Infinity));
  return table('사용일|팀|현장|분류|청구액(원)|확인할 내용',rows,
    '청구 한 건에 해당하는 이유를 모았습니다. 증빙은 첨부 정보만 확인합니다. 같은 신청 또는 팀·날짜·현장·분류·금액이 같은 건은 중복 후보입니다. '+
    (c.data.office?'미승인 외에는 원본 번호로 전표를 대조합니다.':'사무실 전표는 조회 권한이 없어 대조에서 제외했습니다.'));
}
export const accounting={
  S029(c) {
    if(c.expenseReview)return expenseReview(c);
    const list=c.data.expenses.filter(r=>active(r)&&unapproved(r));
    const key=r=>r.chargeToTeamId||r.teamId;
    const pick=teamChoice(c,'청구 팀',distinct(list,key).map(r=>({id:key(r),name:teamName(r)})));
    const filtered=c.missing.length?[]:list.filter(r=>!pick||pick.id===key(r));
    if (c.narrow) return table('청구 팀|신청일|청구액(원)|상태',filtered.map(r=>[teamName(r),r.date||dateOf(r.createdAt),num(r.amount),r.status])
      .sort((a,b)=>b[2]-a[2]),'선택된 팀의 미승인 건을 청구 금액순으로 표시합니다.');
    return table('청구 팀|건수|청구액(원)|기준',group(filtered,r=>r.chargeToTeamId||r.teamId||r.id).map(([,v])=>[teamName(v[0]),v.length,sum(v.map(x=>x.amount)),'청구 대상'])
      .sort((a,b)=>b[2]-a[2]),'지급한 팀과 구분해 청구 대상 팀으로 집계했습니다.');
  },
  S032(c) {
    const expenses=c.data.expenses.filter(active), journal=c.data.office.filter(r=>r.source==='expense_ledger');
    const rows=expenses.map(e=>{
      const docs=journal.filter(t=>t.expenseId===e.id||t.claimId===e.id||t.sourceId===e.id||t.id==='expense_ledger_'+e.id);
      const paid=sum(docs.map(x=>x.amount));
      return [e.date,teamName(e),e.amount,paid,sub(e.amount,paid),!docs.length?(unapproved(e)?'미승인':'연결 미확인'):paid!=null&&paid===num(e.amount)?'일치':'차이'];
    });
    const unknown=rows.filter(r=>r[4]==null).length;
    return table('일자|청구팀|경비|전표|차액|검토',rows.filter(r=>!c.narrow||(Number.isFinite(r[4])&&r[4]!==0)),
      '원본 식별자로만 연결합니다. 대조할 전표 또는 금액 미확인 '+unknown+'건은 차액 목록에서 제외합니다.');
  },
  S033:chargeRows,
  S036(c) {
    // Saving a replacement monthly ledger marks superseded rows CANCELLED.
    // Match cardFirestoreService.getTransactionsByMonth before checking refunds.
    const live=c.data.cards.filter(x=>!x.cancelledAt&&!/^(?:cancelled|canceled|취소)$/i.test(x.status));
    const ignored=c.data.cards.length-live.length;
    const rows=live.filter(x=>num(x.amount)<0||num(x.cancelAmount)>0).map(x=>{
      const amount=num(x.amount);
      const original=num(x.originalAmount??(amount>0?amount:null));
      const cancelled=num(x.cancelAmount??(amount<0?-amount:null));
      const gap=original>0&&cancelled>0?sub(original,cancelled):null;
      const label=gap==null?'원거래 확인':gap<0?'금액 확인':gap===0?'전액 후보':'부분 취소 후보';
      return [x.date,x.merchant,original,cancelled,proof(x.evidenceUrl||arr(x.statementAttachmentPaths).some(Boolean)),gap,label];
    });
    const summary='대장 무효 처리 '+ignored+'행 제외 · 사용 중인 기록 '+live.length+'행 · 취소 금액 후보 '+rows.length+'행';
    return {...table('일자|가맹점|원금|취소액|증빙|차액|판정',rows.filter(r=>!c.narrow||r[6]==='부분 취소 후보'),
      summary+'. 음수 거래나 명시된 취소액만 대조합니다. 원금이 없으면 부분 취소로 보지 않습니다. 증빙은 첨부 여부만 확인합니다.'),
      summary,review:!live.length&&ignored?summary:''};
  },
  S035(c) {
    const car=choice(c,'car','대상 차량',c.data.vehicles.filter(v=>active(v)&&(!v.type||v.type==='LEASE')),r=>r.name||r.licensePlate||r.vehicleNumber);
    const amount=num(input(c,'amount','변경할 월 리스비','number'));
    const bills=c.data.cars.filter(x=>car&&x.vehicleId===car.id&&active(x));
    const month=c.narrow?monthAfter(c.month):c.month;
    const hasRate=car?.type==='LEASE'&&Object.entries(car.contract?.leaseFeeByStartMonth||{}).some(([m,n])=>
      VEHICLE_LEASE_MONTH_PATTERN.test(m)&&m<=month&&Number.isSafeInteger(n)&&n>=0);
    const current=hasRate||num(car?.contract?.monthlyFee)!=null?num(getVehicleMonthlyFee(car,month)):num(car?.leaseFee??car?.monthlyFee);
    return table('차량|시작 월|기존 리스비|제안 리스비|차액',car?[[car.name||car.licensePlate||car.vehicleNumber,month,
      current,amount,sub(amount,current)]]:[],'기준 월 청구 '+bills.length+'건 · 제안 시작 월에 유효한 계약 월액과 비교합니다. 기존 금액 미등록 시 차액은 보류합니다.');
  },
  S052(c) {
    const items=c.data.income.filter(r=>active(r)&&r.date>=c.from&&r.date<=c.to&&/대납|daily_advance/.test([r.sourceType,r.description,r.transactionType].join(' ')));
    const key=r=>r.teamId||r.teamName;
    const selected=teamChoice(c,'대납 팀',distinct(items,key).map(r=>({id:key(r),name:r.teamName})));
    const rows=c.missing.length?[]:items.filter(r=>!selected||key(r)===selected.id);
    const period=c.from===c.to?c.from:c.from+' ~ '+c.to;
    const note=period+' 매입매출장부에 대납으로 명시된 행만 집계합니다. 전표 연결만으로 증빙이나 지급 완료를 판단하지 않습니다.';
    if(c.narrow)return table('일자|팀|금액(원)|원장 연결|증빙 첨부',rows.map(r=>[r.date,r.teamName,num(r.totalAmount),proof(r.sourceId||r.matchedEntryId),proof(r.evidenceUrl||arr(r.attachments).length)]),note);
    return table('팀|건수|금액(원)|연결 내역 수',group(rows,r=>r.teamId||r.teamName||r.id).map(([,v])=>[v[0].teamName,v.length,
      sum(v.map(x=>x.totalAmount)),v.filter(x=>x.sourceId||x.matchedEntryId).length]),note);
  },
  S094(c) {
    const time=r=>r.createdAt?.toMillis?.()??Date.parse(r.createdAtIso||r.createdAt);
    const changes=[...c.data.roomLogs,...c.data.carLogs].sort((a,b)=>(time(a)||Infinity)-(time(b)||Infinity)).map(r=>[
      Number.isFinite(time(r))?new Date(time(r)+32400000).toISOString().slice(0,19).replace('T',' '):dateOf(r.createdAt),r.teamName,r.actionLabel||r.action,
      r.before?.totalAmount??r.beforeSnapshot?.totalAmount,r.after?.totalAmount??r.afterSnapshot?.totalAmount]);
    return table('일시(한국)|팀|작업|변경 전|변경 후',changes.filter(r=>!c.narrow||(r[3]!=null&&r[4]!=null&&r[3]!==r[4])),
      '등록 시각순입니다. 변경 전후 금액이 모두 있는 이력만 금액 변경으로 판정합니다.');
  },
  S046(c) {
    const rows=confirmed(c).map(r=>{
      const paid=sum(c.data.office.filter(t=>t.relatedTeamId===r.teamId&&t.category==='TEAM_SETTLEMENT_PAYOUT').map(t=>t.amount));
      return [r.teamName,net(r),paid,sub(net(r),paid)];
    });
    const summary='확정 정산 '+rows.length+'건 · 대조 가능 '+rows.filter(r=>r[3]!=null).length+'건';
    return {...table('팀|확정 원본 순액|사무실 정산 지급액|차액',c.narrow?rows.filter(r=>r[3]!=null&&r[3]!==0)
      .sort((a,b)=>Math.abs(b[3])-Math.abs(a[3])):rows,summary+'. 전표가 없으면 차액을 계산하지 않습니다.'),
      summary,review:!rows.length||rows.some(r=>r[3]==null)?summary:''};
  },
  S048(c) {
    return table('팀|마지막 수정|최근 점검|상태',c.data.settlement.map(r=>{
      const last=c.data.alerts.filter(a=>a.teamId===r.teamId).sort((a,b)=>dateOf(b.updatedAt).localeCompare(dateOf(a.updatedAt)))[0];
      const after=last && new Date(last.updatedAt?.toDate?.()||last.updatedAt)>new Date(r.updatedAt);
      return [r.teamName,dateOf(r.updatedAt),dateOf(last?.updatedAt),after?last.status||'점검 기록':'재확인 필요'];
    }).filter(r=>!c.narrow||r[3]!=='재확인 필요'));
  },
  S047(c) {
    const r=choice(c,'settlement','확정된 팀',confirmed(c),x=>x.teamName);
    const memo=input(c,'memo','제안 메모');
    return table('팀|확정일|원본 순액|제안 메모|변경',r?[[r.teamName,dateOf(r.confirmedAt),net(r),memo,'반영하지 않음']]:[]);
  },
};
