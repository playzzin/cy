const assert=require('node:assert/strict');
const {fixturePlan}=require('../functions/lib/aiWorkspace/fixtures');
const {saveAnalysis}=require('../functions/lib/aiWorkspace/savedAnalyses');
const {handleAiWorkspace}=require('../functions/lib/aiWorkspace');
module.exports=async({db,ctx,handleWorkHub})=>{
  assert.equal(process.env.GCLOUD_PROJECT,'demo-cy-agent-chat');
  assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/);
  const now=Date.parse('2027-01-12T10:00:00+09:00'),month='2026-12',uid=ctx.auth.uid;
  const action='agentInquiry',run=(kind,input={})=>handleWorkHub({action,kind,month,...input},ctx,undefined,()=>now);
  const access=async(context,output)=>handleWorkHub({action:'agentSheetAccess',output},context,undefined,()=>now);
  assert.deepEqual(await access(ctx,true),{allowed:true});
  await assert.rejects(access({auth:{uid:'cy-agent-demo-leader',token:{}}},false));
  const worker=await run('workerDays');
  assert(worker.sheet.choices.length>0);
  const pick=worker.sheet.choices[0].value;
  const selected=await run('workerDays',{pick,previous:worker.id});
  assert(selected.sheet.rows.length);
  await assert.rejects(run('workerDays',{pick,previous:worker.id}));
  const narrowed=await run('workerDays',{part:'duplicates',previous:selected.id});
  assert(narrowed.sheet.rows.every(r=>r[4]==='확인 필요'));
  await assert.rejects(run('workerDays',{pick:'not-an-option',previous:narrowed.id}));
  const ext=await run('externalSides');
  const one=await run('externalSides',{pick:'1팀',previous:ext.id});
  assert.equal(one.sheet.rows.length,2);
  // The preceding source-edit simulation changes unit prices. Derive the
  // expected sum from the persisted rows, independent of the report builder.
  const entries=(await require('../functions/lib/aiWorkspace/monthlySupport/access').lab().collection('months').doc(month).get()).get('entries');
  for(const [part,side,from,to] of [['outgoing','간 곳','t1','outside'],['incoming','온 곳','outside','t1']]){
    const amount=entries.filter(v=>v.from===from&&v.to===to).reduce((s,v)=>s+Math.round(v.units*v.rate)+v.expense,0);
    const parent=await run('externalSides');
    const dir=await run('externalSides',{pick:'1팀',part,previous:parent.id});
    assert.equal(dir.sheet.rows.length,1);
    assert.equal(dir.sheet.rows[0][1],side);
    assert.equal(dir.sheet.rows[0][6],amount);
    await assert.rejects(run('externalSides',{part:'',previous:dir.id}));
    const opposite=part==='incoming'?'outgoing':'incoming';
    const switched=await run('externalSides',{pick:'1팀',previous:dir.id,part:opposite});
    assert.deepEqual(switched.sheet.rows,one.sheet.rows.filter(r=>r[1]!==side));
    await assert.rejects(run('externalSides',{pick:'2팀',previous:switched.id,part}));
    for(const pick of ['', '1팀']){
      const all=await run('externalSides',{part});
      assert.deepEqual(all.sheet.rows,ext.sheet.rows.filter(r=>r[1]===side));
      await assert.rejects(run('externalSides',{previous:all.id,part:''}));
      await assert.rejects(run('externalSides',{previous:all.id,part:opposite,pick:'99팀'}));
      const result=await run('externalSides',{previous:all.id,part:opposite,pick});
      assert.deepEqual(result.sheet.rows,ext.sheet.rows.filter(r=>r[1]!==side&&(!pick||r[0]===pick)));
      if(pick)await assert.rejects(run('externalSides',{previous:result.id,part,pick:'2팀'}));
    }
  }
  assert.deepEqual(one.sheet.rows.map(r=>r.slice(0,2)),[['1팀','간 곳'],['1팀','온 곳']]);
  const sides=await run('internalMatch');
  assert(sides.sheet.rows.length>0);
  const diff=await run('internalMatch',{part:'differences',previous:sides.id});
  assert.deepEqual(new Set(diff.sheet.rows.map(r=>r[7])),new Set(['차이','간 곳 누락','온 곳 누락']));
  assert.equal(diff.sheet.rows.find(r=>r[7]==='차이')[6],0.5);
  const counterpart=require('../functions/lib/aiWorkspace/monthlySupport/access').lab().collection('receiving_submissions').doc(month);
  const papers=(await counterpart.get()).get('submissions');
  await counterpart.update({submissions:papers.map(r=>r.id==='IN1'?{...r,units:1}:r)});
  await assert.rejects(run('internalMatch',{previous:diff.id,part:'differences'}));
  const fresh=await run('internalMatch');
  assert(fresh.sheet.rows.some(r=>r[7]==='일치'&&r[8].includes('IN1')));
  await counterpart.update({submissions:papers});
  const ref=db.doc('server_settings/ai_workspace/saved_analyses/'+uid);
  const past=(await ref.get()).data();
  const plan={...fixturePlan(),comparison:null,report:{...fixturePlan().report,splitByGroup:true,format:'both'}};
  let items=saveAnalysis([],{name:'이전 8월',period:'fixed'},plan,new Date('2026-12-03'));
  items=saveAnalysis(items,{name:'최근 8월',period:'fixed'},plan,new Date('2026-12-11'));
  await ref.set({version:1,items});
  const list=await run('savedList');
  assert.equal(list.sheet.rows.length,2);
  const latest=await run('savedList',{previous:list.id,part:'latest'});
  assert.equal(latest.sheet.rows[0][1],'최근 8월');
  assert.equal(latest.sheet.choices.length,0);
  const choose=await run('savedMonth',{month:'2027-01'});
  assert.equal(choose.sheet.choices.length,2);
  const selectedItem=items[0];
  const executed=await handleAiWorkspace({action:'saved-run',id:selectedItem.id,revision:selectedItem.revision,thisMonth:true},ctx);
  assert.equal(executed.result.plan.range.startDate,new Date(Date.now()+32400000).toISOString().slice(0,7)+'-01');
  assert(executed.result.plan.report.title.includes(executed.result.plan.range.startDate.slice(0,7)));
  const {fixtureReports}=require('../functions/lib/aiWorkspace/fixtures');
  const source=db.doc('daily_reports/s003-repeat');
  const current=executed.result.plan.range.startDate;
  await source.create({...fixtureReports()[0],id:source.id,companyId:'home',date:current,status:'confirmed'});
  try{
    await assert.rejects(handleAiWorkspace({action:'verify-delivery',resultId:executed.result.id},ctx));
    const {result}=await handleAiWorkspace({action:'saved-run',id:selectedItem.id,revision:selectedItem.revision,thisMonth:true},ctx);
    assert.equal(result.totals.manDay,executed.result.totals.manDay+1.5);
    assert.equal(result.totals.amount,executed.result.totals.amount+320000);
    assert.equal(result.plan.report.splitByGroup,true);
    assert.equal(result.plan.report.format,'both');
    assert.equal(result.plan.groupBy,'site');
    for(const format of ['xlsx','pdf']){
      const file=await handleAiWorkspace({action:'export',resultId:result.id,format,delivery:true},ctx);
      assert.equal(file.verifiedId,result.id);
      const raw=Buffer.from(file.base64,'base64');
      if(format==='xlsx'){
        const Excel=require('../functions/node_modules/exceljs'), workbook=new Excel.Workbook();
        await workbook.xlsx.load(raw);
        assert.equal(workbook.getWorksheet('요약').getCell('B2').value,result.totals.manDay);
        assert.equal(workbook.getWorksheet('요약').getCell('B5').value,result.totals.amount);
        assert(workbook.getWorksheet('A현장').rowCount>=3);
        assert(workbook.getWorksheet('기준').getCell('B6').text.startsWith(current));
      }else{
        const {PDFParse}=require('../functions/node_modules/pdf-parse');
        const pdf=new PDFParse({data:Uint8Array.from(raw)});
        try{
          const doc=(await pdf.getText()).text.replace(/\s/g,'');
          assert(doc.includes(current)&&doc.includes('일보산출액'+result.totals.amount.toLocaleString('ko-KR')+'원'));
        }finally{await pdf.destroy();}
      }
    }
    await assert.rejects(handleAiWorkspace({action:'saved-run',id:selectedItem.id,revision:selectedItem.revision+1,thisMonth:true},ctx));
    const reduced=saveAnalysis(items,{name:selectedItem.name,period:'fixed'},
      {...plan,report:{...plan.report,includeAmount:false,includeDetails:false}},new Date(selectedItem.updatedAt));
    await ref.set({version:1,items:reduced});
    const options=await run('savedMonth',{month:'2027-01'});
    const limited=options.sheet.choices.find(c=>c.label.includes('금액 제외'));
    assert.equal(limited.value,reduced[0].id+'@'+reduced[0].revision);
    const compact=(await handleAiWorkspace({action:'saved-run',id:reduced[0].id,revision:reduced[0].revision,thisMonth:true},ctx)).result;
    for(const format of ['xlsx','pdf']){
      const file=await handleAiWorkspace({action:'export',resultId:compact.id,format,delivery:true},ctx);
      const raw=Buffer.from(file.base64,'base64');
      if(format==='xlsx'){
        const Excel=require('../functions/node_modules/exceljs'), book=new Excel.Workbook();
        await book.xlsx.load(raw);
        assert.equal(book.getWorksheet('상세'),undefined);
        assert.equal(book.getWorksheet('A현장').rowCount,2);
        assert.doesNotMatch(JSON.stringify(book.worksheets.map(s=>s.getSheetValues())),/s003-repeat|단가\(원\)|일보 산출액/);
      }else{
        const {PDFParse}=require('../functions/node_modules/pdf-parse');
        const pdf=new PDFParse({data:Uint8Array.from(raw)});
        try{assert.doesNotMatch((await pdf.getText()).text.replace(/\s/g,''),/s003-repeat|일보산출액/);}
        finally{await pdf.destroy();}
      }
    }
    console.log('PASS S003 source change, preserved layout, current-month Excel group and PDF reopened, stale revision denied');
  }finally{await source.delete();}
  assert.equal((await ref.get()).data().items[0].plan.range.startDate,'2026-08-01');
  if(past)await ref.set(past);else await ref.set({version:1,items:[]});
  const log=db.collection('gemini_usage_logs').doc('inquiry-failure');
  await log.create({actorUid:uid,createdAt:new Date(now-1000),feature:'ai-workspace',source:'server',status:'error',errorCode:'HTTP_429'});
  const w=await run('weekUsage',{month:'2027-01'});
  const failed=await run('weekUsage',{month:'2027-01',part:'failures',previous:w.id});
  assert(failed.sheet.rows.some(r=>r[0]==='HTTP_429'));
  const menus=await run('roleMenu');
  assert(menus.sheet.rows.length>0);
  const alone=await run('roleMenu',{part:'leaderOnly',previous:menus.id});
  assert(alone.sheet.rows.every(r=>r[2]==='팀장'));
  await assert.rejects(handleWorkHub({action,kind:'roleMenu',month},{auth:{uid:'cy-agent-demo-leader',token:{}}},undefined,()=>now));
  await require('./test-agent-bench.cjs')({db,ctx,handleWorkHub,now});
  console.log('PASS personal-day selection, paired support, persisted filters, source rerun, usage and roles');
};
