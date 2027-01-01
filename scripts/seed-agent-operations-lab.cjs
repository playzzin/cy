// Run after seed-agent-lab. Only add this suite's synthetic records once.
const assert = require('node:assert/strict');
async function localOnly(admin) {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
  admin.initializeApp({projectId:'cy-erp-staging-9c1e4'});
  const users=await admin.auth().listUsers(1000);
  const base=users.users.filter(u=>u.uid!=='cy-agent-demo-reviewer'||u.email!=='agent-reviewer@example.test');
  assert(!users.pageToken&&base.length===3&&base.every(u=>/^cy-agent-demo-(dev|manager|leader)$/.test(u.uid)));
  const db=admin.firestore();
  assert.equal((await db.doc('users/cy-agent-demo-dev').get()).get('position'),'dev');
  return db;
}
async function seed(db) {
  const marker='server_settings/ai_workspace/lab/operations-v1';
  if ((await db.doc(marker).get()).exists) return;
  const batch=db.batch();
  const put=(path,fields)=>batch.create(db.doc(path),fields);
  const companyId='p3-home',teamId='p3-t1',teamName='가상 한빛팀',siteId='p3-s1',siteName='가상 송림현장';
  const workerId='p3-w',workerName='가상 이전이름';
  put('companies/'+companyId,{name:'가상 청명건설'});
  for(const [id,name] of [['t1',teamName],['t2','가상 새봄팀'],['help','가상 지원팀']]) put('teams/p3-'+id,{name,companyId,isActive:true});
  for(const [id,name] of [['s1',siteName],['s2','가상 다솔현장']]) put('sites/p3-'+id,{name,companyId,isActive:true});
  put('workers/'+workerId,{name:'가상 새이름',teamId,teamName,retirementDate:'2026-11-20',isActive:false});
  const entry={date:'2026-11-01',transactionType:'매출',partnerName:'가상 미르상사',siteName,teamName,totalAmount:0,paymentAmount:0,sourceType:'manual'};
  const invoice='sales_purchase_workbook_entries/p3-';
  put(invoice+'invoice',{...entry,totalAmount:1200000,supplyAmount:1100000,taxAmount:100000});
  put(invoice+'deposit',{...entry,date:'2026-11-08',sourceType:'manualSettlement',paymentAmount:1000000,matchedEntryId:'p3-invoice'});
  put(invoice+'credit',{...entry,date:'2026-11-11',totalAmount:-200000,matchedEntryId:'p3-invoice'});
  put(invoice+'cancel',{...entry,date:'2026-11-10',paymentAmount:200000,matchedEntryId:'p3-invoice',deletedAt:'2026-11-11T00:00:00Z'});
  put('sales_purchase_workbook_entries_dawon/p3-invoice',{...entry,totalAmount:300000});
  put('accommodations/p3-room',{name:'가상 하늘숙소'});
  put('incident_case_categories/p3-example',{name:'가상 실습',active:true,color:'#13606f'});
  put('accommodation_billing_targets/p3-target',{accommodationId:'p3-room',teamId,startDate:'2026-01-01'});
  for(const month of ['11','12']){
    const bill='p3-bill-'+month;
    put('accommodation_billing_documents/'+bill,{teamId,teamName,yearMonth:'2026-'+month,status:'draft',issuedToType:'team'});
    for(const [i,label,amount] of [[1,'월세',830000],[2,'전기',21410],[3,'가스',33980],[4,'타 숙소',1]])
      put('accommodation_billing_line_items/'+bill+'-'+i,{label,amount,billingDocumentId:bill,sourceAccommodationId:i===4?'p3-other':'p3-room',sourceType:'utility_ledger'});
  }
  const card={cardId:'p3-card',companyId,yearMonth:'2026-11'};
  put('cards/p3-card',{companyId,last4:'0102',status:'ASSIGNED'});
  for(const [id,amount] of [['first',40000],['second',55000],['return',-40000]])
    put('cardTransactions/p3-'+id,{...card,amount,status:'ACTIVE',date:'2026-11-05',...(amount<0?{originalTransactionId:'p3-first'}:{})});
  put('cardBillings/p3-cardbill',{...card,totalAmount:50000,lineItems:[{id:'line',amount:50000}],status:'CONFIRMED'});
  const material={itemName:'가상 수평재',unit:'개',materialKey:'p3-steel',category:'비계',spec:'1,200 mm'};
  put('materials/p3-p',{...material,isActive:true});
  put('materialInbounds/p3-stock',{...material,siteId,materialId:'p3-p',quantity:40,unitPrice:1000,transactionDate:'2026-10-01'});
  const date='2026-10-15';
  const assignments=[siteName,'가상 다솔현장'].map((name,i)=>({id:'p3-slot-'+i,siteId:'p3-s'+(i+1),siteName:name,teamId,teamName,workerIds:[],
    supportTeamIds:['p3-help'],supportTeams:[{id:'p3-help',name:'가상 지원팀'}]}));
  for(const table of ['schedule_confirmation_boards','daily_dispatches'])put(table+'/p3-calendar',{date,assignments});
  for(const status of ['draft','confirmed'])put('daily_reports/p3-'+status,{date,teamId,teamName,siteId,siteName,status,
    workers:[{workerId,name:workerName,teamId,manDay:1,unitPrice:200000}],totalManDay:1,totalAmount:200000});
  const e={documentType:'estimate',title:'가상 송림 설치 견적',estimateNo:'LAB-03',supplierCompany:'가상 청명건설',includeVat:true};
  const item={id:'row1',label:'수평재',quantity:10,unitPrice:1000,amount:10000};
  put('estimates/p3-e',{...e,items:[{...item,quantity:15,amount:15000}],subtotal:15000,tax:1500,total:16500});
  put('estimates/p3-e/versions/v1',{...e,supplierCompany:'가상 이전 공급자',items:[item],subtotal:10000,tax:1000,total:11000});
  const base='constructionPlans/p3-plan';
  put(base,{siteId,title:'가상 가설 시공계획',activeReviewPackageId:'rev2',activeReviewCycleId:'c2'});
  for(const n of [1,2]){
    const reviewCycleId='c'+n,reviewPackageId='rev'+n,planId='p3-plan';
    put(base+'/reviewPackages/'+reviewPackageId,{planId,reviewCycleId,revision:n});
    for(const status of ['open','resolved'])put(base+'/comments/p3-'+n+status,{planId,reviewCycleId,reviewPackageId,status,required:true,
      body:n===1?'이전 배치도 확인':'진입로 도면 표기 확인',assigneeName:'가상 검토자'});
  }
  for(const [month,allocationMode,runStatus] of [['08','labor','confirmed'],['09','corporate','draft'],['10','corporate','draft'],['11','corporate','confirmed']]){
    const yearMonth='2026-'+month;
    put('monthly_payroll_settlements/p3-'+month,{teamId,teamName,yearMonth,year:2026,runStatus,rows:[{
      workerId,workerName,yearMonth,teamId,teamName,companyId,manualInput:{allocationMode},grossAmount:1500000,invoiceGrossAmount:1500000,
      ...(month==='09'?{}:{netAmount:1400000,personalDeduction:80000,taxDeduction:20000,totalDeduction:100000})}]});
  }
  put('freelancerPayments/p3-manual',{freelancerId:workerId,teamId,year:2026,month:10,amount:0,isManualTaxOverride:true});
  put(marker,{synthetic:true});
  await batch.commit();
}
module.exports={localOnly,seed};
if(require.main===module){
  const admin=require('firebase-admin');
  localOnly(admin).then(seed).then(()=>console.log('Local operations fixtures ready.')).catch(e=>{console.error(e.code||e.message);process.exitCode=1;})
    .finally(async()=>{if(admin.apps.length)await admin.app().delete()});
}
