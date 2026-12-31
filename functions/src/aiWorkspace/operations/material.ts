import { Timestamp } from 'firebase-admin/firestore';
import { randomUUID } from 'crypto';
import { digest, reject } from '../intakeFields';
import { normalizeTeamMaterialTransaction, writeMaterialWithLog } from '../../teamMaterialTransactions';
import { active, Data, dateOf, key, need, numeric, Result, Source, text } from './common';

type Actor = {uid:string;name:string;revision:string};
export function materialInput(data:Data) {
  const direction=text(data.direction);
  const id=key(data.tradeId);
  need(['inbound','outbound'].includes(direction) && /^[\w-]{4,80}$/.test(id), '입출고 방향과 거래 ID를 확인해 주세요.');
  const price=direction==='inbound'?numeric(data.price):0;
  const quantity=numeric(data.quantity);
  need(quantity>0 && Number.isSafeInteger(quantity) && price>=0 && Number.isSafeInteger(price*quantity),'수량과 단가를 확인해 주세요.');
  return {id, direction, quantity, price, materialId:key(data.product), siteId:key(data.site), date:dateOf(data.date)};
}
async function currentStock(src:Source,site:string,material:string) {
  const get=async (collection:string)=>(await src.list(collection,[['materialId','==',material]],['siteId','quantity','deletedAt'],10000))
    .filter(r=>!r.deletedAt && r.siteId===site).reduce((n,row)=>n+numeric(row.quantity),0);
  return await get('materialInbounds') - await get('materialOutbounds');
}
export async function materialOperation(src:Source,data:Data,actor:Actor,approval?:{token:string; confirmed:boolean}):Promise<Result> {
  const request=materialInput(data);
  const {db,tx}=src;
  const {id, direction, quantity, materialId, siteId, date, price}=request;
  const inbound=direction==='inbound', title=inbound?'입고':'출고';
  const base=db.doc('server_settings/ai_workspace');
  const lock=base.collection('material_jobs').doc(id);
  const draft=base.collection('material_checks').doc(digest(actor.uid+'|'+id));
  const doc=db.collection(inbound?'materialInbounds':'materialOutbounds').doc(id);
  const [saved, previous, other, check]=await tx.getAll(lock, doc, db.collection(inbound?'materialOutbounds':'materialInbounds').doc(id),draft);
  const fingerprint=digest(JSON.stringify(request));
  if (saved.exists) {
    if (!approval?.confirmed || saved.get('uid')!==actor.uid || saved.get('fingerprint')!==fingerprint ||
        saved.get('token')!==approval.token) reject('already-exists','이미 사용한 거래 ID입니다. 이전 거래를 덮어쓰지 않았습니다.');
    need(previous.exists,'등록된 거래가 이후 삭제되었습니다. 원장에서 확인해 주세요.');
    return JSON.parse(saved.get('resultJson')) as Result;
  }
  if (previous.exists||other.exists) reject('already-exists','기존 거래 ID를 사용한 신규 등록은 불가능합니다.');
  const site=await src.get('sites',siteId), item=await src.get('materials',materialId);
  need(active(site) && active(item) && text(site.name) && text(item.unit) && text(item.spec),'현장·품목·규격·단위를 확인해 주세요.');
  const row=normalizeTeamMaterialTransaction({id,siteId,materialId,itemName:item.itemName,materialKey:text(item.materialKey)||materialId,
    spec:item.spec,category:text(item.category),unit:item.unit,transactionDate:date,quantity,unitPrice:price},direction);
  const stock=await currentStock(src,siteId,materialId);
  const projected=stock+(inbound?quantity:-quantity);
  need(projected>=0 && Number.isSafeInteger(projected),'현장 재고가 부족하거나 수량이 올바르지 않습니다.');
  const review=digest(JSON.stringify([row,site.name,stock,actor.revision]));
  const result:Result={title:site.name+' · 자재 '+title, metrics:[['현재 재고',stock+item.unit],[title+' 수량',quantity+item.unit],['반영 후',projected+item.unit]],
    columns:['거래 ID','일자','품목','규격','수량',...(inbound?['단가']:[])],
    rows:[[id,date,row.itemName,row.spec,quantity+row.unit,...(inbound?[price.toLocaleString('ko-KR')+'원']:[])]],
    note:'현장과 품목 ID가 일치하는 전체 입고에서 출고를 뺀 값입니다. 검토 후 10분 이내에만 등록할 수 있습니다.'};
  if (!approval) {
    const token=randomUUID();
    tx.set(draft,{uid:actor.uid,review,token,fingerprint,expiresAt:Timestamp.fromMillis(Date.now()+600000)});
    return {...result,receipt:token};
  }
  if (!approval.confirmed || !check.exists || check.get('token')!==approval.token || check.get('review')!==review ||
      check.get('fingerprint')!==fingerprint || check.get('expiresAt').toMillis()<=Date.now())
    reject('aborted','검토한 거래·재고가 변경되었거나 시간이 지났습니다. 다시 확인해 주세요.');
  const now=Timestamp.now();
  const after={...row,siteName:site.name,registeredBy:actor.uid,registeredByName:actor.name,createdAt:now,updatedAt:now,updatedBy:actor.uid};
  writeMaterialWithLog(tx,db,direction,actor,doc,undefined,after,now,'aiAgentOperations');
  const final={...result,saved:true,note:'신규 '+title+' 1건 등록 · '+id+'. 등록 직후 원장을 다시 조회했습니다.'};
  tx.create(lock,{uid:actor.uid,token:approval.token,fingerprint,resultJson:JSON.stringify(final),createdAt:now});
  tx.delete(draft);
  return final;
}
export async function verifyStock(src:Source,data:Data,result:Result):Promise<Result>{
  const entry=materialInput(data);
  const row=await src.get(entry.direction==='inbound'?'materialInbounds':'materialOutbounds',entry.id);
  need(row.quantity===entry.quantity && row.siteId===entry.siteId && row.materialId===entry.materialId && row.transactionDate===entry.date,
    '등록된 거래가 이후 변경되었습니다. 원장을 다시 확인해 주세요.');
  const total=await currentStock(src,entry.siteId,entry.materialId);
  return {...result,metrics:[['등록 건수','1건'],['거래 수량',entry.quantity+row.unit],['재조회 재고',total+row.unit]]};
}
