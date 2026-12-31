import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {Timestamp} from 'firebase-admin/firestore';
import {randomBytes} from 'node:crypto';
import {withGeminiUsageContext} from '../geminiUsageLogging';
import {getServerGeminiSettings} from '../serverAiSettings';
import {runTeamWorkerRequest,workerFields} from '../teamWorkerRequests';
import {analyzeWorkerDocument} from '../workerDocumentAnalysis';
import {takeQuota} from './intake';
import {digest,reject} from './intakeFields';
import {need,Tx} from './operations/common';
import {currentAgent,requireFeature} from './positionPolicy';
import {Access,access,checkedHistory,compareFields,denied,duplicate,history,idsFor,pendingRef,recent,repeated,requestRef,Session,sheet} from './workerChecks';
import {newSeed,practiceDocuments,practiceFields,Sample,scenarios,workerLabEnabled} from './workerLab';

type Context=functions.https.CallableContext;
type Doc=Awaited<ReturnType<typeof practiceDocuments>>[number];
type Proof={scope:string;teamId:string;sample:Sample;expires:number;hashes:string[];key:string;done?:boolean;cancelled?:boolean};
const nonce=()=>randomBytes(16).toString('hex');
const hashDoc=(doc:Doc)=>digest(Buffer.from(doc.base64,'base64'));
const invalid=():never=>reject('invalid-argument','연습용 신청 항목을 확인해 주세요.');
const actions:Record<string,string[]>={
  options:[],history:[],analyze:['scenario','bank','teamId'],cancel:['draftId'],
  submit:['draftId','confirmation','confirmed','contactConfirmed']
};
const opaque=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)?v:invalid();
const run=<T>(s:Session,fn:(a:Access)=>Promise<T>)=>admin.firestore().runTransaction(async tx=>fn(await access(tx,s)));
const readDocument=async(doc:Doc,_sample:Sample)=>{
  const settings=await getServerGeminiSettings();
  const result=await analyzeWorkerDocument(doc,doc.kind,settings,fetch,true);
  return result.fields;
};
async function lastSeed(a:Access,teamId:string){
  const memo=(await a.tx.get(recent(a.uid))).data();
  if(!idsFor(memo,a).length||memo?.lastTeam!==teamId)return '';
  const record=await a.tx.get(requestRef(memo.ids[0]));
  return record.get('ownerUid')===a.uid&&record.get('teamId')===teamId&&record.get('agentWorker')===true&&
    ['pending','approved'].includes(record.get('status'))?memo.lastSeed as string:'';
}
async function analyze(s:Session,i:any,reader:typeof readDocument){
  if(!scenarios.includes(i.scenario)||typeof i.bank!=='boolean'||typeof i.teamId!=='string'||
    (!i.bank&&['mismatch','partial'].includes(i.scenario)))return invalid();
  const teamId=i.teamId,draftId=nonce();
  let scope='',seed=newSeed();
  await takeQuota(s,'worker',digest(draftId),i.bank?2:1,async tx=>{
    const a=await access(tx,s);
    if(!a.teams.some(t=>t.id===teamId))denied();
    if(i.scenario==='repeat'){
      seed=await lastSeed(a,teamId);
      need(!!seed,'이 팀에 접수한 최근 신청이 있어야 중복 확인을 체험할 수 있습니다.');
    }
    scope=a.scope;
  });
  const sample:Sample={seed,bank:i.bank,scenario:i.scenario};
  const docs=await practiceDocuments(sample);
  const parts=await Promise.all(docs.map(doc=>reader(doc,sample)));
  const {fields,gaps}=compareFields(sample,Object.assign({},...parts));
  const confirmation=nonce(),expires=Date.now()+30*60_000;
  return run(s,async a=>{
    if(scope!==a.scope)return denied();
    const ref=sheet(draftId);
    if(!gaps.length&&await duplicate(a,practiceFields(sample)))gaps.push(repeated);
    const allowed=!gaps.length;
    if(allowed){
      const proof:Proof={scope,teamId,sample,expires,hashes:docs.map(hashDoc),key:digest(confirmation)};
      a.tx.create(ref,{...proof,expiresAt:Timestamp.fromMillis(expires)});
    }
    return {fields,gaps,docs,teamId,company:a.company.name,teamName:a.teams.find(t=>t.id===teamId)!.name,
      supplement:sample.scenario==='missing'?practiceFields(sample).contact:'',
      ...(allowed?{draftId,confirmation,expires}:{})};
  });
}

async function submit(s:Session,i:any,ctx:Context){
  if(i.confirmed!==true||typeof i.contactConfirmed!=='boolean')return invalid();
  const draftId=opaque(i.draftId),key=digest(opaque(i.confirmation));
  const ref=sheet(draftId),requestId='cyworker_v1_'+draftId;
  const id=digest(s.uid+':'+requestId);
  async function check(a:Access){
    const proof=(await a.tx.get(ref)).data() as Proof|undefined;
    if(!proof||proof.scope!==a.scope||proof.key!==key||!a.teams.some(t=>t.id===proof.teamId))return denied();
    need(!proof.cancelled&&(proof.done||proof.expires>Date.now()),'신청 검토 시간이 지났거나 취소됐습니다. 다시 판독해 주세요.');
    need(proof.sample.scenario!=='missing'||i.contactConfirmed,'본인 확인 자료에서 연락처를 대조해 주세요.');
    need(!['partial','mismatch'].includes(proof.sample.scenario),'통장 정보를 다시 확인해 주세요.');
    return proof;
  }
  const start=await run(s,async a=>{
    const proof=await check(a);
    if(!proof.done)return {proof};
    const r=await a.tx.get(requestRef(id));
    if(r.get('ownerUid')!==s.uid||r.get('agentWorker')!==true)return denied();
    return {result:{id,status:r.get('status')}};
  });
  if(start.result)return start.result;
  const {teamId,sample,hashes}=start.proof;
  const fields=workerFields(practiceFields(sample));
  const docs=(await practiceDocuments(sample)).map((doc,index)=>{
    need(hashes[index]===hashDoc(doc),'증빙이 변경됐습니다. 다시 검토해 주세요.');
    return {...doc,fileId:doc.kind,name:doc.kind==='identity'?'연습 신분증.png':'연습 통장.png'};
  });
  const guard=async(tx:Tx,final?:{companyId:string;teamName:string;documents:FirebaseFirestore.DocumentSnapshot[]})=>{
    const a=await access(tx,s);
    const proof=await check(a);
    need(!proof.done,'이미 접수했습니다. 내 신청 내역을 확인하세요.');
    if(await duplicate(a,fields))reject('already-exists',repeated);
    if(!final)return;
    if(final.companyId!==a.company.id||final.teamName!==a.teams.find(t=>t.id===teamId)?.name)denied();
    need(final.documents.length===docs.length&&final.documents.every((d,n)=>d.id===docs[n].kind&&
      d.get('digest')===hashes[n]&&d.get('fullPath')===['team-worker-documents',s.uid,id,d.id].join('/')),
      '검토한 증빙과 저장된 서류가 다릅니다.');
    const index=recent(s.uid),old=idsFor((await tx.get(index)).data(),a);
    tx.set(pendingRef(fields),{id});
    tx.set(index,{scope:a.scope,ids:[id,...old.filter(k=>k!==id)].slice(0,30),lastSeed:sample.seed,lastTeam:teamId});
    tx.update(ref,{done:true});
  };
  const base={teamId,requestId};
  try{
    await runTeamWorkerRequest({...base,action:'upload',...(docs.length===2?{documents:docs}:docs[0])},ctx,guard);
    return await runTeamWorkerRequest({...base,action:'submit',identityId:'identity',bankId:sample.bank?'bank':'',fields},ctx,guard);
  }catch(e){
    // A parallel retry can finish while this request is still uploading.
    const prior=await run(s,async a=>{
      if(!(await check(a)).done)return null;
      const existing=await a.tx.get(requestRef(id));
      if(existing.get('ownerUid')!==s.uid||!existing.get('agentWorker'))return denied();
      return {id,status:existing.get('status')};
    });
    if(prior)return prior;
    throw e;
  }
}

export async function handleWorkerRequest(i:any,ctx:Context,reader:typeof readDocument=readDocument){
  if(!workerLabEnabled()||admin.app().options.projectId&&admin.app().options.projectId!==process.env.GCLOUD_PROJECT)return denied();
  if(!i||typeof i.action!=='string'||!Object.hasOwn(actions,i.action)||
    Object.keys(i).some(k=>k!=='action'&&!actions[i.action].includes(k)))return invalid();
  const s=await currentAgent(ctx);
  requireFeature(s.actor,'workerRequest');
  switch(i.action){
    case 'options':return run(s,async a=>{
      const memo=(await a.tx.get(recent(a.uid))).data();
      const id=idsFor(memo,a)[0];
      const available=id&&['pending','approved'].includes((await a.tx.get(requestRef(id))).get('status'));
      return {teams:a.teams,company:a.company.name,repeatTeam:available?memo.lastTeam:''};
    });
    case 'analyze':return analyze(s,i,reader);
    case 'history':return checkedHistory(s.uid,await run(s,history));
    case 'submit':return submit(s,i,ctx);
    case 'cancel':return run(s,async a=>{
      const ref=sheet(opaque(i.draftId));
      const proof=(await a.tx.get(ref)).data();
      if(proof?.scope!==a.scope)return denied();
      need(!proof.done,'접수한 신청은 내역에서 확인해 주세요.');
      a.tx.update(ref,{cancelled:true});
      return {cancelled:true};
    });
    default:return invalid();
  }
}

export const aiAgentWorkerRequest=functions.runWith({timeoutSeconds:150,memory:'1GB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,context)=>{
    try{return await handleWorkerRequest(input,context);}
    catch(e){
      if(e instanceof functions.https.HttpsError)throw e;
      functions.logger.error('agent-worker-request-failed');
      throw new functions.https.HttpsError('internal','처리 상태를 확인한 후 같은 신청으로 다시 시도해 주세요.');
    }
  }));
