import React from 'react';
import {Cell,amount,Report,ReportRow} from './reportModel';
import {isDocument,isHR} from './reportCatalog';

export function Items({parts}:{parts:Cell[][]}){
  return <div className="rp-items">{parts.map(([label,unit,qty,price,total],i)=><div key={i}>
    <b>{label}</b><span>{amount(qty)}{unit} × {amount(price)}원</span><strong>{amount(total)}원</strong>
  </div>)}</div>;
}
export function ReportTable({data:d,choice,pick,disabled,readOnly,selected,toggle}:{selected?:string[];toggle?:(id:string)=>void;data:Report;choice:string;pick:(row:ReportRow)=>void;disabled:boolean;readOnly?:boolean}){
  const selectable=!readOnly&&(isHR(d.key)||isDocument(d.key));
  const totals=d.columns.flatMap((col,i)=>col.sum?[{name:col.label,value:d.totals[i],unit:col.sum}]:[]);
  if(!d.rows.length)return <div className="rp-empty">이 조건에 해당하는 자료가 없습니다. 조회 월이나 팀을 바꿔 보세요.</div>;
  return <>
    <div className="rp-totals"><div><span>조회 결과</span><strong>{d.rows.length}<small> 건</small></strong></div>
      {totals.map(c=><div key={c.name}><span>{c.name}</span><strong>{amount(c.value)}<small> {c.unit}</small></strong></div>)}</div>
    {selectable&&<p>{isHR(d.key)?'한 명을 선택하고 표시된 기간과 발급 용도를 확인하세요.':'문서를 선택해 품목을 확인하세요.'}</p>}
    <div className="rp-grid"><table aria-label={d.title+' 결과'}><thead><tr>{(selectable||toggle)&&<th scope="col">선택</th>}
      {d.columns.map(c=><th scope="col" key={c.label}>{c.label}</th>)}</tr></thead>
      <tbody>{d.rows.map((r,index)=><tr key={r.id} data-chosen={selected?.includes(r.id)||r.id===choice}>
        {toggle&&<td className="rp-pick"><label><input type="checkbox" aria-label={r.cells[0]+' '+(index+1)+'행 선택'}
          checked={!!selected?.includes(r.id)} disabled={disabled} onChange={()=>toggle(r.id)}/></label></td>}
        {selectable&&<td className="rp-pick"><button type="button" aria-pressed={r.id===choice} disabled={disabled}
          aria-label={(isHR(d.key)?r.cells[0]+' '+r.cells[1]:r.cells[1])+' 선택'} onClick={()=>pick(r)}>
          {r.id===choice?'선택됨':r.created?'작성됨':'선택'}</button></td>}
        {r.cells.map((value,i)=><td key={i} data-label={d.columns[i].label} data-num={typeof value==='number'}>{amount(value)}</td>)}
      </tr>)}</tbody>
    </table></div>
  </>;
}
