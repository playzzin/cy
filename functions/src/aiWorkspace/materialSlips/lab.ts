import * as admin from 'firebase-admin';
import {randomInt} from 'node:crypto';
import {catalog, Category, ordered, practice, samples, siteId, siteName, supplier, ticket} from './samples';
import {need} from '../operations/common';

export function materialLabEnabled(){
  const env=process.env;
  return ['cy-erp-staging-9c1e4','demo-cy-agent-materials'].includes(env.GCLOUD_PROJECT||'') &&
    [env.FIREBASE_AUTH_EMULATOR_HOST,env.FIRESTORE_EMULATOR_HOST].every(v=>/^127\.0\.0\.1:\d+$/.test(v||'')) &&
    (!admin.app().options.projectId||admin.app().options.projectId===env.GCLOUD_PROJECT);
}

export const root=()=>admin.firestore().doc('server_settings/ai_workspace');
export const orders=()=>root().collection('material_lab_orders');
export const spaces=(uid:string)=>root().collection('material_slip_desks').doc(uid);
export const previews=(uid:string)=>spaces(uid).collection('reviews');
export const receipts=(uid:string)=>spaces(uid).collection('receipts');

export function orderData(serial:string,kind:Category,ownerUid='',now=0) {
  return {practice,serial,kind,companyId:'home',siteId,ownerUid,supplier,status:'open',
    orderNumber:'PO-'+serial,created:now,lines:ordered};
}

export function addPractice(tx:FirebaseFirestore.Transaction,uid:string,now:number){
  const serial=String(randomInt(10000000,100000000));
  tx.create(orders().doc(serial),orderData(serial,'normal',uid,now));
  return {serial};
}

// Called only by the isolated seed scripts. Never replace a fixture or another user's row.
export async function seedSlips(){
  if(!materialLabEnabled())throw Error('Local material lab required');
  const db=admin.firestore();
  const entries=new Map<FirebaseFirestore.DocumentReference,Record<string,unknown>>();
  const shared={companyId:'home',practice,status:'active',isActive:true};
  entries.set(db.doc('sites/'+siteId),{...shared,name:siteName,companyName:'청연이엔지'});
  for(const m of catalog)entries.set(db.doc('materials/'+m.id),{
    ...shared,...m,materialKey:m.id,category:'가상 자재'
  });
  for(const [serial,kind] of Object.entries(samples)){
    entries.set(orders().doc(serial),orderData(serial,kind));
    const sheet=ticket(serial,kind);
    const previous=kind==='mixed'?[{...catalog[2],quantity:4,unitPrice:3500}]:
      kind==='repeat'?sheet.rows.map((r,i)=>({...catalog[i],quantity:r.quantity,unitPrice:r.unitPrice})):[];
    for(const m of previous){
      const id='slip-origin-'+serial+'-'+m.id;
      entries.set(db.doc('materialInbounds/'+id),{
        ...shared,...m,id,siteId,siteName,materialId:m.id,materialKey:m.id,supplier,orderNumber:sheet.order,
        invoiceNumber:kind==='repeat'?sheet.invoice:'IN-9000',amount:m.quantity*m.unitPrice,
        transactionDate:kind==='repeat'?sheet.date:'2026-12-29',registeredBy:'virtual-seed'
      });
    }
  }
  return db.runTransaction(async tx=>{
    const previous=await tx.getAll(...entries.keys());
    need(previous.every(s=>!s.exists||s.get('practice')===practice),'같은 ID의 다른 연습 자료가 있습니다.');
    const missing=previous.filter(s=>!s.exists);
    for(const [ref,data] of entries)if(missing.some(s=>s.ref.path===ref.path))tx.create(ref,data);
    return missing.length;
  });
}
