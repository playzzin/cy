const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
const projectId='demo-cy-agent-chat';
async function run(){
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  for(const k of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[k]||'',/^127\.0\.0\.1:\d+$/);
  if(process.env.CY_AGENT_CONVERSATION==='1'||process.argv.includes('--conversation-worker')){
    assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8380');
    assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9399');
    assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST,'127.0.0.1:9387');
  }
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
  const menuSeed=require('./seed-agent-menus.cjs');
  await menuSeed.seed(now);
  if(process.argv.includes('--conversation-worker')){
    return require('./agent-conversation-worker.cjs')({db,ctx,handleWorkHub});
  }
  if(process.env.CY_AGENT_ONLY_BENCH==='1'){
    const day=Date.parse('2027-01-12T10:00:00+09:00');
    await require('./seed-agent-operations-lab.cjs').seed(db);
    await require('./seed-agent-menu-reports.cjs').seed(day);
    return require('./test-agent-bench.cjs')({db,ctx,handleWorkHub,now:day});
  }
  assert.deepEqual(await menuSeed.seed(now),{groupsAdded:0,documentsAdded:0});
  const personalQuery=(id,other=ctx)=>handleWorkHub({action:'personal',id},other,undefined,()=>now);
  assert.deepEqual((await personalQuery('A45')).counts,{total:4,active:2,review:1,done:1,unknown:0,overdue:1,today:1,undated:0,urgent:1});
  assert.deepEqual((await personalQuery('A46')).counts,{total:2,open:1,important:1,pending:2,checked:2,unknown:0,items:4,malformed:0});
  assert.deepEqual(await handleWorkHub({action:'screenCheck'},ctx),{allowed:true});
  await assert.rejects(handleWorkHub({action:'screenCheck',page:'/todo'},ctx),{code:'invalid-argument'});
  await assert.rejects(handleWorkHub({action:'personal',id:'A45',uid:'other'},ctx),{code:'invalid-argument'});
  await assert.rejects(personalQuery('A45',{auth:{uid:'cy-agent-demo-manager',token:{}}}),{code:'permission-denied'});
  const menuRef=db.doc('settings/menus_v12'),beforeMenus=(await menuRef.get()).get('pos_dev.menu');
  const hide=beforeMenus.map(g=>g.id==='demo-agent-menu-0'?{...g,hide:true}:g);
  await menuRef.update({'pos_dev.menu':hide});
  await assert.rejects(personalQuery('A46'),{code:'permission-denied'});
  await menuRef.update({'pos_dev.menu':beforeMenus});
  await db.doc('tasks/demo-agent-menu-0').update({status:'검토'});
  assert.equal((await personalQuery('A45')).counts.overdue,0);
  console.log('PASS personal queue, checklist, revoked menu, first-party screen check and cross-user isolation');
  const snapshot=async()=>Promise.all([
    ...catalog.map(item=>refFor(item.id).get().then(d=>d.data())),
    ...[db.collection(ledger),db.collection(journal),db.collection('system_configs'),db.collection('daily_reports'),
      db.collection('schedule_confirmation_boards'),lab().collection('requests')].map(c=>c.get().then(s=>s.docs.map(d=>[d.id,d.data()])))
  ]);
  const steps={A01:['read','show'],A02:['read','show'],A03:['read','group','sum','show'],A31:['read','show'],A19:['read','compare','review'],A20:['read','compare','draft','review'],A04:['read','compare','show'],A07:['read','compare','show'],A15:['read','compare','draft','review'],
    A17:['read','compare','review'],A38:['read','compare','review'],A41:['read','compare','draft','review']};
  const plan=(task,question,prior,context=ctx,staged=false)=>handleWorkHub({action:'plan',question,...(staged?{staged}:{}),...(prior?{previous:prior.token}:{})},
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
  const probes=require('./test-agent-scope-boundaries.cjs');
  for(const [i,[task,q,expected]] of probes.entries()){
    if(i%8===0)now+=61000;
    if(expected==='month')continue;
    const answer=await plan(task,q,undefined,ctx,true);
    assert.equal(answer.status,expected,q);
    if(expected==='ready'){
      assert.equal(answer.task,task,q);
      if(task==='A07')assert(answer.readTicket,q);
      if(task==='A03')assert.equal(answer.operation,'analysis',q);
    }else{
      assert.deepEqual(answer.steps,[],q);
      assert(!answer.token&&!answer.readTicket&&!answer.workflow&&!answer.delivery,q);
    }
  }
  now+=61000;
  for(const [task,q,expected] of [
    ['A03','어제 공수 알려줘','ready'],['A03','어제 1팀 공수 알려줘','ready'],
    ['A03','지난달 개인 공수 보여줘','clarify'],['A02','사무직의 메뉴만 알려줘','clarify'],
    ['A31','이번 달 대표이사 Gemini 사용량','clarify'],
    ['A03','지난달 가상철수의 공수만 보여줘','clarify'],['A31','이번 달 모든 계정의 Gemini 호출 수를 보여줘','clarify'],
    ['A31','내 계정의 Gemini 호출 수','ready']
  ]){
    const answer=await plan(task,q,undefined,ctx,true);
    assert.equal(answer.status,expected,q);
    if(expected==='clarify')assert(!answer.token&&!answer.readTicket&&!answer.workflow,q);
  }
  now+=61000;
  const allScope=await plan('A07','전체 팀의 확정 정산 근거를 확인해줘',undefined,ctx,true);
  assert.equal(allScope.status,'clarify');
  assert.match(allScope.message,/전체 팀.*연월/);
  assert(allScope.token&&!allScope.readTicket&&!allScope.workflow);
  const allMonth=await plan('A07','2026년 8월',allScope,ctx,true);
  assert(allMonth.readTicket&&!allMonth.workflow);
  const allEvidence=await handleWorkHub({action:'plannedRead',ticket:allMonth.readTicket,question:'2026년 8월'},ctx,undefined,()=>now);
  assert.equal(allEvidence.workflow.subject,'2026-08 · 전체 팀');
  assert.equal(allEvidence.workflow.evidence.absoluteDifference,30000);
  assert(allEvidence.workflow.evidence.counts.noSettlement>0);
  const singleScope=await plan('A07','2026년 8월 1팀 전체 정산 근거 확인');
  assert.equal(singleScope.workflow.subject,'2026-08 · 1팀');
  console.log('PASS incompatible scopes held before read, authorized all teams after month, single-team total unchanged');
  now+=61000;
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
  now+=61000;
  const billing=require('../functions/lib/aiWorkspace/billingTransfer').handleBillingTransfer;
  const requestReview=(turn,extra={},user=ctx)=>handleWorkHub({action:'transferReview',token:turn.token,...extra},user,undefined,()=>now);
  const request=(action,id,extra={})=>billing({action,id,...extra},ctx,()=>now);
  const stale={code:'aborted'};
  assert.equal(closed.transferReview,undefined);
  assert.equal(allAssets.transferReview,true);
  await assert.rejects(requestReview(closed),stale);
  await assert.rejects(requestReview(allAssets),stale);
  const fresh=await plan('A41',question);
  await assert.rejects(requestReview(fresh,{confirmed:true}),{code:'invalid-argument'});
  await assert.rejects(requestReview(fresh,{conditions:{to:'BT-T3'}}),{code:'invalid-argument'});
  await assert.rejects(requestReview(fresh,{},{auth:{uid:'cy-agent-demo-leader',token:{}}}));
  const current=await refFor('BT-C01').get();
  await current.ref.update({bills:current.get('bills'),versionNote:'revision changed'});
  await assert.rejects(requestReview(fresh),stale);
  const newTurn=await plan('A41',question);
  const race=await Promise.allSettled([requestReview(newTurn),requestReview(newTurn)]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  const drafted=race.find(r=>r.status==='fulfilled').value;
  assert.deepEqual(drafted.plan,newTurn.workflow.plan);
  await assert.rejects(request('confirm',drafted.id));
  await request('cancel',drafted.id);
  await assert.rejects(request('confirm',drafted.id,{confirmed:true}));
  const beforeBilling=async()=>Promise.all(catalog.map(async item=>{
    const snap=await refFor(item.id).get();
    return {history:snap.get('history'),bills:snap.get('bills')};
  }));
  const original=await beforeBilling();
  assert.deepEqual(original,before.slice(0,catalog.length).map(({history,bills})=>({history,bills})));
  const reopened=await requestReview(await plan('A41',question));
  assert.deepEqual(await beforeBilling(),original);
  const approved=await request('confirm',reopened.id,{confirmed:true});
  assert(approved.verified);
  assert((await request('confirm',reopened.id,{confirmed:true})).reused);
  const moved=await beforeBilling();
  assert.notDeepEqual(moved,original);
  for(let i=0;i<3;i++)assert.deepEqual(moved[i].bills.filter(b=>b.yearMonth==='2026-11'),original[i].bills.filter(b=>b.yearMonth==='2026-11'));
  assert.deepEqual(moved[3],original[3]);
  const reverse=await request('undo',reopened.id);
  assert.deepEqual(await beforeBilling(),moved);
  assert((await request('confirm',reverse.id,{confirmed:true})).verified);
  assert.deepEqual(await beforeBilling(),original);
  const expired=await plan('A41',question);now+=600001;
  await assert.rejects(requestReview(expired),stale);
  console.log('PASS same chat transfer: scope, stale, competing tickets, cancel, explicit confirm, repeat receipt, verified restore, expiry');
  for(const [id,question] of [['A19','2026년 11월 카드 명세와 청구 대조'],['A20','자재 입고 등록 도와줘']]){
    const tool=await plan(id,question);
    assert.equal(tool.task,id);
    assert.equal(tool.inlineTool,true);
    assert.equal(tool.status,'review');
    assert(!tool.transferReview&&!tool.delivery);
    await assert.rejects(requestReview(tool),stale);
  }
  console.log('PASS existing task tools routed without write access or approval');
  now+=61000;
  const query=day+' 일보 누락 확인';
  const read=(ticket,text=query,user=ctx,extra={})=>handleWorkHub({action:'plannedRead',ticket,question:text,...extra},user,undefined,()=>now);
  const begin=(task='A04',question=query,prior)=>plan(task,question,prior,ctx,true);
  const staged=await begin();
  assert(staged.readTicket&&!staged.workflow&&!staged.token&&!staged.transferReview);
  const history=await root.collection('agent_plan_contexts').get();
  assert(!history.docs.some(d=>JSON.stringify(d.data()).includes(query)));
  await assert.rejects(read(staged.readTicket,query+' 1팀만'),stale);
  await assert.rejects(read(staged.readTicket,query,ctx,{confirmed:true}),{code:'invalid-argument'});
  await assert.rejects(read(staged.readTicket,query,{auth:{uid:'cy-agent-demo-leader',token:{}}}));
  await assert.rejects(plan('A04',query,{token:staged.readTicket}),stale);
  const raceRead=await Promise.allSettled([read(staged.readTicket),read(staged.readTicket)]);
  assert.equal(raceRead.filter(r=>r.status==='fulfilled').length,1);
  const finished=raceRead.find(r=>r.status==='fulfilled').value;
  assert.equal(finished.workflow.missing,2);
  assert(finished.token&&finished.token!==staged.readTicket);
  await assert.rejects(read(finished.token),stale);
  const follow='그중 2팀만 안내문도 작성해줘';
  const followPlan=await begin('A15',follow,finished);
  assert.equal((await read(followPlan.readTicket,follow)).workflow.rows.length,1);
  const delayed=await begin();now+=90001;
  await assert.rejects(read(delayed.readTicket),stale);
  const old=await beforeBilling();
  const transferPlan=await begin('A41',question);
  await assert.rejects(requestReview({token:transferPlan.readTicket}),stale);
  const readTransfer=await read(transferPlan.readTicket,question);
  assert.equal(readTransfer.transferReview,true);
  assert.deepEqual(await beforeBilling(),old);
  console.log('PASS plan first, one scoped read, follow-up, forged inputs, race, expiry, no implicit transfer action');
  const monthly=require('../functions/lib/aiWorkspace/monthlySupport/access');
  await monthly.seed(now);
  const monthlyQuestion='지난달 외부지원간 노무내역서를 엑셀로 정리해줘';
  now+=61000;
  const compoundJobs=[
    {task:'A44',text:monthlyQuestion,area:'external',flow:'out',month:'2026-12',steps:['read','sum','show','excel']},
    {task:'A44',text:'그중 1팀만',team:'1팀',follow:true,steps:['read','sum','show']},
    {task:'A04',text:query,steps:steps.A04},
    {task:'A10',text:'영수증 경비 등록해줘',steps:['attach','read','draft','review']},
  ].map(j=>({follow:false,area:'',flow:'',month:'',team:'',sites:[],missing:'',...j}));
  const combined=compoundJobs.map(j=>j.text).join(', ');
  let generations=0;
  const batchPlan=()=>handleWorkHub({action:'plan',question:combined,staged:true,remember:true},ctx,async args=>{
    assert(args.compound);
    generations++;
    return {model:'fixture',proposal:{jobs:compoundJobs}};
  },()=>now);
  const startGroup=await batchPlan(),seriesId=startGroup.batch.id;
  assert.equal(startGroup.batch.jobs.length,4);
  assert(!startGroup.token&&!startGroup.readTicket);
  const part=(index,text=compoundJobs[index].text,id=seriesId,user=ctx)=>handleWorkHub({
    action:'plan',staged:true,remember:true,part:{id,index},question:text
  },user,async()=>assert.fail('replanned a validated step'),()=>now);
  const queued=await root.collection('agent_plan_contexts').get();
  assert(!queued.docs.some(d=>JSON.stringify(d.data()).includes(monthlyQuestion)));
  await assert.rejects(part(1),stale);
  await assert.rejects(part(0,monthlyQuestion+' 2팀만'),stale);
  await assert.rejects(part(0,monthlyQuestion,seriesId,{auth:{uid:'cy-agent-demo-manager',token:{}}}));
  const raced=await Promise.allSettled([part(0),part(0)]);
  assert.equal(raced.filter(r=>r.status==='fulfilled').length,1);
  const head=raced.find(r=>r.status==='fulfilled').value;
  await assert.rejects(part(1),stale);
  const allTeams=await read(head.readTicket,monthlyQuestion);
  assert.equal(allTeams.monthly.report.amount+allTeams.monthly.report.extra,935000);
  const two=await read((await part(1)).readTicket,compoundJobs[1].text);
  assert.equal(two.monthly.report.amount,690000);
  assert(two.delivery);
  assert.equal((await read((await part(2)).readTicket,query)).workflow.missing,2);
  const receiptStep=await part(3);
  assert.equal(receiptStep.status,'review');
  assert.equal(receiptStep.intake,'receipt');
  assert.equal(generations,1);
  await assert.rejects(part(3),stale);
  for(const result of [allTeams,two]){
    const current=await handleWorkHub({action:'delivery',proof:result.monthly.report.proof,token:result.token},ctx,undefined,()=>now);
    assert.equal(current.amount,result.monthly.report.amount);
  }
  const expiring=(await batchPlan()).batch.id;
  const menus=(await menuRef.get()).get('pos_dev.menu');
  await menuRef.update({'pos_dev.menu':hide});
  await assert.rejects(part(0,monthlyQuestion,expiring),stale);
  await menuRef.update({'pos_dev.menu':menus});
  now+=600001;
  await assert.rejects(part(0,monthlyQuestion,expiring),stale);
  console.log('PASS compound single model call, ordering, replay, scope, expiry, 935000/690000, daily report, manual approval');
  const askMonthly=(question=monthlyQuestion,previous)=>handleWorkHub({action:'plan',staged:true,question,...(previous?{previous}:{})},
    ctx,async()=>({model:'fixture',proposal:{task:'A44',steps:['read','group','sum','show','excel'],follow:!!previous,
      area:previous?'':'external',flow:previous?'':'out',month:previous?'':'2026-12',team:previous?'1팀':'',sites:[],missing:''}}),()=>now);
  const startMonthly=await askMonthly();
  assert(startMonthly.readTicket&&!startMonthly.monthly&&!startMonthly.delivery);
  const results=await read(startMonthly.readTicket,monthlyQuestion);
  const checkFile=(token)=>handleWorkHub({action:'delivery',proof:results.monthly.report.proof,token},ctx,undefined,()=>now);
  await assert.rejects(checkFile(startMonthly.readTicket),stale);
  assert(results.delivery);
  assert.equal(results.monthly.report.days,4);
  const copy=await checkFile(results.token);
  assert.equal(copy.amount+copy.extra,935000);
  const narrowed='그중 1팀만';
  const nextMonthly=await askMonthly(narrowed,results.token);
  await assert.rejects(checkFile(results.token),stale);
  const teams=await read(nextMonthly.readTicket,narrowed);
  assert.equal(teams.monthly.report.amount,690000);
  const last=await askMonthly(narrowed,teams.token);
  await monthly.lab().collection('months').doc('2026-12').update({fixtureRevision:now});
  await assert.rejects(read(last.readTicket,narrowed),stale);

  now+=61000;
  const remember=(task,question,extra={})=>handleWorkHub({action:'plan',staged:true,remember:true,question,...extra},ctx,async ()=>{
    const support=task==='A44';
    return {model:'fixture',proposal:{task,steps:support?['read','sum','show','excel']:task==='A10'?['attach','read','draft','review']:steps[task],
      follow:false,flow:support?'out':'',area:support?'external':'',month:support?'2026-12':'',team:'',sites:[],missing:''}};
  },()=>now);
  const memory=(action,p,extra={},user=ctx)=>handleWorkHub({action,...(p?{id:p.id,version:p.version}:{}),...extra},user,undefined,()=>now);
  const restored=(p)=>memory('resumeChat',p);
  const resumeRead=async p=>read((await restored(p)).readTicket,'저장한 조건으로 다시 조회');
  const start=await remember('A44',monthlyQuestion);
  const checkpoint=start.point;
  assert.equal(checkpoint.state,'planned');
  const pause=await memory('pauseChat',checkpoint);
  await assert.rejects(read(start.readTicket,monthlyQuestion),stale);
  const records=await memory('history');
  assert.equal(records.items[0].state,'paused');
  assert.equal(records.items[0].id,checkpoint.id);
  assert.doesNotMatch(JSON.stringify(records),/935000|690000|원장 데이터|readTicket|proof|token|지난달 외부지원간/);
  await assert.rejects(restored(checkpoint),stale);
  await assert.rejects(memory('resumeChat',pause.point,{confirmed:true}),{code:'invalid-argument'});
  await assert.rejects(memory('resumeChat',pause.point,{},{auth:{uid:'cy-agent-demo-leader',token:{}}}));
  now+=610000;
  const responses=await Promise.allSettled([restored(pause.point),restored(pause.point)]);
  assert.equal(responses.filter(x=>x.status==='fulfilled').length,1);
  const ticket=responses.find(x=>x.status==='fulfilled').value;
  assert(ticket.readTicket&&!ticket.monthly&&!ticket.delivery&&!ticket.token);
  const resumed=await read(ticket.readTicket,'저장한 조건으로 다시 조회');
  assert(resumed.delivery&&resumed.monthly.report.amount+resumed.monthly.report.extra===935000);
  assert.equal(resumed.point.state,'checked');
  const edited=await remember('A44',narrowed,{previous:resumed.token});
  const oneTeam=await read(edited.readTicket,narrowed);
  assert.equal(oneTeam.monthly.report.amount,690000);
  assert.equal(oneTeam.point.parent,resumed.point.id);
  const unrelated=await remember('A07','2026년 8월 1팀 정산 근거 확인');
  const settled=await resumeRead(unrelated.point);
  assert.equal(settled.workflow.evidence.absoluteDifference,30000);
  const earlier=await remember('A44','A현장만',{reference:oneTeam.point.id,version:oneTeam.point.version});
  const site=await read(earlier.readTicket,'A현장만');
  assert.equal(site.monthly.report.filter.month,'2026-12');
  assert.equal(site.monthly.report.filter.team,'t1');
  assert.deepEqual(site.monthly.report.filter.sites,['s1']);
  const view=await remember('A44','조회만',{previous:site.token});
  assert.equal((await read(view.readTicket,'조회만')).delivery,undefined);
  await assert.rejects(memory('clearChats',null,{snapshot:records.snapshot}),stale);
  const latest=(await memory('history')).items.find(p=>p.id===site.point.id);
  await memory('forgetChat',latest);
  await assert.rejects(restored(latest),stale);
  console.log('PASS pause, resume after 10min, new proofs, two tabs, linked follow-ups, scope change, deletion');

  now+=61000;
  const stoppedDaily=await remember('A04',query);
  const compared=await resumeRead(stoppedDaily.point);
  assert.equal(compared.workflow.missing,2);
  const related=await remember('A15','안내문도 작성해줘',{previous:compared.token});
  const withNotice=await read(related.readTicket,'안내문도 작성해줘');
  assert(withNotice.workflow.notice);
  assert.equal(withNotice.point.parent,compared.point.id);
  const entry=await remember('A38',dates+'미수금 변동 확인');
  assert.equal((await resumeRead(entry.point)).workflow.view.held,1);
  const preview=await remember('A41',question);
  const priorState=await beforeBilling();
  const rechecked=await resumeRead(preview.point);
  assert(rechecked.transferReview&&!rechecked.delivery);
  assert.deepEqual(await beforeBilling(),priorState);
  const attach=await remember('A10','영수증 경비입력 도와줘');
  const restart=await restored(attach.point);
  assert.equal(restart.intake,'receipt');
  assert(!restart.approved&&!restart.draftId&&!restart.confirmation&&!restart.readTicket);
  const waiting=await remember('A44','지난달 외부지원 엑셀');
  const again=await restored(waiting.point);
  assert.equal(again.status,'clarify');
  const correction=await remember('A44','나간 곳',{previous:again.token});
  assert.equal((await read(correction.readTicket,'나간 곳')).monthly.report.count,3);
  const beforeUpdate=await remember('A44',monthlyQuestion);
  const doc=monthly.lab().collection('months').doc('2026-12');
  const entries=(await doc.get()).get('entries');
  entries.forEach(row=>{row.rate+=100;});
  await doc.update({entries});
  const changed=await resumeRead(beforeUpdate.point);
  assert.notEqual(changed.monthly.report.amount+changed.monthly.report.extra,935000);
  const index=await memory('history');
  assert(index.items.length<=12);
  const info=(await root.collection('agent_plan_contexts').get()).docs.flatMap(d=>d.get('points')||[]);
  assert.doesNotMatch(JSON.stringify(info),/담당자님|한빛건설|935000|690000|fileProof|transferProof|이전 조건|엑셀로 정리해줘|청구팀을|approval|confirmation|draftId/);
  await memory('clearChats',null,{snapshot:index.snapshot});
  assert.equal((await memory('history')).items.length,0);
  await assert.rejects(restored(changed.point),stale);
  now+=61000;
  await require('./seed-agent-operations-lab.cjs').seed(db);
  steps.A23=['read','compare','review'];
  for(const [key,text,values] of [
    ['A19','가상 카드 명세 대조',{company:'p3-home',card:'p3-card',month:'2026-11'}],
    ['A23','가상 견적서 비교',{estimate:'p3-e',base:'v1',snapshot:'current'}]
  ]){
    const card=await remember(key,text);
    await assert.rejects(memory('keepComparison',card.point,{values:{...values,confirmed:true}}));
    const stored=await memory('keepComparison',card.point,{values});
    assert.equal(stored.point.mode,'comparison');
    assert.doesNotMatch(JSON.stringify(stored.point),/p3-card|p3-e|0102/);
    await assert.rejects(restored(card.point),stale);
    const reopened=await restored(stored.point);
    assert.deepEqual(reopened.comparison,values);
    assert(reopened.inlineTool&&!reopened.transferReview);
    if(key==='A19'){
      await db.doc('cards/p3-card').update({companyId:'not-home'});
      await assert.rejects(restored(reopened.point));
    }
  }
  const evil=await remember('A20','자재 입고 검토');
  await assert.rejects(memory('keepComparison',evil.point,{values:{tradeId:'foreign'}}));
  console.log('PASS read-only card and estimate choices revalidated, card move and forged values blocked');
  now+=61000;
  const dated=await remember('A04',query);
  const actor=db.doc('users/'+ctx.auth.uid);
  const originalTeam=(await actor.get()).get('teamId');
  await actor.update({teamId:'other-virtual-team'});
  await assert.rejects(restored(dated.point),stale);
  await actor.update({teamId:originalTeam??admin.firestore.FieldValue.delete()});
  const timed=await remember('A04',query);
  now+=7*86400000+1;
  await assert.rejects(restored(timed.point),stale);
  assert.equal((await memory('history')).items.length,0);
  console.log('PASS interrupted daily / notice / settlement / balance / transfer / intake, changed source, redaction, TTL, clear');
  now=Date.parse('2027-01-31T23:59:58+09:00');
  const beforeMonthChange=await askMonthly();
  now+=3000;
  await assert.rejects(read(beforeMonthChange.readTicket,monthlyQuestion),stale);
  console.log('PASS phased monthly support 935000 to 690000, file proof, source revision and month rollover');
  await require('./test-agent-menu-actions.cjs')({db,ctx,now,handleWorkHub});
  await require('./test-agent-drive.cjs')({db,ctx,now,handleWorkHub});
  await require('./test-agent-surface.cjs')({db,ctx,now,handleWorkHub});
  await require('./test-agent-menu-reports.cjs')({db,ctx,handleWorkHub});
  await require('./test-agent-inquiry.cjs')({db,ctx,handleWorkHub});
  await require('./test-agent-loop.cjs')({db,ctx,handleWorkHub});
}
if(!process.argv.includes('--inside')){
  if(process.argv.includes('--conversation'))process.env.CY_AGENT_CONVERSATION='1';
  require('./run-agent-document-test.cjs')(projectId);
}else if(process.env.CY_AGENT_CONVERSATION==='1'&&!process.argv.includes('--conversation-worker')){
  const test='src/features/ai-workspace/PracticeConversation.emulator.test.tsx';
  const result=require('node:child_process').spawnSync(process.execPath,[require.resolve('react-scripts/scripts/test.js'),
    '--watchAll=false','--runInBand','--verbose','--testMatch=**/'+test],{stdio:'inherit',windowsHide:true,env:{...process.env,CI:'true'}});
  if(result.error)throw result.error;
  process.exitCode=result.status??1;
}
else run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(admin.apps.length)await admin.app().delete();});
