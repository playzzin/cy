// Fill an empty comparison day in the synthetic local lab only. Do not replace existing rows.
const admin=require('../functions/node_modules/firebase-admin');
const assert=require('node:assert/strict');
const projectId='cy-erp-staging-9c1e4';
async function seed(){
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/);
  assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/);
  const app=admin.initializeApp({projectId});
  try{
    const db=admin.firestore();
    const user=await admin.auth().getUser('cy-agent-demo-dev');
    assert.equal(user.email,'agent-dev@example.test');
    const date=new Date(Date.now()+9*3600000-8*86400000).toISOString().slice(0,10);
    const ref=db.doc('schedule_confirmation_boards/'+date);
    const created=await db.runTransaction(async tx=>{
      const [prev,t1,t2,s1,s2]=await tx.getAll(ref,db.doc('teams/t1'),db.doc('teams/t2'),db.doc('sites/s1'),db.doc('sites/s2'));
      if(prev.exists||!(await tx.get(db.collection('daily_reports').where('date','==',date).limit(1))).empty)return false;
      for(const t of [t1,t2])assert.equal(t.get('companyId'),'home');
      assert.deepEqual([t1,t2,s1,s2].map(t=>t.get('name')),['1팀','2팀','A현장','B현장']);
      const assignments=[t1,t2].map((t,i)=>({teamId:t.id,teamName:t.get('name'),siteId:[s1,s2][i].id,siteName:[s1,s2][i].get('name')}));
      tx.create(ref,{date,companyId:'home',status:'confirmed',assignments,syntheticFixture:'agent-routine-previous-week'});
      return true;
    });
    console.log(date,created?'Created synthetic comparison board':'Existing data preserved');
  }finally{await app.delete();}
}
seed().catch(e=>{console.error(e.code||e.name);process.exitCode=1;});
