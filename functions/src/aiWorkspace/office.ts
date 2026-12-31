import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import { runTeamAdvanceRequest } from '../teamAdvanceRequests';
import { currentAgent, readAgentPosition, requireFeature } from './positionPolicy';
import { requireWorkspaceRuntime } from './runtime';
import { checkedId, reject } from './intakeFields';

type Tx = FirebaseFirestore.Transaction;
const adminRoles = ['ADMIN', 'admin', 'administrator', 'super_admin', 'owner', 'DEV', 'dev', 'Dev', 'DEVELOPER', 'developer', 'Developer',
  'SYSTEM_ADMIN', 'system_admin', '관리자', '사장', '실장', '개발', '개발자', '시스템관리자', 'jhl2VTnk9V3C4EiZ4QQI', 'pos_jhl2VTnk9V3C4EiZ4QQI',
  'jhl2vtnk9v3c4eiz4qqi', 'pos_jhl2vtnk9v3c4eiz4qqi'];
const officeRoles = ['OFFICE_STAFF', 'office_staff', 'office', '사무실직원', '사무직원', '사무'];
const financeRoles = ['PAYROLL_MANAGER', 'payroll_manager', '급여담당', '정산담당', '정산관리자',
  'FINANCE', 'finance', 'finance_manager', 'ACCOUNTING', 'accounting', 'accounting_manager', '회계', '재무', '경리', '회계담당', '재무담당'];

// Mirror the direct role check for master/finance data. An agent feature alone is insufficient.
export function directAccess(profile: FirebaseFirestore.DocumentData | undefined, scope: 'office' | 'finance') {
  if (profile?.status !== 'active') return false;
  const roles = [...adminRoles, ...(scope === 'office' ? officeRoles : financeRoles)];
  return [profile.role, profile.position, profile.systemRole, profile.accountType, profile.roles, profile.additionalPositions]
    .flat().some(value => roles.includes(value));
}

export function memoState(doc: FirebaseFirestore.DocumentSnapshot) {
  if (!doc.exists) return { memo: '', version: 'missing' };
  const memo = doc.get('memo');
  if (typeof memo !== 'string' || !doc.updateTime) reject('failed-precondition', '기존 메모를 확인해 주세요.');
  return { memo, version: doc.updateTime.seconds + ':' + doc.updateTime.nanoseconds };
}

export async function handleOffice(input: any, context: functions.https.CallableContext) {
  const session = await currentAgent(context);
  const { uid, actor, runtime } = session;
  const { kind, action } = input || {};
  if (kind !== 'advance' && kind !== 'memo') reject('invalid-argument', '업무 구분을 확인해 주세요.');
  requireFeature(actor, kind);
  const db = admin.firestore();
  const verify = async (tx: Tx) => {
    const fresh = await readAgentPosition(uid, tx);
    if (!directAccess(fresh.profile, 'finance') || !fresh.actor || fresh.actor.position.id !== actor.position.id ||
        fresh.actor.accessRevision !== actor.accessRevision) reject('permission-denied', '급여·재무 업무 권한을 확인해 주세요.');
    requireFeature(fresh.actor, 'read');
    requireFeature(fresh.actor, kind);
    await requireWorkspaceRuntime(uid, false, tx, runtime.revision);
  };
  const active = (doc: FirebaseFirestore.DocumentSnapshot) => doc.exists && doc.get('name') && doc.get('isActive') !== false &&
    !['inactive','archived','retired','퇴사'].includes(doc.get('status'));
  const items = (rows: FirebaseFirestore.QuerySnapshot) => rows.docs.filter(active)
    .map(doc => ({ id: doc.id, name: String(doc.get('name')) })).sort((a,b) => a.name.localeCompare(b.name, 'ko'));
  if (action === 'teams') return db.runTransaction(async tx => {
    await verify(tx);
    return items(await tx.get(db.collection('teams').select('name','status','isActive')));
  });
  const teamId = checkedId(input.teamId);
  const checkTeam = async (tx: Tx) => {
    await verify(tx);
    const team = await tx.get(db.collection('teams').doc(teamId));
    if (!active(team) || team.get('name') !== input.teamName) reject('aborted', '팀이 변경됐습니다. 다시 조회해 주세요.');
  };
  if (kind === 'advance' && action === 'workers') return db.runTransaction(async tx => {
    await checkTeam(tx);
    return items(await tx.get(db.collection('workers').where('teamId', '==', teamId).select('name','status','isActive')));
  });
  if (typeof input.month !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(input.month)) reject('invalid-argument', '신청 월을 확인해 주세요.');
  if (kind === 'advance' && action === 'submit' && input.confirmed === true) {
    if (typeof input.memo !== 'string' || input.memo.length > 1000 || !Number.isSafeInteger(input.amount) || input.amount < 1 ||
        !['first','second'].includes(input.category)) reject('invalid-argument', '신청 내용을 확인해 주세요.');
    const result = await runTeamAdvanceRequest({
      action: 'create', requestId: checkedId(input.requestId), workerId: checkedId(input.workerId),
      yearMonth: input.month, category: input.category, memo: input.memo, requestedAmount: input.amount,
    }, context, async (tx, worker) => {
      await checkTeam(tx);
      if (worker.teamId !== teamId || worker.name !== input.workerName) reject('aborted', '작업자 소속이 변경됐습니다. 다시 조회해 주세요.');
    });
    return { id: result.id };
  }
  if (kind !== 'memo' || !['load','save'].includes(action)) reject('invalid-argument', '처리할 업무를 확인해 주세요.');
  const ref = db.doc('daily_advance_statement_memos/' + input.month + '/teams/' + encodeURIComponent(teamId));
  const read = () => db.runTransaction(async tx => {
    await checkTeam(tx);
    return memoState(await tx.get(ref));
  });
  if (action === 'load') return read();
  const memo = input.memo;
  if (input.confirmed !== true || typeof memo !== 'string' || !memo.trim() || memo.length > 3000)
    reject('invalid-argument', '내용과 저장 확인이 필요합니다.');
  await db.runTransaction(async tx => {
    await checkTeam(tx);
    const current = memoState(await tx.get(ref));
    if (input.version !== current.version || input.before !== current.memo) reject('aborted', '다른 화면에서 수정했습니다. 최신 메모를 다시 불러와 주세요.');
    tx.set(ref, { memo, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  });
  return read();
}

export const aiAgentOffice = functions.region('asia-northeast3').https.onCall(handleOffice);
