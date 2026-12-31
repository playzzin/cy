import * as admin from 'firebase-admin';
import {settlementDocumentId} from '../settlements';
import {inLab,labName,bucket} from './store';
import {monthPattern} from './calendar';

export const sampleMonth='2026-09';
export async function seedPreclose(month=sampleMonth){
  if(!inLab()||!monthPattern.test(month))throw Error('Local demo only');
  const db=admin.firestore();
  const fixture={practice:labName,companyId:'home'};
  const data=new Map<string,object>();
  const add=(path:string,value:object)=>data.set(path,{...fixture,...value});
  const row=(id:string,teamId:string,manDay:number)=>({workerId:'pc-'+id,name:'가상 근로자 '+id,teamId,manDay,unitPrice:190000});
  const date=month+'-10',at=month+'-25T05:00:00.000Z';
  const teams=['t1','t2','p4-team'],names=['1팀','2팀','가상 파도팀'];
  const scenario=[
    {site:'s1',name:'A현장',workers:[row('a','t1',1.5)],saved:1},
    {site:'s2',name:'B현장',workers:[row('b','t2',1),row('c','t2',1),row('d','t1',1.5)],saved:3.5},
    {site:'s1',name:'A현장',workers:[row('e','p4-team',1)],saved:1}
  ];
  const number=(i:number)=>'pc-'+month+'-'+i;
  add('system_configs/team_settlement_support_rate_overrides_v1_'+month,{data:JSON.stringify({overrides:{
    bulkSupportRate:230000,supportTeamRates:{},supportAggregateRates:{},supportSiteRates:{}}})});
  scenario.forEach(({site,name,workers,saved},i)=>{
    const teamId=teams[i],teamName=names[i];
    const common={yearMonth:month,teamId,teamName};
    add('daily_reports/'+number(i),{id:number(i),teamId,teamName,date,siteId:site,siteName:name,siteType:'직영',
      responsibleTeamId:teamId,responsibleTeamName:teamName,workers,status:'confirmed'});
    const people=scenario.flatMap(r=>r.workers).filter(w=>w.teamId===teamId);
    for(const w of people)add(bucket('documents').path+'/'+month+'-'+w.workerId,{...common,workerId:w.workerId,identity:true,bank:w.workerId!=='pc-c'});
    add('monthly_payroll_settlements/'+number(i),{...common,year:+month.slice(0,4),runStatus:'confirmed',
      rows:people.filter(w=>w.workerId!=='pc-b').map(w=>{
        const totalAmount=w.manDay*w.unitPrice;
        return {workerId:w.workerId,workerName:w.name,rowKey:w.workerId,netAmount:totalAmount,
          paymentSnapshot:{id:w.workerId,month,workerId:w.workerId,totalAmount}};
      })});
    const origin=['card_billing','accommodation_billing','vehicle_billing'][i],billId=number(i),amount=[50000,830000,520100][i];
    const billPath=['cardBillings','accommodation_billing_documents','vehicle_billing_documents'][i];
    add(billPath+'/'+billId,{...common,issuedToType:'team',status:'CONFIRMED',lineItems:[{id:'charge',amount:i===0?70000:amount}],totalAmount:amount});
    const daily={id:'daily_report_sales:'+month+':직영__'+site+'__',source:'auto',origin:'daily_report',kind:'직영',
      siteId:site,siteName:name,amount:saved*190000,manDay:saved};
    const unitPrice=i===0?210000:230000;
    const direction=i===0?'내부지원간곳':'내부지원온곳';
    const support={id:'labor_exchange_support_fee_'+(i===0?'sales':'purchases')+':'+month+':'+direction+'__s2__'+teams[1-i],
      origin:direction,source:'auto',siteId:'s2',siteName:'B현장',kind:'지원',counterTeamId:teams[1-i],counterTeamName:names[1-i],
      manDay:1.5,amount:1.5*unitPrice};
    const sales=i===0?[daily,support]:[daily],purchases=i===1?[support]:[];
    const totals={sales:sales.reduce((n,s)=>n+s.amount,0),purchases:i===1?support.amount:0,deductions:amount,additions:0};
    const doc={...common,sales,purchases,deductions:[{id:origin+':'+month+':'+billId,category:['카드','숙소','차량'][i],origin,source:'auto',amount}],
      additions:[],summary:{deposit:0,prevCarryover:0},revision:1,updatedAt:at,confirmedAt:i===1?null:at,
      sourceSnapshot:{version:2,manualContractDirectAmounts:true,capturedAt:at,
        dailyReports:(i===0?[0,1]:[i]).map(n=>({reportId:number(n),date,siteId:scenario[n].site,siteName:scenario[n].name,
          reportTeamId:teams[n],reportTeamName:names[n],responsibleTeamId:teams[n],responsibleTeamName:names[n]})),
        supportDetails:i===2?[]:[{...support,id:number(1)+':2:'+direction+':s2:pc-d',direction,date,unitPrice,workerId:'pc-d',workerName:'가상 근로자 d'}],
        totals:{...totals,net:totals.sales-totals.purchases-amount}}};
    const id=settlementDocumentId(month,teamId);
    add('system_configs/'+id,{id,data:JSON.stringify(doc),createdAt:at,updatedAt:at});
  });
  return db.runTransaction(async tx=>{
    const found=await tx.getAll(...teams.map(id=>db.doc('teams/'+id)));
    if(found.some((d,i)=>d.get('name')!==names[i]||d.get('companyId')!=='home'))throw Error('Unknown team fixtures');
    const before=await tx.getAll(...Array.from(data.keys(),path=>db.doc(path)));
    if(before.every(d=>d.get('practice')===labName))return 0;
    if(before.some(d=>d.exists))throw Error('Target period already in use or partial. No changes made.');
    for(const [path,row] of data)tx.create(db.doc(path),row);
    return data.size;
  });
}
