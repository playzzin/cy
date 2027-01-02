import {reject} from './intakeFields';
import {inLab} from './monthlySupport/access';
import type {TaskId} from './workCatalog';

type RecordRow=FirebaseFirestore.DocumentData;
export type PersonalJob='A45'|'A46';
export function isPersonal(id:TaskId):id is PersonalJob{return id==='A45'||id==='A46';}

// The lab grants only direct, visible menu entries in the account's primary position.
// Linked positions, a similarly named user or a shared memo are not grants.
export function personalMenu(id:PersonalJob,menu:RecordRow|undefined,position:string){
  const path=id==='A45'?'/todo':'/memos';
  const has=(items:unknown):boolean=>Array.isArray(items)&&items.some(item=>
    item&&typeof item==='object'&&!item.hide&&!item.roles?.length&&
    (item.path===path||has(item.sub)));
  return inLab()&&has(menu?.['pos_'+position.replace(/^pos_/,'')]?.menu);
}

const isDate=(s:unknown):s is string=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&
  Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function countRequests(rows:RecordRow[],today:string){
  const result={total:rows.length,active:0,review:0,done:0,unknown:0,overdue:0,today:0,undated:0,urgent:0};
  for(const row of rows){
    // '완료' is awaiting the requester's review in TodoPage. '검토' is closed.
    const status=String(row.status||'').replace(/\s/g,'').toLowerCase();
    if(['검토','완료함','완료됨','최종','closed','done','complete','completed'].includes(status)){result.done++;continue;}
    if(['완료','검토중'].includes(status)){result.review++;continue;}
    if(!['요청','요청중','재요청','진행','진행중'].includes(status)){result.unknown++;continue;}
    result.active++;
    if(row.priority==='긴급')result.urgent++;
    if(!isDate(row.dueDate))result.undated++;
    else if(row.dueDate<today)result.overdue++;
    else if(row.dueDate===today)result.today++;
  }
  return result;
}
export function countChecklist(rows:RecordRow[]){
  const result={total:0,open:0,important:0,pending:0,checked:0,unknown:0,items:0,malformed:0};
  for(const row of rows){
    if(row.type!=='checklist')continue;
    result.total++;
    if(!Array.isArray(row.checklistItems)){result.malformed++;continue;}
    let open=false;
    for(const item of row.checklistItems){
      result.items++;
      if(item?.isChecked===true)result.checked++;
      else if(item?.isChecked===false){result.pending++;open=true;}
      else result.unknown++;
    }
    if(open){result.open++;if(row.priority==='high')result.important++;}
  }
  return result;
}

export async function readPersonal(tx:FirebaseFirestore.Transaction,db:FirebaseFirestore.Firestore,uid:string,id:PersonalJob,now:number){
  if(!inLab())return reject('permission-denied','가상 업무 환경을 확인해 주세요.');
  const requests=id==='A45';
  const owner=requests?'createdById':'userId';
  const fields=requests?['status','dueDate','priority']:['type','priority','checklistItems'];
  const query=db.collection(requests?'tasks':'smart_memos').where(owner,'==',uid)
    .select(owner,...fields,'deletedAt','isDeleted').limit(501);
  const snapshot=await tx.get(query);
  if(snapshot.size>500)return reject('resource-exhausted','내 원본이 500건을 넘어 집계를 중단했습니다. 원본 메뉴에서 확인해 주세요.');
  const rows=snapshot.docs.map(d=>d.data()).filter(r=>r[owner]===uid&&!r.deletedAt&&!r.isDeleted);
  const day=new Date(now+9*3600000).toISOString().slice(0,10);
  // Return counters only. Never send a title, comment, task ID or checklist label to the model.
  return requests?{id:'A45' as const,day,counts:countRequests(rows,day)}:
    {id:'A46' as const,day,counts:countChecklist(rows)};
}
