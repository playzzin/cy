// Synthetic data for an isolated emulator pair. No application credentials are required.
const projectId='cy-erp-staging-9c1e4';
const seed=async admin=>{
 const db=admin.firestore(), auth=admin.auth(), batch=db.batch();
 const {fixtureCatalog,fixtureReports}=require('../functions/lib/aiWorkspace/fixtures');
 const set=(path,data)=>batch.set(db.doc(path),{createdAt:admin.firestore.Timestamp.now(),...data});
 const roles=[['dev','DEV'],['manager','매니저'],['leader','팀장']];
 const menu=[['AI 업무 도우미','/reports/ai-workspace'],['일보 목록','/reports/daily?tab=list-v2'],['외부지원간곳','/payroll/support-team'],['팀 정산','/payroll/team-settlement'],['통합메뉴관리','/admin/menu-manager'],['Gemini 사용량·비용 로그','/admin/gemini-usage-logs']].map(([text,path],i)=>({id:'demo'+i,text,path,icon:'faCube'}));
 const positionConfig=roles.map(([id,name])=>({id,name,isActive:true,icon:'fa-cube',color:'#0B766A'}));
 const menus={admin:{name:'관리자',menu,positionConfig,menuRegistrationVersion:1}};
 for(const [position,name] of roles){
  const uid='cy-agent-demo-'+position, email='agent-'+position+'@example.test';
  // A later exercise links DEV to a sample worker. It remains an office account when signing in.
  const profile={uid,email,displayName:'가상 '+name,role:position==='leader'?'user':'admin',position,status:'active',
    ...(position==='dev'?{accountType:'office'}:{}),linkedWorkerIds:position==='leader'?['w1']:[]};
  try{await auth.getUser(uid)}catch(e){if(e.code!=='auth/user-not-found')throw e; await auth.createUser({uid,email,displayName:profile.displayName,emailVerified:true,password:'local-agent-demo'})}
  menus['pos_'+position]={name,menuRegistrationVersion:1,linkedPositionMenusEnabled:false,menu:position==='leader'?menu.slice(0,2):menu};
  set('users/'+uid,profile);
 }
 if(!(await db.doc('settings/menus_v12').get()).exists)batch.set(db.doc('settings/menus_v12'),menus);
 if(!(await db.doc('server_settings/ai_workspace').get()).exists)set('server_settings/ai_workspace',{runtime:{version:1,revision:1,mode:'on',pilotUids:[],schedulerEnabled:true},agentPolicy:{devPositionId:'dev',revision:1,managerUids:['cy-agent-demo-dev'],grants:[]}});
 set('companies/home',{name:'청연이엔지',type:'시공사'});
 set('companies/out',{name:'가상 외부 건설',type:'시공사'});
 const {settlementDocument} = require('../functions/lib/aiWorkspace/settlementFixtures');
 const {settlementDocumentId} = require('../functions/lib/aiWorkspace/settlements');
 for(const [key,rows] of Object.entries(fixtureCatalog()))for(const row of rows)set(key+'s/'+row.id,{...row,...(key==='worker'?{name:'가상 작업자 '+row.id}:{}),status:'active',...(key==='team'?{companyName:'청연이엔지',companyId:'home'}:key==='site'?{constructorCompanyId:'out',constructorCompanyName:'가상 외부 건설'}:{})});
 const [first,second]=fixtureReports();
 const now=new Date(Date.now()+32400000),last=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString().slice(0,7);
 set('system_configs/'+settlementDocumentId(last,'t1'),settlementDocument('t1',last));
 for(const [id,date,report] of [['r1',last+'-10',first],['r2',last+'-11',second],['r3',last+'-12',first]])set('daily_reports/'+id,{...report,id,date,status:'confirmed',responsibleTeamId:'outside',responsibleTeamName:'외부 시공팀',workers:report.workers.map(w=>({...w,salaryModel:'지원팀',name:'가상 작업자 '+w.workerId,teamName:w.teamId==='t1'?'1팀':'2팀'}))});
 for(const days of [1,0]){
  const date=new Date(+now-days*86400000).toISOString().slice(0,10);
  set('schedule_confirmation_boards/'+date,{date,status:'confirmed',assignments:[{siteId:'s1',siteName:'A현장',teamId:'t1',teamName:'1팀'},{siteId:'s2',siteName:'B현장',teamId:'t2',teamName:'2팀'}]});
  set('daily_reports/lab'+date,{...first,id:'lab'+date,date,status:'confirmed'});
 }
 await batch.commit();
};

async function seedLocalLab() {
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080' || process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099') throw new Error('로컬 인증과 Firestore 에뮬레이터가 필요합니다.');
 const admin = require('firebase-admin');
 admin.initializeApp({projectId});
 try {
   const users=await admin.auth().listUsers(1000);
   if(users.pageToken || users.users.some(u=>!/^cy-agent-demo-(dev|manager|leader)$/.test(u.uid) &&
      !(u.uid==='cy-agent-demo-reviewer' && u.email==='agent-reviewer@example.test'))) throw new Error('다른 계정이 있는 검증 DB에는 가상 자료를 추가하지 않습니다.');
   await seed(admin);
   console.log('Local CY agent lab ready.');
 } finally { await admin.app().delete(); }
}
module.exports={seed};
if(require.main===module) seedLocalLab().catch(e=>{console.error(e.code || e.message);process.exitCode=1;});
