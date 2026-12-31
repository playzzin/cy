const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
const projectId='cy-erp-staging-9c1e4';
async function seed(){
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  for(const k of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])
    assert.match(process.env[k]||'',/^127\.0\.0\.1:\d+$/);
  const app=admin.initializeApp({projectId});
  try{
    const dev=await admin.auth().getUser('cy-agent-demo-dev');
    assert.equal(dev.email,'agent-dev@example.test');
    assert.equal((await require('../functions/lib/teamWorkerRequests').registrationCompany()).id,'home');
    const {seedDailyCorrection}=require('../functions/lib/aiWorkspace/dailyCorrection/fixtures');
    console.log('New local practice rows:',await seedDailyCorrection());
  }finally{await app.delete();}
}
seed().catch(e=>{console.error(e.message);process.exitCode=1;});
