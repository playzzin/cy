import {round} from './common.mjs';

// Recompute from the visible inputs, independently of each report's handler.
// Absence never counts as zero, and equal amounts alone are not duplicates.
const differences=[
  ['급여 공수','일보 공수','차이'],['간 공수','온 공수','차이'],['경비','전표','차액'],
  ['확정 원본 순액','사무실 정산 지급액','차액'],['수익률(%)','전월(%)','증감(%p)'],
  ['정산 공제(원)','대조 원장(원)','공제−원장(원)'],['제안 수량','원장 수량','변동'],
  ['제안 값','변경 전','증감(원)'],['기성','청구 매출','차이'],['입고','출고','기간 증감'],
];
export function mixedQuantities({columns,rows}){
  const index=columns.indexOf('단위');
  if(index<0||rows.length<2)return false;
  const unit=rows[0][index];
  return !unit||unit==='확인 필요'||unit==='—'||rows.some(row=>row[index]!==unit);
}
export const quantityColumn=title=>/수량|^입고$|^출고$|기간 증감|단가|기초|실사|잔량/.test(title);
export function reportChecks({columns,rows,sections=[]}){
  let checked=0,unresolved=0,duplicates=0,failures=0;
  const keys=new Set();
  const inspect=(names,calc)=>{
    const indices=names.map(name=>columns.indexOf(name));
    if(indices.includes(-1))return;
    for(const row of rows){
      const values=indices.map(i=>row[i]),actual=values.pop();
      if(!values.every(Number.isFinite)){
        if(Number.isFinite(actual))failures++;
        continue;
      }
      const expected=calc(...values);
      if(expected==null){if(Number.isFinite(actual))failures++;continue;}
      checked++;
      if(!Number.isFinite(actual)||Math.abs(actual-round(expected))>0.00005)failures++;
    }
  };
  for(const row of rows){
    if(row.length!==columns.length||row.some(v=>typeof v!=='string'&&!Number.isFinite(v)))failures++;
    if(row.some(v=>typeof v==='string'&&/미확인|미연결|확인 필요|미확정|비교 불가|항목 확인|원본 여러 건/.test(v)))unresolved++;
    const key=JSON.stringify(row);
    if(keys.has(key))duplicates++;else keys.add(key);
  }
  for(const labels of differences)inspect(labels,(a,b)=>a-b);
  inspect(['매출(원)','매입(원)','공제(원)','가산(원)','정산 순액(원)'],(a,b,c,d)=>a-b-c+d);
  inspect(['정산 순액(원)','매출(원)','수익률(%)'],(a,b)=>b>0?100*a/b:null);
  inspect(['요청','배정','부족'],(a,b)=>Math.max(0,a-b));
  inspect(['요청','출역','부족'],(a,b)=>Math.max(0,a-b));
  inspect(['기초','입고','출고','예상 잔량'],(a,b,c)=>a+b-c);
  inspect(['실사','예상 잔량','수량 차이'],(a,b)=>a-b);
  inspect(['매출(원)','일보 노무비(원)','청구 경비(원)','잔액(원)'],(a,b,c)=>a-b-c);
  inspect(['잔액(원)','매출(원)','잔액률(%)'],(a,b)=>b>0?100*a/b:null);
  for(const s of sections){
    const child=reportChecks(s);
    checked+=child.checked;unresolved+=child.unresolved;duplicates+=child.duplicates;failures+=child.failures;
    if(s.missing?.length)failures++;
  }
  return {checked,unresolved,duplicates,failures};
}
export function checkText(q){
  return [q.checked?'산식 대조 '+q.checked+'건':'형식 점검',
    q.failures?'불일치 '+q.failures+'건':'',q.unresolved?'확인 필요 '+q.unresolved+'행':'',
    q.duplicates?'표시값 중복 '+q.duplicates+'행':''].filter(Boolean).join(' · ');
}
export function serviceChecks(data,job){
  if(job?.portfolio&&job.compare){
    const month=new Date(Date.parse(job.from)-86400000).toISOString().slice(0,7);
    if(data.priorSettlement?.some(r=>r.yearMonth&&r.yearMonth!==month))throw Error('period');
  }
  // A Firestore document must appear once within its own collection query.
  // Different sources may legitimately contain the same identifier.
  for(const rows of Object.values(data)){
    const ids=rows.map(x=>x.id).filter(Boolean);
    if(ids.length!==new Set(ids).size)throw Error('duplicate');
  }
}
