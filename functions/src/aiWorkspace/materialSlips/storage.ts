import * as admin from 'firebase-admin';
import {digest,reject} from '../intakeFields';
import {readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {registrationCompany} from '../../teamWorkerRequests';
import {originalAccess} from '../operations';
import {active,need,Source,text,Tx} from '../operations/common';
import {categories,Category,practice,samples,siteId,siteName,supplier,ticket} from './samples';
import {addPractice,materialLabEnabled,orders,receipts,spaces} from './lab';
import {reconcile} from './comparison';

export const hash=(data:unknown)=>digest(JSON.stringify(data));
export const deny=():never=>reject('permission-denied','가상 입고 권한과 소속 회사를 확인해 주세요.');
export const invalid=():never=>reject('invalid-argument','전표와 선택한 항목을 확인해 주세요.');
export const serialOf=(s:unknown)=>typeof s==='string'&&/^(?:910[123]|[1-9]\d{7})$/.test(s)?s:invalid();

export async function access(tx:Tx,uid:string) {
  if(!materialLabEnabled())return deny();
  const {actor,profile,runtime}=await readAgentPosition(uid,tx);
  if(!actor||!profile||!workspaceRuntimeAllows(runtime,uid)||!originalAccess('material',profile)||
    profile.deletedAt||profile.retiredAt||profile.resignedAt||profile.isActive===false)return deny();
  for(const feature of ['read','material','materialSlip'] as const)requireFeature(actor,feature);
  const db=admin.firestore(), company=await registrationCompany(db,tx);
  // The original local DEV fixture predates companyId. No other unassigned profile inherits this scope.
  const labDev=actor.dev&&uid==='cy-agent-demo-dev'&&!profile.companyId;
  if(company.id!=='home'||(!labDev&&profile.companyId!==company.id))return deny();
  const scope=hash([uid,practice,company,actor.position.id,actor.accessRevision,runtime.revision,
    profile.companyId,profile.teamId,profile.linkedCompanyIds,profile.role]);
  return {uid,scope,company,tx,db,src:new Source(db,tx),name:text(profile.name)||text(profile.displayName)||'가상 담당자'};
}
export type Session=Awaited<ReturnType<typeof access>>;

function owns(a:Session,order:FirebaseFirestore.DocumentData,serial:string) {
  return order?.companyId===a.company.id&&order.siteId===siteId&&order.practice===practice&&
    order.orderNumber==='PO-'+serial&&order.serial===serial&&order.supplier===supplier&&categories.includes(order.kind)&&
    (Object.hasOwn(samples,serial)?order.ownerUid===''&&samples[serial]===order.kind:
      order.ownerUid===a.uid&&order.kind==='normal');
}
export async function list(a:Session) {
  const [defaults,personal,history]=await Promise.all([
    a.tx.getAll(...Object.keys(samples).map(s=>orders().doc(s))),
    a.tx.get(orders().where('ownerUid','==',a.uid).orderBy('created','desc').limit(12)),
    a.tx.get(receipts(a.uid).where('scope','==',a.scope).orderBy('at','desc').limit(20))
  ]);
  const items=[...defaults,...personal.docs].filter(d=>owns(a,d.data(),d.id)&&d.get('status')==='open')
    .map(d=>({serial:d.id,kind:d.get('kind') as Category}));
  const results=history.docs.map(d=>({id:d.id,invoice:d.get('invoice'),at:d.get('at'),count:d.get('rows').length,amount:d.get('amount')}));
  return {company:a.company.name,items,results};
}
export async function limit(a:Session,now:number,kind:'issue'|'read') {
  const ref=spaces(a.uid), doc=await a.tx.get(ref);
  const bucket=Math.floor(now/60000), previous=doc.get(kind);
  const used=previous?.bucket===bucket?previous.used:0;
  if(used>=5)reject('resource-exhausted','잠시 후 다시 요청해 주세요. 가상 원본 대조는 계속 사용할 수 있습니다.');
  a.tx.set(ref,{[kind]:{bucket,used:used+1}},{merge:true});
  return kind==='issue'?addPractice(a.tx,a.uid,now):undefined;
}
export async function loadOrder(a:Session,serial:string) {
  const snapshot=await a.tx.get(orders().doc(serialOf(serial)));
  const o=snapshot.data();
  if(!owns(a,o,serial))return deny();
  need(o.status==='open'&&Array.isArray(o.lines)&&o.lines.length>0,'주문 상태를 확인하세요.');
  const site=await a.src.get('sites',siteId);
  if(site.companyId!==a.company.id||site.practice!==practice||site.name!==siteName)return deny();
  need(active(site)&&site.status==='active','입고 가능한 현장이 아닙니다.');
  const sheet=ticket(serial,o.kind);
  return {sheet,lines:o.lines,version:snapshot.updateTime.toMillis(),site};
}
export async function evaluate(a:Session,serial:string,uncertain:number[]) {
  const {sheet,lines,version,site}=await loadOrder(a,serial);
  const [masterDocs,ledgerDocs]=await Promise.all([
    a.src.list('materials',[['companyId','==',a.company.id]],['itemName','spec','unit','materialKey','category','isActive','status','deletedAt','practice']),
    a.src.list('materialInbounds',[['siteId','==',siteId]],
      ['companyId','materialId','invoiceNumber','orderNumber','unit','quantity','deletedAt','status'],5000)
  ]);
  const masters=masterDocs.filter(m=>active(m)).map(m=>({
    id:m.id,itemName:text(m.itemName),spec:text(m.spec),unit:text(m.unit),
    key:text(m.materialKey)||m.id,category:text(m.category),practice:m.practice===practice
  }));
  const ledger=ledgerDocs.filter(l=>!l.deletedAt&&!['cancelled','canceled','취소','삭제','deleted'].includes(l.status)&&(!l.companyId||l.companyId===a.company.id))
    .map(l=>({id:l.id,materialId:l.materialId,invoiceNumber:l.invoiceNumber,orderNumber:l.orderNumber,quantity:l.quantity,unit:l.unit}));
  const matches=reconcile(sheet,masters,lines,ledger,uncertain);
  for(const m of matches)if(!m.issue&&!masters.find(p=>p.id===m.materialId)?.practice)m.issue='가상 자재 연결 확인 필요';
  const relevant=new Set(matches.map(m=>m.materialId));
  const stamp=hash([a.scope,sheet,version,lines,site.name,matches,
    masters.filter(m=>relevant.has(m.id)),ledger.filter(l=>relevant.has(l.materialId))]);
  return {sheet,matches,stamp,masters};
}
