// Only create clearly tagged synthetic source documents on the local lab.
const admin=require('../functions/node_modules/firebase-admin');
const assert=require('node:assert/strict');
const {practice}=require('../functions/lib/aiWorkspace/menuReports/catalog');
const {monthAt,shift}=require('../functions/lib/aiWorkspace/monthlySupport/ledger');
async function seed(now=Date.now()){
  const project=process.env.GCLOUD_PROJECT;
  assert(['demo-cy-agent-chat','cy-erp-staging-9c1e4'].includes(project)&&admin.app().options.projectId===project);
  for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])
    assert.match(process.env[key]||'',/^127\.0\.0\.1:\d+$/);
  const db=admin.firestore(),uid='cy-agent-demo-dev';
  const users=await admin.auth().listUsers(1000);
  assert(!users.pageToken&&users.users.every(u=>/^cy-agent-demo-(dev|leader|manager|reviewer)$/.test(u.uid)&&u.email?.endsWith('@example.test')));
  assert.equal((await admin.auth().getUser(uid)).email,'agent-dev@example.test');
  assert.equal((await db.doc('users/'+uid).get()).get('position'),'dev');
  assert.equal((await require('../functions/lib/teamWorkerRequests').registrationCompany()).id,'home');
  const month=shift(monthAt(now),-1),stamp=admin.firestore.Timestamp.fromMillis(now);
  const records=[];
  const add=(path,v)=>records.push([db.doc(path),{practice,companyId:'home',createdAt:stamp,updatedAt:stamp,...v}]);
  if(process.env.CY_AGENT_RANGE_DEMO==='1'){
    const {lastWeek}=require('../functions/lib/aiWorkspace/agentLoop/range');
    const week=lastWeek(now);
    for(const [date,team,site,units] of [[month+'-17',3,3,1.5],[week.from,1,1,0.5],[week.to,2,2,0.5]]){
      const id='cy-demo-range-'+team+'-'+date;
      add('daily_reports/'+id,{id,date,teamId:'t'+team,teamName:team+'팀',siteId:'s'+site,
        siteName:'ABC'[site-1]+'현장',status:'confirmed',workers:[{workerId:'cy-demo-range-worker-'+team,
          name:'가상 현장인 '+team,manDay:units,unitPrice:200000,teamId:'t'+team,teamName:team+'팀'}]});
    }
  }
  for(const [i,name] of ['가상 한가람','가상 이다온','가상 윤하늘'].entries()){
    const ended=i===2;
    add('workers/cy-demo-person-'+i,{name,teamId:i===1?'t2':'t1',teamName:i===1?'2팀':'1팀',role:'작업자',status:ended?'퇴사':'재직',
      joinDate:shift(month,-10-i)+'-01',isActive:!ended,...(ended?{retirementDate:month+'-20'}:{})});
  }
  const company='가상 서해건설';
  for(const [index,templateType] of ['standard','detailed','standard'].entries()){
    const items=[['수평재',40,1200],['안전발판',15,3500]].map(([label,quantity,unitPrice],i)=>({
      id:'line-'+i,label,section:'가설자재',category:'비계',unit:'개',quantity,unitPrice,finalUnitPrice:unitPrice,amount:unitPrice*quantity}));
    const subtotal=items.reduce((n,i)=>n+i.amount,0),tax=Math.round(subtotal/10);
    add('estimates/cy-demo-est-'+month+'-'+index,{documentType:'estimate',templateType,estimateMode:'standard',estimateNo:'LAB-'+month+'-'+(index+1),
      issueDate:month+'-09',status:'approved',title:['가상 서해 현장','가상 산업단지','가상 동쪽 현장'][index]+' 가설공사',clientName:'',clientCompany:company,
      supplierCompany:'가상 실습회사',items,includeVat:true,vatRate:10,subtotal,tax,total:subtotal+tax});
  }
  add('estimates/cy-demo-trade-'+month,{documentType:'transaction',templateType:'standard',estimateMode:'standard',estimateNo:'T-LAB-'+month+'-00',
    issueDate:month+'-10',status:'draft',title:'가상 남쪽 현장',clientName:'',clientCompany:company,supplierCompany:'가상 실습회사',
    includeVat:true,vatRate:10,subtotal:10000,tax:1000,total:11000,
    items:[{id:'line-1',label:'비계 · 가새재',category:'비계 · 가새재',section:'비계 · 가새재',unit:'개',quantity:4,finalUnitPrice:2500,unitPrice:2500,amount:10000}]});
  const item={itemName:'가상 안전발판',category:'가상 자재',materialKey:'cy-demo-deck',unit:'개',spec:'500 x 1817 mm'};
  add('materials/cy-demo-deck',{...item,status:'active',isActive:true});
  for(const [collection,quantity,day] of [['materialInbounds',30,'06'],['materialOutbounds',9,'10']]){
    add(collection+'/cy-demo-deck-'+month,{...item,quantity,unitPrice:3500,amount:3500*quantity,
      transactionDate:month+'-'+day,siteId:'s1',siteName:'A현장',materialId:'cy-demo-deck',status:'active',registeredBy:uid});
  }
  return db.runTransaction(async tx=>{
    const prev=await tx.getAll(...records.map(([ref])=>ref));
    assert(prev.every(r=>!r.exists||(r.get('practice')===practice&&r.get('companyId')==='home')));
    records.forEach(([ref,v],i)=>{
      if(!prev[i].exists){tx.create(ref,v);return;}
      // Upgrade only a matching, unedited synthetic time row in older labs.
      if(!ref.path.startsWith('daily_reports/cy-demo-range-'))return;
      const old=prev[i].data(),w=old.workers?.[0],next=v.workers[0];
      if(old.date===v.date&&old.siteId===v.siteId&&old.teamId===v.teamId&&old.status==='confirmed'&&
        old.workers?.length===1&&w?.workerId===next.workerId&&w.manDay===next.manDay&&w.unitPrice===undefined)
        tx.update(ref,{workers:[{...w,unitPrice:next.unitPrice}]});
    });
    return prev.filter(v=>!v.exists).length;
  });
}
module.exports={seed};
if(require.main===module){
  assert.equal(process.env.GCLOUD_PROJECT,'cy-erp-staging-9c1e4');
  admin.initializeApp({projectId:process.env.GCLOUD_PROJECT});
  seed().then(n=>console.log('Local report fixtures added',n)).catch(e=>{console.error(e.code||e.name);process.exitCode=1;})
    .finally(()=>admin.app().delete());
}
