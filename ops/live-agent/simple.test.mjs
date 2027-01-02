import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {ledgers} from './work/catalog.mjs';
import {exportRequest,analyze,parseWork} from './work/engine.mjs';
import {compareMonths} from './work/scope.mjs';
import {currentLedger,sourceLinks} from './work/entry.mjs';
import {previewFrom} from './work/previews.mjs';
import {monthRange} from './reports.mjs';
import {examplesForFlow} from './work/dialogue.mjs';
import {starters,preferences,recipe,routineFor,usual} from './work/preferences.mjs';
import {excelBytes,pdfBytes,verifyFiles,verifyWorkbook,verifyDocument} from './work/files.mjs';
const {createCanvas}=createRequire(import.meta.url)('@napi-rs/canvas');
const range=monthRange('2026-11'),day='2027-01-01';
const access={uid:'fixture',views:['daily'],paths:Object.values(ledgers).flatMap(k=>k.paths),bills:['room','vehicle']};
const query=(q,job)=>parseWork(q,job,job||range,day);
const team={teamId:'one',teamName:'1팀'};
const row=(siteName,id,person='p',manDay=1)=>({siteName,siteId:id,id,date:'2026-11-01',...team,workers:[{workerId:person,manDay,unitPrice:100}]});
const data={daily:[row('안산','a'),row('서울','b'),row('광주','c','q')],
  payroll:[{...team,id:'p',rows:[{workerId:'p',totalManDay:2,grossAmount:150,totalDeduction:50,netAmount:100},
    {workerId:'q',totalManDay:1,grossAmount:100,totalDeduction:0,netAmount:100}]}],
  advances:[{...team,id:'ad',workerId:'p',totalDeduction:50}]};
const read=(j,d=data)=>analyze(j,d,access);
test('the mockup questions select the right analysis, report format and scoped preview',async()=>{
  const pay=query('11월 급여 마감 전에 확인할 것만 알려줘');
  assert.ok(pay.issues&&pay.flow==='pay');
  const spoken=query('11월 급여 분석해줘');
  assert.equal(spoken.flow,'pay');
  assert.equal(query('왜 차이 나는 거야?',query('지난달이랑 비교해줘',spoken)).explain,true);
  const site=query('안산 현장 1팀만',pay);
  const job=query('대표님 보고용 엑셀하고 PDF 둘 다 줘',query('10월과 비교',site));
  assert.equal(job.format,'both');assert.equal(job.audience,'executive');assert.equal(job.team,'1팀');
  assert.equal(job.siteName,'안산');assert.equal(job.monthCompare,true);
  const draft=query('급여명세서 미리보기',job);
  assert.equal(previewFrom(draft,job),null);
  const preview=previewFrom(draft,{...job,restore:{team:'one',site:'a'}});
  const d={...data,payroll:[...data.payroll,{...data.payroll[0],id:'other',teamId:'two',teamName:'2팀'}]};
  const list=read(preview,d).controls[0].options;
  assert.equal(list.length,1);assert.match(list[0][1],/1팀/);
  const report=analyze(preview,d,access,{target:list[0][0],amount:'75'});
  assert.equal(report.rows.at(-1)[4],-25);assert.equal(report.previewOnly,true);
  assert.equal(d.payroll[0].rows[0].netAmount,100);
  assert.equal(read(preview,{...d,daily:[]}).controls[0].options.length,0);
  assert.throws(()=>read(preview,{payroll:d.payroll}),/incomplete/);
  await assert.rejects(excelBytes(report),/preview/);
  await assert.rejects(pdfBytes(report,createCanvas),/preview/);
  const ext=query('11월 외부지원 내역을 현장별로 보여줘');
  assert.ok(ext.id==='S041'&&ext.detail);
  assert.equal(query('서울만',ext).siteName,'서울');
});
test('monthly comparison uses labor units and expense counts, not the number of grouped rows',async()=>{
  const d=units=>({teams:[{id:'one',name:'1팀',companyId:'our'}],sites:[{id:'a',companyId:'external'}],
    companies:[{id:'our',isMyCompany:true},{id:'external',isMyCompany:false}],
    daily:[{...row('안산','a','p',units),responsibleTeamId:'outside'}]});
  const basic=query('11월 외부지원 내역을 현장별로 보여줘');
  const j=query('10월과 비교',query('안산 1팀만 보여줘',basic));
  assert.equal(j.monthCompare,true);
  const r=compareMonths(j,read(j,d(3.5)),d(2),read);
  assert.deepEqual(r.rows[0].slice(1),[2,3.5,1.5]);assert.equal(r.columns[3],'증감(공수)');
  assert.ok(await verifyFiles(r,()=>true,createCanvas));
  const routine=routineFor(basic,access,'lastWeek','both');
  const weekly=usual(routine,access,day);
  assert.equal(weekly.from,'2026-12-21');assert.equal(weekly.to,'2026-12-27');
  assert.equal(weekly.detail,true);assert.equal(weekly.format,'both');
  assert.equal(routineFor(j,access,'current'),undefined);
  const ex=query('전월과 비교',query('11월 미승인 경비 보여줘'));
  const claim={...team,status:'draft',amount:100};
  const current=read(ex,{expenses:[{...claim,id:'a'},{...claim,id:'b'}]});
  assert.deepEqual(compareMonths(ex,current,{expenses:[claim]},read).rows[0].slice(1),[1,2,1]);
});
test('expense review combines the reasons once per claim and honors the office permission',()=>{
  const j=query('11월 경비 중 확인이 필요한 것만 보여줘');
  const item={...team,date:'2026-11-01',category:'식대',amount:100,siteId:'a',siteName:'안산',status:'charged'};
  const expenses=[{...item,id:'a'},{...item,id:'b'},{...item,id:'c',amount:75,attachments:[{fullPath:'private'}]},
    {...item,id:'d',amount:50,siteId:'s',siteName:'서울',status:'draft'}];
  const d={expenses,office:[{id:'expense_ledger_c',source:'expense_ledger',amount:75}]};
  const r=read(query('안산만',j),d);
  assert.equal(r.rows.length,2);
  assert.match(r.rows[0].at(-1),/증빙 미확인.*중복.*전표 미확인/);
  const limited={...access,paths:[...ledgers.expenses.paths]};
  const partial=analyze(j,{expenses},limited);
  assert.match(partial.note,/권한이 없어/);
  assert.equal(partial.rows.length,3);assert.ok(!JSON.stringify(partial).includes('private'));
  assert.equal(query('미승인 경비 보여줘').expenseReview,undefined);
});
test('embedded access checks method, origin and exact public assets',async()=>{
  const {embeddedDesk}=createRequire(import.meta.url)('./server.cjs');
  const serve=embeddedDesk({});
  const load=async(method,url,origin='same-origin',address='127.0.0.1')=>{
    const res={headers:{},setHeader(k,v){this.headers[k]=v;},writeHead(code){this.code=code;return this;},end(value){this.value=value;}};
    await serve({method,url,headers:{host:'localhost:3000','sec-fetch-site':origin},socket:{remoteAddress:address}},res);
    return res;
  };
  const index=await load('GET','/');
  assert.equal(index.code,200);assert.match(index.value,/\.\/app\.js/);
  assert.match(index.headers['Content-Security-Policy'],/frame-ancestors 'self'/);
  assert.doesNotMatch(index.headers['Content-Security-Policy'],/Write|Commit/);
  assert.equal((await load('POST','/')).code,405);
  assert.equal((await load('GET','/','cross-site')).code,403);
  assert.equal((await load('GET','/','same-origin','192.0.2.1')).code,403);
  assert.equal((await load('GET','/../app.js')).code,404);
});
test('payroll retains the same worker cohort and the whole month across sites',()=>{
  const q=query('11월 안산 현장 1팀 급여 마감');
  assert.equal(q.siteName,'안산');assert.equal(q.team,'1팀');
  const report=read(q);
  assert.deepEqual(report.missing,[]);
  assert.equal(report.sections.find(s=>s.code==='S053').rows.length,0);
  const wages=report.sections.find(s=>s.code==='wages');
  assert.equal(wages.rows.length,1);assert.equal(wages.rows[0][2],2);
  assert.match(wages.note,/다른 현장/);
  assert.equal(report.controls[0].selected,'a');
  assert.equal(data.daily.length,3);
  assert.equal(data.payroll[0].rows.length,2);
});
test('short followups, a referenced month and a single-format negation retain scope',async()=>{
  let j;
  for(const q of ['11월 급여 마감','그중에 안산만','1팀만','10월과 비교','왜 차이 나요?','대표님 보고용으로 만들어줘']){
    j=query(q,j);assert.ok(j,q);
  }
  assert.equal(j.explain,true);assert.equal(j.team,'1팀');assert.equal(j.siteName,'안산');
  assert.equal(j.audience,'executive');assert.equal(j.monthCompare,true);assert.equal(j.format,'both');
  assert.equal(query('9월과 비교해줘',j),null);
  assert.equal(exportRequest('엑셀 말고 PDF만 줘').format,'pdf');
  assert.equal(exportRequest('PDF 대신 엑셀만 줘').format,'xlsx');
  const r=compareMonths(j,read(j),data,read);
  assert.equal(r.sections.length,8);
  const files={xlsx:await excelBytes(r),pdf:await pdfBytes(r,createCanvas)};
  assert.ok(await verifyFiles(r,()=>true,createCanvas,files));
  await assert.rejects(verifyWorkbook({...r,title:'different'},()=>true,files.xlsx));
  await assert.rejects(verifyDocument({...r,title:'different'},()=>true,files.pdf));
  const missing=compareMonths(j,read(j),{...data,daily:[row('안산','different')]},read);
  assert.ok(missing.missing.length);
  await assert.rejects(excelBytes(missing));
});
test('ambiguous and stale sites block analytical results and document output',async()=>{
  const j=query('안산만',query('급여 마감'));
  const r=read(j,{...data,daily:[row('안산 A','a'),row('안산 B','b')]});
  assert.match(r.missing.join(''),/2개/);assert.equal(r.controls[0].options.length,2);
  assert.equal(r.rows.length,0);assert.equal(r.sections,undefined);
  await assert.rejects(excelBytes(r));
  assert.ok(read({...j,selectedSiteId:'absent'}).missing.length);
});
test('extra predicates on external support are never silently dropped',()=>{
  for(const q of ['외부지원 100만원 이상','1팀 2팀 외부지원','외부지원 중 안산 제외','외부지원 1팀 말고 2팀','안산 외부지원 1팀 2팀','외부지원 특정업체만'])assert.equal(query(q),null,q);
  const j=query('12월 외부지원 안산 현장만');
  assert.equal(j.id,'S041');assert.equal(j.siteName,'안산');assert.equal(j.from,'2026-12-01');
  const t=query('왜 이 팀들이 낮은 거야?',query('11월 팀별 수익률 낮은 3팀만 보여줘'));
  assert.equal(t.mode,'why');assert.equal(t.rank.n,3);
});
test('ERP entry never accepts mismatched accounts, hidden ledgers or unsupported selections',()=>{
  const frame={uid:access.uid,open:true,path:'/payroll/monthly-wage',month:'2026-11',teamId:'one',siteId:'a'};
  const entry=currentLedger(frame,access);
  assert.deepEqual(sourceLinks(['daily','payroll'],{paths:[frame.path]}),[{key:'payroll',index:0,label:ledgers.payroll.name}]);
  assert.deepEqual(sourceLinks(['daily','payroll'],{paths:[]}),[]);
  assert.equal(entry.selectedTeamId,'one');assert.equal(entry.selectedSiteId,'a');
  assert.equal(query(entry.ask).flow,'pay');
  for(const change of [{uid:'other'},{open:false},{path:'/login'}])assert.equal(currentLedger({...frame,...change},access),undefined);
  assert.equal(currentLedger(frame,{...access,paths:[]}),undefined);
  for(const change of [{incomplete:true},{month:'2026-14'},{teamId:'a/b'}])assert.ok(currentLedger({...frame,...change},access).error);
  for(const path of ['/payroll/team-settlement','/support/team-expense-requests','/reports/daily','/materials/inventory','/estimate/list','/payroll/progress-claims']){
    const item=currentLedger({...frame,path,teamId:'',siteId:''},access);
    assert.ok(item?.ask,path);assert.equal(recipe(query(item.ask)),item.key,path);
  }
});
test('personalized tasks honor permissions and opt-in routines contain no ledger values',()=>{
  assert.deepEqual(starters({...access,title:'경리'}),['pay','S041','S029']);
  assert.deepEqual(starters({...access,title:'팀장'}),['S010','S013','S029']);
  assert.equal(starters({...access,title:'대표'})[0],'margin');
  assert.deepEqual(starters({...access,paths:[],views:[],bills:[]},['pay','S041']),[]);
  const job=query(examplesForFlow.pay);
  const routine=routineFor({...job,amount:1234,secret:'private'},access,'last','both');
  const saved=preferences({routine},access);
  assert.ok(!JSON.stringify(saved).includes('private'));
  assert.equal(usual(saved.routine,access,day).from,'2026-12-01');
  assert.equal(usual(saved.routine,access,day,'pdf').format,'pdf');
  assert.equal(usual(saved.routine,{...access,paths:[]},day),undefined);
  assert.equal(routineFor({...job,siteName:'안산'},access,'last'),undefined);
  assert.equal(routineFor({...job,selectedSiteId:'a'},access,'last'),undefined);
  assert.equal(routineFor({...job,preview:'slip'},access,'last'),undefined);
});
