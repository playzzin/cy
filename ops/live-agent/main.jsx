import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, ArrowUp, ArrowUpRight, CalendarDays, ChartNoAxesColumn, Check,
  ChevronDown, Database, Eye, EyeOff, KeyRound, LoaderCircle, LogOut, RefreshCw,
  ShieldCheck, SlidersHorizontal, TriangleAlert, X } from 'lucide-react';
import { login, logout, watchAccess, watchBill, watchReports } from './live.mjs';
import { initial, interpret, labels, billKinds, monthRange, monthlyTeamView, period, summarize, today } from './reports.mjs';

const n = value => value.toLocaleString('ko-KR', { maximumFractionDigits: 4 });
const dateText = date => date.replaceAll('-', '.');
function Brand() {
  return <div className="brand"><img src="/logo.png" alt="청연이엔지" /><span>ERP</span></div>;
}
function Notice({ children }) {
  return <div role="alert" className="notice"><TriangleAlert size={18}/>{children}</div>;
}
function Waiting({ children }) {
  const [slow, markSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => markSlow(true), 20000);
    return () => clearTimeout(timer);
  }, []);
  if (slow) return <Notice>연결이 지연되고 있습니다. 네트워크를 확인한 후 새로고침해 주세요.</Notice>;
  return <div className="waiting" role="status"><LoaderCircle className="spin" size={20}/>{children}</div>;
}
function Login({ enter }) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [show, toggle] = useState(false);
  async function connect(form) {
    if (busy) return;
    wait(true); fail('');
    try {
      const user = await login(form?.elements.email.value.trim(), form?.elements.password.value);
      enter(user);
    } catch (e) {
      if (form) form.elements.password.value = '';
      fail(e.code === 'auth/popup-closed-by-user' ? 'Google 로그인 창이 닫혔습니다.' :
        e.code === 'auth/network-request-failed' ? '로그인 서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.' :
        e.code === 'auth/unauthorized-domain' ? '현재 주소에서 Google 로그인을 사용할 수 없습니다. 이메일 로그인을 이용해 주세요.' :
        '로그인할 수 없습니다. 청연 ERP 계정과 로그인 방식을 확인해 주세요.');
    } finally { wait(false); }
  }
  return <main className="welcome">
    <section className="login">
      <div className="intro">
        <Brand/>
        <div className="caption"><ShieldCheck size={17}/> 운영 자료 조회 전용</div>
        <h1>현장의 기록을<br/>한눈에 확인하세요.</h1>
        <p>팀별 공수부터 현장별 출역일보까지<br/>내 계정으로 볼 수 있는 자료만 조회합니다.</p>
        <svg viewBox="0 0 460 135" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="M0 129h460M24 129V92l61-17v54m-48-3V99l36-10v37m27 3V49l64-22 38 15v87m-38-102v102M107 58l50-16M107 73l50-16M107 88l50-16M107 103l50-16M107 118l50-16M174 43l20 8m-20 8 20 8m-20 8 20 8m-20 8 20 8m-20 8 20 8m36 14V14h12v115m-12-6 12-12-12-12 12-12-12-12 12-12-12-12 12-12-12-12 12-12m-63 4h207l-12-8H179zm14-8 43-10 93 10m25 8v35m-7 5h14m-87 69V88l27-7 73 18v30m-73-48v48m87 0V68l46-9v70m-36-51 27-5m-27 18 27-5m-27 18 27-5m-27 18 27-5" />
        </svg>
      </div>
      <form onSubmit={e => { e.preventDefault(); void connect(e.currentTarget); }}>
        <h2>ERP 로그인</h2>
        <p>기존 청연 ERP 계정으로 로그인해 주세요.</p>
        <label htmlFor="email">이메일</label>
        <input id="email" name="email" autoComplete="username" type="email" placeholder="이메일 주소" required disabled={busy}/>
        <label htmlFor="password">비밀번호</label>
        <div className="secret">
          <input id="password" name="password" autoComplete="current-password" type={show ? 'text' : 'password'} placeholder="비밀번호" required disabled={busy}/>
          <button type="button" aria-label={show ? '비밀번호 가리기' : '비밀번호 표시'} onClick={() => toggle(!show)}>
            {show ? <EyeOff size={18}/> : <Eye size={18}/>}
          </button>
        </div>
        {error && <Notice>{error}</Notice>}
        <button className="primary" disabled={busy}>{busy ? '로그인 확인 중' : '로그인'} <ArrowRight size={18}/></button>
        <button type="button" disabled={busy} onClick={() => connect()}><b className="g">G</b> Google로 로그인</button>
        <small><KeyRound size={16}/>이 탭에서만 연결되며 업무 자료를 변경하지 않습니다.</small>
      </form>
    </section>
  </main>;
}

function TeamCharges({ access, table, filters }) {
  const [sources, set] = useState({});
  useEffect(() => {
    const stops = filters.bills.map(kind => watchBill(access, kind, filters.from.slice(0, 7), filters.confirmed,
      value => set(previous => ({ ...previous, [kind]: value }))));
    return () => stops.forEach(stop => stop());
  }, [access, filters.bills, filters.from, filters.confirmed]);
  if (filters.bills.some(k => sources[k]?.error))
    return <Notice>청구서 일부를 조회할 수 없어 대조표를 닫았습니다. 권한과 연결을 확인해 주세요.</Notice>;
  if (filters.bills.some(k => !sources[k])) return <Waiting>월별 청구서를 대조하고 있습니다.</Waiting>;
  const teams = new Map(table.list.map(g => [g.key, g]));
  for (const kind of filters.bills) {
    for (const id of sources[kind].sums.keys()) {
      if (!teams.has(id) && (!filters.teams.length || filters.teams.includes(id)))
        teams.set(id, { label: table.teamNames.get(id) || '일보와 연결되지 않은 팀', key: id });
    }
  }
  return <section className="bills" aria-label="팀별 월 청구 대조">
    <h2>팀별 공수와 월 청구액</h2>
    <p>팀에 발행한 {filters.confirmed ? '확정분' : '초안과 확정분'}만 대조합니다. 개인 청구는 제외하며 숙소비는 취소되지 않은 항목의 합계입니다.</p>
    {!teams.size && <p>해당 월에 일보와 팀 청구서가 없습니다.</p>}
    {[...teams.values()].map(g => <div className="billrow" key={g.key}>
      <strong>{g.label}<small>{!g.reports ? '일치하는 일보 없음' : g.unknown ? '공수 확인 필요' : n(g.units / 10000) + '공수'}</small></strong>
      {filters.bills.map(k => {
        const v = sources[k].sums.get(g.key);
        return <div key={k}><small>{billKinds[k].label}{v && ' ' + v.count + '건' + (v.drafts ? ' · 초안 ' + v.drafts : '')}</small>
          <b>{!v ? '청구서 없음' : v.unknown ? '원본 확인 필요' : n(v.amount) + '원'}</b></div>;
      })}
    </div>)}
  </section>;
}

function Table({ table, filters, change }) {
  const [count, more] = useState(60);
  const { view } = filters;
  const select = ['team', 'site'].includes(view);
  const field = view + 's';
  const toggle = key => {
    const ids = filters[field];
    change({ ...filters, [field]: ids.includes(key) ? ids.filter(id => id !== key) : [...ids, key] });
  };
  return <>
    <div className="grid">
      <table>
        <thead><tr><th>{{ team: '팀', site: '현장', day: '일자', daily: '일자 · 현장 · 소속팀' }[view]}</th>
          <th>일보</th><th>실인원</th><th>공수</th></tr></thead>
        <tbody>
          {table.list.slice(0, count).map(g => <tr key={g.key}>
            <th scope="row">
              {select ? <button type="button" title="이 항목만 보기" onClick={() => toggle(g.key)}>
                {g.label}{filters[field].includes(g.key) ? <Check size={15}/> : <ArrowUpRight size={15}/>}
              </button> : <>{dateText(g.label)}{g.detail && <small>{g.detail}</small>}</>}
            </th>
            <td>{n(g.reports.size)}</td>
            <td>{g.partial ? '—' : n(g.people.size)}</td>
            <td>{g.unknown ? '확인 필요' : n(g.units / 10000)}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    {count < table.list.length && <button className="more" onClick={() => more(count + 60)}>더 보기 <ChevronDown size={16}/></button>}
  </>;
}

function Reports({ access, saved }) {
  const [filters, choose] = useState(() => saved.current?.scope === access.scope
    ? saved.current.filters : initial(access.views[0]));
  useEffect(() => { saved.current = { scope: access.scope, filters }; }, [saved, access.scope, filters]);
  const [question, write] = useState('');
  const [warning, explain] = useState('');
  const [response, receive] = useState(null);
  const [reload, retry] = useState(0);
  const [expanded, expand] = useState(false);
  const { from, to, view } = filters;
  const request = [from, to, reload].join('/');
  useEffect(() => watchReports(access, { from, to }, value => receive({ request, value })),
    [access, from, to, request]);
  const result = response?.request === request ? response.value : null;
  const rows = result?.rows;
  const table = useMemo(() => rows && summarize(rows, filters), [rows, filters]);
  const change = next => { explain(''); choose(monthlyTeamView(next) ? next : { ...next, bills: [] }); };
  const run = q => {
    try {
      const next = interpret(q, filters, access.views, rows || [], today(), access.bills);
      change(next); write('');
      if (from === next.from && to === next.to && !rows) retry(i => i + 1);
    } catch (e) { explain(e.message); }
  };
  const total = table?.total;
  const selected = filters.teams.length + filters.sites.length;
  const time = result?.time && new Date(result.time).toLocaleTimeString('ko-KR', { hour12: false });
  const clear = () => change({ ...filters, teams: [], sites: [] });

  return <main className="report">
    <div className="heading">
      <div><h1>운영 자료 조회</h1><p>조회 조건은 이 브라우저에서 처리합니다. 운영 자료를 AI에 전송하지 않습니다.</p></div>
      <span className="tag"><ShieldCheck size={16}/> 조회 전용</span>
    </div>
    <section className="panel search">
      <form onSubmit={e => { e.preventDefault(); run(question); }}>
        <ChartNoAxesColumn size={23}/>
        <input value={question} maxLength={130} onChange={e => write(e.target.value)}
          aria-label="조회할 내용" placeholder={'지난달 ' + labels[access.views[0]] + ' 보여줘'} autoComplete="off" />
        <button className="primary" aria-label="조회" disabled={!question.trim()}><ArrowUp size={21}/></button>
      </form>
      <div className="chips">
        {['지난달', '이번달', '지난주', '이번주', '어제', '오늘'].map(word => {
          const dates = period(word);
          return <button key={word} onClick={() => change({ ...filters, ...dates })}
            aria-pressed={dates.from === from && dates.to === to}>{word.replace('이번', '이번 ')}</button>;
        })}
        <label className="month"><CalendarDays size={16}/>
          <input aria-label="월 선택" type="month" value={from.slice(0, 7)} max={today().slice(0, 7)} onChange={e => {
            if (e.target.value) change({ ...filters, ...monthRange(e.target.value) });
          }}/>
        </label>
      </div>
      {warning && <Notice>{warning}</Notice>}
    </section>
    <section aria-label="조회 결과" className="panel output">
      <div className="toolbar">
        <nav>{access.views.map(key => <button key={key} aria-pressed={view === key}
          onClick={() => change({ ...filters, view: key })}>{labels[key]}</button>)}</nav>
        <button onClick={() => expand(!expanded)} aria-expanded={expanded}><SlidersHorizontal size={16}/>조건{selected > 0 && ' ' + selected}</button>
      </div>
      {expanded && <div className="filters">
        {['team','site'].filter(key => access.views.includes(key)).map(key => {
          const field = key + 's';
          return <label key={key}>{key === 'team' ? '팀' : '현장'}
            <select value="" onChange={e => {
              if (e.target.value) change({ ...filters, [field]: [...filters[field], e.target.value] });
            }}><option value="">선택 추가</option>
              {Array.from(table?.[key+'Names'] || []).filter(([id]) => !filters[field].includes(id)).map(([id,name]) =>
                <option key={id} value={id}>{name}</option>)}</select>
          </label>;
        })}
        <label><input type="checkbox" checked={filters.confirmed}
          onChange={e => change({ ...filters, confirmed: e.target.checked })}/>확정 일보만</label>
      </div>}
      {monthlyTeamView(filters) && access.bills.length > 0 && <div className="chips compare">
        <span>월 청구 대조</span>
        {access.bills.map(k => <button key={k} aria-pressed={filters.bills.includes(k)}
          onClick={() => change({ ...filters, bills: filters.bills.includes(k)
            ? filters.bills.filter(v => v !== k) : [...filters.bills, k] })}>
          {filters.bills.includes(k) && <Check size={14}/>}{billKinds[k].label}</button>)}
      </div>}
      {(selected > 0 || filters.confirmed) && <div className="chips selection">
        {['team', 'site'].flatMap(key => filters[key + 's'].map(id =>
          <button key={key + id} onClick={() => change({ ...filters, [key + 's']: filters[key + 's'].filter(v => v !== id) })}>
            {table?.[key+'Names'].get(id) || '해당 기간에 없는 선택'}<X size={14}/></button>))}
        {filters.confirmed && <button onClick={() => change({ ...filters, confirmed: false })}>확정 일보만<X size={14}/></button>}
        {selected > 0 && <button onClick={clear}>선택 해제</button>}
      </div>}
      <div className="status">
        <strong>{dateText(from)} – {dateText(to)}</strong>
        <div role="status">{time && <><i/>{access.scoped ? '소속 범위 · 1분 갱신' : '실시간'} · {time}</>}
          <button aria-label="새로고침" onClick={() => retry(i => i + 1)}><RefreshCw size={16}/></button>
        </div>
      </div>
      {table && filters.bills.length > 0 && <TeamCharges
        key={[request, filters.confirmed, ...filters.bills].join('/')} access={access} filters={filters} table={table}/>}
      {!result ? <Waiting>운영 원장에서 확인 중입니다.</Waiting> : result.error ? <Notice>{result.error}</Notice> :
        !table.list.length ? <div className="waiting">이 조건에 맞는 출역일보가 없습니다.</div> : <>
          <div className="numbers">
            <div>총 공수<strong>{total.unknown ? '확인 필요' : n(total.units / 10000)}</strong></div>
            <div>일보 수<strong>{n(total.reports.size)}<small>건</small></strong></div>
            <div>실인원<strong>{total.partial ? '—' : n(total.people.size)}<small>명</small></strong></div>
          </div>
          <Table key={request + view} table={table} filters={filters} change={change}/>
          <footer><Database size={16}/><div>
            {filters.confirmed ? '확정 표시가 있는 일보만 집계했습니다.' :
              '삭제·취소·반려를 제외한 출역일보입니다. 확정 표시가 없는 일보 ' + n(total.unconfirmed.size) + '건을 포함합니다.'}
            {' '}실인원은 공수가 있는 작업자를 중복 없이 셉니다. 소속팀이 여러 곳이면 한 일보가 여러 행으로 나뉩니다.
            {total.partial && ' 작업자 식별 정보가 없는 경우 실인원은 —로 표시합니다.'}
          </div></footer>
        </>}
    </section>
  </main>;
}

function Session({ uid }) {
  const saved = useRef(null);
  const [access, update] = useState(null);
  const [visible, setVisible] = useState(!document.hidden && navigator.onLine);
  useEffect(() => {
    const change = () => {
      const online = !document.hidden && navigator.onLine;
      if (!online) update(null);
      setVisible(online);
    };
    const events = ['online','offline','visibilitychange','pageshow'];
    events.forEach(name => window.addEventListener(name, change));
    const timer = setTimeout(logout, 30 * 60 * 1000);
    return () => { clearTimeout(timer); events.forEach(name => window.removeEventListener(name, change)); };
  }, []);
  useEffect(() => visible ? watchAccess(uid, next => {
    if (next?.error) saved.current = null;
    update(next);
  }) : undefined, [uid, visible]);
  return <>
    <header><Brand/><div>{access?.title}<button type="button" onClick={logout}><LogOut size={16}/>로그아웃</button></div></header>
    {!visible ? <Waiting>화면과 인터넷 연결이 복구되면 다시 확인합니다.</Waiting> :
      !access ? <Waiting>계정과 직책별 메뉴를 확인하고 있습니다.</Waiting> :
      access.error ? <main className="report"><Notice>{access.error}</Notice></main> :
        <Reports key={access.scope} access={access} saved={saved}/>}
  </>;
}

function App() {
  const [uid, enter] = useState(null);
  return uid ? <Session uid={uid}/> : <Login enter={enter}/>;
}
createRoot(document.getElementById('root')).render(<App/>);
