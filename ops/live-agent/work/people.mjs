import {arr, choice, dailyRows, distinct, group, masked, num, sub, sum, table, txt, evidence, active, input, proof, dateOf, within, plus, closed, pending, field} from './common.mjs';

function payouts(c) {
  return c.data.payroll.flatMap(p=>arr(p.rows).filter(r=>r.isValid!==false).map(r=>({
    ...r,teamId:r.teamId||p.teamId,teamName:r.teamName||p.teamName,runStatus:p.runStatus
  })));
}
const workerKey=r=>JSON.stringify([r.teamId,r.workerId]);
const listName=(r,i)=>(r.teamName||'팀 미지정')+' · '+masked(r.workerName||r.name)+' · '+(i+1);
function wageGap(c) {
  const reports=dailyRows(c.data).filter(r=>r.worker&&r.team).map(r=>({...r,workerId:r.worker,teamId:r.team}));
  const salary=payouts(c).filter(r=>r.workerId&&r.teamId);
  if(!salary.length||!reports.length) return table('팀·대상|일보 공수|급여 공수|차이|검토',[],
    (!salary.length?'급여':'일보')+'에서 팀과 작업자가 연결된 행을 확인하지 못해 차이 판정을 보류했습니다.');
  const labor=new Map(group(reports,workerKey)), paid=new Map(group(salary,workerKey));
  const keys=new Set([...paid.keys(),...labor.keys()]);
  const result=[...keys].flatMap((k,i)=>{
    const a=paid.get(k)||[], b=labor.get(k)||[];
    const days=sum(b.map(x=>x.unit)), recorded=sum(a.map(x=>x.totalManDay));
    const gap=sub(recorded,days);
    return gap===0?[]:[[listName(a[0]||b[0],i),days,recorded,gap,!a.length?'급여 미연결':!b.length?'일보 미연결':gap==null?'공수 확인':'차이']];
  });
  return table('팀·대상|일보 공수|급여 공수|차이|검토',c.narrow?result.sort((a,b)=>Math.abs(b[3])-Math.abs(a[3])):result,
    '팀·작업자 ID로 양쪽 원장을 대조합니다. 급여 저장본과 현재 일보의 작성 시점이 다를 수 있습니다.');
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
  if (c.id==='S044') return table('대상|저장 당시|현재 지정|근거',records.filter(x=>x.changed)
    .map(x=>[x.label,x.prior,x.intended,'지급 스냅샷과 현재 설정 차이']),
    '실제 이체 결과와 다를 수 있습니다. 비교 기준이 부족한 '+records.filter(x=>!x.prior||!x.intended).length+'행은 제외했습니다.');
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
    const workers=new Map(c.data.freelancers.map(r=>[r.id,r]));
    return table('대상|지급액|신고 대상액|신고 잔액|확인',c.data.freelancePay.filter(r=>r.month===Number(c.month.slice(-2)))
      .flatMap((r,i)=>{
        const worker=workers.get(r.freelancerId);
        const exit=dateOf(worker?.retirementDate).slice(0,7)===c.month;
        const gap=num(r.reportingBalance)>0||num(r.reportableAmount)==null;
        return exit||(!c.narrow&&gap)?[[listName({...r,name:worker?.name},i),r.amount,r.reportableAmount,r.reportingBalance,
          exit?'퇴사 월 확인':'신고 잔액 확인']]:[];
      }),'신고 잔액을 확인하는 자료입니다. 제출 여부와 퇴사일이 없는 기록은 단정하지 않습니다.');
  },
  S049(c) {
    const rows=payouts(c);
    if(!rows.length)return table('대상|가불 과태료|급여 과태료|대조',[],'선택한 월의 급여 저장본이 없어 대조를 보류했습니다.');
    return table('대상|가불 과태료|급여 과태료|대조',c.data.advances.filter(r=>num(r.fines)>0||num(r.items?.fines)>0).map((r,i)=>{
      const paid=rows.filter(x=>x.workerId&&x.workerId===r.workerId&&x.teamId===r.teamId);
      const fine=sum(paid.flatMap(x=>[x.manualInput?.invoice?.fine,x.manualInput?.labor?.fine]).filter(x=>x!=null));
      const expected=num(r.fines??r.items?.fines);
      return [listName(r,i),expected,fine,fine===expected?'일치':'반영 확인 필요'];
    }).filter(r=>!c.narrow||r[3]!=='일치'),'가불 원장의 과태료와 저장된 급여의 세금계산서·노무 과태료 합계를 대조합니다.');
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
  return table('업무|기한|우선순위|상태|구분',rows.map(r=>[r.title,due(r),r.priority,r.status,!due(r)?'기한 없음':due(r)<c.day?'기한 지남':due(r)===c.day?'오늘':'내일 이후']),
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
  return table('대상|기간 내 마지막 출역|등록 해촉일|용도|검토 초안',w&&(!c.narrow||last!==retirement)?
    [[masked(w.name),last,retirement,purpose,retirement&&last===retirement?'위 대상자의 등록 해촉일은 '+retirement+'입니다.':'일자 대조 필요']]:[],
    '선택 기간의 마지막 출역일을 사용합니다. 공식 증명서로 발급되지 않습니다.');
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
    return table('메모|기한|우선순위|구분',c.data.memos.filter(x=>x.userId===c.access.uid&&open(x)&&within(due(x),c))
      .sort((a,b)=>c.narrow?byDue(a,b):Number(b.priority==='긴급')-Number(a.priority==='긴급')||byDue(a,b))
      .map(x=>[x.title||'제목 없는 메모',due(x),x.priority,due(x)<c.day?'기한 지남':'이번 주']));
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
    return evidence(c,'자산|원장 수량|제안 수량|변동',c.local.map(r=>{
      const ledger=c.data.welfare.find(x=>x.id===r.원장ID||x.assetId&&x.assetId===r.자산ID);
      return [r.자산명,ledger?.quantity,r.수량,sub(r.수량,ledger?.quantity)];
    }).filter(r=>!c.narrow||r[3]!==0),'본인 참여 복지 원장과 첨부한 원장ID·자산명·수량을 비교합니다.');
  },
};
