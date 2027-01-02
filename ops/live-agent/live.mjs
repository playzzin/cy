import { initializeApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, browserPopupRedirectResolver, GoogleAuthProvider,
  signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth';
import { initializeFirestore, memoryLocalCache, doc, onSnapshot, collection, query, where, limit, documentId, orderBy } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getPositionMenuView, positionSiteKey } from '../../src/utils/linkedPositionMenus.ts';
import { hasActiveOfficeRole, isRestrictedTeamLeader } from '../../src/utils/teamWorkflowPolicy.ts';
import { account, allowedViews, allowedBills, billHeaders, billKinds, billTotals, projectReport, reportReadError, visiblePaths } from './reports.mjs';
import { ledgers, permitted } from './work/catalog.mjs';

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
  const candidate = response?.data?.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') throw Error('Gemini 응답이 길이 제한으로 중단되었습니다.');
  if (candidate?.finishReason !== 'STOP') throw Error('Gemini가 응답을 끝내지 못했습니다.');
  const parts = candidate.content?.parts;
  const answer = Array.isArray(parts) ? parts.filter(p=>p && !p.thought && typeof p.text==='string').map(p=>p.text).join('').trim() : '';
  if (!answer) throw Error('Gemini의 최종 응답이 비어 있습니다.');
  if (answer.length >= 1500) throw Error('Gemini 응답이 허용된 분류 길이를 넘었습니다.');
  // Accept only one complete JSON object, with or without a single code fence.
  // The caller still enforces its own schema, catalog and permission checks.
  const fenced = /^```json\s+([\s\S]*?)\s*```$/i.exec(answer);
  try {
    const result=JSON.parse(fenced ? fenced[1] : answer);
    if (result && typeof result==='object' && !Array.isArray(result)) return result;
  } catch { /* do not include the response in the error */ }
  throw Error('Gemini 응답이 올바른 JSON 형식이 아닙니다.');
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
      let views, bills, paths;
      try {
        // Some older position records have a menu but no display name.
        const own = menu[site];
        if (!own || own.disabled || own.isActive === false) return invalid();
        const items = typeof own.name === 'string' ? getPositionMenuView(menu, site) : own.menu;
        views = allowedViews(items);
        bills = allowedBills(items);
        paths = Array.from(visiblePaths(items), path => path.split('?')[0]).sort();
      } catch { return invalid(); }
      if (!views.length && !paths.some(path=>Object.values(ledgers).some(s=>s.collection && s.paths.includes(path)))) return invalid();
      if (['roles', 'additionalPositions'].some(k => profile[k] != null && !Array.isArray(profile[k]))) return invalid();
      // As in TeamWorkflowGate, a current office role takes precedence over
      // legacy worker labels. Choose once, before any report or billing read.
      const activePositions = positions.filter(p => p && !p.disabled && p.isActive !== false);
      const scoped = !hasActiveOfficeRole(profile, activePositions) && (
        isRestrictedTeamLeader(profile, activePositions) ||
        [role.name, profile.accountType, profile.role].some(v => /^(팀장|반장|작업자|일반|worker|foreman|team[_ -]?lead(er)?)$/i.test(v))
      );
      const teamId = profile.teamId || '';
      const workerIds = [...new Set([profile.workerId,profile.linkedWorkerId,...(Array.isArray(profile.linkedWorkerIds)?profile.linkedWorkerIds:[])].filter(x=>typeof x==='string'&&x))];
      update({ uid, title: role.name, views, scoped, bills, paths, teamId, workerIds,
        diagnostics:!scoped&&(site==='admin'||paths.includes('/admin/gemini-usage-logs')||paths.includes('/admin/menu-manager')),
        scope: JSON.stringify([uid, role.id, views, scoped, bills, paths, teamId, workerIds]) });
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

// One subscription per requested ledger. Clear the composite result whenever one source
// loses its authenticated snapshot. No cached or partial aggregate can be exported.
export function watchWorkSource(access, key, range, notify) {
  const source = ledgers[key];
  if (!permitted(access, key)) {
    notify({ error: '이 직책에서 조회할 수 없는 원장입니다.' });
    return () => {};
  }
  const { from, to } = range;
  const month = from.slice(0, 7);
  const valid = () => alive && auth.currentUser?.uid === access.uid && !document.hidden && navigator.onLine;
  let alive = true, unsubscribe, timer;
  const fail = e => {
    if (!valid()) return;
    const code = String(e?.code).split('/').pop();
    notify({ error: code === 'permission-denied' ? '이 계정의 원장 접근이 거절됐습니다.' :
      code === 'failed-precondition' ? '조회 인덱스 또는 원장 설정 확인이 필요합니다.' :
      code === 'unauthenticated' ? '본인 계정으로 다시 로그인해 주세요.' :
      code === 'limit' ? '2,500건을 초과해 합계를 보류했습니다. 범위를 좁혀 주세요.' :
      code === 'format' ? '응답 형식이 달라 집계를 중지했습니다.' :
      '원장에 연결할 수 없습니다. 잠시 후 다시 조회해 주세요.' });
  };
  const send = records => {
    if (!valid()) return;
    if (!Array.isArray(records) || records.some(x => !x || typeof x !== 'object')) return fail({code:'format'});
    if (records.length > maxReports) return fail({ code: 'limit' });
    const rows = records.filter(x => !x.practice && !x.deletedAt && !x.isDeleted && !['deleted','삭제'].includes(x.status));
    notify({ rows, at: Date.now() });
  };
  const release = () => { alive = false; clearTimeout(timer); unsubscribe?.(); };
  const between = field => [where(field, '>=', from), where(field, '<=', to)];
  function filters() {
    switch (source.filter) {
      case 'date': case 'transactionDate': return between(source.filter);
      case 'yearMonth': return [where('yearMonth','==',month)];
      case 'year': return [where('year','==',Number(month.slice(0,4)))];
      case 'permissionLog': return [where('category','==','PERMISSION'),
        where('timestamp','>=',new Date(from+'T00:00:00+09:00').toISOString()),
        where('timestamp','<',new Date(Date.parse(to+'T00:00:00+09:00')+86400000).toISOString()),orderBy('timestamp','desc')];
      case 'assignee': return [where('assignee','==',access.uid)];
      case 'requester': return [where('createdById','==',access.uid)];
      case 'memoOwner': return [where('userId','==',access.uid)];
      case 'mine': return [where('requesterUid','==',access.uid)];
      case 'caseOwner': return [where('createdByUid','==',access.uid)];
      case 'welfare': return [where('participantUserIds','array-contains',access.uid)];
      case 'recent': return [where('createdAt','>=',new Date(from+'T00:00:00+09:00')),
        where('createdAt','<',new Date(Date.parse(to+'T00:00:00+09:00')+86400000))];
      case 'settlement': {
        const prefix = 'team_settlement_' + month + '__';
        return [where(documentId(),'>=',prefix),where(documentId(),'<',prefix+'\uf8ff')];
      }
      case 'monthLog': return [where('yearMonth','==',month)];
      default: return [];
    }
  }
  async function refresh() {
    if (!valid()) return;
    try {
      if (source.filter === 'usage') {
        const list = httpsCallable(getFunctions(app, 'asia-northeast3'), 'listGeminiUsageLogs', {timeout:30000});
        const logs = [];
        let cursor;
        do {
          const {data} = await list({startDate:from, endDate:to, ...(cursor ? {cursor} : {})});
          if (!valid()) return;
          if (!Array.isArray(data?.logs)) return fail({code:'format'});
          logs.push(...data.logs);
          if (logs.length > maxReports) return fail({code:'limit'});
          if (data.nextCursor && !data.logs.length) return fail({code:'format'});
          cursor = data.nextCursor;
        } while (cursor);
        send(logs.filter(x=>x.actorUid === access.uid || x.actor?.uid === access.uid));
      } else {
        // The team service applies startDate to 'date' only. Material slips have
        // transactionDate, so narrow the authorized rows here, after the read.
        const args = source.filter === 'yearMonth' ? { yearMonth:month } :
          source.filter==='date' ? {startDate:from, endDate:to} : {};
        const response = await teamRead({collection:source.collection,filters:args});
        const rows=response?.data?.rows;
        send(source.filter==='transactionDate'&&Array.isArray(rows)?
          rows.filter(r=>r.transactionDate>=from && r.transactionDate<=to):rows);
      }
      if (valid()) timer = setTimeout(refresh,60000);
    } catch (e) { fail(e); }
  }
  if (!valid()) return release;
  if (source.filter === 'own') send((access.paths || []).map(path => ({path})));
  else if (['attachment','local','history'].includes(source.filter)) send([]);
  else if (access.scoped || source.filter === 'usage') refresh();
  else if (source.filter === 'menus') {
    unsubscribe = onSnapshot(doc(db,'settings','menus_v12'),{includeMetadataChanges:true},snap=>{
      if (!valid()) return;
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return notify(null);
      if (!snap.exists()) return fail({code:'format'});
      const menu=snap.data();
      try {
        const positions = menu.admin.positionConfig.filter(p=>p && !p.disabled && p.isActive!==false);
        send(positions.flatMap(p=>{
          const site=p.id==='full'?'admin':positionSiteKey(p.id);
          const conf=menu[site];
          if (!conf || conf.disabled || conf.isActive===false) return [];
          const paths=visiblePaths(typeof conf.name==='string'?getPositionMenuView(menu,site):conf.menu);
          return Array.from(paths,path=>({position:p.name, path:path.split('?')[0]}));
        }));
      } catch { fail({code:'format'}); }
    }, fail);
  } else {
    const events = source.filter === 'events';
    if (events && (!range.plan || typeof range.plan!=='string' || range.plan.includes('/'))) {
      fail({code:'format'}); return release;
    }
    const ref = events ? collection(db,source.collection,range.plan,'workflowEvents') : collection(db,source.collection);
    const target = query(ref,...filters(),limit(maxReports+1));
    unsubscribe = onSnapshot(target,{includeMetadataChanges:true},snap=>{
      if (!valid()) return;
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return notify(null);
      try {
        const rows = snap.docs.map(d=>{
          let value=d.data();
          if (source.filter==='settlement') {
            value=typeof value.data==='string'?JSON.parse(value.data):value.data;
            if (value?.yearMonth!==month || !value.teamId || d.id!=='team_settlement_'+month+'__'+value.teamId)
              throw Error('settlement');
          }
          return {...value,id:d.id,...(events ? {planId:range.plan} : {})};
        });
        send(rows);
      } catch { fail({code:'format'}); }
    },fail);
  }
  return release;
}
