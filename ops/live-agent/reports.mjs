export const labels = { team: '팀별 공수', site: '현장별 공수', day: '일자별 공수', daily: '출역일보' };

// Never render raw SDK messages (document paths, server details, etc.).
export function reportReadError(code, scoped) {
  switch (String(code).split('/').pop()) {
    case 'permission-denied':
      return scoped
        ? '소속 일보 조회가 거절되었습니다. ERP에서 소속 팀과 작업자 연결, 일보 조회 권한을 확인해 주세요.'
        : '현재 직책으로 운영 일보 조회가 거절되었습니다. ERP에서 일보 조회 권한을 확인해 주세요.';
    case 'unauthenticated':
      return '로그인 상태를 확인할 수 없습니다. 로그아웃한 뒤 ERP 계정으로 다시 로그인해 주세요.';
    case 'failed-precondition':
      return scoped ? '소속 일보를 조회할 수 없습니다. 연결된 작업자의 소속 팀을 확인해 주세요.'
        : '운영 일보 조회 설정을 확인해야 합니다. ERP 관리자에게 문의해 주세요.';
    case 'deadline-exceeded':
    case 'unavailable':
      return '운영 일보 서버에 연결할 수 없습니다. 인터넷 연결을 확인하고 새로고침해 주세요.';
    case 'resource-exhausted':
      return '운영 일보 조회 한도에 도달했습니다. 잠시 후 새로고침해 주세요.';
    default:
      return '운영 일보를 불러오지 못했습니다. 새로고침 후에도 계속되면 ERP 관리자에게 문의해 주세요.';
  }
}

const dayMs = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0, 10);
export const today = () => iso(Date.now() + 9 * 3600000);
export function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error('조회할 월을 선택해 주세요.');
  const from = month + '-01';
  const end = new Date(from);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { from, to: iso(+end - dayMs) };
}
export function period(word, base = today()) {
  const ms = Date.parse(base);
  if (word === '오늘' || word === '어제') {
    const date = iso(ms - (word === '어제' ? dayMs : 0));
    return { from: date, to: date };
  }
  if (word.endsWith('주')) {
    const monday = ms - ((new Date(ms).getUTCDay() + 6) % 7 + (word === '지난주' ? 7 : 0)) * dayMs;
    return { from: iso(monday), to: iso(monday + 6 * dayMs) };
  }
  const month = base.slice(0, 7);
  return monthRange(word === '지난달' ? iso(Date.parse(month + '-01') - dayMs).slice(0, 7) : month);
}

const hidden = item => !item || item.disabled || item.hidden || item.hide || item.isActive === false || item.roles?.length;
const dailyPaths = new Set(['/reports/daily', '/reports/daily-v2', '/reports/daily?tab=list',
  '/reports/daily?tab=list-v2', '/reports/daily?tab=lookup', '/office/daily-review',
  '/manpower/site-daily-report', '/manpower/team-worker-daily-report']);
const norm = v => String(v || '').trim().toLowerCase().replace(/^pos_/, '');
export function account(profile, positions) {
  if (!profile || profile.status !== 'active' || profile.disabled || profile.deletedAt || profile.retiredAt ||
      profile.resignedAt || profile.isActive === false || !Array.isArray(positions)) return null;
  const key = norm(profile.position || profile.role);
  if (!key) return null;
  const ids = positions.filter(p => p && norm(p.id) === key);
  const matches = ids.length ? ids : positions.filter(p => p && norm(p.name) === key);
  if (matches.length !== 1 || !matches[0].id || matches[0].disabled || matches[0].isActive === false) return null;
  return matches[0];
}
export function visiblePaths(menu) {
  const paths = new Set();
  function read(entries) {
    if (!Array.isArray(entries)) return;
    for (const item of entries) {
      if (typeof item !== 'object' || hidden(item)) continue;
      if (item.path) paths.add(item.path);
      read(item.sub);
    }
  }
  read(menu);
  return paths;
}
export function allowedViews(menu) {
  const paths = visiblePaths(menu);
  if ([...paths].some(path => dailyPaths.has(path))) return Object.keys(labels);
  return [paths.has('/reports/team-personnel-status') && 'team', paths.has('/reports/statistics') && 'site'].filter(Boolean);
}
export const billKinds = {
  room: { label: '숙소', path: '/support/accommodation', collection: 'accommodation_billing_documents' },
  vehicle: { label: '차량', path: '/support/vehicles', collection: 'vehicle_billing_documents' },
  card: { label: '카드', path: '/support/cards', collection: 'cardBillings' },
};
export function allowedBills(menu) {
  const paths = visiblePaths(menu);
  return Object.keys(billKinds).filter(key => paths.has(billKinds[key].path));
}

const inactive = value => !value || value.deletedAt || value.isDeleted || value.cancelledAt ||
  ['deleted', 'canceled', 'cancelled', 'rejected', '삭제', '취소', '반려'].includes(norm(value.status));
const clean = value => typeof value === 'string' ? value.trim() : '';
const amount = n => ((typeof n === 'string' && /^\d+(?:\.\d+)?$/.test(n.trim())) || typeof n === 'number') &&
  Number.isFinite(Number(n)) && Number(n) >= 0 ? Math.round(Number(n) * 10000) : null;

// Keep only the fields required by the view. No names of workers, wages, contacts or document text.
export function projectReport(id, report, dates) {
  if (inactive(report) || report.practice || !/^\d{4}-\d\d-\d\d$/.test(report.date) ||
      report.date < dates.from || report.date > dates.to) return null;
  const date = report.date;
  const confirmed = ['confirmed', '확정'].includes(norm(report.status));
  const site = clean(report.siteId) || 'site?' + id;
  const siteLabel = clean(report.siteName) || '현장명 미등록';
  const workers = Array.isArray(report.workers) ? report.workers : [];
  const rows = [];
  for (const worker of workers) {
    if (inactive(worker)) continue;
    const team = clean(worker.teamId) || clean(worker.workerTeamId) || clean(report.teamId) || 'team?' + id;
    const teamLabel = clean(worker.teamName) ||
      (team === report.teamId ? clean(report.teamName) : '') ||
      (team === worker.workerTeamId ? clean(worker.workerTeamName) : '') || '팀명 미등록';
    const units = amount(worker.manDay);
    rows.push({ id, date, site, siteLabel, team, teamLabel, units, confirmed, person: clean(worker.workerId) });
  }
  // No invented worker count when a legacy report has only a recorded total.
  if (!workers.length) rows.push({ id, date, site, siteLabel, team: clean(report.teamId) || 'team?' + id,
    teamLabel: clean(report.teamName) || '팀명 미등록', units: amount(report.totalManDay), confirmed, person: '' });
  return rows;
}

export function uniqueLabels(rows, key) {
  const labels = new Map();
  const names = new Map();
  for (const r of rows) {
    const id = r[key], label = r[key + 'Label'];
    if (!labels.has(id)) labels.set(id, label);
  }
  for (const [id, label] of labels) {
    if (!names.has(label)) names.set(label, []);
    names.get(label).push(id);
  }
  for (const [name, ids] of names) {
    if (ids.length > 1) ids.sort().forEach((id, i) => labels.set(id, name + ' · ' + (i + 1)));
  }
  return labels;
}

export function summarize(rows, query) {
  const { view, teams, sites, confirmed } = query;
  const teamNames = uniqueLabels(rows, 'team'), siteNames = uniqueLabels(rows, 'site');
  const empty = () => ({ reports: new Set(), people: new Set(), units: 0, unknown: 0, unconfirmed: new Set(), partial: false });
  function add(group, r) {
    group.reports.add(r.id);
    if (!r.confirmed) group.unconfirmed.add(r.id);
    if (r.units == null) group.unknown++;
    else group.units += r.units;
    if (r.person && r.units > 0) group.people.add(r.person);
    else if (!r.person && r.units !== 0) group.partial = true;
  }
  const total = empty(), groups = new Map();
  for (const r of rows) {
    if ((confirmed && !r.confirmed) || (query.days?.length && !query.days.includes(r.date)) || (teams.length && !teams.includes(r.team)) ||
        (sites.length && !sites.includes(r.site))) continue;
    const key = view === 'daily' ? JSON.stringify([r.id, r.team]) : view === 'day' ? r.date : r[view];
    const label = view === 'team' ? teamNames.get(r.team) : view === 'site' ? siteNames.get(r.site) : r.date;
    if (!groups.has(key)) groups.set(key, { ...empty(), key, label, detail: view === 'daily'
      ? siteNames.get(r.site) + ' · ' + teamNames.get(r.team) : '' });
    add(groups.get(key), r);
    add(total, r);
  }
  const list = [...groups.values()].sort((a, b) => {
    if (view === 'day' || view === 'daily') return b.label.localeCompare(a.label);
    return b.units - a.units || a.label.localeCompare(b.label, 'ko', { numeric: true });
  });
  return { total, list, teamNames, siteNames };
}

export const initial = (view, base) => ({ ...period('지난달', base), view, confirmed: false, teams: [], sites: [], bills: [] });

export function monthlyTeamView(q) {
  return q.view === 'team' && !q.sites.length && !q.days?.length && q.from.endsWith('-01') && q.to === monthRange(q.from.slice(0, 7)).to;
}

// Only match the immutable team ID. Two similarly named teams must never share amounts.
export function billHeaders(records, month) {
  const headers = [];
  for (const { id, data: b } of records) {
    if (inactive(b) || b.practice || b.yearMonth !== month ||
        !['team', 'team_leader'].includes(b.issuedToType)) continue;
    const status = norm(b.status);
    const team = clean(b.teamId) || clean(b.team?.id) || clean(b.assignedTeamId);
    const known = team && (!b.team?.id || b.team.id === team) && ['draft', 'confirmed'].includes(status);
    headers.push({ id, team, confirmed: status === 'confirmed', valid: Boolean(known), value: b.totalAmount });
  }
  return headers;
}
export function billTotals(headers, lines, confirmed) {
  const result = new Map();
  const relevant = headers.filter(h => !confirmed || h.confirmed);
  const details = new Map();
  for (const { data: item } of lines || []) {
    if (inactive(item) || item.cancelled) continue;
    const id = clean(item.billingDocumentId) || clean(item.billingDocument?.id);
    if (!details.has(id)) details.set(id, []);
    details.get(id).push(item.billingDocument?.id && item.billingDocument.id !== id ? null : item.amount);
  }
  for (const h of relevant) {
    const row = result.get(h.team) || { amount: 0, count: 0, drafts: 0, unknown: false };
    const values = lines ? details.get(h.id) : [h.value];
    if (!h.valid || !values?.length || !values.every(Number.isSafeInteger)) row.unknown = true;
    else for (const value of values) {
      row.amount += value;
      if (!Number.isSafeInteger(row.amount)) row.unknown = true;
    }
    row.count++;
    if (!h.confirmed) row.drafts++;
    result.set(h.team, row);
  }
  return result;
}

// A small, local, read-only command set. Reject unparsed qualifiers, especially names and exclusions.
export function interpret(text, previous, views, rows, base = today(), permissions = []) {
  let s = text.normalize('NFKC').trim().toLowerCase().replace(/[\s?.!]+/g, '').replace(/저번/g, '지난');
  if (/저장|삭제|등록|승인|보내|전송|엑셀|pdf|메일|메모|수정|변경|출력해|다운로드|발급|서명|카톡|입력|취소/.test(s))
    throw Error('운영 자료는 화면에서 조회만 할 수 있습니다.');
  const query = { ...previous };
  const kinds = Object.keys(billKinds).filter(key => s.includes(billKinds[key].label));
  if (kinds.length) {
    if (!views.includes('team') || kinds.some(key => !permissions.includes(key)))
      throw Error('요청한 팀별 공수와 청구 메뉴의 조회 권한을 확인해 주세요.');
    if (!/청구/.test(s)) throw Error('조회하려는 청구 항목을 알려주세요.');
    query.view = 'team';
    query.bills = kinds;
    s = s.replace(/(?:공수와|공수랑)/g, '공수').replace(/(?:숙소|차량|카드)(?:와|과|·|,)?/g, '')
      .replace(/청구(?:액|금액|내역|서)?(?:을|를|도)?/g, '').replace(/한표로|비교|대조|정리/g, '');
  }
  const periods = s.match(/지지난달|지난달|이번달|이달|지난주|이번주|오늘|어제|\d{4}[-년]\d{1,2}월?/g) || [];
  if (periods.length > 1 || periods[0] === '지지난달') throw Error('조회 기간을 한 가지로 지정해 주세요.');
  if (periods.length) {
    const word = periods[0];
    s = s.replace(word, '');
    const digits = word.match(/^(\d{4})[-년](\d{1,2})월?$/);
    Object.assign(query, digits ? monthRange(digits[1] + '-' + digits[2].padStart(2, '0')) : period(word, base));
  }
  const axes = [...s.matchAll(/팀별|현장별|일자별|날짜별|일별|출역일보|출력일보|일보목록|일보/g)];
  if (axes.length > 1) throw Error('팀별, 현장별, 일자별, 일보 중 하나를 선택해 주세요.');
  if (axes.length) {
    const axis = axes[0][0];
    query.view = axis === '팀별' ? 'team' : axis === '현장별' ? 'site' : axis.includes('별') ? 'day' : 'daily';
    s = s.replace(axis, '');
  }
  if (!views.includes(query.view)) throw Error('해당 조회 메뉴 권한을 확인해 주세요.');
  if (s.includes('확정')) { query.confirmed = true; s = s.replace(/확정된|확정만|확정/, ''); }
  if (/전체|모든/.test(s)) {
    query.teams = []; query.sites = []; if (query.days) query.days = [];
    if (s.includes('전체')) query.confirmed = false;
    s = s.replace(/전체|모든/g, '');
  }
  const subject = /공수|인원|실인원|건수|출역|현황/.test(s);
  s = s.replace(/(공수|실인원|건수)만(?=보여|조회|알려|$)/, '$1');
  s = s.replace(/^(그중에서|그중|이중|같은조건으로)/, '')
    .replace(/(?:의|으로)?(?:공수|실인원|인원|건수|출역|현황|합계|합산|목록|조회|통계|내역|기록|총)/g, '')
    .replace(/(?:을|를|은|는|으로)?(?:보여주세요|보여줘|알려주세요|알려줘|해줘|해봐|계산해줘|볼래|부탁해)?$/, '');
  let narrowed = false;
  if (s && /만$|제외|빼고$|빼줘$/.test(s)) {
    const match = s.match(/^(.+?)(?:은|는|을|를)?(만|제외|제외하고|제외해줘|빼고|빼줘)$/);
    if (!match || !rows.length || query.from !== previous.from || query.to !== previous.to)
      throw Error('해당 기간을 먼저 조회한 다음 표에서 대상 행을 선택해 주세요.');
    const [, names, op] = match;
    const wanted = names.split(/이랑|와|과|,/);
    const axis = previous.view === 'site' ? 'site' : 'team';
    const field = axis + 's';
    const ids = wanted.map(name => {
      const found = new Set(rows.filter(r => r[axis + 'Label'].toLowerCase().replace(/\s/g, '') === name).map(r => r[axis]));
      if (found.size !== 1) throw Error('이름이 없거나 중복됩니다. 표에서 행을 직접 선택해 주세요.');
      return [...found][0];
    });
    const allowed = previous[field].length ? previous[field] : [...new Set(rows.map(r => r[axis]))];
    if (!ids.every(id => allowed.includes(id))) throw Error('현재 범위 밖의 항목입니다. 먼저 선택을 해제해 주세요.');
    query[field] = op === '만' ? ids : allowed.filter(id => !ids.includes(id));
    if (!query[field].length) throw Error('선택할 항목이 남지 않습니다.');
    narrowed = true;
    s = '';
  }
  if (query.from !== previous.from || query.to !== previous.to) delete query.days;
  if (kinds.length && !monthlyTeamView(query)) throw Error('청구액은 현장 선택을 해제하고 한 달 단위로 조회해 주세요.');
  if (!monthlyTeamView(query)) query.bills = [];
  if (s || (!periods.length && !axes.length && !narrowed && !subject && !kinds.length))
    throw Error('기간과 조회 기준을 확인해 주세요. 예를 들어 “지난달 팀별 공수 보여줘”라고 입력할 수 있습니다.');
  return query;
}
