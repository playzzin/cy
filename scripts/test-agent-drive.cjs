const assert=require('node:assert/strict');
module.exports=async function testDrive({db,ctx,now,handleWorkHub}){
  assert.equal(process.env.GCLOUD_PROJECT,'demo-cy-agent-chat');
  const {driveCommand}=require('../functions/lib/aiWorkspace/screenDrive');
  const {currentAgent}=require('../functions/lib/aiWorkspace/positionPolicy');
  const {visibleRoutes}=require('../functions/lib/aiWorkspace/screenRoute');
  const settings=db.doc('settings/menus_v12');
  const menus=(await settings.get()).get('pos_dev.menu');
  const allowed=visibleRoutes(menus);
  const call=(action,values,at=now,user=ctx)=>handleWorkHub({action,...values},user,undefined,()=>at);
  const plan=async (question,path,params={})=>driveCommand(await currentAgent(ctx),{action:'drivePlan',question},()=>now,
    async make=>{
      const guide=make('test').systemInstruction.parts[0].text.split('\n메뉴 ').at(-1);
      const list=JSON.parse(guide);
      const item=list.find(([,name])=>allowed.some(l=>l.text===name&&l.path===path));
      assert(item,'Planner saw the destination '+path);
      return {model:'test',proposal:{menu:item[0],mode:'add',title:'값칸1',target:'',priority:'',day:'',detail:'',query:'',category:'',...params}};
    });
  const request=({ticket,path,fields})=>({ticket,path,fields});
  const review=p=>call('driveReview',request(p));
  const authorize=async p=>({...request(p),confirmed:true,review:(await review(p)).review});
  const abort={code:'aborted'};
  const invalid={code:'invalid-argument'};
  const open=await plan('할 일 화면 열어줘','/todo',{mode:'open',title:''});
  assert(!open.ticket);
  const search=await plan('할 일에서 “점검”을 검색해줘','/todo',{mode:'search',title:'',query:'값칸1'});
  assert.equal(search.query,'점검');assert(!search.ticket);
  for(const [menu,path,collection,extra,args] of [
    ['할 일','/todo','tasks','내일까지 긴급, 설명 “검토”',{day:'내일',priority:'긴급',detail:'값칸2'}],
    ['스마트 메모','/memos','smart_memos','내용 “준비”',{detail:'값칸2'}],
    ['회사 등록','/database/company-db','companies','협력사로',{category:'협력사'}],
    ['외부 지원팀','/manpower/team-management','teams','',{}],
  ]){
    const title='가상 화면 '+menu;
    const q=menu+' “'+title+'” '+extra+' 등록해줘';
    const draft=()=>plan(q,path,args);
    const lookup=()=>db.collection(collection).where(args.detail?'title':'name','==',title).get();
    const p=await draft();
    assert.equal(p.path,path);
    assert.equal(p.fields.title,title);
    if(path==='/todo')assert.equal(p.fields.date,'2027-02-02');
    const a=await authorize(p);
    assert((await lookup()).empty);
    await assert.rejects(call('driveCommit',{...a,confirmed:false}),abort);
    await assert.rejects(call('driveCommit',{...a,record:'wrong'}),invalid);
    await assert.rejects(call('driveCommit',{...a,fields:{...a.fields,role:'admin'}}),invalid);
    await assert.rejects(call('driveCommit',{...a,fields:{...a.fields,title:'수정값'}}),abort);
    await assert.rejects(call('driveCommit',{...a,path:path==='/todo'?'/memos':'/todo'}),abort);
    await assert.rejects(call('driveCommit',a,now+300001),abort);
    await assert.rejects(call('driveCommit',a,now,{auth:{uid:'cy-agent-demo-manager',token:{}}}));
    const newApproval=await authorize(p);
    await assert.rejects(call('driveCommit',a),abort);
    await call('driveCancel',{path,ticket:p.ticket});
    await assert.rejects(call('driveCommit',newApproval),abort);
    assert((await lookup()).empty);
    const valid=await draft();
    const b=await authorize(valid);
    const inspect=({ticket,path,fields,review},before)=>call('driveInspect',{ticket,path,fields,review,...(before?{before}:{})});
    assert.equal((await inspect(b)).state,'pending');
    await assert.rejects(inspect({...b,review:'other'}),abort);
    const alternate=await authorize(await draft());
    assert((await lookup()).empty);
    const saved=await call('driveCommit',b);
    assert(saved.verified&&!saved.repeated);
    assert.deepEqual(await inspect(b),{state:'saved',record:saved.record,canUndo:false});
    await assert.rejects(call('driveUndo',{...b,before:p.fields}),abort);
    const replay=await call('driveCommit',b);
    assert(replay.verified&&replay.repeated&&saved.record===replay.record);
    await assert.rejects(call('driveCommit',alternate),invalid);
    const rows=await lookup();
    assert.equal(rows.size,1);
    const initial=rows.docs[0];
    if(path==='/todo')assert.equal(initial.get('automation.autoRun'),false);
    if(path==='/memos')assert.equal(initial.get('scope'),'private');
    if(path.includes('team-'))assert.equal(initial.get('companyName'),'외부팀');
    if(path.includes('company-'))assert.equal(initial.get('type'),'협력사');
    const edit=()=>plan(menu+' “'+title+'”을 “'+title+' 변경”으로 수정해줘',path,{mode:'edit',target:'값칸1',title:'값칸2'});
    const editing=await edit();
    const first=await authorize(editing),second=await authorize(await edit());
    const updated=await call('driveCommit',first);
    assert.equal(updated.record,saved.record);assert(updated.verified);
    await assert.rejects(call('driveCommit',second),abort);
    const after=await initial.ref.get();
    assert.equal(after.get(args.detail?'title':'name'),title+' 변경');
    if(args.detail)assert.equal(after.get(path==='/todo'?'description':'content'),p.fields.detail);
    assert.equal((await call('driveCommit',b)).verified,false);
    await assert.rejects(inspect(b),abort);
    const undo={...first,before:editing.before};
    assert.equal((await inspect(first,editing.before)).canUndo,true);
    await assert.rejects(call('driveUndo',{...undo,confirmed:false}),invalid);
    await assert.rejects(call('driveUndo',{...undo,before:{...editing.before,title:'변조'}}),abort);
    await assert.rejects(call('driveUndo',undo,now+600001),abort);
    await assert.rejects(call('driveUndo',undo,now,{auth:{uid:'cy-agent-demo-manager',token:{}}}));
    assert.equal((await call('driveUndo',undo)).repeated,false);
    assert.equal((await call('driveUndo',undo)).repeated,true);
    assert.equal((await inspect(first,editing.before)).state,'undone');
    await assert.rejects(call('driveCommit',first),abort);
    const back=await initial.ref.get();
    assert.equal(back.get(args.detail?'title':'name'),title);
    if(args.detail)assert.equal(back.get(path==='/todo'?'description':'content'),p.fields.detail);
    const again=await edit(),final=await authorize(again);
    await call('driveCommit',final);
    // A write outside this job invalidates reversal even when display fields still match.
    await initial.ref.update({otherRevision:1});
    await assert.rejects(inspect(final,again.before),abort);
    await assert.rejects(call('driveUndo',{...final,before:again.before}),abort);
    assert.equal((await initial.ref.get()).get('otherRevision'),1);
    console.log('PASS recovery',path,'pending proof, readback, bound rollback, replay, later change');
    console.log('PASS screen drive',path,'cancel, review, expiry, consent, ownership, replay, two edits, readback');
  }
  const blocked=await authorize(await plan('할 일 “권한 재확인” 추가','/todo'));
  await settings.update({'pos_dev.menu':[{hidden:true,sub:menus}]});
  try{await assert.rejects(call('driveCommit',blocked),{code:'permission-denied'});}
  finally{await settings.update({'pos_dev.menu':menus});}
  assert((await db.collection('tasks').where('title','==','권한 재확인').get()).empty);
  console.log('PASS screen drive permission revoked after review',allowed.length,'visible menu routes');
};
