import {actorFor, categoriesFor} from '../teamExpenseRequests';
import {digest,expenseFields,reject} from './intakeFields';
import {active,need,Row,Source,text,statusOf} from './operations/common';
import {currentAgent,readAgentPosition,requireFeature} from './positionPolicy';
import {requireWorkspaceRuntime} from './runtime';

export type BatchSession=Awaited<ReturnType<typeof currentAgent>>;
type Fields=ReturnType<typeof expenseFields>;
export const denyBatch=():never=>reject('permission-denied','영수증 묶음 신청 권한과 현재 소속팀을 확인해 주세요.');
export async function batchTeams(src:Source,uid:string,profile:FirebaseFirestore.DocumentData){
  const actor=await actorFor(uid,src.db,src.tx);
  const companies=[profile.companyId,...(Array.isArray(profile.linkedCompanyIds)?profile.linkedCompanyIds:[])].map(text).filter(Boolean);
  const teams=actor.teams.filter(t=>!companies.length||!t.companyId||companies.includes(t.companyId));
  if(!teams.length)return denyBatch();
  return {...actor,teams};
}
export async function accessForBatch(src:Source,session:BatchSession){
  const {uid,actor,runtime}=session;
  const fresh=await readAgentPosition(uid,src.tx);
  if(!fresh.actor||!fresh.profile||actor.position.id!==fresh.actor.position.id||
    actor.accessRevision!==fresh.actor.accessRevision)return denyBatch();
  requireFeature(fresh.actor,'read');
  requireFeature(fresh.actor,'receiptBatch');
  await requireWorkspaceRuntime(uid,false,src.tx,runtime.revision);
  const person=await batchTeams(src,uid,fresh.profile);
  const scope=digest(JSON.stringify([uid,actor.position.id,actor.accessRevision,runtime.revision,
    fresh.profile.companyId,fresh.profile.linkedCompanyIds,fresh.profile.linkedWorkerIds,person.teams.map(t=>t.id).sort()]));
  return {scope,person};
}
export type Access=Awaited<ReturnType<typeof accessForBatch>>;
export const usableTeam=(team:Row)=>active(team)&&!!text(team.name)&&!['해체','종료','폐쇄'].includes(team.status);
const validOn=(date:string,from?:string,to?:string)=>{
  const day=(v:string)=>/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  return (!from||(day(from)&&from<=date))&&(!to||(day(to)&&to>=date));
};
const onDate=(r:Row,date:string)=>!r.deletedAt&&validOn(date,text(r.startDate),text(r.endDate));
const live=(r:Row)=>!r.deletedAt&&!r.cancelledAt&&!['CANCELLED','CANCELED','DELETED','REJECTED','VOID','DISCARDED'].includes(statusOf(r.status));
const amount=(value:unknown)=>Number(String(value??'').replace(/,/g,''));
const idList=(rows:Row[])=>rows.map(row=>row.id).sort();

// Never return counterpart identities, card numbers, balances or other submitters' details.
export async function checkExpense(src:Source,access:Access,v:Fields){
  const {person}=access;
  const team=person.teams.find(t=>t.id===v.teamId);
  if(!team)return denyBatch();
  const [payer,charge,types]=await Promise.all([
    src.get('teams',v.teamId),src.get('teams',v.chargeToTeamId),categoriesFor(src.db,src.tx)
  ]);
  const category=types.find(t=>t.id===v.category);
  need(category&&category.label,'경비 구분이 변경됐습니다. 목록을 다시 확인해 주세요.');
  need([payer,charge].every(t=>usableTeam(t)&&onDate(t,v.date)),'사용일에 유효한 사용팀과 청구팀을 선택해 주세요.');
  if(text(payer.companyId)!==text(charge.companyId))return denyBatch();
  const aliases=[v.teamId,text(payer.legacyId)].filter(Boolean);
  need(person.teamWindows.some(w=>aliases.includes(w.teamId)&&validOn(v.date,w.from,w.until)),
    '사용일이 소속 작업자의 근무 기간과 맞지 않습니다.');
  const ids=[...new Set([...aliases,v.chargeToTeamId,text(charge.legacyId)].filter(Boolean))];
  const ym=v.date.slice(0,7);
  const columns=['status','deletedAt','cancelledAt','amount','teamId','payerTeamId','chargeToTeamId'];
  const [requests,claims,transactions,bills]=await Promise.all([
    src.list('team_expense_requests',[['date','==',v.date]],columns),
    src.list('team_expense_claims',[['date','==',v.date]],columns),
    src.list('cardTransactions',[['date','==',v.date]],['cardId','teamId','assignedTeamId','amount','status','deletedAt','cancelledAt']),
    src.list('cardBillings',[['yearMonth','==',ym]],['cardId','teamId','assignedTeamId','issuedToType','totalAmount','lineItems','status','deletedAt'],5000)
  ]);
  const relevant=(r:Row)=>[r.teamId,r.assignedTeamId,r.payerTeamId,r.chargeToTeamId].some(t=>ids.includes(t));
  const match=(r:Row)=>live(r)&&amount(r.amount)===v.amount&&relevant(r);
  const sameRequests=requests.filter(r=>statusOf(r.status)==='PENDING'&&match(r));
  const sameClaims=claims.filter(match);
  const nearbyBills=bills.filter(r=>live(r)&&relevant(r));
  const sameBills=nearbyBills.filter(r=>amount(r.totalAmount)===v.amount||
    (Array.isArray(r.lineItems)&&r.lineItems.some((line:any)=>amount(line?.amount)===v.amount&&
      validOn(v.date,text(line?.sourceStartDate),text(line?.sourceEndDate)))));
  const candidates=transactions.filter(r=>live(r)&&amount(r.amount)===v.amount);
  const matchedCards:Row[]=[];
  for(const cardId of new Set(candidates.map(r=>text(r.cardId)).filter(Boolean))){
    const [records,targets]=await Promise.all([
      src.list('cardAssignments',[['cardId','==',cardId]],['assigneeId','assigneeType','startDate','endDate','deletedAt']),
      src.list('cardBillingTargets',[['cardId','==',cardId]],['targetId','targetType','startDate','endDate','deletedAt'])
    ]);
    const covers=records.some(r=>r.assigneeType==='TEAM'&&ids.includes(r.assigneeId)&&onDate(r,v.date))||
      targets.some(r=>r.targetType==='TEAM'&&ids.includes(r.targetId)&&onDate(r,v.date));
    let current=false;
    if(!records.length&&!targets.length){
      const card=await src.find('cards',cardId);
      current=!!card&&card.currentAssigneeType==='TEAM'&&ids.includes(card.currentAssigneeId);
    }
    matchedCards.push(...candidates.filter(r=>r.cardId===cardId&&
      (covers||current||relevant(r)||nearbyBills.some(b=>b.cardId===cardId))));
  }
  const warnings:string[]=[];
  if(sameRequests.length)warnings.push('기존 경비 신청과 사용일·금액이 같습니다.');
  if(sameClaims.length)warnings.push('경비 전표와 사용일·금액이 같습니다.');
  if(matchedCards.length)warnings.push('팀 카드 사용 내역과 사용일·금액이 같습니다.');
  if(sameBills.length)warnings.push('같은 달의 카드 청구에 같은 금액이 있습니다.');
  const values={...v,teamName:team.name,chargeToTeamName:text(charge.name),categoryLabel:category.label};
  const sourceIds=[sameRequests,sameClaims,matchedCards,sameBills].map(idList);
  // Adding the user's reason only changes the memo, never the matching criteria.
  const fingerprint=(memo=values.memo)=>digest(JSON.stringify([{...values,memo},payer.companyId,charge.companyId,...sourceIds]));
  return {values,fingerprint,warnings};
}
