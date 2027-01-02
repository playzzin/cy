import {ChevronRight, ArrowLeftRight, SearchCheck} from 'lucide-react';
import {canCompare,siteScope} from './work/scope.mjs';
import {shiftMonth} from './work/memory.mjs';

export function explanation(job,report){
  if(!job.explain||!report?.rows.length||report.missing.length)return '';
  if(job.monthCompare){
    const readable=report.rows.filter(r=>Number.isFinite(r[3])).sort((a,b)=>Math.abs(b[3])-Math.abs(a[3]));
    const first=readable[0];
    if(job.id==='S029'||job.id==='S041'){
      const unit=job.id==='S041'?'공수':'건';
      return first?first[0]+' 기준 전월 '+first[1]+unit+'에서 이번 달 '+first[2]+unit+'로 집계됐습니다. 두 달의 상세 내역은 보고서에서 확인하세요.':
        '원본이 없거나 분류가 불확실해 두 달의 차이를 판단할 수 없습니다.';
    }
    return first?(first[3]?first[0]+'의 검토 후보가 '+first[1]+'건에서 '+first[2]+'건으로 바뀌었습니다.':'비교 가능한 항목의 건수는 같습니다. ')+
      ' 두 달의 대상이 다를 수 있습니다. 항목별로 일보와 급여 원본을 대조하세요.':'두 달에 모두 확인된 항목이 없어 증감을 판단할 수 없습니다.';
  }
  if(job.flow==='pay'||job.id==='S053'){
    const gap=report.sections?.find(s=>s.code==='S053')||(!job.flow||job.focus==='S053'?report:null);
    const idx=gap?.columns.indexOf('차이');
    const diffs=gap?.rows.map(r=>r[idx]).filter(Number.isFinite)||[];
    return (diffs.length?'급여 공수가 일보보다 큰 건 '+diffs.filter(n=>n>0).length+'건, 작은 건 '+diffs.filter(n=>n<0).length+'건입니다. ':
      '팀과 작업자 ID로 월별 일보와 급여를 대조했습니다. ')+
      '미연결 건은 차이로 확정하지 않습니다. 일보의 현장별 출역과 급여대장의 대상 월을 확인하세요.';
  }
  if(job.id==='S041')return '지원 방향은 소속 팀과 현장 시공사로 나눕니다. 공수와 단가를 곱하고 단가가 없으면 일보 금액을 확인합니다.';
  return report.summary||report.note||'항목별 점검 기준과 원장 시각을 확인하세요.';
}

export function FollowActions({job,report,go,run,disabled}){
  if(job.preview||job.basisOnly||job.tabular||!report)return null;
  const apply=patch=>go({...job,follow:true,format:'',explain:false,...patch});
  const missing=!!report.missing.length;
  const prior=shiftMonth(job.from,-1);
  const summary=job.flow&&!job.focus&&!job.monthCompare&&report.sections;
  const filter=report.controls?.find(x=>x.key==='site'&&x.options?.length>1&&!x.selected);
  const first=filter?.options[0];
  return <>
    {summary&&!missing&&<div className="checks-list" aria-label="검토 항목">
      {summary.map(s=><button type="button" key={s.code} disabled={disabled} onClick={()=>apply({focus:s.code})}>
        <span>{s.title}<small>{s.sourceStatus||s.review||s.summary||(s.count?'검토 후보를 눌러 원본과 대조하세요.':s.rows.length?'점검 완료':'해당 조건 결과 없음')}</small></span>
        <b>{s.count?s.count+'건':s.sourceStatus||s.review?'확인 필요':'상세'}</b><ChevronRight size={16}/>
      </button>)}
    </div>}
    <div className="answer-tools" role="group" aria-label="이 결과에서 계속하기">
      {job.focus&&<button disabled={disabled} onClick={()=>apply({focus:''})}>전체 요약으로</button>}
      {job.flow&&!missing&&!job.monthCompare&&<button disabled={disabled} onClick={()=>apply({issues:!job.issues})}>
        <SearchCheck size={16}/>{job.issues?'전체 내역':'문제만 보기'}</button>}
      {canCompare(job)&&(!missing||job.monthCompare)&&<button disabled={disabled} onClick={()=>apply({monthCompare:!job.monthCompare})}>
        <ArrowLeftRight size={16}/>{job.monthCompare?'비교 닫기':Number(prior.from.slice(5,7))+'월과 비교'}</button>}
      {job.portfolio&&!!report.rows.length&&<>
        <button disabled={disabled} onClick={()=>run('비용 구조 보여줘')}>주요 비용 보기</button>
        {!job.compare&&<button disabled={disabled} onClick={()=>run('전월과 비교해줘')}>전월 비교</button>}
      </>}
      {!missing&&first&&!job.monthCompare&&<button disabled={disabled} onClick={()=>apply({selectedSiteId:first[0],siteName:''})}>{first[1].split(' · ')[0]}만 보기</button>}
      {siteScope(job)&&(job.siteName||job.selectedSiteId||job.team||job.selectedTeamId)&&
        <button disabled={disabled} onClick={()=>apply({siteName:'',selectedSiteId:'',team:'',selectedTeamId:''})}>전체 범위 보기</button>}
      {!missing&&report.rows.length>0&&(siteScope(job)||job.flow)&&<button disabled={disabled}
        onClick={()=>apply({explain:!job.explain})}>{job.explain?'설명 닫기':'이유 보기'}</button>}
    </div>
    {job.explain&&!missing&&<p className="why-note" role="status">{explanation(job,report)}</p>}
  </>;
}
