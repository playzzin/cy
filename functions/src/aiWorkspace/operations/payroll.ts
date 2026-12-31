import {array, Data, dateOf, money, monthOf, need, numberOf, numeric, object, Result, Row, Source, text} from './common';

const states:Record<string,string>={draft:'초안',reviewed:'검토',confirmed:'확정',paid:'지급 완료'};
const isFinal=(row:Row)=>row.runStatus==='confirmed'||row.runStatus==='paid';
const mode=(r:Row)=>object(r.manualInput).allocationMode;
const label=(r:Row)=>mode(r)==='corporate'?'전체 법인':mode(r)==='labor'?'전체 노무':'기타';
const ids=(worker:Row)=>[...new Set([worker.id,text(worker.legacyId)].filter(Boolean))];
export function payrollRows(sources:Row[],worker:Row,month:string):Row[]{
  return sources.filter(s=>!s.deletedAt&&s.yearMonth===month).flatMap(s=>array(s.rows)
    .filter(r=>ids(worker).includes(r.workerId)&&(!r.yearMonth||r.yearMonth===month))
    .map(r=>({...r,id:s.id,teamId:r.teamId||s.teamId,teamName:r.teamName||s.teamName,companyId:r.companyId||s.companyId,runStatus:s.runStatus})));
}
const sum=(rr:Row[],value:(r:Row)=>unknown)=>rr.length && rr.every(r=>numberOf(value(r))!==null&&r.isValid!==false)?
  rr.reduce((s,r)=>s+numeric(value(r)),0):null;
const gross=(r:Row)=>r.invoiceGrossAmount===undefined?r.grossAmount:r.invoiceGrossAmount;
export function reportCheck(worker:Row, month:string, ledger:Row[], overrides:Row[], filter:string, team:Row):Result{
  const rows=ledger.filter(r=>r.teamId===team.id);
  const manual=overrides.filter(r=>r.teamId===team.id&&r.isManualTaxOverride===true&&!r.deletedAt);
  need(manual.length<2,'같은 팀·작업자의 수기 신고가 중복되어 있습니다. 원본을 대조해 주세요.');
  need(['all','corporate','labor'].includes(filter),'지급 구분을 확인해 주세요.');
  if(filter!=='all') need(rows.some(r=>mode(r)===filter),'해당 지급 구분의 급여 행이 없습니다.');
  const retired=text(worker.retirementDate)?dateOf(worker.retirementDate).slice(0,7):'';
  const corp=rows.filter(r=>mode(r)==='corporate');
  const amount=manual.length?numeric(manual[0].amount):sum(corp,gross);
  const source=manual.length?'수기 신고 우선':corp.length?'법인 세전 원장':rows.some(r=>mode(r)==='labor')?'전체 노무':'원장 확인 필요';
  const status=retired&&month>retired?'퇴사':amount!=null?amount>0?'신고':amount===0?'미신고':'금액 확인':
    corp.length?'금액 확인':rows.some(r=>mode(r)==='labor')||month===retired?'미신고':'자료 없음';
  const details=rows.map(r=>[text(r.workerName)||worker.id,label(r),states[r.runStatus]||'상태 확인',mode(r)==='corporate'?money(numberOf(gross(r))):'해당 없음',r.id]);
  if(manual.length) details.push([worker.name,'수기 신고','수기 우선',money(amount),manual[0].id]);
  return {title:worker.name+' · '+team.name+' · '+month,metrics:[['ERP 신고 표시',status],['기록 금액',money(amount)],['근거',source]],
    columns:['원장 이름','지급 구분','상태','신고 기준액','원본 ID'],rows:details,
    note:'작업자 ID '+worker.id+(retired?' · 퇴사월 '+retired:'')+' · 해당 팀의 월 전체를 대조했습니다. '+(rows.some(r=>!isFinal(r))?'미확정 급여 포함. ':'')+'ERP 등록 자료 기준이며 세무기관 접수 여부는 별도입니다.'};
}
export function wageComparison(worker:Row,month:string,rows:Row[],company:Row):Result{
  const final=rows.filter(isFinal);
  return {title:worker.name+' · '+company.name+' · '+month,metrics:[['확정·지급',final.length+'건'],['미확정·기타',(rows.length-final.length)+'건'],
    ['확정 공제 합계',money(sum(final,r=>r.totalDeduction))]],
    columns:['팀 / 이름','원장 상태','세전','개인 공제','세금 공제','공제 합계','실지급','사업자 근거','원본 ID'],
    rows:rows.map(r=>[(r.teamName||r.teamId)+' / '+(r.workerName||worker.id),(states[r.runStatus]||'상태 확인')+(r.isValid===false?' · 오류':''),
      ...[r.grossAmount,r.personalDeduction,r.taxDeduction,r.totalDeduction,r.netAmount].map(n=>money(numberOf(n))),r.companyId?'급여 원장':'현재 팀 소속',r.id]),
    note:'작업자 ID '+worker.id+' · 사업자 ID가 없는 원장은 현재 팀 소속으로 분류합니다. 미입력액을 역산하지 않으며 확정·지급 완료 건만 합산합니다.'};
}
export async function payroll(src:Source,data:Data,check:boolean){
  const worker=await src.get('workers',data.worker),month=monthOf(data.month);
  const rows=payrollRows(await src.list('monthly_payroll_settlements',[['yearMonth','==',month]]),worker,month);
  if(check){
    const team=await src.get('teams',data.team);
    const overrides=(await src.list('freelancerPayments',[['freelancerId','in',ids(worker)]],
      ['year','month','isManualTaxOverride','teamId','amount','deletedAt'])).filter(p=>+p.year===+month.slice(0,4)&&+p.month===+month.slice(5));
    return reportCheck(worker,month,rows,overrides,text(data.mode),team);
  }
  const company=await src.get('companies',data.company);
  const included:Row[]=[];
  for(const row of rows){
    const id=row.companyId||(await src.get('teams',row.teamId)).companyId;
    need(id,'사업자 귀속을 확인할 수 없는 급여 행이 있습니다.');
    if(id===company.id) included.push(row);
  }
  return wageComparison(worker,month,included,company);
}
