const assert=require('node:assert/strict');
module.exports=async({db,ctx,handleWorkHub,now})=>{
  assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/);
  assert.equal(process.env.GCLOUD_PROJECT,'demo-cy-agent-chat');
  const {agentCommand,agentKeys}=require('../functions/lib/aiWorkspace/agentLoop');
  const {currentAgent}=require('../functions/lib/aiWorkspace/positionPolicy');
  assert(!Object.hasOwn(agentKeys,'agentBench'));
  await assert.rejects(handleWorkHub({action:'agentBench',job:'S025'},ctx,undefined,()=>now));
  const call=async(action,p,params={},user=ctx)=>agentCommand(await currentAgent(user),
    {action,job:p.job,...(p.id?{previous:p.id}:{}),...params},()=>now);
  const open=job=>call('agentBench',{job});
  const field=(p,k,value)=>call('agentBench',p,{field:k,value});
  const refine=p=>call('agentBench',p,{refine:true});
  const approve=p=>call('agentBenchApprove',p,{confirmed:true});
  const read=p=>call('agentBenchRead',p);
  const save=async p=>{
    assert(p.plan.approval);
    await assert.rejects(call('agentBenchApprove',p,{confirmed:false}));
    const [a,b]=await Promise.all([approve(p),approve(p)]);
    assert.equal(a.receipt,b.receipt);
    const verify=await read(p);
    assert(verify.verified&&verify.receipt===a.receipt);
    return verify;
  };
  const root=db.doc('server_settings/ai_workspace').collection('practice_sources');
  const ref=p=>root.doc(ctx.auth.uid+'_'+require('../functions/lib/aiWorkspace/bench').sourceName(p.job)+(p.job==='S004'?'':'_'+p.day));
  const data=async p=>(await ref(p).get()).data().data;
  await assert.rejects(open('S999'));
  await assert.rejects(call('agentBench',{job:'S025'},{},{auth:{uid:'cy-agent-demo-leader',token:{}}}));
  const site=await field(await open('S025'),'source','p1');
  assert.equal(site.plan.rows.length,2);
  const near=await refine(site);
  assert.deepEqual(near.plan.rows.map(r=>r[0]),['s1']);
  await assert.rejects(refine(site));
  const card=await field(await open('S026'),'source','card1');
  assert.equal(card.plan.rows.length,4);
  const mismatch=await refine(card);
  assert.equal(mismatch.plan.rows.length,2);
  const drafted=await field(mismatch,'address','registration');
  assert.equal(drafted.plan.rows[0][3],'가상로 12');
  assert.equal(drafted.plan.rows[0][4],'registration1');
  assert.equal(drafted.plan.rows[1][4],'미확정');
  await assert.rejects(approve(drafted));
  const owner=await field(await open('S027'),'company','c1');
  await assert.rejects(field(owner,'sites','p1'));
  const pending=await field(owner,'sites','p2,p3');
  const proposal=await refine(pending);
  await assert.rejects(approve(pending));
  assert.equal((await data(proposal)).sites.length,3);
  const receipt=await save(proposal);
  assert.deepEqual(receipt.evidence,['new-p2','new-p3']);
  assert.equal((await data(proposal)).sites.length,5);
  assert.equal((await field(await open('S027'),'company','c1')).plan.controls[1].options.length,0);
  const again=await refine(await field(await open('S025'),'source','p2'));
  assert(again.plan.rows.some(line=>line[0]==='new-p2'));
  const docs=await open('S021');
  assert.equal(docs.plan.rows.length,2);
  assert.deepEqual((await refine(docs)).plan.rows.map(r=>r[0]),['r1']);
  const evidence=await open('S022');
  assert.equal(evidence.plan.rows.length,3);
  assert.equal((await refine(evidence)).plan.rows.length,2);
  for(const job of ['S026','S022']){
    const initial=await open(job);
    assert.equal(initial.scans.length,2);
    const [a,b]=initial.scans;
    assert.match(a.png,/^iVBOR/);
    assert.equal(require('node:crypto').createHash('sha256').update(Buffer.from(a.png,'base64')).digest('hex'),a.id);
    await assert.rejects(field(initial,'attachment','unknown'));
    const attached=await field(initial,'attachment',a.id);
    assert.equal(attached.fields.attachment,a.id);
    const first=await refine(attached);
    assert.equal(first.plan.rows.length,2);
    const checked=job==='S026'?await field(first,'address','registration'):first;
    if(job==='S026')assert.equal(checked.plan.rows[0][4],'registration1');
    else assert.deepEqual(checked.plan.rows.map(r=>r[5]),['이름과 예금주 불일치','판독 불확실']);
    const other=await field(checked,'attachment',b.id);
    assert.equal(other.fields.address,undefined);
    assert.equal(other.plan.rows.length,1);
    assert.equal(other.plan.rows[0][0],job==='S026'?'연락처':'B3');
    assert(!other.plan.approval);
  }
  const original=await open('S023');
  const duplicate=await field(original,'person','can1');
  await assert.rejects(approve(duplicate));
  const review=await refine(duplicate);
  assert.equal(review.fields.person,'can2');
  await ref(review).update({revision:review.revision+1});
  await assert.rejects(approve(review));
  const latest=await refine(await open('S023'));
  assert.equal((await save(latest)).evidence.length,1);
  assert.equal((await data(latest)).requests.length,1);
  assert(!(await refine(await open('S023'))).plan.approval);
  console.log('PASS 6 virtual registry jobs, evidence and scope, duplicate, revision drift, concurrent approval, readback');
  const shortage=await open('S013');
  assert.deepEqual(shortage.plan.rows.map(row=>row[3]),[3,0,'확인 필요']);
  assert.deepEqual((await refine(shortage)).plan.rows.map(r=>r[0]),['A현장']);
  const team=await refine(await field(await open('S017'),'source','q1'));
  assert.deepEqual(team.plan.rows.map(r=>r.slice(1,5)),[['2027-01-13','안산','가상지원팀',3]]);
  const base=await field(await open('S014'),'team','가상지원팀');
  assert.deepEqual(base.plan.rows.map(r=>r[2]),[1,2]);
  const shifted=await refine(base);
  assert.deepEqual(shifted.plan.rows.map(r=>r[2]),[2,1]);
  assert.equal(new Set(shifted.plan.rows.flatMap(r=>r[3].split(', '))).size,3);
  const vacancy=await field(await open('S019'),'source','a');
  assert.equal(vacancy.plan.rows.length,2);
  const revised=await field(await refine(vacancy),'qty','7');
  assert(revised.plan.rows.every(r=>r[1].includes('7명')));
  const partner=await refine(await open('S018'));
  assert.equal(partner.plan.rows.length,1);
  assert.equal(partner.plan.rows[0][4],1);
  const leave=await refine(await open('S016'));
  assert.equal(leave.plan.rows[0][1],'2027-01-22');
  await save(leave);
  assert(!(await open('S016')).plan.approval);
  const closing=await field(await open('S028'),'source','a');
  assert.equal(closing.plan.rows.length,2);
  assert.equal((await refine(closing)).plan.rows[0][1],'청구');
  console.log('PASS 7 staffing, scoped availability, distribution and no duplicate leave');
  const cost=await open('S029');
  assert.equal(cost.plan.rows.reduce((a,r)=>a+r[2],0),57000);
  assert.deepEqual((await refine(cost)).plan.rows.map(r=>r[2]),[30000,15000]);
  const reviews=await refine(await open('S032'));
  assert.deepEqual(new Set(reviews.plan.rows.map(r=>r[4])),new Set(['금액 차이','경비 누락','전표 누락']));
  await assert.rejects(field(reviews,'source','v1'));
  const v2=await field(reviews,'source','v2');
  assert.equal(v2.plan.inspector.id,'v2');
  assert.equal(Object.fromEntries(v2.plan.inspector.facts)['선택한 전표액'],29000);
  assert.equal(Object.fromEntries(v2.plan.inspector.facts)['경비액'],30000);
  await assert.rejects(approve(v2));
  const refreshProof=async(panel,key,doc)=>{
    await assert.rejects(call('agentBench',panel,{},{auth:{uid:'cy-agent-demo-leader',token:{}}}));
    const again=await call('agentBench',panel);
    assert.notEqual(again.id,panel.id);
    assert.equal(again.plan.inspector.id,key);
    assert.equal(again.plan.approval,undefined);
    await assert.rejects(call('agentBench',panel));
    if(doc){
      const saved=await data(again);
      await ref(again).update({['data.'+doc]:saved[doc].slice(1)});
      try{await assert.rejects(call('agentBench',again));}finally{await ref(again).update({['data.'+doc]:saved[doc]});}
    }
    return again;
  };
  const slip=await refreshProof(v2,'v2','journal');
  const missingSlip=await field(slip,'source','missing-e3');
  assert.equal(Object.fromEntries(missingSlip.plan.inspector.facts)['선택한 전표'],'미연결');
  const overlap=await refine(await open('S033'));
  assert.deepEqual(overlap.plan.rows.map(r=>r[3]),['20~21일']);
  const cancel=await refine(await open('S036'));
  assert.deepEqual(cancel.plan.rows.map(r=>r.slice(1,4)),[[40000,12000,28000]]);
  const lease=await field(await open('S035'),'source','car1');
  const month=await field(lease,'month','2027-01');
  const proposed=await field(month,'amount','520100');
  const next=await refine(proposed);
  const originalLease=(await data(next)).leases;
  await assert.rejects(approve(proposed));
  await save(next);
  assert.deepEqual((await data(next)).leases,originalLease.map(r=>r.car==='car1'&&r.month>='2027-02'?{...r,amount:520100}:r));
  const advances=await refine(await open('S052'));
  assert.equal(advances.plan.rows[0][2],20000);
  assert(advances.plan.rows[0][3].includes('영수증B'));
  assert.deepEqual((await refine(await open('S094'))).plan.rows.map(r=>r[5]),['h2']);
  const settled=await refine(await open('S046'));
  assert.deepEqual(settled.plan.rows.map(r=>r[3]),[60000,0,'자료 부족']);
  const inspected=await refine(await field(await open('S048'),'source','t1'));
  assert.equal(inspected.plan.rows.length,1);
  assert.equal(inspected.plan.rows[0][0],'checkB');
  const memo=await field(await field(await open('S047'),'source','t1'),'memo','가상 검수');
  const prev=(await data(memo)).settlements;
  const changedMemo=await refine(memo);
  await save(changedMemo);
  assert.deepEqual((await data(memo)).settlements,prev.map(r=>r.team==='t1'?{...r,memo:'가상 검수'}:r));
  {
    const doc=ref(memo),orig=await data(memo);
    for(const extra of [{month:'2026-12'},{team:'t2'}]){
      const bad={...orig,settlements:[{...orig.settlements[0],...extra,amount:211111},...orig.settlements]};
      await doc.update({data:bad});
      await assert.rejects(read(changedMemo));
      const target=await field(await open('S047'),'source','t1');
      await assert.rejects(field(target,'memo','추가 요청'));
      assert.deepEqual(await data(memo),bad);
    }
    await doc.update({data:orig});
  }
  console.log('PASS 10 accounting scenarios, fee start month, preserved status and amount');
  const wageRows=await refine(await open('S053'));
  assert.deepEqual(wageRows.plan.rows.map(r=>r[3]),[1.5,-0.5]);
  const retired=await refine(await open('S054'));
  assert.deepEqual(retired.plan.rows.map(r=>r[0]),['w2','w3']);
  const fine=await open('S049');
  assert.deepEqual(fine.plan.rows.map(r=>r[4]),['반영','누락','중복','금액 차이']);
  assert.equal((await refine(fine)).plan.rows.length,1);
  const deduct=await open('S055');
  assert.equal(deduct.plan.rows.at(-1)[3],80000);
  const excel=async p=>{
    const received=await call('agentBenchFile',p);
    assert.equal(received.verifiedId,p.id);
    const book=new (require('../functions/node_modules/exceljs')).Workbook();
    await book.xlsx.load(Buffer.from(received.base64,'base64'));
    const sheet=book.getWorksheet('조회 결과');
    assert.equal(book.worksheets.length,2);
    assert.equal(sheet.rowCount,p.plan.rows.length+1);
    for(const [i,row] of p.plan.rows.entries())assert.deepEqual(sheet.getRow(i+2).values.slice(1),row);
    return sheet;
  };
  assert.equal((await excel(deduct)).getCell('D5').value,80000);
  const sub=await field(await refine(deduct),'company','b1');
  assert.equal(sub.plan.rows.at(-1)[3],50000);
  await assert.rejects(call('agentBenchFile',deduct));
  assert.equal((await excel(sub)).getCell('D4').value,50000);
  await assert.rejects(call('agentBenchFile',wageRows));
  const del=await refine(await open('S044'));
  assert.deepEqual(del.plan.rows.map(r=>r[0]),['w1','w2']);
  const letters=await refine(await open('S057'));
  assert.equal(letters.plan.rows.reduce((n,r)=>n+r[1],0),2);
  assert.deepEqual((await refine(await open('S058'))).plan.rows.map(r=>r[0]),['w2']);
  for(const job of ['S024','S060','S091']){
    const selected=job==='S091'?'login2':'app2';
    if(job==='S060')assert.deepEqual((await refine(await open(job))).plan.rows.map(r=>r[0]),['app2']);
    if(job==='S091')await assert.rejects(field(await open(job),'source','app2'));
    const panel=await refine(await field(await open(job),'source',selected));
    assert.equal(panel.plan.rows.length,1);
    assert.equal(panel.plan.rows[0][0],selected);
    if(job!=='S060'){
      assert.equal(panel.plan.inspector.id,selected);
      const facts=Object.fromEntries(panel.plan.inspector.facts);
      assert.equal(facts['증빙'],job==='S091'?'link-proof2':'proofB');
      if(job==='S024')assert.equal(facts['증빙 대조값'],'자료 E');
      await assert.rejects(approve(panel));
      await refreshProof(panel,selected,job==='S091'?'identities':'proofs');
    }
    assert.equal(panel.plan.approval,undefined);
    await assert.rejects(approve(panel));
  }
  console.log('PASS 10 payroll scenarios, no payment or approval');
  {
    const due=await refine(await open('S005'));
    assert.deepEqual(due.plan.rows.map(r=>r[5]),['F1']);
    assert.deepEqual((await refine(await open('S006'))).plan.rows.map(r=>r[0]),['R0','R2']);
    const review=await refine(await open('S008'));
    assert.deepEqual(review.plan.rows.map(r=>r[0]),['r1']);
    await assert.rejects(approve(review));
    for(const key of ['r2','r3','r4'])await assert.rejects(field(review,'source',key));
    const pendingOnly=await field(review,'source','r1');
    assert.equal(Object.fromEntries(pendingOnly.plan.inspector.facts)['상태'],'대기');
    await refreshProof(pendingOnly,'r1','approvals');
    assert.deepEqual((await refine(await open('S007'))).plan.rows.map(r=>r[2]),['기한 경과','오늘 마감','내일 이후']);
    assert.deepEqual((await refine(await open('S073'))).plan.rows.map(r=>r[4]),['M1','M2']);
    const originalMemo=await field(await open('S074'),'source','M1');
    assert(!originalMemo.plan.approval);
    const todo=await refine(originalMemo);
    const memos=(await data(todo)).memos;
    await save(todo);
    const actual=await data(todo);
    assert.deepEqual(actual.memos,memos);
    assert.equal((await open('S005')).plan.rows.filter(r=>r[5]==='todo-M1').length,1);
    assert.equal((await refine(await open('S007'))).plan.rows.filter(r=>r[5]==='todo-M1'&&r[2]==='내일 이후').length,1);
    assert.deepEqual(actual.todos.map(t=>[t.memo,t.due]),[['M1','2027-01-13']]);
    assert(!(await field(await open('S074'),'source','M1')).plan.approval);
    const reply=await refine(await field(await open('S075'),'source','R0'));
    assert.equal(reply.plan.rows[0][2],'팀장님, 영수증을 첨부해 주세요.');
    const sweep=require('../functions/lib/aiWorkspace/agentLoop').sweepPracticeInbox;
    const start=await field(await refine(await open('S004')),'action','start');
    const readRule=async()=>((await root.doc(ctx.auth.uid+'_weekly').get()).get('data'));
    await save(start);
    assert.equal((await readRule()).rules[0].from,'2027-01-18');
    const tick=async date=>sweep(Date.parse(date+'T09:11:00+09:00'));
    const prepare=async date=>{
      await db.doc('schedule_confirmation_boards/'+date).set({status:'confirmed',companyId:'home',assignments:[
        {siteId:'a',teamId:'t1'},{siteId:'b',teamId:'t1',siteName:'가상 B현장',teamName:'1팀'},{siteId:'b',teamId:'t1'}]});
      await db.doc('daily_reports/week-'+date).set({date,companyId:'home',siteId:'a',teamId:'t1'});
    };
    await tick('2027-01-18'); // no confirmed board yet, do not record a successful delivery
    await prepare('2027-01-18');
    await tick('2027-01-17');
    await sweep(Date.parse('2027-01-18T08:59:59+09:00'));
    assert.equal((await readRule()).inbox.length,0);
    await Promise.all([tick('2027-01-18'),tick('2027-01-18')]);
    await tick('2027-01-18');
    assert.match((await readRule()).inbox[0].evidence,/가상 B현장 \/ 1팀/);
    assert.deepEqual((await readRule()).inbox.map(r=>[r.day,r.count]),[['2027-01-18',1]]);
    const user=db.doc('users/'+ctx.auth.uid);
    const original=(await user.get()).data();
    await prepare('2027-01-25');
    await user.update({disabled:true});
    try{await tick('2027-01-25');}finally{await user.set(original);}
    assert.equal((await readRule()).inbox.length,1);
    const stop=await field(await open('S004'),'action','stop');
    assert.equal(stop.plan.rows.length,1);
    await save(stop);
    await tick('2027-01-25');
    assert.equal((await readRule()).inbox.length,1);
    assert.equal((await refine(await open('S069'))).plan.rows[0][2],'일정 8');
    const certificate=await open('S070');
    assert(certificate.plan.rows[0][4].includes('2027-01-08'));
    assert.deepEqual((await refine(certificate)).plan.rows.map(r=>r[0]),['doc2']);
    assert.deepEqual((await refine(await open('S071'))).plan.rows.map(r=>r[0]),['doc2']);
    assert.deepEqual((await refine(await open('S072'))).plan.rows.map(r=>r[4]),[-2]);
  }
  console.log('PASS 12 desk jobs, approved todo, background weekly inbox / stop / revoked / double claim');
  const pdfText=async p=>{
    const file=await call('agentBenchFile',p);
    assert.equal(file.contentType,'application/pdf');
    const {PDFParse}=require('../functions/node_modules/pdf-parse');
    const parser=new PDFParse({data:new Uint8Array(Buffer.from(file.base64,'base64'))});
    try{return (await parser.getText()).pages.map(p=>p.text.replace(/\s/g,''));}
    finally{await parser.destroy();}
  };
  {
    const stock=await refine(await open('S037'));
    assert.deepEqual(stock.plan.rows.map(r=>r.slice(0,5)),[['A현장','P1',16,4,4]]);
    const selected=await field(await open('S040'),'slips','O0,O1,O2,O3');
    const bySite=await field(await refine(selected),'sites','a,b');
    assert.deepEqual(bySite.plan.rows.map(r=>r[3]),['O0, O1','O2']);
    await assert.rejects(field(bySite,'slips','O1,O1'));
    const e=await field(await open('S065'),'source','E0');
    const copy=await field(await refine(await field(e,'line','i1')),'qty','4');
    assert.deepEqual(copy.plan.rows.at(-1).slice(-2),[38500,67100]);
    assert.equal((await data(copy)).lines[0].qty,2);
    const supplier=await refine(await field(await field(await open('S067'),'source','E0'),'vendor','가상 변경회사'));
    const before=await data(supplier);
    await save(supplier);
    assert.deepEqual(await data(supplier),{...before,estimates:before.estimates.map(x=>x.id==='E0'?{...x,vendor:'가상 변경회사'}:x)});
    const pack=await open('S068');
    const pages=await pdfText(pack);
    assert.equal(pages.length,4);
    for(const [i,id] of ['E0','T1','E1','T2'].entries())assert(pages[i].includes(id));
    assert(pages[0].includes('35,000')&&pages[0].includes('가상변경회사'));
    const pagesB=await pdfText(await field(await refine(pack),'source','b'));
    assert.equal(pagesB.length,2);
    assert(pagesB.every(p=>p.includes('B현장')&&!p.includes('A현장')&&p.includes('4,600')));
    await assert.rejects(call('agentBenchFile',pack));
    const progress=await open('S066');
    assert.deepEqual(progress.plan.rows.find(r=>r[6]==='B4').slice(3,6),['기성 근거 미연결',20000,'확인 필요']);
    assert.deepEqual((await refine(progress)).plan.rows.map(r=>r[5]),[30000]);
    assert.deepEqual((await refine(await open('S062'))).plan.rows.map(r=>r.slice(0,2)),[['N1','p1']]);
    const m=await refine(await field(await field(await open('S063'),'source','X1'),'memo','실습 메모'));
    const old=await data(m);
    assert.deepEqual(m.plan.rows[2],['잔액',16000,16000]);
    const verified=await save(m);
    assert.deepEqual(verified.plan.rows,m.plan.rows);
    assert.deepEqual(await data(m),{...old,sales:old.sales.map(x=>x.id==='X1'?{...x,memo:'실습 메모'}:x)});
  }
  console.log('PASS 8 sales and materials flows, PDF page order and actual amounts, sales links and supplier fields');
  {
    const diff=await refine(await open('S077'));
    assert.deepEqual(diff.plan.rows.map(r=>r[5]),['A1, B1']);
    assert.deepEqual(diff.previews.map(p=>p.id),['D1-V1-1','D1-V2-1']);
    assert.notEqual(diff.previews[0].digest,diff.previews[1].digest);
    assert(diff.previews.every(p=>p.png.startsWith('iVBOR')));
    const matched=await refine(await open('S080'));
    assert.deepEqual(matched.plan.rows.map(r=>r[0]),['CR1']);
    await assert.rejects(field(matched,'source','CR2'));
    const request=await field(matched,'source','CR1');
    assert.equal(request.plan.inspector.id,'CR1');
    assert.equal(Object.fromEntries(request.plan.inspector.facts)['반영 원본'],'B1');
    assert.equal(Object.fromEntries(request.plan.inspector.facts)['PDF 위치'],'1쪽');
    assert.deepEqual(request.previews.map(p=>p.digest),diff.previews.map(p=>p.digest));
    const files=db.collection('server_settings/ai_workspace/practice_files');
    const latest=files.doc('D1_V2');
    await latest.update({allowed:false});
    try{await assert.rejects(call('agentBench',request));}finally{await latest.update({allowed:true});}
    const inconsistent=await data(request);
    inconsistent.sections.push({...inconsistent.sections[2],id:'B1x',value:'다른 출입구'});
    await ref(request).update({data:inconsistent});
    try{
      assert.equal((await open('S080')).plan.rows.length,0);
      assert.equal((await refine(await open('S077'))).plan.rows.length,0);
    }finally{
      inconsistent.sections.pop(); await ref(request).update({data:inconsistent});
    }
    const photos=await refine(await open('S078'));
    assert.equal(photos.plan.approval,undefined);
    assert.deepEqual(photos.plan.rows.map(r=>r[0]),['P3']);
    const catalog=await data(photos);
    for(const id of ['P3','P1']){
      const dirty=catalog.photos.map(r=>r.id===id?{...r,phase:'조립'}:r);
      await ref(photos).update({'data.photos':dirty});
      try{await assert.rejects(open('S078'),/공정/);}
      finally{await ref(photos).update({'data.photos':catalog.photos});}
    }
    const classified=await field(photos,'phase_P3','정리');
    assert.deepEqual(classified.previews.map(p=>p.id),['P3']);
    const src=files.doc('P3_V1'), originalMedia=(await src.get()).data();
    await src.update({allowed:false});
    try{await assert.rejects(approve(classified));}finally{await src.update({allowed:true});}
    assert.equal((await data(classified)).records.length,0);
    assert.equal(classified.previews[0].digest,originalMedia.digest);
    assert.equal(classified.plan.rows[0][3],'수동 지정');
    const original=(await data(classified)).photos;
    await save(classified);
    const after=await data(classified);
    assert.deepEqual(after.photos,original);
    assert.equal(after.records[0].sourceDigest,originalMedia.digest);
    assert.deepEqual(after.records.map(r=>[r.source,r.phase]),[['P3','정리']]);
    assert.deepEqual((await open('S078')).plan.rows.map(r=>r[0]).sort(),['P1','P2']);
    const {seedIssuedDocument,practiceOriginal}=require('../functions/lib/aiWorkspace/bench/issued');
    await seedIssuedDocument();
    const issuedRef=practiceOriginal(),issued=(await issuedRef.get()).data();
    const bundle=await refine(await open('S079'));
    await assert.rejects(field(bundle,'source','D2'));
    const report=await field(bundle,'source','D1');
    const pages=await pdfText(report);
    assert.equal(pages.length,3);
    const {PDFParse}=require('../functions/node_modules/pdf-parse');
    const sourcePdf=new PDFParse({data:new Uint8Array(issued.bytes)});
    try{
      const texts=(await sourcePdf.getText()).pages.map(p=>p.text.replace(/\s/g,''));
      assert.deepEqual(pages.slice(0,2),texts);
    }finally{await sourcePdf.destroy();}
    assert(pages[0].includes('P1-A')&&pages[0].includes('출입구남측')&&pages[1].includes('P1-B'));
    assert(pages[2].includes('RV1')&&!pages.some(r=>r.includes('RV2')||r.includes('RV3')||r.includes('비공개')));
    assert(!JSON.stringify(report).includes('JVBER'));
    for(const invalid of [{allowed:false},{uid:'unrelated'},{company:'other'},{version:'V2'},{bytes:Buffer.from('missing')} ]){
      await issuedRef.set({...issued,...invalid});
      await assert.rejects(call('agentBenchFile',report));
    }
    await issuedRef.delete();
    await assert.rejects(call('agentBenchFile',report));
    await assert.rejects(open('S079'));
    await issuedRef.create(issued);
    const changes=await refine(await open('S085'));
    assert.deepEqual(changes.plan.rows.map(r=>r[6]),['E2']);
    const edited=await refine(await open('S086'));
    assert.deepEqual(edited.plan.rows.map(r=>r[2]),['IMG2']);
    assert(!edited.plan.approval);
    const overdue=await open('S087');
    assert.equal(overdue.plan.rows.length,2);
    assert.deepEqual((await refine(overdue)).plan.rows.map(r=>r[0]),['W1']);
    const copies=await refine(await open('S088'));
    assert.deepEqual(copies.plan.rows.map(r=>r[4]),['검토 가능','승인·판본 확인']);
    assert.deepEqual(copies.previews.map(p=>p.id),['IMG2']);
    assert.equal(copies.previews[0].digest,edited.previews[0].digest);
    const asset=files.doc('IMG2_V3');
    await asset.update({approved:false});
    try{
      await assert.rejects(open('S086'));
      await assert.rejects(call('agentBench',copies));
    }finally{await asset.update({approved:true});}
  }
  console.log('PASS 8 lab records, confirmed photo metadata, approved version PDF and role checks');
  {
    const roles=await refine(await open('S090'));
    assert.deepEqual(roles.plan.rows.map(r=>r[0]),['팀장','DEV']);
    assert(roles.plan.rows.every(r=>r[2]==='제거'));
    assert.deepEqual((await refine(await open('S092'))).plan.rows.map(r=>r[4]),['a2']);
    const failure=await open('S095');
    assert.match(failure.plan.rows[0][3],/re1 .*09:01/);
    assert.equal(failure.plan.rows[0][7],'공통 원인 미확인');
    const upload=await refine(failure);
    assert.equal(upload.plan.rows.length,1);
    assert(upload.plan.rows[0][2].includes('sync1')&&!upload.plan.rows[0][2].includes('sync3'));
    const incident=await open('S096');
    const original=await data(incident);
    const privateLabel='sensitive-virtual-only';
    const copy={...original,incidents:original.incidents.map(r=>({...r,raw:privateLabel,note:privateLabel,name:privateLabel}))};
    await ref(incident).update({data:copy});
    await assert.rejects(field(incident,'source','up1'));
    const safe=await field(await open('S096'),'source','up1');
    assert(!JSON.stringify(safe).includes(privateLabel));
    assert.deepEqual(safe.plan.rows.map(r=>r[0]),['재현','기대','실제']);
    assert.deepEqual((await refine(safe)).plan.rows.map(r=>r[0]),['재현']);
    const graphStart=await open('S097');
    await assert.rejects(field(graphStart,'source','V1'));
    const graph=await field(graphStart,'source','V3');
    assert(graph.plan.rows.some(r=>r[3]==='확인 필요'));
    const related=await field(await refine(graph),'node','일보');
    assert.deepEqual(related.plan.rows.map(r=>r[4]),['e1','e2']);
    const diff=await refine(await open('S099'));
    assert.deepEqual(diff.plan.rows,[['매니저','미결 보기','운영만','diff2']]);
    const menu=await refine(await field(await open('S098'),'source','qa1'));
    assert.deepEqual(menu.plan.rows.map(r=>r[0]),['PC','모바일 384px']);
    const cases=await refine(await open('S100'));
    assert.equal(cases.plan.rows.length,6);
    assert.equal(cases.plan.rows[5][0],'권한 회수');
    for(const r of [menu,diff,cases,related,upload,roles])await assert.rejects(approve(r));
  }
  console.log('PASS 8 lab diagnostic reviews, sanitized incident, revoked and duplicate cases');
};
