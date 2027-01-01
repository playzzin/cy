import * as admin from 'firebase-admin';
import {digest,expenseFields,IntakeKind,newWorkerFields,reject} from './intakeFields';

type Tx = FirebaseFirestore.Transaction;
export function scopeOf(profile:FirebaseFirestore.DocumentData){
  return digest(JSON.stringify([profile.companyId,profile.linkedCompanyIds,profile.teamId,profile.linkedWorkerIds,
    profile.role,profile.roles,profile.systemRole,profile.position,profile.additionalPositions]));
}

export function stamp(doc:FirebaseFirestore.DocumentSnapshot){
  return [doc.id,doc.updateTime?.seconds,doc.updateTime?.nanoseconds];
}

// The editor can see counts, never other employees' records or other receipts.
export async function matches(tx:Tx,kind:IntakeKind,values:FirebaseFirestore.DocumentData){
  const db=admin.firestore();
  const receipt=kind==='receipt';
  const query=receipt?db.collection('team_expense_claims').where('date','==',values.date)
    .select('payerTeamId','amount','status').limit(1001):
    db.collection('workers').where('name','==',values.name).select('name').limit(101);
  const rows=await tx.get(query);
  if(rows.size>(receipt?1000:100))reject(
    'resource-exhausted','중복 후보를 모두 대조하지 못했습니다. 원장을 확인해 주세요.');
  return rows.docs.filter(d=>!receipt||(d.get('payerTeamId')===values.teamId&&d.get('amount')===values.amount&&
    !['rejected','cancelled'].includes(d.get('status')))).map(stamp);
}

export async function registeredStatus(tx:Tx,kind:IntakeKind,id:string,row:FirebaseFirestore.DocumentData){
  const db=admin.firestore();
  const receipt=kind==='receipt';
  const target=await tx.get(db.collection(receipt?'team_expense_claims':'workers').doc(id));
  const saved=target.data();
  const changed={registered:true,id,matches:false};
  if(!saved||row.id!==id||saved.sourceType!=='agent_intake'||
    (receipt?saved.handledById:saved.registeredBy)!==row.uid)return changed;
  if(receipt){
    const evidence=await tx.get(db.doc('server_settings/ai_workspace/intake_receipts/'+id));
    if(saved.operationId!==id||saved.status!=='charged'||saved.claimType!=='teamCharge'||
      saved.yearMonth!==String(saved.date).slice(0,7)||saved.attachments?.length!==1||
      !evidence.exists||!saved.attachments[0]?.fullPath||evidence.get('ownerUid')!==row.uid||
      evidence.get('attachment.fullPath')!==saved.attachments[0].fullPath)return changed;
  }else if(saved.role!=='작업자'||saved.status!=='재직'||saved.isActive!==true||saved.needsApproval!==false||
    saved.salaryModel!==saved.payType)return changed;
  try{
    const fields=receipt?expenseFields({...saved,teamId:saved.payerTeamId,paymentMethod:saved.cardLabel}):newWorkerFields(saved);
    const check=receipt?{...fields,teamName:saved.payerTeamName,chargeToTeamName:saved.chargeToTeamName}:
      {...fields,teamName:saved.teamName,teamType:saved.teamType,companyId:saved.companyId,companyName:saved.companyName};
    if(digest(JSON.stringify(check))!==row.ledgerHash)return changed;
    return {registered:true,id,matches:true,values:receipt?{...check,categoryLabel:row.categoryLabel}:check};
  }catch{return changed;}
}
