'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createConnector}=require('./connector.cjs');
const {nameOf}=require('./storage.cjs');
const {review,sendReviewed}=require('./operator.cjs');
const {openAside}=require('./programs.cjs');
const {sample,report}=require('../../functions/lib/aiWorkspace/monthlySupport/ledger.js');
const filter={month:'2026-12',team:'all',direction:'external',accounts:false,sites:[]};
const plan={kind:'report',filter,forms:['xlsx','pdf'],name:'정산',targets:['kakao','email']};
const grant={months:[filter.month],anchor:'2027-01',revision:'one'};
const now=()=>Date.now();
async function lab(t,readExcel){
  const temp=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'cy-pc-test-'));
  const root=path.join(temp,'files');
  t.after(async()=>{
    if(path.dirname(root)===temp&&path.basename(temp).startsWith('cy-pc-test-'))await fs.rm(temp,{recursive:true,force:true});
  });
  const runs=[];
  const pc=createConnector(root,{readExcel,launch:async(...args)=>runs.push(args),tools:()=>['excel','pdf','explorer','aside'],now:()=>clock});
  let current=grant,proof='test',clock=now();
  const call=(action,data={})=>pc.handle({action,...data},current,async f=>({...current,
    report:f?{...report(sample(f.month,1),f),filter:f,proof}:undefined}));
  const propose=async (p=plan)=> (await call('pcPlan',{plan:p,ids:[]})).review;
  const preview=async (kind,ids=[],data={})=>(await call('pcReview',{kind,ids,...data})).review;
  const execute=r=>call('pcApprove',{ticket:r.ticket,confirmed:true});
  const save=async p=>execute(await propose(p));
  return {root,pc,call,propose,preview,execute,save,runs,age:()=>{clock+=180001;},change:()=>{proof='new';},
    revoke:()=>{current={...grant,revision:'two'};}};
}
test('Aside는 고정 로컬 REPL로만 연결하고 ERP 준비 응답이 없으면 완료로 보고하지 않는다',async()=>{
  await openAside(async(bin,args,options)=>{
    assert.equal(path.basename(bin),'aside.exe');
    assert.deepEqual(args.slice(0,3),['repl','--host','local']);
    assert.match(args.at(-1),/openOrAttachTab\('http:\/\/localhost:3000\/reports\/ai-workspace\?pc=1'\)/);
    assert.equal(options.shell,false);
    assert.ok(!Object.hasOwn(options.env,'GEMINI_API_KEY'));
    return {stdout:'CY_PC_READY\r\n'};
  });
  await assert.rejects(openAside(async()=>({stdout:'unconfirmed'})),/확인되지 않았습니다/);
  await assert.rejects(openAside(async()=>{throw Error('private');}),/실습 화면을 확인하지/);
});
test('계획과 취소는 쓰지 않고 동일 승인 두 번은 한 쌍만 생성한다',async t=>{
  const h=await lab(t),a=await h.propose();
  assert.match(a.detail,/935,000/);assert.equal((await h.call('pcHome')).files.length,0);
  await assert.rejects(h.call('pcApprove',{ticket:a.ticket,confirmed:false}));
  await h.call('pcCancel',{ticket:a.ticket});await assert.rejects(h.execute(a));
  const b=await h.propose();
  const [one,two]=await Promise.all([h.execute(b),h.execute(b)]);
  assert.deepEqual(one.result,two.result);
  assert.equal(two.files.length,2);assert.equal(two.receipts.length,0);
  const checked=await h.call('pcCheck',{ticket:b.ticket});assert.deepEqual(checked.result,one.result);
  assert.equal(checked.tools.includes('aside'),true);
  const next=await h.save();
  assert.equal(next.files.length,4);assert.match(next.files[0].name,/\(1\)/);
  const reload=await createConnector(h.root).handle({action:'pcHome'},grant);
  assert.equal(reload.files.length,4);
});
test('파일 검색, 폴더 생성, 복사, 이동, 개명, 읽기 시 문서 내용과 원본을 지킨다',async t=>{
  const h=await lab(t);
  const saved=await h.save({...plan,forms:['xlsx']});
  const {id,name}=saved.files[0];
  const match=await h.call('pcPlan',{plan:{kind:'find',name:'지원'}});
  assert.deepEqual(match.match.ids,[id]);
  await h.execute(await h.preview('folder',[],{name:'새 현장'}));
  const copy=await h.execute(await h.preview('copy',[id],{name:'새 현장'}));
  const moved=await h.execute(await h.preview('move',copy.result.ids,{name:'검토'}));
  const changed=await h.execute(await h.preview('rename',moved.result.ids,{name:'A동 명세'}));
  assert.equal(changed.files.length,2);
  assert.equal(changed.files[0].name,'A동 명세.xlsx');
  assert.deepEqual(await fs.readFile(path.join(h.root,'정산',name)),await fs.readFile(path.join(h.root,'검토','A동 명세.xlsx')));
  assert.equal((await h.call('pcRead',{id:changed.files[0].id})).base64.startsWith('UEsD'),true);
  await assert.rejects(h.call('pcRead',{id:copy.result.ids[0]}));
});
test('PC 파일 덮어쓰기, 무관한 경로, 변경된 문서와 인식하지 않는 프로그램을 거부한다',async t=>{
  const h=await lab(t);
  for(const n of ['../test','a/b','a\\b','C:','..','CON','LPT2','x.exe','%TEMP%','가상\n파일'])assert.throws(()=>nameOf(n));
  const a=await h.propose();
  const foreign=path.join(h.root,'정산',a.names[0]);await fs.writeFile(foreign,'user');
  await assert.rejects(h.execute(a));
  assert.equal((await fs.readFile(foreign,'utf8')),'user');
  const one=await h.save({...plan,forms:['pdf']});
  await assert.rejects(h.preview('open',one.result.ids,{viewer:'cmd.exe'}));
  await assert.rejects(h.preview('delete',one.result.ids));
  const review=await h.preview('send',one.result.ids,{targets:['email']});
  await fs.appendFile(path.join(h.root,'정산',one.files[0].name),'changed');
  await assert.rejects(h.execute(review));
  await assert.rejects(h.call('pcRead',{id:one.files[0].id}));
  assert.equal((await h.call('pcHome')).receipts.length,0);
});
test('원장 변경, 승인 기한 종료와 권한 회수 후 아무 자료도 생성하지 않는다',async t=>{
  for(const key of ['change','revoke','age']){
    const h=await lab(t),r=await h.propose();
    h[key]();await assert.rejects(h.execute(r));
    assert.equal((await h.call('pcHome')).files.length,0);
  }
});
test('실행은 승인 후 한 번만 고정 앱에 요청하고 PDF는 브라우저에서 대조 후 읽는다',async t=>{
  const h=await lab(t),saved=await h.save();
  for(const f of saved.files){
    const r=await h.preview('open',[f.id],{viewer:'office'});
    await h.execute(r);await h.execute(r);
    assert.equal(h.runs.at(-1)[1],path.join(h.root,f.folder,f.name));
  }
  await h.execute(await h.preview('open',[],{viewer:'explorer',name:'정산'}));
  await h.execute(await h.preview('open',[],{viewer:'aside'}));
  assert.deepEqual(h.runs.map(r=>r[0]),['pdf','excel','explorer','aside']);
  const file=saved.files[0];
  const view=await h.execute(await h.preview('open',[file.id],{viewer:'browser'}));
  assert.equal(view.result.preview,'browser');
  assert.equal((await h.call('pcRead',{id:file.id})).base64.startsWith('JVBERi0'),true);
});
test('설치된 Excel의 전체 및 현장별 합계를 확인하고 한 시트라도 다르면 완료로 표시하지 않는다',async t=>{
  let calls=0;
  const h=await lab(t,async(file,hash)=>{
    assert.equal(path.extname(file),'.xlsx');
    assert.equal(hash.length,64);
    return [{rows:3,days:4,wages:920000,expenses:15000,total:935000},
      {rows:2,days:3,wages:690000,expenses:0,total:690000},
      {rows:1,days:1,wages:230000,expenses:++calls===1?15000:0,total:245000}];
  });
  const saved=await h.save();
  const [xlsx,pdf]=saved.result.ids;
  const check=id=>h.preview('open',[id],{viewer:'verify'});
  await assert.rejects(check(pdf));
  const review=await check(xlsx);
  assert.equal(calls,0);
  assert.match((await h.execute(review)).result.note,/Excel 시트 3개 일치/);
  await h.execute(review);assert.equal(calls,1);
  await assert.rejects(h.execute(await check(xlsx)),/일치하지 않습니다/);
  assert.deepEqual(h.runs,[]);
});
test('두 번째 만든 엑셀과 PDF의 한글 이름·중복 번호·확장자를 메일에도 보존한다',async t=>{
  const h=await lab(t);
  await h.save();
  const saved=await h.save(),r=await h.preview('send',saved.result.ids,{targets:['email']});
  const one=await h.execute(r);
  const eml=await fs.readFile(path.join(h.root,'.outbox',one.result.receipts[0]+'.eml'),'utf8');
  const names=[...eml.matchAll(/filename\*=UTF-8''([^\r\n]+)/g)].map(([,name])=>{
    assert.match(name,/^[A-Za-z0-9!#$&+.^_`|~%-]+$/);
    return decodeURIComponent(name);
  });
  assert.deepEqual(names,saved.result.ids.map(id=>saved.files.find(f=>f.id===id).name));
  assert.match(names[0],/\(1\)\.xlsx$/);assert.match(names[1],/\(1\)\.pdf$/);
});
test('가상 수신함에만 카카오 요약과 두 첨부 이메일을 보관하고 중복 승인을 무시한다',async t=>{
  const h=await lab(t),saved=await h.save(),r=await h.preview('send',saved.result.ids,{targets:plan.targets});
  assert.equal(r.views[0].recipient,'나에게');
  assert.equal(r.views[1].recipient,'office@cy.example.test');
  assert.equal(r.views[0].attachments.length,0);
  assert.equal(r.views[1].attachments.length,2);
  assert.equal((await h.call('pcHome')).receipts.length,0);
  const one=await h.execute(r),two=await h.execute(r);
  assert.deepEqual(two.result,one.result);assert.equal(two.receipts.length,2);
  const eml=await fs.readFile(path.join(h.root,'.outbox',one.result.receipts[1]+'.eml'),'utf8');
  const parts=[...eml.matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([a-zA-Z0-9+\/=\r\n]+)\r\n--/g)].map(m=>Buffer.from(m[1],'base64'));
  assert.equal(parts.length,3);assert.match(parts[0].toString(),/935,000/);
  for(const [i,id] of saved.result.ids.entries())assert.deepEqual(parts[i+1],Buffer.from((await h.call('pcRead',{id})).base64,'base64'));
});
test('별도 PC 승인과 인증 없이는 채널 호출이 없고 고정 전송 규격 및 실패 후 재전송 차단을 확인한다',async t=>{
  const h=await lab(t),saved=await h.save(),r=await h.preview('send',saved.result.ids,{targets:plan.targets});
  const delivered=await h.execute(r);
  let calls=0;
  const fake=async(url,options)=>{
    calls++;
    if(calls===1){
      assert.equal(url,'https://kapi.kakao.com/v2/api/talk/memo/default/send');
      assert.equal(JSON.parse(options.body.get('template_object')).object_type,'text');
      return {ok:true,json:async()=>({result_code:0})};
    }
    assert.equal(url,'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    assert.match(Buffer.from(JSON.parse(options.body).raw,'base64url').toString(),/^To: sample@example.org\r\n/);
    throw Error('uncertain');
  };
  for(const id of delivered.result.receipts){
    const job=await review(h.root,id,'sample@example.org'),ok='실제 발송 '+id;
    await assert.rejects(sendReviewed(h.root,job,'dummy','',fake));
    await assert.rejects(sendReviewed(h.root,job,'',ok,fake));
    await assert.rejects(sendReviewed(h.root,job,'dummy',ok,fake,()=>job.until));
    if(job.channel==='kakao')await sendReviewed(h.root,job,'dummy',ok,fake);
    else await assert.rejects(sendReviewed(h.root,job,'dummy',ok,fake),/uncertain/);
    await assert.rejects(sendReviewed(h.root,job,'dummy',ok,fake),{code:'EEXIST'});
  }
  assert.equal(calls,2);
});
