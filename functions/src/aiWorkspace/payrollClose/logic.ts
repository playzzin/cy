import {interpret as monthAndTeam,monthPattern} from '../preclose/calendar';
import {invalid,Team} from '../routines/logic';
import {hash} from '../routines/storage';

export const sampleMonth='2026-12';
export const groups={days:'공수',price:'단가',advance:'가불',deduction:'공제',proxy:'위임',filing:'신고'};
export type Code=keyof typeof groups;
export const advice:Record<Code,string>={
  days:'확정 일보의 근무일과 작업자별 소속을 월 급여 행에 대조하세요.',
  price:'근무일별 단가와 작업자 기본 단가를 살펴보세요. 여러 단가는 일괄 변경하지 마세요.',
  advance:'법인과 노무를 구분해 이월과 당월 가불 1·2차를 각각 확인하세요.',
  deduction:'개인 공제 상세와 세금·보험, 총공제와 실지급액을 차례로 확인하세요.',
  proxy:'지급 구분과 해당 월의 위임장 접수·서명 여부를 확인하세요.',
  filing:'수기 신고 우선 여부, 지급 구분, 퇴사월과 법인 세전 금액을 확인하세요.'
};
export function parse(question:unknown,teams:Team[],now:number){
  if(typeof question!=='string'||question.length>130||!/급여|임금/.test(question)||!/마감|점검|누락|대조/.test(question)||
    /승인|이체|송금|등록|수정|신고해|지급해|공제율|전송|취소|다음달|지난달.*이번달|이번달.*지난달|[0-9]일|(?:\d{3,})월/.test(question.replace(/\s/g,'')))
    return invalid('급여 마감 점검만 가능합니다. 월과 팀을 선택하세요.');
  // Keep a month boundary before numeric team names when the calendar removes whitespace.
  const normalized=question.replace(/(20\d{2})\s*[-./]\s*(\d{1,2})(?!\d)/g,'$1년 $2월');
  if(/(20\d{2})\s*년(?!\s*\d{1,2}\s*월)|\d{4}[-./]|\d{3,}월/.test(normalized))
    return invalid('연도와 월을 함께 입력해 주세요.');
  const {month,teamId,mode}=monthAndTeam(normalized,teams,sampleMonth,now);
  if(mode!=='once')return invalid('한 달씩 직접 점검하세요.');
  return {month,teamId};
}
export function validate(month:unknown,teamId:unknown,teams:Team[]){
  if(typeof month!=='string'||!monthPattern.test(month)||typeof teamId!=='string'||
    !(teamId==='all'||teams.some(t=>t.id===teamId)))return invalid('점검할 월과 팀을 선택하세요.');
  return {month,teamId};
}

type Row=Record<string,any>;
export type Book={team:Team;month:string;workerId:string;worker?:Row;wages:Row[];days:Row[];advances:Row[];papers:Row[];manual:Row[]};
type Line={title:string;ref:string;value:string};
export type Issue={id:string;team:string;name:string;state:string;code:Code;title:string;detail:string;lines:Line[]};
const states:Record<string,string>={draft:'작성 중',reviewed:'검토',confirmed:'확정',paid:'지급'};
const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const money=(v:unknown)=>Number.isSafeInteger(v)?Number(v).toLocaleString('ko-KR')+'원':'미확인';
const units=(v:unknown)=>num(v)?Number(v.toFixed(4))+'공수':'미확인';
const line=(title:string,r:Row,value:string):Line=>({title,ref:r.id+(r.index?' · '+r.index+'행':''),value});
const sum=(arr:number[])=>arr.every(Number.isSafeInteger)?arr.reduce((a,b)=>a+b,0):NaN;
const slots=['carry','carrySecond','currentAdvance','currentAdvanceSecond'];
const costs=['lodging','electricity','gas','water','internet','management','fine','other'];
const sides=['invoice','labor'];
const split=(row:Row,keys:string[])=>sides.flatMap(s=>keys.map(k=>row.manualInput?.[s]?.[k]??0));
function ledgerSlots(r:Row){
  const items=r.items||{};
  return ['corporate','labor'].flatMap(k=>slots.map((s,i)=>items[k+'Advance'+(i+1)]??(k==='corporate'&&i?items[s]:0)??0));
}
const slotTitle=(i:number)=>(i<4?'법인 ':'노무 ')+['이월 1차','이월 2차','당월 1차','당월 2차'][i%4];
// Preserve a zero if the corresponding slot on the other side is non-zero.
const showSlots=(arr:number[],other:number[])=>arr.flatMap((value,i)=>
  value===0&&other[i]===0?[]:[slotTitle(i)+' '+money(value)]).join(' · ')||'이월·당월 모두 0원';
const price=(r:Row,w?:Row)=>r.unitPrice??w?.unitPrice;
const normalModel=(r:Row)=>['daily','일급','일당'].includes(r.salaryModel)?'daily':r.salaryModel;
const rowCaption=(r:Row)=>(states[r.runStatus]||'상태 확인')+' · '+units(r.totalManDay)+' · '+money(r.unitPrice);

// The grouping key is the worker ID within a company, team and month. Names are display only.
export function compare(b:Book){
  const {team,month,workerId,worker,wages,days,advances,papers,manual}=b;
  const issues:Issue[]=[];
  const add=(code:Code,title:string,detail:string,lines:Line[])=>{
    issues.push({id:hash([month,team.id,workerId,code]),team:team.name,name:worker?.name||'작업자 확인 필요',
      state:wages.length===1?states[wages[0].runStatus]||'상태 확인':wages.length?'여러 행':'원장 없음',code,title,detail,lines});
  };
  const times=days.map(d=>line('출력일보',d,d.date+' · '+units(d.manDay)+' · '+money(price(d,worker))+
    (d.unitPrice==null?' (기본 단가)':'')));
  const original=wages.map(w=>line('통합급여',w,rowCaption(w)));
  if(!worker||wages.length!==1){
    add('days',!worker?'작업자 연결 확인':!wages.length?'월 급여 행 누락':'월 급여 행 중복·복수',
      '급여 '+wages.length+'행 · 확정 일보 '+days.length+'행. ID와 급여 구분을 먼저 확인하세요.',
      [...original,...times,...advances.map(a=>line('가불·공제',a,money(a.totalDeduction))),
        ...manual.map(m=>line('수기 신고',m,money(m.amount))),...papers.map(r=>line('월 위임장',r,'접수 내역'))]);
    return {issues,held:true};
  }
  const w=wages[0],pay=(value:string)=>line('통합급여',w,value);
  const model=normalModel(w);
  const knownModel=['daily','monthly','service','월급','월급제','용역'].includes(model);
  const worked=days.filter(d=>d.manDay!==0);
  const daysTotal=worked.reduce((a,d)=>a+(num(d.manDay)&&d.manDay>0?d.manDay:NaN),0);
  if(!worked.length||!num(w.totalManDay)||!num(daysTotal)||Math.abs(w.totalManDay-daysTotal)>0.00001||
     worked.some(d=>d.salaryModel&&normalModel(d)!==model)){
    add('days',!worked.length?'확정 일보 확인':'공수·급여 구분 대조','일보 '+(worked.length?units(daysTotal):'없음')+' · 급여 '+units(w.totalManDay),[...original,...times]);
  }
  if(!knownModel){
    add('price','급여 구분 확인','급여 구분을 확인할 때까지 단가 대조를 보류합니다.',[...original,...times]);
  }else if(model==='daily'){
    const prices=[...new Set(worked.map(d=>price(d,worker)))];
    if(!Number.isSafeInteger(w.unitPrice)||w.unitPrice<=0||prices.some(v=>v!==w.unitPrice)){
      add('price',prices.length>1?'날짜별 단가 확인':'일급 단가 확인',
        '일보 '+(prices.map(money).join(', ')||'미확인')+' · 급여 '+money(w.unitPrice),
        [...original,...times,line('작업자 기본 단가',worker,money(worker.unitPrice))]);
    }
  }
  const a=advances[0],paid=split(w,slots),parts=split(w,costs);
  const inputReady=sides.every(s=>w.manualInput?.[s]&&typeof w.manualInput[s]==='object'&&!Array.isArray(w.manualInput[s]));
  const ledger=a?ledgerSlots(a):[];
  const mismatch=ledger.findIndex((v,i)=>v!==paid[i]);
  const advanceReady=advances.length===1&&inputReady&&Number.isSafeInteger(sum(paid))&&Number.isSafeInteger(sum(ledger))&&
    (!a.salaryModel||normalModel(a)===model);
  if(!advanceReady||mismatch>=0){
    const label=mismatch<0?'':slotTitle(mismatch);
    add('advance',!advanceReady?'가불 원장·구분 확인':label+' 차이',
      !advanceReady?'가불 원장 '+advances.length+'건 · 급여 상세와 원장 확인 필요':
      '가불 '+money(ledger[mismatch])+' · 급여 '+money(paid[mismatch]),
      [pay(inputReady?showSlots(paid,ledger):'가불 상세 없음'),...advances.map(r=>line('가불 원장',r,showSlots(ledgerSlots(r),paid)))]);
  }
  const personal=sum([...paid,...parts]);
  const total=sum([w.personalDeduction,w.taxDeduction]);
  const computed=Number.isSafeInteger(w.totalDeduction)?sum([w.grossAmount,-w.totalDeduction]):NaN;
  const sourceCosts=a?[a.accommodation,a.electricity,a.gas,a.water,a.internet,a.items?.management,a.fines,
    sum([a.items?.other,a.privateRoom,a.gloves,a.deposit].map(x=>x??0))].map(x=>x??0):[];
  const changedCost=advanceReady?sourceCosts.findIndex((x,i)=>x!==sum([parts[i],parts[i+costs.length]])):-1;
  const allowedItems=new Set(['management','other',...slots.slice(1),
    ...['corporate','labor'].flatMap(prefix=>slots.map((_,i)=>prefix+'Advance'+(i+1)))]);
  const unmapped=advances.some(r=>Object.keys(r.items||{}).some(k=>!allowedItems.has(k)&&r.items[k]!==0));
  const ledgerTotal=advanceReady?sum([...ledger,...sourceCosts]):NaN;
  const detailOk=inputReady&&personal===w.personalDeduction&&total===w.totalDeduction&&computed===w.netAmount&&
    [w.grossAmount,w.netAmount,w.totalDeduction].every(Number.isSafeInteger)&&w.netAmount>=0&&w.isValid!==false;
  if(!detailOk||changedCost>=0||unmapped||(advanceReady&&ledgerTotal!==a.totalDeduction)){
    const costTitles=['숙소','전기','가스','수도','인터넷','관리','과태료','기타'];
    const fields=(xs:number[])=>costTitles.flatMap((k,i)=>xs[i]===0&&i!==changedCost?[]:[k+' '+money(xs[i])]).join(' · ')||'기타 공제 없음';
    add('deduction',!detailOk?'공제·실지급 대조':'공제 세부 항목 대조',
      total!==w.totalDeduction?'개인+세금 '+money(total)+' · 총공제 '+money(w.totalDeduction):
      computed!==w.netAmount?'세전−총공제 '+money(computed)+' · 실지급 '+money(w.netAmount):
      unmapped?'추가 공제 항목의 연결 기준을 확인하세요.':
      changedCost>=0?costTitles[changedCost]+' 원장 '+money(sourceCosts[changedCost])+' · 급여 '+money(sum([parts[changedCost],parts[changedCost+costs.length]])):
      advanceReady&&ledgerTotal!==a.totalDeduction?'가불·공제 상세 '+money(ledgerTotal)+' · 원장 합계 '+money(a.totalDeduction):
      '상세 '+money(personal)+' · 개인 공제 '+money(w.personalDeduction),
      [pay('세전 '+money(w.grossAmount)+' · 총공제 '+money(w.totalDeduction)+' · 실지급 '+money(w.netAmount)),
        pay('개인 '+money(w.personalDeduction)+' · 세금·보험 '+money(w.taxDeduction)+' · 가불 '+money(sum(paid))),
        pay(inputReady?fields(costs.map((_,i)=>sum([parts[i],parts[i+costs.length]]))):'공제 상세 없음'),
        ...advances.map(r=>line('가불·공제',r,'합계 '+money(r.totalDeduction)+(advanceReady?' · '+fields(sourceCosts):'')))]);
  }
  const kind=worker.laborStatementPayType??worker.workerLaborStatementPayType??worker.laborPayType??worker.paymentDelegationType;
  const delegated=kind==='delegate'||kind==='위임',direct=kind==='direct'||kind==='직불';
  const signed=papers.length===1&&papers[0].status==='received'&&papers[0].signed===true;
  if(delegated?!signed:!direct||papers.length>0){
    add('proxy',delegated?'월 위임장·서명 확인':'지급 구분 확인',
      (delegated?'위임':direct?'직불':'미지정')+' · 월 위임장 '+papers.length+'건',
      [line('작업자 지급 구분',worker,(delegated?'위임':direct?'직불':'미지정')+' · 등록 서명 '+(worker.signatureUrl?'있음':'없음')),
        ...papers.map(r=>line('월 위임장',r,(r.status==='received'?'접수':'접수 대기')+' · '+(r.signed===true?'서명 있음':'서명 미확인')))]);
  }
  const mode=w.manualInput?.allocationMode,corp=mode==='corporate',labor=mode==='labor';
  const expected=corp?(w.invoiceGrossAmount===undefined?w.grossAmount:w.invoiceGrossAmount):labor?0:null;
  const retired=!!worker.retirementDate&&month>String(worker.retirementDate).slice(0,7);
  const selected=manual.length===1?manual[0].amount:expected;
  const uncertain=!Number.isSafeInteger(expected)||expected<0||w.isValid===false;
  if(retired||manual.length>1||uncertain||selected!==expected){
    const label=corp?'전체 법인':labor?'전체 노무':'배분 확인';
    add('filing',retired?'퇴사 이후 급여 확인':manual.length>1?'수기 신고 중복':uncertain?'신고 기준 확인':'수기 신고 대조',
      retired?'퇴사월 '+String(worker.retirementDate).slice(0,7):manual.length>1?'수기 '+manual.length+'건':
        label+' '+money(expected)+' · '+(manual.length?'수기 '+money(selected):'확인 필요'),
      [pay(label+' · 세전 '+money(w.grossAmount)+' · 신고 기준 '+money(expected)),
        ...manual.map(r=>line('수기 신고 우선',r,money(r.amount)+(r.amount===0?' (미신고)':''))),
        ...(retired?[line('작업자 퇴사월',worker,String(worker.retirementDate).slice(0,7))]:[])]);
  }
  return {issues,held:!advanceReady||!knownModel||unmapped||uncertain||manual.length>1};
}
