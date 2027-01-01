import React from 'react';
import {ArrowRight,Check,CircleAlert,FileCheck2,LoaderCircle,Pause,Layers} from 'lucide-react';
import type {Progress} from './compoundRun';
import './batchProgress.css';

const status={done:'완료',attention:'대조 결과 확인',review:'직접 검토',clarify:'입력 필요',closed:'검토 종료',
  running:'처리 중',failed:'중단',waiting:'대기'};
export function BatchProgress({state,busy,select,proceed,retry}:{
  state:Progress;busy:boolean;select:(index:number)=>void;proceed:()=>void;retry:(value:string)=>void;
}){
  const {batch:{jobs},items,selected,running,failed}=state;
  const done=items.filter(t=>t.state==='done'||t.state==='attention').length;
  const last=items.at(-1);
  const waiting=last&&['review','closed'].includes(last.state)&&items.length<jobs.length;
  return <section className="cy-batch" aria-label="복합 업무 진행 상황">
    <header><Layers size={18} aria-hidden/><strong>업무 순서</strong>
      <span role="status">{jobs.length}개 중 {done}개 완료</span></header>
    <ol>{jobs.map((job,index)=>{
      const item=items.at(index);
      const code=item?.state??(failed===index?'failed':running===index?'running':'waiting');
      const Icon=code==='running'?LoaderCircle:code==='done'?Check:code==='waiting'?undefined:
        code==='review'||code==='closed'?Pause:CircleAlert;
      return <li key={index} data-state={code}>
        <button type="button" disabled={busy||!item} aria-pressed={selected===index} onClick={()=>select(index)}>
          <span className="cy-batch-number">{Icon?<Icon size={16} aria-hidden/>:index+1}</span>
          <span className="cy-batch-desc"><strong>{job.title}</strong>
            <small>{item?.summary||job.text}</small>
            {!!item?.files.length&&<small className="cy-batch-file"><FileCheck2 size={14} aria-hidden/>
              {item.files.map(file=>file.format==='xlsx'?'엑셀':'PDF').join(' · ')} · {item.files.some(f=>f.requested)?'다운로드 요청됨':'원본 일치'}</small>}</span>
          <span className="cy-batch-flag">{status[code]}</span>
        </button>
      </li>;
    })}</ol>
    {failed!==undefined?<p>후속 업무는 실행하지 않았습니다.
      <button type="button" disabled={busy} onClick={()=>retry(jobs.slice(failed).map(j=>j.text).join(', '))}>남은 요청 수정</button></p>:
      waiting?<p>검토 항목은 자동 처리하지 않습니다.
        <button type="button" disabled={busy} onClick={proceed}>{last?.state==='closed'?'다음 업무 계속':'검토 보류하고 다음 업무'} <ArrowRight size={14}/></button></p>:
      last?.state==='clarify'?<p>위 조건을 확인해 주세요. 남은 업무는 실행하지 않았습니다.
        <button type="button" disabled={busy} onClick={()=>retry(jobs.slice(items.length-1).map(j=>j.text).join(', '))}>남은 요청 수정</button></p>:
      !!items.length&&!busy&&<p>업무를 선택하면 해당 결과를 확인하고 이어서 요청할 수 있습니다.</p>}
    {selected>=0&&items[selected]?.comparison&&<div className="cy-batch-compare">
      <h3>{items[selected].comparison!.title}</h3>
      {items[selected].comparison!.metrics.map(([name,value],i)=><p key={i}>{name} <strong>{value}</strong></p>)}
      <div><table><thead><tr>{items[selected].comparison!.columns.map((name,i)=><th key={i}>{name}</th>)}</tr></thead>
        <tbody>{items[selected].comparison!.rows.map((row,i)=><tr key={i}>
          {row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>
      <p>{items[selected].comparison!.note}</p>
    </div>}
  </section>;
}
