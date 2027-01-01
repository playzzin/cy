import React,{useState} from 'react';
import {practiceExamples} from './practiceExamples';
import {Review} from './benchRequest';
import {ReviewInspector} from './ReviewInspector';
import {ScanAttachment} from './ScanAttachment';
import './inquiry.css';
import './labWork.css';

type Props={recheck:()=>void;choose:(text:string)=>void;pending:boolean;value:Review;busy:boolean;change:(field:string,value:string)=>void;output:()=>void;approve:()=>void;read:()=>void;close:()=>void};
export function BenchPanel({recheck,value,busy:working,change,approve,read,close,output,choose,pending}:Props){
  const busy=working||pending;
  const next=practiceExamples.find(r=>r.id===value.job)?.next;
  const {plan,fields,revision,day,receipt,evidence,verified}=value;
  const [draft,setDraft]=useState<Record<string,string>>({});
  const edited=Object.keys(draft).some(k=>draft[k]!==fields[k]);
  return <section className="cy-inquiry cy-lab" aria-label={plan.title}>
    <header><strong>{plan.title}</strong><button type="button" disabled={working} onClick={close}>검토 닫기</button></header>
    <p>DEV 실습 원장 · {day} · 버전 {revision}</p>
    <p>{plan.note}</p>
    {pending&&<p role="status">현재 결과는 이전 조건입니다. 새 조건을 확인한 뒤 다시 조회하세요.</p>}
    {value.scans?.length&&<ScanAttachment samples={value.scans} selected={fields.attachment} disabled={busy} attach={id=>change('attachment',id)}/>}
    {(plan.controls||[]).filter(c=>c.key!=='attachment').map(({key,title,options,multi,hint})=>{
      const current=fields[key]||'';
      if(options&&multi){
        const picked=current.split(',').filter(Boolean);
        return <fieldset key={key} disabled={busy}><legend>{title}</legend>
          {options.length===0&&<p>선택할 수 있는 항목이 없습니다.</p>}
          {options.map(([id,label])=><label key={id}><input type="checkbox" checked={picked.includes(id)} onChange={e=>
            change(key,(e.target.checked?[...picked,id]:picked.filter(v=>v!==id)).join(','))}/>{label}</label>)}</fieldset>;
      }
      return <label key={key}>{title}
        {options?<select disabled={busy} value={current} onChange={e=>change(key,e.target.value)}>
          <option value="">선택하세요</option>
          {options.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>:
          <span><input disabled={busy} value={draft[key]??current} placeholder={hint} maxLength={180} onChange={e=>setDraft({...draft,[key]:e.target.value})}/>
            <button type="button" disabled={busy||draft[key]===undefined} onClick={()=>change(key,draft[key])}>조건 적용</button></span>}
      </label>;
    })}
    {plan.inspector&&!busy&&<ReviewInspector item={plan.inspector} recheck={recheck}/>}
    {plan.rows.length>0?<div className="cy-inquiry-scroll" role="region" tabIndex={0} aria-label="가상 원장 대조 결과">
      <table><thead><tr>{plan.columns.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead>
        <tbody>{plan.rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j} data-label={plan.columns[j]}>{typeof v==='number'?v.toLocaleString('ko-KR'):v}</td>)}</tr>)}</tbody>
      </table></div>:<p>현재 선택에 해당하는 행이 없습니다.</p>}
    {!!value.previews?.length&&!busy&&<section aria-label="대조한 가상 원본" className="cy-lab-proof">
      <h4>원본 대조 · 가상 실습 자료</h4>
      <p>{['S077','S080'].includes(value.job)?'각 구역의 발행본과 최신본입니다. 쪽 번호와 변경 위치를 확인하세요.':
        '실습용으로 만든 그림입니다. 실제 현장 사진이나 공사 실적으로 사용할 수 없습니다.'}</p>
      <div>{value.previews.map(p=><figure key={p.id}>
        <img loading="lazy" src={'data:image/png;base64,'+p.png} alt={p.caption+' 가상 원본'}/>
        <figcaption>{p.caption}</figcaption>
      </figure>)}</div>
    </section>}
    {next&&!receipt&&<button type="button" className="cy-lab-next" disabled={working||edited} onClick={()=>choose(next)}>
      <span>이어서 물어보기 · 입력란에 넣기</span>{next}</button>}
    {plan.file&&<button type="button" disabled={busy||edited||!plan.rows.length} onClick={output}>
      원장 대조 후 {plan.file==='xlsx'?'엑셀':'PDF'} 받기</button>}
    {plan.approval&&<div><strong>{plan.approval}</strong>
      <p>선택 대상을 확인한 뒤 승인하면 가상 원장에 한 번 반영합니다.</p>
      <button type="button" className="cy-approve" disabled={busy||edited} onClick={approve}>확인 후 가상 원장에 반영</button></div>}
    {receipt&&<div role="status"><strong>{verified?'원장 재조회 일치':'접수 결과를 다시 확인하세요.'}</strong>
      <p>접수번호 {receipt}</p>{evidence&&<p>반영 {evidence.length}건 · {evidence.join(', ')}</p>}
      <button disabled={working} onClick={read}>접수 결과 다시 확인</button></div>}
  </section>;
}
