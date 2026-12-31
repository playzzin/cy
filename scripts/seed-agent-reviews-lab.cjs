// Synthetic extension of the isolated agent lab. All writes use the staging emulator guard.
const {localOnly}=require('./seed-agent-operations-lab.cjs');
const admin=require('../functions/node_modules/firebase-admin');
const assert=require('node:assert/strict');
const uid='cy-agent-demo-dev';
async function seedReviews(db){
  const root=db.doc('server_settings/ai_workspace'),mark=root.collection('lab').doc('reviews-v1');
  const {fixturePlan}=require('../functions/lib/aiWorkspace/fixtures');
  const {saveAnalysis,readSavedAnalyses}=require('../functions/lib/aiWorkspace/savedAnalyses');
  return db.runTransaction(async tx=>{
    if((await tx.get(mark)).exists)return;
    const profile=db.doc('users/'+uid),saved=root.collection('saved_analyses').doc(uid);
    const actor=(await tx.get(profile)).data(),original=(await tx.get(saved)).data();
    assert(actor.position==='dev'&&actor.email==='agent-dev@example.test');
    const existing=readSavedAnalyses(original);
    const items=saveAnalysis(existing,{name:'가상 · 지난달 현장별 공수',period:'lastMonth'},fixturePlan());
    const add=(path,data)=>tx.create(db.doc(path),data);
    tx.create(mark,{synthetic:true});
    // DEV is still the sole primary agent position. This one demo account also leads the synthetic team.
    tx.update(profile,{additionalPositions:admin.firestore.FieldValue.arrayUnion('팀장'),linkedWorkerIds:admin.firestore.FieldValue.arrayUnion('p4-leader')});
    const teamId='p4-team',teamName='가상 파도팀';
    add('teams/'+teamId,{name:teamName,isActive:true,companyId:'home'});
    add('teams/p4-other',{name:'가상 타팀',isActive:true});
    add('workers/p4-leader',{name:'가상 파도 반장',uid,role:'팀장',teamId,teamName,isActive:true});
    for(const [key,team,name] of [['own',teamId,'가상 가입자'],['outside','p4-other','가상 타팀 신청자']]){
      const id='p4-worker-'+key,user='p4-user-'+key;
      add('workers/'+id,{teamId:team,teamName:team===teamId?teamName:'가상 타팀',role:'작업자',name,isActive:true});
      add('users/'+user,{accountType:'worker',status:'pending',displayName:name,role:'user',position:'worker'});
      add('account_links/p4-'+key,{entityType:'worker',entityId:id,uid:user,accountType:'worker',status:'pending'});
    }
    add('users/p4-vendor',{displayName:'가상 거래처 담당자',department:'가상 미르상사',role:'user',status:'active',isActive:true,uid:'p4-vendor'});
    const month='2026-07';
    const row=(id,amount,change={})=>({workerName:'가상 지급자 '+id,teamId,teamName,yearMonth:month,rowKey:'row-'+id,workerId:'p4-'+id,
      netAmount:amount,manualInput:{},paymentSnapshot:{id:'row-'+id,month,totalAmount:amount,accountNumber:'000000000000',
      accountHolder:'가상인',bankName:'국민은행',bankCode:'004',...change}});
    add('monthly_payroll_settlements/p4-ledger',{yearMonth:month,year:2026,teamId,teamName,runStatus:'confirmed',
      rows:[row('A',100000),row('B',150000,{accountNumber:''}),row('C',70000,{accountHolder:''}),
        row('D',0),{...row('E',50000),paymentSnapshot:null}]});
    for(const [id,tenantKey,issueStatus,supplyAmount] of [['ready','cheongyeon','ready',700000],['done','cheongyeon','issued',800000],
      ['unknown','cheongyeon','pending',900000],['other','dawon','ready',1100000]]){
      add('tax_invoice_issues/p4-'+id,{tenantKey,yearMonth:month,issueDate:'2026-07-15',isNew:tenantKey==='dawon'?'다원':'입력',
        recipient:'가상 미르상사',supplyAmount,issueStatus,...(id==='unknown'?{responseStatus:'timeout'}:{}),...(id==='done'?{invoiceNum:'demo-issued-001'}:{})});
    }
    add('taxInvoices/p4-receipt',{tenantKey:'cheongyeon',issueId:'p4-done',invoiceNum:'demo-issued-001',status:'issued',supplyAmount:800000});
    tx.set(saved,{version:1,items},{merge:true});
  });
}
module.exports={localOnly,seedReviews};
if(require.main===module)localOnly(admin).then(seedReviews).then(()=>console.log('Review lab ready.'))
  .catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{if(admin.apps.length)await admin.app().delete()});
