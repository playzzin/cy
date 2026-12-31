// Exercises Firestore transactions without sending any document to a model.
// Requires the dedicated, already seeded local agent lab. No live service access.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const admin = require('../functions/node_modules/firebase-admin');
const projectId = 'cy-erp-staging-9c1e4';

async function run() {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
  assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST, '127.0.0.1:9199');
  admin.initializeApp({ projectId, storageBucket: projectId + '.appspot.com' });
  try {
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
    const { actor, runtime } = await currentAgent(ctx);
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
        await drafts.doc(draftId).create({ uid, kind, stage:'draft', sourceHash:hash, accessRevision: actor.accessRevision,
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
      await assert.rejects(invoke({...review,draftId:await makeDraft({uid:'cy-agent-demo-manager'})}),disabled);
      await assert.rejects(invoke({...review,draftId:await makeDraft({accessRevision:actor.accessRevision+1})}),disabled);
      await assert.rejects(invoke({...review,draftId:await makeDraft({expiresMs:0})}),{code:'aborted'});
      const cancelled = await makeDraft();
      const discarded = await invoke({...review,draftId:cancelled});
      await invoke({action:'cancel',draftId:cancelled,revision:discarded.revision});
      const approve = {action:'approve',confirmed:true,...(kind==='receipt'?{file}:{})};
      await assert.rejects(invoke({...approve,...discarded,draftId:cancelled}),{code:'aborted'});
      const first = await invoke(review);
      const latest = await invoke({...review,revision:first.revision});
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
      }
      console.log(kind + ' emulator checks passed');
    }
  } finally { await admin.app().delete(); }
}
run().catch(error => { console.error(error.code || error.name, error.message); process.exitCode=1; });
