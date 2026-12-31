// A separate empty Auth/Firestore/Storage demo instance only. No external Gemini calls.
const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
const projectId='demo-cy-agent-receipts';
const uid='lab-receipt-owner',office='lab-receipt-reviewer',staff='lab-receipt-staff';
const ctx=who=>({auth:{uid:who,token:{}}});
const denied={code:'permission-denied'};
const blocked={code:'failed-precondition'};
async function run(){
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST','FIREBASE_STORAGE_EMULATOR_HOST'])
    assert.match(process.env[key]||'',/^127\.0\.0\.1:\d+$/);
  admin.initializeApp({projectId,storageBucket:projectId+'.appspot.com'});
  const db=admin.firestore(),root=db.doc('server_settings/ai_workspace');
  assert(!(await root.get()).exists);
  for(const who of [uid,office,staff]){
    await admin.auth().createUser({uid:who});
    await db.doc('users/'+who).create({status:'active',position:who===staff?'leader':'dev',companyId:'home',
      displayName:'가상 사용자',role:who===staff?'팀장':'admin',linkedWorkerIds:['w']});
  }
  await db.doc('settings/menus_v12').create({admin:{positionConfig:[{id:'dev',name:'DEV'},{id:'leader',name:'팀장'}]}});
  await root.create({runtime:{version:1,revision:1,mode:'on',pilotUids:[],schedulerEnabled:true},
    agentPolicy:{devPositionId:'dev',managerUids:[uid],grants:[],revision:1}});
  await db.doc('workers/w').create({teamId:'one',isActive:true,joinDate:'2026-01-01',role:'팀장'});
  for(const id of ['one','two','other'])await db.doc('teams/'+id).create({name:'가상 '+id,isActive:true,companyId:id==='other'?'elsewhere':'home'});
  const {handleReceiptBatch}=require('../functions/lib/aiWorkspace/receiptBatch');
  const {handleTeamExpenseRequest}=require('../functions/lib/teamExpenseRequests');
  const {handleWorkHub}=require('../functions/lib/aiWorkspace/workHub');
  let calls=0;
  const read=async file=>{
    calls++;
    const n=Buffer.from(file.base64,'base64').at(-1);
    return {isReceipt:n!==10,date:'2026-11-30',amount:n<=5?12000:1000*n,category:'meal',paymentMethod:'현찰',
      merchant:'가상 식당',problem:n===10?'취소·환불 전표':'',warnings:[]};
  };
  const call=(action,data={},who=uid)=>handleReceiptBatch({action,...data},ctx(who),read);
  await assert.rejects(call('analyze',{},staff),denied);
  await assert.rejects(handleReceiptBatch({action:'options'},{auth:{uid,token:{devPreview:true}}},read),denied);
  assert.equal(calls,0);
  const grants=[{positionId:'leader',version:2,features:['read','workHub','receiptBatch']}];
  await root.update({'agentPolicy.grants':grants});
  const items=(await handleWorkHub({action:'list'},ctx(staff))).items.map(i=>i.id);
  assert(items.includes('A33')&&!items.includes('A10'));
  assert.deepEqual((await call('options',{},staff)).teams.map(t=>t.id),['one','two']);
  assert.equal((await call('options')).payers.length,1);
  console.log('PASS DEV / explicit team position, no direct office privilege, no foreign company or preview access');

  const files=Array.from({length:10},(_,i)=>({contentType:'image/png',base64:Buffer.from([137,80,78,71,13,10,26,10,0,1,2,i+1]).toString('base64')}));
  const docs=[];
  for(const file of files)docs.push(await call('analyze',{file}));
  assert.equal(calls,10);
  assert.equal(docs[9].proofId,undefined);
  const claims=db.collection('team_expense_claims'),requests=db.collection('team_expense_requests');
  assert((await requests.get()).empty&&(await claims.get()).empty);
  const fields=(index)=>({...docs[index].values,teamId:'one',chargeToTeamId:'two'});
  const check=(numbers,patch={},separateReason='')=>call('review',{proofIds:numbers.map(i=>docs[i].proofId),
    values:{...fields(numbers[0]),...patch},separateReason});
  const payload=({reviewId,values})=>({reviewId,values,confirmed:true});
  const up=(r,i)=>call('upload',{...payload(r),proofId:docs[i].proofId,file:files[i]});
  const send=r=>call('submit',payload(r));
  await assert.rejects(check([0,0]),{code:'invalid-argument'});
  await assert.rejects(check([0,1,2,3,4,5]),{code:'invalid-argument'});
  await assert.rejects(check([0,5]),blocked);
  await assert.rejects(check([0],{teamId:'two'}),denied);
  await assert.rejects(check([0],{chargeToTeamId:'other'}),denied);
  await assert.rejects(check([0],{date:'2025-12-31'}),blocked);
  assert.equal((await check([0],{amount:11999})).needsReason,true);
  const r=await check([0,1,2,3,4]);
  assert.equal(r.values.amount,12000);
  assert((await requests.get()).empty);
  await assert.rejects(call('submit',{...payload(r),confirmed:false}),{code:'invalid-argument'});
  await assert.rejects(call('submit',payload(r),office),denied);
  await assert.rejects(call('submit',{...payload(r),values:{...r.values,amount:12001}}),blocked);
  await assert.rejects(call('upload',{...payload(r),proofId:docs[0].proofId,file:files[5]}),blocked);
  await assert.rejects(handleTeamExpenseRequest({action:'upload',teamId:'one',requestId:'cybatch_v1_'+r.reviewId,receiptId:docs[0].proofId,...files[0]},ctx(uid)),denied);
  console.log('PASS ten proofs, cancelled receipt excluded, grouped evidence, employment dates and confirmation binding');

  await up(r,0);
  await assert.rejects(send(r),blocked);
  for(const i of [0,1,2,3,4])await up(r,i);
  const pair=await Promise.all([send(r),send(r)]);
  assert.equal(pair[0].id,pair[1].id);
  const id=pair[0].id;
  const row=(await requests.doc(id).get()).data();
  assert.equal(row.status,'pending');assert.equal(row.attachments.length,5);assert.equal(row.amount,12000);
  assert.equal((await claims.get()).size,0);
  assert.equal((await send(r)).id,id);
  assert.equal((await call('history',{},office)).length,0);
  await assert.rejects(check([0]),{code:'already-exists'});
  const decide=(id,decision,who=office)=>handleTeamExpenseRequest({action:'review',id,decision,reason:'가상 대조'},ctx(who));
  await assert.rejects(decide(id,'approved',uid),denied);
  const approved=await decide(id,'approved');
  assert.equal((await call('history'))[0].claimId,approved.claimId);
  assert.equal((await claims.doc(approved.claimId).get()).get('sourceRequestId'),id);
  console.log('PASS interrupted upload and replay, simultaneous retries, pending only, separate office approval and claim link');

  const one=await check([5]),two=await check([5]);
  await up(one,5);await up(two,5);
  const races=await Promise.allSettled([send(one),send(two)]);
  assert.equal(races.filter(x=>x.status==='fulfilled').length,1);
  const pending=races.find(x=>x.status==='fulfilled').value.id;
  await decide(pending,'rejected');
  assert.equal((await call('history'))[0].status,'rejected');
  assert((await check([5])).reviewId);
  const cancel=await check([5]);
  await call('cancel',{reviewId:cancel.reviewId});
  await assert.rejects(up(cancel,5),blocked);
  console.log('PASS different requests for same file, rejection releases evidence, cancellation blocks stale submit');

  const stale=await check([6]);
  await up(stale,6);
  await db.doc('cardAssignments/c').create({cardId:'a',assigneeType:'TEAM',assigneeId:'one',startDate:'2026-11-01',endDate:'2026-11-30'});
  await db.doc('cardTransactions/t').create({cardId:'a',date:'2026-11-30',status:'ACTIVE',amount:7000});
  await db.doc('cardBillings/b').create({teamId:'two',yearMonth:'2026-11',status:'CONFIRMED',totalAmount:7000});
  await assert.rejects(send(stale),{code:'aborted'});
  const caution=await check([6]);
  assert.equal(caution.needsReason,true);assert.equal(caution.warnings.length,2);
  await claims.doc('office').create({payerTeamId:'one',amount:7000,date:'2026-11-30',status:'charged'});
  assert.equal((await check([6])).warnings.length,3);
  const distinct=await check([6],{},'원본 대조 결과 다른 거래');
  await up(distinct,6);
  const second=await send(distinct);
  assert.match((await requests.doc(second.id).get()).get('memo'),/다른 거래/);
  await assert.rejects(check([6]),{code:'already-exists'});
  console.log('PASS card history, bill and expense coincidence, original changes at approval, reason kept in pending memo');

  const old=await check([7]);
  await root.collection('receipt_batch_reviews').doc(old.reviewId).update({expires:1});
  await assert.rejects(up(old,7),blocked);
  const d=await check([8]);
  await db.doc('users/'+uid).update({linkedWorkerIds:[]});
  await assert.rejects(up(d,8),denied);
  await db.doc('users/'+uid).update({linkedWorkerIds:['w'],companyId:'other'});
  await assert.rejects(up(d,8),denied);
  await assert.rejects(call('options'),denied);
  assert(!(await handleWorkHub({action:'list'},ctx(uid))).items.some(i=>i.id==='A33'));
  await db.doc('users/'+uid).update({linkedCompanyIds:['home']});
  assert.equal((await call('options')).payers.length,1);
  await root.update({'agentPolicy.grants':[]});
  await assert.rejects(call('history',{},staff),denied);
  await root.update({'runtime.mode':'off'});
  await assert.rejects(call('options'));
  const stored=(await root.collection('receipt_batch_proofs').get()).docs.map(d=>d.data());
  assert.doesNotMatch(JSON.stringify(stored),/base64|가상 식당|description|paymentMethod/);
  assert(!JSON.stringify(stored).includes(files[0].base64));
  assert.equal((await requests.where('status','==','pending').get()).size,1);
  assert.equal((await claims.get()).size,2);
  console.log('PASS expiry, company switch, team unlink, grant revocation, runtime switch, metadata minimization');
}
// Storage emulators on different ports still share the OS temp folder by default.
// Give this suite private blob storage before starting Firebase, including on Windows.
function launch(){
  const {mkdtempSync}=require('node:fs');
  const {join,resolve}=require('node:path');
  const {spawnSync}=require('node:child_process');
  const temp=mkdtempSync(join(require('node:os').tmpdir(),'cy-receipt-lab-'));
  const env={...process.env,TMP:temp,TEMP:temp,TMPDIR:temp};
  const options={cwd:resolve(__dirname,'..'),env,stdio:'inherit',windowsHide:true};
  const args=['emulators:exec','--only','auth,firestore,storage','--project',projectId,'--config','firebase.agent-receipts-test.json'];
  const command='node scripts/test-agent-receipt-batch.cjs --inside';
  const cli=process.env.FIREBASE_CLI_JS;
  const win=process.platform==='win32';
  const result=cli?spawnSync(process.execPath,[cli,...args,command],options)
    :spawnSync('firebase',[...args,win?'"'+command+'"':command],{...options,shell:win});
  if(result.error)throw result.error;
  process.exitCode=result.status??1;
}
if(process.argv[2]==='--inside'){
  run().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{if(admin.apps.length)await admin.app().delete();});
}else launch();
