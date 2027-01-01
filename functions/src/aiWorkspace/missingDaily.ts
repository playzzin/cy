import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import { authorizeWorkspace } from './data';

type Entry = Record<string, unknown>;
const text = (v: unknown) => typeof v === 'string' ? v.trim() : '';
function compare(value: unknown, reports: Entry[], teamFilter?:string) {
  let rows = value;
  if (typeof rows === 'string') {
    try { rows = JSON.parse(rows); } catch { rows = null; }
  }
  if (!Array.isArray(rows)) throw new functions.https.HttpsError('failed-precondition', '이 날짜의 확정 배정표를 확인할 수 없습니다.');
  const key = (site: string, team: string) => JSON.stringify([site, team]);
  const submitted = new Set(reports.filter(r => !['cancelled','canceled','deleted','취소'].includes(text(r.status)))
    .map(r => key(text(r.siteId), text(r.responsibleTeamId) || text(r.teamId))));
  const checked = new Set<string>();
  const missingPairs: string[] = [];
  const missing: { team: string; site: string; teamId?:string }[] = [];
  let uncertain = 0;
  for (const row of rows) {
    if (['휴무', '취소', 'cancelled', 'canceled', 'offDuty'].includes(text(row?.status)) || row?.offDuty === true) continue;
    const site = text(row?.siteId), team = text(row?.teamId);
    if (teamFilter && teamFilter!=='all' && team && team!==teamFilter) continue;
    if (!site || !team) { uncertain++; continue; }
    const id = key(site, team);
    if (checked.has(id)) continue;
    checked.add(id);
    if (submitted.has(id)) continue;
    missingPairs.push(id);
    missing.push({ ...(teamFilter?{teamId:team}:{}), site: text(row.siteName) || '현장명 미등록', team: text(row.teamName) || '팀명 미등록' });
  }
  return { checked: checked.size, missing, uncertain, missingPairs };
}

// Only the inbox fingerprint consumes these unique ID pairs. Keep them out of callable results.
export function dailyInboxEvidence(value: unknown, reports: Entry[]) {
  const { missingPairs, uncertain } = compare(value, reports);
  return { pairs: missingPairs.sort(), uncertain };
}

export function compareDailyBoard(value: unknown, reports: Entry[], teamFilter?:string) {
  const { checked, missing, uncertain } = compare(value, reports, teamFilter);
  return { checked, missing, uncertain };
}

export const aiMissingDaily = functions.region('asia-northeast3').https.onCall(async (input, context) => {
  const access = await authorizeWorkspace(context);
  if (!access.all) throw new functions.https.HttpsError('permission-denied', '확정 배정표 전체 조회 권한이 필요합니다.');
  const date = text(input?.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0,10) !== date) throw new functions.https.HttpsError('invalid-argument','날짜를 확인해 주세요.');
  const db = admin.firestore();
  const board = (await db.doc('schedule_confirmation_boards/' + date).get()).data();
  if (!board || (board.date && board.date !== date) || (board.status && board.status !== 'confirmed')) {
    throw new functions.https.HttpsError('failed-precondition', '해당 날짜에 확정된 배정표가 없습니다.');
  }
  const reports = await db.collection('daily_reports').where('date','==',date)
    .select('siteId','responsibleTeamId','teamId','status').limit(5001).get();
  if (reports.size > 5000) throw new functions.https.HttpsError('resource-exhausted', '일보가 많아 전체 결과를 비교하지 못했습니다.');
  const result = compareDailyBoard(board.assignments, reports.docs.map(d => d.data()));
  if ((await authorizeWorkspace(context)).hash !== access.hash) throw new functions.https.HttpsError('permission-denied', '권한이 변경되었습니다.');
  return { ...result, date };
});
