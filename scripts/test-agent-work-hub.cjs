// Run on a separate, empty Auth + Firestore demo project. Does not call the model.
const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
const {seed}=require('./seed-agent-operations-lab.cjs');
const {seedReviews}=require('./seed-agent-reviews-lab.cjs');
const {randomUUID}=require('node:crypto');
const projectId='demo-cy-agent-work-hub';
const uid='cy-agent-demo-dev',peer='demo-other-dev',manager='demo-manager';
async function run(){
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  for(const name of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])
    assert.match(process.env[name]||'',/^127\.0\.0\.1:\d+$/);
  admin.initializeApp({projectId});
  const db=admin.firestore(),auth=admin.auth(),root=db.doc('server_settings/ai_workspace');
  assert(!(await root.get()).exists);
  const actor=(id)=>db.doc('users/'+id);
  for(const who of [uid,peer,manager]){
    const email=who===uid?'agent-dev@example.test':who+'@example.test';
    await auth.createUser({uid:who,email});
    await actor(who).create({uid:who,email,status:'active',position:who===manager?'manager':'dev',role:who===manager?'user':'admin'});
  }
  await db.doc('settings/menus_v12').create({admin:{positionConfig:[{id:'dev',name:'DEV'},{id:'manager',name:'매니저'}]}});
  await root.create({runtime:{version:1,revision:1,mode:'on',pilotUids:[],schedulerEnabled:true},
    agentPolicy:{devPositionId:'dev',managerUids:[uid],grants:[],revision:1}});
  await seed(db);await seedReviews(db);
  const {handleWorkHub}=require('../functions/lib/aiWorkspace/workHub');
  const {handleOperations}=require('../functions/lib/aiWorkspace/operations');
  const ctx={auth:{uid,token:{}}};
  const call=(action,params={},who=uid)=>handleWorkHub({action,...params},{auth:{uid:who,token:{}}});
  const hub=root.collection('agent_work_hubs').doc(uid);
  const denied={code:'permission-denied'};
  const start=await call('list');
  assert.equal(start.items.length,33);
  assert(!start.items.some(t=>t.id==='A34')); // no synthetic document store in this project
  assert(!(await call('list',{},peer)).items.some(t=>t.id==='A33'));
  assert.equal(start.drafts.length,0);
  assert(!(await hub.get()).exists);
  await assert.rejects(call('list',{},manager),denied);
  await assert.rejects(handleWorkHub({action:'list'},{auth:{uid,token:{devPreview:true}}}),denied);
  await assert.rejects(call('open',{id:'not-a-task'}),denied);
  for(const action of ['send','submit','approve','register','delete','issue','transfer','__proto__'])
    await assert.rejects(call(action),{code:'invalid-argument'});
  await assert.rejects(call('list',{uid:peer}),{code:'invalid-argument'});
  await root.update({'agentPolicy.grants':[{positionId:'manager',version:2,features:['read','workHub','bankCheck','accountReview','worker']}]});
  const limited=await call('list',{},manager);
  assert.deepEqual(limited.items.map(i=>i.id),['A01','A02','A03','A04','A07']);
  assert.equal(limited.canKeep,false);
  await assert.rejects(call('pin',{id:'A27',pinned:true},manager),denied);
  await assert.rejects(call('open',{id:'A28'},manager),denied);
  console.log('PASS 33 actions, DEV default, explicit position, original permissions, preview and writes');
  await Promise.all(['A17','A18'].map(id=>call('pin',{id,pinned:true})));
  const pins=(await call('list')).pins;
  assert.deepEqual([...pins].sort(),['A17','A18']);
  await call('open',{id:'A01'});await call('open',{id:'A17'});await call('open',{id:'A01'});
  assert.deepEqual((await call('list')).recent,['A01','A17']);
  assert.deepEqual((await call('clear')).pins,pins);
  assert.deepEqual((await call('list')).recent,[]);
  assert.deepEqual((await call('list',{},peer)).pins,[]);
  console.log('PASS concurrent favorites, deduplication, clear and owner isolation');
  const company='p3-home',team='p3-t1',worker='p3-w',month='2026-11',site='p3-s1';
  const entries={
    A17:{tenant:'cheongyeon',partner:'가상 미르상사',asOf:'2026-11-30'},
    A18:{room:'p3-room',oldTeam:team,newTeam:'p3-t2',effective:'2026-12-01',startMonth:month,endMonth:'2026-12'},
    A19:{company,month,card:'p3-card'},
    A20:{direction:'inbound',site,product:'p3-p',date:'2026-11-30',quantity:'5',price:'1200',tradeId:'erp-'+randomUUID()},
    A21:{board:'confirmed',from:'2026-10-15',to:'2026-10-15',site,support:'p3-help',change:'remove',assignment:''},
    A22:{date:'2026-10-15',report:'p3-draft',index:'0',manDay:'1.5',price:''},
    A23:{estimate:'p3-e',base:'v1',snapshot:'current'},
    A24:{site,plan:'p3-plan',package:'rev2'},A25:{worker,team,month,mode:'all'},A26:{company,worker,month}
  };
  const find=(state,id)=>state.drafts.find(row=>row.id===id);
  const doc=db.doc('daily_reports/p3-draft');
  const before=(await doc.get()).updateTime.toMillis();
  for(const [id,values] of Object.entries(entries)){
    const stamp=id==='A22'?(await handleOperations({action:'details',kind:'dailyEdit',data:values},ctx)).version:'';
    const saved=await call('keep',{id,values,revision:null,stamp});
    const {revision}=find(saved,id);
    const resumed=await call('resume',{id,revision});
    assert.deepEqual(resumed.restored,values,id);
    if(id==='A22')assert.equal(resumed.restoredStamp,stamp);
    assert(!JSON.stringify(saved.drafts).includes('values'));
    console.log('PASS round trip '+id);
  }
  const stored=JSON.stringify((await hub.get()).data());
  assert.doesNotMatch(stored,/가상 미르상사|accountHolder|confirmation|token|approval|사진/);
  assert.equal((await doc.get()).updateTime.toMillis(),before);
  assert.equal((await db.doc('materialInbounds/'+entries.A20.tradeId).get()).exists,false);
  const list=await call('list'),id='A17',revision=find(list,id).revision,values=entries.A17;
  await assert.rejects(call('resume',{id,revision},peer),{code:'aborted'});
  for(const target of ['A10','A11','A27','A30'])await assert.rejects(call('keep',{id:target,values,revision:null}),denied);
  await assert.rejects(call('keep',{id,revision,values:{...values,receipt:'forbidden'}}),{code:'failed-precondition'});
  const pair=await Promise.allSettled(['2026-12-01','2026-12-05'].map(asOf=>call('keep',{id,revision,values:{...values,asOf}})));
  assert.equal(pair.filter(p=>p.status==='fulfilled').length,1);
  assert.equal(pair.find(p=>p.status==='rejected').reason.code,'aborted');
  await assert.rejects(call('forget',{id,revision}),{code:'aborted'});
  const newRev=find(await call('list'),id).revision;
  assert(!find(await call('forget',{id,revision:newRev}),id));
  console.log('PASS immutable sources, no sensitive fields, cross-user denial, two-window edits and stale removal');
  const current=(await hub.get()).data();
  await hub.update({drafts:current.drafts.map(d=>d.id==='A18'?{...d,expires:1}:d)});
  assert(!find(await call('list'),'A18'));
  await assert.rejects(call('resume',{id:'A18',revision:find(list,'A18').revision}),{code:'aborted'});
  await doc.update({workers:[]});
  await assert.rejects(call('resume',{id:'A22',revision:find(list,'A22').revision}));
  await actor(uid).update({companyId:'different'});
  assert.deepEqual((await call('list')).drafts,[]);
  assert.deepEqual((await hub.get()).data().drafts,[]);
  await assert.rejects(call('resume',{id:'A19',revision:find(list,'A19').revision}),{code:'aborted'});
  await actor(uid).update({position:'manager'});
  await assert.rejects(call('open',{id:'A17'}),denied);
  await root.update({'runtime.mode':'off'});
  await assert.rejects(call('list'));
  console.log('PASS expiry, changed daily report, company switch, revocation and emergency stop');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(admin.apps.length)await admin.app().delete();});
