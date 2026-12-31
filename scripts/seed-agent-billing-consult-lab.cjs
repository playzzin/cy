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
    const {seedTransfer}=require('../functions/lib/aiWorkspace/billingTransfer/fixtures');
    const {reviewer:uid,reviewerLabel:displayName}=require('../functions/lib/aiWorkspace/billingTransfer/consultState');
    const email='agent-reviewer@example.test';
    const profileRef=admin.firestore().doc('users/'+uid);
    const profile=await profileRef.get();
    if(profile.exists){
      assert.equal(profile.get('uid'),uid);assert.equal(profile.get('email'),email);
      assert.equal(profile.get('position'),'dev');assert.equal(profile.get('companyId'),'home');
    }
    const existing=await admin.auth().getUser(uid).catch(e=>{if(e.code!=='auth/user-not-found')throw e;return null;});
    if(existing)assert.equal(existing.email,email);
    const count=await seedTransfer();
    if(!existing)await admin.auth().createUser({uid,email,displayName,emailVerified:true,password:'local-agent-demo'});
    if(!profile.exists)await profileRef.create({uid,email,displayName,status:'active',position:'dev',role:'admin',
      companyId:'home',linkedWorkerIds:[],createdAt:admin.firestore.FieldValue.serverTimestamp()});
    console.log('Local practice rows created:',count,'New test reviewer:',!profile.exists);
  }finally{await app.delete();}
}
seed().catch(e=>{console.error(e.message);process.exitCode=1;});
