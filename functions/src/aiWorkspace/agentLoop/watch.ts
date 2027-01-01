import * as admin from 'firebase-admin';
import type {Grant} from './plan';
import {changed,check,dayAt,denied,invalid} from '../menuReports/table';
import {hash} from '../routines/storage';
import {compareDailyBoard} from '../missingDaily';
import {owner,read} from '../billingTransfer/store';
import {catalog} from '../billingTransfer/model';

type Rule={hour:number;daily:boolean;duplicate:boolean;gap:boolean};
type Alert={kind:'daily'|'duplicate'|'gap';count:number;amount:number;basis:string;id:string;read:boolean};
type Tx=FirebaseFirestore.Transaction;
type Bill={id:string;totalAmount:number;lineItems:{cancelled?:boolean;sourceId?:string;amount:number}[]};
export function anomalies(bills:Bill[]){
  const seen=new Set<string>(),dupes:string[]=[],gap:string[]=[];
  let amount=0;
  for(const b of bills){
    let total=0;
    for(const line of b.lineItems){
      if(line.cancelled)continue;
      total+=line.amount;
      if(!line.sourceId)continue;
      if(seen.has(line.sourceId))dupes.push(line.sourceId);
      seen.add(line.sourceId);
    }
    if(total!==b.totalAmount){gap.push(b.id);amount+=Math.abs(total-b.totalAmount);}
  }
  return {dupes,gap,amount};
}
export const due=(hour:number,now:number)=>new Date(now+32400000).getUTCHours()>=hour;
export async function watch(tx:Tx,uid:string,role:string,grant:Grant,input:Record<string,any>,now:number){
  const ref=admin.firestore().doc('server_settings/ai_workspace').collection('agent_inboxes').doc(hash([uid,'home',role]));
  const state=await tx.get(ref);
  const revision=hash([ref.id,state.updateTime?.seconds??0,state.updateTime?.nanoseconds??0]);
  let rule=state.get('rule') as Rule|undefined;
  const action=input.action;
  if(action==='agentWatchOff'||action==='agentWatchSet'){
    if(input.revision!==revision)return changed();
    if(input.confirmed!==true||!grant.save)return denied();
    if(action==='agentWatchOff'){tx.delete(ref);return {enabled:false};}
    rule=input.rule as Rule;
    if(!rule||Object.keys(rule).sort().join()!=='daily,duplicate,gap,hour'||!Number.isInteger(rule.hour)||
       rule.hour<0||rule.hour>23||![rule.daily,rule.duplicate,rule.gap].every(x=>typeof x==='boolean')||
       !(rule.daily||rule.duplicate||rule.gap))return invalid('시간과 알림을 받을 항목을 선택하세요.');
  }
  if(!rule)return {revision,enabled:false,items:[]};
  if(rule.daily&&(!grant.routes.daily||!grant.routes.calendar)||(rule.duplicate||rule.gap)&&!grant.routes.card){
    if(action==='agentWatch')return {enabled:true,restricted:true,revision,items:[]};
    return denied();
  }
  if(action==='agentWatchSet'){
    tx.set(ref,{rule,seen:state.get('seen')||[]});
    return {enabled:true};
  }
  const items:Alert[]=[],date=dayAt(now),month=date.slice(0,7);
  const seen:string[]=state.get('seen')||[];
  const add=(kind:Alert['kind'],evidence:unknown[],basis:string,amount=0)=>{
    if(!evidence.length)return;
    const id=hash([ref.id,date,kind,evidence,amount]);
    items.push({kind,basis,count:evidence.length,amount,id,read:seen.includes(id)});
  };
  let boardAvailable=false;
  if(due(rule.hour,now)){
    if(rule.daily){
      const db=admin.firestore(),board=(await tx.get(db.doc('schedule_confirmation_boards/'+date))).data();
      if(board?.status==='confirmed'&&(!board.companyId||board.companyId==='home')&&!board.isDeleted&&!board.deletedAt){
        const docs=await tx.get(db.collection('daily_reports').where('date','==',date)
          .select('siteId','teamId','responsibleTeamId','status','companyId','deletedAt','isDeleted').limit(501));
        check(docs.size<=500);
        const reports=docs.docs.map(d=>d.data()).filter(r=>(!r.companyId||r.companyId==='home')&&!r.deletedAt&&!r.isDeleted);
        const {missing,uncertain}=compareDailyBoard(board.assignments,reports,'all');
        boardAvailable=uncertain===0;
        add('daily',missing,date+' 확정 배정과 담당팀별 제출 일보');
      }
    }
    if(rule.duplicate||rule.gap){
      const access=await owner(tx,uid);
      const data=await read(access,catalog.filter(a=>a.kind==='card').map(a=>a.id));
      const rows=data.assets.flatMap(a=>a.bills.filter(b=>b.yearMonth===month&&!b.cancelledAt&&['DRAFT','CONFIRMED'].includes(b.status)));
      const {dupes,gap,amount}=anomalies(rows);
      if(rule.duplicate)add('duplicate',dupes.sort(),month+' 카드 청구 원본 번호 중복');
      if(rule.gap)add('gap',gap.sort(),month+' 카드 청구서와 세부 금액 차이',amount);
    }
  }
  if(action==='agentWatchRead'){
    if(!grant.save||input.revision!==revision||!items.some(x=>x.id===input.id))return changed();
    tx.update(ref,{seen:[...new Set([...seen,input.id])].slice(-100)});
  }
  return {enabled:true,revision,rule,date,items,boardAvailable,due:due(rule.hour,now)};
}
