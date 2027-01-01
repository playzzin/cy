// Idempotent local fixtures. No fallback to a remote project or overwriting a user's ledger.
const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
async function seed(){
  const id=process.env.GCLOUD_PROJECT;
  assert(['demo-cy-agent-chat','cy-erp-staging-9c1e4'].includes(id)&&admin.app().options.projectId===id);
  for(const k of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[k]||'',/^127\.0\.0\.1:\d+$/);
  const users=await admin.auth().listUsers(1000);
  assert(!users.pageToken&&users.users.some(u=>u.uid==='cy-agent-demo-dev')&&
    users.users.every(u=>/^cy-agent-demo-(dev|manager|leader|reviewer)$/.test(u.uid)&&/@example\.test$/.test(u.email)));
  await require('../functions/lib/aiWorkspace/bench/issued').seedIssuedDocument();
  await require('../functions/lib/aiWorkspace/bench/photoSources').seedPracticePhotos();
  const {seedBalance}=require('../functions/lib/aiWorkspace/balance/fixtures');
  const {seedTransfer}=require('../functions/lib/aiWorkspace/billingTransfer/fixtures');
  const {evidenceDocuments}=require('../functions/lib/aiWorkspace/settlementEvidenceFixtures');
  const {settlementDocumentId}=require('../functions/lib/aiWorkspace/settlements');
  const db=admin.firestore(),month='2026-12',day='2026-12-29';
  const settlement=JSON.parse(JSON.stringify(evidenceDocuments()[0].data).replaceAll('2026-08',month).replaceAll('2026-09-01','2027-01-01'));
  delete settlement.transactionMemo;
  settlement.teamName='1팀';
  for(const line of settlement.sourceSnapshot.supportDetails)delete line.workerName;
  const board=db.doc('schedule_confirmation_boards/'+day);
  const ref=db.doc('system_configs/'+settlementDocumentId(month,'t1'));
  const assignments=[{siteId:'s1',teamId:'t1',teamName:'1팀',siteName:'A현장'},
    {siteId:'s2',teamId:'t2',teamName:'2팀',siteName:'B현장'},
    {siteId:'s3',teamId:'t2',teamName:'2팀',siteName:'C현장'}];
  const changes=await db.runTransaction(async tx=>{
    const [existing,confirmed]=await tx.getAll(board,ref);
    if(!existing.exists)tx.create(board,{date:day,status:'confirmed',assignments,practice:'chat-work'});
    if(!confirmed.exists)tx.create(ref,{data:settlement,practice:'chat-work'});
    return {boardAdded:!existing.exists,settlementAdded:!confirmed.exists};
  });
  return {...changes,balance:await seedBalance(),transfer:await seedTransfer()};
}
module.exports={seed};
if(require.main===module){
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
  assert.equal(process.env.GCLOUD_PROJECT,'cy-erp-staging-9c1e4');
  const app=admin.initializeApp({projectId:process.env.GCLOUD_PROJECT});
  seed().then(console.log).catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>app.delete());
}
