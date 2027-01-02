// Writes only to the private local Firestore emulator. The shared demo Auth service is read only.
const assert=require('node:assert/strict');
const projectId='cy-erp-staging-9c1e4';
process.env.GCLOUD_PROJECT=projectId;
process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8781';
process.env.FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099';
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
const admin=require('../../functions/node_modules/firebase-admin');
const {monthAt,shift}=require('../../functions/lib/aiWorkspace/monthlySupport/ledger');
const name='freefall-erp-2027-01';
async function seed(){
  admin.initializeApp({projectId});
  const db=admin.firestore(), auth=admin.auth(), now=Date.now();
  const user=await auth.getUser('cy-agent-demo-dev');
  assert.equal(user.email,'agent-dev@example.test');
  const marker=db.doc('freefall_trials/local');
  const tag=(await marker.get()).data();
  if(tag)assert.equal(tag.name,name);
  else {
    assert.equal((await db.listCollections()).length,0,'A fresh dedicated emulator is required');
    await marker.create({name,month:monthAt(now)});
  }
  if(!tag){
    // Only synthetic base roles. No mutation of the Auth services.
    for(const role of ['dev','manager','leader']){
      assert.equal((await auth.getUser('cy-agent-demo-'+role)).email,'agent-'+role+'@example.test');
    }
    await require('../../scripts/seed-agent-lab.cjs').seed(admin);
    await require('../../scripts/seed-agent-menus.cjs').seed(now);
    await require('../../scripts/seed-agent-menu-reports.cjs').seed(now);
  }
  const month=monthAt(now),last=shift(month,-1);
  const batch=db.batch(), ts=admin.firestore.Timestamp.fromMillis(now);
  const put=(collection,id,data)=>batch.set(db.doc(collection+'/'+id),{id,createdAt:ts,updatedAt:ts,...data});
  const home='청연이엔지',ext='가상 외부 건설';
  const teams={t1:'1팀',t2:'2팀',outside:'가상 지원팀'};
  for(const [id,text] of Object.entries(teams)){
    const partner=id==='outside';
    put('teams',id,{name:text,status:'active',type:partner?'지원팀':'시공팀',companyId:partner?'out':'home',companyName:partner?ext:home});
  }
  const sites={s1:'A현장',s2:'B현장',s3:'C현장'};
  for(const [id,text] of Object.entries(sites)){
    const t=id==='s3'?'t1':'outside',local=t==='t1';
    put('sites',id,{name:text,status:'active',companyId:local?'home':'out',companyName:local?home:ext,
      constructorCompanyId:local?'home':'out',constructorCompanyName:local?home:ext,
      responsibleTeamId:t,responsibleTeamName:teams[t],isActive:true});
  }
  for (const [id,day,t,s,w,qty] of [['r1','02','t1','s1','w1',1.5],['r2','07','t1','s1','w1',1.5],
    ['r3','12','t2','s2','w2',1],['r4','14','outside','s3','w3',1]]){
    const target=s==='s3'?'t1':'outside', worker='가상작업자'+w.slice(-1);
    put('workers',w,{name:worker,status:'재직',teamId:t,teamName:teams[t],isActive:true,unitPrice:230000,salaryModel:'지원팀'});
    put('daily_reports',id,{date:last+'-'+day,teamId:t,teamName:teams[t],status:'confirmed',siteId:s,siteName:sites[s],
      responsibleTeamId:target,responsibleTeamName:teams[target],totalManDay:qty,manDay:qty,totalAmount:qty*230000,
      workers:[{workerId:w,name:worker,teamId:t,teamName:teams[t],manDay:qty,unitPrice:230000,amount:qty*230000,salaryModel:'지원팀'}]});
  }
  const evidence=require('./fixtures.cjs')(now).books[1].rows;
  for(const [id,m,t,to,s,cat,amount,day] of [
     ['P1',last,'t2','outside','s2','식대',15000,'12'],['P2',last,'outside','t1','s3','유류비',9000,'14'],
     ['E1',month,'t1','t1','s1','식대',15000,'01'],['E2',month,'t1','t1','s2','유류비',30000,'02'],
     ['E3',month,'t2','t2','s2','식대',12000,'02'],['E4',month,'t1','t1','s1','식대',45000,'02'],
     ['E5',month,'t2','t2','s3','운반비',33000,'01'],['E6',month,'t2','t2','s1','유류비',19000,'02']]){
    const proof=evidence.find(row=>row.번호===id);
    const description=id+' 가상 '+cat+(proof?' · 증빙 '+proof.상태+' · 영수증 '+proof.영수증:'');
    put('team_expense_claims',id,{yearMonth:m,date:m+'-'+day,claimType:'teamCharge',payerTeamId:t,payerTeamName:teams[t],
      chargeToTeamId:to,chargeToTeamName:teams[to],siteId:s,siteName:sites[s],category:cat,description,
      status:'charged',amount,sourceType:'manual',attachments:[]});
  }
  const books=require('./fixtures.cjs')(now).books;
  for (const r of books[3].rows) {
    const notes=r.품명+' 발주 '+r.발주+'개 · 단가 '+r.단가+'원';
    put('materialInbounds',r.번호,{transactionDate:month+'-01',siteId:'s3',siteName:'C현장',materialId:r.번호,
      itemName:r.품명,spec:r.규격,unit:'개',quantity:r.입고,unitPrice:r.단가,amount:r.입고*r.단가,
      invoiceNumber:'IN-01',notes,remarks:notes,vehicleNumber:'가상차량',rentalCompanyName:'가상 임대사'});
  }
  for(const r of books[2].rows){
    const day=month+'-01',supply=Math.round(r.청구액/1.1);
    put('sales_purchase_workbook_entries',r.번호,{transactionType:'매출',date:day,partnerName:r.거래처,
      siteName:r.현장,description:'가상 매출 '+r.번호,supplyAmount:supply,taxAmount:r.청구액-supply,
      totalAmount:r.청구액,paymentAmount:r.입금액,teamName:r.현장==='B현장'?'2팀':'1팀',createdAt:day,updatedAt:day});
  }
  await batch.commit();
  console.log('Local-only Firestore 8781 synthetic ERP ready',month,last);
}
seed().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{if(admin.apps.length)await admin.app().delete()});
