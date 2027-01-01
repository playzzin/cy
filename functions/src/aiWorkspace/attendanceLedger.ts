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
  // The daily analysis filter type supports equality only. A negated target
  // cannot be expressed by adding it as an inclusion or dropping the filter.
  const scopeText=q.replace(/(?:금액|산출액|노무비|단가)(?:을|를|은|는)?(?:제외하고|제외|빼고|없이)/g,'');
  if(/제외|뺀|빼|빼고|빼구|빼줘|빼서|말고|말구|제회|외에|이외|나머지|빼면|대신|빼주세요/.test(scopeText))
    return hold('일보 산출액은 제외할 대상을 필터로 적용할 수 없습니다. 포함할 현장과 팀을 지정해 주세요.');
  if(!canReadAmounts&&(pay||plan.report.includeAmount||follow&&previous?.report.includeAmount))
    throw new https.HttpsError('permission-denied','일보 산출액 조회 권한이 필요합니다.');
  if(plan.dataset!=='dailyReports'||!['aggregate','export'].includes(plan.operation)||asksForWorker(q))
    return hold('요청한 원장과 집계 단위를 확인해 주세요.');
  if(pay&&!/일보|산출액|단가/.test(q)&&!/금액(?:을|은)?(?:제외|빼|없이)/.test(q))return hold('일보 단가 × 공수로 계산한 산출액을 원하시나요?');
  const omit=/금액(?:을|은)?(?:제외|빼|없이)/.test(q);
  if(omit?plan.report.includeAmount:(pay||follow&&previous?.report.includeAmount)&&!plan.report.includeAmount)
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
  // A grouping is not a filter. Compare the exact filter set in both directions
  // and resolve new labels against the authorized catalog before reading time sheets.
  const prior=follow&&previous?previous.filters:[];
  const canonical=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'');
  const words=q.replace(/그중에서|그중|그결과중|이중|여기서|같은조건으로|지지난달|지난달|저번달|이번달|전월|오늘|어제|(?:\d{4}년)?\d{1,2}월/g,' ')
    .replace(/작업자소속팀|소속팀|담당팀|(?:전체|모든|각)(?:현장|팀)|(?:팀|현장)(?:별|마다)|팀별시트/g,' ');
  const labels=Array.from(words.matchAll(/([가-힣a-z0-9_-]+?(현장|팀))(?=만|으로|의|을|를|에|및|과|와|도|공수|[\s,.]|$)/g),m=>({name:m[1],entity:m[2]==='현장'?'site':'team'}));
  for(const target of labels){
    if(!plan.filters.some(f=>f.entity===target.entity&&canonical(f.name)===target.name))
      return hold('지정한 팀이나 현장을 찾지 못했습니다. 대상을 다시 확인해 주세요.');
  }
  const filters=plan.filters.map(f=>{
    const existing=prior.find(old=>old.entity===f.entity&&old.id===f.id);
    if(existing)return existing;
    if(!labels.some(t=>t.entity===f.entity&&t.name===canonical(f.name)))
      return hold('요청하지 않은 대상이 추가되어 조회를 멈췄습니다. 팀과 현장을 확인해 주세요.');
    // Never let an invented ID pick one of multiple authorized names.
    return {...f,id:''};
  });
  plan={...plan,filters};
  if(split)return {...plan,report:{...plan.report,splitByGroup:true}};
  return plan;
}
