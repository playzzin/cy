import {createHash} from 'node:crypto';
import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import { isPreviewIdentity } from '../devPreviewPolicy';
import { parseWorkspaceRuntime, workspaceRuntimeAllows, WorkspaceUnavailableError } from './runtime';

export const FEATURES = ['read', 'export', 'save', 'schedule', 'support', 'usage', 'receipt', 'worker', 'advance', 'memo', 'notice', 'preflight',
  'screenCheck','myRequests','myChecklist','menuActions',
  'receivable', 'lodging', 'cardCheck', 'material', 'dispatch', 'dailyEdit', 'estimateDiff', 'planReview', 'declaration', 'wageSource', 'bankCheck', 'accountReview', 'invoiceCheck', 'messageDraft', 'workHub', 'receiptBatch', 'workerRequest', 'dailyRoutine', 'materialSlip', 'preclose', 'balanceWatch', 'payrollClose', 'dailyCorrection', 'billingTransfer', 'statementMemo', 'billingConsult', 'monthlySupport', 'supportVoice'] as const;
export type Feature = typeof FEATURES[number];
type Position = { id: string; name: string };
type Grant = { positionId: string; features: Feature[]; version?: number };
type AgentPolicy = { devPositionId: string; managerUids: string[]; revision: number; grants: Grant[] };
type Context = functions.https.CallableContext;
const denied = (): never => { throw new functions.https.HttpsError('permission-denied', '현재 직책에 AI 에이전트 사용 권한이 없습니다.'); };
const invalid = (): never => { throw new functions.https.HttpsError('invalid-argument', '직책과 업무 권한을 다시 확인해 주세요.'); };
const validId = (id: unknown): id is string => typeof id === 'string' && !!id && id.length <= 128 && id === id.trim() && !/[\/\x00-\x1f]/.test(id);
const key = (id: string) => id.replace(/^pos_/, '');
const settings = () => admin.firestore().doc('server_settings/ai_workspace');

export const getPositions = (menu: any): Position[] => {
  const rows: any[] = menu?.admin?.positionConfig;
  if (!Array.isArray(rows)) return [];
  const ids = rows.filter(p => validId(p?.id)).map(p => key(p.id));
  return rows.filter(p => validId(p?.id) && key(p.id) && key(p.id) !== 'full' &&
    typeof p.name === 'string' && p.name.trim() && p.isActive !== false && !p.disabled &&
    !['archived', 'inactive', 'deleted'].includes(p.status) && ids.filter(id => id === key(p.id)).length === 1)
    .map(({ id, name }) => ({ id, name }));
};

export function validFeatures(input: unknown): input is Feature[] {
  return Array.isArray(input) && input.includes('read') && new Set(input).size === input.length &&
    input.every(x => FEATURES.includes(x)) && (!input.includes('schedule') || input.includes('save')) &&
    (!input.some(k=>['screenCheck','myRequests','myChecklist','menuActions'].includes(k))||input.includes('workHub')) &&
    (!input.includes('preclose') || input.includes('schedule')) &&
    (!input.includes('balanceWatch') || (input.includes('receivable') && input.includes('schedule'))) &&
    (!input.includes('payrollClose') || (input.includes('wageSource') && input.includes('declaration'))) &&
    (!input.includes('dailyCorrection') || (input.includes('dailyEdit') && input.includes('save'))) &&
    (!input.includes('billingTransfer') || ['save','lodging','cardCheck'].every(f=>input.includes(f))) &&
    (!input.includes('billingConsult') || input.includes('billingTransfer')) &&
    (!input.includes('monthlySupport') || input.includes('support')) &&
    (!input.includes('supportVoice') || input.includes('monthlySupport')) &&
    (!input.includes('statementMemo') || (input.includes('save') && input.includes('memo'))) &&
    (!input.includes('materialSlip') || input.includes('material')) &&
    (!input.includes('dailyRoutine') || (input.includes('schedule') && input.includes('notice')));
}

export function resolveAgentPosition(uid: string, profile: any, menu: any, policy: AgentPolicy | undefined) {
  const positions = getPositions(menu);
  // Only a verified primary position ID counts. A role, nickname or selected menu is not a membership.
  const position = positions.find(x => validId(profile?.position) && key(x.id) === key(profile.position));
  if (profile?.status !== 'active' || profile.isActive === false || profile.disabled ||
      profile.deletedAt || profile.retiredAt || profile.resignedAt || !position || !policy || !Number.isSafeInteger(policy.revision) || policy.revision < 1 ||
      !positions.some(p => p.id === policy.devPositionId) || !Array.isArray(policy.grants)) return null;
  const dev = position.id === policy.devPositionId;
  const matches = policy.grants.filter(p => p?.positionId === position.id);
  const features = dev ? [...FEATURES] : matches.length === 1 && validFeatures(matches[0].features) ? matches[0].features : [];
  return { position, dev, features, accessRevision: dev ? 1 : matches[0]?.version || 1, revision: policy.revision,
    manage: dev && Array.isArray(policy.managerUids) && policy.managerUids.includes(uid) };
}

export function requireFeature(access: { features?: Feature[] }, feature: Feature) {
  if (!access.features?.includes(feature)) denied();
}

export async function agentActor(context: Context) {
  const actor = context.auth;
  if (!actor || isPreviewIdentity(actor.uid, actor.token)) return denied();
  const user = await admin.auth().getUser(actor.uid);
  if (user.disabled) return denied();
  return actor.uid;
}

export async function readAgentPosition(uid: string, tx?: FirebaseFirestore.Transaction) {
  const db = admin.firestore();
  const read = async (ref: FirebaseFirestore.DocumentReference) => (await (tx ? tx.get(ref) : ref.get())).data();
  const [profile, menu, config] = await Promise.all([read(db.doc('users/' + uid)), read(db.doc('settings/menus_v12')), read(settings())]);
  const policy = config?.agentPolicy as AgentPolicy;
  const runtime = parseWorkspaceRuntime(config?.runtime);
  const actor = resolveAgentPosition(uid, profile, menu, policy);
  return { actor, profile, menu, policy, runtime };
}

export async function currentAgent(context: Context) {
  const uid = await agentActor(context);
  const state = await readAgentPosition(uid);
  if (!workspaceRuntimeAllows(state.runtime, uid)) throw new WorkspaceUnavailableError();
  if (!state.actor) return denied();
  requireFeature(state.actor, 'read');
  return { uid, ...state, actor: state.actor };
}

export async function requireAgentRevision(uid: string, tx: FirebaseFirestore.Transaction, revision: number, positionId: string) {
  const { actor } = await readAgentPosition(uid, tx);
  if (!actor?.features.includes('read') || actor.accessRevision !== revision || actor.position.id !== positionId) denied();
}

export function nextAgentPolicy(policy: AgentPolicy, menu: any, input: any): AgentPolicy {
  if (input.revision !== policy.revision) throw new functions.https.HttpsError('aborted', '다른 창에서 권한을 수정했습니다. 다시 불러와 주세요.');
  const positions = getPositions(menu);
  const id = input.positionId;
  if (!validId(id) || key(id) === key(policy.devPositionId) || !Array.isArray(input.features)) return invalid();
  const grants = policy.grants.filter(g => g.positionId !== id);
  if (input.features.length) {
    if (!positions.some(p => p.id === id) || !validFeatures(input.features)) return invalid();
    grants.push({ positionId: id, version: policy.revision + 1, features: FEATURES.filter(f => input.features.includes(f)) });
  } else if (grants.length === policy.grants.length) return invalid();
  return { devPositionId: policy.devPositionId, managerUids: policy.managerUids, grants, revision: policy.revision + 1 };
}

type Usage = { status?: string; estimatedUsd?: number | null };
export function summarizeAgentUsage(rows: Usage[]) {
  const success = rows.filter(r => r.status === 'success').length;
  const missing = rows.filter(r => typeof r.estimatedUsd !== 'number' || !Number.isFinite(r.estimatedUsd)).length;
  const total = missing ? null : rows.reduce((sum, r) => sum + (r.estimatedUsd || 0), 0);
  return { count: rows.length, success, missing, costPerSuccess: success && total !== null ? total / success : null,
    errorPercent: rows.length ? (rows.length - success) * 100 / rows.length : null };
}

function explainOwnMenu(menu: any, positionId: string, input: unknown) {
  const q = typeof input === 'string' ? input.replace(/\s+/g,'').toLowerCase() : '';
  if (q.length < 2 || q.length > 80) return invalid();
  let registered = false, visible = false;
  function inspect(rows: any, hidden: boolean) {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      const name = (typeof row === 'string' ? row : String(row?.text || '')).replace(/\s+/g,'').toLowerCase();
      const hide = hidden || !!row?.hide;
      if (name.includes(q) || (name.length >= 2 && q.includes(name))) {
        registered = true;
        if (!hide) visible = true;
      }
      if (row?.sub) inspect(row.sub, hide);
    }
  }
  inspect(menu?.['pos_' + key(positionId)]?.menu, false);
  return { registered, visible };
}

export async function handleAgentPermissions(input: any, context: Context) {
  const uid = await agentActor(context);
  if (input?.action === 'status') {
    const { actor, profile, runtime } = await readAgentPosition(uid);
    const enabled = actor && workspaceRuntimeAllows(runtime, uid) && actor.features.length > 0;
    return {
      enabled: !!enabled, dev: !!enabled && actor.dev, manage: !!actor?.manage,
      positionId: actor?.position.id || '', features: enabled ? actor.features : [],
      revision: actor?.accessRevision || 0, runtimeRevision: runtime.revision,
      scopeRevision: enabled ? createHash('sha256').update(JSON.stringify([actor.revision,actor.features,profile?.companyId,
        profile?.teamId,profile?.linkedCompanyIds,profile?.linkedWorkerIds,profile?.role,profile?.roles,profile?.systemRole,
        profile?.additionalPositions])).digest('hex') : '',
    };
  }
  if (input?.action === 'usage') {
    const state = await currentAgent(context);
    requireFeature(state.actor, 'usage');
    const snapshot = await admin.firestore().collection('gemini_usage_logs').where('actorUid', '==', uid)
      .select('source','feature','createdAt','status','estimatedUsd').limit(1001).get();
    if (snapshot.size > 1000) throw new functions.https.HttpsError('resource-exhausted','개인 기록이 많습니다. 사용량 로그에서 기간을 지정해 주세요.');
    const since = new Date(Date.now() + 9*3600000).toISOString().slice(0,7) + '-01';
    const from = Date.parse(since + 'T00:00:00+09:00');
    const rows = snapshot.docs.map(d => d.data()).filter(r => r.source === 'server' && r.feature === 'ai-workspace' && r.createdAt?.toMillis?.() >= from);
    const latest = await currentAgent(context);
    requireFeature(latest.actor,'usage');
    if (state.actor.position.id !== latest.actor.position.id || state.actor.accessRevision !== latest.actor.accessRevision) return denied();
    return { since, ...summarizeAgentUsage(rows) };
  }
  if (input?.action === 'explain') {
    const { actor, menu, runtime } = await readAgentPosition(uid);
    if (!actor?.manage || !workspaceRuntimeAllows(runtime, uid)) return denied();
    return explainOwnMenu(menu, actor.position.id, input.query);
  }
  if (!['list', 'update'].includes(input?.action)) return invalid();
  return admin.firestore().runTransaction(async tx => {
    const { actor, menu, policy, runtime } = await readAgentPosition(uid, tx);
    if (!actor?.manage) return denied();
    const positions = getPositions(menu);
    let current = policy;
    if (input.action === 'update') {
      const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
      if (!reason || reason.length > 200) return invalid();
      current = nextAgentPolicy(policy, menu, input);
      tx.update(settings(), { agentPolicy: current });
      tx.create(settings().collection('position_audits').doc(), {
        uid, revision: current.revision, positionId: input.positionId, reason,
        before: policy.grants.find(g => g.positionId === input.positionId)?.features || [],
        after: input.features, at: admin.firestore.FieldValue.serverTimestamp()
      });
    }
    return { positions, revision: current.revision, grants: current.grants, devPositionId: current.devPositionId,
      runtimeMode: runtime.mode, schedulerEnabled: runtime.schedulerEnabled };
  });
}

export const aiAgentPermissions = functions.region('asia-northeast3').https.onCall(handleAgentPermissions);
