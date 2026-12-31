const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
async function run(){
  const projectId='cy-erp-staging-9c1e4';
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])
    assert.match(process.env[key]||'',/^127\.0\.0\.1:\d+$/);
  const app=admin.initializeApp({projectId});
  try{
    const user=await admin.auth().getUser('cy-agent-demo-dev');
    assert.equal(user.email,'agent-dev@example.test');
    assert.equal((await require('../functions/lib/teamWorkerRequests').registrationCompany()).id,'home');
    const {seed}=require('../functions/lib/aiWorkspace/monthlySupport/access');
    console.log('New synthetic months:',await seed());
  }finally{await app.delete();}
}
run().catch(e=>{console.error(e.code||e.message);process.exitCode=1;});
