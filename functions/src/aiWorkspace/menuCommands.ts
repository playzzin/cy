import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {currentAgent,readAgentPosition,requireFeature} from './positionPolicy';
import {workspaceRuntimeAllows} from './runtime';
import {inLab} from './monthlySupport/access';
import {digest,reject} from './intakeFields';

// A menu grant only selects a registered ability. The client cannot supply a
// collection, arbitrary query, target user, automation, columns or write payload.
export const menuKeys:Record<string,string[]>={
  menuCheck:['path','mode'],menuRows:['path','mode'],menuPreview:['path','mode','draft'],
  menuInspect:['path','mode','draft','ticket'],
  menuCommit:['path','mode','draft','ticket','confirmed']
};
type Session=Awaited<ReturnType<typeof currentAgent>>;
const deny=():never=>reject('permission-denied','원본 메뉴와 업무 권한을 다시 확인해 주세요.');
const invalid=():never=>reject('invalid-argument','메뉴와 변경 항목을 확인해 주세요.');
const stale=():never=>reject('aborted','원본이나 검토 요청이 바뀌었습니다. 다시 조회해 주세요.');
export function menuLab(uid:string,dev:boolean){
  return inLab()&&(dev&&uid==='cy-agent-demo-dev'||!dev&&/^cy-agent-demo-(manager|leader)$/.test(uid));
}
export function hasMenu(list:unknown,path:string):boolean{
  return Array.isArray(list)&&list.some(v=>v&&typeof v==='object'&&!v.hide&&!v.hidden&&!v.disabled&&
    v.isActive!==false&&!v.roles?.length&&(v.path===path||hasMenu(v.sub,path)));
}
const master:Record<string,string>={
  '/database/manpower-db':'workers','/database/manpower-db?newTab=1':'workers',
  '/manpower/summary':'workers','/manpower/team-management':'teams',
  '/database/company-db':'companies','/site/management':'sites',
  '/site/management/closed':'sites','/manpower/refine-sites':'sites',
  '/manpower/refine-companies':'companies','/manpower/refine-teams':'teams','/manpower/refine-workers':'workers',
};
type Doc=FirebaseFirestore.DocumentSnapshot;
type Data=FirebaseFirestore.DocumentData;
const safeId=(id:unknown):id is string=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id);
const revision=(d:Doc)=>digest(JSON.stringify([d.ref.path,d.updateTime?.seconds,d.updateTime?.nanoseconds]));
const own=(r:Data|undefined,uid:string,todo:boolean)=>r&&!r.isDeleted&&!r.deletedAt&&
  (todo?r.createdById===uid:r.userId===uid&&r.scope==='private'&&!r.isShared&&!r.sharedWith?.length);
const editable=(r:Data,todo:boolean)=>todo?r.status==='요청'&&!r.automation?.autoRun:
  ['text','checklist'].includes(r.type)&&!r.isLocked&&!r.isShared;
const label=(v:unknown)=>typeof v==='string'?v.slice(0,120):'';
function personalRow(doc:Doc,todo:boolean){
  const r=doc.data()!;
  const progress=Array.isArray(r.checklistItems)?r.checklistItems.filter((i:any)=>i?.isChecked===true).length+' / '+r.checklistItems.length:'';
  return {id:doc.id,version:revision(doc),editable:editable(r,todo),title:label(r.title),
    detail:todo?label(r.dueDate):r.type==='checklist'?'체크 '+progress:'개인 메모',
    status:todo?label(r.status):'비공개',priority:label(r.priority)};
}
function parseDraft(input:unknown,todo:boolean,edit:boolean){
  if(!input||typeof input!=='object'||Array.isArray(input))return invalid();
  const data=input as Data;
  if(Object.keys(data).sort().join()!=='date,id,priority,title,version')return invalid();
  const {id,version,date,priority}=data;
  if(edit?!safeId(id)||typeof version!=='string'||!version:id!==''||version!=='')return invalid();
  if(typeof date!=='string'||(!todo&&date)||date&&(!/^20\d\d-\d\d-\d\d$/.test(date)||
    !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))return invalid();
  if(!(todo?['보통','긴급']:['low','medium','high']).includes(priority))return invalid();
  const title=typeof data.title==='string'?data.title.trim().normalize('NFKC'):'';
  if(!title||title.length>80||/^[=+@-]|[\p{Cc}\p{Cf}<>]|(?:\d[\s.-]*){9}|@|계좌번호|주민번호|비밀번호/u.test(title))
    return reject('invalid-argument','개인정보와 수식을 제외한 제목을 80자 이내로 입력해 주세요.');
  return {date,id,priority,title,version};
}
export async function menuCommand(session:Session,input:Record<string,any>,clock=Date.now){
  const {action,path,mode}=input;
  if(!Object.hasOwn(menuKeys,action)||typeof path!=='string'||!/^\/[a-z0-9_/-]+(?:\?[a-z0-9_=&-]+)?$/i.test(path)||
    path.length>240||path.includes('//')||!['read','add','edit','output'].includes(mode))return invalid();
  const db=admin.firestore(),uid=session.uid;
  const todo=path==='/todo',personal=todo||path==='/memos';
  const change=mode==='edit'||mode==='add';
  return db.runTransaction(async tx=>{
    const {actor,menu,runtime}=await readAgentPosition(uid,tx);
    if(!actor||!menuLab(uid,actor.dev)||session.actor.position.id!==actor.position.id||
       actor.accessRevision!==session.actor.accessRevision||runtime.revision!==session.runtime.revision||
       !workspaceRuntimeAllows(runtime,uid)||!hasMenu(menu?.['pos_'+actor.position.id]?.menu,path))return deny();
    for(const f of ['read','workHub','menuActions'] as const)requireFeature(actor,f);
    if(mode==='output')requireFeature(actor,'export');
    if(change)requireFeature(actor,'save');
    if(personal)requireFeature(actor,todo?'myRequests':'myChecklist');
    if(action==='menuCheck')return {path,mode,allowed:true};
    if(!personal&&(!actor.dev||!Object.hasOwn(master,path)||change))return deny();
    const collection=db.collection(personal?todo?'tasks':'smart_memos':master[path]);
    if(action==='menuRows'){
      const owner=todo?'createdById':'userId';
      const query=personal?collection.where(owner,'==',uid).select(owner,'title','priority','status','dueDate','automation.autoRun',
        'type','scope','sharedWith','isShared','isLocked','checklistItems','deletedAt','isDeleted'):
        collection.select('name','status','deletedAt','isDeleted','companyName','type','constructorCompanyName','teamName');
      const snapshot=await tx.get(query.limit(501));
      if(snapshot.size>500)return reject('resource-exhausted','500건을 넘어 원본에서 직접 조회해 주세요.');
      const rows=snapshot.docs.filter(d=>!personal||safeId(d.id))
        .filter(d=>path!=='/site/management/closed'||['completed','closed','마감'].includes(label(d.get('status')).trim().toLowerCase()))
        .filter(d=>personal?own(d.data(),uid,todo):
        !d.get('isDeleted')&&!d.get('deletedAt')).map(d=>personal?personalRow(d,todo):{
          id:d.id,version:revision(d),title:label(d.get('name')),status:label(d.get('status')),
          detail:label(d.get('teamName')||d.get('companyName')||d.get('constructorCompanyName')||d.get('type')),
          editable:false,priority:''});
      return {path,mode,rows,proof:digest(JSON.stringify([uid,path,rows]))};
    }
    if(!personal||!change)return invalid();
    const draft=parseDraft(input.draft,todo,mode==='edit');
    const now=clock(),commit=action==='menuCommit',inspect=action==='menuInspect';
    const ticket=commit||inspect?input.ticket:randomUUID();
    if(!safeId(ticket)||commit&&input.confirmed!==true)return invalid();
    const ref=db.doc('server_settings/ai_workspace').collection('menu_reviews').doc(digest(uid+'|'+ticket));
    const record=collection.doc(mode==='edit'?draft.id:'cy-agent-'+ticket);
    const binding=digest(JSON.stringify([uid,actor.position.id,actor.accessRevision,actor.revision,runtime.revision,path,mode,draft]));
    const [pending,original]=await tx.getAll(ref,record);
    const old=original.data();
    if(commit||inspect){
      if(!pending.exists||pending.get('binding')!==binding||pending.get('expires')<=now)return stale();
      if(pending.get('saved')){
        if(!own(old,uid,todo))return stale();
        if(inspect){
          if(!original.updateTime?.isEqual(pending.updateTime!)||old!.title!==draft.title||old!.priority!==draft.priority||
            (todo&&old!.dueDate!==draft.date))return stale();
          return {state:'saved',record:record.id};
        }
        return {record:record.id,repeated:true};
      }
    }
    if(mode==='edit'){
      if(!own(old,uid,todo)||!editable(old!,todo))return deny();
      if(revision(original)!==draft.version)return stale();
    }else if(original.exists)return stale();
    if(inspect)return {state:'pending'};
    const fields={title:draft.title,priority:draft.priority,...(todo?{dueDate:draft.date}:{})};
    if(!commit){
      if(old&&Object.entries(fields).every(([key,val])=>val===(old[key]??'')))
        return reject('failed-precondition','변경된 항목이 없습니다.');
      tx.create(ref,{binding,expires:now+300000,expireAt:admin.firestore.Timestamp.fromMillis(now+300000),saved:false});
      return {ticket,before:old?personalRow(original,todo):null,after:fields};
    }
    const stamp=admin.firestore.Timestamp.fromMillis(now);
    if(mode==='edit')tx.update(record,{...fields,updatedAt:todo?new Date(now).toISOString():stamp});
    else tx.create(record,todo?{...fields,createdById:uid,createdBy:session.profile.displayName,assignee:session.profile.displayName,
      status:'요청',createdAt:new Date(now).toISOString(),comments:[],image:null,images:[],automation:{mode:'manual',autoRun:false}}:
      {...fields,userId:uid,scope:'private',type:'text',content:'',color:'white',order:now,x:0,y:0,w:4,h:4,
        isPinned:false,checklistItems:[],createdAt:stamp,updatedAt:stamp});
    tx.update(ref,{saved:true});
    return {record:record.id,repeated:false};
  });
}
