import * as admin from 'firebase-admin';
import {registrationCompany} from '../../teamWorkerRequests';
import {directAccess} from '../office';
import {reject} from '../intakeFields';
import {readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {guard,hash,root} from '../routines/storage';
import {monthAt,practice,sample,shift} from './ledger';

export const deny=():never=>reject('permission-denied','월별 지원 보고 권한과 소속을 확인하세요.');
export function inLab(){
  const env=process.env;
  return ['demo-cy-agent-chat','cy-erp-staging-9c1e4','demo-cy-agent-monthly-support'].includes(env.GCLOUD_PROJECT||'')&&
    [env.FIREBASE_AUTH_EMULATOR_HOST,env.FIRESTORE_EMULATOR_HOST].every(h=>/^127\.0\.0\.1:\d+$/.test(h||''))&&
    (!admin.app().options.projectId||admin.app().options.projectId===env.GCLOUD_PROJECT);
}
export function lab(){
  if(!inLab())return deny();
  return root().collection('monthly_support_labs').doc(practice);
}
export function eligible(uid:string,profile:any,dev:boolean){
  return inLab()&&uid!=='cy-agent-demo-reviewer'&&directAccess({...profile,position:undefined},'finance')&&
    !profile.disabled&&!profile.deletedAt&&!profile.retiredAt&&!profile.resignedAt&&profile.isActive!==false&&
    (profile.companyId==='home'||(!profile.companyId&&dev&&uid==='cy-agent-demo-dev'));
}
export async function seed(now=Date.now()){
  const collection=lab().collection('months');
  const received=lab().collection('receiving_submissions');
  const month=monthAt(now);
  return admin.firestore().runTransaction(async tx=>{
    const docs=await tx.getAll(...[-2,-1,0].map(n=>collection.doc(shift(month,n))));
    const partners=await tx.getAll(...docs.map(d=>received.doc(d.id)));
    docs.forEach((d,i)=>{if(!d.exists)tx.create(d.ref,sample(d.id,i));});
    // Manually entered receiving-side statements, not derived from the outgoing view.
    for(const item of partners)if(!item.exists)tx.create(item.ref,{companyId:'home',month:item.id,practice,
      submissions:[
        {id:'IN1',day:8,site:'s3',sender:'t1',recipient:'t2',submittedBy:'t2',units:0.5},
        {id:'IN2',day:14,site:'s1',sender:'t3',recipient:'t2',submittedBy:'t2',units:1}
      ]});
    return docs.filter(d=>!d.exists).length;
  });
}
export async function context(tx:FirebaseFirestore.Transaction,uid:string,now:number){
  const db=lab(),{actor,profile,runtime}=await readAgentPosition(uid,tx);
  if(!profile||!actor||!eligible(uid,profile,actor.dev)||!workspaceRuntimeAllows(runtime,uid))return deny();
  for(const feature of ['read','support','monthlySupport'] as const)requireFeature(actor,feature);
  const company=await registrationCompany(admin.firestore(),tx);
  if(company.id!=='home')return deny();
  const anchor=monthAt(now);
  const docs=await tx.getAll(...[-2,-1,0].map(n=>db.collection('months').doc(shift(anchor,n))));
  const months=docs.filter(d=>d.exists).map(d=>d.id);
  guard(months.length,'월별 가상 일보가 준비되지 않았습니다.');
  const scope=hash([uid,company,runtime.revision,actor.position.id,actor.features,actor.accessRevision,
    actor.revision,profile.companyId,profile.role,profile.roles,profile.systemRole,profile.teamId,profile.linkedCompanyIds]);
  const revision=hash([scope,anchor,docs.map(d=>[d.id,d.updateTime?.seconds,d.updateTime?.nanoseconds])]);
  const canExport=actor.features.includes('export');
  return {company:company.name,months,anchor,revision,canExport,docs,
    canBank:canExport&&actor.features.includes('bankCheck'),canVoice:actor.features.includes('supportVoice')};
}
