import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {Timestamp} from 'firebase-admin/firestore';
import {randomBytes} from 'node:crypto';
import {withGeminiUsageContext} from '../geminiUsageLogging';
import {getServerGeminiSettings} from '../serverAiSettings';
import {analyzeExpenseReceipt} from '../expenseReceiptAnalysis';
import {categoriesFor,runExpenseRequest} from '../teamExpenseRequests';
import {currentAgent,requireFeature} from './positionPolicy';
import {takeQuota} from './intake';
import {digest,expenseFields,intakeFile,reject} from './intakeFields';
import {Source,need,text} from './operations/common';
import {Access,accessForBatch,BatchSession,checkExpense,denyBatch,usableTeam} from './receiptChecks';

type Tx=FirebaseFirestore.Transaction;
type Context=functions.https.CallableContext;
type Proof={scope:string;hash:string;pair:string;expires:number};
type Review={scope:string;proofIds:string[];fingerprint:string;inputHash:string;expires:number;cancelled?:boolean;done?:boolean};
const nonce=()=>randomBytes(16).toString('hex');
const store=()=>admin.firestore().doc('server_settings/ai_workspace');
const proofRef=(id:string)=>store().collection('receipt_batch_proofs').doc(id);
const checkRef=(id:string)=>store().collection('receipt_batch_reviews').doc(id);
const historyRef=(uid:string)=>store().collection('receipt_batch_history').doc(uid);
const lockRef=(hash:string)=>store().collection('intake_registered').doc('receipt-'+hash);
const issue=()=>Date.now()+30*60*1000;
const expired='검토가 만료되었거나 취소됐습니다. 증빙을 다시 확인해 주세요.';
const duplicate='같은 원본이 이미 접수됐습니다. 접수 내역을 확인해 주세요.';
const changed='경비 원장이나 팀 정보가 변경됐습니다. 다시 검토해 주세요.';
const invalid=():never=>reject('invalid-argument','묶음 신청 내용을 확인해 주세요.');
function opaque(v:unknown):string{
  return typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)?v:invalid();
}
const pair=(v:{date:string;amount:number})=>digest(JSON.stringify([v.date,v.amount]));
function owner<T extends {scope:string}>(doc:FirebaseFirestore.DocumentSnapshot,access:Access):T{
  const value=doc.data() as T|undefined;
  return value?.scope===access.scope?value:denyBatch();
}
const secure=<T>(session:BatchSession,fn:(src:Source,a:Access)=>Promise<T>)=>{
  const db=admin.firestore();
  return db.runTransaction(async tx=>{
    const src=new Source(db,tx);
    return fn(src,await accessForBatch(src,session));
  });
};
const actions:Record<string,string[]>={
  options:[],history:[],analyze:['file'],review:['proofIds','values','separateReason'],cancel:['reviewId'],
  upload:['reviewId','proofId','file','values','confirmed'],submit:['reviewId','values','confirmed']
};

export async function analyzeOne(file:{contentType:string;base64:string},categories:Awaited<ReturnType<typeof categoriesFor>>){
  const settings=await getServerGeminiSettings();
  const result=await analyzeExpenseReceipt(file,categories,settings,fetch,true);
  if(!('problem' in result))return invalid();
  return result;
}

async function analyze(session:BatchSession,input:any,read:typeof analyzeOne){
  const {file,hash}=intakeFile(input.file);
  let scope='';
  await takeQuota(session,'receipt',hash,1,async tx=>{
    scope=(await accessForBatch(new Source(admin.firestore(),tx),session)).scope;
  });
  const result=await read(file,await categoriesFor());
  const proofId=nonce(),expires=issue();
  return secure(session,async(src,access)=>{
    if(access.scope!==scope)return denyBatch();
    if(result.problem||!result.isReceipt||!result.date||!result.amount)
      return {problem:result.problem||'거래 한 건의 사용일과 원화 금액을 확인할 수 없습니다.'};
    if((await src.tx.get(lockRef(hash))).exists)reject('already-exists',duplicate);
    const {date,amount,category,paymentMethod,merchant,warnings}=result;
    src.tx.create(proofRef(proofId),{scope,hash,pair:pair({date,amount}),expires,expiresAt:Timestamp.fromMillis(expires)});
    return {proofId,expires,merchant,warnings,values:{date,amount,category:category||'',paymentMethod:paymentMethod||'',description:merchant||''}};
  });
}

async function evidence(tx:Tx,access:Access,ids:string[]){
  if(!Array.isArray(ids)||ids.length<1||ids.length>5||new Set(ids).size!==ids.length)return invalid();
  const files=(await tx.getAll(...ids.map(i=>proofRef(opaque(i))))).map(s=>owner<Proof>(s,access));
  need(files.every(f=>f.expires>Date.now()),expired);
  need(new Set(files.map(f=>f.hash)).size===files.length,'같은 파일을 중복 첨부할 수 없습니다.');
  need(files.every(f=>f.pair===files[0].pair),'날짜와 금액이 같은 거래의 증빙만 묶어 주세요.');
  const locks=await tx.getAll(...files.map(f=>lockRef(f.hash)));
  if(locks.some(s=>s.exists))reject('already-exists',duplicate);
  return files;
}

async function review(session:BatchSession,input:any){
  const values=expenseFields(input.values),ids=input.proofIds;
  const reason=text(input.separateReason);
  if(reason.length>120)return invalid();
  const reviewId=nonce();
  return secure(session,async(src,access)=>{
    const files=await evidence(src.tx,access,ids);
    const checked=await checkExpense(src,access,values);
    const warnings=[...checked.warnings];
    if(pair(values)!==files[0].pair)warnings.push('판독한 사용일 또는 금액을 수정했습니다.');
    if(warnings.length&&reason.length<4)return {warnings,needsReason:true};
    const final=warnings.length?expenseFields({...values,memo:[values.memo,'대조 사유 · '+reason].filter(Boolean).join('\n')}):values;
    const expires=Math.min(...files.map(f=>f.expires));
    src.tx.create(checkRef(reviewId),{scope:access.scope,proofIds:ids,expires,expiresAt:Timestamp.fromMillis(expires),
      fingerprint:checked.fingerprint(final.memo),inputHash:digest(JSON.stringify(final))});
    return {reviewId,expires,values:{...checked.values,memo:final.memo},warnings};
  });
}

function recentIds(snapshot:FirebaseFirestore.DocumentSnapshot,access:Access):string[]{
  if(snapshot.get('scope')!==access.scope)return [];
  const ids=snapshot.get('ids');
  return Array.isArray(ids)?ids.slice(0,30):[];
}
async function history(src:Source,access:Access,uid:string){
  const ids=recentIds(await src.tx.get(historyRef(uid)),access);
  if(!ids.length)return [];
  const docs=await src.tx.getAll(...ids.map(id=>src.db.collection('team_expense_requests').doc(id)));
  return docs.flatMap(doc=>{
    const r=doc.data();
    if(!r?.agentBatch||r.ownerUid!==uid||!access.person.teams.some(t=>t.id===r.teamId))return [];
    return [{id:doc.id,status:r.status,date:r.date,amount:r.amount,teamName:r.teamName,chargeToTeamName:r.chargeToTeamName,
      count:r.receiptIds.length,submittedAt:r.submittedAt,claimId:r.claimId||'',reason:r.status==='rejected'?r.reviewReason||'':''}];
  });
}

async function apply(session:BatchSession,input:any,context:Context){
  if(input.confirmed!==true)return invalid();
  const {uid}=session;
  const upload=input.action==='upload',id=opaque(input.reviewId);
  const v=expenseFields(input.values);
  const requestId='cybatch_v1_'+id,docId=digest(uid+':'+requestId);
  const proofId=upload?opaque(input.proofId):'';
  const file=upload?intakeFile(input.file):undefined;
  const ref=checkRef(id);
  function validReview(snapshot:FirebaseFirestore.DocumentSnapshot,a:Access){
    const review=owner<Review>(snapshot,a);
    need(!review.cancelled&&review.inputHash===digest(JSON.stringify(v)),'확인한 값이 바뀌었습니다. 다시 검토해 주세요.');
    need(review.done||review.expires>Date.now(),expired);
    return review;
  }
  const prior=await secure(session,async(src,a)=>{
    const check=validReview(await src.tx.get(ref),a);
    if(check.done){
      const existing=await src.get('team_expense_requests',docId);
      if(existing.ownerUid!==uid||!existing.agentBatch)return denyBatch();
      return {id:docId,status:existing.status};
    }
    if(file){
      if(!check.proofIds.includes(proofId))return denyBatch();
      const proof=owner<Proof>(await src.tx.get(proofRef(proofId)),a);
      need(proof.hash===file.hash,'첨부 원본이 바뀌었습니다. 다시 확인해 주세요.');
    }
    return {proofIds:check.proofIds};
  });
  if(prior.id)return prior;
  // The shared submit path rechecks team membership and writes the request as pending only.
  const guard=async(tx:Tx,attachments?:FirebaseFirestore.DocumentSnapshot[])=>{
    const src=new Source(admin.firestore(),tx);
    const a=await accessForBatch(src,session);
    const check=validReview(await tx.get(ref),a);
    need(!check.done,'이미 처리했습니다. 내역을 확인해 주세요.');
    if(!attachments)return;
    const files=await evidence(tx,a,check.proofIds);
    need(attachments.length===files.length&&attachments.every((s,i)=>s.id===check.proofIds[i]&&
      s.get('digest')===files[i].hash&&s.get('attachment.fullPath')===['team-expense-receipts',uid,docId,s.id].join('/')),
      '첨부한 증빙과 검토한 원본이 다릅니다.');
    const current=await checkExpense(src,a,v);
    if(current.fingerprint()!==check.fingerprint)reject('aborted',changed);
    const recent=historyRef(uid);
    const previous=recentIds(await tx.get(recent),a);
    for(const file of files)tx.create(lockRef(file.hash),{uid,id:docId,batch:true,submittedAt:Timestamp.now()});
    tx.set(recent,{scope:a.scope,ids:[docId,...previous.filter(k=>k!==docId)].slice(0,30)});
    tx.update(ref,{done:true});
  };
  if(file){
    await runExpenseRequest({action:'upload',teamId:v.teamId,requestId,receiptId:proofId,name:'영수증.'+file.file.contentType.split('/')[1],...file.file},context,guard);
    return {uploaded:true};
  }
  return runExpenseRequest({...v,requestId,action:'submit',receiptIds:prior.proofIds},context,guard);
}

export async function handleReceiptBatch(input:any,context:Context,read:typeof analyzeOne=analyzeOne){
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(actions,action)||
    Object.keys(input).some(k=>k!=='action'&&!actions[action].includes(k)))return invalid();
  const session=await currentAgent(context);
  requireFeature(session.actor,'receiptBatch');
  switch(action){
    case 'options':return secure(session,async(src,a)=>{
      const teams=(await src.list('teams',[],['name','isActive','status','companyId','deletedAt'],1000)).filter(usableTeam);
      const all=teams.map(t=>({id:t.id,name:text(t.name),companyId:text(t.companyId)})).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
      const payers=all.filter(t=>a.person.teams.some(p=>p.id===t.id));
      if(!payers.length)return denyBatch();
      return {payers,teams:all.filter(t=>payers.some(p=>t.companyId===p.companyId)),
        categories:await categoriesFor(src.db,src.tx)};
    });
    case 'history':return secure(session,(src,a)=>history(src,a,session.uid));
    case 'analyze':return analyze(session,input,read);
    case 'review':return review(session,input);
    case 'cancel':return secure(session,async(src,a)=>{
      const ref=checkRef(opaque(input.reviewId));
      const check=owner<Review>(await src.tx.get(ref),a);
      need(!check.done,'이미 접수했습니다. 접수 내역에서 확인해 주세요.');
      src.tx.update(ref,{cancelled:true});
      return {cancelled:true};
    });
    case 'upload':case 'submit':return apply(session,input,context);
    default:return invalid();
  }
}

export const aiAgentReceiptBatch=functions.runWith({timeoutSeconds:150,memory:'1GB',maxInstances:4})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,context)=>{
    try{return await handleReceiptBatch(input,context);}
    catch(e){
      if(e instanceof functions.https.HttpsError)throw e;
      functions.logger.error('agent-receipt-batch-failed');
      throw new functions.https.HttpsError('internal','처리 상태를 다시 확인해 주세요. 같은 신청 번호로 재시도할 수 있습니다.');
    }
  }));
