// Only inside the dedicated emulator regression. The month is isolated from other scenarios.
const assert=require('node:assert/strict');
const Excel=require('../functions/node_modules/exceljs');
const {PDFDocument}=require('../functions/node_modules/pdf-lib');
module.exports=async({db,call,start,step,file,inspect,messages})=>{
  assert.equal(process.env.GCLOUD_PROJECT,'demo-cy-agent-chat');
  assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/);
  const make=(n,team,site,id=team)=>db.doc('daily_reports/six-'+n).create({companyId:'home',status:'confirmed',
    date:'2026-11-1'+n,siteId:'lab-site-'+id,siteName:site+'현장',teamId:'lab-team-'+id,teamName:team+'팀',
    workers:[{workerId:'six-hidden-'+n,name:'가상 입력',manDay:n}]});
  await make(1,1,'A');await make(2,2,'B');await make(3,3,'C');await make(4,1,'A');
  const total=r=>r.reports[0].totals.at(-1);
  const all=await step(await start('11월 팀별 공수 보여줘',['team']));
  assert.equal(total(all),10);
  const two=await step(await start('그중 1팀이랑 3팀만',['team'],all.id));
  assert.equal(total(two),8);
  const one=await step(await start('3팀은 빼줘',['team'],two.id));
  assert.equal(total(one),5);
  const exclude=await step(await start('2팀은 빼고 보여줘',['team'],all.id));
  assert.equal(total(exclude),8);
  for(const q of ['그중 2팀만','이 중 1팀과 2팀만 엑셀로','그 결과 중 2팀만 할 일에 남겨줘'])
    await assert.rejects(start(q,['team'],exclude.id),/범위 밖/);
  assert.equal(total(await step(await start('2팀도 다시 포함해줘',['team'],exclude.id))),10);
  const sites=await step(await start('11월 A현장과 B현장만 현장별 공수 보여줘',['site']));
  assert.equal(total(sites),7);
  const a=await step(await start('B현장은 빼줘',['site'],sites.id));
  assert.equal(total(a),5);
  assert.equal(total(await step(await start('B현장도 다시 포함해줘',['site'],a.id))),7);
  const out=await step(await step(await start('그 결과를 엑셀과 PDF로',['site','excel','pdf'],sites.id)),'excel','pdf');
  const book=new Excel.Workbook();
  await book.xlsx.load(Buffer.from((await file(out,'xlsx')).base64,'base64'));
  assert.match(JSON.stringify(book.worksheets.at(-1).getSheetValues()),/A현장·B현장/);
  assert.doesNotMatch(JSON.stringify(book.worksheets[1].getSheetValues()),/C현장/);
  assert.equal((await PDFDocument.load(Buffer.from((await file(out,'pdf')).base64,'base64'))).getPageCount(),2);
  await make(5,1,'A',9);
  for(const q of ['11월 1팀과 3팀만 팀별 공수','11월 A현장과 C현장만 팀별 공수'])
    await assert.rejects(step(await start(q,['team'])),/직접 선택/);
  await assert.rejects(file(out,'pdf'));
  console.log('PASS 1. subset, exclusions, re-include, duplicate names, exact XLSX rows and PDF invalidation');
  const rows=await step(await start('11월 현장별 공수',['site']));
  const selected={previous:rows.id,selection:{key:'site',ids:['lab-site-1','lab-site-2']}};
  const pick=(question)=>call('agentStart',{...selected,question},['site','excel']);
  await assert.rejects(pick('선택한 세 현장만 뽑아줘'),/개수/);
  await assert.rejects(call('agentStart',{...selected,question:'체크한 현장만',selection:{key:'site',ids:['not-selected']}}));
  const pinned=await step(await step(await pick('지금 선택한 두 현장만 자료로 뽑아줘')),'excel');
  assert.equal(pinned.selectionCount,2);
  assert.equal(pinned.scope.month,'2026-11');
  assert.equal(total(pinned),7);
  assert.deepEqual(pinned.reports[0].rows.map(r=>r.id),selected.selection.ids);
  await file(pinned,'xlsx');
  await db.doc('daily_reports/six-5').update({note:'원본 변경'});
  await assert.rejects(file(pinned,'xlsx'),{code:'aborted'});
  console.log('PASS 2. checked IDs, ambiguous names, period, mismatched count, source invalidation');
  await db.doc('schedule_confirmation_boards/2026-11-21').create({companyId:'home',date:'2026-11-21',status:'confirmed',
    assignments:[[1,1,'A',1],[9,1,'B',2],[2,2,'A',9],[3,3,'C',3]].map(([id,t,s,i])=>({teamId:'t'+id,teamName:t+'팀',siteName:s+'현장',siteId:'s'+i}))});
  for(const q of ['11월 1팀과 3팀만 확정 배정 보여줘','11월 A현장과 C현장만 확정 배정 보여줘'])
    await assert.rejects(step(await start(q,['calendar'])),/직접 선택/);
  assert.equal((await step(await start('11월 B현장과 C현장만 확정 배정 보여줘',['calendar']))).reports[0].rows.length,2);

  const plan=['card','excel','draftMemo'];
  const card=await step(await start('지난달 카드 청구를 엑셀로 만들고 메모에 남겨줘',plan));
  await call('agentPause',{id:card.id});
  await assert.rejects(step(card,'excel'));
  const modified=await call('agentRevise',{id:card.id,question:'그중 식대만'},plan);
  await assert.rejects(inspect(card));
  await assert.rejects(step(modified));
  const resume=await call('agentResume',{id:modified.id});
  const meal=await step(await step(await step(resume),'excel'),'draftMemo');
  assert.ok(meal.reports[0].rows.length&&meal.reports[0].rows.every(r=>r.cells[2]==='현장 식대'));
  assert.equal(total(meal),12000*meal.reports[0].rows.length);
  await file(meal,'xlsx');
  await call('agentPause',{id:meal.id});
  const old={id:meal.id,turn:meal.turn,proof:meal.handoff.proof,confirmed:true};
  await assert.rejects(call('agentCommit',old));
  const restored=await call('agentResume',{id:meal.id});
  assert.notEqual(restored.handoff.proof,old.proof);
  await assert.rejects(call('agentCommit',{...old,id:restored.id}));
  await assert.rejects(file(meal,'xlsx'));
  assert.equal(restored.turn,meal.turn);
  console.log('PASS 3. pause, revise, re-read meal expenses, resume, revoke old files and approval');
  const style={key:'team',period:'지난달',format:'화면',sort:'amount'};
  const readStyle=()=>call('agentStyleRead',{});
  const initial=await readStyle();
  const save={revision:initial.revision,confirmed:true,style};
  await assert.rejects(call('agentStyleSave',{...save,style:{...style,question:'가상 입력'}}));
  await call('agentStyleSave',save);
  await assert.rejects(call('agentStyleSave',save),{code:'aborted'});
  const stored=await readStyle();
  assert.deepEqual(stored.style,style);
  const fresh=await step(await start('지난번처럼',['team']));
  assert.equal(fresh.scope.month,'2026-12');
  const values=fresh.reports[0].rows.map(r=>r.cells.at(-1));
  assert.deepEqual(values,[...values].sort((a,b)=>b-a));
  await call('agentStyleOff',{revision:stored.revision,confirmed:true});
  await assert.rejects(start('지난번처럼',['team']));
  await call('agentStyleDelete',{revision:(await readStyle()).revision,confirmed:true});
  assert.equal((await readStyle()).style,undefined);
  // Run the actual settings transactions with only one permission removed.
  const {styleCommand}=require('../functions/lib/aiWorkspace/agentLoop/style');
  const {watch:watchCommand}=require('../functions/lib/aiWorkspace/agentLoop/watch');
  const full={save:true,output:true,routes:{card:'/card',daily:'/daily',calendar:'/calendar'}};
  const prefs=(grant,action='agentStyleRead',params={},uid='fixture-one',role='role-one')=>
    db.runTransaction(tx=>styleCommand(tx,uid,role,grant,{action,...params}));
  const cardStyle={...style,key:'card',format:'엑셀'};
  for(const revoked of [{...full,routes:{}},{...full,output:false}]){
    await prefs(full,'agentStyleSave',{revision:(await prefs(full)).revision,style:cardStyle,confirmed:true});
    assert.equal((await prefs(full,undefined,{},'fixture-two')).style,undefined);
    assert.equal((await prefs(full,undefined,{},'fixture-one','role-two')).style,undefined);
    const masked=await prefs(revoked);
    assert.deepEqual(Object.keys(masked).sort(),['enabled','restricted','revision']);
    assert.ok(masked.restricted&&masked.enabled);
    await assert.rejects(prefs(revoked,'agentStyleSave',{revision:masked.revision,style:cardStyle,confirmed:true}));
    await prefs(revoked,'agentStyleOff',{confirmed:true,revision:masked.revision});
    const recovered=await prefs(full);
    assert.equal(recovered.enabled,false);
    assert.deepEqual(recovered.style,cardStyle);
    await prefs(revoked,'agentStyleDelete',{confirmed:true,revision:(await prefs(revoked)).revision});
    assert.equal((await prefs(full)).style,undefined);
  }
  console.log('PASS 8. revoked menu/output, off, restore disabled, delete, user and role isolation');
  console.log('PASS 8. preferences, reject free text, stale revision, fresh query, sort, off and delete');
  const watch=()=>call('agentWatch',{});
  const off=await watch();
  assert.equal(off.enabled,false);
  const next={revision:off.revision,confirmed:true,rule:{hour:0,daily:true,duplicate:false,gap:false}};
  const alertFor=(grant,action='agentWatch',params={})=>db.runTransaction(tx=>
    watchCommand(tx,'fixture-one','role-one',grant,{action,...params},Date.parse('2027-01-12T02:00:00Z')));
  await alertFor(full,'agentWatchSet',{...next,revision:(await alertFor(full)).revision});
  const revoked={...full,routes:{}};
  const limited=await alertFor(revoked);
  assert.equal(limited.restricted,true);
  assert.deepEqual(limited.items,[]);
  assert.equal(limited.rule,undefined);
  await alertFor(revoked,'agentWatchOff',{confirmed:true,revision:limited.revision});
  assert.equal((await alertFor(full)).enabled,false);
  await db.doc('schedule_confirmation_boards/2027-01-12').set({date:'2027-01-12',companyId:'home',status:'confirmed',
    assignments:[{siteId:'missing-six',teamId:'t1',siteName:'A현장',teamName:'1팀'}]});
  await call('agentWatchSet',next);
  const inbox=await watch();
  assert.equal(inbox.items.length,1);
  assert.equal(inbox.items[0].count,1);
  await call('agentWatchRead',{revision:inbox.revision,id:inbox.items[0].id});
  const read=await watch();
  assert.equal(read.items[0].read,true);
  await call('agentWatchSet',{...next,revision:read.revision});
  assert.equal((await watch()).items[0].read,true);
  await call('agentWatchOff',{confirmed:true,revision:(await watch()).revision});
  assert.equal((await watch()).enabled,false);
  console.log('PASS 11. opt-in, grouped missing daily, read, stable dedup and stop');
  assert.doesNotMatch(JSON.stringify(messages),/six-hidden|lab-site-|lab-team-|가상 입력/);
};
