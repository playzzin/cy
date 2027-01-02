import {active,arr,clean,dailyRows,siteName,txt,sub,sum} from './common.mjs';
import {shiftMonth} from './memory.mjs';

const compact=x=>txt(x).normalize('NFKC').replace(/\s+/g,'').toLowerCase();
export const payScope=j=>!!j&&!j.preview&&(j.flow==='pay'||!j.flow&&j.id==='S053');
export const siteScope=j=>payScope(j)||!!j&&!j.flow&&!j.preview&&['S041','S029'].includes(j.id);
export const canCompare=j=>siteScope(j)&&!j.basisOnly&&j.from?.endsWith('-01')&&j.to===shiftMonth(j.from,0).to;
const finish=/(?:으로|로|만)?(?:다시)?(?:골라줘|해줘|바꿔줘|조회해줘|보여줘|알려줘|봐줘)?$/;

// A spoken name is a search term. Only a unique match may bind it to an ID.
export function scopeFollow(q,prev,format){
  if(!prev||prev.preview||!q)return;
  const next=patch=>({...prev,follow:true,tabular:undefined,format:format||'',...patch});
  const s=q.replace(/^(?:그중에서|그중에|그중|여기서|거기서|이중)/,'');
  if(canCompare(prev)){
    const month=s.match(/^(전월|지난달|이전달|(?:20\d\d년)?\d{1,2}월)(?:과|이랑|랑|하고|대비)?비교(?:해줘|해봐|해서보여줘)?$/);
    if(month){
      const prior=shiftMonth(prev.from,-1).from;
      if(month[1].endsWith('월')&&/^\d/.test(month[1])&&month[1].replace(/(^|년)0/,'$1')!==Number(prior.slice(5,7))+'월'&&
        month[1].replace(/년0/,'년')!==prior.slice(0,4)+'년'+Number(prior.slice(5,7))+'월')return null;
      return next({monthCompare:true});
    }
    if(/^(전월)?비교(닫기|해제|그만)$/.test(s))return next({monthCompare:false});
  }
  if(/^(?:왜(?:이팀들이?|이렇게|이만큼|금액이|공수가|급여가)?(?:낮은거야|낮아|높아|달라|달라졌어|차이가?나(?:요|는거야|는거죠)?|이래|그런거야|그래|줄었어|늘었어)|(?:차이|변동)?(?:원인|이유)(?:이뭐야|분석해줘|알려줘|보여줘))$/.test(s)){
    if(prev.portfolio)return next({mode:'why'});
    if(prev.flow||siteScope(prev))return next({explain:true});
  }
  if(!siteScope(prev))return;
  if(/^(전체보기|전체범위보기|전체현장|모든현장)(?:으로|을|다시|보여줘)*$/.test(s))
    return next({siteName:'',selectedSiteId:'',...(/전체보기|전체범위/.test(s)?{team:'',selectedTeamId:''}:{})});
  const short=s.replace(finish,'');
  if(payScope(prev)&&/^(전체|모든|전)팀$/.test(short))return next({team:'',selectedTeamId:''});
  if(payScope(prev)&&/^\d{1,3}팀$/.test(short))return next({team:short,selectedTeamId:''});
  const named=short.match(/^([\p{L}\d._()-]{2,40}?)(?:현장)?(\d{1,3}팀)?$/u);
  if(!named||!(/현장(?:\d+팀)?$/.test(short)||/^(안산|인천|서울|수원|평택|부산|대전|화성|시흥|용인|성남|광주|대구|천안|울산|김포)(?:\d{1,3}팀)?$/.test(short))||
    /(?:전체|모든|선택|이전|문제|현장별|첫번째|부족|일보|출역|외부지원|출장|가장|같은|어제|오늘|비교|다른|급여|미결|\d+월)/.test(named[1]))return;
  return next({siteName:named[1],selectedSiteId:'',...(named[2]?{team:named[2],selectedTeamId:''}:{})});
}

// Explicit site attached to a supported first request. Never discard the rest.
export function takeSite(q){
  const match=q.match(/^((?:(?:20\d\d년)?\d{1,2}월|20\d\d-\d\d|지난달|이번달|전월)?(?:외부지원|급여마감|미승인경비|급여공수|급여분석|경비검토)?)([\p{L}\d._()-]{2,40}?)현장(?!별)(?:만|의|에서)?(.*)$/u);
  if(!match||!/(외부지원|급여마감|미승인경비|급여공수|급여분석|경비검토)/.test(q)||/전체|모든|여러|같은|간곳|온곳|외부지원|급여마감|미승인경비|급여공수|급여분석|경비검토|월$/.test(match[2]))return;
  return {query:match[1]+match[3],siteName:match[2]};
}

export function validSupport(q){
  // This is a closed vocabulary, including the supported grouping and direction.
  // Reject unparsed qualifiers (thresholds, names, exclusions) before routing.
  if(!/외부지원|외부노무/.test(q)||/내부지원/.test(q))return true;
  const rest=q.replace(/(?:20\d\d년)?\d{1,2}월(?:\d{1,2}일)?|20\d\d[.-]\d{1,2}(?:[.-]\d{1,2})?|이번달|지난달|전월|금월/,'')
    .replace(/\d{1,3}팀|전체팀|전팀|모든팀/,'')
    .replace(/외부지원|외부노무|간곳|온곳|지원간|지원온|간내역|온내역|양쪽|양방향|현장별|팀별|월별|팀단위|소속별|전체|노무내역서?|노무비|일자별|내역서?|금액|공수|상세|현황|합계|노무|분리|구분|정리|분석|조회|나눠|목록|비교|집계|확인|계산|보여줘|알려줘|뽑아줘|만들어줘|해줘|열어줘|찾아줘|다시|그중|기준|각각|해서|하고|으로|간|온|과|와|및|의|를|을|은|는|에|로|도|만|줘|,|·/g,'');
  return !rest&&!/(?:제외|말고|빼|이상|이하|일자별|소속별)/.test(q);
}

function pick(kind,job,entries,controls,missing){
  const site=kind==='site',label=site?'현장':'팀';
  const id=site?job.selectedSiteId:job.selectedTeamId;
  const term=compact(site?job.siteName:job.team);
  const options=new Map();
  for(const [key,name] of entries)if(key&&txt(name))options.set(String(key),clean(name));
  const exact=[...options].filter(([,v])=>compact(v)===term);
  const hits=id?[...options].filter(([k])=>k===id):term?
    exact.length||!site?exact:[...options].filter(([,v])=>compact(v).includes(term)):[];
  const selected=hits.length===1?hits[0][0]:'';
  if((id||term)&&!selected)missing.push(hits.length>1?label+' '+hits.length+'개가 일치합니다. 하나를 선택해 주세요.':label+'을 찾지 못했습니다. 조건을 다시 선택해 주세요.');
  const items=hits.length>1?hits:[...options];
  controls.push({key:kind,label,options:items.map(([k,n],i)=>[k,n+' · '+(i+1)]),optional:true,selected,unresolved:!!(id||term)&&!selected});
  return selected?{id:selected,name:options.get(selected)}:null;
}
export function restrictScope(job,data){
  const controls=[],missing=[],notes=[];
  const daily=arr(data.daily).filter(active);
  const sites=(job.id==='S029'?data.expenses:daily).filter(active).map(r=>[r.siteId,siteName(r)]);
  const place=pick('site',job,sites,controls,missing);
  const result={...data};
  let team;
  if(place)notes.push('현장 '+place.name);
  if(payScope(job)){
    const rows=dailyRows(data);
    const pay=arr(data.payroll).flatMap(p=>arr(p.rows).map(r=>[r.teamId||p.teamId,r.teamName||p.teamName]));
    team=pick('team',job,[...pay,...rows.map(r=>[r.team,r.teamName])],controls,missing);
    if(team)notes.push('팀 '+team.name);
    if(team||place){
      const pair=(t,w)=>t&&w?JSON.stringify([String(t),String(w)]):null;
      const people=new Set(rows.filter(r=>place&&String(r.site)===place.id).map(r=>pair(r.team,r.worker)).filter(Boolean));
      const include=(t,w)=>(!team||String(t)===team.id)&&(!place||people.has(pair(t,w)));
      // Payroll is monthly. Keep other jobsites of exactly those workers, or
      // we would create a fictitious difference to their monthly pay records.
      result.daily=daily.map(r=>({...r,workers:arr(r.workers).filter(w=>include(w.workerTeamId||w.teamId||r.teamId,w.workerId))})).filter(r=>r.workers.length);
      result.payroll=data.payroll.map(p=>({...p,rows:arr(p.rows).filter(r=>include(r.teamId||p.teamId,r.workerId))})).filter(p=>p.rows.length);
      if(data.advances)result.advances=data.advances.filter(r=>include(r.teamId,r.workerId));
      if(place)notes.push('해당 현장에 출역한 팀·작업자의 월 전체 공수와 급여를 대조합니다. 다른 현장 근무도 포함하며 현장별 지급액으로 사용할 수 없습니다.');
    }
  }else if(place){
    if(data.expenses)result.expenses=data.expenses.filter(r=>String(r.siteId)===place.id);
    if(data.daily)result.daily=daily.filter(r=>String(r.siteId)===place.id);
  }
  return {data:result,controls,missing,note:notes.join(' · '),team,place};
}

export function scopedResult(report,scope){
  const note=[scope.note,report.note].filter(Boolean).join(' · ');
  const missing=[...scope.missing,...report.missing];
  const controls=[...report.controls,...scope.controls];
  if(missing.length)return {...report,rows:[],sections:undefined,controls,missing,note:scope.note,basis:undefined,summary:''};
  const decorate=part=>({...part,note:[scope.note,part.note].filter(Boolean).join(' · ')});
  return {...report,note,controls,missing,...(report.sections?{sections:report.sections.map(decorate)}:{}),
    ...(report.basis?{basis:decorate(report.basis)}:{})};
}

// Compare identical scopes by ID, never by the display order of a dropdown.
// Different payroll tests count different units and must not be summed.
export function compareMonths(job,current,prior,analyze){
  if(current.missing.length)return current;
  const chosen=k=>current.controls.find(c=>c.key===k)?.selected||'';
  const other=shiftMonth(job.from,-1);
  const past=analyze({...job,...other,monthCompare:false,team:'',siteName:'',
    selectedTeamId:chosen('team'),selectedSiteId:chosen('site')},prior);
  const name=job.from.slice(0,7),was=other.from.slice(0,7);
  const parts=r=>r.sections||[r];
  const reason=p=>p.missing.length||p.sourceStatus||p.partialSources||p.emptySources?.length||
    (!p.rows.length&&p.review);
  const before=parts(past);
  const metric=job.id==='S041'?'공수':job.id==='S029'?'건수':'';
  const measure=p=>{
    if(!p||reason(p)||p.unclassified)return null;
    if(!metric)return p.count??p.rows.length;
    if(!p.rows.length)return 0;
    if(job.id==='S029'&&(job.expenseReview||job.narrow))return p.rows.length;
    const index=p.columns.indexOf(metric);
    return index<0?null:sum(p.rows.map(row=>row[index]));
  };
  const rows=parts(current).map(part=>{
    const old=before.find(v=>v.code===part.code);
    const a=measure(old),b=measure(part);
    return [part.title,a??'비교 보류',b??'비교 보류',sub(b,a)??'확인 필요'];
  });
  const detail=(r,m)=>parts(r).map(p=>({...p,title:m+' · '+p.title}));
  const missing=past.missing.length?['전월의 동일한 팀·현장을 찾지 못했습니다. 비교를 닫고 조회 조건을 확인하세요.']:[];
  return {...current,missing,title:current.title+' · 전월 비교',separateCounts:true,summary:'',
    columns:['검토 항목',was+' '+(metric||'후보'),name+' '+(metric||'후보'),metric==='공수'?'증감(공수)':'증감(건)'],rows:missing.length?[]:rows,
    sections:missing.length?[]:[...detail(current,name),...detail(past,was)],
    note:was+' → '+name+' 월별 '+(metric||'검토 후보')+'입니다. 자료가 부족한 항목은 비교를 보류합니다. '+current.note,
    basis:undefined};
}
