import * as functions from 'firebase-functions/v1';
import * as admin from 'firebase-admin';
import { Timestamp } from 'firebase-admin/firestore';
import { randomBytes } from 'crypto';
import { withGeminiUsageContext } from '../geminiUsageLogging';
import { getServerGeminiSettings } from '../serverAiSettings';
import { analyzeExpenseReceipt } from '../expenseReceiptAnalysis';
import { analyzeWorkerDocument, cleanWorkerText } from '../workerDocumentAnalysis';
import { agentReceiptBucket, categoriesFor, requireCurrentReviewer } from '../teamExpenseRequests';
import { checkNewWorker, registrationCompany } from '../teamWorkerRequests';
import { currentAgent, readAgentPosition, requireFeature } from './positionPolicy';
import { intakeLab, practiceIntake } from './intakePractice';
import { matches, registeredStatus, scopeOf, stamp } from './intakeCheck';
import { directAccess } from './office';
import { requireWorkspaceRuntime } from './runtime';
import { assertReview, checkedId, digest, expenseFields, intakeFile, IntakeKind, newWorkerFields, reject } from './intakeFields';

type Session = Awaited<ReturnType<typeof currentAgent>>;
type Tx = FirebaseFirestore.Transaction;
const privateStore = () => admin.firestore().doc('server_settings/ai_workspace');
const nonce = () => randomBytes(16).toString('hex');
const key = (kind: IntakeKind, hash: string) => privateStore().collection('intake_registered').doc(kind + '-' + hash);
const active = (team: FirebaseFirestore.DocumentSnapshot) => team.exists && Boolean(team.get('name')) &&
  team.get('isActive') !== false && !['inactive', 'archived'].includes(team.get('status'));
const teamOption = (team: FirebaseFirestore.DocumentSnapshot) => ({
  id: team.id, name: cleanWorkerText(team.get('name'), 120), type: cleanWorkerText(team.get('type'), 40),
});

// Agent grants are additive gates. They never turn a team submission into a self-approved request.
async function authorize(session: Session, kind: IntakeKind, tx: Tx) {
  const { uid, actor, runtime } = session;
  const fresh = await readAgentPosition(uid, tx);
  if (!fresh.actor || fresh.actor.accessRevision !== actor.accessRevision || actor.position.id !== fresh.actor.position.id)
    reject('permission-denied', '직책이 변경되었습니다.');
  requireFeature(fresh.actor, 'read');
  requireFeature(fresh.actor, kind);
  await requireWorkspaceRuntime(uid, false, tx, runtime.revision);
  await requireCurrentReviewer(tx, uid);
  if (scopeOf(fresh.profile) !== scopeOf(session.profile) || !directAccess(fresh.profile, 'office')) reject('permission-denied', '직접 등록 권한이 필요합니다. 팀장 메뉴의 신청을 이용해 주세요.');
}
export async function takeQuota(session: Session, kind: IntakeKind, hash: string, count: number,
  check: (tx: Tx) => Promise<void> = tx => authorize(session, kind, tx)) {
  const ref = privateStore().collection('intake_limits').doc(digest(session.uid));
  await admin.firestore().runTransaction(async tx => {
    await check(tx);
    const [quota, registered] = await tx.getAll(ref, key(kind, hash));
    if (registered.exists) reject('already-exists', '이 파일로 이미 신청했거나 등록했습니다. 기존 기록을 확인해 주세요.');
    const minute = Math.floor(Date.now() / 60000), day = Math.floor((minute + 540) / 1440);
    const burst = (quota.get('minute') === minute ? quota.get('burst') : 0) + count;
    const total = (quota.get('day') === day ? quota.get('total') : 0) + count;
    if (burst > 10 || total > 100) reject('resource-exhausted', '문서 분석 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.');
    tx.set(ref, { minute, day, burst, total });
  });
}

async function analyze(session: Session, kind: IntakeKind, input: any) {
  if (input.consent !== true) reject('failed-precondition','선택한 자료를 Gemini로 보낼지 확인해 주세요.');
  if (kind !== 'worker' && input.bank) reject('invalid-argument','등록할 증빙을 확인해 주세요.');
  const original = intakeFile(input.file);
  const bank = kind === 'worker' && input.bank ? intakeFile(input.bank) : null;
  if (original.bytes.length + (bank?.bytes.length || 0) > 6 * 1024 * 1024) reject('invalid-argument', '첨부파일은 합계 6MB 이하로 올려 주세요.');
  await takeQuota(session, kind, original.hash, bank ? 2 : 1);
  const settings = await getServerGeminiSettings();
  const values: Record<string, unknown> = {};
  const warnings: string[] = [];
  if (kind === 'receipt') {
    const categories = await categoriesFor();
    const read = await analyzeExpenseReceipt(original.file, categories, settings);
    if (!read.isReceipt) reject('failed-precondition', '취소되지 않은 영수증 한 건이 보이도록 다시 올려 주세요.');
    const description = categories.find(c => c.id === read.category)?.label || '';
    Object.assign(values, { date: read.date, amount: read.amount, paymentMethod: read.paymentMethod, category: read.category, description });
    warnings.push(...read.warnings);
  } else {
    const identity = await analyzeWorkerDocument(original.file, 'identity', settings, fetch, intakeLab());
    if (!identity.fields.name && !identity.fields.address) reject('failed-precondition', '신분증의 이름이나 주소를 읽을 수 없습니다. 원본을 확인해 주세요.');
    Object.assign(values, identity.fields);
    warnings.push(...identity.warnings);
    if (bank) {
      const account = await analyzeWorkerDocument(bank.file, 'bank', settings, fetch, intakeLab());
      Object.assign(values, account.fields);
      warnings.push(...account.warnings);
      if (values.accountHolder && values.name !== values.accountHolder) warnings.push('성명과 예금주가 다릅니다. 위임 여부를 확인해 주세요.');
    }
  }
  for (const [field,value] of Object.entries(values)) {
    if(value==null||typeof value==='string'&&/\d{6}[-\s]?[1-8]\d{6}/.test(value)) delete values[field];
  }
  const draftId = nonce(), expiresMs = Date.now() + 30 * 60000;
  const { actor, runtime, uid } = session;
  // No raw document, extracted fields, or prompt history in an unapproved draft.
  await admin.firestore().runTransaction(async tx => {
    await authorize(session, kind, tx);
    tx.create(privateStore().collection('intake_drafts').doc(draftId), {
      uid, kind, sourceHash: original.hash, bankHash: bank?.hash || '', scope:scopeOf(session.profile), positionId: actor.position.id, accessRevision: actor.accessRevision,
      runtimeRevision: runtime.revision, stage: 'draft', revision: 1, expiresMs, expiresAt: Timestamp.fromMillis(expiresMs),
    });
  });
  return { draftId, revision: 1, expiresMs, values,
    warnings: warnings.filter(w=>!/(?:\d[\s-]*){8}|https?:|주민등록번호\s*[:：]/.test(w)), model: settings.documentModel };
}

async function prepareExpense(tx: Tx, session: Session, id: string, v: any) {
  const db = admin.firestore();
  const fields = expenseFields(v);
  const team = await tx.get(db.collection('teams').doc(fields.teamId));
  const charge = fields.teamId === fields.chargeToTeamId ? team : await tx.get(db.collection('teams').doc(fields.chargeToTeamId));
  if (!active(team) || !active(charge)) reject('failed-precondition', '사용팀·청구팀을 다시 선택해 주세요.');
  const category = (await categoriesFor(db, tx)).find(c => c.id === fields.category);
  if (!category) reject('failed-precondition', '경비 구분이 변경되었습니다.');
  const values = { ...fields, teamName: teamOption(team).name, chargeToTeamName: teamOption(charge).name, categoryLabel: category.label };
  // Category IDs come from the active catalog and may contain Korean characters.
  const categoryDoc=await tx.get(db.collection('team_expense_categories').doc(category.id));
  const version=[stamp(team),stamp(charge),stamp(categoryDoc)];
  const ledgerHash=digest(JSON.stringify({...fields,teamName:values.teamName,chargeToTeamName:values.chargeToTeamName}));
  return { values, version, ledgerHash, categoryLabel:category.label, write: (attachment?: Attachment) => {
    if (!attachment) reject('failed-precondition', '영수증 원본을 확인해 주세요.');
    const now = Timestamp.now();
    tx.create(db.collection('team_expense_claims').doc(id), {
      yearMonth: values.date.slice(0, 7), date: values.date, claimType: 'teamCharge',
      payerTeamId: team.id, payerTeamName: values.teamName, chargeToTeamId: charge.id, chargeToTeamName: values.chargeToTeamName,
      category: values.category, description: values.description, amount: values.amount, cardLabel: values.paymentMethod,
      memo: values.memo, attachments: [attachment], status: 'charged', sourceType: 'agent_intake', operationId: id,
      handledById: session.uid, handledByName: cleanWorkerText(session.profile.displayName || session.profile.name),
      handleMemo: 'AI 초안 확인 후 직접 등록', handledAt: now, createdAt: now, updatedAt: now,
    });
    tx.create(privateStore().collection('intake_receipts').doc(id), {
      ownerUid: session.uid, teamId: team.id, chargeToTeamId: charge.id, attachment,
    });
  } };
}

async function prepareWorker(tx: Tx, session: Session, id: string, v: any) {
  const db = admin.firestore();
  const fields = newWorkerFields(v);
  const company = await registrationCompany(db, tx);
  const workerRef = db.collection('workers').doc(id);
  const { team, company:companyDoc, duplicateRef, accountRef } = await checkNewWorker(tx, db, workerRef,
    { teamId: fields.teamId, companyId: company.id }, fields, fields);
  if (!active(team)) reject('failed-precondition', '소속팀을 확인해 주세요.');
  const values = { ...fields, teamName: teamOption(team).name, teamType: teamOption(team).type || '미배정', companyId: company.id, companyName: company.name };
  return { values, version:[stamp(team),stamp(companyDoc)], ledgerHash:digest(JSON.stringify(values)), categoryLabel:'', write: () => {
    const now = Timestamp.now();
    tx.create(workerRef, { ...values, role: '작업자', status: '재직', isActive: true, needsApproval: false, totalManDay: 0,
      sourceType: 'agent_intake', registeredBy: session.uid, createdAt: now, updatedAt: now });
    tx.create(duplicateRef, { workerId: id, requestId: id });
    if (accountRef) tx.create(accountRef, { workerId: id, requestId: id });
    tx.create(db.collection('database_logs').doc(id), { action: 'created', actionLabel: '저장', entityType: 'worker', entityLabel: '작업자',
      entityId: id, teamId: team.id, companyId: company.id, actor: { uid: session.uid }, source: 'aiAgentIntake.approve',
      before: null, after: { id, teamId: team.id, companyId: company.id }, fieldChanges: [], summaryText: '작업자 초안 확인 후 등록',
      summaryLines: ['작업자 초안 확인 후 등록'], changeCount: 1, createdAt: now, createdAtIso: now.toDate().toISOString() });
  } };
}

type Attachment = { id: string; fullPath: string; name: string; size: number; contentType: string; uploadedAt: string; url: string };
export async function handleIntake(input: any, context: functions.https.CallableContext) {
  const session = await currentAgent(context);
  const { actor, runtime, uid } = session;
  const kind: IntakeKind = input?.kind;
  if (kind !== 'receipt' && kind !== 'worker') reject('invalid-argument', '등록할 업무를 선택해 주세요.');
  requireFeature(actor, kind);
  const action = input.action;
  const db = admin.firestore();
  if (action === 'sample') {
    await db.runTransaction(tx => authorize(session, kind, tx));
    return practiceIntake(kind);
  }
  if (action === 'options') {
    await db.runTransaction(tx => authorize(session, kind, tx));
    const teams = await db.collection('teams').select('name','type','isActive','status').get();
    return { teams: teams.docs.filter(active).map(teamOption).sort((a,b) => a.name.localeCompare(b.name, 'ko')),
      categories: kind === 'receipt' ? await categoriesFor() : [], company: kind === 'worker' ? await registrationCompany() : null };
  }
  if (action === 'analyze') return analyze(session, kind, input);
  if (!['review','approve','cancel','edit','status'].includes(action)) reject('invalid-argument', '지원하지 않는 요청입니다.');
  const ref = privateStore().collection('intake_drafts').doc(checkedId(input.draftId));
  const id = 'agent-' + ref.id;
  const file = kind === 'receipt' && action === 'approve' ? intakeFile(input.file) : null;
  const processDraft = (attachment?: Attachment) => db.runTransaction(async tx => {
    await authorize(session, kind, tx);
    const row = (await tx.get(ref)).data();
    if (!row || row.kind !== kind || row.uid !== uid || row.positionId !== actor.position.id || row.accessRevision !== actor.accessRevision ||
        row.runtimeRevision !== runtime.revision || row.scope !== scopeOf(session.profile)) reject('permission-denied', '이 초안을 처리할 권한이 없습니다.');
    if (action === 'status' && row.stage === 'registered') return registeredStatus(tx,kind,id,row);
    if (row.revision !== input.revision || row.stage === 'cancelled' || row.expiresMs <= Date.now())
      reject('aborted', '초안이 변경되었거나 만료되었습니다. 다시 시작해 주세요.');
    if (action === 'status') return {registered:false,id,stage:row.stage};
    if (action === 'edit' && row.stage === 'review') {
      const revision=row.revision+1;
      tx.update(ref,{stage:'draft',revision,confirmation:null,reviewHash:null,inputHash:null});
      return {revision};
    }
    if (action === 'edit') reject('aborted','초안 상태가 달라졌습니다. 다시 확인해 주세요.');
    if (action === 'cancel' && row.stage !== 'registered') {
      tx.update(ref, { stage: 'cancelled', confirmation: null, reviewHash: null });
      return { cancelled: true };
    }
    if (file && file.hash !== row.sourceHash) reject('failed-precondition', '원본 영수증이 달라졌습니다.');
    const submitted = kind === 'receipt' ? expenseFields(input.values) : newWorkerFields(input.values);
    const inputHash = digest(JSON.stringify(submitted));
    if (row.stage === 'registered') {
      if (action !== 'approve' || row.inputHash !== inputHash) reject('already-exists', '이미 등록된 초안입니다.');
      assertReview(row, input, row.reviewHash);
      return { id, registered: true };
    }
    const lock = key(kind, row.sourceHash);
    if ((await tx.get(lock)).exists) reject('already-exists', '같은 원본으로 이미 등록했습니다.');
    const task = kind === 'receipt' ? await prepareExpense(tx, session, id, submitted) : await prepareWorker(tx, session, id, submitted);
    const candidates=await matches(tx,kind,task.values);
    const reviewHash = digest(JSON.stringify([uid,kind,id,row.scope,row.sourceHash,row.bankHash,row.expiresMs,
      task.values,task.version,candidates]));
    if (action === 'review') {
      const confirmation = nonce(), revision = row.revision + 1;
      tx.update(ref, { stage: 'review', reviewHash, inputHash, confirmation, revision });
      return { confirmation, revision, values: task.values, similar:candidates.length, requestId:id };
    }
    assertReview(row, input, reviewHash);
    if(candidates.length && input.similarConfirmed!==true)
      reject('failed-precondition','비슷한 원장 내역과 다른 건인지 확인해 주세요.');
    if (file && !attachment) return { upload: true };
    task.write(attachment);
    tx.create(lock, { id, uid, approvedAt: Timestamp.now() });
    tx.update(ref, { stage: 'registered', registeredAt: Timestamp.now(), id, ledgerHash:task.ledgerHash, categoryLabel:task.categoryLabel });
    return { id, registered: true };
  });
  const check = await processDraft();
  if (!file || !('upload' in check) || !check.upload) return check;
  // Unique per attempt. Never remove another client's winning attachment on an ambiguous retry.
  const receiptId = nonce();
  const fullPath = ['team-expense-receipts', uid, id, receiptId].join('/');
  const target = agentReceiptBucket().file(fullPath);
  const contentType = file.file.contentType;
  try {
    await target.save(file.bytes, { resumable: false, contentType, metadata: { cacheControl: 'private, no-store' } });
    return await processDraft({ id: receiptId, fullPath, name: '영수증.' + contentType.split('/')[1],
      size: file.bytes.length, contentType, uploadedAt: new Date().toISOString(), url: '' });
  } finally {
    const saved = await privateStore().collection('intake_receipts').doc(id).get();
    if (saved.get('attachment.fullPath') !== fullPath) await target.delete({ ignoreNotFound: true });
  }
}

export const aiAgentIntake = functions.runWith({ timeoutSeconds: 180, memory: '1GB', maxInstances: 5 })
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(handleIntake));
