import { initializeApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, browserPopupRedirectResolver, GoogleAuthProvider,
  signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth';
import { initializeFirestore, memoryLocalCache, doc, onSnapshot, collection, query, where, limit } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getPositionMenuView, positionSiteKey } from '../../src/utils/linkedPositionMenus.ts';
import { hasActiveOfficeRole, isRestrictedTeamLeader } from '../../src/utils/teamWorkflowPolicy.ts';
import { account, allowedViews, allowedBills, billHeaders, billKinds, billTotals, projectReport, reportReadError } from './reports.mjs';

const app = initializeApp(CY_READ_CONFIG, 'cy-personal-report-read');
const auth = initializeAuth(app, { persistence: inMemoryPersistence });
const db = initializeFirestore(app, { localCache: memoryLocalCache(), experimentalAutoDetectLongPolling: true });
const teamRead = httpsCallable(getFunctions(app, 'asia-northeast3'), 'getTeamScopedData', { timeout: 30000 });
const gateway = httpsCallable(getFunctions(app, 'asia-northeast3'), 'geminiGateway', { timeout: 45000 });

export async function askGemini(uid, body, signal) {
  const current = () => !signal.aborted && !document.hidden && uid === auth.currentUser?.uid;
  if (!current()) throw Error('로그인 상태를 다시 확인해 주세요.');
  let response;
  try {
    response = await gateway({ feature: 'agent-orchestrator', body });
  } catch (e) {
    const code = e.code?.split('/').pop();
    if (code === 'permission-denied' || code === 'unauthenticated')
      throw Error('이 계정의 ERP AI 권한을 확인해 주세요. 직접 조회는 기존 권한으로 사용할 수 있습니다.');
    if (code === 'resource-exhausted') throw Error('Gemini 사용 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.');
    if (code === 'deadline-exceeded') throw Error('Gemini 응답이 늦어 조회를 중지했습니다. 다시 요청해 주세요.');
    throw Error('ERP의 Gemini 연결을 확인할 수 없습니다. 직접 조회로 전환하거나 다시 시도해 주세요.');
  }
  if (!current()) throw Error('로그인 상태가 변경되어 조회를 중지했습니다.');
  const candidate = response.data?.candidates?.[0];
  if (candidate?.finishReason === 'STOP' && Array.isArray(candidate.content?.parts)) {
    const answer = candidate.content.parts.filter(p => !p.thought).map(p => p.text || '').join('');
    try { if (answer.length < 1500) return JSON.parse(answer); } catch { /* reject incomplete plans */ }
  }
  throw Error('Gemini가 조회 조건을 확정하지 못했습니다. 기간과 대상을 다시 알려 주세요.');
}
export async function login(email, password) {
  const { user } = email
    ? await signInWithEmailAndPassword(auth, email, password)
    : await signInWithPopup(auth, new GoogleAuthProvider(), browserPopupRedirectResolver);
  if (user.isAnonymous || /^(dev-admin$|cy-agent-demo-|cy-preview-)/.test(user.uid)) {
    await signOut(auth);
    throw Error('본인 ERP 계정으로 로그인해 주세요.');
  }
  return user.uid;
}
export async function logout() {
  try { await signOut(auth); } finally { location.replace(location.pathname); }
}

// The deployed Firestore rules and the team callable still check the signed-in UID.
// Local checks only narrow what the page can show. Never fall back to an unscoped query.
export function watchAccess(uid, update) {
  const current = {};
  let stopped = false;
  const invalid = () => {
    if (!stopped) update({ error: '이 계정의 활성 상태와 일보 조회 메뉴 권한을 확인해 주세요.' });
  };
  const stops = [['profile', 'users', uid], ['menu', 'settings', 'menus_v12']].map(([key, path, id]) =>
    onSnapshot(doc(db, path, id), { includeMetadataChanges: true }, snap => {
      if (stopped || uid !== auth.currentUser?.uid) return;
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) {
        delete current[key]; update(null); return;
      }
      if (!snap.exists()) { delete current[key]; invalid(); return; }
      current[key] = snap.data();
      const { menu, profile } = current;
      if (!menu || !profile) return;
      const positions = menu.admin?.positionConfig;
      const role = account(profile, positions);
      if (!role || typeof role.id !== 'string') return invalid();
      const site = role.id === 'full' ? 'admin' : positionSiteKey(role.id);
      let views, bills;
      try {
        // Some older position records have a menu but no display name.
        const own = menu[site];
        if (!own || own.disabled || own.isActive === false) return invalid();
        const items = typeof own.name === 'string' ? getPositionMenuView(menu, site) : own.menu;
        views = allowedViews(items);
        bills = allowedBills(items);
      } catch { return invalid(); }
      if (!views.length) return invalid();
      if (['roles', 'additionalPositions'].some(k => profile[k] != null && !Array.isArray(profile[k]))) return invalid();
      // As in TeamWorkflowGate, a current office role takes precedence over
      // legacy worker labels. Choose once, before any report or billing read.
      const activePositions = positions.filter(p => p && !p.disabled && p.isActive !== false);
      const scoped = !hasActiveOfficeRole(profile, activePositions) && (
        isRestrictedTeamLeader(profile, activePositions) ||
        [role.name, profile.accountType, profile.role].some(v => /^(팀장|반장|작업자|일반|worker|foreman|team[_ -]?lead(er)?)$/i.test(v))
      );
      update({ uid, title: role.name, views, scoped, bills,
        scope: JSON.stringify([role.id, views, scoped, bills, profile.teamId, profile.companyId]) });
    }, () => { delete current[key]; invalid(); }));
  return () => { stopped = true; stops.forEach(stop => stop()); };
}

const maxReports = 2500;
export function watchReports(access, dates, update) {
  let active = true, timer;
  const deliver = state => {
    if (active && auth.currentUser?.uid === access.uid) update(state);
  };
  const failed = error => deliver({ error: reportReadError(error?.code, access.scoped) });
  const invalid = () => deliver({ error: '운영 일보 응답 형식을 확인할 수 없어 집계를 중지했습니다.' });
  function publish(records) {
    if (records.length > maxReports)
      return deliver({ error: '일보가 2,500건을 초과했습니다. 더 짧은 기간을 선택해 주세요.' });
    const rows = records.flatMap(({ id, data }) => projectReport(id, data, dates) || []);
    deliver({ rows, time: Date.now() });
  }
  let unsubscribe;
  if (access.scoped) {
    async function refresh() {
      if (!active || auth.currentUser?.uid !== access.uid) return;
      let response;
      try {
        response = await teamRead({ collection: 'daily_reports', filters: { startDate: dates.from, endDate: dates.to } });
      } catch (error) { return failed(error); }
      if (!active || auth.currentUser?.uid !== access.uid) return;
      const rows = response?.data?.rows;
      if (!Array.isArray(rows)) return invalid();
      try { publish(rows.map((row, i) => ({ id: row.id || String(i), data: row }))); }
      catch { return invalid(); }
      if (active) timer = setTimeout(refresh, 60000);
    }
    refresh();
  } else {
    const source = query(collection(db, 'daily_reports'), where('date', '>=', dates.from),
      where('date', '<=', dates.to), limit(maxReports + 1));
    unsubscribe = onSnapshot(source, { includeMetadataChanges: true }, snap => {
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return deliver(null);
      try { publish(snap.docs.map(item => ({ id: item.id, data: item.data() }))); }
      catch { invalid(); }
    }, failed);
  }
  return () => { active = false; clearTimeout(timer); unsubscribe?.(); };
}

// Billing is opt-in per source. Housing amounts come from active lines linked to
// this month's invoices. An incomplete snapshot must never appear as a zero.
export function watchBill(access, kind, yearMonth, confirmed, update) {
  const source = billKinds[kind]?.collection;
  if (!source || !access.bills.includes(kind) || !access.views.includes('team')) {
    update({ error: true });
    return () => {};
  }
  let active = true, revision = 0, timer, unsubscribe;
  let details = [];
  const send = data => { if (active && auth.currentUser?.uid === access.uid) update(data); };
  const fail = () => send({ error: true });
  const lineCollection = 'accommodation_billing_line_items';
  const publish = (bills, lines) => send({ sums: billTotals(bills, lines, confirmed) });

  if (access.scoped) {
    async function read(name) {
      const { data } = await teamRead({ collection: name, filters: { yearMonth } });
      if (!Array.isArray(data?.rows) || data.rows.length > maxReports) throw Error();
      return data.rows.map(row => ({ id: row.id, data: row }));
    }
    async function refresh() {
      try {
        if (!active || auth.currentUser?.uid !== access.uid) return;
        const headers = billHeaders(await read(source), yearMonth);
        if (!active || auth.currentUser?.uid !== access.uid) return;
        publish(headers, kind === 'room' ? await read(lineCollection) : undefined);
        if (active) timer = setTimeout(refresh, 60000);
      } catch { fail(); }
    }
    refresh();
  } else {
    const listen = (name, filter, next) => onSnapshot(
      query(collection(db, name), filter, limit(maxReports + 1)), { includeMetadataChanges: true },
      snap => {
        if (!active) return;
        if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return next(null);
        if (snap.size > maxReports) return next(false);
        next(snap.docs.map(d => ({ id: d.id, data: d.data() })));
      }, () => next(false));
    unsubscribe = listen(source, where('yearMonth', '==', yearMonth), records => {
      const current = ++revision;
      details.forEach(stop => stop());
      details = [];
      if (!records) return records === null ? send(null) : fail();
      const headers = billHeaders(records, yearMonth);
      if (kind !== 'room' || !headers.length) return publish(headers);
      send(null);
      const groups = [];
      for (let i = 0; i < headers.length; i += 10) {
        const ids = headers.slice(i, i + 10).map(h => h.id);
        for (const field of ['billingDocumentId', 'billingDocument.id']) groups.push(where(field, 'in', ids));
      }
      const batches = groups.map(() => null);
      details = groups.map((filter, index) => listen(lineCollection, filter, lines => {
        if (revision !== current) return;
        batches[index] = lines;
        if (batches.includes(false)) return fail();
        if (batches.includes(null)) return send(null);
        const unique = new Map(batches.flat().map(row => [row.id, row]));
        publish(headers, [...unique.values()]);
      }));
    });
  }
  return () => {
    active = false;
    ++revision;
    clearTimeout(timer);
    unsubscribe?.();
    details.forEach(stop => stop());
  };
}
