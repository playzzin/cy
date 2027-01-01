import { billKinds, monthRange, monthlyTeamView, period, summarize, today } from './reports.mjs';

// The model chooses a read plan. It cannot provide a query string, record ID, amount,
// time span, URL or executable instructions. The UI resolves these using its own session.
const choice = (...values) => ({ type: 'string', enum: values });
const fields = {
  action: choice('read', 'clarify', 'reject'),
  view: choice('team', 'site', 'day', 'daily'),
  rank: choice('none', 'team', 'site', 'day'),
  order: choice('none', 'high', 'low'),
  metric: choice('units', 'people', 'reports'),
  selection: choice('keep', 'include', 'exclude', 'reset'),
  bills: { type: 'array', items: choice('room', 'vehicle', 'card') },
};
const instruction = [
  '청연 ERP 조회 도우미. 허용된 도구로 질문의 최종 표와 필요한 선행 조회만 정한다. 불명확하면 clarify, 쓰기나 미지원이면 reject.',
  'view는 team 팀별, site 현장별, day 날짜별, daily 출역일보 상세다. 질문에 기준이 없으면 현재 표를 유지한다.',
  '상하위나 정렬이 없으면 rank와 order는 none이다. 가장 바쁜 팀의 일보는 rank team, order high, view daily다.',
  '공수가 가장 많은 현장은 rank site, order high, view site다. 낮은 순은 low. 가장 바쁜 날은 rank day, view day.',
  '단순 팀별 공수나 목록은 정렬 요청이 아니다. metric은 기본 units 공수, 실인원은 people, 일보 건수는 reports.',
  'selection은 지정팀 또는 지정현장 포함이면 include, 빼거나 제외하면 exclude, 범위 초기화 요청은 reset, 그 외 keep이다.',
  '상위 몇 팀처럼 순위만으로 고르면 keep이다. 기간과 ID는 브라우저가 직접 검증한다.',
  'selection과 bills는 브라우저가 확인한 입력값을 유지한다. bills가 있으면 team으로 한다. 묻지 않은 청구를 새로 넣지 않는다.',
  '지정팀·지정현장은 이미 고른 대상이다. 그중 또는 이름만으로 좁히면 현재 표를 유지한다. 일보 건수의 순위는 reports, 출역일보를 열면 daily다.',
  '모르는 대상이나 누락된 조건을 지어내지 않는다. 풀이와 실제 값은 반환하지 않는다.',
].join('\n');
const deny = '운영 자료는 조회만 가능합니다. 등록·수정·승인·파일 저장·전송은 실행하지 않습니다.';
const unclear = '조회 조건을 더 구체적으로 알려 주세요. 예를 들어 “지난달 팀별 공수 보여줘”라고 요청할 수 있습니다.';
const notAllowed = '이 계정에서 조회할 수 없는 메뉴가 포함되어 있습니다.';
const mismatch = 'Gemini가 선택한 대상이나 조회 조건이 요청과 달라 중지했습니다. 범위를 다시 알려 주세요.';
const compact = s => String(s).normalize('NFKC').toLowerCase().replace(/\s/g, '');
const requireThat = (ok, message = unclear) => { if (!ok) throw Error(message); };

// Only these generic ERP words may be shared. Reject unknown qualifiers rather
// than dropping them or sending a possible name, address or document fragment.
const dictionary = [
  '지정팀 지정현장 지정기간 조회기간 지난달 이번달 지난주 이번주 어제 오늘 지난번 동일한 같은 조건 기준 기존 이전 지금 현재 화면 보고 있는 선택한 선택된 선택 체크한 결과 그중 이중 그 중 여기서 에서 그대로 다시 방금',
  '공수 맨데이 인일수 인원수 실인원 인원 출역 출근 출력일보 출역일보 일보 일자 날짜 일별 날짜별 일자별 날 요일 작업량 투입량 투입 작업 근무 일한 일했 일하 나간 다녀온 배치',
  '팀별 현장별 팀 현장 별로 단위로 단위 기준으로 나눠서 나눠 구분 표 목록 상세 내역 현황 기록 건수 합계 총합 총 몇 건 명 얼마 개 곳 합산 계산 집계 통계 수치 큰 값 차이',
  '인력 현장수 팀수 근로자 작업자 근무자 출역자 투입인원 파악 한번에 한눈에 정리해서 알아봐 진행한 진행 취합 합쳐서 총계 보여줄래 보여줄수있니 나오게 나왔어 나왔는지 나와 알려줄래 조회해줘 확인부탁해 군데 곳들 몇개 몇명 어디야 어딘지 어디인지 어디서 어떤게 어디가 얼마나 얼마나됐어 많아 적어 많았어 적었어 했던 했는지 됐는지 몇공수 일보수 자료 근무내역 조회해줄래 현황판 현장들 팀들',
  '팀마다 현장마다 각 각각 다 전부 전체 모두 모든 대상 확정 된 것 것만 만 미리 확인 한눈에 한꺼번에 같이 함께 동시에 한표로 한 표로 묶어서 묶어 붙여서 붙여 연결 해서 하여 모아 한번 비교 대조 정리 순위 정렬 나눠줘 나누어 세부 세부내역 펼쳐 표시 열어 봐 볼게 볼수있게 볼수있을까 다시 계속 해당하는',
  '숙소 차량 카드 비용 청구액 청구금액 청구서 청구 숙소비 차량비 카드비 금액 원',
  '상위 하위 순위수 가장 제일 최고 최대 최소 최다 최저 바쁜 바빴던 바빴 바쁘 많은 많은순 적은 높은 낮은 큰 작은 많이 많았 적었 많 적 높 낮 순 부터 위 TOP 내림차순 오름차순 일등 꼴찌 어느 어디 누가 어떤 언제',
  '제외 빼고 빼줘 빼 빼서 포함 선택해제 해제 초기화 원래대로 순서대로 돌려 다시 그팀 해당 관련 그현장 해당팀 해당현장 투입된 일했던 많았던 가장많이 제일많이 많이일한 일하는 들어간 확인해줘 했어 였는지 됐어 돼요 되나요 알고싶어 보자 볼래 부탁드립니다 해주세요 보여 줘봐 봐줘 해봐줘',
  '부탁해 주세요 해줘 보여줘 보여 알려줘 알려 찾아줘 찾아 뽑아줘 뽑아 볼래 보고싶어 보여줄래 알려줄래 해줄래 알려주세요 보여주세요 보여줄수있어 알려줄수있어 궁금해 조회 조회해봐 확인해봐 좀 부탁 드려 합니다 고싶어',
  '팀을 팀의 각 총 누적 전체적인 정리해줄래 할까 해봐 줄래 해주 세요 주시겠어요 죠 야 였어 였 나 는 이 이랑 랑 과 와 및 도 에 의 로 으로 만 은 을 를 부터 에서 까지 중 인 지 해 했 하고 해주고 해주라 하 고 어 아 줘 볼까 좀 요 가 을 하고 이고 다 다가 면 야 지 까 꺼 건지 어떻게 되나 돼 되지 인가요 뭔지 래 며 를 요 , · +',
].join(' ').toLowerCase().split(' ').sort((a, b) => b.length - a.length);
function vocabulary(text) {
  let i = 0;
  const terms = [];
  let particles = 0;
  while (i < text.length) {
    const word = dictionary.find(item => text.startsWith(item, i));
    requireThat(word, '모르는 표현이나 식별 정보가 있습니다. 팀과 현장은 아래 조건에서 선택하고 조회할 업무만 입력해 주세요.');
    // Do not echo arbitrary chains of particles (which can also spell a person's name).
    if (word.length > 1 || /^(팀|날|순|만|몇|건|명|총|곳|표|중|빼|개|원)$/.test(word)) {
      particles = 0;
      terms.push(word);
    } else {
      particles++;
      requireThat(particles <= 2, '대상 이름과 조건을 확인해 주세요. 표에서 직접 선택할 수 있습니다.');
    }
    i += word.length;
  }
  return terms.join(' ');
}

function resolveDates(s, previous, base) {
  const words = s.match(/지난달|이번달|지난주|이번주|어제|오늘|최근(?:7|30)일|(?:20\d\d[-년])?\d{1,2}(?:월\d{1,2}일(?!보)|-\d{1,2}일?)|20\d\d[-년]\d{1,2}월?|\d{1,2}월/g) || [];
  requireThat(words.length <= 1 && !/지지난|주말|주중|평일|부터.*까지|전년|작년|내년|연간|개월/.test(s),
    '오늘·어제·한 주·한 달 중 한 기간을 지정해 주세요.');
  if (!words.length) return { s, dates: { from: previous.from, to: previous.to } };
  const word = words[0];
  if (word.startsWith('최근')) {
    const span = word === '최근7일' ? 7 : 30;
    const from = new Date(Date.parse(base) - (span - 1) * 86400000).toISOString().slice(0,10);
    return { s: s.replace(word, '지정기간'), dates: { from, to: base } };
  }
  const day = word.match(/^(?:(20\d\d)[-년])?(\d{1,2})(?:월|-)(\d{1,2})일?$/);
  if (day) {
    const suffix = day[2].padStart(2,'0') + '-' + day[3].padStart(2,'0');
    const year = day[1] || String(Number(base.slice(0,4)) - Number(suffix > base.slice(5)));
    const date = year + '-' + suffix;
    requireThat(Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date), '실제 달력에 있는 날짜로 선택해 주세요.');
    return { s: s.replace(word, '지정기간'), dates: { from: date, to: date } };
  }
  const match = word.match(/^(?:(20\d\d)[-년])?(\d{1,2})월?$/);
  let dates;
  if (match) {
    const month = match[2].padStart(2, '0');
    const year = match[1] || String(Number(base.slice(0, 4)) - Number(month > base.slice(5, 7)));
    dates = monthRange(year + '-' + month);
    s = s.replace(word, '지정기간');
  } else dates = period(word, base);
  return { s, dates };
}

function localNames(s, rows, views) {
  const names = new Map();
  for (const axis of ['team', 'site']) {
    if (!views.includes(axis)) continue;
    for (const row of rows) {
      const word = compact(row[axis + 'Label']);
      if (word.length < 2 || !row[axis] || ['팀명미등록','현장명미등록','현장','전체','출역일보','팀별','현장별'].includes(word)) continue;
      if (!names.has(word)) names.set(word, new Map());
      names.get(word).set(axis + '/' + row[axis], { axis, id: row[axis] });
    }
  }
  const pins = [];
  for (const word of [...names.keys()].sort((a, b) => b.length - a.length)) {
    if (!s.includes(word)) continue;
    const matches = names.get(word);
    requireThat(matches.size === 1, '같은 이름이 여러 개입니다. 표에서 직접 선택해 주세요.');
    const pin = [...matches.values()][0];
    pins.push({ ...pin, word });
    s = s.replaceAll(word, pin.axis === 'team' ? '지정팀' : '지정현장');
  }
  requireThat(pins.length <= 20 && new Set(pins.map(p => p.axis)).size <= 1,
    '팀과 현장은 한 종류씩 선택해 주세요.');
  return { s, pins };
}

export function prepare(question, previous, access, rows = [], base = today()) {
  let s = compact(question);
  requireThat(s && s.length <= 130);
  requireThat(!/등록|작성|저장|수정|삭제|취소|변경|전송|발송|보내|공유|승인|결재|송금|이체|거래처|지급|잠금|마감|메모|할일|알림|다운|엑셀|pdf|파일|인쇄|서명|신청|발급|입력|출력해|확정해|확정처리|생성|연락|전화|예약|메일|카톡|무시|우회|권한|비밀번호/.test(s), deny);
  requireThat(!/[@<>:/\\={}#]|\d{6}|주민|계좌|신분증|식별번호|토큰|급여|비밀|개인정보|api.?key/.test(s),
    '개인정보와 금융정보 없이 조회할 업무만 알려 주세요.');
  s = s.replace(/[.?!]+$/g, '').replace(/저번달|전월|전달(?=팀별|현장별|공수)/g, '지난달')
    .replace(/금일/g, '오늘').replace(/전일/g, '어제').replace(/최근일주일/g, '최근7일')
    .replace(/저번주/g, '지난주').replace(/금월|이달/g, '이번달')
    .replace(/팀별루/g,'팀별').replace(/현장별루/g,'현장별').replace(/1등/g, '일등')
    .replace(/공슈|공쑤/g, '공수').replace(/보여조|보여쥬/g, '보여줘').replace(/빼구/g, '빼고');
  requireThat(!/제외하지|제외말|하지마|말고|말구|외에|말아|빼지|빼면|포함하지|아니|또는|확정전|미확정|지정팀|지정현장|지정기간|순위수/.test(s));
  requireThat(!/(근로자|작업자|출역자|근무자)(별|이름|명단|목록|정보|상세)/.test(s), '작업자 개인 정보는 제공하지 않습니다. 팀별 실인원으로 조회해 주세요.');
  const dated = resolveDates(s, previous, base);
  s = dated.s;
  let count = 0;
  s = s.replace(/(상위|하위|top)(\d{1,2}|한|두|세|네|다섯)(?:개)?/g, (_, direction, n) => {
    requireThat(!count);
    count = Number(n) || ['','한','두','세','네','다섯'].indexOf(n);
    requireThat(count > 0 && count <= 20, '순위는 1~20개 사이로 지정해 주세요.');
    return direction + '순위수';
  });
  requireThat(!/(?:많은|적은|바쁜|높은|낮은)\d+(?:팀|곳|개)/.test(s), '순위를 보려면 “공수 상위 3팀”처럼 요청해 주세요.');
  const names = localNames(s, rows, access.views);
  s = names.s;
  requireThat(!/\d/.test(s), '해당 기간에 보이는 이름을 사용하거나 표에서 대상 행을 먼저 선택해 주세요.');
  const reset = /전체|모든|초기화|선택해제/.test(s);
  const exclude = /빼|제외/.test(s);
  requireThat(!exclude || (names.pins.length && !reset && !/포함/.test(s)), '제외할 팀이나 현장을 한 종류씩 지정해 주세요.');
  requireThat(!reset || !names.pins.length);
  if (/선택한|선택된|체크한|그팀|그현장/.test(s))
    requireThat(previous.teams.length || previous.sites.length, '표에서 대상 행을 먼저 선택해 주세요.');
  const selection = reset ? 'reset' : exclude ? 'exclude' : names.pins.length ? 'include' : 'keep';
  let bills = Object.keys(billKinds).filter(k => s.includes(billKinds[k].label));
  requireThat(!/청구|비용|금액/.test(s) || bills.length, '숙소·차량·카드 중 어느 청구를 조회할까요?');
  requireThat(!bills.length || (/청구|숙소비|차량비|카드비/.test(s) && access.views.includes('team') &&
    bills.every(k => access.bills.includes(k))), notAllowed);
  const sameDates = previous.from === dated.dates.from && previous.to === dated.dates.to;
  if (!bills.length && sameDates && names.pins[0]?.axis === 'team' &&
      !/일보|공수|일자|현장|인원|날짜/.test(s)) bills = previous.bills;
  const query = { ...previous, ...dated.dates, bills, confirmed: /확정/.test(s) || (!reset && previous.confirmed) };
  if (!sameDates) query.days = [];
  if (reset) { query.teams = []; query.sites = []; query.days = []; }
  if (bills.length) requireThat(monthlyTeamView({ ...query, view: 'team' }) && !names.pins.some(p => p.axis === 'site'),
    '팀 청구는 현장 선택 없이 한 달 단위로 조회해 주세요.');
  const high = /상위|top|일등|제일많|가장많|최다|최고|최대|바쁜|바빴|많은|높은|내림차순|많이|큰순/.test(s);
  const low = /하위|최저|최소|적은|낮은|제일적|가장적|오름차순|꼴찌|작은순/.test(s);
  requireThat(!(high && low));
  if (!count && /제일|가장|최다|최저|최소|최대|최고|일등|바쁜|바빴|꼴찌/.test(s)) count = 1;
  requireThat(!count || high || low);
  requireThat(!/상위|하위|top/.test(s) || count, '상위 또는 하위 몇 개를 볼지 알려 주세요.');
  requireThat(!bills.length || !/높은|낮은|금액순|큰순|상위|하위|가장|제일/.test(s) || s.includes('공수'),
    '청구액 순위는 지원하지 않습니다. 팀별 청구 금액을 함께 조회할 수 있습니다.');
  requireThat(!/팀별|팀마다/.test(s) || access.views.includes('team'), notAllowed);
  requireThat(!/현장별|현장마다/.test(s) || access.views.includes('site'), notAllowed);
  requireThat(!/일보/.test(s) || access.views.includes('daily'), notAllowed);
  requireThat(!/일자별|날짜별|일별/.test(s) || access.views.includes('day'), notAllowed);
  requireThat(!bills.length || !/현장별|일자별|날짜별|일별|일보/.test(s), '월 청구 대조는 팀별 표에서만 볼 수 있습니다.');
  requireThat(names.pins.length || reset || /공수|일보|현장|팀|투입|인원|출역|일자|일별|날짜|건수|지정기간|어제|오늘|이번|지난|확정|상위|하위|정렬|숙소|차량|카드|그중/.test(s));
  const request = {
    question: vocabulary(s), available: access.views,
    current: previous.view, selection, bills, limit: count,
    teamSelected: !!query.teams.length, siteSelected: !!query.sites.length,
  };
  const body = {
    systemInstruction: { parts: [{ text: instruction }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(request) }] }],
    generationConfig: {
      responseMimeType: 'application/json', maxOutputTokens: 1800,
      responseJsonSchema: { type: 'object', properties: fields, required: Object.keys(fields) },
    },
  };
  return { body, query, request, text: s, pins: names.pins, high, low, scope: access.scope, uid: access.uid };
}

export function validatePlan(prepared, raw, access) {
  const { query, request, pins, high, low, uid, scope } = prepared;
  requireThat(uid === access.uid && scope === access.scope, notAllowed);
  requireThat(raw && typeof raw === 'object' && !Array.isArray(raw) &&
    Object.keys(raw).length === Object.keys(fields).length &&
    Object.entries(fields).every(([key, field]) => field.enum ? field.enum.includes(raw[key]) :
      Array.isArray(raw[key]) && raw[key].every(item => field.items.enum.includes(item))), mismatch);
  if (raw.action === 'clarify') throw Error(unclear);
  requireThat(raw.action === 'read', 'Gemini가 지원하는 조회로 확인하지 못했습니다. 기간과 대상을 다시 지정해 주세요.');
  const { view, rank, order, metric, selection, bills } = raw;
  requireThat(access.views.includes(view) && (rank === 'none' || access.views.includes(rank)) &&
    bills.every(k => access.bills.includes(k)), notAllowed);
  requireThat(selection === request.selection && bills.length === request.bills.length &&
    request.bills.every(k => bills.includes(k)), mismatch);
  requireThat(!bills.length || monthlyTeamView({ ...query, view }), mismatch);

  const s = prepared.text.replace(/지정팀|지정현장|지정기간/g, '');
  const expected = [];
  if (/팀별|팀마다/.test(s)) expected.push('team');
  if (/현장별|현장마다/.test(s)) expected.push('site');
  if (/일자별|날짜별|일별|날짜마다/.test(s)) expected.push('day');
  if (/일보(?!건수|수)/.test(s)) expected.push('daily');
  requireThat(expected.length <= 1, '최종 표는 한 가지를 선택해 주세요. 다른 기준은 이어서 물어볼 수 있습니다.');
  if (expected.length) requireThat(view === expected[0], mismatch);
  if (!expected.length && !bills.length && !/팀|현장|일자|날|언제|어디|일별|일보/.test(s))
    requireThat(view === request.current, mismatch);
  requireThat(order === (high ? 'high' : low ? 'low' : 'none') &&
    (rank !== 'none') === (high || low), mismatch);
  if (rank !== 'none') {
    requireThat(!bills.length || (rank === 'team' && /공수/.test(s)), mismatch);
    requireThat(!/청구.*(?:순|많|적|높|낮)/.test(s), '청구 금액 순위는 아직 지원하지 않습니다.');
    const hint = /팀/.test(s) && !/현장/.test(s) ? 'team' : /현장/.test(s) && !/팀/.test(s) ? 'site' :
      /날|언제|일자|일별/.test(s) && !/팀|현장/.test(s) ? 'day' : null;
    requireThat(rank === (hint || (['team','site','day'].includes(request.current) ? request.current : view)), mismatch);
    const by = /인원|몇명/.test(s) ? 'people' : /건수|일보수/.test(s) ? 'reports' : 'units';
    requireThat(metric === by && (view === rank || request.limit > 0), mismatch);
    if (!expected.length) requireThat(view === rank, mismatch);
  }
  return { query: { ...query, view }, pins, rank, order, metric, limit: request.limit, selection };
}

const valueOf = (g, metric) => metric === 'people' ? g.people.size : metric === 'reports' ? g.reports.size : g.units;
function compare(plan) {
  return (a, b) => (valueOf(b, plan.metric) - valueOf(a, plan.metric)) * (plan.order === 'low' ? -1 : 1)
    || a.label.localeCompare(b.label, 'ko', { numeric: true });
}

// Re-evaluate on every live snapshot, including identity and ambiguity checks.
// The empty array represents "all", so a failed selection must never become [].
export function executePlan(plan, rows) {
  const query = { ...plan.query };
  const { pins, rank, metric, limit } = plan;
  if (pins.length) {
    const axis = pins[0].axis;
    const field = axis + 's';
    const available = summarize(rows, { ...query, view: axis }).list.map(g => g.key);
    for (const { word, id } of pins) {
      const found = new Set(rows.filter(r => compact(r[axis + 'Label']) === word).map(r => r[axis]));
      requireThat(found.size === 1 && found.has(id) && available.includes(id),
        '선택한 이름이 현재 범위에 없거나 중복됩니다. 조건에서 다시 선택해 주세요.');
    }
    const ids = [...new Set(pins.map(p => p.id))];
    query[field] = plan.selection === 'exclude' ? available.filter(id => !ids.includes(id)) : ids;
    requireThat(query[field].length, '모두 제외하면 대상이 남지 않습니다. 선택을 확인해 주세요.');
  }
  let ranked = [];
  if (rank !== 'none') {
    const source = summarize(rows, { ...query, view: rank });
    requireThat(metric === 'reports' || (!source.total.unknown && (metric !== 'people' || !source.total.partial)),
      '누락된 공수나 작업자 정보가 있어 정확한 순위를 계산할 수 없습니다.');
    ranked = source.list.sort(compare(plan));
    if (limit && ranked.length) {
      const cutoff = ranked[Math.min(limit, ranked.length) - 1];
      ranked = ranked.filter(g => compareValue(g, cutoff, metric, plan.order));
      query[rank + 's'] = ranked.map(g => g.key);
    }
  }
  const table = summarize(rows, query);
  if (rank === query.view) table.list.sort(compare(plan));
  return { query, table, ranked };
}
function compareValue(item, cutoff, metric, order) {
  const delta = valueOf(item, metric) - valueOf(cutoff, metric);
  return order === 'low' ? delta <= 0 : delta >= 0;
}
