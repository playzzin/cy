import { Timestamp } from 'firebase-admin/firestore';
import { targetedChange, targetVersion } from '../../dailyReportMutations';
import { active, array, Data, dateOf, key, money, need, numberOf, numeric, object, Result, Row, Source, statusOf, text } from './common';

export const boardName=(type:unknown)=>{
  need(type==='confirmed'||type==='planned','일정 원본을 선택해 주세요.');
  return type==='confirmed'?'schedule_confirmation_boards':'daily_dispatches';
};
const teamIds=(row:any)=>[...new Set<string>([...array(row.supportTeamIds),...array(row.supportTeams).map(t=>t.id)].map(text).filter(Boolean))];
export function previewDispatch(boards: Row[], data:Data,team:Row):Result {
  const op=data.change, site=key(data.site);
  need(op==='add'||op==='remove','추가 또는 제외를 선택해 주세요.');
  const rows:string[][]=[]; let change=0,kept=0,conflicts=0;
  for(const board of boards) {
    const assignments=array(board.assignments);
    const targets=assignments.filter(r=>r.siteId===site && (!data.assignment||data.assignment===r.id));
    if(!targets.length) continue;
    const names=new Map<string,string>([[team.id,text(team.name)]]);
    assignments.forEach(row=>array(row.supportTeams).forEach(t=>{if(t.id&&t.name) names.set(t.id,t.name);}));
    const format=(ids:string[])=>ids.map(id=>names.get(id)||id).join(', ')||'없음';
    assignments.forEach((row,index)=>{
      const prev=teamIds(row);
      if(!targets.includes(row)){
        if(prev.includes(team.id)) {
          kept++;
          rows.push([board.date,row.siteName||row.siteId,row.id||'#'+(index+1),format(prev),format(prev),'다른 배정 유지']);
        }
        return;
      }
      const exists=prev.includes(team.id);
      const blocker=targets.length>1?'배정 ID 선택 필요':
        ['OFFDUTY','CANCELLED','CANCELED','취소','휴무'].includes(statusOf(row.status))||row.offDuty?'휴무·취소':
        op==='add' && row.teamId===team.id?'담당팀과 동일':(op==='add')===exists?(exists?'이미 배정됨':'기존 배정 없음'):'';
      if(blocker) conflicts++; else change++;
      const next=blocker?prev:op==='add'?[...prev,team.id]:prev.filter(id=>id!==team.id);
      rows.push([board.date,row.siteName||row.siteId,row.id||'#'+(index+1),format(prev),format(next),blocker||(op==='add'?'추가 예정':'제외 예정')]);
    });
  }
  need(change+conflicts>0,'이 기간에 선택한 현장·배정이 없습니다.');
  return {title:team.name+' · 지원팀 '+(op==='add'?'추가':'제외')+' 변경안',
    metrics:[['변경 예정',change+'건'],['다른 배정 유지',kept+'건'],['확인 필요',conflicts+'건']],
    note:'지원팀은 여러 현장에 동시에 배정할 수 있습니다. 확정 일정과 원본 배정은 변경하지 않습니다.',
    columns:['일자','현장','배정 ID','기존 지원팀','변경 후','결과'],rows};
}
export async function dispatch(src:Source,data:Data) {
  const start=dateOf(data.from), end=dateOf(data.to), team=await src.get('teams',data.support);
  need(active(team) && start<=end && Date.parse(end)-Date.parse(start)<=30*86400000,'활성 지원팀과 최대 31일 기간을 확인해 주세요.');
  await src.get('sites',data.site);
  const boards=await src.list(boardName(data.board),[['date','>=',start],['date','<=',end]],[],62);
  return previewDispatch(boards,data,team);
}

export async function editableReport(src:Source<Pick<FirebaseFirestore.Firestore,'collection'>>,reportId:unknown) {
  const doc=await src.tx.get(src.db.collection('daily_reports').doc(key(reportId)));
  const report=doc.data();
  need(report && !report.deletedAt, '일보 원본이 없습니다.');
  const month=dateOf(report.date).slice(0,7);
  need(!report.confirmedAt && !report.closedAt && !report.isClosed && !report.locked && !report.isLocked &&
    !['CONFIRMED','PAID','CLOSED','LOCKED','CANCELLED','DELETED','마감','확정','취소'].includes(statusOf(report.status)),
    '확정·마감·취소된 일보는 변경할 수 없습니다.');
  const workers=array(report.workers);
  need(workers.length && Array.isArray(report.workers),'변경 가능한 작업자 행이 없습니다.');
  const teams=[...new Set([report.teamId,report.responsibleTeamId,...workers.map(w=>w.teamId)].filter(Boolean))];
  need(teams.length && teams.length<=30, '일보의 소속 팀을 확인해 주세요.');
  const configs=await src.tx.getAll(...teams.map(id=>src.db.collection('system_configs').doc('team_settlement_'+month+'__'+key(id))));
  for(const config of configs.filter(c=>c.exists)){
    const info=object(config.get('data'));
    need(info.yearMonth===month && !info.confirmedAt,'팀 정산이 확정되었거나 마감 정보를 확인할 수 없습니다.');
  }
  const runs=await src.list('monthly_payroll_settlements',[['yearMonth','==',month]],['teamId','runStatus']);
  need(!runs.some(r=>teams.includes(r.teamId)&&['confirmed','reviewed','paid'].includes(r.runStatus)), '해당 월에 검토·확정된 급여가 있어 일보 수정을 보류합니다.');
  return {doc,report,workers,version:targetVersion(doc)};
}

export async function dailyEdit(src:Source,data:Data):Promise<Result> {
  const {doc,report,workers}=await editableReport(src,data.report);
  const index=numeric(data.index), day=numeric(data.manDay), worker=workers[index];
  need(Number.isInteger(index)&&worker && day>=0 && day<=24 && report.date===dateOf(data.date),'행·일자·수정 공수를 확인해 주세요.');
  const price=data.price===''||data.price===undefined ? undefined : numeric(data.price);
  need(price===undefined || (Number.isSafeInteger(price)&&price>=0 && price<=1e9),'단가를 확인해 주세요.');
  const edit={version:text(data.version),rows:workers.map((_,i)=>i===index?{index,values:{manDay:day,...(price===undefined?{}:{unitPrice:price})}}:{index:i})};
  const after=targetedChange(doc,edit,Timestamp.now())?.after?.data;
  need(after,'원본과 동일합니다. 바꿀 공수 또는 단가를 입력하세요.');
  const name=worker.name||worker.workerName||worker.workerId||String(index+1);
  const missing=workers.some(w=>numberOf(w.unitPrice)===null||numberOf(w.manDay)===null);
  const calc=(r:any[])=>r.some(w=>numberOf(w.unitPrice)===null||numberOf(w.manDay)===null)?null:
    r.reduce((sum,w)=>sum+numeric(w.unitPrice)*numeric(w.manDay),0);
  const before=calc(workers),changed=calc(after.workers);
  return {title:report.date+' · '+report.siteName+' 일보',metrics:[['기존 합계',money(before)],['변경 합계',money(changed)],
    ['변경 후 공수',String(after.totalManDay)]],columns:['변경 행','구분','기존','변경 후'],
    rows:[[name,'공수',String(worker.manDay),String(day)],
      [name,'단가',money(numberOf(worker.unitPrice)),money(numberOf(after.workers[index].unitPrice))],
      ['일보 전체','금액',money(before),money(changed)]],
    note:(missing?'미입력 단가·공수가 있는 합계는 산출하지 않습니다. ':'')+'선택한 한 행의 변경안입니다. 일보와 정산 자료는 저장하지 않습니다.'};
}
