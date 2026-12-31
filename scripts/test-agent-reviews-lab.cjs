// Only inspect synthetic records and exercise the read-only scheduler. No external service calls.
const {localOnly,seedReviews}=require('./seed-agent-reviews-lab.cjs');
const admin=require('../functions/node_modules/firebase-admin');
const assert=require('node:assert/strict');
const uid='cy-agent-demo-dev';
async function run(){
  const db=await localOnly(admin);
  await seedReviews(db);
  const {handleReviews}=require('../functions/lib/aiWorkspace/reviews');
  const {handleWorkspaceReports,processReportSchedule}=require('../functions/lib/aiWorkspace/scheduledReports');
  const {readSavedAnalyses}=require('../functions/lib/aiWorkspace/savedAnalyses');
  const ctx={auth:{uid,token:{}}},month='2026-07';
  const call=(kind,data,action='check',extra={},context=ctx)=>handleReviews({kind,action,data,...extra},context);
  const root=db.doc('server_settings/ai_workspace');
  const snapshot=async()=>Promise.all(['monthly_payroll_settlements/p4-ledger','workers/p4-worker-own','account_links/p4-own',
    'users/p4-user-own','tax_invoice_issues/p4-unknown','taxInvoices/p4-receipt','tax_invoice_issues/p4-ready','users/p4-vendor'].map(async path=>
      (await db.doc(path).get()).updateTime.toMillis()));
  const before=await snapshot();
  for(const kind of ['bankCheck','accountReview','invoiceCheck','messageDraft']){
    for(const action of ['send','approve','issue','transfer','save','submit'])await assert.rejects(call(kind,{},action),{code:'invalid-argument'});
    await assert.rejects(call(kind,{} ,'check',{}, {auth:{uid:'cy-agent-demo-manager',token:{}}}),{code:'permission-denied'});
  }
  const ledger=(await call('bankCheck',{month},'options')).choices.find(c=>c.id==='p4-ledger');
  const bank={month,ledger:ledger.id,version:ledger.version};
  const b=await call('bankCheck',bank);
  assert.deepEqual(b.metrics.map(m=>m[1]),['3건','2건','1건','1건']);
  assert.doesNotMatch(JSON.stringify(b),/000000000000|가상인|bankCode|accountHolder/);
  assert.deepEqual(await call('bankCheck',bank,'verify',{proof:b.proof}),b);
  await assert.rejects(call('bankCheck',{...bank,version:'stale'}),{code:'failed-precondition'});
  console.log('A27 account omissions, masking and stale snapshot rejection');
  const page=await call('accountReview',{});
  assert.equal(page.rows.length,1);
  assert.equal(page.rows[0][1],'가상 가입자');
  assert.doesNotMatch(JSON.stringify(page),/타팀|outside/);
  console.log('A28 scoped links, pending only');
  const invoice={month,tenant:'cheongyeon',issue:'p4-done',amount:800000};
  const inv=(changes)=>call('invoiceCheck',{...invoice,...changes});
  assert.equal((await inv({})).metrics[0][1],'발행 기록 있음');
  assert.equal((await inv({amount:500})).metrics[0][1],'금액 불일치');
  assert.equal((await inv({issue:'p4-unknown',amount:900000})).metrics[0][1],'상태 재확인 필요');
  await assert.rejects(inv({tenant:'dawon'}),{code:'failed-precondition'});
  assert((await call('invoiceCheck',{month,tenant:'dawon'},'options')).choices.every(r=>r.id!=='p4-done'));
  console.log('A29 tenant, amount and ambiguous issuance result');
  const draft={recipient:'p4-vendor',title:'가상 안내',body:'검토용 안내문입니다.'};
  assert((await call('messageDraft',{},'options')).recipients.some(r=>r.id===draft.recipient));
  const check=await call('messageDraft',draft);
  const verify=changes=>call('messageDraft',{...draft,...changes},'verify',{proof:check.proof});
  assert.equal((await verify({})).metrics[2][1],check.metrics[2][1]);
  await assert.rejects(verify({body:'바뀐 초안'}),{code:'aborted'});
  await assert.rejects(verify({recipient:'cy-agent-demo-manager'}),{code:'aborted'});
  await assert.rejects(verify({recipient:uid}),{code:'failed-precondition'});
  await assert.rejects(verify({recipient:'p4-user-own'}),{code:'failed-precondition'});
  assert.deepEqual(await snapshot(),before);
  console.log('A30 one active recipient, changed body/recipient rejected, source records unchanged');
  const api=(action,data={})=>handleWorkspaceReports({action,...data},ctx);
  const item=readSavedAnalyses((await root.collection('saved_analyses').doc(uid).get()).data()).find(i=>i.name==='가상 · 지난달 현장별 공수');
  assert(item);
  const expected=new Date(Date.now()+15*60000+9*3600000).toISOString().slice(11,16);
  const input={savedId:item.id,savedRevision:item.revision,cadence:{frequency:'daily',weekday:null,monthDay:null,time:expected}};
  await assert.rejects(api('prepare',{...input,actionType:'send'}),{code:'invalid-argument'});
  await assert.rejects(api('prepare',{...input,savedRevision:99999}),{code:'failed-precondition'});
  const prev=(await api('list')).schedules.map(s=>s.id);
  const review=await api('prepare',input);
  assert.deepEqual((await api('list')).schedules.map(s=>s.id),prev);
  assert.equal(new Date(Date.parse(review.nextRunAt)+9*3600000).toISOString().slice(11,16),expected);
  const verified={...input,reviewId:review.reviewId};
  await assert.rejects(api('save',{...verified,cadence:{...input.cadence,time:expected==='12:00'?'13:00':'12:00'}}),{code:'failed-precondition'});
  const saved=await api('save',verified);
  const job=saved.schedules.find(s=>!prev.includes(s.id)&&s.savedId===item.id&&s.nextRunAt===review.nextRunAt);
  assert(job);
  try{
    await assert.rejects(api('save',verified),{code:'permission-denied'});
    const slot=new Date(job.nextRunAt);
    await Promise.all([processReportSchedule(job.id,slot),processReportSchedule(job.id,slot)]);
    const runs=(await api('list')).runs.filter(r=>r.scheduleId===job.id);
    assert.equal(runs.length,1);assert.equal(runs[0].status,'complete',runs[0].message);
    const stopped=await api('pause',{id:job.id,revision:job.revision});
    assert.equal(stopped.schedules.find(r=>r.id===job.id).enabled,false);
    assert.equal(await processReportSchedule(job.id,new Date(slot.getTime()+86400000)),'skipped');
    assert.deepEqual(await snapshot(),before);
    console.log('A32 KST preview, one-use confirmation, single read run per slot and pause');
  }finally{
    const stored=(await api('list')).schedules.find(s=>s.id===job.id);
    if(stored)await api('delete',{id:job.id,revision:stored.revision});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(admin.apps.length)await admin.app().delete()});
