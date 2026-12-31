import * as admin from 'firebase-admin';
import {lab,practice,scoped} from './store';

export async function seedDailyCorrection(){
  const db=lab(),docs=new Map<string,FirebaseFirestore.DocumentData>();
  const put=(path:string,data:object)=>docs.set(path,{...data,companyId:'home',practice});
  const team=(n:number)=>'DC-T0'+n,site=(n:number)=>'DC-S0'+n,person=(n:number)=>'DC-W0'+n;
  const names=['가상 다온','가상 다온','가상 누리','가상 가람','가상 바다','가상 마루','가상 구름'];
  const sites=['새빛현장','해솔현장','한울현장','푸른현장','하늘현장'];
  const teams=['1팀','2팀','3팀','4팀','5팀'];
  const counts=[0,0,0,0,0,0,0];
  let all=0;
  sites.forEach((siteName,i)=>{
    const people=i===0?[1,2,3]:[i+3];
    const workers=people.map(n=>{
      const manDay=n===3?0.5:1,unitPrice=[200000,180000,160000,210000,175000,180000,195000][n-1];
      counts[n-1]+=manDay;
      return {workerId:person(n),name:names[n-1],teamId:team(i+1),workerTeamName:teams[i],
        manDay,unitPrice,amount:manDay*unitPrice,status:'attendance',workContent:'가상 조립 '+n,legacyNote:'keep-'+n};
    });
    const totalManDay=workers.reduce((s,w)=>s+w.manDay,0);
    all+=totalManDay;
    put('teams/'+team(i+1),{name:teams[i],totalManDay});
    put('sites/'+site(i+1),{name:siteName,totalManDay});
    put('daily_reports/DC-R0'+(i+1),{
      date:i===1?'2026-12-16':'2026-12-15',teamId:team(i+1),teamName:teams[i],siteId:site(i+1),siteName,
      totalManDay,totalAmount:workers.reduce((s,w)=>s+w.amount,0),workers,writerId:'fixture',legacyNote:'keep-report',
      status:i===2?'confirmed':'draft',workContent:'가상 자료 연습'
    });
  });
  names.forEach((name,i)=>put('workers/'+person(i+1),{name,teamId:team(Math.max(i-1,1)),totalManDay:counts[i]}));
  put('companies/home',{name:'가상 청연',totalManDay:all,clientTotalManDay:all});
  put('system_configs/team_settlement_2026-12__'+team(4),{data:{yearMonth:'2026-12',teamId:team(4),confirmedAt:'2026-12-31'}});
  put('monthly_payroll_settlements/DC-P05',{yearMonth:'2026-12',teamId:team(5),runStatus:'reviewed'});
  return admin.firestore().runTransaction(async tx=>{
    const current=await tx.getAll(...[...docs.keys()].map(path=>db.doc(path)));
    if(current.every(d=>scoped(d.data())))return 0;
    if(current.some(d=>d.exists))throw Error('A practice document already exists. No data was overwritten.');
    for(const [path,value] of docs)tx.create(db.doc(path),value);
    return docs.size;
  });
}
