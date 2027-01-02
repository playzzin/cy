import {stepsFor,stepLabel,stepSpec} from './work/planner.mjs';
import {audiences,highlights,valueText} from './work/presentation.mjs';

export function Process({job,report,access,state,go,disabled}){
  const steps=job.marginOrder||stepsFor(job,access);
  const apply=changes=>go({...job,follow:true,format:'',tabular:undefined,...changes});
  const fromAI=job.planned&&(!job.portfolio||stepsFor(job,access).join(',')===[...steps].sort((a,b)=>stepsFor(job,access).indexOf(a)-stepsFor(job,access).indexOf(b)).join(','));
  const items=fromAI?steps:stepsFor(job,access);
  return <section className="flow-box" aria-label="분석 계획">
    <div><b>{fromAI?'Gemini 점검 순서':'분석 순서'}</b>
      <small>{fromAI&&job.elapsed!=null?(job.elapsed/1000).toFixed(1)+'초 · ':''}권한 내 읽기 전용</small></div>
    <ol>{items.map((k,i)=>{
      const ready=job.flow?stepSpec(k).sources.every(s=>state[s]?.rows):!!report&&!report.error;
      return <li key={k}><button disabled={disabled||!job.flow||!ready} aria-pressed={job.focus===k}
        onClick={()=>apply({focus:k})}><span>{i+1}</span> {stepLabel(k)} <small>{ready?'✓':'…'}</small></button></li>;
    })}</ol>
    {job.flow&&<div><button disabled={disabled} onClick={()=>apply({focus:'',issues:false})}>전체 요약</button>
      <button disabled={disabled} aria-pressed={!!job.issues} onClick={()=>apply({issues:!job.issues})}>
        {job.issues?'모든 행 표시':'검토 후보만'}</button></div>}
  </section>;
}
export function StylePicker({job,go,disabled}){
  return <label className="style-select">보고 양식 <select disabled={disabled} value={job.audience||'standard'}
    onChange={e=>go({...job,audience:e.target.value,follow:true,format:job.format||''})}>
    {Object.entries(audiences).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>;
}
export function replySummary(r){
  if(r.sections)return r.sections.filter(s=>s.count||s.emptySources.length).slice(0,3)
    .map(s=>s.title+' '+(s.count?s.count+'행 검토':'')+(s.emptySources.length?(s.count?' · ':'')+s.sourceStatus:'')).join(' · ')||'점검 항목별 상세 결과를 확인하세요.';
  const {headline}=highlights(r);
  if(!headline)return '';
  return headline.name+(headline.total!=null?' 합계 '+valueText(headline.total):
    ' 범위 '+valueText(headline.min)+' ~ '+valueText(headline.max))+(headline.gap?' · 미확인 '+headline.gap+'행':'');
}
