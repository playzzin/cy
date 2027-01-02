const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
const projectId='demo-cy-agent-statement-memo';
async function run(){
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  for(const k of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST','FIREBASE_STORAGE_EMULATOR_HOST'])
    assert.match(process.env[k]||'',/^127\.0\.0\.1:\d+$/);
  admin.initializeApp({projectId});
  const db=admin.firestore(),root=db.doc('server_settings/ai_workspace');
  assert(!(await root.get()).exists);
  const {handleStatementMemo}=require('../functions/lib/aiWorkspace/statementMemo');
  const {lab}=require('../functions/lib/aiWorkspace/statementMemo/store');
  const {seedMemos}=require('../functions/lib/aiWorkspace/statementMemo/fixtures');
  const {handleWorkHub}=require('../functions/lib/aiWorkspace/workHub');
  const features=['read','memo','save','statementMemo','workHub'];
  const runtime={mode:'on',version:1,revision:1,pilotUids:[],schedulerEnabled:true};
  const agentPolicy={devPositionId:'dev',revision:1,managerUids:['dev'],grants:[{positionId:'office',version:1,features}]};
  await root.create({runtime,agentPolicy});
  await db.doc('settings/menus_v12').create({admin:{positionConfig:['dev','office','team'].map(id=>({id,name:id}))}});
  for(const uid of ['dev','other','peer','office','team','inactive','stranger']){
    await admin.auth().createUser({uid});
    const position=uid==='office'||uid==='team'?uid:'dev';
    await db.doc('users/'+uid).create({position,...(uid==='office'?{systemRole:'ceo'}:{}),role:uid==='stranger'?'팀장':'admin',status:'active',
      companyId:uid==='other'?'out':'home',isActive:uid!=='inactive'});
  }
  await db.doc('companies/home').create({name:'청연이엔지',isActive:true});
  for(const [id,name] of [['t1','1팀'],['t2','2팀'],['p4-team','가상 파도팀'],['private','타사 비밀']])
    await db.doc('teams/'+id).create({name,companyId:id==='private'?'out':'home'});
  assert((await seedMemos())>0);
  assert.equal(await seedMemos(),0);
  const fail={code:'permission-denied'},invalid={code:'invalid-argument'},stale={code:'failed-precondition'};
  const ctx=uid=>({auth:{uid,token:{}}});
  let now=Date.parse('2027-01-01T07:58:00+09:00');
  const call=(action,body={},uid='dev',rank)=>handleStatementMemo({action,...body},ctx(uid),()=>now,rank);
  const sandbox=lab();
  const base={month:'2026-12',teamKey:'SM-T1'};
  const path='daily_advance_statement_memos/2026-12/teams/SM-T1';
  const doc=p=>db.doc(sandbox.path+'/'+p);
  const main=doc(path);
  const unrelated=[doc(path+'/workers/SM-W1'),doc(path.replace('12','11')),doc(path.replace('T1','T2')),
    doc('system_configs/team_settlement_2026-12__SM-T1'),doc('daily_advance_statement_memos/2027-01/teams/SM-T1/workers/SM-W1'),db.doc(path)];
  await db.doc(path).create({memo:'다른 원본'});
  const versions=async()=>(await db.getAll(...unrelated)).map(d=>[d.ref.path,d.updateTime.toDate().toISOString(),d.data()]);
  const untouched=await versions();
  const read=(target=base,uid)=>call('read',target,uid);
  const preview=(s,addition,uid)=>call('preview',{month:s.month,teamKey:s.teamKey,scope:s.scope,expected:s.value,addition},uid);
  const approve=(s,p,uid,overrides)=>call('confirm',{id:p.id,month:p.month,teamKey:p.teamKey,memo:p.memo,expected:s.value,confirmed:true,...overrides},uid);
  const restore=(p)=>call('restore',{id:p.id,confirmed:true});
  for(const uid of ['team','inactive','stranger','other'])await assert.rejects(call('list',{},uid),fail);
  await assert.rejects(handleStatementMemo({action:'list'},{auth:{uid:'dev',token:{devPreview:true}}}),fail);
  const hub=await handleWorkHub({action:'list'},ctx('dev'));
  assert(hub.items.some(i=>i.id==='A42')&&hub.items.some(i=>i.id==='A14'));
  assert.equal((await handleWorkHub({action:'suggest',question:'대납출력부 청구메모에 "가상 자료" 추가해줘'},ctx('dev'))).id,'A42');
  assert.equal((await handleWorkHub({action:'suggest',question:'대납출력부 청구메모 수정'},ctx('dev'))).id,'A14');
  const desk=await call('list');
  assert.equal(desk.teams.length,3);assert.equal(desk.months.length,3);
  for(const extra of [{workerId:'SM-W1'},{teamKey:'SM-T1/workers/SM-W1'},{month:'2026-01'},{teamKey:'private'}])
    await assert.rejects(read({...base,...extra}),invalid);
  for(const action of ['replace','save','delete','__proto__'])await assert.rejects(call(action),invalid);
  const start=await read();
  const original=start.value.memo;
  const cancel=await preview(start,'미반영');
  await assert.rejects(approve(start,cancel,'peer'),fail);
  for(const patch of [{confirmed:false},{month:'2026-11'},{teamKey:'SM-T2'},{workerId:'SM-W1'},{memo:'덮어쓰기'},
    {expected:{status:'missing'}}])await assert.rejects(approve(start,cancel,'dev',patch),invalid);
  await call('cancel',{id:cancel.id});await assert.rejects(approve(start,cancel),stale);
  const expired=await preview(start,'만료');now+=600000;await assert.rejects(approve(start,expired),stale);
  assert.equal((await main.get()).get('memo'),original);
  await assert.rejects(preview(start,'식대 증빙은 월말에 함께 확인'),{code:'already-exists'});
  await assert.rejects(preview(start,'예'.repeat(3000)),{code:'out-of-range'});
  const second=await read();
  const [a,b]=await Promise.all([preview(start,'가상 증빙 A'),preview(second,'가상 증빙 B')]);
  const hints=await call('guide',{id:a.id},'dev',async keys=>{
    assert.deepEqual(keys,['scope','original','addition']);return keys.reverse();
  });
  assert.equal(hints[0].code,'addition');
  await assert.rejects(call('guide',{id:a.id},'dev',async()=>['approve']),{code:'unavailable'});
  const race=await Promise.all([approve(start,a),approve(second,b)]);
  const saved=race.find(r=>r.kind==='receipt');
  const conflict=race.find(r=>r.kind==='conflict');
  assert(saved.verified&&!saved.reused);assert(conflict);
  const winner=saved.id===a.id?a:b,loser=saved.id===a.id?b:a;
  assert.equal(conflict.latest.value.memo,winner.memo);
  assert.equal((await approve(start,winner)).reused,true);
  assert.equal((await preview(start,'가상 추가 C')).kind,'conflict');
  const next=await preview(conflict.latest,loser.memo.split('\n').at(-1));
  const both=await approve(conflict.latest,next);
  assert(both.verified);
  assert.equal(both.latest.value.memo,winner.memo+'\n'+loser.memo.split('\n').at(-1));
  assert.equal(both.latest.history.length,2);
  assert.equal((await call('receipt',{id:winner.id})).verified,false);
  await assert.rejects(restore(winner),{code:'aborted'});
  assert((await restore(next)).restored);
  assert((await restore(next)).restored);
  assert.equal((await read()).value.memo,winner.memo);
  await assert.rejects(restore(winner),{code:'aborted'});
  const tickets=await sandbox.collection('requests').get();
  for(const t of tickets.docs)assert.doesNotMatch(JSON.stringify(t.data()),/가상 증빙|식대 증빙|미반영/);
  console.log('PASS two concurrent writes, non-destructive comparison, reapproval, retry, latest-only restore and memo-free traces');
  for(const target of [{...base,month:'2027-01'},{...base,teamKey:'SM-T3'}]){
    const s=await read(target);
    assert.equal(s.value.status,target.month==='2027-01'?'missing':'empty');
    const p=await preview(s,'첫 줄');
    const r=await approve(s,p);
    assert(r.verified&&r.latest.value.memo==='첫 줄');
    assert((await restore(p)).restored);assert.equal((await read(target)).value.status,'empty');
  }
  const fresh=await read();
  const changed=await preview(fresh,'가상 추가 D');
  await assert.rejects(call('guide',{id:changed.id},'dev',async keys=>{
    await main.update({updatedAt:admin.firestore.FieldValue.serverTimestamp()});return keys;
  }),{code:'aborted'});
  assert.equal((await approve(fresh,changed)).kind,'conflict');
  const damaged=doc('daily_advance_statement_memos/2027-01/teams/SM-T3');
  await damaged.create({memo:123});await assert.rejects(read({month:'2027-01',teamKey:'SM-T3'}),stale);
  const officeBase=await read(base,'office'),devBase=await read();
  const office=await preview(officeBase,'검토','office'),dev=await preview(devBase,'검토');
  await root.update({'agentPolicy.grants':[],'agentPolicy.revision':2});
  await assert.rejects(approve(officeBase,office,'office'),fail);await assert.rejects(approve(devBase,dev),fail);
  const active=await read(),stopped=await preview(active,'중지');
  await root.update({'runtime.mode':'off','runtime.revision':2});
  await assert.rejects(approve(active,stopped),fail);
  assert.deepEqual(await versions(),untouched);
  assert.equal((await main.get()).get('memo'),winner.memo);
  console.log('PASS blank/missing/corrupt notes, skipped other team, month, worker and settlement, policy changes and runtime stop');
}
if(!process.argv.includes('--inside'))require('./run-agent-document-test.cjs')(projectId);
else run().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1);});
