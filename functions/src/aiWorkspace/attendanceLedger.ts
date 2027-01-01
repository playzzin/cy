import type {AiPlan} from './contract';
import {https} from 'firebase-functions/v1';
import {WorkspaceError} from './domain';
import {asksForWorker} from './reportScope';

// These namespace rules only apply to the shared emulator, where payroll
// exercises and site time sheets intentionally use the same collection.
export function isLabAttendance(id:string,row:Record<string,unknown>){
  return !row.deletedAt&&!row.isDeleted&&row.status==='confirmed'&&row.practice!=='payrollClose-v1'&&
    (row.companyId==='home'||!row.companyId&&/^(r[123]|lab20\d\d-\d\d-\d\d)$/.test(id));
}

const hold=(message:string):never=>{throw new WorkspaceError('failed-precondition',message);};
export function checkDailyAnalysis(text:string,plan:AiPlan,previous:AiPlan|undefined,canReadAmounts:boolean){
  const q=text.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  const split=/팀별(?:로)?(?:시트|탭)|시트(?:를)?팀별/.test(q);
  const pay=/산출액|노무비|단가|금액/.test(q)&&/공수|현장별|팀별|일보|출역/.test(q)&&!/정산|청구|자재|지원/.test(q);
  const regroup=/소속팀|담당팀/.test(q);
  const follow=!!previous&&previous.dataset==='dailyReports'&&(/^(?:그중|이중|그결과|여기서|그걸|이걸|같은조건)/.test(q)||regroup||split||plan.operation==='export');
  if(!pay&&!follow&&!split&&!regroup||plan.operation==='clarify')return plan;
  if(!canReadAmounts&&(pay||plan.report.includeAmount||follow&&previous?.report.includeAmount))
    throw new https.HttpsError('permission-denied','일보 산출액 조회 권한이 필요합니다.');
  if(plan.dataset!=='dailyReports'||!['aggregate','export'].includes(plan.operation)||asksForWorker(q))
    return hold('요청한 원장과 집계 단위를 확인해 주세요.');
  if(pay&&!/일보|산출액|단가/.test(q))return hold('일보 단가 × 공수로 계산한 산출액을 원하시나요?');
  if(pay&&!plan.report.includeAmount||follow&&previous?.report.includeAmount&&!plan.report.includeAmount&&!/금액(?:을)?(?:제외|빼|없이)/.test(q))
    return hold('일보 금액을 포함하지 않은 결과여서 조회를 보류했습니다.');
  if(/현장별/.test(q)&&plan.groupBy!=='site'||/소속팀/.test(q)&&plan.groupBy!=='workerTeam'||
    /담당팀/.test(q)&&plan.groupBy!=='responsibleTeam'||split&&!['responsibleTeam','workerTeam'].includes(plan.groupBy))
    return hold('작업자 소속팀과 현장 담당팀 중 어느 기준으로 나눌까요?');
  if(follow&&previous){
    if(!/지난달|저번달|이번달|기간|\d+월|\d+일|오늘|어제/.test(q)&&
       (previous.range.startDate!==plan.range.startDate||previous.range.endDate!==plan.range.endDate))
      return hold('이전 조회 기간과 다릅니다. 적용할 기간을 확인해 주세요.');
    for(const old of previous.filters){
      if(!plan.filters.some(f=>f.entity===old.entity&&f.id===old.id))
        return hold('기존 대상이 달라질 수 있습니다. 새 조회에서 대상을 명시해 주세요.');
    }
    if(split&&previous.groupBy!==plan.groupBy)return hold('기존 집계 기준을 유지한 뒤 시트를 나누어 주세요.');
  }
  for(const [entity,names] of [['site',q.match(/[a-z]현장/g)],['team',q.match(/\d+팀/g)]] as const){
    if(names?.some(name=>!plan.filters.some(f=>f.entity===entity&&f.name.replace(/\s/g,'').toLowerCase()===name)))
      return hold('지정한 팀이나 현장을 찾지 못했습니다. 대상을 다시 확인해 주세요.');
  }
  if(split)return {...plan,report:{...plan.report,splitByGroup:true}};
  return plan;
}
