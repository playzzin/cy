import React,{useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowRight,ArrowUpRight,ChevronDown,ClipboardCheck,FileClock,Lightbulb,Sparkles} from 'lucide-react';
import {Detail,Evidence,Group,Guide,kinds,status,time} from './precloseModel';

function TeamRow({row,group,month,link}:{row:Detail;group:Group|'';month:string;link:boolean}){
  const [show,setShow]=useState(true);
  const query=new URLSearchParams({month,teamId:row.id});
  const items=row.issues.filter(i=>!group||i.group===group);
  return <article className="pc-team">
    <div className="pc-line">
      <button type="button" className="pc-expand" onClick={()=>setShow(!show)} aria-expanded={show} aria-label={row.name+' 점검 내역'}>
        <ChevronDown size={17} style={{transform:show?'none':'rotate(-90deg)'}}/>
        <strong>{row.name}</strong><span className={'pc-state '+row.state}>{status[row.state]}</span><span>{items.length}건</span>
      </button>
      {link&&row.state!=='unavailable'&&<Link to={'/payroll/team-settlement?'+query.toString()}
        aria-label={month+' '+row.name+' 정산 원본 열기'}>정산 원본<ArrowUpRight size={15}/></Link>}
    </div>
    {show&&<>
      <p className="pc-context">{row.at?'근거 저장 '+time(row.at):'저장 시점 확인 필요'} · 현재 일보 {row.reports}건 · 근무 {row.workers}명 · 청구 {row.bills}건</p>
      {items.map((i,n)=><div key={n} className="pc-issue">
        <div className="pc-label"><b data-kind={i.group}>{kinds[i.group]}</b><strong>{i.label}</strong></div>
        <div className="pc-pair"><span><small>{i.group==='pay'||i.group==='papers'?'점검 기준':row.state==='confirmed'?'확정 당시':'저장 당시'}</small>{i.saved}</span>
          <ArrowRight aria-hidden size={16}/><span><small>{i.label.endsWith('저장본')?'상세 근거':'현재 원장'}</small>{i.live}</span></div>
        <p>{i.reason}</p>
        {i.refs?.length?<ul aria-label={i.label+' 대조 위치'}>{i.refs.map((ref,index)=><li key={index}>{ref}</li>)}</ul>:null}
      </div>)}
    </>}
  </article>;
}

export function PrecloseReport({data,guide,ask,disabled,link=true,title}:{data:Evidence;guide?:Guide;ask?:()=>void;disabled:boolean;link?:boolean;title:string}){
  const [group,filter]=useState<''|Group>('');
  const groups=Array.from(new Set(data.changed.flatMap(t=>t.issues.map(i=>i.group))));
  const rows=group?data.changed.filter(t=>t.issues.some(i=>i.group===group)):data.changed;
  if(!data.available)return <section className="pc-report pc-card" aria-label={title}>
    <div className="pc-empty"><FileClock size={30}/><h2>{data.month} 가상 정산 자료가 없습니다</h2>
      <p>{data.label}의 비교 근거가 없어 판단을 보류했습니다. 2026년 9월 예제로 점검해 보세요.</p></div>
  </section>;
  return <section className="pc-report" aria-label={title}>
    <div className="pc-summary pc-card">
      <div className="pc-line"><h2>{data.month.replace('-','년 ')}월 · {data.label}</h2><span>{title}</span></div>
      <div className="pc-figures">
        <div>점검 대상<strong>{data.total}<small>팀</small></strong></div>
        <div>확인 필요<strong>{data.changed.length}<small>팀</small></strong></div>
        <div>차이·누락 후보<strong>{data.count}<small>건</small></strong></div>
      </div>
      <div className="pc-track" aria-hidden><span style={{width:(data.changed.length/data.total*100)+'%'}}/></div>
      <p>확정 {data.confirmed}팀 · 미확정 {data.drafts}팀{data.total>data.confirmed+data.drafts?' · 근거 확인 '+(data.total-data.confirmed-data.drafts)+'팀':''} · 일치 {data.total-data.changed.length}팀</p>
    </div>
    {data.count===0?<div className="pc-card pc-empty"><ClipboardCheck size={29}/><h2>점검한 범위에서 차이가 없습니다</h2><p>정산 확정이나 실제 이체 여부는 담당자가 확인해야 합니다.</p></div>:<>
      <div className="pc-line pc-tools"><h2>확인할 팀</h2>{ask&&<button disabled={disabled} className="pc-gem" onClick={ask} type="button">
        <Sparkles size={15}/>Gemini 점검 순서 추천</button>}</div>
      {guide&&<div className="pc-guide"><strong><Lightbulb size={17}/>Gemini 추천 순서</strong><p>항목을 선택해 해당 내역만 볼 수 있습니다.</p>
        {guide.map(({group:k,text},n)=><button type="button" onClick={()=>filter(k)} key={k}><b>{n+1}. {kinds[k]}</b>{text}</button>)}</div>}
      <div className="pc-filters" role="group" aria-label="점검 항목 필터">
        <button type="button" aria-pressed={!group} onClick={()=>filter('')}>전체 {data.count}</button>
        {groups.map(k=><button type="button" key={k} aria-pressed={group===k} onClick={()=>filter(k)}>{kinds[k]}</button>)}
      </div>
      {rows.map(t=><TeamRow key={t.id} row={t} group={group} month={data.month} link={link}/>)}
    </>}
  </section>;
}
