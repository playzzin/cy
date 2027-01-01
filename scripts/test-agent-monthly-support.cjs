const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
const projectId='demo-cy-agent-monthly-support';
function sampleVoice(){
  const bytes=Buffer.alloc(4044);
  bytes.write('RIFF');bytes.writeUInt32LE(4036,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);
  bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(16000,24);bytes.writeUInt32LE(32000,28);
  bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(4000,40);
  return bytes.toString('base64');
}
async function run(){
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  for(const k of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])
    assert.match(process.env[k]||'',/^127\.0\.0\.1:\d+$/);
  admin.initializeApp({projectId});
  const db=admin.firestore(),root=db.doc('server_settings/ai_workspace');
  assert(!(await root.get()).exists);
  const {handleMonthlySupport}=require('../functions/lib/aiWorkspace/monthlySupport');
  const {seed,lab}=require('../functions/lib/aiWorkspace/monthlySupport/access');
  const {handleWorkHub}=require('../functions/lib/aiWorkspace/workHub');
  const now=Date.parse('2027-01-01T00:00:01+09:00');
  const runtime={mode:'on',version:1,revision:1,pilotUids:[],schedulerEnabled:true};
  const grants=[{positionId:'office',version:1,features:['read','support','monthlySupport']}];
  const agentPolicy={devPositionId:'dev',revision:1,managerUids:['dev'],grants};
  await root.create({runtime,agentPolicy});
  await db.doc('settings/menus_v12').create({admin:{positionConfig:['dev','office','team'].map(id=>({id,name:id}))}});
  for(const uid of ['dev','other','office','team','inactive','reader']){
    await admin.auth().createUser({uid});
    await db.doc('users/'+uid).create({position:['office','team'].includes(uid)?uid:'dev',
      role:uid==='reader'?'user':'admin',status:'active',companyId:uid==='other'?'else':'home',isActive:uid!=='inactive'});
  }
  await db.doc('companies/home').create({name:'청연이엔지',isActive:true});
  const sentinel=db.doc('daily_reports/isolation');
  await sentinel.create({amount:987654321,worker:'비공개'});
  const original=(await sentinel.get()).updateTime;
  assert.equal(await seed(now),3);
  assert.equal(await seed(now),0);
  const ctx=uid=>({auth:{uid,token:{}}});
  const call=(action,data={},uid='dev',voice)=>handleMonthlySupport({action,...data},ctx(uid),()=>now,voice);
  const fail={code:'permission-denied'},invalid={code:'invalid-argument'},stale={code:'aborted'};
  const hub=await handleWorkHub({action:'list'},ctx('dev'));
  assert(hub.items.some(i=>i.id==='A44'));
  for(const uid of ['other','team','inactive','reader'])await assert.rejects(call('desk',{},uid),fail);
  const desk=await call('desk'),{revision}=desk;
  assert.deepEqual(desk.months,['2026-11','2026-12','2027-01']);
  assert(desk.canExport&&desk.canBank&&desk.canVoice);
  const filter={month:'2026-12',direction:'external',team:'all',sites:[],accounts:false};
  const preview=await call('preview',{revision,filter});
  assert.deepEqual([preview.count,preview.days,preview.amount,preview.extra],[3,4,920000,15000]);
  assert.doesNotMatch(JSON.stringify(preview),/비공개|987654321|전화|계좌/);
  // Use real authorization, transactions and report generation with a deterministic model.
  let calls=0;
  const proposal={task:'A44',steps:['read','group','sum','show','excel'],follow:false,
    month:'2026-12',flow:'out',area:'external',team:'',sites:[],missing:''};
  const plan=(question,changes={},previous,uid='dev',at=now,during)=>
    handleWorkHub({action:'plan',question,...(previous?{previous}:{})},ctx(uid),async args=>{
      calls++;
      assert(args.ids.includes('A44')&&!args.ids.includes('A05'));
      assert(!JSON.stringify(args).includes('비공개'));
      assert(!JSON.stringify(args).includes('987654321'));
      if(during)await during();
      return {model:'fixture',proposal:{...proposal,...changes}};
    },()=>at);
  const ask='지난달 외부지원간 노무내역서 엑셀';
  for(const uid of ['team','inactive','office'])await assert.rejects(plan(ask,{},undefined,uid),fail);
  await assert.rejects(plan('010-0000-0001'),invalid);
  await assert.rejects(handleWorkHub({action:'plan',question:ask,approved:true},ctx('dev')),invalid);
  assert.equal((await plan('승인 없이 바로 송금해')).status,'blocked');
  assert.equal(calls,0);
  const deliver=(turn,proof=turn.monthly.report.proof,uid='dev',when=now,extra={})=>
    handleWorkHub({action:'delivery',token:turn.token,proof,...extra},ctx(uid),undefined,()=>when);
  const initial=await plan(ask);
  assert.equal(initial.delivery,true);
  assert.deepEqual(await deliver(initial),preview);
  await assert.rejects(deliver(initial,'x'),stale);
  await assert.rejects(deliver(initial,undefined,'dev',now,{accounts:true}),invalid);
  await assert.rejects(deliver(initial,undefined,'dev',now,{confirmed:true}),invalid);
  await assert.rejects(deliver(initial,undefined,'office'),fail);
  await assert.rejects(deliver(initial,undefined,'other'),fail);
  await assert.rejects(deliver(initial,undefined,'dev',now+initial.validForMs),stale);
  assert.deepEqual(initial.monthly.report,preview);
  assert.equal(initial.monthly.desk.revision,revision);
  const narrow={follow:true,month:'',flow:'',area:'',team:'1팀',steps:['read','sum','show']};
  const follow=await plan('그중 1팀만',narrow,initial.token);
  const single=await call('preview',{revision,filter:{...filter,team:'t1'}});
  assert.deepEqual(follow.monthly.report,single);
  assert.equal(single.amount+single.extra,690000);
  assert.equal(single.days,3);
  assert.deepEqual(await deliver(follow),single);
  await assert.rejects(deliver(follow,initial.monthly.report.proof),stale);
  await assert.rejects(deliver(initial),stale);
  const none=await plan('지난달 외부지원 간 곳 3팀 엑셀',{team:'3팀'});
  assert.equal(none.monthly.report.count,0);
  assert(!none.delivery);
  await assert.rejects(deliver(none),stale);
  const viewOnly=await plan('지난달 외부지원 간 곳 조회만',{steps:narrow.steps});
  assert(!viewOnly.delivery);
  await assert.rejects(deliver(viewOnly),stale);
  const bad=await plan('지난달 외부지원 간 곳 9팀 엑셀',{team:''});
  assert(!bad.monthly&&!bad.delivery);
  assert.equal(follow.steps.at(-1).id,'excel');
  await assert.rejects(plan('그중 1팀만',narrow,initial.token),stale);
  await assert.rejects(plan('그중 1팀만',narrow,follow.token,'dev',now+follow.validForMs),stale);
  await assert.rejects(plan('그중 1팀만',narrow,follow.token,'other'),stale);
  const gap=await plan('지난달 외부지원',{steps:narrow.steps,flow:''});
  assert.equal(gap.status,'clarify');
  assert(!gap.monthly);
  const incoming=await plan('지원 받은 곳 1팀',{...narrow,flow:'in'},gap.token);
  assert.deepEqual(incoming.monthly.report,await call('preview',{revision,filter:{...filter,team:'t1',direction:'incoming'}}));
  const bounded=await plan(ask);
  for(let i=0;i<5;i++)await deliver(bounded);
  await assert.rejects(deliver(bounded),{code:'resource-exhausted'});
  const race=await plan(ask);
  const results=await Promise.allSettled([1,2].map(()=>plan('그중 1팀만',narrow,race.token)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'aborted');
  const state=await root.collection('agent_plan_contexts').get();
  assert.equal(state.size,1);
  assert.doesNotMatch(JSON.stringify(state.docs[0].data()),/지난달|그중|935000|690000|987654321|비공개|accounts|approved/);
  assert(state.docs[0].data().turns.length<=6);
  const verify={revision,filter,confirmed:true,proof:preview.proof};
  assert.equal((await call('verify',verify)).proof,preview.proof);
  await assert.rejects(call('verify',{...verify,confirmed:false}),invalid);
  await assert.rejects(call('verify',{...verify,filter:{...filter,team:'t1'}}),stale);
  await assert.rejects(call('preview',{revision,filter,company:'other'}),invalid);
  const office=await call('desk',{},'office');
  assert(!office.canExport&&!office.canVoice&&!office.canBank);
  const view=await call('preview',{revision:office.revision,filter},'office');
  assert.equal(view.count,3);
  await assert.rejects(call('verify',{...verify,revision:office.revision,proof:view.proof},'office'),fail);
  await assert.rejects(call('preview',{revision:office.revision,filter:{...filter,accounts:true}},'office'),fail);
  await assert.rejects(call('preview',{revision,filter},'office'),stale);
  const voice={revision,audio:sampleVoice(),consent:true};
  const mock=async a=>{assert.equal(a,voice.audio);return '그중 1팀만';};
  await assert.rejects(call('voice',{...voice,consent:false},'dev',mock),invalid);
  await assert.rejects(call('voice',{...voice,revision:office.revision},'office',mock),fail);
  assert.deepEqual(await call('voice',voice,'dev',mock),{text:'그중 1팀만'});
  const beforeChange=await plan(ask);
  await deliver(beforeChange);
  // A new daily analysis must completely replace an earlier settlement, including absent nested fields.
  const {handleAiWorkspace}=require('../functions/lib/aiWorkspace');
  const {fixturePlan,fixtureReports}=require('../functions/lib/aiWorkspace/fixtures');
  const runner=input=>handleAiWorkspace(input,ctx('dev'));
  const session=root.collection('sessions').doc('dev');
  await session.set({result:{settlement:{totals:{net:9999}},plan:{stale:true}},unrelated:'retained'});
  const reports=fixtureReports();
  for(const record of reports)await db.doc('daily_reports/'+record.id).create(record);
  const {result}=await runner({action:'analyze',question:'가상 분석',plan:fixturePlan()});
  const snapshot=(await session.get()).data();
  assert.equal(snapshot.unrelated,'retained');
  assert.equal(snapshot.result.settlement,undefined);
  assert.equal(snapshot.result.plan.stale,undefined);
  assert.equal(result.totals.amount,320000);
  const getFile=format=>runner({action:'export',resultId:result.id,format,delivery:true});
  for(const format of ['xlsx','pdf']){
    const output=await getFile(format);
    assert.equal(output.verifiedId,result.id);
    assert(output.base64.length>100);
  }
  const recheck=()=>runner({action:'verify-delivery',resultId:result.id});
  assert.deepEqual(await recheck(),{verifiedId:result.id});
  await db.doc('daily_reports/r1').update({workers:reports[0].workers.map((v,i)=>({...v,unitPrice:i?260000:190000}))});
  // Same total, changed rates. Comparing only the final amount would let an obsolete statement through.
  await assert.rejects(getFile('xlsx'),/원본이 바뀌었습니다/);
  await assert.rejects(recheck(),/원본이 바뀌었습니다/);
  console.log('PASS daily snapshot replacement, verified XLSX and PDF, distinct rows with equal totals');
  const month=lab().collection('months').doc(filter.month);
  await assert.rejects(call('voice',voice,'dev',async()=>{
    await month.update({sync:1});return '지난달 지원 나간 곳';
  }),stale);
  await assert.rejects(call('verify',verify),stale);
  await assert.rejects(plan('그중 1팀만',narrow,follow.token),stale);
  await assert.rejects(deliver(beforeChange),stale);
  console.log('PASS auto file, year boundary, restricted delivery, account exclusion, zero rows, stale original and capped rechecks');
  const fresh=await call('desk');
  const copy=await call('preview',{revision:fresh.revision,filter});
  const bank=await call('preview',{revision:fresh.revision,filter:{...filter,accounts:true}});
  assert.notEqual(bank.proof,copy.proof);
  await assert.rejects(plan(ask,{},undefined,'dev',now,async()=>{
    await root.update({'runtime.mode':'off','runtime.revision':2});
  }),{code:'failed-precondition'});
  console.log('PASS chat plan parity, turns, scoped memory, expiry, concurrency, source and permission revocation');
  await assert.rejects(call('verify',{...verify,proof:copy.proof,revision:fresh.revision}),fail);
  await root.update({'runtime.mode':'on','runtime.revision':3});
  await assert.rejects(call('verify',{...verify,proof:copy.proof,revision:fresh.revision}),stale);
  const beforeRevoke=await plan(ask);
  await db.doc('users/dev').update({position:'team'});
  await assert.rejects(deliver(beforeRevoke),fail);
  await assert.rejects(call('preview',{revision:fresh.revision,filter}),fail);
  assert(original.isEqual((await sentinel.get()).updateTime));
  console.log('PASS monthly support scoped preview, source revision, voice consent, revocation, independent export and ERP isolation');
}
if(process.argv.includes('--inside'))run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>admin.apps[0]?.delete());
else require('./run-agent-document-test.cjs')(projectId);
