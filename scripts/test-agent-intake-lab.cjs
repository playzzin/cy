// Exercises Firestore transactions without sending any document to a model.
// Always launch with a separate, empty Auth + Firestore + Storage emulator set.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const admin = require('../functions/node_modules/firebase-admin');
const projectId = 'demo-cy-agent-intake';

async function run() {
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST','FIREBASE_STORAGE_EMULATOR_HOST'])
    assert.match(process.env[key] || '',/^127\.0\.0\.1:\d+$/);
  admin.initializeApp({ projectId, storageBucket: projectId + '.appspot.com' });
  try {
    assert.equal((await admin.auth().listUsers(1)).users.length,0);
    await require('./seed-agent-lab.cjs').seed(admin);
    const { scopeOf }=require('../functions/lib/aiWorkspace/intakeCheck');
    const { handleIntake } = require('../functions/lib/aiWorkspace/intake');
    const { currentAgent } = require('../functions/lib/aiWorkspace/positionPolicy');
    const { handleTeamExpenseRequest } = require('../functions/lib/teamExpenseRequests');
    const { digest } = require('../functions/lib/aiWorkspace/intakeFields');
    const db = admin.firestore();
    const uid = 'cy-agent-demo-dev';
    const ctx = { auth: { uid, token: {} } };
    const users = await admin.auth().listUsers(1000);
    assert(!users.pageToken && users.users.every(u => /^cy-agent-demo-(dev|manager|leader)$/.test(u.uid) ||
        (u.uid === 'cy-agent-demo-reviewer' && u.email === 'agent-reviewer@example.test')));
    const { actor, runtime, profile } = await currentAgent(ctx);
    assert(actor.dev);
    const reference = db.doc('server_settings/ai_workspace');
    const random = () => randomBytes(16).toString('hex');
    const disabled = {code:'permission-denied'};
    for (const kind of ['receipt','worker']) {
      const file = { contentType: 'application/pdf', base64: Buffer.from('%PDF-1.4\n% Synthetic fixture ' + random() + '\n%%EOF').toString('base64') };
      const hash = digest(Buffer.from(file.base64, 'base64'));
      const drafts = reference.collection('intake_drafts');
      const makeDraft = async (extra = {}) => {
        const draftId = random();
        await drafts.doc(draftId).create({ uid, kind, scope:scopeOf(profile), bankHash:'', stage:'draft', sourceHash:hash, accessRevision: actor.accessRevision,
          positionId: actor.position.id, runtimeRevision:runtime.revision, revision:1, expiresMs:Date.now() + 120000, ...extra });
        return draftId;
      };
      const draftId = await makeDraft();
      const target = db.collection(kind === 'receipt' ? 'team_expense_claims' : 'workers').doc('agent-' + draftId);
      const invoke = data => handleIntake({ kind, draftId, revision:1, ...data },ctx);
      const values = kind === 'receipt' ? {teamId:'t1',chargeToTeamId:'t2',category:'meal',date:'2026-12-31',
        amount:13500,paymentMethod:'현찰',description:'가상 경비'} : {teamId:'t1',name:'검증가상인' + random().slice(0,6),
        contact:'010-0000-0001',address:'가상 검증 주소',unitPrice:185000,payType:'일급제',bankName:'가상은행',accountNumber:'000123456',accountHolder:'검증가상인'};
      const review = {action:'review',values};
      const demo=await invoke({action:'sample'});
      assert(demo.file.base64.length>100 && !demo.values);
      await assert.rejects(invoke({action:'analyze',file:demo.file}),{code:'failed-precondition'});
      assert.equal((await target.get()).exists,false);
      await assert.rejects(invoke({...review,draftId:await makeDraft({uid:'cy-agent-demo-manager'})}),disabled);
      await assert.rejects(invoke({...review,draftId:await makeDraft({accessRevision:actor.accessRevision+1})}),disabled);
      await assert.rejects(invoke({...review,draftId:await makeDraft({expiresMs:0})}),{code:'aborted'});
      const cancelled = await makeDraft();
      const discarded = await invoke({...review,draftId:cancelled});
      await invoke({action:'cancel',draftId:cancelled,revision:discarded.revision});
      const approve = {action:'approve',confirmed:true,...(kind==='receipt'?{file}:{})};
      await assert.rejects(invoke({...approve,...discarded,draftId:cancelled}),{code:'aborted'});
      const first = await invoke(review);
      const edit=await invoke({action:'edit',revision:first.revision});
      await assert.rejects(invoke({...approve,...first}),{code:'aborted'});
      const stale=await invoke({...review,revision:edit.revision});
      await db.doc('teams/t1').update({name:'바뀐팀'});
      await db.doc('teams/t1').update({name:'1팀'});
      await assert.rejects(invoke({...approve,...stale}),{code:'failed-precondition'});
      if(kind==='receipt'){
        // Cut the storage acknowledgement after writing the object. It must not create a claim
        // or leave an orphan when the Firestore commit has not started.
        const interrupted=await invoke({...review,revision:stale.revision});
        const bucket=admin.storage().bucket();
        const proto=Object.getPrototypeOf(bucket.file('probe'));
        const save=proto.save;
        let attemptedPath;
        proto.save=async function(...args){
          await save.apply(this,args);
          attemptedPath=this.name;
          throw Error('synthetic upload response lost');
        };
        try{await assert.rejects(invoke({...approve,...interrupted}),/synthetic upload response lost/);}
        finally{proto.save=save;}
        assert(attemptedPath);
        assert.equal((await bucket.file(attemptedPath).exists())[0],false);
        assert.equal((await target.get()).exists,false);
        assert.equal((await invoke({action:'status',revision:interrupted.revision})).registered,false);
        stale.revision=interrupted.revision;
      }
      const latest=await invoke({...review,revision:stale.revision});
      const read=()=>invoke({action:'status',revision:latest.revision});
      assert.equal((await read()).registered,false);
      const user=db.doc('users/'+uid);
      await user.update({companyId:'other-business'});
      await assert.rejects(invoke({...approve,...latest}),disabled);
      await user.update({companyId:admin.firestore.FieldValue.delete()});
      await user.update({status:'inactive'});
      await assert.rejects(invoke({...approve,...latest}));
      await user.update({status:'active'});
      if(kind==='receipt')await assert.rejects(invoke({...approve,...latest,file:demo.file}),{code:'failed-precondition'});
      const similar=db.doc(kind==='receipt'?'team_expense_claims/other':'workers/other');
      await similar.set(kind==='receipt'?{date:values.date,payerTeamId:'t1',amount:values.amount,status:'charged'}:
        {name:values.name,contact:'01000000009'});
      await assert.rejects(invoke({...approve,...latest,similarConfirmed:true}),{code:'failed-precondition'});
      const otherId=await makeDraft({sourceHash:hash});
      const duplicate=await invoke({...review,draftId:otherId});
      assert.equal(duplicate.similar,1);
      await assert.rejects(invoke({...approve,...duplicate,draftId:otherId}),{code:'failed-precondition'});
      await similar.delete();
      await assert.rejects(invoke({...approve,...first}),{code:'aborted'});
      await assert.rejects(invoke({...approve,...latest,confirmed:false}),{code:'failed-precondition'});
      await assert.rejects(invoke({...approve,...latest,values:{...values,teamId:'t2'}}),{code:'failed-precondition'});
      assert(!(await target.get()).exists);
      const raw = (await drafts.doc(draftId).get()).data();
      for(const field of ['base64','file','name','contact','address','values','accountNumber']) assert(!(field in raw));
      const attempt = () => invoke({...approve,...latest});
      const [firstSave,secondSave] = await Promise.all([attempt(),attempt()]);
      assert.deepEqual(firstSave,secondSave);
      assert.equal(firstSave.id,target.id);
      assert.deepEqual(await attempt(),firstSave);
      const received=await read();
      assert.equal(received.id,target.id);
      assert.equal(received.matches,true);
      assert.deepEqual(received.values,latest.values);
      const saved = (await target.get()).data();
      assert(saved);
      await assert.rejects(invoke({...review,draftId:await makeDraft()}),{code:'already-exists'});
      if (kind==='worker') {
        assert.equal(saved.accountNumber,values.accountNumber);
        assert.equal(saved.unitPrice,185000);
        assert(!('file' in saved));
        await assert.rejects(invoke({...review,draftId:await makeDraft({sourceHash:random()})}),{code:'already-exists'});
      } else {
        assert.equal(saved.amount,13500);
        assert.equal(saved.chargeToTeamId,'t2');
        const receipt = await handleTeamExpenseRequest({action:'receipt',id:target.id,receiptId:saved.attachments[0].id},ctx);
        assert.equal(receipt.base64,file.base64);
        const [files]=await admin.storage().bucket().getFiles({prefix:'team-expense-receipts/'+uid+'/'+target.id+'/'});
        assert.equal(files.length,1);
      }
      await target.update(kind==='receipt'?{amount:14000}:{unitPrice:200000});
      assert.deepEqual(await read(),{registered:true,id:target.id,matches:false});
      assert.equal((await target.get()).get(kind==='receipt'?'amount':'unitPrice'),kind==='receipt'?14000:200000);
      console.log(kind + ' emulator checks passed');
    }
  } finally { await admin.app().delete(); }
}
if(!process.argv.includes('--inside'))require('./run-agent-document-test.cjs')(projectId);
else run().catch(error => { console.error(error.code || error.name, error.message); process.exitCode=1; });
