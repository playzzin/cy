import * as admin from 'firebase-admin';
import {bucket,inLab,labName} from './store';
import {sampleMonth} from './logic';

export {sampleMonth};
export async function seedPayrollClose(){
  if(!inLab())throw Error('Local payroll practice DB only.');
  const db=admin.firestore(),yearMonth=sampleMonth;
  const writes=new Map<string,FirebaseFirestore.DocumentData>();
  const put=(key:string,data:object)=>writes.set(key,{...data,companyId:'home',practice:labName});
  const names=['가상 가람','가상 보라','가상 하늘','가상 다온','가상 여울','가상 로운','가상 하늘','가상 해솔'];
  const teams=['t1','t2','p4-team'];
  const runs=teams.map(()=>[] as object[]);
  const salaryModel='일급';
  names.forEach((name,i)=>{
    const team=i<3?0:i<7?1:2,teamId=teams[team],workerId='PC-W0'+(i+1);
    const person={workerId,workerName:name,teamId,salaryModel};
    const delegate=i===4||i===7,labor=i===6;
    put('workers/'+workerId,{id:workerId,name,teamId,salaryModel,unitPrice:180000,laborStatementPayType:delegate?'delegate':'direct',
      ...(delegate?{signatureUrl:'local-fixture-signature-never-send'}:{}),...(i===6?{retirementDate:'2026-12-18'}:{})});
    for(const day of [7,8]){
      put('daily_reports/PC-D'+day+'-'+workerId,{date:yearMonth+'-0'+day,teamId:i===3?'t1':teamId,status:'confirmed',
        workers:[{...person,name,manDay:i===0&&day===8?0.5:1,unitPrice:i===1?190000:180000}]});
    }
    const advance=i===2?30000:0;
    put('advance_payments/PC-A-'+workerId,{...person,yearMonth,items:{corporateAdvance3:i===2?50000:0},
      accommodation:10000,fines:0,totalDeduction:i===2?60000:10000});
    const totalDeduction=i===3?10000:20000+advance;
    runs[team].push({...person,yearMonth,rowKey:workerId,totalManDay:2,unitPrice:180000,
      manualInput:{invoice:{lodging:10000,currentAdvance:advance},labor:{},allocationMode:labor?'labor':'corporate'},
      grossAmount:360000,invoiceGrossAmount:labor?0:360000,personalDeduction:10000+advance,taxDeduction:10000,
      totalDeduction,netAmount:360000-totalDeduction,isValid:true});
    if(delegate)put(bucket('documents').path+'/PC-M-'+workerId,{teamId,workerId,yearMonth,status:'received',signed:i===7});
    if(i===5||i===6)put('freelancerPayments/PC-F-'+workerId,{teamId,freelancerId:workerId,year:2026,month:12,
      isManualTaxOverride:true,amount:0});
  });
  teams.forEach((teamId,i)=>put('monthly_payroll_settlements/PC-P-'+teamId,
    {teamId,yearMonth,year:2026,runStatus:['draft','reviewed','confirmed'][i],rows:runs[i]}));
  return db.runTransaction(async tx=>{
    const docs=await tx.getAll(...[...writes.keys()].map(path=>db.doc(path)));
    if(docs.every(d=>d.exists&&d.get('practice')===labName&&d.get('companyId')==='home'))return 0;
    if(docs.some(d=>d.exists))throw Error('Partial or conflicting payroll practice data. Existing rows were preserved.');
    for(const [path,data] of writes)tx.create(db.doc(path),data);
    return writes.size;
  });
}
