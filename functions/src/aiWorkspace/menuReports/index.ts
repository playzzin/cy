import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {currentAgent,readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {hasMenu} from '../menuCommands';
import {originalAccess} from '../operations';
import {registrationCompany} from '../../teamWorkerRequests';
import {inLab} from '../monthlySupport/access';
import {hash} from '../routines/storage';
import {definition,documentId,person,practice} from './catalog';
import {changed,check,dayAt,denied,invalid,periods,readScope,Report,sums,text} from './table';
import {documentRow,readSource,version} from './source';
import {recognize,confirmIntent} from './plan';
import {scopeLabel} from '../agentLoop/range';

const readKeys=['path','scope'];
const fromRead=[...readKeys,'proof','choice'];
export const reportKeys={
  menuReportPlan:['question'],menuReport:readKeys,menuReportFile:[...fromRead,'format','purpose'],
  menuConvertReview:fromRead,menuConvertSave:[...fromRead,'ticket','confirmed'],menuConvertCheck:[...fromRead,'ticket']
};
type Session=Awaited<ReturnType<typeof currentAgent>>;
type Request=Record<string,any>;
type Tx=FirebaseFirestore.Transaction;
type Auth=Awaited<ReturnType<typeof authorize>>;
const estimatePath='/transaction/manage';
async function authorize(session:Session,path:string,tx:Tx,output:boolean,write:boolean){
  const def=definition(path);
  if(!def||!inLab()||session.uid!=='cy-agent-demo-dev'||!session.actor.dev)return denied();
  const {uid}=session;
  const {actor,profile,runtime,menu}=await readAgentPosition(uid,tx);
  if(!actor?.dev||!profile||profile.status!=='active'||profile.deletedAt||profile.disabled||profile.isActive===false||
    profile.retiredAt||profile.resignedAt||profile.companyId&&profile.companyId!=='home'||
    !workspaceRuntimeAllows(runtime,uid)||actor.position.id!==session.actor.position.id||
    actor.revision!==session.actor.revision||actor.accessRevision!==session.actor.accessRevision||
    runtime.revision!==session.runtime.revision)return denied();
  const list=menu?.['pos_'+actor.position.id]?.menu;
  if(!hasMenu(list,path)||write&&!hasMenu(list,estimatePath))return denied();
  for(const feature of ['workHub','read','menuActions',def.feature] as const)requireFeature(actor,feature);
  if(output)requireFeature(actor,'export');
  if(write)requireFeature(actor,'save');
  if(!originalAccess(def.feature==='dispatch'?'dispatch':def.feature==='material'?'material':'estimateDiff',profile))return denied();
  const company=await registrationCompany(admin.firestore(),tx);
  if(company.id!=='home')return denied();
  return {uid,def,issuer:text(company.name),scope:hash([uid,actor.position.id,actor.revision,actor.accessRevision,actor.features,
    runtime.revision,profile.companyId,profile.teamId,profile.role,profile.roles,company,path])};
}

export async function dataset(tx:Tx,session:Session,input:Request,now:number,output=false,write=false):Promise<Report>{
  const {path}=input;
  const access=await authorize(session,path,tx,output,write);
  const {key,title}=access.def,scope=readScope(input.scope,key,now),day=dayAt(now);
  const range=input.crossFilter?input.range:undefined;
  const data=await readSource(tx,session.uid,key,scope.month,now,input.crossFilter?scope:undefined,range);
  const distinct=(k:'team'|'site')=>[...new Set(data.rows.map(r=>r[k]).filter((v):v is string=>!!v))].sort((a,b)=>a.localeCompare(b,'ko',{numeric:true}));
  const teams=distinct('team'),sites=distinct('site');
  if(scope.team&&!teams.includes(scope.team)||scope.site&&!sites.includes(scope.site))
    return invalid('요청한 팀·현장의 자료가 없습니다. 조회 월과 조건을 확인하세요.');
  const rows=data.rows.filter(r=>(!scope.team||r.team===scope.team)&&(!scope.site||r.site===scope.site))
    .sort((a,b)=>String(a.cells[0]).localeCompare(String(b.cells[0]),'ko',{numeric:true})||a.id.localeCompare(b.id));
  if(range?.byAmount){
    check(!!data.columns.at(-1)?.sum,'정렬 기준이 없는 표입니다.');
    rows.sort((a,b)=>Number(b.cells.at(-1))-Number(a.cells.at(-1)));
  }
  const totals=sums(data.columns,rows);
  const criteria=range?scopeLabel({filter:scope,range}):'';
  const proof=hash([access.scope,scope,key,day,data.revision,rows,totals,...(criteria?[criteria]:[])]);
  return {key,title,path,day,scope,...(criteria?{criteria}:{}),note:data.note,proof,rows,totals,teams,sites,columns:data.columns,
    periods:periods(key,now),issuer:access.issuer};
}

async function convert(tx:Tx,session:Session,input:Request,now:number){
  const {action,path,choice,proof}=input;
  const db=admin.firestore(),review=action==='menuConvertReview',save=action==='menuConvertSave';
  const a:Auth=await authorize(session,path,tx,false,true);
  if(!['estimate','detail'].includes(a.def.key)||typeof choice!=='string'||!/^cy-demo-est-[a-z0-9-]+$/.test(choice)||
     typeof proof!=='string'||!/^[0-9a-f]{64}$/.test(proof))return invalid();
  const ticket=review?randomUUID():input.ticket;
  if(typeof ticket!=='string'||!/^[a-f0-9-]{36}$/.test(ticket)||save&&input.confirmed!==true)return invalid();
  const ref=db.doc('server_settings/ai_workspace').collection('menu_statement_reviews').doc(hash([a.uid,ticket]));
  const from=db.doc('estimates/'+choice),to=db.doc('estimates/'+documentId(choice));
  const [pending,src,dst]=await tx.getAll(ref,from,to);
  const scope=readScope(input.scope,a.def.key,now);
  const binding=hash([a.scope,scope,choice,proof]);
  if(!review){
    if(!pending.exists||pending.get('binding')!==binding||pending.get('expires')<=now)return changed();
    if(pending.get('saved')){
      if(!dst.exists||!dst.updateTime?.isEqual(pending.updateTime!)||dst.get('sourceEstimateId')!==choice||
        dst.get('practice')!==practice||dst.get('documentType')!=='transaction'||dst.get('status')!=='draft'||
        dst.get('sourceVersion')!==hash(version(src)))return changed();
      return {record:to.id,state:'saved',number:dst.get('estimateNo'),month:dst.get('issueDate').slice(0,7),repeated:save};
    }
  }
  check(!dst.exists,'이 견적서에서 만든 명세표가 있습니다. 거래명세표 목록에서 확인하세요.');
  const report=await dataset(tx,session,input,now,false,true);
  const chosen=report.rows.find(r=>r.id===choice);
  if(report.proof!==proof||!chosen||!src.exists)return changed();
  const d=src.data()!;
  check(d.status==='approved','승인된 가상 견적서만 거래명세표로 옮길 수 있습니다.');
  documentRow(d,choice);
  const stamp=admin.firestore.FieldValue.serverTimestamp();
  const target={practice,companyId:'home',documentType:'transaction',templateType:'standard',estimateMode:'standard',
    sourceEstimateId:choice,sourceVersion:hash(version(src)),estimateNo:'T-'+text(d.estimateNo),issueDate:report.day,
    title:text(d.title),projectName:text(d.projectName||d.title),clientCompany:text(d.clientCompany),clientName:'',supplierCompany:text(d.supplierCompany),
    status:'draft',includeVat:true,vatRate:10,subtotal:d.subtotal,tax:d.tax,total:d.total,
    items:chosen.parts!.map(([label,unit,quantity,price,amount],i)=>({
      id:'line-'+(i+1),section:label,category:label,label,
      itemDate:d.items[i].itemDate?text(d.items[i].itemDate):'',
      unit,quantity,unitPrice:price,finalUnitPrice:price,amount})),
    createdBy:a.uid,createdAt:stamp,updatedAt:stamp};
  if(review){
    const expires=now+180000;
    tx.create(ref,{binding,expires,saved:false,expireAt:admin.firestore.Timestamp.fromMillis(expires)});
    return {ticket,expires,number:target.estimateNo,day:report.day,source:d.estimateNo,title:target.projectName,
      client:target.clientCompany,supplier:target.supplierCompany,parts:chosen.parts,total:target.total,subtotal:target.subtotal,tax:target.tax};
  }
  if(!save)return {state:'pending'};
  tx.create(to,target);
  tx.update(ref,{saved:true});
  return {record:to.id,state:'saved',number:target.estimateNo,month:report.day.slice(0,7),repeated:false};
}
export async function reportCommand(session:Session,input:Request,clock=Date.now){
  if(!inLab()||session.uid!=='cy-agent-demo-dev'||!session.actor.dev)return denied();
  const db=admin.firestore(),now=clock();
  const {action}=input;
  if(action==='menuReportPlan'){
    const {def,scope,mode,words}=recognize(input.question,now);
    const path=(def.paths as readonly string[]).find(p=>hasMenu(session.menu?.['pos_'+session.actor.position.id]?.menu,p));
    if(!path)return denied();
    await db.runTransaction(tx=>authorize(session,path,tx,mode!=='convert'&&mode!=='read',mode==='convert'));
    const model=await confirmIntent(def,mode,words);
    const report=await db.runTransaction(tx=>dataset(tx,session,{path,scope},clock(),mode!=='convert'&&mode!=='read',mode==='convert'));
    return {report,mode,model};
  }
  if(action.startsWith('menuConvert'))return db.runTransaction(tx=>convert(tx,session,input,clock()));
  const output=action==='menuReportFile';
  const get=()=>db.runTransaction(tx=>dataset(tx,session,input,clock(),output));
  const data=await get();
  if(!output)return data;
  if(data.proof!==input.proof)return changed();
  if(!data.rows.length||!['pdf','xlsx'].includes(input.format)||typeof input.choice!=='string')return invalid();
  if(person(data.key)){
    if(input.format!=='pdf'||!['제출용','확인용','보관용'].includes(input.purpose)||!data.rows.some(r=>r.id===input.choice))return invalid();
  }else if(input.choice||input.purpose!=='')return invalid();
  const {generateFile}=await import('./formats');
  const bytes=await generateFile(data,input.format,input.choice,input.purpose);
  if((await get()).proof!==data.proof)return changed();
  return {proof:data.proof,format:input.format,choice:input.choice,size:bytes.length,base64:bytes.toString('base64')};
}
