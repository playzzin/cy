// Adds missing demo entries to DEV only. Never replaces a menu, permission or existing document.
const assert=require('node:assert/strict');
const admin=require('../functions/node_modules/firebase-admin');
const uid='cy-agent-demo-dev';
const groups=[
  ['개인 업무',[['할 일','/todo'],['스마트 메모','/memos'],['공지사항','/notices'],['메시지','/messages']]],
  ['출력·인력',[['통합 DB','/database/manpower-db'],['작업자 등록','/manpower/smart-registration'],['프리랜서 관리','/manpower/freelancer'],['현장 일정','/assignment/field-schedule'],['출력 통계','/reports/statistics'],['일보 일괄등록','/report/mass-upload']]],
  ['급여·정산',[['통합급여','/payroll/monthly-wage'],['가불 신청','/payroll/advance-request'],['대납출력부','/payroll/daily-advance-workbook'],['외부지원온곳','/payroll/support-team-incoming'],['내부지원간곳','/payroll/support-team-internal'],['내부지원온곳','/payroll/support-team-internal-incoming'],['국민은행 송금','/payroll/bank-transfer']]],
  ['경비·청구',[['경비입력','/support/expense-claim-input'],['숙소 관리','/support/accommodation'],['차량 관리','/support/vehicles'],['카드 명세 대조','/support/card-audit'],['매입매출관리','/payroll/workbook-ledger'],['세금계산서','/payroll/taxinvoice/issue-list']]],
  ['자재·문서',[['자재 입고','/materials/inbound'],['자재 출고','/materials/outbound'],['자재 거래내역','/materials/transactions'],['견적서','/estimate/manage'],['시공계획서','/construction-plans/manage'],['거래명세표','/transaction/manage']]],
];
async function seed(now=Date.now()){
  const id=process.env.GCLOUD_PROJECT;
  assert(['demo-cy-agent-chat','cy-erp-staging-9c1e4'].includes(id)&&admin.app().options.projectId===id);
  for(const k of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[k]||'',/^127\.0\.0\.1:\d+$/);
  const users=await admin.auth().listUsers(1000);
  assert(!users.pageToken&&users.users.some(u=>u.uid===uid)&&users.users.every(u=>
    /^cy-agent-demo-(dev|manager|leader|reviewer)$/.test(u.uid)&&/@example\.test$/.test(u.email)));
  const day=n=>new Date(now+9*3600000+n*86400000).toISOString().slice(0,10);
  const db=admin.firestore(),menus=db.doc('settings/menus_v12');
  const docs=[
    ...['진행','요청','완료','검토','진행'].map((status,i)=>['tasks/demo-agent-menu-'+i,{
      title:'가상 업무 '+(i+1),description:'검증 전용',status,priority:i===0?'긴급':'보통',
      createdById:i===4?'cy-agent-demo-manager':uid,createdBy:i===4?'가상 매니저':'가상 DEV',
      dueDate:day(i===1?0:-1),createdAt:new Date(now).toISOString(),comments:[],assignee:'가상 담당'}]),
    ...[[false,false,true],[true],[false]].map((items,i)=>['smart_memos/demo-agent-menu-'+i,{
      title:'가상 체크 '+(i+1),userId:i===2?'cy-agent-demo-manager':uid,scope:'private',type:'checklist',
      content:'',order:i,priority:i===0?'high':'medium',color:'white',isPinned:false,x:i*4,y:0,w:4,h:4,
      checklistItems:items.map((isChecked,j)=>({id:'item'+j,text:'가상 확인 항목 '+j,isChecked})),
      createdAt:admin.firestore.Timestamp.fromMillis(now),updatedAt:admin.firestore.Timestamp.fromMillis(now)}])
  ];
  return db.runTransaction(async tx=>{
    const [settings,...existing]=await tx.getAll(menus,...docs.map(([path])=>db.doc(path)));
    const menu=settings.get('pos_dev.menu');
    assert(Array.isArray(menu)&&menu.some(m=>m.path==='/reports/ai-workspace'));
    const paths=new Set();
    const visit=items=>items.forEach(m=>{paths.add(m.path);if(m.sub)visit(m.sub);});
    visit(menu);
    const additions=groups.map(([text,rows],i)=>({text,id:'demo-agent-menu-'+i,icon:'faCube',sub:rows
      .map(([label,path],j)=>({text:label,path,id:'demo-agent-leaf-'+i+'-'+j,icon:'faCube'})).filter(m=>!paths.has(m.path))}))
      .filter(g=>g.sub.length&&!menu.some(m=>m.id===g.id));
    visit(additions);
    additions.push(...require('./agent-menu-fixtures.cjs').remainingGroups(paths).filter(g=>!menu.some(m=>m.id===g.id)));
    if(additions.length)tx.update(menus,{'pos_dev.menu':[...menu,...additions]});
    existing.forEach((doc,i)=>{if(!doc.exists)tx.create(doc.ref,docs[i][1]);});
    return {groupsAdded:additions.length,documentsAdded:existing.filter(d=>!d.exists).length};
  });
}
module.exports={seed};
if(require.main===module){
  process.env.GCLOUD_PROJECT='cy-erp-staging-9c1e4';
  admin.initializeApp({projectId:process.env.GCLOUD_PROJECT});
  seed().then(console.log).catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>admin.app().delete());
}
