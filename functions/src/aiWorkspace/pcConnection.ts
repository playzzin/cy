import * as admin from 'firebase-admin';
import type {https} from 'firebase-functions/v1';
import {reject} from './intakeFields';
import {readAgentPosition,requireFeature} from './positionPolicy';
import {workspaceRuntimeAllows} from './runtime';
import {context as ledger,inLab} from './monthlySupport/access';
import {criteria,Filter} from './monthlySupport/ledger';
import {supportPreview} from './monthlySupport/preview';
import {planPC} from './pcPlan';

export const pcKeys={
  pcHome:[],pcPlan:['question','ids'],pcReview:['kind','name','ids','targets','viewer'],
  pcApprove:['ticket','confirmed'],pcCheck:['ticket'],pcCancel:['ticket'],pcRead:['id']
};
const denied=():never=>reject('permission-denied','가상 DEV 계정과 이 PC의 실습 연결을 확인하세요.');
const fail=(message:string):never=>reject('failed-precondition',message);
export function localOrigin(req:httpRequest){
  return ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req?.socket?.remoteAddress||'')&&
    ['localhost:5001','127.0.0.1:5001'].includes(req?.get?.('host')||'')&&
    ['http://localhost:3000','http://127.0.0.1:3000'].includes(req?.get?.('origin')||'');
}
type httpRequest={socket?:{remoteAddress?:string};get:(name:string)=>string|undefined};
type Access={revision:string;anchor:string;months:string[];report?:ReturnType<typeof supportPreview>};
type Desktop={handle:(input:Record<string,unknown>,grant:Access,refresh:(filter?:Filter)=>Promise<Access>)=>Promise<unknown>};
async function readScope(uid:string,filter?:Filter):Promise<Access>{
  return admin.firestore().runTransaction(async tx=>{
    const {actor,runtime}=await readAgentPosition(uid,tx);
    if(!actor?.dev||!workspaceRuntimeAllows(runtime,uid))return denied();
    for(const feature of ['read','workHub','export','save','menuActions','screenCheck'] as const)requireFeature(actor,feature);
    const a=await ledger(tx,uid,Date.now());
    if(!a.canExport||!a.months.includes(a.anchor))return denied();
    const {revision,anchor,months}=a;
    if(!filter)return {revision,anchor,months};
    const clean=criteria(filter,months);
    if(clean.direction!=='external'||clean.accounts)return denied();
    const report=supportPreview(a,clean);
    if(!report.count)return fail('선택한 조건의 외부지원 내역이 없습니다. 다른 월이나 팀을 선택해 주세요.');
    return {revision,anchor,months,report};
  });
}
// The native adapter exists only in a separately opted-in local preview process.
// No file, process or messaging implementation is packaged with Cloud Functions.
export async function pcCommand(uid:string,input:Record<string,any>,ctx:https.CallableContext){
  if(!inLab()||process.env.FUNCTIONS_EMULATOR!=='true'||process.env.GCLOUD_PROJECT!=='cy-erp-staging-9c1e4'||
     uid!=='cy-agent-demo-dev'||ctx.auth?.uid!==uid||!localOrigin(ctx.rawRequest))return denied();
  const bridge=(globalThis as any)[Symbol.for('cy.local.pc.v1')] as Desktop|undefined;
  if(!bridge)return fail('PC 연결이 꺼져 있습니다. 일반 대화의 파일 받기 또는 위치 선택 저장을 사용하세요.');
  const refresh=(filter?:Filter)=>readScope(uid,filter);
  const grant=await refresh();
  let request=input;
  if(input.action==='pcPlan'){
    const plan=await planPC(input.question,grant.months,grant.anchor);
    request={action:'pcPlan',ids:input.ids,plan};
  }
  try{return await bridge.handle(request,grant,refresh);}
  catch(error){
    if(error instanceof Error&&error.name==='PCReviewError')return fail(error.message);
    if((error as any)?.name==='HttpsError')throw error;
    return fail('PC 작업을 완료하지 못했습니다. 연결과 저장 상태를 먼저 확인하세요.');
  }
}
