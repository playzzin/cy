import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import ExcelJS from 'exceljs/dist/exceljs.min.js';
import {PDFDocument} from 'pdf-lib';
import {handlers,examples,analyze,parseWork,exportRequest,dailyOutput,askTable,refine} from './work/engine.mjs';
import {excelBytes,pdfBytes,readAttachment} from './work/files.mjs';
import {ledgers,work,permitted} from './work/catalog.mjs';
import {monthRange,initial,summarize,projectReport} from './reports.mjs';
const require=createRequire(import.meta.url);
const {createCanvas}=require('@napi-rs/canvas');
const day='2026-12-22',base=monthRange('2026-12');
const access={uid:'qa',paths:Object.values(ledgers).flatMap(x=>x.paths),views:['daily','team'],bills:['room','vehicle'],workerIds:['w'],companyId:'home'};
const sheet={직책:'담당자',경로:'/old',성명:'가상테스트',예금주:'다른이름',기존계좌:'200000001',변경계좌:'200000002',증빙계좌:'200000003',
  원장ID:'q',자산명:'가상',수량:5,현장명:'신규 현장',회사명:'회사A',상호:'회사B',__sheet:'가상',__line:2};
const file={headers:['날짜','성명','미연결'],rows:[sheet],sha:'a',pdf:new Uint8Array()};
const membership={teamId:'t',teamName:'1팀'};
const site={siteName:'가상현장',siteId:'s',...membership,date:day};
const a={...site,workerId:'w',manDay:1.5,unitPrice:200000,name:'가상테스트',workerTeamId:'t'};
const b={...a,workerId:'b',workerTeamId:'u',manDay:1,unitPrice:130000};
const bill={...membership,accommodationId:'room',startDate:'2026-12-11',endDate:'2026-12-19'};
const estimate={...site,issueDate:day,estimateNo:'가',total:120,items:[{label:'강관',unit:'개',quantity:3,unitPrice:40,amount:120}]};
const sample={
  daily:[{...site,id:'r1',teamId:'u',constructorCompanyId:'other',constructorCompanyName:'가상지원사',workers:[a]},
    {...site,siteId:'h',id:'r2',constructorCompanyId:'home',constructorCompanyName:'가상본사',workers:[b]}],
  teams:[{id:'t',name:'1팀',companyId:'home',region:'안산'},{id:'u',name:'지원팀',companyId:'other'}],
  companies:[{id:'other',name:'가상지원사',isMyCompany:false},{id:'home',name:'가상본사',isMyCompany:true}],
  sites:[{id:'s',name:'가상현장',companyId:'other',companyName:'가상지원사',updatedAt:day,photos:[{approved:true}],approved:true,startDate:day,endDate:day},
    {id:'h',name:'두번째',companyId:'home'}],
  workers:[{id:'w',...membership,name:'가상테스트',laborStatementPayType:'delegate',directPayAccountNumber:'200000003',accountNumber:'200000003'}],
  usage:[{status:'error',totalTokens:12}],menus:[{position:'팀장',path:'/one'},{position:'매니저',path:'/two'}],ownMenus:[{path:'/one'}],
  saved:[{id:'first',when:'2026-11-30',label:'검토',...base}],
  shifts:['s','h'].map(id=>({...site,id,siteId:id,siteAddress:'안산',requestedHeadcount:3})),
  boards:[{date:day,assignments:[{...site,workerIds:['w']},{...site,siteId:'z',workerIds:['w']}]}],
  expenses:[{...site,id:'q',status:'pending',chargeToTeamId:'t',chargeToTeamName:'1팀',amount:5000}],
  office:[{...site,relatedTeamId:'t',category:'TEAM_SETTLEMENT_PAYOUT',amount:10}],
  rooms:[{...bill,id:'l1'},{...bill,id:'l2',startDate:'2026-12-15'}],cars:[{...membership,vehicleId:'v'}],
  roomLogs:[{createdAt:day,action:'edit',before:{totalAmount:15},after:{totalAmount:34}}],carLogs:[],
  cards:[{date:day,originalAmount:4000,cancelAmount:1200}],vehicles:[{id:'v',name:'가상차량',leaseFee:10}],
  income:[{...site,id:'sale',transactionType:'매출',description:'대납',totalAmount:150,paymentAmount:20}],
  settlement:[{...membership,id:'q',confirmedAt:day,updatedAt:day,sourceSnapshot:{totals:{net:30},supportDetails:[
    {...site,direction:'내부지원간곳',counterTeamId:'u',counterTeamName:'타팀',manDay:1}]}}],
  alerts:[{...membership,updatedAt:'2026-12-23',status:'점검'}],
  payroll:[{...membership,rows:[{workerId:'w',workerName:'가상테스트',totalManDay:2,totalDeduction:3200,
    netAmount:4000,paymentSnapshot:{laborStatementPayType:'direct'}}]}],
  freelancers:[{id:'w',retirementDate:day}],freelancePay:[{freelancerId:'w',month:12,amount:500,reportingBalance:200}],
  advances:[{workerId:'w',...membership,fines:150}],links:[{id:'q',entityType:'worker',status:'pending',createdAt:day}],
  tasks:[{title:'검토',assignee:'qa',approverUid:'qa',status:'review',dueDate:day}],
  approvals:[{...membership,status:'requested',yearMonth:'2026-12',requestedAmount:1000}],fieldApprovals:[],requested:[],
  applications:[{requesterUid:'qa',status:'반려',reviewMemo:'자료 보완',createdAt:day}],
  memos:[{id:'m',userId:'qa',title:'메모',dueDate:day}],cases:[{createdByUid:'qa',caseType:'검토',dueDate:day}],
  welfare:[{id:'q',quantity:12}],inbound:[{...site,quantity:4,materialId:'q'}],
  outbound:['s','h'].map(siteId=>({...site,siteId,quantity:2,materialId:'q',unit:'개',returnDueDate:'2026-12-01'})),
  estimates:[{id:'a',...estimate},{id:'b',...estimate,documentType:'transaction'}],progress:[{...site,billingAmount:200}],
  invoices:[-500,500,500].map(supplyAmount=>({supplyAmount,issueDate:day,partnerId:'a'})),
  plans:[{id:'p',issuedExportId:'test',issuedExportSha256:'a',revision:1,revisionReason:'개정',sourceRevisionNo:0,title:'가상도면'}],
  events:[{planId:'p',at:day,type:'review'}],photos:[{transactionDate:day,photos:[{}]}],
  homepage:[{title:'기한',dueDate:'2026-12-01'}],audit:[{action:'permission',createdAt:day}],
  logs:['upload failed','sync timeout'].map(message=>({message,createdAt:day})),
};

function run(job) {
  const data=Object.fromEntries(work[job.id].sources.map(k=>[k,sample[k]||[]]));
  const fields={};
  if(job.id==='S052')data.income=sample.income.map(x=>({...x,date:job.from}));
  const invoke=()=>analyze(job,data,access,fields,job.id==='S023'?{...file,rows:[sheet,{...sheet,__line:3}]}:file);
  for(let i=0;i<4;i++){
    for(const x of invoke().controls) if(!x.optional||x.key==='region') fields[x.key]=x.options?x.options[0]?.[0]:
      x.type==='number'?x.key==='split'?'1':'4':x.key==='region'?'안산':'가상';
  }
  return invoke();
}
function request(id) {return parseWork(examples.get(id).ask,null,base,day);}
test('catalog and implementations are one-to-one',()=>{
  assert.equal(examples.size,80);
  assert.deepEqual([...examples.keys()].sort(),Object.keys(handlers).sort());
  assert.deepEqual(Object.keys(work).sort(),Object.keys(handlers).sort());
});
for (const [id,x] of examples) test(id+' '+work[id].label+' and follow-up',()=>{
  const job=request(id);
  assert.equal(job.id,id);
  const next=parseWork(x.next,job,base,day);
  assert.equal(next.id,id);assert.equal(next.follow,true);
  const result=run(job);
  assert.deepEqual(result.missing,[]);
  assert.ok(result.rows.length>0,'no analysis rows');
  for (const report of [result,run(next)]) {
    assert.deepEqual(report.missing,[]);
    for (const row of report.rows) {
      assert.equal(row.length,report.columns.length);
      assert.ok(row.every(v=>typeof v==='string'||Number.isFinite(v)));
      assert.doesNotMatch(JSON.stringify(row),/가상테스트|20000000[123]|undefined/);
    }
  }
  const blank=Object.fromEntries(work[id].sources.map(k=>[k,[]]));
  assert.ok(analyze(job,blank,access).columns.length);
  assert.throws(()=>analyze(job,blank,{...access,uid:null}),/permission/);
  const empty={uid:'qa',views:[],bills:[],paths:[]};
  if (work[id].sources.some(k=>!permitted(empty,k))) assert.throws(()=>analyze(job,blank,empty),/permission/);
});

test('from the same window, team, both directions, workbook and PDF',async()=>{
  const j=parseWork('지난달 외부지원 간 곳과 온 곳을 팀별로 분리해줘',null,base,'2027-01-10');
  assert.deepEqual([j.from,j.to],[base.from,base.to]);
  const one=parseWork('그중 1팀만 양쪽을 보여줘',j,base,day);
  const both=run(one);
  assert.deepEqual(both.rows,[['1팀','간 곳',1,1.5,300000],['1팀','온 곳',1,1,130000]]);
  const narrow=parseWork('간 곳만 보여줘',one,base,day);
  assert.equal(narrow.direction,'간 곳');assert.equal(narrow.team,'1팀');
  assert.deepEqual(run(narrow).rows,[both.rows[0]]);
  const input=parseWork('2026년 11월',narrow,base,day);
  assert.equal(input.from,'2026-11-01');assert.equal(input.direction,'간 곳');
  assert.deepEqual(exportRequest('엑셀과 PDF로 만들어줘'),{text:'',format:'both'});
  assert.deepEqual(exportRequest('이 결과를 PDF로 만들어 줘'),{text:'',format:'pdf'});
  assert.equal(parseWork('지난달 외부지원간 노무내역서를 엑셀로 저장해 줘',null,base,day).format,'xlsx');
  assert.equal(parseWork('외부지원 승인해줘',one,base,day),null);
  const xlsx=await excelBytes(both);
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(xlsx);
  assert.deepEqual(wb.worksheets[0].getRow(6).values.slice(1),both.rows[0]);
  assert.equal(wb.worksheets[0].getRow(7).getCell(5).value,130000);
  const pdf=await PDFDocument.load(await pdfBytes(both,createCanvas));
  assert.equal(pdf.getPageCount(),1);assert.match(pdf.getTitle(),/외부지원/);
});
test('payroll differences, unassigned construction amounts and mixed sources',()=>{
  assert.deepEqual(run(request('S053')).rows[0].slice(1,4),[1.5,2,0.5]);
  assert.deepEqual(run(request('S055')).rows[0],['가상지원사','가상현장','1팀',1,3200]);
  const result=analyze({...request('S055'),narrow:true},
    {payroll:sample.payroll,daily:[{...site,workers:[a]}]},access,{co:'__unknown'});
  assert.deepEqual(result.rows,[['귀속 확인','연결 확인','1팀',1,3200]]);
  assert.deepEqual(run(request('S033')).rows[0].slice(3),['15~19일','동일 자산·팀의 서로 다른 청구 기간 겹침']);
  assert.deepEqual(run(request('S065')).rows[0].slice(2),[3,4,40,160]);
  assert.deepEqual(run(request('S013')).rows[0].slice(2),[3,1,2]);
  assert.equal(run(request('S046')).rows[0][3],20);
});
test('filtered original report and unmatched bill team export',()=>{
  const filters={...initial('team'),...base,bills:['room']};
  const table=summarize(sample.daily.flatMap(r=>projectReport(r.id,r,base)),filters);
  const report=dailyOutput(filters,table,{room:{sums:new Map([['unmatched',{amount:2000}]])}});
  assert.equal(report.rows.at(-1).at(-1),2000);
  assert.equal(report.rows.length,table.list.length+1);
  assert.throws(()=>dailyOutput(filters,table,null),/incomplete/);
  assert.doesNotMatch(JSON.stringify(report),/가상테스트|20000000/);
});
test('file values only, formulas rejected, missing controls cannot produce a document',async()=>{
  const original=new ExcelJS.Workbook(),ws=original.addWorksheet('입력');
  ws.addRow(['날짜','이름','공수']);ws.addRow([new Date('2026-12-01'),'가상',1.25]);
  const read=async()=>readAttachment(new File([await original.xlsx.writeBuffer()],'입력.xlsx'));
  const input=await read();assert.equal(input.rows[0].날짜,'2026-12-01');assert.equal(input.rows[0].공수,1.25);
  ws.getCell('C2').value={formula:'1+1',result:2};
  await assert.rejects(read(),/formula/);
  const r=run(request('S041'));
  await assert.rejects(excelBytes({...r,missing:['확인']}),/incomplete/);
  await assert.rejects(pdfBytes(r,createCanvas,()=>false),/expired/);
  const originalRow=['=1+1','@test','+cmd','-cmd',1.25];
  const book=new ExcelJS.Workbook();await book.xlsx.load(await excelBytes({...r,rows:[originalRow]}));
  assert.equal(book.worksheets[0].getCell('A6').value,"'=1+1");
  assert.equal(book.worksheets[0].getCell('E6').value,1.25);
});
test('review history only for exact issued PDF, append report after signed source and paginate all rows',async()=>{
  const original=await PDFDocument.create();original.addPage();original.addPage();
  const bytes=await original.save();
  const file=await readAttachment(new File([bytes],'원본.pdf'),true);
  const data={events:sample.events,sealed:[],plans:sample.plans};
  const before=analyze(request('S079'),data,access,{plan:'p'},file);
  assert.ok(before.missing.length);assert.equal(before.pdf,undefined);
  const ok=analyze(request('S079'),{...data,plans:[{...sample.plans[0],issuedExportSha256:file.sha}]},access,{plan:'p'},file);
  assert.equal(ok.missing.length,0);
  const doc=await PDFDocument.load(await pdfBytes({...ok,rows:Array(65).fill(ok.rows[0])},createCanvas));
  assert.ok(doc.getPageCount()>5);
});
test('3018 lab host remains on loopback and keeps staging auth and token checks',()=>{
  const {labHost}=require('./prepare-lab.cjs');
  const raw="app.listen(5001,'127.0.0.1' projectId='cy-erp-staging-9c1e4' verifyIdToken FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080' FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099' ['http://localhost:3000','http://127.0.0.1:3000']";
  const lab=labHost(raw);
  assert.ok(lab.includes('localhost:3018'));assert.ok(!lab.includes('localhost:3000'));
  assert.throws(()=>labHost(raw.replace('verifyIdToken','')));
  assert.throws(()=>labHost(raw.replace('cy-erp-staging-9c1e4','production')));
});

test('calculation and filtering in the current conversation never combines incompatible values',()=>{
  const r=run(request('S041'));
  const stats=refine(r,askTable('그중 노무비 합계 알려줘'));
  assert.deepEqual(stats.rows[0].slice(1),[2,0,430000,215000,130000,300000]);
  const rank=refine(r,askTable('공수 상위 1팀만 보여줘'));
  assert.equal(rank.rows.length,1);assert.equal(rank.rows[0][3],1.5);
  const partial={...r,rows:[r.rows[0],['1팀','온 곳',2,'확인 필요',130000]]};
  assert.ok(refine(partial,askTable('공수 상위 1팀만 보여줘')).missing.length);
  assert.equal(refine(partial,askTable('공수 합계 알려줘')).rows[0][3],'—');
  assert.equal(refine(r,askTable('원래 표 보여줘')),r);
});

test('Gemini recommends from a closed list without identifiers, raw messages or instructions',async()=>{
  const {suggestionFor}=await import('./work/recommend.mjs');
  const candidate=suggestionFor('가상테스트 010-0000-1234 공제 차이 급여 비교해봐');
  assert.ok(candidate);assert.doesNotMatch(JSON.stringify(candidate.body),/가상테스트|1234|비교해봐/);
  assert.ok(candidate.resolve({id:'S053'}));
  assert.equal(candidate.resolve({id:'S053',url:'private'}),null);
  assert.equal(candidate.resolve({id:'S100'}),null);
  assert.equal(suggestionFor('급여 차이 송금해줘'),undefined);
});

test('all 80 account checks read only permitted sources, never count denied or missing evidence as verified',async()=>{
  const {checkAll}=await import('./work/check.mjs');
  const controller=new AbortController();
  const requests=[],stopped=[];
  const results=await checkAll({access:{...access,bills:[],paths:access.paths.filter(p=>p!=='/support/team-resource-detail')},base,day,signal:controller.signal,
    read:(a,k,j,cb)=>{
      requests.push(k);
      cb(null);
      cb(k==='daily'?{error:'접근 거절'}:{rows:sample[k]||[]});
      return ()=>stopped.push(k);
    },notify:()=>{}});
  assert.equal(results.length,80);
  assert.deepEqual(stopped,requests);
  assert.equal(requests.includes('events'),false);
  assert.equal(requests.includes('rooms'),false);
  assert.equal(requests.includes('cars'),false);
  const status=id=>results.find(x=>x.id===id).status;
  assert.equal(status('S033'),'메뉴 제한');
  assert.equal(status('S041'),'조회 보류');
  assert.equal(status('S022'),'입력 필요');
  assert.equal(status('S036'),'분석 가능');
  assert.doesNotMatch(JSON.stringify(results),/가상테스트|가상현장|130000|20000000/);
});
test('stopping the account check removes an outstanding listener at once',async()=>{
  const {checkAll}=await import('./work/check.mjs');
  const c=new AbortController();let closed=0;
  const wait=checkAll({access,day,base,signal:c.signal,notify:()=>assert.fail(),read:()=>()=>closed++});
  c.abort();
  assert.deepEqual(await wait,[]);assert.equal(closed,1);
});

test('all 80 analysis and follow-up paths round-trip both formats with synthetic evidence',async()=>{
  const {verifyFiles}=await import('./work/files.mjs');
  const pdf=await PDFDocument.create();pdf.addPage();
  const bytes=await pdf.save();
  let n=0;
  for(const [id,x] of examples){
    const first=request(id);
    const after=run(parseWork(x.next,first,base,day));
    const report=after.rows.length?after:run(first);
    if(id==='S079')report.pdf=bytes;
    const pages=await verifyFiles(report,()=>true,createCanvas);
    assert.ok(pages>=1,id);
    n++;
  }
  assert.equal(n,80);
  await assert.rejects(verifyFiles(run(request('S041')),()=>false,createCanvas),/expired/);
});
test('diagnostic month is consistent, unable to prove is distinct, file failure is visible',async()=>{
  const {checkJob,checkAll}=await import('./work/check.mjs');
  for(const id of ['S033','S053','S001','S003'])assert.equal(checkJob(id,base,'2027-01-06').from,base.from);
  assert.equal(checkJob('S013',base,'2027-01-06').from,'2027-01-07');
  const results=await checkAll({access,base,day,signal:new AbortController().signal,templates:sample.saved,notify:()=>{},
    read:(a,k,j,cb)=>{cb({rows:sample[k]||[]});return ()=>{};},
    verify:async report=>{if(report.title===work.S041.label)throw Error('fixture');return 1;}});
  const row=id=>results.find(x=>x.id===id);
  assert.equal(results.length,80);
  assert.equal(row('S010').selected,true);
  assert.equal(row('S078').status,'근거 확인');
  assert.equal(row('S041').files,'파일 확인 필요');
  assert.equal(row('S041').follow,'2행');
  assert.equal(row('S041').alternate,'현장별로 보여줘');
  assert.equal(row('S003').selected,true);
  assert.equal(row('S023').files,'—');
  assert.match(row('S053').files,/PDF 1쪽/);
  assert.doesNotMatch(JSON.stringify(results),/가상테스트|가상현장|130000|20000000/);
});
test('only real ledger menus permit these reads and scoped team reads still require their own bill entitlement',()=>{
  const team={...access,bills:[],paths:['/support/team-resource-detail']};
  assert.equal(permitted(team,'rooms'),true);
  assert.equal(permitted({...team,scoped:true},'rooms'),false);
  assert.equal(permitted({...team,paths:['/support/card-audit']},'cards'),true);
  assert.equal(permitted({...team,paths:['/support/cards/logs']},'cards'),false);
  assert.equal(permitted({...team,paths:['/admin/permission-change-logs']},'audit'),true);
  assert.equal(ledgers.invoices.collection,'tax_invoice_issues');
  assert.equal(ledgers.invoices.filter,'yearMonth');
  assert.equal(ledgers.photos.filter,'transactionDate');
});
test('missing payroll does not mark everyone missing and missing proof never becomes an upcoming deadline',()=>{
  assert.equal(analyze(request('S053'),{...sample,payroll:[]},access).rows.length,0);
  assert.equal(analyze(request('S049'),{...sample,payroll:[]},access).rows.length,0);
  const incident={createdByUid:access.uid,caseType:'검토',incidentDate:day};
  const job={...request('S069'),narrow:true};
  const check=record=>analyze(job,{cases:[{...incident,record}]},access);
  assert.equal(check('기한 2027년 2월 30일').rows.length,0);
  assert.match(check('').review,/기한 미확인/);
  assert.equal(check('기일 2025-01-06 기한 2027년 1월 3일, 마감일 2027.01.02').rows[0][2],'2027-01-02');
  assert.equal(check('발생일 2027-01-06').rows.length,0);
});
test('lease overrides, audit timestamps, draft charges and credit invoice pairs follow ERP schemas',()=>{
  const vehicles=[{id:'v',type:'LEASE',contract:{monthlyFee:100,leaseFeeByStartMonth:{'2026-12':200,'2027-01':250}}}];
  const lease=narrow=>analyze({...request('S035'),narrow},{...sample,vehicles},access,{car:'v',amount:'270'});
  assert.deepEqual(lease(false).rows[0].slice(2),[200,270,70]);
  assert.deepEqual(lease(true).rows[0].slice(2),[250,270,20]);
  const audit=[{category:'PERMISSION',timestamp:'2026-12-19T15:01:00.000Z',action:'직인 변경',details:'{"reason":"검토","name":"테스트"}'}];
  assert.deepEqual(analyze(request('S092'),{audit},access).rows,[['2026-12-20','도장','직인 변경','검토']]);
  const expenses=['draft','charged','settled'].map(status=>({...sample.expenses[0],id:'expense-'+status,status}));
  assert.equal(analyze(request('S029'),{expenses},access).rows[0][1],1);
  const invoices=sample.invoices.map(({supplyAmount,issueDate},i)=>({supplyAmount,issueDate,recipient:'가상',issueStatus:i===2?'deferred':'issued'}));
  assert.equal(analyze(request('S062'),{invoices},access).rows[0][2],1);
});
test('same chat preserves report scope and moves to the requested applicant or stops',()=>{
  const j=request('S023'),second=parseWork(examples.get('S023').next,j,base,day);
  assert.equal(run(second).rows[0][0],3);
  const single=analyze(second,{...sample,uploads:[]},access,{person:JSON.stringify([sheet.__sheet,2])},file);
  assert.ok(single.missing.length);
  assert.equal(single.rows.length,0);
  assert.equal(parseWork('저장한 분석 조건',null,base,day).from,base.from);
  assert.equal(request('S001').from,'2026-11-01');
  const outside=parseWork('현장별로 보여줘',request('S041'),base,day);
  const detail=run(parseWork('간 곳만 보여줘',outside,base,day));
  assert.match(refine(detail,askTable('공수 합계')).note,/간 곳 \/ 현장별/);
  const missing=analyze(request('S084'),{uploads:[]},access,{},file);
  assert.doesNotMatch(missing.rows[0][2],/날짜 형식/);
});

test('a summary of the ranked subset and the two files in its download agree',async()=>{
  const source=run(request('S041'));
  const report=refine(source,{...askTable('노무비 합계'),subset:askTable('공수 상위 1팀')});
  assert.equal(report.rows[0][3],300000);
  const {bundleFiles}=await import('./work/files.mjs');
  const archive=await require('jszip').loadAsync(await bundleFiles(report,{
    xlsx:await excelBytes(report),pdf:await pdfBytes(report,createCanvas),
  }));
  const names=Object.keys(archive.files);
  assert.equal(names.length,2);
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(await archive.file(names.find(n=>n.endsWith('.xlsx'))).async('uint8array'));
  assert.equal(book.worksheets[0].getCell('D6').value,300000);
  assert.equal((await PDFDocument.load(await archive.file(names.find(n=>n.endsWith('.pdf'))).async('uint8array'))).getPageCount(),1);
});

test('superseded monthly rows are not refunds and a negative amount alone is not partial cancellation',()=>{
  const cards=[
    {status:'CANCELLED',amount:1200},{cancelledAt:day,amount:-20},{status:'ACTIVE',amount:400},
    {status:'ACTIVE',amount:-30},{amount:-45,originalAmount:45},{originalAmount:80,cancelAmount:55}
  ];
  const report=analyze(request('S036'),{cards},access);
  assert.deepEqual(report.rows.map(r=>r.at(-1)),['원거래 확인','전액 후보','부분 취소 후보']);
  assert.match(report.note,/무효 처리 2행/);
  assert.deepEqual(analyze({...request('S036'),narrow:true},{cards},access).rows,[report.rows[2]]);
  assert.equal(analyze(request('S036'),{cards:cards.slice(0,2)},access).rows.length,0);
});
test('payroll matching counts include exact matches while the ranked comparison excludes unlinked rows',()=>{
  const data={...sample,payroll:[{...membership,rows:[{workerId:'w',totalManDay:1.5}]}]};
  const result=analyze(request('S053'),data,access);
  assert.match(result.note,/일치 1건 · 공수 차이 0건 · 급여 미연결 1건/);
  assert.equal(result.rows.length,1);
  assert.equal(analyze({...request('S053'),narrow:true},data,access).rows.length,0);
  assert.equal(run({...request('S053'),narrow:true}).rows.length,1);
  assert.equal(run(request('S044')).rows[0][2],1);
  assert.match(run({...request('S044'),narrow:true}).rows[0][3],/스냅샷/);
});
test('unverified sources cannot prove a delta, missed charge or understaffing',()=>{
  for(const [id,data] of [['S032',{office:[]}],['S013',{boards:[]}],['S049',{payroll:[{...membership,rows:[{workerId:'other'}]}]}]]){
    assert.equal(analyze({...request(id),narrow:true},{...sample,...data},access).rows.length,0,id);
  }
  const data={welfare:[{id:'a',quantity:2},{id:'b',assetId:'z',quantity:3},{id:'c',assetId:'z',quantity:2}],uploads:[]};
  const attached={rows:[{원장ID:'x',수량:10},{자산ID:'z',수량:1},{원장ID:'a',수량:5},{원장ID:'a',수량:2}]};
  const result=analyze({...request('S072'),narrow:true},data,access,{},attached);
  assert.equal(result.rows.length,1);assert.equal(result.rows[0][3],3);
  assert.match(result.note,/미확인 2건/);
});
test('selected sales combine direct payments and offsets once with no spillover from other invoices',()=>{
  const entry={id:'a',date:day,partnerName:'상호',transactionType:'매출',totalAmount:1500,paymentAmount:0};
  const income=[entry,{...entry,id:'b',matchedEntryId:'a',totalAmount:0,paymentAmount:200},
    {...entry,id:'c',matchedEntryId:'a',totalAmount:-100},{...entry,id:'d',matchedEntryId:'another',totalAmount:0,paymentAmount:900}];
  const get=narrow=>analyze({...request('S063'),narrow},{income},access,{sale:'a',memo:'검토'});
  assert.deepEqual(get(false).rows[0].slice(2,6),[1500,300,1200,2]);
  assert.deepEqual(get(true).rows.map(r=>r[1]),['기준 매출','연결 입금','매출 조정']);
  assert.equal(get(true).rows[0].at(-1),1200);
  assert.equal(get(true).rows[1].at(-1),'—');
  assert.equal(entry.paymentAmount,0);
  assert.deepEqual(run({...request('S067'),narrow:true}).columns,['항목','기존 값','제안 값','비교']);
});
test('dialog picks only named current options and numeric draft fields, preserving units and restraints',async()=>{
  const {formReply}=await import('./work/engine.mjs');
  const fields=[{key:'car',label:'대상 차량',options:[['a'],['b']]},{key:'amount',label:'월 리스비',type:'number'}];
  assert.equal(formReply('두 번째 대상 차량 선택해줘',fields).value,'b');
  assert.equal(formReply('리스비를 100만원으로 계산해줘',fields).value,'1000000');
  assert.equal(formReply('수량 5개로 다시 계산해줘',[{key:'quantity',type:'number'}]).value,'5');
  assert.ok(formReply('수량 5개로 계산해줘',fields).error);
  assert.ok(formReply('리스비 5개',fields).error);
  assert.ok(formReply('첫 번째',fields.concat(fields)).error);
  assert.ok(formReply('여덟 번째가 아닌 첫 번째',fields)===undefined);
  assert.equal(formReply('리스비 5만원으로 저장해줘',fields),undefined);
  assert.equal(formReply('금액 송금해줘',fields),undefined);
  assert.equal(parseWork('같은 파일로 중복·누락 행 점검',request('S082'),base,day).id,'S084');
  const next=parseWork('누락 행만 따로 뽑아줘 엑셀과 PDF로 만들어줘',request('S084'),base,day);
  assert.ok(next.follow&&next.narrow&&next.format==='both');
  assert.equal(refine(run(request('S041')),{...askTable('그중 몇 건이야?'),subset:askTable('공수 상위 1팀')}).rows[0][1],1);
});
test('two-file check validates the exact bytes served and rejects stale workbook or PDF',async()=>{
  const {verifyFiles}=await import('./work/files.mjs');
  const r=run(request('S041'));
  const pair={xlsx:await excelBytes(r),pdf:await pdfBytes(r,createCanvas)};
  assert.equal(await verifyFiles(r,()=>true,null,pair),1);
  await assert.rejects(verifyFiles({...r,rows:r.rows.slice(0,1)},()=>true,null,pair),/workbook/);
  await assert.rejects(verifyFiles(r,()=>true,null,{...pair,pdf:await pdfBytes(run(request('S010')),createCanvas)}),/document/);
});

test('a selected month replaces relative wording and does not treat an entry link as a receipt',()=>{
  const first=analyze({...request('S052'),...base},sample,access);
  assert.match(first.note,/2026-12-01 ~ 2026-12-31/);
  assert.doesNotMatch(first.note,/어제/);
  const next=analyze({...request('S052'),...base,narrow:true},{income:[{...sample.income[0],sourceId:'linked'}]},access);
  assert.deepEqual(next.rows[0].slice(-2),['있음','미확인']);
});
test('site publication review shows missing evidence without treating images as approved',()=>{
  const sites=[{id:'a',name:'미정'},{id:'b',name:'사진',approved:true,photos:['원본 경로'],startDate:day,endDate:day}];
  for(const id of ['S086','S088']){
    const report=analyze(request(id),{sites},access);
    assert.equal(report.rows.length,2);
    assert.match(report.review,/확인 필요 2곳/);
    assert.equal(analyze({...request(id),narrow:true},{sites},access).rows.length,0);
  }
});

test('a Korean month without a year uses the latest calendar occurrence and preserves the selected subset',()=>{
  const today='2027-01-02', jan=monthRange('2027-01');
  const ask=(text,job=null)=>parseWork(text,job,jan,today);
  const salary=ask('12월 공수와 급여 차이 알려줘');
  assert.deepEqual([salary.id,salary.from,salary.to],['S053','2026-12-01','2026-12-31']);
  const advance=ask('12월 대납 내역을 팀별로 정리해줘');
  assert.deepEqual([advance.id,advance.from,advance.to],['S052','2026-12-01','2026-12-31']);
  for(const q of ['11월도','11월로 바꿔줘','11월만 보여줘'])assert.equal(ask(q,advance).from,'2026-11-01');
  const job=ask('12월 외부지원 간 곳만 현장별로 보여줘');
  const tabular=askTable('노무비 상위 3개');
  assert.equal(tabular.n,3);
  const changed=ask('11월로 다시 조회해줘 엑셀과 PDF로 만들어줘',{...job,tabular});
  assert.deepEqual([changed.from,changed.direction,changed.detail,changed.tabular,changed.format],['2026-11-01','간 곳',true,tabular,'both']);
  assert.equal(ask('1월로 바꿔줘',changed).from,'2027-01-01');
});

test('never expand a single day to a month or silently accept invalid and conflicting dates',()=>{
  const ask=q=>parseWork(q,null,base,'2027-01-02');
  for(const date of ['12월 3일','2026년 12월 3일','2026-12-03','2026.12.03']){
    const report=ask(date+' 외부지원 내역 보여줘');
    assert.deepEqual([report.from,report.to],['2026-12-03','2026-12-03']);
  }
  for(const q of ['12월 3일 급여 공수 차이','13월 급여 공수 차이','2026-02-29 외부지원 내역','11월부터 12월까지 외부지원 내역','작년 11월 외부지원 내역','2026년 13월 외부지원 내역','1월 2월 급여 공수 차이'])assert.equal(ask(q),null,q);
});

test('Gemini batch uses only the 80 built-in conversations and matches both turns separately',async()=>{
  const {reviewExamples,batchCount}=await import('./work/review.mjs');
  const signal=new AbortController().signal;
  let n=0;const sent=new Set();
  const result=await reviewExamples({day,signal,ask:async(body,received)=>{
    assert.equal(received,signal);
    const {catalog,conversations}=JSON.parse(body.contents[0].parts[0].text);
    assert.equal(catalog.length,80);
    assert.equal(conversations.length,10);
    const first=conversations.map(([q,f])=>{
      const item=[...examples.values()].find(x=>x.ask===q);
      assert.equal(f,item.next);assert.ok(!sent.has(q));sent.add(q);
      return item.id;
    });
    assert.doesNotMatch(JSON.stringify(body),/가상테스트|가상도면|원장ID|qa-secret|customerId|workerId|accountId/);
    n++;
    return {first,next:[...first]};
  }});
  assert.equal(n,batchCount);assert.equal(n,8);
  assert.equal(result.size,80);
  for(const [id,v] of result)assert.equal(v,'두 질문 일치',id);
});
test('a model error or abort never silently succeeds, authorizes a read or spins on the gateway',async()=>{
  const {reviewExamples}=await import('./work/review.mjs');
  const c=new AbortController();let n=0;
  const result=await reviewExamples({signal:c.signal,ask:async body=>{
    n++;
    const qs=JSON.parse(body.contents[0].parts[0].text).conversations;
    const first=qs.map(([q])=>[...examples.values()].find(x=>x.ask===q).id);
    if(n===1)return {first,next:first.map(()=> 'unknown')};
    if(n===2)return {first,next:first,query:'another ledger'};
    throw Error('quota');
  }});
  assert.equal(n,3);assert.equal(result.size,30);
  assert.deepEqual(new Set(result.values()),new Set(['후속 보류','응답 형식 확인','호출 실패']));
  const empty=await reviewExamples({signal:c.signal,ask:async()=>{c.abort();return {};}});
  assert.equal(empty.size,0);
});
test('empty result receipts contain no fabricated business data and cannot be created on missing inputs',async()=>{
  const {emptyReceipt}=await import('./work/engine.mjs');
  const {verifyFiles}=await import('./work/files.mjs');
  const empty=analyze(request('S036'),{cards:[]},access);
  const result=emptyReceipt(empty);
  assert.match(result.title,/조회 확인서/);assert.equal(result.rows[0][1],'원장 0건');
  assert.ok(result.rows.flat().every(s=>typeof s==='string'));
  assert.equal(await verifyFiles(result,()=>true,createCanvas),1);
  assert.equal(emptyReceipt({...empty,error:'denied'}),null);
  assert.equal(emptyReceipt({...empty,missing:['required']}),null);
  assert.equal(emptyReceipt(run(request('S041'))),null);
  assert.equal(emptyReceipt(analyze(request('S036'),{cards:[{amount:3}]},access)).rows[0][1],'조건 일치 0건');
});
test('supplementary inputs stay scoped to their forms, no other ledger or model is opened on a mismatch',async()=>{
  const {checkAll,checkJob}=await import('./work/check.mjs');
  const params={access,base,day,signal:new AbortController().signal,notify:()=>{},
    monthly:true,verify:async()=>1,read:(a,k,j,cb)=>{cb({rows:sample[k]||[]});return ()=>{};}};
  for(const id of ['S052','S013','S073'])assert.equal(checkJob(id,base,day,true).from,base.from);
  assert.notEqual(checkJob('S016',base,day,true).from,base.from);
  const rows=await checkAll({...params,inputs:{S035:'120000',S067:'qa-secret'},sheet:{headers:['성명','예금주'],rows:[sheet]},
    reviews:new Map([['S022','후속 불일치']])});
  const find=id=>rows.find(x=>x.id===id);
  assert.equal(find('S022').provided,'첨부');assert.equal(find('S022').review,'후속 불일치');
  assert.equal(find('S060').provided,'');assert.equal(find('S060').files,'—');
  assert.equal(find('S035').provided,'직접 입력');assert.match(find('S035').files,/PDF/);
  assert.equal(find('S079').files,'—');
  assert.doesNotMatch(JSON.stringify(rows),/qa-secret|가상테스트|200000003/);
});
test('duplicate-bill evidence compares both windows and missing certificate dates do not imply a discrepancy',()=>{
  const overlap=run({...request('S033'),narrow:true});
  assert.equal(overlap.rows[0][5],5);
  const w={id:'worker',name:'가상'};
  const r=analyze({...request('S070'),narrow:true},{daily:[],workers:[w]},access,{worker:w.id});
  assert.equal(r.rows.length,0);assert.match(r.review,/미확인/);
  const missing=analyze({...request('S046'),narrow:true},{settlement:sample.settlement,office:[]},access);
  assert.equal(missing.rows.length,0);assert.match(missing.review,/대조 가능 0건/);
});

test('one explicit workbook can cover all eleven attachment flows, isolated from the signed PDF workflow',async()=>{
  const {checkAll,sheetTasks}=await import('./work/check.mjs');
  const approved={...sheet,일자:day,팀:'샘플',공수:1};
  const rows=[approved,{...approved,__line:3,현장명:'두번째',성명:'가상후보'}];
  const sheetData={headers:Object.keys(approved),rows};
  const calls=[];
  const checks=await checkAll({access,base,day,signal:new AbortController().signal,notify:()=>{},
    read:(account,key,j,cb)=>{calls.push(key);cb({rows:sample[key]||[]});return ()=>{};},
    sheet:sheetData,verify:async()=>1});
  const attached=checks.filter(r=>r.provided==='첨부');
  assert.deepEqual(attached.map(r=>r.id).sort(),[...sheetTasks].sort());
  for(const r of attached)assert.match(r.files,/PDF/,r.id);
  assert.equal(calls.includes('events'),false);
  assert.equal(checks.find(r=>r.id==='S079').provided,'');
  assert.doesNotMatch(JSON.stringify(checks),/가상후보|20000000[123]/);
});

test('typed teams, form choices and all-team follow-ups agree in all three reports',()=>{
  for(const id of ['S041','S029','S052']){
    const job={...request(id),...base};
    const missing=parseWork('그중 9팀만 보여줘',job,base,day);
    const data={...sample,income:[{...sample.income[0],date:day}]};
    assert.ok(missing?.follow,id);
    const invalid=analyze(missing,data,access);
    assert.ok(invalid.missing.length,id);
    assert.equal(invalid.rows.length,0,id);
    const chosen={...missing,team:'',selectedTeamId:'t'};
    const next=parseWork('2026년 11월',chosen,base,day);
    assert.equal(next.selectedTeamId,'t',id);
    const valid=analyze(chosen,data,access);
    assert.deepEqual(valid.missing,[],id);
    assert.equal(valid.controls.find(c=>c.key==='team').selected,'t',id);
    const named=parseWork('1팀만 보여줘',{...chosen,selectedTeamId:'u'},base,day);
    assert.equal(analyze(named,data,access,{team:'u'}).controls[0].selected,'t',id);
    for(const text of ['전체 팀','전체 팀으로 보여줘','모든 팀으로 다시 보여줘 엑셀과 PDF로 만들어줘']){
      const all=parseWork(text,chosen,base,day);
      assert.equal(all.team,'');assert.equal(all.selectedTeamId,'');
      assert.equal(all.from,base.from);assert.equal(all.id,id);
      const restored=analyze(all,data,access,{team:'stale'});
      assert.deepEqual(restored.missing,[],id);
      assert.equal(restored.controls[0].selected,'');
      assert.deepEqual(restored.rows,analyze(job,data,access).rows,id);
      if(text.includes('엑셀'))assert.equal(all.format,'both');
    }
    const stale=analyze({...chosen,selectedTeamId:'unknown'},data,access);
    assert.ok(stale.missing.length);assert.equal(stale.rows.length,0);
  }
});
test('ambiguous advance team names do not merge unrelated IDs or allow a blank receipt',async()=>{
  const {emptyReceipt}=await import('./work/engine.mjs');
  const row={...sample.income[0],teamId:'a',teamName:'1팀',date:day};
  const data={income:[row,{...row,id:'sale-b',teamId:'b'}]};
  const report=analyze({...request('S052'),...base,team:'1팀'},data,access);
  assert.equal(report.rows.length,0);assert.match(report.missing.join(''),/팀명/);
  assert.equal(emptyReceipt(report),null);
});
test('support direction without a company scope requires local clarification',async()=>{
  const {supportChoices,suggestionFor}=await import('./work/recommend.mjs');
  const q='지원 간 곳과 온 곳의 노무를 팀 기준으로 나눈 표가 필요해';
  assert.deepEqual(supportChoices(q).map(x=>x.id),['S041','S043']);
  assert.equal(suggestionFor(q),undefined);
  for(const text of ['외부'+q,'내부'+q,q+' 승인해줘',q+' 하지마','변경 요청'])assert.equal(supportChoices(text),undefined);
});
test('retry sends only unresolved built-in examples, validates both turns and records wrong codes safely',async()=>{
  const {reviewExamples,requestCount}=await import('./work/review.mjs');
  assert.equal(requestCount(21),3);
  const signal=new AbortController().signal;
  let count=0,progress;
  const result=await reviewExamples({signal,day,onlyIds:['S041','S041','private','S043'],progress:p=>{progress=p;},ask:async body=>{
    count++;
    const prompt=JSON.parse(body.contents[0].parts[0].text);
    assert.equal(prompt.conversations.length,2);
    assert.deepEqual(prompt.conversations.map(([q])=>q),['S041','S043'].map(id=>examples.get(id).ask));
    assert.doesNotMatch(JSON.stringify(body),/private/);
    assert.equal(body.generationConfig.responseJsonSchema.properties.next.maxItems,2);
    return {first:['S043','S043'],next:['S041','S041']};
  }});
  assert.equal(count,1);
  assert.deepEqual(progress,{started:1,total:1,answered:2});
  assert.equal(result.get('S041'),'첫 질문 불일치 (S043)');
  assert.equal(result.get('S043'),'후속 불일치 (S041)');
  const invalid=await reviewExamples({signal,day,onlyIds:['S041'],progress:p=>{progress=p;},
    ask:async()=>({first:['PrivateID'],next:['S041']})});
  assert.equal(invalid.get('S041'),'응답 형식 확인');assert.equal(progress.answered,0);
  await reviewExamples({signal,day,onlyIds:[],ask:()=>{count++;}});
  assert.equal(count,1);
});

test('reopened template in a batch verifies actual restored rows, never the one-line template label',async()=>{
  const {checkAll}=await import('./work/check.mjs');
  const reports=[],reads=[];
  const template={id:'a',label:'기준',when:day,job:{...request('S041'),detail:true,selectedTeamId:'t'},fields:{team:'t'}};
  const check=async (saved,account=access)=>{
    reports.length=0;reads.length=0;
    const result=await checkAll({access:account,base,day,templates:[saved],signal:new AbortController().signal,
      read:(a,k,j,cb)=>{reads.push(k);cb({rows:sample[k]||[]});return ()=>{};},
      verify:async r=>{reports.push(r);return 1;},notify:()=>{}});
    assert.equal(result.length,80);
    return result.find(r=>r.id==='S003');
  };
  const restored=await check(template);
  assert.equal(restored.count,1);assert.equal(restored.follow,'2행');
  assert.match(restored.files,/후속 · 엑셀 2행/);
  assert.equal(restored.label,work.S003.label);
  assert.ok(reports.some(r=>r.title===work.S041.label&&r.columns.includes('현장')&&r.rows.length===2));
  assert.ok(!reports.some(r=>r.title===work.S003.label));
  const blocked=await check(template,{...access,views:[]});
  assert.equal(blocked.status,'메뉴 제한');assert.equal(blocked.files,'—');
  assert.ok(!reads.includes('daily'));
  const stale=await check({...template,job:{...template.job,selectedTeamId:'gone'}});
  assert.equal(stale.status,'입력 필요');assert.equal(stale.files,'—');
  const illegal=await check({...template,job:request('S003')});
  assert.equal(illegal.files,'—');assert.equal(illegal.status,'입력 필요');
  assert.ok(!reads.includes('events'));
});

test('selective checks allow only known catalog rows and skip all reads on invalid input',async()=>{
  const {selectChecks,checkAll}=await import('./work/check.mjs');
  assert.deepEqual(selectChecks(''),[...examples.keys()]);
  assert.deepEqual(selectChecks('2, s041 2'),['S041']);
  for(const text of ['2, 81','0','S999','2,','2-9','2;1','1,2,비공개'])assert.deepEqual(selectChecks(text),[]);
  const logs=[];
  const run=onlyIds=>checkAll({access,base,day,onlyIds,signal:new AbortController().signal,notify:()=>{},
    read:(u,k,j,cb)=>{logs.push(k);cb({rows:sample[k]});}});
  assert.deepEqual(await run(selectChecks('3 99')),[]);
  assert.deepEqual(logs,[]);
  const result=await run(selectChecks('2 S041'));
  assert.deepEqual(logs,work.S041.sources);
  assert.equal(result.length,1);
  assert.equal(result[0].id,'S041');
});
test('a selected group of 20 uses two classifications without other examples or raw input',async()=>{
  const {selectChecks}=await import('./work/check.mjs');
  const {reviewExamples}=await import('./work/review.mjs');
  const group=selectChecks('9,10,19,20,29,30,39,40,48,49,50,58,59,60,68,69,70,78,79,80');
  const answers=[];
  const result=await reviewExamples({day,onlyIds:group,signal:new AbortController().signal,ask:async body=>{
    const asks=JSON.parse(body.contents[0].parts[0].text).conversations;
    const first=asks.map(([q])=>[...examples.values()].find(x=>x.ask===q).id);
    answers.push(first);
    return {first,next:first};
  }});
  assert.deepEqual(answers.map(a=>a.length),[10,10]);
  assert.deepEqual(answers.flat().sort(),[...group].sort());
  assert.equal([...result.values()].filter(x=>x==='두 질문 일치').length,20);
});
test('advance day wages are secondary evidence only, with a reversible day grouping and no assumed payment',()=>{
  const job={...request('S052'),...base},data={...sample,income:[],daily:[
    {...site,workers:[{...a,salaryModel:'일급제'},b]},
    {...site,date:'2026-12-23',workers:[{...a,salaryModel:'일당'}]},
    {...site,date:'2026-11-30',workers:[{...a,salaryModel:'일당'}]},
    {...site,cancelledAt:day,workers:[{...a,salaryModel:'일당'}]}]};
  const primary=analyze(job,data,access);
  assert.equal(primary.rows.length,0);
  assert.deepEqual(primary.basis.rows,[['1팀','일급제',2,3,600000]]);
  assert.match(primary.basis.note,/미확인 1행/);
  const follow=parseWork('근거 분석해줘 엑셀과 PDF로 만들어줘',job,base,day);
  assert.equal(follow.format,'both');
  const split=parseWork('일자별로 보여줘',follow,base,day);
  const basis=analyze(split,data,access);
  assert.equal(basis.rows.length,2);
  assert.deepEqual(basis.rows[0],['1팀','일급제',day,1,1.5,300000]);
  assert.equal(analyze(parseWork('팀별로 보여줘',split,base,day),data,access).rows.length,1);
  assert.equal(analyze(parseWork('원래 결과 보여줘',split,base,day),data,access).rows.length,0);
  assert.equal(analyze({...follow,team:'9팀'},data,access).rows.length,0);
  const limited=analyze(follow,data,{...access,paths:access.paths.filter(x=>x!=='/payroll/daily-advance-workbook')});
  assert.deepEqual(limited.sources,[ledgers.income.name]);
  assert.equal(limited.separateCounts,true);
  assert.ok(refine(limited,{action:'stats'}).missing.length);
});
test('only different teams in the same verified company provide internal daily evidence',()=>{
  const job={...request('S043'),basisOnly:true},data={...sample,settlement:[]};
  assert.equal(analyze(job,data,access).canGroupDays,false);
  data.teams=sample.teams.map(t=>({...t,companyId:'home'}));
  data.daily=[sample.daily[0],{...sample.daily[0],id:'new-month',date:'2027-01-01'},{...sample.daily[0],id:'same-team',teamId:'t'}];
  assert.deepEqual(analyze(job,data,access).rows,[['1팀','지원팀',1,1.5]]);
  assert.equal(analyze(job,{...data,companies:[{id:'home',name:'청연'}]},access).canGroupDays,false);
  assert.deepEqual(analyze(job,data,{...access,views:[]}).sources,[ledgers.settlement.name]);
});
test('salary allocations use the selected month and a masked worker, never inferring a filing or assigning an ambiguous payment',()=>{
  const job=request('S054'),pay=mode=>({workerId:'old',manualInput:{allocationMode:mode},grossAmount:500});
  const data={...sample,workers:[{...sample.workers[0],legacyId:'old'}],freelancers:[],freelancePay:[],
    payroll:[{yearMonth:'2026-12',...membership,rows:[pay('labor')]},{yearMonth:'2026-11',teamId:'u',rows:[pay('labor')]}]};
  const first=analyze(job,data,access);
  assert.equal(first.rows.length,1);assert.doesNotMatch(JSON.stringify(first),/가상테스트/);
  assert.match(first.rows[0][4],/노무 배분/);
  assert.deepEqual(first.rows[0].slice(1,4),['확인 필요','확인 필요','확인 필요']);
  assert.equal(analyze({...job,narrow:true},data,access).rows.length,0);
  const retired={...data,workers:[{...data.workers[0],retirementDate:day}]};
  assert.equal(analyze({...job,narrow:true},retired,access).rows.length,1);
  const registeredOnly={...data,workers:[],payroll:[],freelancers:sample.freelancers};
  assert.equal(analyze({...job,narrow:true},registeredOnly,access).rows.length,1);
  const corp={...data,freelancePay:sample.freelancePay,payroll:['t','u'].map(teamId=>({teamId,rows:[pay('corporate')]}))};
  const held=analyze(job,corp,access);
  assert.equal(held.rows.length,1);assert.equal(held.rows[0][1],'확인 필요');assert.match(held.rows[0][4],/귀속 팀 확인/);
  assert.equal(analyze(job,{...corp,payroll:corp.payroll.slice(0,1)},access).rows[0][1],500);
  assert.equal(analyze(job,data,{...access,paths:ledgers.freelancers.paths}).rows.length,0);
});
test('unmatched trade documents are shown per site without fuzzy joins or totals across unlike metrics',()=>{
  const job=request('S068');
  const estimates=[estimate,{...estimate,siteName:'가상현장2',documentType:'transaction'}];
  const report=analyze(job,{estimates},access);
  assert.equal(report.rows.length,0);
  assert.deepEqual(report.basis.rows.map(r=>r.slice(1,3)),[[1,0],[0,1]]);
  assert.equal(analyze(job,{estimates},access,{site:'gone'}).basis,undefined);
});
test('30 selected workflows round-trip independent evidence and explicitly hold two denied ledgers',async()=>{
  const {selectChecks,checkAll}=await import('./work/check.mjs');
  const {verifyFiles}=await import('./work/files.mjs');
  const ids=selectChecks('3,6,18,19,20,21,22,23,25,28,30,32,34,36,44,45,46,48,49,51,52,53,61,62,66,68,71,75,76,78');
  const user={...access,workerIds:[],paths:access.paths.filter(p=>![...ledgers.usage.paths,...ledgers.homepage.paths].includes(p))};
  const keys=[],reports=[];
  const out=await checkAll({access:user,base,day,monthly:true,onlyIds:ids,signal:new AbortController().signal,notify:()=>{},
    read:(u,k,j,cb)=>{keys.push(k);cb({rows:k==='menus'?user.paths.map(path=>({path})):[]});},
    verify:async(report,active)=>{
      if(report.basisOnly)reports.push(report);
      return verifyFiles(report,active,createCanvas);
    }});
  assert.equal(out.length,30);
  assert.deepEqual(out.filter(x=>x.status==='메뉴 제한').map(x=>x.id),['S093','S087']);
  assert.ok(!keys.includes('homepage')&&!keys.includes('usage'));
  assert.equal(reports.length,28);
  assert.ok(out.every(x=>x.files==='—'||x.files.startsWith('조회 확인서')));
  assert.equal(out.filter(x=>x.basisFiles.startsWith('엑셀')).length,28);
  assert.deepEqual(reports.find(r=>r.title.startsWith('휴무')).rows.map(r=>r[0]),['본인 작업자 연결']);
  assert.ok(reports.every(r=>!r.missing.length&&r.title.includes('조회 근거 분석')));
});
test('a failed or interrupted ledger cannot generate evidence or a report',async()=>{
  const {checkAll}=await import('./work/check.mjs');
  const results=await checkAll({access,base,day,onlyIds:['S043','S052'],signal:new AbortController().signal,notify:()=>{},
    read:(u,k,j,cb)=>cb(k==='daily'?{error:'조회 거절'}:{rows:[]}),verify:()=>assert.fail('unexpected file')});
  assert.ok(results.every(r=>r.status==='조회 보류'&&r.files==='—'&&r.basisFiles==='—'));
});

test('per-tab recovery excludes all private fields, expires and has a different key for every user/scope',async()=>{
  const {checkpoint,resumeKey,persistCheckpoint,readCheckpoint}=await import('./work/resume.mjs');
  const key=await resumeKey({...access,scope:'sensitive-menu'}),cache=new Map();
  assert.ok(key&&!key.includes('sensitive'));
  assert.notEqual(key,await resumeKey({...access,scope:'different'}));
  assert.notEqual(key,await resumeKey({uid:'different',scope:'sensitive-menu'}));
  const before=globalThis.sessionStorage;
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{setItem:(k,v)=>cache.set(k,v),getItem:k=>cache.get(k),removeItem:k=>cache.delete(k)}});
  try{
    const mark={ids:['S041','S054'],matches:['S041'],monthly:true,month:'2026-12',at:1000,done:1};
    assert.ok(persistCheckpoint(key,{...mark,username:'private',raw:sample}));
    assert.deepEqual(readCheckpoint(key,2000),mark);
    assert.deepEqual(JSON.parse(cache.get(key)),mark);
    assert.throws(()=>checkpoint({...mark,matches:['S053']}));
    assert.equal(readCheckpoint(key,3601000),null);
    assert.equal(cache.size,0);
  }finally{Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:before});}
});

test('phrases for all 80 menu labels accept polite speech, dates and export follow-ups without dropping negatives',()=>{
  for(const [id] of examples){
    const job=parseWork('혹시 '+work[id].label+' 좀 보여줄래?',null,base,day);
    assert.equal(job?.id,id,work[id].label);
    const next=parseWork('이어서 '+examples.get(id).next,job,base,day);
    assert.equal(next?.id,id,examples.get(id).next);
  }
  assert.equal(parseWork('지난달 승인 안된 경비 목록 뽑아줘',null,base,day).id,'S029');
  const wage=parseWork('11월 급여랑 출역일보 공수 안맞는 팀 찾아줘 엑셀과 PDF로 만들어줘',null,base,day);
  assert.deepEqual([wage?.id,wage?.from,wage?.format],['S053','2026-11-01','both']);
  assert.equal(parseWork('외부지원에서 1팀은 빼줘',null,base,day),null);
  assert.deepEqual(askTable('그중 공수가 가장 높은 3팀만 보여줄래?'),{action:'order',key:'공수',desc:true,n:3});
});

test('memory replays only query conditions and rechecks current access, selected ID and period',async()=>{
  const {entryFor,rememberEntry,replayEntry,previousRequest}=await import('./work/memory.mjs');
  const job={...request('S041'),...monthRange('2026-01'),selectedTeamId:'t',detail:true,format:'both',tabular:{action:'order',n:3,key:'공수',desc:true}};
  const prev=parseWork('그전 달도 보여줘',job,base,day);
  assert.deepEqual([prev.from,prev.to,prev.selectedTeamId,prev.detail,prev.tabular.n,prev.format],['2025-12-01','2025-12-31','t',true,3,'']);
  assert.equal(parseWork('다음 달로 바꿔줘',prev,base,day).from,job.from);
  assert.equal(parseWork('다음 달', {...job,from:job.to},base,day),null);
  const history=rememberEntry(rememberEntry([],entryFor(job)),entryFor(prev));
  assert.equal(rememberEntry(history,entryFor(job)).length,2);
  const restored=replayEntry(history[previousRequest('이전 2번째 조건 다시 보여줘')]);
  assert.equal(restored.from,job.from);
  assert.equal(restored.format,'');
  assert.throws(()=>analyze(restored,sample,{...access,views:[]}),/permission/);
  assert.ok(analyze({...restored,selectedTeamId:'gone'},sample,access).missing.length);
  assert.equal(previousRequest('이전 업무로 돌아가'),0);
  assert.equal(previousRequest('이전 업무로 돌아가지마'),undefined);
});

const marginJob=()=>parseWork('12월 전체 팀별 매출과 인건비, 숙소비, 차량비, 경비를 비교해서 수익률 분석해줘',null,base,'2027-02-10');
function marginData(){
  const make=(teamId,rate,yearMonth='2026-12')=>({id:'doc'+teamId,yearMonth,teamName:teamId+'팀',teamId,confirmedAt:day,
    sales:[{id:'a',amount:1000}],purchases:[{id:'b',amount:100}],additions:[],deductions:[
      {id:'p',amount:500,origin:'monthly_wage_payroll'},{id:'r',amount:100,origin:'accommodation_billing'},
      {id:'c',amount:50,origin:'vehicle_billing'},{id:'e',amount:250-rate*10,origin:'team_expense_claim'}]});
  const bill={issuedToType:'team',status:'confirmed',yearMonth:'2026-12',teamId:'1'};
  return {settlement:['1','2','3','4'].map((id,i)=>make(id,(i+1)*5)),
    priorSettlement:[make('1',10,'2026-11'),make('2',5,'2026-11')],
    payroll:[{...bill,id:'p',rows:[{workerId:'w',grossAmount:500}]}],rooms:[{...bill,id:'r',totalAmount:100}],
    cars:[{...bill,id:'c',totalAmount:50}],expenses:[{...bill,id:'e',amount:200,status:'approved'}]};
}
test('profit analysis joins five ledgers without double deductions and retains the bottom three during month comparison',()=>{
  const job=marginJob(),data=marginData();
  assert.equal(job.portfolio,true);
  const r=analyze(job,data,access);
  assert.deepEqual(r.rows[0],['1팀','확정',1000,100,850,0,50,5,'4개 일치']);
  const lowest=parseWork('그중 수익률이 낮은 팀 3개만 골라서 원인을 분석해줘',job,base,day);
  const compare=parseWork('전월이랑 비교하고 그래프도 넣어줘',lowest,base,'2027-02-02');
  assert.deepEqual([compare.from,compare.mode,compare.compare,compare.rank.n],['2026-12-01','why',true,3]);
  const why=analyze(compare,data,access);
  assert.equal(why.rows.length,3);assert.deepEqual(why.rows[0].slice(-5),['급여',5,'확정',10,-5]);
  assert.equal(why.rows[2].at(-1),'확인 필요');
  const proof=analyze(parseWork('원장 대조해줘',compare,base,day),data,access);
  assert.equal(proof.rows.length,12);assert.ok(proof.rows.slice(0,4).every(r=>r.at(-1)==='일치'));
  assert.equal(proof.rows[4][5],'확인 필요');
  assert.throws(()=>analyze(compare,{...data,priorSettlement:undefined},access),/incomplete/);
  assert.throws(()=>analyze(compare,data,{...access,paths:ledgers.settlement.paths}),/permission/);
  assert.deepEqual(exportRequest('사장님 보고용 PDF랑 세부내역 엑셀로 만들어줘'),{text:'',format:'both'});
});
test('profit rates exclude duplicate settlement items and no-sales cases, retain provisional labels and include ties',()=>{
  const job=marginJob(),data=marginData();
  data.settlement[0].sales=[];
  data.settlement[1].deductions.push(data.settlement[1].deductions[0]);
  data.settlement[2].confirmedAt=null;
  data.settlement[3].deductions=data.settlement[2].deductions;
  const report=analyze(job,data,access);
  assert.equal(report.rows[0][7],'확인 필요');
  assert.equal(report.rows[1][1],'항목 확인');
  assert.equal(report.rows[2][1],'미확정');
  assert.equal(analyze({...job,rank:{n:1,desc:false}},data,access).rows.length,2);
});

test('report checks distinguish duplicate IDs from equal values, and refuse a bad delta or a different PDF of the same title',async()=>{
  const {reportChecks}=await import('./work/quality.mjs');
  const {verifyFiles}=await import('./work/files.mjs');
  const r=analyze(marginJob(),marginData(),access);
  assert.equal(reportChecks(r).checked,8);
  const tampered=structuredClone(r);tampered.rows[0][6]++;
  assert.ok(reportChecks(tampered).failures);
  await assert.rejects(excelBytes(tampered),/calculation/);
  assert.equal(reportChecks({...r,rows:[...r.rows,r.rows[0]]}).duplicates,1);
  assert.throws(()=>analyze(request('S041'),{...sample,daily:[sample.daily[0],sample.daily[0]]},access),/duplicate/);
  const other={...r,rows:r.rows.slice(1)};
  await assert.rejects(verifyFiles(r,()=>true,createCanvas,{xlsx:await excelBytes(r),pdf:await pdfBytes(other,createCanvas)}),/document/);
});

test('branded summary and detail have matching totals, a chart and a verified PDF',async()=>{
  const {highlights}=await import('./work/presentation.mjs'),{verifyFiles}=await import('./work/files.mjs');
  const r=analyze(marginJob(),marginData(),access);
  const insight=highlights(r);
  assert.equal(insight.headline.name,'수익률(%)');assert.equal(insight.headline.total,null);
  assert.equal(insight.summary.find(x=>x.name==='정산 순액(원)').total,500);
  const xlsx=await excelBytes(r),pdf=await pdfBytes(r,createCanvas);
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(xlsx);
  assert.deepEqual(workbook.worksheets.map(w=>w.name),['청연 분석','보고 요약']);
  const view=workbook.worksheets[1];
  assert.equal(view.getCell('B9').value,5);assert.match(view.getCell('C9').value,/▰/);
  assert.equal(await verifyFiles(r,()=>true,createCanvas,{xlsx,pdf}),1);
  const partial=highlights({...r,rows:[r.rows[0],r.rows[1].map((v,i)=>i===6?'확인 필요':v)]});
  assert.equal(partial.summary.find(x=>x.name==='정산 순액(원)').total,null);
});

test('empty follow-up keeps the original, its empty receipt and the count question separate',async()=>{
  const {checkAll}=await import('./work/check.mjs');
  const {verifyFiles}=await import('./work/files.mjs');
  const files=[];
  const [row]=await checkAll({base,access,day,onlyIds:['S086'],signal:new AbortController().signal,notify:()=>{},
    read:(user,kind,query,cb)=>{cb({rows:kind==='sites'?[{id:'a',name:'미정'}]:[]});return ()=>{};},
    verify:(r,valid)=>{files.push(r);return verifyFiles(r,valid,createCanvas);}});
  assert.equal(row.follow,'0행');
  assert.match(row.files,/^첫 표/);
  assert.match(row.extraFiles,/후속 0행 확인서.+첫 표 건수 재질문/);
  assert.ok(files.some(f=>f.title.includes('조회 확인서')));
  assert.equal(files.at(-1).rows[0][1],1);
});

test('explicit graph request retains the cohort and wide currency values are drawn once per PDF cell',async()=>{
  const current=marginJob(),job=parseWork('전월이랑 비교하고 그래프도 넣어줘',current,base,day);
  assert.ok(job.chart&&job.compare);
  assert.equal(parseWork('그래프 보여줘',current,base,day).from,current.from);
  const calls=[];
  const r={...base,title:'금액',columns:Array.from({length:13},(_,i)=>'항목'+i),rows:[Array(13).fill(-12345678901)],sources:['검증']};
  await pdfBytes(r,(w,h)=>{
    const canvas=createCanvas(w,h),ctx=canvas.getContext('2d'),draw=ctx.fillText.bind(ctx);
    ctx.fillText=(...args)=>{calls.push(args);draw(...args);};
    return canvas;
  });
  assert.equal(calls.filter(([text,,,width])=>text==='-12,345,678,901'&&width<120).length,13);
});

test('compare relative to the selected earnings month, reject multiple targets and isolate missing source checks',()=>{
  const first=marginJob();
  const before=parseWork('수익률이 낮은 팀 3개만 보여줘',first,base,day);
  for(const q of ['지난달이랑 비교해줘','전월과 비교해줘','이전달 대비 보여줘']){
    const next=parseWork(q,before,base,'2027-03-01');
    assert.deepEqual([next?.from,next?.rank?.n,next?.compare],['2026-12-01',3,true],q);
  }
  const compare=parseWork('2026-12 전체 팀 수익률 하위 3팀 전월과 비교해줘',null,base,'2027-03-01');
  assert.deepEqual([compare?.from,compare?.rank?.n,compare?.compare],['2026-12-01',3,true]);
  assert.equal(parseWork('2팀과 3팀 수익률 비교해줘',first,base,day),null);
  assert.equal(parseWork('11월 12월 팀별 수익률 비교해줘',null,base,day),null);
  const d={...marginData(),settlement:[]};
  const missing=analyze(compare,d,access);
  assert.equal(missing.rows.length,0);
  assert.ok(missing.basis?.separateCounts);
  const basis=analyze(parseWork('근거 분석해줘',compare,base,day),d,access);
  assert.ok(basis.basisOnly);assert.match(basis.rows.find(r=>r[0]==='전월 정산')[2],/직전 달/);
  assert.equal(analyze({...compare,team:'4팀'},d,access).basis,undefined);
});

test('mixed material units are never aggregated, graphed or ranked together',async()=>{
  const {highlights}=await import('./work/presentation.mjs');
  const {reportChecks}=await import('./work/quality.mjs');
  const table={title:'기간 집계',columns:['품목','단위','입고','출고','기간 증감'],rows:[['가','EA',5,2,3],['나','m',10,3,7]]};
  assert.equal(highlights(table).chart.length,0);
  for(const q of ['입고 합계','출고 상위 2개'])assert.match(refine(table,askTable(q)).missing[0],/단위/);
  assert.equal(reportChecks(table).checked,2);
  table.rows[1][1]='EA';
  assert.equal(highlights(table).headline.total,15);
  table.rows[1][4]=4;
  assert.equal(reportChecks(table).failures,1);
});

// Release 8–17. All source rows and gateway responses below are synthetic.
import {examplesForFlow as flowPrompts} from './work/dialogue.mjs';
import {workflowSpec,planRequest,makePlan,workflows} from './work/planner.mjs';
import {reportChecks as auditReport} from './work/quality.mjs';
import {previews} from './work/previews.mjs';
import {present as layoutFor} from './work/presentation.mjs';
import {verifyFiles as verifyBook} from './work/files.mjs';
import {preferences,preferenceKey} from './work/preferences.mjs';
const flowJob=key=>parseWork(flowPrompts[key],null,base,day);

test('80 workflows × 30 distinct utterances retain task identity and date scope',()=>{
  const unique=new Set();
  for(const [id] of examples)for(const intro of ['그럼','혹시','도우미야','부탁인데','제미니야']){
    for(const verb of ['조회해줘','찾아줘','보여줘','정리해줘','분석해줘','확인해줘']){
      const text=[intro,work[id].label,verb].join(' ');
      unique.add(text);
      const j=parseWork(text,null,base,day);
      assert.equal(j?.id,id,text);assert.ok(!j.flow&&!j.preview&&!j.follow);
      assert.equal(j.from,parseWork(work[id].label+' 보여줘',null,base,day).from,text);
    }
  }
  assert.equal(unique.size,2400);
});
test('315 compound plans across periods, detail choices, issues, roles, missing and denied sources',()=>{
  let count=0;
  for(const [key,text] of Object.entries(flowPrompts))for(let n=1;n<=15;n++)for(let variant=0;variant<3;variant++){
    const date=new Date(Date.UTC(2025,n,1+n)).toISOString().slice(0,10);
    const phrase=['도우미야 ','그럼 ','혹시 '][variant]+text+['',' 엑셀로 만들어줘',' PDF로 만들어줘'][variant];
    const job=parseWork(phrase,null,monthRange(date.slice(0,7)),date);
    assert.equal(job?.flow,key,phrase);assert.equal(job.day,date);
    const spec=workflowSpec(job,access),plan=planRequest(job,access);
    const order=variant===1?spec.order.slice().reverse():spec.order;
    const requested=plan.resolve({steps:order});
    const data=Object.fromEntries(spec.sources.map(k=>[k,variant===0?[]:sample[k]||[]]));
    const r=analyze(requested,data,access);
    assert.deepEqual(r.sections.map(s=>s.code),order);
    assert.equal(r.rows.length,order.length);
    assert.equal(auditReport(r).failures,0,key);
    const index=n%order.length;
    const follow=parseWork((index+1)+'번째 항목 보여줘',requested,base,day);
    assert.equal(follow?.focus,order[index],key);
    const filtered=parseWork('문제만 보여줘',follow,base,day);
    const f=analyze(filtered,data,access);
    assert.equal(f.rows.length,r.sections[index].count);
    assert.equal(f.from,r.sections[index].from);
    assert.throws(()=>analyze(requested,{...data,[spec.sources[0]]:null},access),/incomplete/);
    assert.throws(()=>analyze(requested,data,{...access,uid:''}),/permission/);
    assert.throws(()=>plan.resolve({steps:order.concat(order[0])}),/plan/);
    count++;
  }
  assert.equal(count,315);
});
test('live planner limits content, validates response and propagates cancellation without retry',async()=>{
  const j={...flowJob('pay'),team:'테스트비밀팀',restore:{amount:'9999999'}};
  const {body,resolve}=planRequest(j,access);
  assert.doesNotMatch(JSON.stringify(body),/비밀팀|9999999|2026|@|workerId|payroll|advances|qa/);
  const steps=workflows.pay.items;
  for(const bad of [{steps:[...steps,'write']},{steps:steps.slice(1)},{steps,approval:true},{steps:steps.map(()=>steps[0])},null]){
    assert.throws(()=>resolve(bad),/plan/);
  }
  const a=new AbortController();let calls=0;
  await assert.rejects(makePlan(j,access,async()=>{calls++;a.abort();return {steps};},a.signal),/cancelled/);
  for(const why of ['timeout','permission','quota','offline','exhausted']){
    await assert.rejects(makePlan(j,access,async()=>{calls++;throw Error(why);},new AbortController().signal),new RegExp(why));
  }
  assert.equal(calls,6);
  assert.throws(()=>planRequest(j,{...access,views:[]}),/permission/);
  const limited=workflowSpec(flowJob('brief'),{...access,views:[],paths:['/tasks']});
  assert.deepEqual(limited.order,['S005']);
});
test('same conversation follows 12 instructions through cost, rank, compare, drill-down and file generation',async()=>{
  let prev=null;
  const chat=['12월 팀별 매출 보여줘','거기서 인건비랑 경비 빼봐','수익률 낮은 순으로 정리해',
    '그중 3개 팀만 전월이랑 비교해','박팀장한테 보여줄 자료로 만들어줘','비용 구조 보여줘','원장 대조해줘',
    '전체 팀 정산표 보여줘','수익률 낮은 3팀만 보여줘','전월과 비교해줘','그래프로 보여줘','대표 보고용 엑셀과 PDF 만들어줘'];
  for(const [i,q] of chat.entries()){
    const j=parseWork(q,prev,base,day);
    assert.ok(j?.portfolio,q);assert.equal(j.from,base.from,q);
    if(i===1)assert.ok(j.explainCost);
    if(i===3){assert.equal(j.rank.n,3);assert.ok(j.compare);}
    if(i===4)assert.equal(j.audience,'team');
    const r=analyze(j,marginData(),access);
    assert.equal(auditReport(r).failures,0,q);assert.ok(r.rows.length,q);
    prev=j;
  }
  assert.equal(prev.audience,'executive');assert.equal(prev.format,'both');
  const r=layoutFor(analyze(prev,marginData(),access),prev.audience);
  assert.match(r.title,/대표 보고용/);
  assert.ok(await verifyBook(r,()=>true,createCanvas)>0);
});
test('compound reports deliver their exact source-specific tables and verify all Excel tabs and PDF pages',async()=>{
  for(const key of Object.keys(workflows)){
    const r=layoutFor(analyze(flowJob(key),sample,access),'team');
    const bytes=await excelBytes(r);
    const b=new ExcelJS.Workbook();await b.xlsx.load(bytes);
    assert.equal(b.worksheets.length,r.sections.length+2);
    assert.ok(await verifyBook(r,()=>true,createCanvas,{xlsx:bytes})>=1+r.sections.filter(s=>s.rows.length).length);
    if(key==='pay'){
      b.worksheets[2].getCell('A5').value='altered';
      await assert.rejects(verifyBook(r,()=>true,createCanvas,{xlsx:await b.xlsx.writeBuffer()}),/workbook/);
    }
  }
});
test('ambiguous names are never merged, missing expenses block a margin and overcounted formulas prevent export',async()=>{
  const a={siteId:'id',siteName:'북측'},data={...sample,income:[{...a,transactionType:'매출',totalAmount:100}],
    expenses:[{...a,status:'charged',amount:20}],daily:[{...a,date:day,workers:[{amount:30}]}]};
  const task={...flowJob('site'),focus:'siteMargin'};
  const r=analyze(task,data,access);
  assert.equal(r.rows[0][4],50);
  assert.equal(analyze(task,{...data,expenses:[]},access).rows[0][4],'확인 필요');
  const other=analyze(task,{...data,income:[{...data.income[0],siteId:''}],expenses:[{...data.expenses[0],siteId:'other'}]},access);
  assert.equal(other.rows.length,3);assert.ok(other.rows.every(x=>!Number.isFinite(x[4])));
  const all=analyze(flowJob('site'),data,access);
  all.sections.find(s=>s.code==='siteMargin').rows[0][4]=99;
  await assert.rejects(excelBytes(all),/calculation/);
});
test('all six preview modes are read-only, target-bound, validate proposals and never persist user fields',async()=>{
  const data={...sample,estimates:sample.estimates.map(r=>({...r,issueDate:day,total:500})),
    payroll:sample.payroll.map(r=>({...r,id:'pay'}))};
  const original=JSON.stringify(data);
  for(const [key,t] of Object.entries(previews)){
    const j=parseWork(t.label+' 승인 전 미리보기',null,base,day);
    assert.equal(j.preview,key);
    const first=analyze(j,data,access);
    const fields={workerName:'가상테스트',expenseDate:day,teamLabel:'1팀',amount:'100',target:first.controls.find(c=>c.key==='target')?.options[0]?.[0]};
    const r=analyze(j,data,access,fields);
    assert.deepEqual(r.missing,[],key);assert.ok(r.rows.length&&r.draft);
    await assert.rejects(excelBytes(r),/preview/);
    await assert.rejects(pdfBytes(r,createCanvas),/preview/);
    assert.match(r.note,/미반영/);assert.doesNotMatch(JSON.stringify(r.rows),/가상테스트/);
    if(fields.target)assert.ok(analyze(j,data,access,{...fields,target:'invalid'}).missing.length);
    if(key!=='worker')for(const amount of ['1.2','-1','2e3','9007199254740992'])
      assert.ok(analyze(j,data,access,{...fields,amount}).missing.length,key);
    assert.throws(()=>analyze({...j,id:'S001'},data,access),/plan/);
    assert.throws(()=>analyze(j,data,{...access,paths:[]}),/permission/);
    assert.throws(()=>analyze({...j,tabular:{action:'stats'}},data,access),/plan/);
  }
  assert.equal(JSON.stringify(data),original);
  const v=preferences({stars:['pay','pay','bad','S005'],audience:'team',amount:999,text:'비밀',uid:'bad'},access);
  assert.deepEqual(v,{stars:['pay','S005'],audience:'team'});
  assert.deepEqual(preferences(v,{...access,paths:[]}).stars,[]);
  assert.notEqual(await preferenceKey({...access,scope:'a'}),await preferenceKey({...access,scope:'b'}));
});

test('a worker contract check uses only stable IDs and only the provided attachment',()=>{
  const job=parseWork('작업자 정보와 근로계약서 필수서류 점검해줘',null,base,day);
  assert.equal(job?.flow,'people');
  const source={workers:[{id:'w',name:'동명후보'},{id:'b',name:'동명후보'}],links:[]};
  const local={headers:['작업자ID','근로계약서'],rows:[{작업자ID:'w',근로계약서:'체결'},{작업자ID:'xx',근로계약서:'체결'}]};
  const j={...job,focus:'documents'};
  assert.deepEqual(analyze(j,source,access,{},local).rows.map(x=>x[4]),['체결','미연결']);
  assert.ok(analyze(j,source,access).rows.every(x=>x[4]==='미첨부'));
  assert.throws(()=>analyze(j,source,access,{},file),/contract/);
});
test('inventory reconciles selected units, rejects unmatched counts and does not invent missing return dates',()=>{
  const tx={...site,materialId:'m',unit:'EA',quantity:2};
  const data={inbound:[{...tx,id:'in',quantity:7}],outbound:[{...tx,id:'out'}]};
  const j=flowJob('stock');
  const row={현장ID:'s',자재ID:'m',단위:'EA',기초수량:10,실사수량:14,출고ID:'out',반납기한:'2026-12-21'};
  const local={headers:Object.keys(row),rows:[row]};
  const view=analyze(j,data,access,{},local);
  assert.deepEqual(view.sections.find(s=>s.code==='inventory').rows[0].slice(-4),[15,14,-1,'수량 차이']);
  assert.equal(auditReport(view).failures,0);
  assert.equal(view.sections.find(s=>s.code==='late').rows.length,1);
  assert.equal(analyze({...j,focus:'late'},data,access).rows.length,0);
  row.단위='kg';row.반납기한='2026-02-30';
  assert.equal(analyze({...j,focus:'inventory'},data,access,{},local).rows[0][7],'확인 필요');
  assert.equal(analyze({...j,focus:'late'},data,access,{},local).rows.length,0);
});
test('billing checks require stable teams and an expense duplicate needs more than an equal amount',()=>{
  const d=marginData(),e={id:'a',amount:40,chargeToTeamId:'1',date:day,category:'식대',siteId:'s'};
  const data={...d,office:[],expenses:[...d.expenses,e,{...e,id:'b'},{...e,id:'c',siteId:'z'}]};
  const job=flowJob('cost'),result=analyze(job,data,access);
  assert.equal(result.sections.find(s=>s.code==='expenseCopies').rows[0][4],2);
  const bills=result.sections.find(s=>s.code==='billCheck');
  assert.ok(bills.rows.slice(0,3).every(x=>x.at(-1)==='일치'));
  assert.ok(bills.rows.slice(3).every(x=>x.at(-1)==='대조 미확인'));
});
test('saved reports discard names, fields, cross-role and invalid filters',async()=>{
  const {saveCondition,restoreCondition}=await import('./work/preferences.mjs');
  const report={...marginJob(),restore:{team:'secret'},rank:{n:3,desc:false},compare:true};
  const stored=saveCondition(report,access);
  assert.ok(!JSON.stringify(stored).includes('secret'));
  assert.deepEqual(restoreCondition(stored,access,day).rank,report.rank);
  assert.equal(restoreCondition(stored,{...access,paths:[]},day),undefined);
  assert.equal(saveCondition({...report,selectedTeamId:'secret'},access),undefined);
  assert.equal(restoreCondition({...stored,month:'2026-99'},access,day),undefined);
});

test('conflicting site identity never joins estimates, progress claims or income',()=>{
  const estimates=[{...estimate,siteId:'a'},{...estimate,siteId:'b',documentType:'transaction'}];
  assert.equal(analyze(request('S068'),{estimates},access).rows.length,0);
  const progress=[{...site,siteId:'a',billingAmount:10},{...site,siteId:'b',billingAmount:20}];
  const income=[{...site,siteId:'',totalAmount:30,transactionType:'매출'}];
  assert.ok(analyze(request('S066'),{progress,income},access).rows.every(row=>row[2]==='확인 필요'));
});
test('compound PDF pages continue numbering and keep a verifiable read time',async()=>{
  const report={...analyze(flowJob('cost'),sample,access),readAt:'2026-12-02 12:00:05 KST'};
  const pages=[];
  const track=(w,h)=>{
    const canvas=createCanvas(w,h),ctx=canvas.getContext('2d'),write=ctx.fillText.bind(ctx);
    ctx.fillText=(s,x,y,...rest)=>{if(y===1142&&x===w-120)pages.push(Number(s));write(s,x,y,...rest);};
    return canvas;
  };
  const pdf=await pdfBytes(report,track);
  assert.ok(pages.length>1);
  assert.deepEqual(pages,Array.from({length:pages.length},(_,i)=>i+1));
  assert.equal(await verifyBook(report,()=>true,createCanvas,{pdf}),pages.length);
  await assert.rejects(verifyBook({...report,readAt:'different'},()=>true,createCanvas,{pdf}),/document/);
});

test('spoken requests for a pair preserve the current result and reject negation and transmission',()=>{
  for(const q of ['이거 엑셀이랑 PDF 둘 다 줘','방금 결과를 PDF랑 엑셀 두 개 다 만들어 줘','엑셀로 주고 PDF도 줘','이 표를 PDF와 엑셀로 같이 뽑아줘'])
    assert.deepEqual(exportRequest(q),{text:'',format:'both'},q);
  for(const q of ['엑셀 말고 PDF 둘 다 줘','엑셀과 PDF 둘 다 전송해줘','주민번호 포함해서 엑셀과 PDF 둘 다 줘'])
    assert.ok(exportRequest(q).text,q);
  const j=parseWork('2026년 11월 전체 팀 수익률 하위 3팀 전월과 비교해줘 엑셀이랑 PDF 둘 다 줘',null,base,day);
  assert.equal(j.from,'2026-11-01');assert.equal(j.format,'both');assert.equal(j.compare,true);
  assert.deepEqual(j.rank,{n:3,desc:false});
});
test('planner discards an invalid response without recontacting Gemini or changing the permitted request',async()=>{
  const job={...marginJob(),compare:true,format:'both',rank:{n:3,desc:false}};
  const order=['revenue','expenses','cross','rate','prior'];
  let calls=0;
  for(const steps of [[...order].reverse(),['revenue','write'],['revenue'],['revenue','cross','expenses','rate','prior']]){
    const planned=await makePlan(job,access,async()=>{calls++;return {steps,paths:['secret']};},new AbortController().signal);
    assert.equal(planned.localPlan,true);assert.equal(planned.planned,false);
    assert.deepEqual(planned.marginOrder,order);assert.equal(planned.paths,undefined);
    assert.deepEqual(analyze(planned,marginData(),access).rows,analyze(job,marginData(),access).rows);
  }
  assert.equal(calls,4);
  const planned=await makePlan(job,access,async()=>({steps:[...order].reverse()}),new AbortController().signal);
  assert.equal(planned.localPlan,true);
  const allowed=await makePlan(job,access,async()=>({steps:order}),new AbortController().signal);
  assert.equal(allowed.planned,true);
  await assert.rejects(makePlan(job,{...access,paths:[]},async()=>{calls++;},new AbortController().signal),/permission/);
  assert.equal(calls,4);
  const brief=flowJob('brief'),limited={...access,views:[],paths:['/tasks']};
  const local=await makePlan(brief,limited,async()=>({steps:['unclosed']}),new AbortController().signal);
  assert.deepEqual(local.order,workflowSpec(brief,limited).order);assert.ok(!local.order.includes('unclosed'));
});
test('partially empty sources keep real rows, identify missing ledgers and survive document round trips',async()=>{
  const {emptyReceipt}=await import('./work/engine.mjs');
  const job=flowJob('cost'),data={...sample,office:[]};
  const report=analyze(job,data,access);
  const s=report.sections.find(x=>x.code==='S032');
  assert.ok(s.rows.length>0);assert.equal(s.sourceStatus,'일부 자료 없음');
  assert.match(s.sourceCounts,/1건/);assert.match(s.sourceCounts,/0건/);
  const line=report.rows.find(x=>x[0]===s.title);
  assert.equal(line[3],'일부 자료 없음');assert.ok(await verifyBook(report,()=>true,createCanvas));
  const empty=analyze({...job,focus:'S032'},{...data,expenses:[]},access);
  assert.equal(empty.sourceStatus,'원장 0건');assert.equal(emptyReceipt(empty).rows[0][1],'원장 0건');
  const stock=analyze(flowJob('stock'),{...sample,outbound:[]},access);
  assert.equal(stock.sections.find(x=>x.code==='inventory').sourceStatus,'일부 자료 없음');
});
test('empty provisional settlement forms are not zero income, known zero amounts stay zero and prior month remains a choice',()=>{
  const job=marginJob(),data=marginData();
  data.settlement=data.settlement.slice(0,1).map(d=>({...d,confirmedAt:null,sales:[],deductions:[],purchases:[],additions:[]}));
  const r=analyze(job,data,access).rows[0];
  assert.match(r[1],/미확정.*항목 없음/);assert.ok(!r.some(x=>x===0));
  data.settlement[0].sales=[{id:'known',amount:0}];
  assert.equal(analyze(job,data,access).rows[0][2],0);
  const ranked={...job,rank:{n:3,desc:false},compare:true};
  const report=analyze(ranked,data,access);
  assert.equal(report.noRank,true);assert.match(report.emptyMessage,/수익률 순위/);
  const before=parseWork('전월 자료 보여줘 엑셀과 PDF로',ranked,base,day);
  assert.equal(before.from,'2026-11-01');assert.deepEqual(before.rank,ranked.rank);assert.equal(before.format,'both');
});
test('additional fields are explicit and isolated between staffing and confirmed settlement drafts',async()=>{
  const {checkAll}=await import('./work/check.mjs');
  const checks=await checkAll({access,base,day,signal:new AbortController().signal,notify:()=>{},
    onlyIds:['S017','S014','S019','S047'],inputs:{S017:'안산',S014:'6','S014.split':'3',S019:'4',S047:'검토전용메모'},
    read:(a,k,j,cb)=>{cb({rows:sample[k]||[]});return ()=>{};},verify:async()=>1});
  assert.equal(checks.length,4);
  for(const r of checks){assert.equal(r.provided,'직접 입력');assert.match(r.files,/PDF/,r.id);assert.notEqual(r.follow,'입력 필요',r.id);}
  assert.doesNotMatch(JSON.stringify(checks),/검토전용메모/);
});

test('a one-line compound request produces the same issue-only document as a later refinement',async()=>{
  const j=parseWork('11월 급여 마감하고 문제만 엑셀과 PDF로 만들어줘',null,base,day);
  assert.equal(j?.flow,'pay');assert.equal(j.issues,true);assert.equal(j.format,'both');assert.equal(j.from,'2026-11-01');
  for(const [k,text] of Object.entries(flowPrompts)){
    const combined=parseWork(text+' 문제만 모아서 엑셀이랑 PDF 둘 다 줘',null,base,day);
    const separate=parseWork('문제만 보여줘 엑셀과 PDF로',flowJob(k),base,day);
    assert.equal(combined?.flow,k,text);assert.equal(combined.issues,true);assert.equal(combined.format,'both');
    const sources=workflowSpec(combined,access).sources;
    const data=Object.fromEntries(sources.map(s=>[s,sample[s]||[]]));
    const result=analyze(combined,data,access);
    assert.doesNotMatch(result.note,/\.\./);
    assert.deepEqual(result.rows,analyze(separate,data,access).rows);
  }
  assert.equal(parseWork('급여 마감하고 문제만 승인해줘',null,base,day),null);
  assert.equal(parseWork('급여 마감하고 문제만 전송해줘',null,base,day),null);
});
