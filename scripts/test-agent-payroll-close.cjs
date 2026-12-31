const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
const projectId='demo-cy-agent-payroll-close';
async function run(){
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  for(const k of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST','FIREBASE_STORAGE_EMULATOR_HOST'])
    assert.match(process.env[k]||'',/^127\.0\.0\.1:\d+$/);
  admin.initializeApp({projectId});
  const db=admin.firestore(),root=db.doc('server_settings/ai_workspace');
  assert(!(await root.get()).exists);
  const {handlePayrollClose}=require('../functions/lib/aiWorkspace/payrollClose');
  const {bucket}=require('../functions/lib/aiWorkspace/payrollClose/store');
  const {seedPayrollClose,sampleMonth:month}=require('../functions/lib/aiWorkspace/payrollClose/fixtures');
  const {handleWorkHub}=require('../functions/lib/aiWorkspace/workHub');
  const features=['read','wageSource','declaration','payrollClose','workHub'];
  const runtime={mode:'on',version:1,revision:1,pilotUids:[],schedulerEnabled:true};
  const agentPolicy={devPositionId:'dev',revision:1,managerUids:['dev'],grants:[{positionId:'office',version:1,features}]};
  await root.create({runtime,agentPolicy});
  await db.doc('settings/menus_v12').create({admin:{positionConfig:['dev','office','team'].map(id=>({id,name:id}))}});
  for(const uid of ['dev','other','peer','office','team','inactive','stranger']){
    await admin.auth().createUser({uid});
    const position=uid==='office'||uid==='team'?uid:'dev';
    await db.doc('users/'+uid).create({position,role:uid==='stranger'?'팀장':'admin',status:'active',
      companyId:uid==='other'?'out':'home',isActive:uid!=='inactive'});
  }
  await db.doc('companies/home').create({name:'청연이엔지',isActive:true});
  for(const [id,name] of [['t1','1팀'],['t2','2팀'],['p4-team','가상 파도팀'],['private','타사 비밀']])
    await db.doc('teams/'+id).create({name,companyId:id==='private'?'out':'home'});
  assert((await seedPayrollClose())>0);
  assert.equal(await seedPayrollClose(),0);
  const fail={code:'permission-denied'},invalid={code:'invalid-argument'},stale={code:'failed-precondition'};
  const ctx=uid=>({auth:{uid,token:{}}});
  let now=Date.parse('2027-01-01T07:58:00+09:00');
  const call=(action,body={},uid='dev',rank)=>handlePayrollClose({action,...body},ctx(uid),()=>now,rank);
  const preview=(teamId='all',uid='dev')=>call('preview',{month,teamId},uid);
  for(const uid of ['other','team','inactive','stranger'])await assert.rejects(call('list',{},uid),fail);
  await assert.rejects(handlePayrollClose({action:'list'},{auth:{uid:'dev',token:{devPreview:true}}}),fail);
  for(const action of ['approve','transfer','close','update','delete','__proto__'])await assert.rejects(call(action),invalid);
  await assert.rejects(call('list',{uid:'peer'}),invalid);
  await assert.rejects(preview('private'),invalid);
  const hub=await handleWorkHub({action:'list'},ctx('dev'));
  assert(hub.items.some(i=>i.id==='A39'));
  assert.deepEqual(await call('parse',{question:'지난달 1팀 급여 마감 도와줘'}),{teamId:'t1',month});
  const stores=['daily_reports','workers','advance_payments','freelancerPayments','monthly_payroll_settlements'].map(k=>db.collection(k));
  stores.push(bucket('documents'));
  const originals=async()=>Promise.all(stores.map(async k=>(await k.get()).docs.map(d=>[d.id,d.updateTime.toMillis()])));
  const {labName:practice}=require('../functions/lib/aiWorkspace/payrollClose/store');
  const daily=stores[0],original=(await daily.doc('PC-D7-PC-W01').get()).data();
  for(const [k,extras] of Object.entries({draft:{status:'draft'},foreign:{companyId:'out'},removed:{deletedAt:'2027-01-01'},
      disabled:{isActive:false},otherMonth:{date:'2026-11-07'},unmarked:{practice:''}}))await daily.doc(k).create({...original,...extras});
  await stores[3].doc('inactive-manual').create({practice,companyId:'home',freelancerId:'PC-W01',teamId:'t1',
    year:2026,month:12,amount:0,isManualTaxOverride:false});
  const before=await originals();
  const {view,proof}=await preview();
  const codes=['advance','days','deduction','filing','price','proxy'];
  assert.deepEqual(view.findings.map(f=>f.code).sort(),codes);
  assert.equal(view.people,8);assert.equal(view.affected,6);assert.equal(view.held,0);
  assert.equal((await preview('t1')).view.findings.length,3);
  assert.equal((await preview('t2')).view.findings.length,3);
  assert.equal((await preview('p4-team')).view.findings.length,0);
  assert.equal((await call('preview',{month:'2026-10',teamId:'all'})).view.people,0);
  const detail={proof,issueId:view.findings[0].id};
  for(const item of view.findings){
    const row=await call('source',{proof,issueId:item.id});
    assert(row.lines.length>=2&&row.lines.every(l=>l.ref));
    assert(!JSON.stringify([view,row]).match(/never-send|signatureUrl|bankAccount|accountNumber|phone|타사 비밀/));
  }
  await assert.rejects(call('source',{...detail,path:'workers/PC-W01'}),invalid);
  await assert.rejects(call('source',{...detail,issueId:'no'}),invalid);
  await assert.rejects(call('source',detail,'peer'),stale);
  const guide=await call('guide',{proof},'dev',async keys=>{assert.deepEqual([...keys].sort(),codes);return keys.reverse();});
  assert.equal(guide.length,6);
  await assert.rejects(call('guide',{proof},'dev',async keys=>keys.map(()=>keys[0])),{code:'unavailable'});
  const record={proof,confirmed:true};
  await assert.rejects(call('save',{proof}),invalid);
  const office=await preview('all','office');
  await assert.rejects(call('save',{...record,proof:office.proof},'office'),fail);
  const saved=await Promise.all([call('save',record),call('save',record)]);
  assert.equal(saved[0].id,saved[1].id);
  assert.equal(saved.filter(x=>x.existing).length,1);
  assert.equal((await call('list')).recent.length,1);
  const ref={id:saved[0].id};
  assert.equal((await call('inspect',ref)).changed,false);
  await assert.rejects(call('inspect',ref,'peer'),fail);
  assert(!JSON.stringify((await bucket('reviews').doc(ref.id).get()).data()).match(/PC-W|가상|findings|amount/));
  assert.deepEqual(await originals(),before);
  console.log('PASS 8 workers, 6 categories, original references, team/month/tenant isolation, idempotent review, unchanged source docs');
  now+=600000;await assert.rejects(call('source',detail),stale);await assert.rejects(call('save',record),stale);
  const live=await preview();
  await assert.rejects(call('guide',{proof:live.proof},'dev',async keys=>{
    await daily.doc('PC-D8-PC-W01').update({workers:original.workers});return keys;
  }),stale);
  await assert.rejects(call('source',{...detail,proof:live.proof}),stale);
  await assert.rejects(call('save',{proof:live.proof,confirmed:true}),stale);
  const updated=await call('inspect',ref);assert(updated.changed);assert.equal(updated.view.findings.length,5);
  const scoped=await preview('t1');
  await daily.doc('PC-D7-PC-W06').update({status:'draft'});
  assert((await call('source',{proof:scoped.proof,issueId:scoped.view.findings[0].id})).lines.length);
  const missing=await preview('t2');
  assert.equal(missing.view.findings.length,4);
  await daily.doc('PC-D7-PC-W06').update({status:'confirmed'});
  await stores[2].doc('PC-A-PC-W08').update({deletedAt:'2027-01-01'});
  const omitted=await preview('p4-team');
  assert.equal(omitted.view.held,1);assert.equal(omitted.view.findings[0].code,'advance');
  const q={proof:(await preview()).proof};
  await assert.rejects(call('guide',q,'dev',async keys=>{
    await root.update({'runtime.mode':'off','runtime.revision':2});return keys;
  }),fail);
  await assert.rejects(call('source',detail),fail);
  await root.update({'runtime.mode':'on','runtime.revision':3,'agentPolicy.grants':[],'agentPolicy.revision':2});
  await assert.rejects(call('list',{},'office'),fail);
  await admin.auth().updateUser('dev',{disabled:true});await assert.rejects(call('list'),fail);
  console.log('PASS expiry, two-tab stale data, source changes during ranking, runtime halt, grant and account revocation');
}
if(!process.argv.includes('--inside'))require('./run-agent-document-test.cjs')(projectId);
else run().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1);});
