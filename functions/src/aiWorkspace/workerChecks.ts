import * as admin from 'firebase-admin';
import {registrationCompany,workerFields} from '../teamWorkerRequests';
import {accountDigits,phoneDigits} from '../workerDocumentAnalysis';
import {digest,reject} from './intakeFields';
import {active,Source,text,Tx} from './operations/common';
import {currentAgent,readAgentPosition,requireFeature} from './positionPolicy';
import {batchTeams,usableTeam} from './receiptChecks';
import {requireWorkspaceRuntime} from './runtime';
import {practiceFields,Sample,workerLabEnabled} from './workerLab';

export type Session=Awaited<ReturnType<typeof currentAgent>>;
export const denied=():never=>reject('permission-denied','연습 환경과 팀 작업자 신청 권한 및 청연이엔지 소속을 확인해 주세요.');
export const root=()=>admin.firestore().doc('server_settings/ai_workspace');
export const recent=(uid:string)=>root().collection('worker_request_history').doc(uid);
export const requestRef=(id:string)=>admin.firestore().collection('team_worker_requests').doc(id);
export const sheet=(id:string)=>root().collection('worker_request_reviews').doc(id);
export const repeated='기존 작업자 또는 접수 중인 신청과 일치합니다. 중복 등록하지 말고 사무실에서 확인해 주세요.';

export async function eligible(src:Source,uid:string,profile:FirebaseFirestore.DocumentData){
  if(!workerLabEnabled())return denied();
  const company=await registrationCompany(src.db,src.tx);
  if(profile.companyId&&profile.companyId!==company.id)return denied();
  const person=await batchTeams(src,uid,profile);
  const current=await src.tx.getAll(...person.teams.map(t=>src.db.collection('teams').doc(t.id)));
  const teams=current.filter(t=>t.exists&&t.get('companyId')===company.id&&usableTeam({...t.data(),id:t.id}))
    .map(t=>({id:t.id,name:text(t.get('name'))})).sort((a,b)=>a.id.localeCompare(b.id));
  if(!teams.length)return denied();
  return {teams,company};
}
export async function access(tx:Tx,session:Session){
  const {uid,actor,runtime}=session;
  const fresh=await readAgentPosition(uid,tx);
  if(!fresh.profile||fresh.actor?.position.id!==actor.position.id||fresh.actor.accessRevision!==actor.accessRevision)return denied();
  requireFeature(fresh.actor,'read');
  requireFeature(fresh.actor,'workerRequest');
  await requireWorkspaceRuntime(uid,false,tx,runtime.revision);
  const src=new Source(admin.firestore(),tx);
  const {company,teams}=await eligible(src,uid,fresh.profile);
  const scope=digest(JSON.stringify([uid,actor.position.id,actor.accessRevision,runtime.revision,company,teams,
    fresh.profile.linkedWorkerIds,fresh.profile.companyId,fresh.profile.linkedCompanyIds]));
  return {uid,src,tx,scope,company,teams};
}
export type Access=Awaited<ReturnType<typeof access>>;
export function idsFor(value:FirebaseFirestore.DocumentData|undefined,a:Access){
  if(!value||value.scope!==a.scope||!Array.isArray(value.ids))return [] as string[];
  return (value.ids as string[]).slice(0,30);
}

type Fields=ReturnType<typeof workerFields>;
export const pendingRef=(fields:Fields)=>root().collection('worker_pending').doc(digest(fields.name+':'+fields.contact));
export async function duplicate(a:Access,fields:Fields){
  const {name,contact,accountNumber}=fields;
  const refs=[pendingRef(fields),a.src.db.doc('server_settings/worker-registration-'+digest(name+':'+contact))];
  if(accountNumber)refs.push(a.src.db.doc('server_settings/worker-registration-account-'+digest(name+':'+accountNumber)));
  const [pending,...existing]=await a.tx.getAll(...refs);
  if(existing.some(d=>d.exists))return true;
  if(pending.exists&&(await a.tx.get(requestRef(pending.get('id')))).get('status')!=='rejected')return true;
  // Compare normalized numbers without returning any other person's record to the client.
  for(const kind of ['workers','team_worker_requests']){
    const rows=await a.src.list(kind,[['name','==',name]],['contact','accountNumber','status'],100);
    if(rows.some(r=>(kind==='workers'||r.status==='pending')&&
      (phoneDigits(r.contact)===contact||Boolean(accountNumber&&accountDigits(r.accountNumber)===accountNumber))))return true;
  }
  return false;
}

export function compareFields(sample:Sample,read:Record<string,string>){
  const source=practiceFields(sample);
  const gaps:string[]=[];
  const equal=(a:string,b:string)=>text(a).replace(/\s+/g,'')===text(b).replace(/\s+/g,'');
  // Only display model values that are on the generated sheet. Never infer obscured digits.
  const fields={
    name:equal(read.name,source.name)?source.name:'',
    address:equal(read.address,source.address)?source.address:'',
    contact:sample.scenario!=='missing'&&phoneDigits(read.contact)===source.contact?source.contact:'',
    bankName:sample.bank&&equal(read.bankName,source.bankName)?source.bankName:'',
    accountHolder:sample.bank&&equal(read.accountHolder,source.accountHolder)?source.accountHolder:'',
    accountNumber:sample.bank&&sample.scenario!=='partial'&&accountDigits(read.accountNumber)===source.accountNumber?source.accountNumber:''
  };
  if(!fields.name)gaps.push('이름을 확인할 수 없습니다.');
  if(!fields.address)gaps.push('주소를 확인할 수 없습니다.');
  if(!fields.contact&&sample.scenario!=='missing')gaps.push('연락처를 확인할 수 없습니다.');
  if(sample.bank){
    if(!fields.bankName||!fields.accountHolder)gaps.push('은행 또는 예금주를 확인할 수 없습니다.');
    if(!fields.accountNumber)gaps.push('계좌번호가 가려져 있거나 불명확합니다. 전체 번호가 보이는 서류가 필요합니다.');
    if(source.name!==source.accountHolder)gaps.push('작업자와 예금주가 다릅니다. 본인 통장을 다시 확인해 주세요.');
  }
  return {fields,gaps};
}

export async function history(a:Access){
  const ids=idsFor((await a.tx.get(recent(a.uid))).data(),a);
  if(!ids.length)return [];
  const list=await a.tx.getAll(...ids.map(requestRef));
  const out=[];
  for(const doc of list){
    const r=doc.data();
    if(!r?.agentWorker||r.ownerUid!==a.uid||!a.teams.some(t=>t.id===r.teamId)||r.companyId!==a.company.id)continue;
    const approved=r.status==='approved';
    const worker=approved&&r.workerId==='team-registration-'+doc.id?await a.src.find('workers',r.workerId):null;
    const linked=!!worker&&worker.registrationRequestId===doc.id&&worker.companyId===r.companyId;
    const teamOk=linked&&worker.teamId===r.teamId&&active(worker)&&!['퇴사','retired'].includes(worker.status);
    const kinds=r.accountNumber?['identity','bank']:['identity'];
    const files=await a.tx.get(doc.ref.collection('documents').limit(3));
    const docsOk=files.size===kinds.length&&kinds.every(k=>files.docs.some(f=>f.id===k&&f.get('kind')===k&&f.get('size')>0&&
      f.get('fullPath')===['team-worker-documents',a.uid,doc.id,f.id].join('/')&&
      r.attachments?.some((item:any)=>item.id===f.id&&item.kind===k)));
    out.push({id:doc.id,teamName:r.teamName,status:approved&&!linked?'unverified':r.status,
      submittedAt:r.submittedAt,workerId:linked?worker.id:'',teamOk,docsOk,bank:!!r.accountNumber,
      hashes:linked&&docsOk?files.docs.map(f=>({kind:f.id,hash:f.get('digest')})):[]});
  }
  return out;
}

// A remaining Firestore link alone cannot prove the emulator still has the document.
// Check only the owner's verified application paths, outside the Firestore transaction.
export async function checkedHistory(uid:string,rows:Awaited<ReturnType<typeof history>>){
  const output=[];
  for(const {hashes,...row} of rows){
    const docsOk=row.docsOk&&(await Promise.all(hashes.map(async proof=>{
      try{
        const file=admin.storage().bucket().file(['team-worker-documents',uid,row.id,proof.kind].join('/'));
        const [bytes]=await file.download();
        return digest(bytes)===proof.hash;
      }catch{return false;}
    }))).every(Boolean);
    output.push({...row,docsOk,ready:!!row.workerId&&row.teamOk&&docsOk});
  }
  return output;
}
