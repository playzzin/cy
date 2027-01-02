const assert=require('node:assert/strict');
// Only called by the isolated chat harness. Never seed/overwrite the interactive preview.
module.exports=async function testMenuActions({db,ctx,now,handleWorkHub}){
  assert.equal(process.env.GCLOUD_PROJECT,'demo-cy-agent-chat');
  const call=(action,path,mode,rest={},context=ctx,at=now)=>handleWorkHub({action,path,mode,...rest},context,undefined,()=>at);
  const menu=db.doc('settings/menus_v12');
  const list=(await menu.get()).get('pos_dev.menu');
  const flatten=rows=>rows.flatMap(m=>[...(m.path?[m.path]:[]),...flatten(m.sub||[])]);
  const paths=new Set(flatten(list));
  const {hasMenu}=require('../functions/lib/aiWorkspace/menuCommands');
  assert(paths.size>=221);
  for(const path of paths)assert(hasMenu(list,path));
  assert(!hasMenu([{hide:true,sub:[{path:'/todo'}]}],'/todo'));
  assert(!hasMenu([{path:'/reports/daily?tab=list'}],'/reports/daily?tab=input'));
  assert(!hasMenu([{roles:['admin'],path:'/todo'}],'/todo'));
  assert((await call('menuCheck','/hr/certificate','output')).allowed);
  for(const p of ['//other','/admin/does-not-exist','/todo?id=private','/todo#new','/memos?tab=private'])
    await assert.rejects(call('menuCheck',p,'read'));
  await assert.rejects(call('menuRows','/admin/console','read'));
  await assert.rejects(call('menuRows','/todo','read',{collection:'users'}));
  await assert.rejects(call('menuRows','/todo','read',{}, {auth:{uid:'cy-agent-demo-manager',token:{}}}));
  for(const p of ['/database/manpower-db','/database/manpower-db?newTab=1','/manpower/summary','/database/company-db','/site/management',
    '/manpower/team-management','/manpower/refine-workers','/manpower/refine-teams','/manpower/refine-companies','/manpower/refine-sites']){
    const view=await call('menuRows',p,'output');
    assert(view.rows.length>=2&&view.rows.every(r=>!r.editable));
    assert.doesNotMatch(JSON.stringify(view),/accountNumber|synthetic-account|phone|email/);
    await assert.rejects(call('menuPreview',p,'add',{draft:{}}));
  }
  console.log('PASS registered menu and tab access, hidden parent, unknown path, role, master fields');
  await Promise.all(['completed',' CLOSED ','마감','active','대기'].map((status,i)=>
    db.collection('sites').doc('demo-closed-check-'+i).create({name:'가상 현장 '+i,status})));
  const closed=await call('menuRows','/site/management/closed','read');
  assert.deepEqual(closed.rows.filter(r=>r.id.startsWith('demo-closed-check-')).map(r=>r.title).sort(),['가상 현장 0','가상 현장 1','가상 현장 2']);
  await db.collection('smart_memos').doc('demo-menu-shared').create({userId:ctx.auth.uid,scope:'private',isShared:true,type:'text',title:'공유 제외'});
  const privateList=await call('menuRows','/memos','read');
  assert(!privateList.rows.some(r=>r.id==='demo-menu-shared'));
  console.log('PASS closed-site status matching and exclusion of shared private legacy memos');
  for(const todo of [true,false]){
    const path=todo?'/todo':'/memos',source=todo?'tasks':'smart_memos';
    const draft={id:'',version:'',title:todo?'가상 점검 요청':'가상 개인 점검',date:todo?'2027-01-05':'',priority:todo?'보통':'medium'};
    const initial=await call('menuRows',path,'read');
    assert.equal(initial.rows.length,todo?4:2);
    assert.doesNotMatch(JSON.stringify(initial),/content|checklistItems|createdBy|userId|담당자/);
    for(const bad of [{title:'=1+2'},{title:'010-0000-0000'},{date:'2027-02-29'},{owner:'other'},{status:'완료'}]){
      await assert.rejects(call('menuPreview',path,'add',{draft:{...draft,...bad}}));
    }
    const preview=await call('menuPreview',path,'add',{draft});
    assert.equal((await call('menuRows',path,'read')).proof,initial.proof);
    const payload={draft,confirmed:true,ticket:preview.ticket};
    const inspect=()=>call('menuInspect',path,'add',{draft,ticket:preview.ticket});
    assert.equal((await inspect()).state,'pending');
    const send=(over={},at=now)=>call('menuCommit',path,'add',{...payload,...over},ctx,at);
    await assert.rejects(send({confirmed:false}));
    await assert.rejects(send({draft:{...draft,title:'변조'}}));
    await assert.rejects(send({},now+300000));
    await menu.update({'pos_dev.menu':list.map(g=>g.id==='demo-agent-menu-0'?{...g,hide:true}:g)});
    await assert.rejects(send());
    await menu.update({'pos_dev.menu':list});
    const pair=await Promise.all([send(),send()]);
    assert.deepEqual(await inspect(),{record:pair[0].record,state:'saved'});
    assert.equal(pair.filter(r=>!r.repeated).length,1);
    const after=await call('menuRows',path,'output');
    assert.notEqual(initial.proof,after.proof);
    assert.equal(after.rows.length,initial.rows.length+1);
    const target=after.rows.find(row=>row.id===pair[0].record);
    const edit={...draft,id:target.id,version:target.version,title:'가상 제목 변경',priority:todo?'긴급':'high'};
    await assert.rejects(call('menuPreview',path,'edit',{draft:{...edit,id:'demo-agent-menu-'+(todo?4:2)}}));
    const open=()=>call('menuPreview',path,'edit',{draft:edit});
    const [a,b]=await Promise.all([open(),open()]);
    assert.equal(a.before.title,draft.title);
    const save=ticket=>call('menuCommit',path,'edit',{draft:edit,confirmed:true,ticket});
    await save(a.ticket);
    await assert.rejects(save(b.ticket),{code:'aborted'});
    const doc=await db.collection(source).doc(target.id).get();
    await assert.rejects(inspect(),{code:'aborted'});
    assert.equal(doc.get('title'),edit.title);
    assert.equal(doc.get(todo?'createdById':'userId'),ctx.auth.uid);
    assert.equal(doc.get(todo?'automation.autoRun':'scope'),todo?false:'private');
    const final=await call('menuRows',path,'read');
    assert(final.rows.some(t=>t.id===target.id&&t.title===edit.title&&t.version!==edit.version));
    assert(!final.rows.some(t=>t.id==='demo-agent-menu-'+(todo?4:2)));
    console.log('PASS '+source+' preview without write, consent, expiry, retry, peer conflict, reload, private data, export proof');
  }
};
