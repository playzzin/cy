// Compile functions first. No cloud project or real model required.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {localOnly,seed}=require('./seed-agent-operations-lab.cjs');
const admin=require('../functions/node_modules/firebase-admin');
async function verify(){
  const db=await localOnly(admin);
  await seed(db);
  const {handleOperations}=require('../functions/lib/aiWorkspace/operations');
  const call=(kind,data,action='check',args={},role='dev')=>handleOperations({kind,action,data,...args},{auth:{uid:'cy-agent-demo-'+role,token:{}}});
  const denials=['leader','manager'];
  for(const role of denials) await assert.rejects(call('wageSource',{},'options',{},role),{code:'permission-denied'});
  const site='p3-s1',company='p3-home',date='2026-10-15',month='2026-11',worker='p3-w',team='p3-t1';
  const before=async()=>Promise.all(['accommodation_billing_documents/p3-bill-12','schedule_confirmation_boards/p3-calendar',
    'daily_reports/p3-draft','estimates/p3-e','freelancerPayments/p3-manual','monthly_payroll_settlements/p3-11'].map(async path=>(await db.doc(path).get()).updateTime.toMillis()));
  const initial=await before();
  const base={tenant:'cheongyeon',partner:'가상 미르상사',asOf:'2026-11-30'};
  const a=await call('receivable',base);
  assert.equal(a.entries.length,4);
  assert.equal((await call('receivable',{...base,tenant:'dawon'})).entries[0].totalAmount,300000);
  assert.equal((await call('receivable',{...base,asOf:'2026-11-05'})).entries.length,1);
  console.log('A17 tenant and cutoff isolation');
  const room={room:'p3-room',oldTeam:team,newTeam:'p3-t2',effective:'2026-12-01',startMonth:month,endMonth:'2026-12'};
  const b=await call('lodging',room);
  assert.equal(b.rows.length,6);
  assert.equal(b.metrics[0][1],'3건 · 885,390원');
  assert.equal(b.rows.filter(r=>r[0]===month&&r[5]==='변경 예정').length,0);
  assert.equal((await call('lodging',{...room,effective:'2026-12-15'})).metrics[0][1],'0건 · 0원');
  await assert.rejects(call('lodging',room,'approve'),{code:'failed-precondition'});
  const c=await call('cardCheck',{company,month,card:'p3-card'});
  assert.deepEqual(c.metrics.map(m=>m[1]),['55,000원','50,000원','5,000원','1건']);
  console.log('A18-19 lodging boundary, unrelated room and card reversal');
  const trade={site,tradeId:'test-'+randomUUID(),product:'p3-p',direction:'inbound',price:1000,quantity:3,date};
  const approve=(data,token)=>call('material',data,'approve',{confirmed:true,token});
  await assert.rejects(approve(trade,'fake'),{code:'aborted'});
  const stale={...trade,tradeId:'test-'+randomUUID()};
  const old=await call('material',stale);
  const preview=await call('material',trade);
  assert(!(await db.doc('materialInbounds/'+trade.tradeId).get()).exists);
  await assert.rejects(approve({...trade,quantity:5},preview.receipt),{code:'aborted'});
  const saved=await Promise.all([approve(trade,preview.receipt),approve(trade,preview.receipt)]);
  assert(saved.every(r=>r.saved&&r.metrics[2][1]===preview.metrics[2][1]));
  await assert.rejects(approve(stale,old.receipt),{code:'aborted'});
  await assert.rejects(approve({...trade,direction:'outbound'},preview.receipt),{code:'already-exists'});
  const outbound={...trade,direction:'outbound',tradeId:'test-'+randomUUID()};
  const out=await call('material',outbound);
  assert.equal((await approve(outbound,out.receipt)).metrics[2][1],preview.metrics[0][1]);
  await assert.rejects(call('material',{...stale,direction:'outbound',quantity:10000000}),{code:'failed-precondition'});
  console.log('A20 simultaneous approvals once, stale stock, altered request, inbound/outbound');
  const schedule={site,support:'p3-help',change:'remove',board:'confirmed',from:date,to:date};
  for(const board of ['confirmed','planned']){
    const d=await call('dispatch',{...schedule,board});
    assert.deepEqual(d.metrics.map(m=>m[1]),['1건','1건','0건']);
    assert.equal(d.rows[1][3],d.rows[1][4]);
  }
  const daily={report:'p3-draft',index:0,manDay:1.5,date};
  const {version}=await call('dailyEdit',daily,'details');
  await assert.rejects(call('dailyEdit',{...daily,version:'old'}),{code:'aborted'});
  await assert.rejects(call('dailyEdit',{...daily,report:'p3-confirmed'},'details'),{code:'failed-precondition'});
  assert.equal((await call('dailyEdit',{...daily,version})).metrics[1][1],'300,000원');
  console.log('A21-22 other site unchanged, stale and confirmed reports rejected');
  const e={estimate:'p3-e'};
  const current=await call('estimateDiff',{...e,snapshot:'current'}), first=await call('estimateDiff',{...e,snapshot:'v1'});
  assert.equal(current.total-first.total,5500);
  const plan={plan:'p3-plan',site};
  for(const pkg of ['rev1','rev2']){
    const pr=await call('planReview',{...plan,package:pkg});
    assert.equal(pr.rows.length,1);
    assert.equal(pr.rows[0][3].includes('진입로'),pkg==='rev2');
  }
  console.log('A23-24 estimate totals and review package isolation');
  for(const [m,value] of [['08','미신고'],['10','미신고'],['11','신고'],['12','퇴사']]){
    const r=await call('declaration',{worker,team,month:'2026-'+m,mode:'all'});
    assert.equal(r.metrics[0][1],value);
    if(m==='10')assert.equal(r.metrics[1][1],'0원');
    if(m==='11')assert.equal(r.metrics[1][1],'1,500,000원');
  }
  assert.equal((await call('wageSource',{worker,company,month})).metrics[2][1],'100,000원');
  const missing=await call('wageSource',{worker,company,month:'2026-09'});
  assert.equal(missing.rows[0][5],'자료 없음');
  assert.equal(missing.metrics[2][1],'자료 없음');
  for(const kind of Object.keys(require('../functions/lib/aiWorkspace/operations/routing').operations)){
    assert(Object.keys(await call(kind,{date,tenant:base.tenant},'options')).length);
  }
  assert.deepEqual(await before(),initial);
  console.log('A25-26 manual zero, retirement month, missing deductions, renamed worker. Read-only sources unchanged.');
}
verify().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(admin.apps.length)await admin.app().delete()});
