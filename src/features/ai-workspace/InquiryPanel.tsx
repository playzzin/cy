import React from 'react';
import {Inquiry,Waiting,monthFor} from './inquiry';
import './inquiry.css';
type Props={answer?:Inquiry;waiting?:Waiting;busy:boolean;pick:(value:string,label:string)=>void;ask:(q:string)=>void};
export function InquiryPanel({answer,waiting,busy,pick,ask}:Props){
  if(waiting)return <section className="cy-inquiry" aria-label="조회 월 선택">
    <strong>{waiting.pick?waiting.pick+' · ':''}어느 달을 확인할까요?</strong>
    <div>{[-2,-1,0].map(i=><button key={i} type="button" disabled={busy} onClick={()=>ask(monthFor(i))}>{monthFor(i)}</button>)}</div>
  </section>;
  if(!answer)return null;
  const {kind,month,sheet}=answer;
  return <section className="cy-inquiry" aria-label={sheet.title}>
    <header><strong>{sheet.title}</strong>{kind!=='roleMenu'&&kind!=='weekUsage'&&<span>{month}</span>}</header>
    <p>{sheet.note}</p>
    {sheet.columns.length>0&&(sheet.rows.length?<div className="cy-inquiry-scroll" tabIndex={0} role="region" aria-label="대조한 원본">
      <table><thead><tr>{sheet.columns.map(c=><th scope="col" key={c}>{c}</th>)}</tr></thead>
        <tbody>{sheet.rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j} data-label={sheet.columns[j]}>{typeof v==='number'?v.toLocaleString('ko-KR'):
            sheet.columns[j]==='형식'?({both:'엑셀과 PDF',xlsx:'엑셀',pdf:'PDF',none:'화면'} as Record<string,string>)[v]||v:v}</td>)}</tr>)}</tbody>
      </table></div>:<p role="status">이 조건에 해당하는 행이 없습니다.</p>)}
    {!!sheet.choices?.length&&<div>{sheet.choices.map(c=><button type="button" disabled={busy} key={c.value} onClick={()=>pick(c.value,c.label)}>{c.label}</button>)}</div>}
  </section>;
}
