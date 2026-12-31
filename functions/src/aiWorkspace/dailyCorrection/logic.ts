import {invalid} from '../routines/logic';
import {guard} from '../routines/storage';

export type Row={index:number;workerId:string;name:string;team:string;manDay:number;unitPrice:number};
export type Edit=Pick<Row,'index'|'workerId'|'manDay'>;
export type Report={id:string;site:string;team:string;date:string;version:string;rows:Row[];
  days:number;amount:number;blocked:string};
export type Change=Edit&{before:number;name:string;team:string;price:number;difference:number};
export const checklist={
  identity:'동명 작업자와 소속 확인',selection:'선택 범위 확인',fraction:'소수 공수 확인',
  total:'금액 대조',zero:'0공수 확인',rollback:'복원 범위 확인'
};
export type Check=keyof typeof checklist;
export const tips:Record<Check,string>={
  identity:'같은 이름이 있습니다. 작업자 번호와 소속 팀으로 대조하세요.',
  selection:'선택한 행을 모두 확인하세요. 선택하지 않은 행은 유지됩니다.',
  fraction:'반일과 연장 근무가 실제 일보에 적힌 공수와 일치하는지 확인하세요.',
  zero:'0공수로 바꿔도 행과 출근 상태는 유지됩니다. 결근 처리는 원본 화면에서 확인하세요.',
  total:'기존 단가는 유지됩니다. 선택한 행의 금액 차이와 일보 전체 합계를 확인하세요.',
  rollback:'이전 공수로 되돌리는 새 정정입니다. 변경 이력은 보존됩니다.'
};
export const validDay=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=24&&
  Math.round(v*100)/100===v;
export function cleanEdits(input:unknown,rows:Row[]):Change[]{
  if(!Array.isArray(input)||!input.length||input.length>rows.length)return invalid('바꿀 행만 선택해 주세요.');
  const seen=new Set<number>();
  return input.map(e=>{
    if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).some(k=>!['index','workerId','manDay'].includes(k))||
      !Number.isInteger(e.index)||seen.has(e.index)||!validDay(e.manDay))return invalid('행과 공수를 확인하세요. 공수는 0~24 사이 소수 둘째 자리까지 입력하세요.');
    const w=rows[e.index];
    if(!w||w.workerId!==e.workerId||e.manDay===w.manDay)return invalid('선택한 작업자와 바뀐 공수를 확인하세요.');
    seen.add(e.index);
    const difference=(Math.round(e.manDay*100)-Math.round(w.manDay*100))*w.unitPrice/100;
    guard(Number.isSafeInteger(difference),'원 단위로 대조할 수 없는 공수입니다. 단가와 공수를 확인하세요.');
    return {index:w.index,workerId:w.workerId,name:w.name,team:w.team,manDay:e.manDay,before:w.manDay,price:w.unitPrice,difference};
  }).sort((a,b)=>a.index-b.index);
}
// Only index and manDay reach the editor. It reloads the existing row, retaining unknown fields.
export function buildEdit(report:Report,changes:Change[],version:string){
  const selected=new Map(changes.map(c=>[c.index,c.manDay]));
  return {id:report.id,version,rows:report.rows.map(({index})=>selected.has(index)?
    {index,values:{manDay:selected.get(index)}}:{index})};
}
export function categories(rows:Row[],edits:Change[],undo:boolean){
  const keys:Check[]=['total'];
  if(edits.some(c=>rows.filter(w=>w.name===c.name).length>1))keys.push('identity');
  if(edits.length>1)keys.push('selection');
  if(edits.some(c=>c.manDay%1||c.before%1))keys.push('fraction');
  if(edits.some(c=>c.manDay===0))keys.push('zero');
  if(undo)keys.push('rollback');
  return keys;
}

// Accept only unambiguous local selections. Free text never reaches the model or an editor.
export function interpret(question:unknown,reports:Report[]){
  const choose='일보와 행을 직접 선택하세요. 입력한 내용은 저장되지 않았습니다.';
  if(typeof question!=='string'||question.length>150)return invalid(choose);
  // Keep boundaries between numbers until the date has been read.
  let q=question.replace(/\s+/g,' ').replace(/\s*([년월])\s*/g,'$1').replace(/\s+일/g,'일');
  if(!q.includes('일보')||!q.includes('공수')||/단가|삭제|승인|저장|확정|전부|모두|일괄|취소|말고|말아|하지마|제외|어제|오늘/.test(q))
    return invalid(choose);
  const dates=[...q.matchAll(/(20\d\d)[-./](\d{1,2})[-./](\d{1,2})|(?:(20\d\d)년)?(\d{1,2})월(\d{1,2})일/g)];
  if(dates.length>1)return invalid(choose);
  let candidates=reports;
  if(dates.length){
    const [token,y,m,d,year,month,day]=dates[0];
    const date=(y||year||'2026')+'-'+(m||month).padStart(2,'0')+'-'+(d||day).padStart(2,'0');
    candidates=reports.filter(r=>r.date===date);
    q=q.replace(token,'');
  }
  if(/\d\s+\d/.test(q))return invalid(choose);
  q=q.replace(/\s/g,'');
  const bySite=candidates.filter(r=>q.includes(r.site.replace(/\s/g,'')));
  if(bySite.length)candidates=bySite;
  if(candidates.length!==1)return invalid('날짜와 현장으로 일보 한 건을 지정하세요. '+choose);
  const r=candidates[0];
  q=q.replace(r.site.replace(/\s/g,''),'').replace(r.team.replace(/\s/g,''),'');
  const indices=[...q.matchAll(/(\d{1,3})(?:번행|번째행|번|행)/g)];
  const named=r.rows.filter(w=>q.includes(w.name.replace(/\s/g,'')));
  if(indices.length>1||!indices.length&&named.length>1)return invalid('작업자 이름이 겹치거나 선택이 모호합니다. '+choose);
  const row=indices.length?r.rows[+indices[0][1]-1]:named[0];
  if(!row||named.some(w=>w.name!==row.name))return invalid(choose);
  if(indices.length)q=q.replace(indices[0][0],'');
  q=q.replace(row.name.replace(/\s/g,''),'');
  if((q.match(/\d+(?:\.\d+)?/g)||[]).length!==1)return invalid(choose);
  q=q.replace(/출력일보|일보|공수|작업자|으로|로|을|를|의|만|에서|고쳐줘|수정해줘|수정|변경해줘|바꿔줘|정정해줘|정정|해줘|줘|찾아줘/g,'');
  if(!/^\d{1,2}(\.\d{1,2})?$/.test(q)||!validDay(+q))return invalid(choose);
  return {reportId:r.id,edits:[{index:row.index,workerId:row.workerId,manDay:+q}]};
}
