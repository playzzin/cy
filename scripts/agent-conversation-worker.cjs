// Test-only IPC bridge. Keep the Admin SDK outside jsdom and only expose lab actions.
const assert=require('node:assert/strict');
const workspace='../functions/lib/aiWorkspace';
module.exports=async({db,ctx,handleWorkHub})=>{
  assert.equal(process.env.GCLOUD_PROJECT,'demo-cy-agent-chat');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8380');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9399');
  assert(process.send&&process.env.CY_AGENT_CONVERSATION==='1');
  const uid=ctx.auth.uid,now=Date.parse('2027-01-12T10:00:00+09:00');
  await require('./seed-agent-operations-lab.cjs').seed(db);
  await require('./seed-agent-menu-reports.cjs').seed(now);
  await require(workspace+'/monthlySupport/access').seed(now);
  const menus=db.doc('settings/menus_v12');
  const visible=(await menus.get()).get('pos_leader.menu');
  await menus.update({'pos_leader.menu':[...visible,{text:'가상 팀장 전용',path:'/lab/only-leader'}]});
  const {fixtureReports,fixturePlan}=require(workspace+'/fixtures');
  const {saveAnalysis}=require(workspace+'/savedAnalyses');
  const {handleAiWorkspace}=require(workspace);
  const plan={...fixturePlan(),comparison:null,report:{...fixturePlan().report,splitByGroup:true,format:'both'}};
  let items=saveAnalysis([],{name:'이전 8월',period:'fixed'},plan,new Date('2026-12-03'));
  items=saveAnalysis(items,{name:'최근 8월',period:'fixed'},plan,new Date('2026-12-11'));
  await db.doc('server_settings/ai_workspace/saved_analyses/'+uid).set({version:1,items});
  // Dates in the chat are fixed. The saved-run endpoint resolves the actual KST month.
  const current=new Date(Date.now()+32400000).toISOString().slice(0,7)+'-01';
  const r=fixtureReports()[0];
  for(const [id,date] of [['test-a','2026-12-05'],['test-b','2026-12-05'],['test-c','2026-12-06'],['current',current]]){
    const workers=id==='current'?r.workers:[{...r.workers[0],workerId:'chat-w',name:'가상대화',manDay:1}];
    await db.doc('daily_reports/'+id).create({...r,id,workers,companyId:'home',date,status:'confirmed'});
  }
  await db.doc('gemini_usage_logs/conversation').create({actorUid:uid,createdAt:new Date(now-1000),feature:'ai-workspace',source:'server',status:'error',errorCode:'HTTP_429'});
  const allowed=new Set(['list','agentInquiry','agentSheetAccess','agentBench','agentBenchRead','agentBenchApprove','agentBenchFile']);
  const analysis=new Set(['saved-run','export','verify-delivery']);
  const respond=async input=>{
    if(analysis.has(input.action))return handleAiWorkspace(input,ctx);
    assert(allowed.has(input.action),'Unexpected action '+input.action);
    return handleWorkHub(input,ctx,undefined,()=>now);
  };
  await new Promise(resolve=>{
    process.once('disconnect',resolve);
    process.on('message',async({n,input})=>{
      try{
        const value=await respond(input);
        // Inspect the exact generated file, separately from the application response.
        let pages;
        if(value?.contentType==='application/pdf'&&value.base64){
          const {PDFParse}=require('../functions/node_modules/pdf-parse');
          const pdf=new PDFParse({data:Uint8Array.from(Buffer.from(value.base64,'base64'))});
          try{pages=(await pdf.getText()).pages.map(page=>page.text.replace(/\s/g,''));}
          finally{await pdf.destroy();}
        }
        if(process.connected)process.send({n,value,pages});
      }catch(e){if(process.connected)process.send({n,error:e.message});}
    });
    process.send({n:0,value:{now}});
  });
};
