const assert=require('node:assert/strict');

module.exports=async function testSurface({db,ctx,now,handleWorkHub}){
  assert.equal(process.env.GCLOUD_PROJECT,'demo-cy-agent-chat');
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  const {currentAgent}=require('../functions/lib/aiWorkspace/positionPolicy');
  const {driveCommand}=require('../functions/lib/aiWorkspace/screenDrive');
  const settings=db.doc('settings/menus_v12');
  const menus=(await settings.get()).get('pos_dev.menu');
  const call=(action,values,at=now,user=ctx)=>handleWorkHub({action,...values},user,undefined,()=>at);
  const model=proposal=>async()=>({model:'test',proposal});
  const proof='a'.repeat(64);
  const rec='surface-test-material';
  const {digest}=require('../functions/lib/aiWorkspace/intakeFields');
  let rematch;
  const spec='가상 원본 규격 QA-11';
  const ref=db.collection('materials').doc(rec);
  const abort={code:'aborted'};
  const plan=async(edit=false)=>{
    const path='/materials/master';
    const question=edit?'자재 마스터에서 규격 “'+spec+'” 단위를 “SET”으로 수정해줘':'자재 마스터에서 규격 “'+spec+'”을 등록해줘';
    const session=await currentAgent(ctx);
    const result=await driveCommand(session,{action:'drivePlan',question},()=>now,
      model({menu:'m0',mode:edit?'edit':'add',title:'',target:edit?'값칸1':'',priority:'',day:'',detail:'',query:'',category:''}));
    assert.equal(result.path,path);
    const {ticket,surface}=result;
    rematch=unit=>driveCommand(session,{action:'surfaceMatch',path,ticket,surface,labels:['규격','단위'],
      ...(edit?{record:rec,scopeHash:digest(JSON.stringify([rec,'',spec,unit]))}:{})},()=>now,
      model({assignments:[edit?{label:'단위',slot:'값칸2'}:{label:'규격',slot:'값칸1'}]}));
    const match=await rematch('EA');
    return {path,ticket,proof,...match};
  };
  const prepare=async p=>({...p,...await call('surfaceReview',p)});
  const approve=(p,when,user)=>call('surfaceApprove',{...p,confirmed:true},when,user);
  const draft=await plan(),a=await prepare(draft);
  assert.equal((await ref.get()).exists,false);
  await assert.rejects(approve({...a,proof:'b'.repeat(64)}),abort);
  await assert.rejects(approve({...a,path:'/support/vehicles'}));
  await assert.rejects(approve({...a,fields:[{label:'규격',value:'다른 규격'}]}),abort);
  await assert.rejects(approve({...a,record:rec}));
  await assert.rejects(approve(a,now+300001),abort);
  await assert.rejects(approve(a,now,{auth:{uid:'cy-agent-demo-manager',token:{}}}));
  await assert.rejects(call('surfaceApprove',{...a,confirmed:false}),abort);
  await assert.rejects(call('surfaceCheck',a),abort);
  const {path,ticket,review,match}=a;
  await call('surfaceReset',{path,ticket,review,match});
  await assert.rejects(approve(a),abort);
  const b=await prepare(draft);
  await settings.update({'pos_dev.menu':[]});
  try{await assert.rejects(approve(b));}finally{await settings.update({'pos_dev.menu':menus});}
  await call('surfaceCancel',{path,ticket});
  await assert.rejects(approve(b),abort);
  assert.equal((await ref.get()).exists,false);
  const candidate=await prepare(await plan());
  const race=await Promise.allSettled([approve(candidate),approve(candidate)]);
  assert.equal(race.filter(t=>t.status==='fulfilled'&&t.value.approved).length,1);
  assert.equal((await ref.get()).exists,false);
  assert.equal((await call('surfaceCheck',candidate)).state,'unverified');
  // Only the original page may persist the value. Simulate that page in the isolated emulator.
  await ref.set({spec,unit:'EA'});
  assert.equal((await call('surfaceCheck',candidate)).state,'matched');
  await assert.rejects(prepare(await plan()),{code:'invalid-argument'});
  const edit=await prepare(await plan(true));
  await ref.update({unit:'PAIR'});
  await assert.rejects(approve(edit),abort);
  await assert.rejects(rematch('EA'),abort);
  assert.equal((await ref.get()).get('unit'),'PAIR');
  const latest=await prepare({path,ticket:edit.ticket,proof,...await rematch('PAIR')});
  await assert.rejects(approve(edit),abort);
  assert.equal((await approve(latest)).verify,true);
  await ref.update({unit:'BOX'});
  assert.equal((await call('surfaceCheck',latest)).state,'unverified');
  await ref.update({unit:'SET'});
  assert.equal((await call('surfaceCheck',latest)).state,'matched');
  await assert.rejects(approve(latest),abort);
  const session=await currentAgent(ctx);
  const expense=await driveCommand(session,{action:'drivePlan',question:'이 화면에서 내용 “가상 배송”, 금액 “12,800” 등록해줘',
    current:'/support/expense-claim-input'},()=>now,model({menu:'m0',mode:'add',title:'',target:'',priority:'',day:'',detail:'',query:'',category:''}));
  assert.equal(expense.path,'/support/expense-claim-input');
  const matchInput={action:'surfaceMatch',path:expense.path,ticket:expense.ticket,surface:expense.surface,labels:['금액','내용']};
  const pick=model({assignments:[{label:'금액',slot:'값칸2'},{label:'내용',slot:'값칸1'}]});
  await assert.rejects(driveCommand(session,matchInput,()=>now,pick),abort);
  const scopeHash=digest(JSON.stringify(['otherExpense','etc','t1','','']));
  const pairs=await driveCommand(session,{...matchInput,scopeHash},()=>now,pick);
  const charge=await prepare({path:expense.path,ticket:expense.ticket,proof,...pairs});
  assert.equal((await approve(charge)).verify,true);
  const row=db.doc('team_expense_claims/surface-claim');
  await row.set({claimType:'otherExpense',payerTeamId:'t2',category:'etc',amount:12800,description:'가상 배송'});
  assert.equal((await call('surfaceCheck',charge)).state,'unverified');
  await row.update({payerTeamId:'t1'});
  assert.equal((await call('surfaceCheck',charge)).state,'matched');
  console.log('PASS original expense scope, different team, formatted currency and same-team receipt');
  const sitePath='/jeonkuk/site-registration',siteTitle='가상 현장 등록 대조';
  const site=await driveCommand(session,{action:'drivePlan',question:'현장 등록 화면에 현장명 “'+siteTitle+'”을 추가해줘',
    current:sitePath},()=>now,model({menu:'m0',mode:'add',title:'',target:'',priority:'',day:'',detail:'',query:'',category:''}));
  assert.equal(site.path,sitePath);
  const sitePair=await driveCommand(session,{action:'surfaceMatch',path:site.path,ticket:site.ticket,surface:site.surface,
    labels:['현장명','현장주소']},()=>now,model({assignments:[{label:'현장명',slot:'값칸1'}]}));
  const siteCandidate=await prepare({path:sitePath,ticket:site.ticket,proof,...sitePair});
  const doc=db.doc('sites/qa-six-site');
  assert.equal((await doc.get()).exists,false);
  assert.equal((await approve(siteCandidate)).verify,true);
  await doc.create({name:siteTitle,companyId:'home',status:'active',address:'비공개 주소'});
  assert.equal((await call('surfaceCheck',siteCandidate)).state,'matched');
  const directory=await call('menuReport',{path:sitePath,scope:{month:'',team:'',site:''}});
  assert.ok(directory.rows.some(r=>r.cells[0]===siteTitle));
  assert.doesNotMatch(JSON.stringify(directory),/비공개 주소/);
  console.log('PASS 4. site form, review, approval, original record evidence and directory');
  console.log('PASS native screen planning, matching, edit revision, approval race, no pre-write, expiry, revocation, cancellation and original readback');
};
