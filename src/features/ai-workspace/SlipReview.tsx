import React,{useState} from 'react';
import {AlertCircle,ArrowRight,Check,CheckCircle2,FileCheck2,RotateCcw} from 'lucide-react';
import {Analysis,Match,money,Preview,RecordView,Row,stamp} from './materialSlipModel';

type PhaseProps={busy:boolean;back:()=>void};
const count=(v:number|null)=>v===null?'—':v.toLocaleString('ko-KR');
export function CheckRows({data,selected,choose,preview,busy,back}:PhaseProps&{
  data:Analysis;selected:number[];choose:(rows:number[])=>void;preview:()=>void;
}){
  const [issuesOnly,filter]=useState(false);
  const eligible=data.matches.filter(m=>!m.issue).map(m=>m.line);
  const issues=data.matches.length-eligible.length;
  const amount=data.matches.filter(m=>selected.includes(m.line)).reduce((n,m)=>n+m.amount,0);
  const all=eligible.length===selected.length;
  return <>
    <div className="ms-pair">
      <h2>품목 대조</h2>
      <span className="ms-tag">{data.mode==='source'?'가상 원본 대조':'Gemini 판독'}</span>
    </div>
    <p className="ms-help">주문 {data.sheet.order}에 연결된 입고를 뺀 잔량입니다. 품목과 단위를 직접 확인하세요.</p>
    <div className="ms-stats">
      <div>전체<strong>{data.matches.length}건</strong></div><div>입고 가능<strong>{eligible.length}건</strong></div>
      <div>보류<strong>{issues}건</strong></div>
    </div>
    <div className="ms-pair ms-tools">
      <button disabled={busy||!eligible.length} onClick={()=>{filter(false);choose(all?[]:eligible);}}>
        {eligible.length&&all?'선택 해제':'입고 가능 전체 선택'}</button>
      <button disabled={busy||!issues} aria-pressed={issuesOnly} onClick={()=>filter(!issuesOnly)}>
        {issuesOnly?'전체 보기':'보류만 보기'}</button>
    </div>
    {data.matches.map((m,i)=>{
      if(issuesOnly&&!m.issue)return null;
      const r=data.sheet.rows[i],checked=selected.includes(m.line);
      return <label className="ms-line" key={m.line} data-state={m.issue?'hold':checked?'checked':'ready'}>
        <input type="checkbox" disabled={busy||!!m.issue} checked={checked} aria-label={r.itemName+' 선택'}
          onChange={()=>choose(checked?selected.filter(id=>id!==m.line):[...selected,m.line])}/>
        <span className="ms-desc">
          <span className="ms-pair"><strong>{r.itemName}</strong><b>{r.quantity} {r.unit}</b></span>
          <span className="ms-pair"><span>{r.spec}</span><span>{money(r.unitPrice)} × {r.quantity} · {money(m.amount)}</span></span>
          <span className="ms-amounts">
            <span>주문 <b>{count(m.ordered)}</b></span><span>기입고 <b>{count(m.received)}</b></span>
            <span>잔량 <b>{count(m.remaining)}</b></span>
          </span>
          {m.issue?<span className="ms-issue"><AlertCircle size={15}/>{m.issue}</span>:
            <span className="ms-good"><Check size={14}/>입고 후 잔량 {(m.remaining??0)-r.quantity} {r.unit}</span>}
        </span>
      </label>;
    })}
    <div className="ms-actions">
      <div aria-live="polite" className="ms-pair"><b>선택 {selected.length}건</b><strong>{money(amount)}</strong></div>
      <button className="ms-primary" disabled={busy||!selected.length} onClick={preview}>
        선택 품목 확인 <ArrowRight size={16}/></button>
    </div>
    <button className="ms-plain" disabled={busy} onClick={back}><RotateCcw size={15}/>전표 다시 대조</button>
  </>;
}

function Summary({rows}:{rows:(Row&Match&{ok?:boolean;id?:string})[]}){
  return <>{rows.map(r=><div key={r.line} className="ms-result-line">
    <div className="ms-pair"><strong>{r.itemName} · {r.spec}</strong><b>{money(r.amount)}</b></div>
    <p>{r.quantity} {r.unit} × {money(r.unitPrice)}{!r.id&&' · 입고 후 잔량 '+((r.remaining??0)-r.quantity)+' '+r.unit}</p>
    {r.id&&<><span className={r.ok?'ms-good':'ms-issue'}>{r.ok?'원장 일치':'삭제 또는 변경 · 원장 확인 필요'}</span>
      <code>{r.id}</code></>}
  </div>)}</>;
}
export function Approval({proof,busy,back,submit}:PhaseProps&{proof:Preview;submit:()=>void}){
  const [checked,accept]=useState(false);
  return <>
    <h2>선택한 품목을 입고할까요?</h2>
    <p className="ms-help">전표 {proof.invoice} · {stamp(proof.expires)}까지 확인 가능</p>
    <Summary rows={proof.rows}/>
    <div className="ms-pair ms-total"><b>입고 {proof.rows.length}건</b><strong>{money(proof.amount)}</strong></div>
    <label className="ms-consent"><input type="checkbox" checked={checked} disabled={busy}
      onChange={e=>accept(e.target.checked)}/>현장·규격·수량·단위를 원본과 대조했습니다.</label>
    <button className="ms-primary" disabled={busy||!checked} onClick={submit}>
      <FileCheck2 size={17}/>확인한 {proof.rows.length}건 가상 입고</button>
    <button className="ms-plain" disabled={busy} onClick={back}>품목 선택으로 돌아가기</button>
  </>;
}
export function Receipt({record,busy,back,reload}:PhaseProps&{record:RecordView;reload:()=>void}){
  return <>
    <div className={record.ok?'ms-good':'ms-issue'}>
      {record.ok?<CheckCircle2 size={23}/>:<AlertCircle size={23}/>}
      <h2>{record.ok?'가상 입고 원장 확인 완료':'등록 후 변경된 내역이 있습니다'}</h2>
    </div>
    <p className="ms-help">{record.invoice} · {record.order} · {record.site} · {record.date}</p>
    <Summary rows={record.rows}/>
    <div className="ms-pair ms-total"><b>등록 당시 {record.rows.length}건</b><strong>{money(record.amount)}</strong></div>
    <p className="ms-help">{stamp(record.at)} 등록 · {record.mode==='gemini'?'Gemini 판독':'가상 원본 대조'}</p>
    <button className="ms-primary" disabled={busy} onClick={reload}>입고 원장 다시 확인</button>
    <button className="ms-plain" disabled={busy} onClick={back}>전표 목록으로</button>
  </>;
}
