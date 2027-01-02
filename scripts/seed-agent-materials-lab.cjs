// Seeds only synthetic records, in the existing local staging emulators.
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
    const {registrationCompany}=require('../functions/lib/teamWorkerRequests');
    assert.equal((await registrationCompany()).id,'home');
    const {seedSlips}=require('../functions/lib/aiWorkspace/materialSlips/lab');
    console.log('New synthetic practice records:',await seedSlips());
  }finally{await app.delete();}
}
seed().catch(err=>{console.error(err.code||err.name);process.exitCode=1;});
