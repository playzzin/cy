import {randomUUID} from 'node:crypto';
import {Timestamp} from 'firebase-admin/firestore';
import {normalizeTeamMaterialTransaction,writeMaterialWithLog} from '../../teamMaterialTransactions';
import {need} from '../operations/common';
import {reject} from '../intakeFields';
import {selectRows} from './comparison';
import {previews,receipts} from './lab';
import {siteId,practice} from './samples';
import {deny,evaluate,hash,invalid,Session} from './storage';

type Review={scope:string;serial:string;stamp:string;uncertain:number[];mode:'gemini'|'source';
  expires:number;selected?:number[];done?:boolean};
const valid=(id:unknown)=>typeof id==='string'&&/^[a-f\d-]{36}$/.test(id)?id:invalid();
function verified(a:Session,doc:FirebaseFirestore.DocumentSnapshot){
  const data=doc.data();
  if(!data||data.scope!==a.scope)return deny();
  return data;
}

export async function analyze(a:Session,serial:string,mode:Review['mode'],uncertain:number[],now:number) {
  const {sheet,matches,stamp}=await evaluate(a,serial,uncertain);
  const id=randomUUID(),expires=now+600000;
  const proof:Review={scope:a.scope,serial,stamp,uncertain,mode,expires};
  a.tx.create(previews(a.uid).doc(id),proof);
  return {id,expires,mode,sheet,matches};
}

async function recheck(a:Session,review:Review,lines:unknown,now:number){
  need(review.expires>now,'확인 시간이 지났습니다. 전표를 다시 대조하세요.');
  const data=await evaluate(a,review.serial,review.uncertain);
  if(data.stamp!==review.stamp)reject('aborted','주문·자재·입고 내역이 바뀌었습니다. 전표를 다시 대조하세요.');
  const choice=selectRows(data.sheet,data.matches,lines);
  if(!choice)return invalid();
  return {...data,...choice};
}

export async function prepare(a:Session,input:any,now:number){
  const review=verified(a,await a.tx.get(previews(a.uid).doc(valid(input.id)))) as Review;
  if(review.selected)return invalid();
  const {rows,amount,sheet}=await recheck(a,review,input.lines,now);
  const id=randomUUID();
  a.tx.create(previews(a.uid).doc(id),{...review,selected:rows.map(r=>r.line)});
  return {id,expires:review.expires,invoice:sheet.invoice,rows,amount};
}

export async function submit(a:Session,input:any,now:number){
  if(input.confirmed!==true)return invalid();
  const id=valid(input.id);
  const ref=previews(a.uid).doc(id);
  const review=verified(a,await a.tx.get(ref)) as Review;
  if(!review.selected)return invalid();
  if(review.done)return id;
  const {rows,amount,sheet,masters}=await recheck(a,review,review.selected,now);
  const when=Timestamp.fromMillis(now);
  // Independent of user, tab, review, attempt or delivery-line order.
  const records=rows.map(r=>{
    const item=masters.find(m=>m.id===r.materialId)!;
    const tradeId='slip-'+hash([a.company.id,siteId,sheet.supplier,sheet.invoice,item.id]);
    const normalized=normalizeTeamMaterialTransaction({
      id:tradeId,siteId,materialId:item.id,itemName:item.itemName,materialKey:item.key,category:item.category,
      spec:item.spec,unit:item.unit,transactionDate:sheet.date,invoiceNumber:sheet.invoice,
      supplier:sheet.supplier,quantity:r.quantity,unitPrice:r.unitPrice
    },'inbound');
    return {...normalized,id:tradeId,itemName:item.itemName,spec:item.spec,unit:item.unit,companyId:a.company.id,siteName:sheet.site,orderNumber:sheet.order,
      slipReviewId:id,practice,registeredBy:a.uid,registeredByName:a.name,updatedBy:a.uid,createdAt:when,updatedAt:when};
  });
  const refs=records.map(r=>a.db.doc('materialInbounds/'+r.id));
  const collisions=await a.tx.getAll(...refs,...records.map(r=>a.db.doc('materialOutbounds/'+r.id)));
  need(!collisions.some(d=>d.exists),'이미 처리한 전표입니다. 최근 입고 기록을 확인하세요.');
  for(const [index,row] of records.entries()){
    writeMaterialWithLog(a.tx,a.db,'inbound',a,refs[index],undefined,row,when,'aiAgentMaterialSlips');
  }
  a.tx.create(receipts(a.uid).doc(id),{
    scope:a.scope,invoice:sheet.invoice,order:sheet.order,site:sheet.site,date:sheet.date,at:now,mode:review.mode,
    amount,rows:rows.map((r,i)=>({...r,id:records[i].id,itemName:records[i].itemName,spec:records[i].spec,unit:records[i].unit}))
  });
  a.tx.update(ref,{done:true});
  return id;
}

// A network retry uses the same proof. Always verify the persisted ledger in a new transaction.
export async function verify(a:Session,id:unknown) {
  const record=verified(a,await a.tx.get(receipts(a.uid).doc(valid(id))));
  const refs:FirebaseFirestore.DocumentReference[]=record.rows.map(r=>a.db.doc('materialInbounds/'+r.id));
  const docs=await a.tx.getAll(...refs);
  const rows=docs.map((doc,i)=>{
    const expected=record.rows[i],row=doc.data();
    const ok=!!row&&!row.deletedAt&&!['cancelled','canceled','취소','삭제','deleted'].includes(row.status)&&row.slipReviewId===id&&row.registeredBy===a.uid&&
      row.companyId===a.company.id&&row.siteId===siteId&&row.orderNumber===record.order&&row.invoiceNumber===record.invoice&&
      row.materialId===expected.materialId&&row.transactionDate===record.date&&row.unit===expected.unit&&
      row.quantity===expected.quantity&&row.unitPrice===expected.unitPrice&&row.amount===expected.amount&&
      row.itemName===expected.itemName&&row.spec===expected.spec;
    return {...expected,ok};
  });
  const ok=rows.every(r=>r.ok)&&rows.reduce((n,r)=>n+r.amount,0)===record.amount;
  return {id,invoice:record.invoice,order:record.order,date:record.date,site:record.site,at:record.at,
    amount:record.amount,mode:record.mode,rows,ok};
}
