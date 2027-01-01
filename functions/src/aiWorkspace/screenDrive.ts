import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {currentAgent,readAgentPosition,requireFeature} from './positionPolicy';
import {workspaceRuntimeAllows} from './runtime';
import {digest,reject} from './intakeFields';
import {hasMenu,menuLab} from './menuCommands';
import {pageFor,resolveDrive,visibleRoutes} from './screenRoute';
import {captions,checkSurface,liveCommand,liveKeys} from './screenSurface';
import {changes,creation,findTarget,invalid,owns,selected,store,validId,validateFields,version} from './screenFields';

// A plan permits navigation and prefill only. Approval is bound to the form
// version, the user, the exact fields and the latest review for this job.
export const driveKeys={
  ...liveKeys,
  drivePlan:['question','current'],driveReview:['ticket','path','fields'],
  driveInspect:['ticket','path','fields','review','before'],
  driveUndo:['ticket','path','fields','review','before','confirmed'],
  driveCommit:['ticket','path','fields','review','confirmed'],driveCancel:['ticket','path']
};
const fingerprintFields=(values:Record<string,string>)=>digest(JSON.stringify(Object.keys(values).sort().map(k=>[k,values[k]])));
type Session=Awaited<ReturnType<typeof currentAgent>>;
const deny=():never=>reject('permission-denied','계정 또는 원본 메뉴의 접근 권한을 확인해 주세요.');
const stale=():never=>reject('aborted','입력 대상이나 검토 상태가 바뀌었습니다. 다시 요청해 주세요.');
const fingerprint=(s:Session)=>digest(JSON.stringify([s.uid,s.actor.position.id,s.actor.accessRevision,s.actor.revision,s.runtime.revision,
  s.actor.features,s.profile.companyId,s.profile.teamId,s.profile.role,s.profile.roles,s.profile.systemRole]));
function check(session:Session,path?:string,edit=false){
  const {actor,uid,menu}=session;
  if(!menuLab(uid,actor.dev)||session.profile.status!=='active'||session.profile.isActive===false||
    session.profile.disabled||session.profile.deletedAt||session.profile.retiredAt||session.profile.resignedAt)return deny();
  for(const key of ['read','workHub','menuActions','screenCheck'] as const)requireFeature(actor,key);
  const tree=menu?.['pos_'+actor.position.id]?.menu;
  if(!path)return tree;
  if(!hasMenu(tree,path))return deny();
  if(path==='/memos')requireFeature(actor,'myChecklist');
  if(path==='/todo')requireFeature(actor,'myRequests');
  if(edit){
    requireFeature(actor,'save');
    const page=pageFor(path);
    if(!page||(!actor.dev&&(page==='company'||page==='team')))return deny();
  }
  return tree;
}
async function refresh(tx:FirebaseFirestore.Transaction,s:Session,path:string,edit:boolean){
  const state=await readAgentPosition(s.uid,tx);
  if(!state.actor||!state.profile||!workspaceRuntimeAllows(state.runtime,s.uid))return deny();
  const fresh={...state,uid:s.uid,actor:state.actor,profile:state.profile};
  if(fingerprint(fresh)!==fingerprint(s))return deny();
  check(fresh,path,edit);
  return fresh;
}
const keyFor=(uid:string,ticket:string)=>admin.firestore().doc('server_settings/ai_workspace').collection('screen_jobs').doc(digest(uid+'|'+ticket));
export async function driveCommand(s:Session,i:Record<string,any>,clock=Date.now,generate?:Parameters<typeof resolveDrive>[4]){
  const db=admin.firestore(),uid=s.uid;
  const tree=check(s);
  const live=s.actor.dev&&uid==='cy-agent-demo-dev';
  const nativeAccess=(session:Session,path:string)=>{
    if(!live||!session.actor.dev||session.profile.companyId&&session.profile.companyId!=='home')return deny();
    check(session,path);
    requireFeature(session.actor,'save');
    if(path.startsWith('/materials/'))requireFeature(session.actor,'material');
    if(path.startsWith('/reports/'))requireFeature(session.actor,'dispatch');
    if(path.startsWith('/estimate/')||path.startsWith('/transaction/'))requireFeature(session.actor,'estimateDiff');
    if(path==='/support/accommodation')requireFeature(session.actor,'lodging');
    return fingerprint(session);
  };
  if(Object.hasOwn(liveKeys,i.action)){
    if(!validId(i.ticket)||!i.path||typeof i.path!=='string')return invalid();
    nativeAccess(s,i.path);
    return liveCommand(uid,keyFor(uid,i.ticket),i,async tx=>nativeAccess(await refresh(tx,s,i.path,false),i.path),clock,generate);
  }
  if(i.action==='drivePlan'){
    const plan=await resolveDrive(i.question,i.current,visibleRoutes(tree),clock(),generate,live);
    const {link,model,mode,form,query}=plan,path=link.path;
    check(s,path,!!form);
    const ticket=randomUUID();
    return db.runTransaction(async tx=>{
      const updated=await refresh(tx,s,path,!!form);
      const base={model,path,mode,query};
      if(plan.surface){
        const actor=nativeAccess(updated,path),surface=checkSurface(plan.surface);
        const expires=clock()+600000;
        tx.create(keyFor(uid,ticket),{expires,expireAt:admin.firestore.Timestamp.fromMillis(expires),
          actor,path,edit:mode==='edit',surface,state:'draft'});
        return {...base,ticket,surface:plan.surface,captions,expires};
      }
      if(!form)return base;
      const {page,title,priority,category,date,detail,target}=form;
      const edit=mode==='edit';
      const found=edit?await findTarget(tx,page,target,uid):[];
      if(edit&&(found.length!==1||!owns(found[0],page,uid)||!validId(found[0].id)))
        return invalid('수정할 수 있는 원본 한 건을 찾지 못했습니다. 회사·팀은 여기서 만든 가상 자료만 수정합니다.');
      const original=found[0],before=original?selected(original,page):null;
      const fields:Record<string,string>={title:title||before?.title||''};
      if(page==='todo')fields.date=date||before?.date||'';
      if(page==='todo'||page==='memo'){
        fields.priority=priority||before?.priority||'보통';
        if(!edit)fields.detail=detail;
      }
      if(page==='company')fields.category=category||before?.category||'미지정';
      const expires=clock()+10*60000;
      tx.create(keyFor(uid,ticket),{expires,expireAt:admin.firestore.Timestamp.fromMillis(expires),
        actor:fingerprint(s),path,edit,record:original?.id||'cy-screen-'+ticket,revision:original?version(original):'',
        // Never store the original field text in a recovery ticket. Only offer
        // rollback if the display values map losslessly back to the record.
        undoProof:original&&before&&Object.entries(changes(page,before,true)).every(([k,v])=>original.get(k)===v)
          ?fingerprintFields(before):'',
        state:'draft'});
      return {...base,ticket,before,fields:validateFields(page,edit,fields),expires};
    });
  }
  const {ticket,path}=i,p=typeof path==='string'?pageFor(path):undefined;
  if(!p||!validId(ticket))return invalid();
  const session=keyFor(uid,ticket);
  const outcome=await db.runTransaction(async tx=>{
    const fresh=await refresh(tx,s,path,true);
    const receipt=await tx.get(session);
    const job=receipt.data();
    if(!job||job.actor!==fingerprint(fresh)||job.path!==path||job.expires<=clock()||
      job.state==='cancelled'||!validId(job.record))return stale();
    const edit=job.edit===true;
    if(i.action==='driveCancel'){
      if(job.state!=='draft'&&job.state!=='review')return stale();
      tx.update(session,{state:'cancelled'});return {cancelled:true};
    }
    const fields=validateFields(p,edit,i.fields);
    const binding=digest(JSON.stringify([ticket,path,fields]));
    const ref=db.collection(store[p]).doc(job.record);
    const old=await tx.get(ref);
    if(i.action==='driveInspect'||i.action==='driveUndo'){
      if(!validId(i.review)||i.review!==job.review||binding!==job.binding)return stale();
      const undo=i.action==='driveUndo';
      if(job.state==='review'){
        if(undo||job.approveUntil<=clock())return stale();
        if(edit?(!owns(old,p,uid)||version(old)!==job.revision):old.exists)return stale();
        return {state:'pending' as const};
      }
      if(!['saved','undone'].includes(job.state)||!owns(old,p,uid))return stale();
      const restored=job.state==='undone';
      // The source and receipt are written in the same Firestore commit. A
      // later writer, even one who writes identical values, invalidates undo.
      if(!old.updateTime?.isEqual(receipt.updateTime!))return stale();
      const before=edit&&job.undoProof&&i.before?validateFields(p,true,i.before):undefined;
      if(before&&fingerprintFields(before)!==job.undoProof)return stale();
      if((undo||restored)&&!before)return stale();
      const expected=changes(p,restored?before!:fields,edit);
      if(!Object.entries(expected).every(([k,v])=>old.get(k)===v))return stale();
      if(!undo)return {state:restored?'undone' as const:'saved' as const,record:ref.id,canUndo:!!before&&!restored};
      if(i.confirmed!==true)return invalid();
      if(restored)return {state:'undone' as const,record:ref.id,repeated:true};
      const peers=await findTarget(tx,p,before!.title,uid);
      if(peers.some(d=>d.id!==ref.id))return stale();
      const now=clock();
      tx.update(ref,{...changes(p,before!,true),updatedAt:p==='todo'?new Date(now).toISOString():admin.firestore.Timestamp.fromMillis(now)});
      tx.update(session,{state:'undone',undoneAt:now});
      return {state:'undone' as const,record:ref.id,repeated:false};
    }
    if(job.state==='undone')return stale();
    if(i.action==='driveCommit'){
      if(i.confirmed!==true||!validId(i.review)||i.review!==job.review||binding!==job.binding||job.approveUntil<=clock())return stale();
      if(job.state==='saved'){
        if(!owns(old,p,uid))return stale();
        return {record:ref.id,repeated:true,edit};
      }
      if(job.state!=='review')return stale();
    }
    if(edit?(!owns(old,p,uid)||version(old)!==job.revision):old.exists)return stale();
    const update=changes(p,fields,edit);
    if(edit&&Object.entries(update).every(([k,v])=>(old.get(k)??'')===v))return invalid('변경된 항목이 없습니다.');
    const peers=await findTarget(tx,p,fields.title,uid);
    if(peers.some(d=>d.id!==ref.id))return invalid('같은 이름이나 제목이 이미 있습니다. 구분되는 이름을 사용해 주세요.');
    if(i.action==='driveReview'){
      if(job.state==='saved')return stale();
      const review=randomUUID();
      tx.update(session,{state:'review',review,binding,approveUntil:Math.min(job.expires,clock()+300000)});
      return {review,fields,before:edit?selected(old,p):null};
    }
    if(i.action!=='driveCommit')return invalid();
    const now=clock();
    if(edit)tx.update(ref,{...update,updatedAt:p==='todo'?new Date(now).toISOString():admin.firestore.Timestamp.fromMillis(now)});
    else tx.create(ref,{...creation(p,uid,fresh.profile.displayName||'가상 사용자',now,ref.id),...update});
    tx.update(session,{state:'saved',savedAt:now});
    return {record:ref.id,repeated:false,edit};
  });
  if('state' in outcome||!('record' in outcome)||!outcome.record)return outcome;
  const written=outcome.record;
  const verified=await db.runTransaction(async tx=>{
    await refresh(tx,s,path,true);
    const saved=await tx.get(db.collection(store[p]).doc(written));
    const expected=changes(p,validateFields(p,!!outcome.edit,i.fields),!!outcome.edit);
    return owns(saved,p,uid)&&Object.entries(expected).every(([k,v])=>saved.get(k)===v);
  });
  return {record:written,repeated:outcome.repeated,verified};
}
