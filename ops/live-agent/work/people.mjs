import {arr, choice, dailyRows, distinct, group, masked, num, sub, sum, table, txt, evidence, active, input, proof, dateOf, within, plus, closed, pending, field, masterLookup} from './common.mjs';

function payouts(c) {
  return c.data.payroll.flatMap(p=>arr(p.rows).filter(r=>r.isValid!==false).map(r=>({
    ...r,yearMonth:r.yearMonth||p.yearMonth,teamId:r.teamId||p.teamId,teamName:r.teamName||p.teamName,runStatus:p.runStatus
  })));
}
const workerKey=r=>JSON.stringify([r.teamId,r.workerId]);
const listName=(r,i)=>(r.teamName||'팀 미지정')+' · '+masked(r.workerName||r.name)+' · '+(i+1);
function wageGap(c) {
  const reports=dailyRows(c.data).filter(r=>r.worker&&r.team).map(r=>({...r,workerId:r.worker,teamId:r.team}));
  const salary=payouts(c).filter(r=>r.workerId&&r.teamId);
  if(!salary.length||!reports.length) return {...table('팀·대상|일보 공수|급여 공수|차이|검토',[],
    (!salary.length?'급여':'일보')+'에서 팀과 작업자가 연결된 행을 확인하지 못해 차이 판정을 보류했습니다.'),review:'비교할 급여 또는 일보 행 미확인'};
  const labor=new Map(group(reports,workerKey)), paid=new Map(group(salary,workerKey));
  const keys=new Set([...paid.keys(),...labor.keys()]);
  const counts={same:0,changed:0,onlyLabor:0,onlySalary:0,unknown:0};
  const result=[...keys].flatMap((k,i)=>{
    const a=paid.get(k)||[], b=labor.get(k)||[];
    const days=sum(b.map(x=>x.unit)), recorded=sum(a.map(x=>x.totalManDay));
    const gap=sub(recorded,days);
    counts[!a.length?'onlyLabor':!b.length?'onlySalary':gap==null?'unknown':gap===0?'same':'changed']++;
    return gap===0||(c.narrow&&gap==null)?[]:[[listName(a[0]||b[0],i),days,recorded,gap,!a.length?'급여 미연결':!b.length?'일보 미연결':gap==null?'공수 확인':'차이']];
  });
  const tally='일치 '+counts.same+'건 · 공수 차이 '+counts.changed+'건 · 급여 미연결 '+counts.onlyLabor+
    '건 · 일보 미연결 '+counts.onlySalary+'건 · 공수 미확인 '+counts.unknown+'건';
  return {...table('팀·대상|일보 공수|급여 공수|차이|검토',c.narrow?result.sort((a,b)=>Math.abs(b[3])-Math.abs(a[3])):result,
    tally+'. 팀·작업자 ID 기준입니다. '+(c.narrow?'양쪽에 공수가 기록된 차이만 절댓값순으로 표시합니다.':'일치 건은 표에서 생략합니다. 미연결은 누락 확정을 뜻하지 않습니다.')),
    review:counts.unknown||counts.onlySalary||counts.onlyLabor?tally:'',summary:tally};
}
function deductions(c) {
  const byWorker=new Map(group(dailyRows(c.data).filter(w=>w.unit>0&&w.worker&&w.team),w=>JSON.stringify([w.team,w.worker])));
  const lines=payouts(c).map(r=>{
    const matches=distinct(byWorker.get(workerKey(r))||[],w=>JSON.stringify([w.company,w.site]));
    const single=matches.length===1 && matches[0].site && matches[0].company?matches[0]:null;
    const company=matches[0]?.company&&matches.every(m=>m.company===matches[0].company)?matches[0]:null;
    return {company:company?.company,companyName:company?.companyName||'귀속 확인',site:single?.site,
      siteName:single?.siteName||(matches.length>1?'여러 현장':'연결 확인'),team:r.teamId,teamName:r.teamName,amount:r.totalDeduction};
  });
  const picked=choice(c,'co','건설사',distinct(lines,x=>x.company).map(x=>({id:x.company||'__unknown',name:x.companyName})),x=>x.name,!c.narrow);
  const groups=group(lines.filter(x=>!picked||(x.company||'__unknown')===picked.id),r=>JSON.stringify([r.company,r.site||r.siteName,r.team]));
  return table('건설사|현장|팀|급여 행|공제 합계(원)',groups.map(([,v])=>[v[0].companyName,v[0].siteName,v[0].teamName,v.length,sum(v.map(x=>x.amount))]),
    '급여 행을 한 번만 합산합니다. 한 건설사의 여러 현장은 묶고, 건설사가 여러 곳이면 귀속 확인으로 분리합니다.');
}
const digits=v=>txt(v).replace(/\D/g,'');
function payReview(c) {
  const workers=new Map(c.data.workers.map(w=>[w.id,w]));
  const records=payouts(c).filter(r=>num(r.netAmount)>0).map((r,i)=>{
    const w=workers.get(r.workerId), before=r.paymentSnapshot||{};
    const current=w?.laborStatementPayType;
    const saved=before.laborStatementPayType||before.accountType;
    const personal=digits(w?.directPayAccountNumber), delegate=digits(w?.accountNumber);
    const to=digits(before.accountNumber||before.bankAccountNumber);
    const mode=type=>({delegate:'위임',direct:'개인',personal:'개인',primary:'위임'})[type];
    const prior=mode(saved)||(to&&personal!==delegate?(to===personal?'개인':to===delegate?'위임':null):null);
    const intended=mode(current);
    const consent=w?.signatureConsent;
    const reason=!w?'작업자 미연결':!consent?'위임 동의 미확인':!w.signatureUrl?'서명 미확인':
      consent.workMonth && consent.workMonth!==c.month?'위임 월 확인':!consent.agreedAt?'동의일 확인':'확인됨';
    const duplicate=Boolean(personal&&delegate&&personal===delegate);
    return {id:r.workerId||String(i),label:listName(r,i),prior,intended,reason,duplicate,changed:Boolean(intended&&prior&&prior!==intended)};
  });
  if (c.id==='S044'){
    const changed=records.filter(x=>x.changed);
    const note='실제 이체 내역은 포함하지 않습니다. 비교 기준이 부족한 '+records.filter(x=>!x.prior||!x.intended).length+'행은 제외했습니다.';
    return c.narrow?table('대상|저장 당시|현재 지정|근거',changed.map(x=>[x.label,x.prior,x.intended,'지급 스냅샷과 현재 설정 차이']),note):
      table('저장 당시|현재 지정|변경 인원',group(changed,r=>r.prior+'-'+r.intended).map(([,v])=>[v[0].prior,v[0].intended,new Set(v.map(x=>x.id)).size]),note);
  }
  if (c.id==='S057') {
    const missing=distinct(records.filter(x=>(x.intended==='위임'||x.prior==='위임')&&x.reason!=='확인됨'),x=>x.id);
    return c.narrow?table('미확인 사유|인원',group(missing,x=>x.reason).map(([k,v])=>[k,v.length])):
      table('대상|확인 사유',missing.map(x=>[x.label,x.reason]),'위임 지급 대상에서 동의나 서명 기록을 확인할 수 없는 인원 '+missing.length+'명');
  }
  return table('대상|저장 당시|현재 지정|검토',records.filter(x=>x.duplicate||(!c.narrow&&x.changed))
    .map(x=>[x.label,x.prior,x.intended,x.duplicate?'개인·위임 번호 동일':'지급 구분 불일치']),'두 설정의 번호 일치 여부만 대조합니다. 같은 번호로 중복 지급을 판단할 수 없습니다. 번호는 표시하지 않습니다.');
}
function bank(c) {
  const rows=c.local.map(r=>({...r,id:r.__sheet+'-'+r.__line}));
  const selected=choice(c,'request','신청 행',rows,r=>r.__line+'행 · '+masked(r.성명),c.id!=='S024'||!c.narrow);
  const reviews=rows.filter(r=>!selected||r.id===selected.id).map(r=>{
    const a=digits(String(r.기존계좌||'')),b=digits(String(r.변경계좌||'')),proofId=digits(String(r.증빙계좌||''));
    return [r.__line,masked(r.성명),a&&b?a===b?'동일':'변경':'대조 필요',b&&proofId?b===proofId?'일치':'불일치':'증빙 미확인'];
  });
  return evidence(c,'원본 행|신청인|전후 대조|증빙',reviews.filter(r=>!c.narrow||c.id!=='S060'||r[3]!=='일치'),
    '제공한 엑셀의 성명·기존계좌·변경계좌·증빙계좌 열만 브라우저에서 비교합니다. 원본 번호는 표시하지 않습니다.');
}
export const people={
  S053:wageGap,S055:deductions,S044:payReview,S057:payReview,S058:payReview,S024:bank,S060:bank,
  S054(c) {
    // Match the monthly status rules in freelancerYearlyData. The ERP's
    // allocation label alone cannot establish whether a tax filing occurred.
    const registered=masterLookup(c.data.freelancers),employee=masterLookup(arr(c.data.workers)),team=masterLookup(arr(c.data.teams));
    const sources=new Map();
    const bucket=(workerId,teamId)=>{
      const record=registered(workerId),person=employee(workerId)||employee(record?.legacyId);
      const worker=person||record;
      const owner=team(teamId),key=JSON.stringify([worker?.id||workerId,owner?.id||teamId]);
      if(!sources.has(key))sources.set(key,{id:worker?.id||workerId,worker,owner,paid:[],payroll:[]});
      return sources.get(key);
    };
    if(c.data.payroll)for(const r of payouts(c)){
      if(!r.workerId||!r.teamId||r.yearMonth&&r.yearMonth!==c.month||!['corporate','labor'].includes(r.manualInput?.allocationMode))continue;
      bucket(r.workerId,r.teamId).payroll.push(r);
    }
    for(const r of c.data.freelancers)if(r.id)bucket(r.id,r.teamId);
    const corporateTeams=new Map();
    for(const row of sources.values()){
      if(!row.payroll.some(r=>r.manualInput.allocationMode==='corporate'&&num(r.invoiceGrossAmount??r.grossAmount)>0))continue;
      corporateTeams.set(row.id,corporateTeams.has(row.id)?null:row);
    }
    for(const r of c.data.freelancePay){
      if(!r.freelancerId||Number(r.month)!==Number(c.month.slice(-2))||r.year&&Number(r.year)!==Number(c.month.slice(0,4)))continue;
      const record=registered(r.freelancerId),person=employee(r.freelancerId)||employee(record?.legacyId)||record;
      const candidate=corporateTeams.get(person?.id||r.freelancerId);
      const ambiguous=!r.teamId&&candidate===null;
      const row=r.teamId?bucket(r.freelancerId,r.teamId):candidate||bucket(r.freelancerId,ambiguous?'':person?.teamId);
      if(ambiguous)row.unknownTeam=true;
      row.paid.push(r);
    }
    const result=[...sources.values()].flatMap(({worker,owner,paid,payroll,unknownTeam},i)=>{
      const retired=dateOf(worker?.retirementDate).slice(0,7);
      const exit=retired===c.month,labor=payroll.some(r=>r.manualInput.allocationMode==='labor')&&(!retired||retired>=c.month);
      const check=unknownTeam||paid.length>1||paid.some(r=>num(r.reportingBalance)>0||num(r.reportableAmount)==null);
      if(!exit&&(c.narrow||(!labor&&!check)))return [];
      const p=paid.length===1&&!unknownTeam?paid[0]:null;
      const label=listName({name:worker?.name||payroll[0]?.workerName,teamName:owner?.name||payroll[0]?.teamName||p?.teamName},i);
      const reason=[exit?'퇴사 월 확인':'',labor?'노무 배분 · 미신고 표시':'',check?'신고 잔액 확인':'',paid.length>1?'지급 원본 여러 건':'',unknownTeam?'귀속 팀 확인':''].filter(Boolean);
      return [[label,p?.amount,p?.reportableAmount,p?.reportingBalance,reason.join(' / ')]];
    });
    return table('대상|지급 원본액|신고 대상액|신고 잔액|확인',result,
      (c.data.payroll?'선택 월 급여의 노무 배분 및 퇴사 월 표시와 지급 원본을 확인합니다. ':'프리랜서 지급 원본을 확인합니다. ')+
      '미신고 표시는 ERP의 검토 분류입니다. 실제 제출 여부를 판정하지 않으며 지급 원본이 없거나 여러 건이면 금액을 보류합니다.');
  },
  S049(c) {
    const rows=payouts(c);
    if(!rows.length)return table('대상|가불 과태료|급여 과태료|대조',[],'선택한 월의 급여 저장본이 없어 대조를 보류했습니다.');
    const candidates=c.data.advances.filter(r=>num(r.fines)>0||num(r.items?.fines)>0).map((r,i)=>{
      const paid=rows.filter(x=>x.workerId&&x.workerId===r.workerId&&x.teamId===r.teamId);
      const fine=sum(paid.flatMap(x=>[x.manualInput?.invoice?.fine,x.manualInput?.labor?.fine]).filter(x=>x!=null));
      const expected=num(r.fines??r.items?.fines);
      return [listName(r,i),expected,fine,fine==null?'급여 항목 미확인':fine===expected?'일치':fine<expected?'미반영 후보':'초과 반영 후보'];
    });
    return table('대상|가불 과태료|급여 과태료|대조',candidates.filter(r=>!c.narrow||r[3]==='미반영 후보'),
      '급여 과태료가 가불 과태료보다 작은 경우만 미반영 후보로 봅니다. 급여 항목 미확인 '+candidates.filter(r=>r[2]==null).length+'건은 판정에서 제외했습니다.');
  },
  S091(c) {
    const list=c.data.links.filter(r=>r.entityType==='worker'&&pending(r));
    const chosen=choice(c,'link','연결 신청',list,r=>dateOf(r.createdAt)+' 신청',!c.narrow);
    return table('신청 순번|접수일|대상|상태',list.flatMap((r,i)=>chosen&&r.id!==chosen.id?[]:[[i+1,dateOf(r.createdAt),'작업자 로그인',r.status]]),
      '계정 연결은 검토만 할 수 있습니다.');
  },
};

const due=x=>dateOf(x.dueDate||x.deadline||x.endDate);
const byDue=(a,b)=>(due(a)||'9999').localeCompare(due(b)||'9999');
const open=x=>active(x)&&!closed(x)&&x.status!=='완료함';
function taskList(c) {
  const source=distinct([...c.data.tasks,...c.data.requested].filter(r=>active(r)&&
    (r.assignee===c.access.uid||r.createdById===c.access.uid)&&!['검토','완료함','완료됨','최종','closed','done','complete','completed'].includes(r.status)),r=>r.id).sort(byDue);
  const rows=source.filter(r=>c.id!=='S005'||!c.narrow||due(r)===c.day);
  const tag=r=>!due(r)?'기한 없음':due(r)<c.day?'기한 지남':due(r)===c.day?'오늘':'내일 이후';
  if(c.id==='S007'&&c.narrow)return table('마감 구분|업무|기한|우선순위|상태',rows.map(r=>[tag(r),r.title,due(r),r.priority,r.status]),
    '내일 이후 마감 '+rows.filter(r=>due(r)>c.day).length+'건입니다. 기한이 없는 업무는 별도로 표시합니다.');
  return table('업무|기한|우선순위|상태|구분',rows.map(r=>[r.title,due(r),r.priority,r.status,tag(r)]),
    '요청자 또는 담당자에 내 계정 ID가 있는 미결 업무입니다. 표시명·부서명만으로 배정된 업무는 포함하지 않습니다.');
}
function rejections(c) {
  const grouped=group(c.data.applications.filter(r=>r.requesterUid===c.access.uid&&/rejected|반려/i.test(r.status)),r=>r.reviewMemo||'사유 미기록')
    .sort((a,b)=>b[1].length-a[1].length);
  if (c.id==='S006') return table('반려 사유|건수|최근 신청일',(c.narrow?grouped.slice(0,1):grouped)
    .map(([k,v])=>[k,v.length,v.map(x=>dateOf(x.createdAt)).sort().at(-1)]),'본인의 가불 신청 검토 내역입니다.');
  return table('건수|팀장 안내 초안',grouped.map(([k,v])=>[v.length,c.narrow?k+' 확인 부탁드립니다.':
    '팀장님, 신청 '+v.length+'건의 검토 사유는 “'+k+'”입니다. 증빙과 입력 내용을 확인해 주세요.']));
}
function certificates(c) {
  const w=choice(c,'worker','대상자',c.data.workers,r=>masked(r.name)+' · '+(r.teamName||'팀 미지정'));
  const purpose=input(c,'purpose','발급 목적','text',true);
  if (c.id==='S071') return table('대상|팀|발급 목적|상태',w&&(!c.narrow||!purpose)?[[masked(w.name),w.teamName,purpose,purpose?'검토 전':'목적 누락']]:[],'직인 없이 표시하는 검토안입니다.');
  const last=w&&dailyRows(c.data).filter(x=>x.worker===w.id&&x.unit>0).map(x=>x.day).sort().at(-1);
  const retirement=dateOf(w?.retirementDate);
  const missing=w&&(!last||!retirement)?[!last?'기간 내 출역일':'',!retirement?'해촉일':''].filter(Boolean).join(' · ')+' 미확인':'';
  return {...table('대상|기간 내 마지막 출역|등록 해촉일|용도|검토 초안',w&&(!c.narrow||(!missing&&last!==retirement))?
    [[masked(w.name),last,retirement,purpose,missing||(last===retirement?'위 대상자의 등록 해촉일은 '+retirement+'입니다.':'일자 대조 필요')]]:[],
    '선택 기간의 마지막 출역일을 사용합니다. 공식 증명서로 발급되지 않습니다. '+missing),review:missing};
}
export const desk={
  S005:taskList,S007:taskList,S006:rejections,S075:rejections,S070:certificates,S071:certificates,
  S008(c) {
    const rows=[
      ...c.data.approvals.filter(r=>active(r)&&r.status==='requested').map(r=>['가불',r.teamName,r.yearMonth,r.requestedAmount,'승인 검토']),
      ...c.data.fieldApprovals.filter(r=>active(r)&&['requested','assigning','assigned'].includes(r.status))
        .map(r=>[r.siteId==='__date_off_duty__'?'휴무':'인원 요청',r.teamName||r.responsibleTeamName,r.date,'—','확정 검토'])
    ];
    return table('구분|팀|신청 기준|신청액(원)|검토 단계',c.narrow?rows.filter(r=>r[4]==='승인 검토'):rows,
      '사무실 요청센터의 가불 승인·일정 확정 대상 상태를 비교합니다. 실제 승인 권한과 처리 가능 여부는 원본에서 확인하세요.');
  },
  S073(c) {
    const memos=c.data.memos.filter(x=>x.userId===c.access.uid&&open(x));
    const dated=memos.filter(x=>within(due(x),c));
    const summary='미결 메모 '+memos.length+'건 · 기한 미등록 '+memos.filter(x=>!due(x)).length+'건 · 기간 내 마감 '+dated.length+'건';
    return {...table('메모|기한|우선순위|구분',dated
      .sort((a,b)=>c.narrow?byDue(a,b):Number(b.priority==='긴급')-Number(a.priority==='긴급')||byDue(a,b))
      .map(x=>[x.title||'제목 없는 메모',due(x),x.priority,due(x)<c.day?'기한 지남':due(x)===c.day?'오늘':'기한 전']),summary),summary};
  },
  S074(c) {
    const m=choice(c,'memo','내 메모',c.data.memos.filter(r=>r.userId===c.access.uid),r=>r.title||dateOf(r.createdAt));
    return table('할 일 초안|기한|담당',m?[[m.title||'선택한 메모 확인',c.narrow?plus(c.day,1):due(m),'나']]:[]);
  },
  S069(c) {
    const cases=c.data.cases.filter(r=>r.createdByUid===c.access.uid&&open(r));
    const valid=d=>d&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
    let unknown=0;
    const rows=cases.flatMap((r,i)=>{
      const explicit=dateOf(r.dueDate||r.deadline);
      const labels=txt(r.record).matchAll(/(?:기한|기일|마감)(?:일)?\s*[:：]?\s*(\d{4})\s*[년./-]\s*(\d\d?)\s*[월./-]\s*(\d\d?)(?!\d)/g);
      const dates=valid(explicit)?[explicit]:Array.from(labels,([,y,m,d])=>y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')).filter(valid);
      if(!dates.length)unknown++;
      const next=dates.filter(d=>d>=c.day).sort()[0];
      return next?[[i+1,r.caseType,next,next===explicit?'기한 필드':'사건 기록의 기일']]:[];
    }).sort((a,b)=>a[2].localeCompare(b[2]));
    return {...table('순번|유형|다음 기한|근거',c.narrow?rows.filter(r=>r[2]===rows[0][2]):rows,
      '본인이 등록한 진행 사건에서 오늘 이후 명시된 기한만 정렬합니다. 기한 미확인 '+unknown+'건은 제외했습니다. 사건 원문은 포함하지 않습니다.'),
      review:unknown&&!rows.length?'기한 미확인 '+unknown+'건':''};
  },
  S072(c) {
    const rows=c.local.map(r=>{
      const hits=c.data.welfare.filter(x=>r.원장ID?x.id===r.원장ID:r.자산ID&&x.assetId===r.자산ID);
      const ledger=hits.length===1?hits[0]:null;
      const delta=sub(r.수량,ledger?.quantity);
      return [r.자산명,num(ledger?.quantity),num(r.수량),delta,!hits.length?'미연결':hits.length>1?'복수 후보':delta==null?'수량 미확인':delta===0?'일치':'변동'];
    });
    const unknown=rows.filter(r=>r[3]==null).length;
    return evidence(c,'자산|원장 수량|제안 수량|변동|판정',rows.filter(r=>!c.narrow||r[4]==='변동'),
      '본인 참여 원장의 고유 항목과 비교합니다. 연결 또는 수량 미확인 '+unknown+'건은 변동 목록에서 제외합니다.');
  },
};
