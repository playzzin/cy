const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
const projectId='demo-cy-agent-chat';
async function run(){
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  for(const k of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[k]||'',/^127\.0\.0\.1:\d+$/);
  admin.initializeApp({projectId});
  const db=admin.firestore(),root=db.doc('server_settings/ai_workspace');
  assert(!(await root.get()).exists);
  await require('./seed-agent-lab.cjs').seed(admin);
  // Simulate a confirmed settlement without depending on the host clock.
  const {evidenceDocuments}=require('../functions/lib/aiWorkspace/settlementEvidenceFixtures');
  const {settlementDocumentId}=require('../functions/lib/aiWorkspace/settlements');
  const sample=evidenceDocuments()[0];
  await db.doc('system_configs/'+settlementDocumentId('2026-08','t1')).set(sample);
  await require('./seed-agent-chat-work.cjs').seed();
  const {handleWorkHub}=require('../functions/lib/aiWorkspace/workHub');
  const {requestBody}=require('../functions/lib/aiWorkspace/chatPlan');
  const {lab,refFor}=require('../functions/lib/aiWorkspace/billingTransfer/store');
  const {catalog}=require('../functions/lib/aiWorkspace/billingTransfer/model');
  const {ledger,journal}=require('../functions/lib/aiWorkspace/balance/store');
  const ctx={auth:{uid:'cy-agent-demo-dev',token:{}}};
  let now=Date.parse('2027-01-01T09:00:00+09:00');
  const snapshot=async()=>Promise.all([
    ...catalog.map(item=>refFor(item.id).get().then(d=>d.data())),
    ...[db.collection(ledger),db.collection(journal),db.collection('system_configs'),db.collection('daily_reports'),
      db.collection('schedule_confirmation_boards'),lab().collection('requests')].map(c=>c.get().then(s=>s.docs.map(d=>[d.id,d.data()])))
  ]);
  const steps={A04:['read','compare','show'],A07:['read','compare','show'],A15:['read','compare','draft','review'],
    A17:['read','compare','review'],A38:['read','compare','review'],A41:['read','compare','draft','review']};
  const plan=(task,question,prior,context=ctx)=>handleWorkHub({action:'plan',question,...(prior?{previous:prior.token}:{})},
    context,async args=>{
      assert(args.ids.includes(task),'task unavailable '+task);
      const payload=requestBody(args,'gemini-3.8-flash').contents[0].parts[0].text;
      assert.doesNotMatch(payload,/BT-|담당자님|반환 금지|settlement_|270000|1815000|"work":/);
      return {model:'deterministic-fixture',proposal:{task,steps:steps[task],follow:!!prior,area:'',team:'',sites:[],month:'',flow:'',missing:''}};
    },()=>now);
  const day='2026-12-29';
  // A submitted support report counts for its responsible team. Cancellations are not submissions.
  await db.doc('daily_reports/done').create({date:day,responsibleTeamId:'t1',teamId:'t2',siteId:'s1'});
  await db.doc('daily_reports/cancel').create({date:day,status:'cancelled',teamId:'t2',siteId:'s2'});
  const before=await snapshot();
  const first=await plan('A04',day+' 일보 누락 확인');
  assert.equal(first.workflow.checked,3);
  assert.equal(first.workflow.missing,2);
  assert.equal(first.workflow.rows[0].draft,'');
  const draft=await plan('A15','그중 2팀만 안내문도 작성해줘',first);
  assert.equal(draft.workflow.checked,2);
  assert.equal(draft.workflow.rows.length,1);
  assert.match(draft.workflow.rows[0].draft,/B현장, C현장/);
  assert.doesNotMatch(draft.workflow.rows[0].draft,/A현장/);
  await assert.rejects(plan('A04','1팀만',first),{code:'aborted'});
  const cleared=await plan('A04','2026-12-29 1팀만 조회만',draft);
  assert.equal(cleared.workflow.missing,0);
  const missing=await plan('A15','2026-03-28 일보 미제출 안내문 작성');
  assert.equal(missing.status,'clarify');
  assert.equal((await plan('A15',day,missing)).workflow.rows.length,1);
  assert.equal((await plan('A15','일보 미제출 팀에게 발송해')).status,'blocked');
  console.log('PASS daily vs assigned team, cancelled, per-team notice, absent board, no send, consumed token');
  const month=await plan('A07','2026년 8월 정산 근거 대조');
  assert.equal(month.status,'clarify');
  const review=await plan('A07','1팀',month);
  assert.equal(review.workflow.evidence.absoluteDifference,30000);
  assert.equal(review.workflow.evidence.counts.matched,1);
  assert.equal(review.workflow.evidence.counts.unavailable,1);
  assert.doesNotMatch(JSON.stringify(review),/반환 금지|private-worker/);
  const gap=await plan('A07','2026년 8월 2팀 정산 근거 비교');
  assert.equal(gap.workflow.evidence.counts.noSettlement,1);
  console.log('PASS settlement evidence 270000 matched, 150000 vs 180000, missing daily price and unconfirmed');
  now+=61000;
  const dates='2026-10-15 저장본과 2026-11-11 기준 ';
  const all=await plan('A17',dates+'미수금 재등장 원인 추적');
  const v=all.workflow.view;
  assert.deepEqual([v.oldTotal,v.liveTotal,v.returned,v.held],[770000,1815000,4,1]);
  const ambiguous=await plan('A38','한빛건설만',all);
  assert.equal(ambiguous.status,'clarify');
  assert.match(ambiguous.message,/BW-01.*BW-05/);
  const single=await plan('A38','BW-01만',ambiguous);
  assert.equal(single.workflow.view.returned,1);
  assert(single.workflow.view.findings.every(f=>f.partner==='BW-01'));
  assert.equal((await plan('A38','BW-99만',single)).status,'clarify');
  console.log('PASS ledger 770000 → 1815000, 4 returned, 1 held, ambiguous partner and single-ID follow-up');
  const selectDates=await plan('A38','미수금 추적해줘');
  assert.equal(selectDates.status,'clarify');
  const selectCutoff=await plan('A38','2026-10-15',selectDates);
  assert.equal(selectCutoff.status,'clarify');
  const later=await plan('A38','2026-11-11',selectCutoff);
  assert.equal(later.workflow.view.liveTotal,1815000);
  const unknown=await plan('A38','없는거래처만',later);
  assert.equal(unknown.status,'clarify');
  assert.equal((await plan('A38','다시 조회',unknown)).status,'clarify');
  now+=61000;
  const question='12월 1일부터 숙소·차량·카드 청구팀을 1팀에서 2팀으로 바꾸는 변경안 보여줘';
  const allAssets=await plan('A41',question);
  const views=allAssets.workflow.plan.views;
  assert.equal(views.length,3);
  assert(views.every(v=>v.totals[0].moved===0&&v.totals[1].moved>0));
  const mid=await plan('A41','12월 15일로',allAssets);
  assert.deepEqual(mid.workflow.plan.views.map(v=>v.totals[1].moved),[445375,335216,34000]);
  const one=await plan('A41','숙소만',mid);
  assert.equal(one.workflow.plan.views.length,1);
  assert.equal(one.workflow.plan.day,'2026-12-15');
  const closed=await plan('A41','3팀으로',one);
  assert(closed.workflow.plan.views[0].hold);
  const missingDate=await plan('A41','차량 청구팀 1팀에서 2팀으로 변경안');
  assert.equal(missingDate.status,'clarify');
  assert.equal((await plan('A41','2026-12-01',missingDate)).workflow.plan.views[0].kind,'vehicle');
  await assert.rejects(plan('A41',question,null,{auth:{uid:'cy-agent-demo-leader',token:{}}}));
  assert.deepEqual(await snapshot(),before);
  const data=await root.collection('agent_plan_contexts').get();
  assert.doesNotMatch(JSON.stringify(data.docs.map(d=>d.data())),/담당자님|반환 금지|445375|1815000|B현장|한빛건설/);
  console.log('PASS 3 assets, month boundary, mid-month, held, role checks, no tickets or ledger changes');
}
if(!process.argv.includes('--inside'))require('./run-agent-document-test.cjs')(projectId);
else run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(admin.apps.length)await admin.app().delete();});
