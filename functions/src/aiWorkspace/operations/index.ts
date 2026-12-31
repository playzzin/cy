import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import { hasStrictCardExpenseAuditAccess } from '../../cardExpenseAudit';
import { dailyReportWriterRoles } from '../../dailyReportEditor';
import { classifyConstructionPlanRoleAccess } from '../../constructionPlans/domain';
import { withGeminiUsageContext } from '../../geminiUsageLogging';
import { directAccess } from '../office';
import { currentAgent, readAgentPosition, requireFeature } from '../positionPolicy';
import { requireWorkspaceRuntime } from '../runtime';
import { reject } from '../intakeFields';
import { Data, need, object, Source, text } from './common';
import { isOperation, Kind, routeOperation } from './routing';
import { options, details } from './options';
import { cardCheck, lodging, receivable } from './billing';
import { materialOperation, verifyStock } from './material';
import { dailyEdit, dispatch } from './schedule';
import { estimateSnapshot, planReview } from './documents';
import { payroll } from './payroll';

export function originalAccess(kind:Kind,profile?:FirebaseFirestore.DocumentData){
  if(!profile||profile.status!=='active') return false;
  const roles=[profile.position,profile.role,profile.systemRole,profile.accountType,profile.roles,profile.additionalPositions].flat();
  switch(kind){
    case 'receivable':return directAccess(profile,'finance');
    case 'declaration':case 'wageSource':
      // Reading workers and teams also requires master-data access.
      return directAccess(profile,'finance') && (roles.some(v=>dailyReportWriterRoles.has(v)) ||
        roles.some(v=>['PAYROLL_MANAGER','payroll_manager','급여담당','정산담당','정산관리자'].includes(v)));
    case 'cardCheck':return hasStrictCardExpenseAuditAccess(profile);
    case 'material':case 'dailyEdit':case 'dispatch':return roles.some(v=>dailyReportWriterRoles.has(v));
    case 'planReview':return classifyConstructionPlanRoleAccess(roles).isOffice;
    default:return directAccess(profile,'office');
  }
}

export async function handleOperations(input:any,ctx:functions.https.CallableContext){
  const {actor,uid,profile,runtime}=await currentAgent(ctx);
  const {kind,action}=input||{};
  if(action==='route')return routeOperation(input.question,actor.features.filter(isOperation).filter(k=>originalAccess(k,profile)));
  if(!isOperation(kind))reject('invalid-argument','업무를 선택해 주세요.');
  requireFeature(actor,kind);
  const data:Data=object(input.data);
  const db=admin.firestore();
  async function guarded<T>(read:(src:Source,profile:FirebaseFirestore.DocumentData)=>Promise<T>){
    return db.runTransaction(async tx=>{
      const fresh=await readAgentPosition(uid,tx);
      if(!fresh.actor||!fresh.profile||fresh.actor.position.id!==actor.position.id||fresh.actor.accessRevision!==actor.accessRevision||
        !originalAccess(kind,fresh.profile))reject('permission-denied','원본 메뉴와 직책 권한을 확인해 주세요.');
      requireFeature(fresh.actor,'read');
      requireFeature(fresh.actor,kind);
      await requireWorkspaceRuntime(uid,false,tx,runtime.revision);
      return read(new Source(db,tx),fresh.profile);
    });
  }
  if(action==='options')return guarded(src=>options(src,kind,data));
  if(action==='details')return guarded(src=>details(src,kind,data));
  if(kind==='material'){
    need(action==='check'||action==='approve','입출고 등록 절차를 확인해 주세요.');
    const approval=action==='approve'?{confirmed:input.confirmed===true,token:text(input.token)}:undefined;
    const result=await guarded((src,user)=>materialOperation(src,data,{uid,name:text(user.name)||text(user.displayName)||'업무 담당자',
      revision:JSON.stringify([actor.position.id,actor.accessRevision,runtime.revision])},approval));
    if(result.saved)return guarded(src=>verifyStock(src,data,result));
    return result;
  }
  need(action==='check','이 업무는 조회·미리보기만 지원합니다.');
  switch(kind){
    case 'receivable':return guarded(src=>receivable(src,data));
    case 'lodging':return guarded(src=>lodging(src,data));
    case 'cardCheck':return guarded(src=>cardCheck(src,data));
    case 'dispatch':return guarded(src=>dispatch(src,data));
    case 'dailyEdit':return guarded(src=>dailyEdit(src,data));
    case 'estimateDiff':return guarded(src=>estimateSnapshot(src,data));
    case 'planReview':return guarded(src=>planReview(src,data));
    case 'declaration':case 'wageSource':return guarded(src=>payroll(src,data,kind==='declaration'));
  }
}
export const aiAgentOperations=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,context)=>{
    try{return await handleOperations(input,context);}
    catch(error){
      if(error instanceof functions.https.HttpsError) throw error;
      functions.logger.error('agent-operation-failed');
      throw new functions.https.HttpsError('internal','원장 처리 결과를 확인할 수 없습니다. 등록 요청은 동일한 거래 ID로 다시 확인해 주세요.');
    }
  }));
