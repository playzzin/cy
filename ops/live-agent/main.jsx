import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, ArrowUp, ArrowUpRight, CalendarDays, ChartNoAxesColumn, Check,
  ChevronDown, Database, Eye, EyeOff, KeyRound, LoaderCircle, LogOut, RefreshCw,
  ShieldCheck, SlidersHorizontal, Sparkles, TriangleAlert, X } from 'lucide-react';
import { askGemini, login, logout, watchAccess, watchBill, watchReports } from './live.mjs';
import { executePlan, prepare, validatePlan } from './agent.mjs';
import { Workspace, Picker, Exports, CheckPanel } from './Workspace.jsx';
import { parseWork, exportRequest, dailyOutput, askTable } from './work/engine.mjs';
import { work } from './work/catalog.mjs';
import {previews,previewFrom} from './work/previews.mjs';
import {makePlan,workflows,workflowSpec} from './work/planner.mjs';
import {entryFor,rememberEntry,previousRequest,replayEntry} from './work/memory.mjs';
import Briefing from './Briefing.jsx';
import {Voice} from './Voice.jsx';
import Desk,{QuickStarts,usePreferences} from './Desk.jsx';
import {ChatLog,MobileTabs} from './Activity.jsx';
import {clean} from './work/common.mjs';
import {currentLedger,framed,logo} from './work/entry.mjs';
import {recipe,isRoutine,usual} from './work/preferences.mjs';
import { suggestionFor, supportChoices } from './work/recommend.mjs';
import { initial, interpret, labels, billKinds, monthRange, monthlyTeamView, period, summarize, today } from './reports.mjs';

const n = value => value.toLocaleString('ko-KR', { maximumFractionDigits: 4 });
const dateText = date => date.replaceAll('-', '.');
function Brand() {
  return <div className="brand"><img src={logo} alt="청연이엔지" /><span>ERP</span></div>;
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
        <h1>Gemini에게<br/>현장 업무를 물어보세요.</h1>
        <p>80개 업무에서 내 권한에 맞는 자료를 분석하고<br/>같은 대화에서 엑셀과 PDF로 받을 수 있습니다.</p>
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

function useCharges(access, filters, request, enabled) {
  const [data, set] = useState(null);
  const month = filters.from.slice(0, 7), confirmed = filters.confirmed;
  const kinds = enabled ? filters.bills.join(',') : '';
  const key = [request, month, confirmed, kinds].join('/');
  useEffect(() => {
    if (!kinds) return;
    const stops = kinds.split(',').map(kind => watchBill(access, kind, month, confirmed,
      value => set(last => ({ key, ...(last?.key === key ? last : {}), [kind]: value }))));
    return () => stops.forEach(stop => stop());
  }, [access, key, kinds, month, confirmed]);
  if (!kinds) return {};
  const sources = data?.key === key ? data : {};
  if (filters.bills.some(k => sources[k]?.error))
    return { error: '청구서 일부를 조회할 수 없어 대조표를 닫았습니다. 권한과 연결을 확인해 주세요.' };
  if (filters.bills.some(k => !sources[k])) return { waiting: true };
  return { sources };
}

function TeamCharges({ sources, table, filters }) {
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

function Answer({ answer, data, sources }) {
  const { query, table, ranked } = data;
  const { plan } = answer;
  const { total } = table;
  const billing = query.bills.map(k => {
    const amounts = [...sources[k].sums].filter(([id]) => !query.teams.length || query.teams.includes(id)).map(([,v]) => v);
    const amount = amounts.reduce((sum, v) => sum + v.amount, 0);
    return billKinds[k].label + ' ' + (!amounts.length ? '청구서 없음' :
      amounts.some(v => v.unknown) || !Number.isSafeInteger(amount) ? '원본 확인 필요' : n(amount) + '원');
  });
  const top = ranked?.length && plan.limit ? ranked.slice(0, 3).map(r => r.label).join(', ') +
    (ranked.length > 3 ? ' 외 ' + n(ranked.length - 3) + '개' : '') : '';
  const criterion = { people: '실인원', reports: '일보 수', units: '공수' }[plan.metric];
  return <article className="answer" aria-live="polite">
    <div><Check size={17}/> Gemini 조회 완료 <span>{answer.text}</span></div>
    <p>{plan.rank !== 'none' && <>{criterion} {plan.order === 'low' ? '오름차순' : '내림차순'}
      {top && <> · <b>{top}</b>{ranked.length > plan.limit && ' (동점 포함)'}</>}<br/></>}
      {!table.list.length ? '이 조건에 해당하는 출역일보가 없습니다.' :
        <>출역일보 <b>{n(total.reports.size)}건</b>에서 {total.partial ? '실인원 확인 필요' : '실인원 ' + n(total.people.size) + '명'} ·
          <b> {total.unknown ? '공수 확인 필요' : '총 ' + n(total.units / 10000) + '공수'}</b></>}
      {billing.length > 0 && <><br/>{billing.join(' · ')}</>}
    </p>
    <small>{plan.rank !== 'none' && labels[plan.rank] + ' 순위 → '}{labels[query.view]}
      {billing.length > 0 && ' → 월 청구 대조'} · 운영 원장 기준</small>
  </article>;
}

function Reports({ access, saved,frame }) {
  const ledger=currentLedger(frame,access);
  const [base, choose] = useState(() => access.scope && saved.current?.scope === access.scope
    ? saved.current.filters : initial(access.views[0]));
  const [question, write] = useState('');
  const [warning, explain] = useState('');
  const [response, receive] = useState(null);
  const [reload, retry] = useState(0);
  const [expanded, expand] = useState(false);
  const [assistant, toggle] = useState(true);
  const [answer, finish] = useState(null);
  const [job, pending] = useState(null);
  const resumed = access.scope&&saved.current?.scope===access.scope?saved.current:null;
  const [task, selectTask] = useState(resumed?.task||null);
  const [format, suggest] = useState('');
  const [proposal, propose] = useState(null);
  const prefs=usePreferences(access);
  const [manualPlan,offerPlan]=useState(null);
  const [history, remember] = useState(resumed?.history||[]);
  const [trail,setTrail]=useState(resumed?.trail||[]);
  const [page,setPage]=useState('chat');
  const [messages,setMessages]=useState(resumed?.messages||[]);
  const [dailyOpen,openDaily]=useState(!!resumed?.dailyOpen);
  const welcome=!task&&!answer&&!dailyOpen&&!job;
  const respond=useCallback(text=>setMessages(list=>{
    const latest=list.at(-1);
    if(latest&&!latest.me&&latest.text===text)return list;
    return [...list.slice(-19),{text}];
  }),[]);
  const selectPage=next=>{
    setPage(next);
    if(window.matchMedia?.('(max-width: 900px)').matches||window.scrollY>0&&next!=='docs'){
      window.scrollTo({top:0,behavior:'instant'});
    }
    if(next==='docs'&&window.matchMedia?.('(min-width: 901px)').matches){
      requestAnimationFrame(()=>document.querySelector('.simple-desk.page-docs>.output>.work-files')?.scrollIntoView({block:'nearest'}));
    }
  };
  const selections=useRef({});
  const keep=()=>{const entry=entryFor(task,selections.current);if(entry)setTrail(items=>rememberEntry(items,entry));};
  const [templates, store] = useState(resumed?.templates||[]);
  const [turn, reset] = useState(0);
  const [checkSession, clearChecks] = useState(0);
  const composer = useRef(null);
  const activeForm=useRef(null);
  const add = t => remember(h => [...h.slice(-6), t]);
  function go(t) {
    if(t.preview){
      const prior=task?.preview?task.returnTo:entryFor(task,selections.current);
      const returnTo=task?.preview?prior:prior?replayEntry(prior):null;
      t=previewFrom(t,returnTo);
      if(!t){explain('먼저 조회 결과에서 팀과 현장을 확인하고 다시 미리보기를 열어 주세요.');return;}
    }
    if(!t.audience)t={...t,audience:t.follow&&task?.audience||prefs.value.audience};
    if(t.flow){
      try{t={...t,order:workflowSpec(t,access).order};}
      catch{explain('현재 계정에서 이 점검을 열 수 없습니다. 업무와 메뉴 권한을 확인하세요.');return;}
    }
    offerPlan(null);
    keep();
    selectPage(t.format&&!t.preview?'docs':'result');
    propose(null);
    const sheetFlow=['S082','S084','S011'];
    if (t.replay||!t.follow&&!(sheetFlow.includes(task?.id)&&sheetFlow.includes(t.id))) reset(i=>i+1);
    add((previews[t.preview]?.label||workflows[t.flow]?.name||(t.portfolio?'팀별 정산 수익률':work[t.id].label)) + (t.follow?' · 조건 변경':''));
    suggest(t.format); write(''); explain(''); selectTask(t);
  }
  function back() {
    offerPlan(null);
    keep();
    selectPage('chat');
    propose(null);
    selectTask(null); suggest(''); write(''); explain(''); retry(i=>i+1);
  }
  const active = useRef(null);
  useEffect(() => () => active.current?.abort(), []);
  const plan = job?.plan || answer?.plan;
  const requested = plan?.query || base;
  const { from, to, view } = requested;
  const request = [from, to, reload].join('/');
  const hasDaily=access.views.length>0;
  const working = !!task||!hasDaily||!dailyOpen&&!answer&&!job?.plan;
  useEffect(() => !working ? watchReports(access, { from, to }, value => receive({ request, value })) : undefined,
    [access, from, to, request, working]);
  const result = !task && response?.request === request ? response.value : null;
  const rows = result?.rows;
  const data = useMemo(() => {
    if (!rows) return {};
    try {
      return plan ? executePlan(plan, rows) : { query: requested, table: summarize(rows, requested) };
    } catch (e) { return { error: e.message }; }
  }, [rows, requested, plan]);
  const filters = data.query || requested;
  const table = data.table;
  const charges = useCharges(access, filters, request, !!table);
  const documentData = useMemo(()=>table&&!charges.error&&!charges.waiting ?
    dailyOutput(filters,table,charges.sources) : null,[table,filters,charges.sources,charges.error,charges.waiting]);
  useEffect(() => {
    if (!job) saved.current = { scope: access.scope, filters: data.query||base, history, templates, trail, messages, dailyOpen,
      task:task&&!task.preview?{...task,restore:{...selections.current}}:null };
  }, [job, saved, access.scope, data.query, base, history, templates, task,trail,messages,dailyOpen]);

  function stop(message) {
    active.current?.abort();
    active.current = null;
    pending(null);
    explain(message);
  }
  const problem = result?.error || data.error || charges.error;
  useEffect(() => {
    if (!job?.plan || job.controller.signal.aborted) return;
    if (!problem && (!table || charges.waiting)) return;
    // Keep the validated selection on a read failure. The result panel owns
    // the error, and retry reads the same range without another Gemini call.
    active.current = null;
    finish({ plan: job.plan, text: job.text });
    choose(job.plan.query);
    pending(null);
    if (!problem) {write('');add(labels[job.plan.query.view]);}
    if(!problem){respond(labels[job.plan.query.view]+' · '+table.list.length+'행 조회');setPage('result');}
  }, [job, problem, table, charges.waiting]);
  useEffect(() => {
    if (!job?.controller) return;
    const timer = setTimeout(() => {
      if (active.current === job.controller) stop(job.plan?'원장 응답이 늦어 조회를 중지했습니다. 다시 시도해 주세요.':'Gemini 응답이 늦어 중지했습니다. 다시 시도해 주세요.');
    }, 65000);
    return () => clearTimeout(timer);
  }, [job]);
  const change = next => {
    if (active.current) return;
    openDaily(true);
    if (from !== next.from || to !== next.to) next = { ...next, days: [] };
    explain(''); finish(null); suggest(''); if (task) back();
    choose(monthlyTeamView(next) ? next : { ...next, bills: [] });
  };
  async function run(text,contextEntry) {
    if (!text.trim() || active.current) return;
    offerPlan(null);
    const asked=clean(text);
    setMessages(list=>[...list.slice(-19),{text:asked,me:true}]);
    propose(null);
    explain('');
    const output=exportRequest(text);
    if(/^(?:보고서|문서)\s*미리\s*(?:보기|보여줘)[.!?]*$/.test(text.trim())){
      if(task?.preview||warning||proposal||!task&&!documentData?.rows.length){
        explain('먼저 검토할 분석 결과를 확인해 주세요. 승인 전 제안은 보고서로 만들 수 없습니다.');return;
      }
      suggest('');selectPage('docs');write('');return;
    }
    const historyIndex=previousRequest(output.text);
    if(historyIndex!=null){
      if(!trail[historyIndex]){explain('이 대화에 해당하는 이전 조건이 없습니다.');return;}
      go(replayEntry(trail[historyIndex],output.format));return;
    }
    const repeat=isRoutine(output.text);
    let nextTask=repeat?usual(prefs.value.routine,access,today(),output.format):parseWork(text,contextEntry?null:task,task||filters);
    if((warning||proposal)&&(output.format&&!output.text||nextTask?.follow&&nextTask.format||nextTask?.preview&&!task?.preview)){
      explain('직전 요청의 조건이 적용되지 않았습니다. 조건을 다시 입력하거나 이전 결과로 돌아가 주세요.');return;
    }
    if(repeat&&!nextTask){
      explain('먼저 급여 마감이나 팀별 수익률 등 분석을 연 다음 ‘내 업무’에서 반복 기준을 선택해 주세요.');return;
    }
    if(contextEntry){
      if(!ledger||ledger.error||ledger!==contextEntry||recipe(nextTask)!==ledger.key||nextTask.from!==ledger.from||nextTask.to!==ledger.to){
        explain('현재 화면의 조건을 다시 확인해 주세요.');return;
      }
      nextTask={...nextTask,selectedTeamId:ledger.selectedTeamId,selectedSiteId:ledger.selectedSiteId,fromScreen:true};
    }
    if(!nextTask&&/외부\s*(?:지원|노무)/.test(output.text)){
      explain('외부지원 조건을 모두 적용하지 못했습니다. 현장·팀을 하나씩 고르거나 지원 방향을 지정해 주세요.');return;
    }
    if(!nextTask&&task&&/월.*비교/.test(output.text)){
      explain('급여 마감, 외부지원, 경비 검토와 팀별 수익률은 기준 월과 바로 전 달을 비교할 수 있습니다.');return;
    }
    if(nextTask&&(nextTask.flow||nextTask.portfolio)&&!nextTask.follow&&!nextTask.replay&&assistant){
      const controller=new AbortController();
      active.current=controller;
      pending({text,controller});
      try{
        const planned=await makePlan(nextTask,access,askGemini,controller.signal);
        if(!controller.signal.aborted){active.current=null;pending(null);go(planned);}
      }catch(e){
        if(controller.signal.aborted)return;
        const blocked=e.message==='permission';
        stop(blocked?'이 분석에 필요한 메뉴 권한을 확인해 주세요.':e.message==='plan'?'계획의 항목과 순서를 확인하지 못했습니다.':e.message);
        if(!blocked)offerPlan(nextTask);
      }
      return;
    }
    if(task&&!nextTask&&output.text&&activeForm.current){
      const reply=activeForm.current(output.text);
      if(reply?.error){explain(reply.error);return;}
      if(reply){
        selectPage('result');
        suggest(output.format);write('');add(reply.label);
        return;
      }
    }
    if(task?.preview&&!nextTask){
      explain('승인 전 화면 검토만 가능합니다. 제안을 입력하거나 다른 조회 업무를 선택하세요.');return;
    }
    const tabular=task && (!nextTask||task.id==='S041'&&nextTask.follow) && askTable(output.text);
    if (tabular) {
      selectPage('result');
      if(['stats','count'].includes(tabular.action))tabular.subset=task.tabular?.action==='order'?task.tabular:task.tabular?.subset;
      keep();selectTask({...task,tabular});suggest(output.format);write('');
      add(tabular.action==='count'?'결과 건수':tabular.action==='stats'?'결과 요약':tabular.action==='order'?'순위 정렬':'분석 전 표');
      return;
    }
    if (nextTask) {go(nextTask);return;}
    const choices=supportChoices(output.text);
    if(choices){
      const period=output.text.match(/(?:20\d{2}\s*년\s*)?\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?|20\d\d-\d{2}(?:-\d\d)?|지난달|이번달|저번달/)?.[0];
      const suffix={xlsx:' 엑셀로',pdf:' PDF로',both:' 엑셀과 PDF로'}[output.format]||'';
      propose({choices:choices.map(item=>({...item,ask:(period?period+' ':'')+item.ask+suffix}))});
      return;
    }
    if (output.format && !output.text) {
      if (!task && !documentData?.rows.length) {explain('먼저 조회할 자료를 선택해 주세요.');return;}
      selectPage('docs');suggest(output.format); add(output.format==='both'?'엑셀 · PDF':output.format==='pdf'?'PDF':'엑셀');write('');
      return;
    }
    text=output.text;
    const context=task?{...initial(access.views[0]),from:task.from,to:task.to}:filters;
    const checkContext=()=>{
      if (!hasDaily) throw Error('가능한 업무를 목록에서 선택해 주세요. 이 계정에는 일보 조회 메뉴가 없습니다.');
      if (task && !/공수|일보|실인원|출역|청구액/.test(text)) throw Error('이 업무에서 해석되지 않은 조건입니다. 이어서 물어보기나 업무 목록을 이용해 주세요.');
    };
    if (!assistant) {
      try {
        checkContext();
        const next = interpret(text, context, access.views, rows || [], today(), access.bills);
        change(next); write('');suggest(output.format);add(labels[next.view]);
        if (from === next.from && to === next.to && !rows) retry(i => i + 1);
      } catch (e) { explain(e.message); }
      return;
    }
    write(asked);
    const controller = new AbortController();
    active.current = controller;
    try {
      let prepared;
      try {
        checkContext();
        prepared = prepare(text, context, access, rows || []);
      } catch (e) {
        const candidate=suggestionFor(text);
        if (!candidate) throw e;
        pending({text,controller});
        const reply=await askGemini(access.uid,candidate.body,controller.signal);
        if (controller.signal.aborted) return;
        const choice=candidate.resolve(reply);
        if (!choice) throw e;
        active.current=null;pending(null);propose(choice);
        return;
      }
      suggest(output.format);
      pending({ text, controller });
      const raw = await askGemini(access.uid, prepared.body, controller.signal);
      if (controller.signal.aborted) return;
      const plan = validatePlan(prepared, raw, access);
      keep();selectTask(null);
      pending({ text, plan, controller });
      retry(i => i + 1);
    } catch (e) { if (!controller.signal.aborted) stop(e.message); }
  }
  const total = table?.total;
  const selected = filters.teams.length + filters.sites.length + (filters.days?.length || 0);
  const time = result?.time && new Date(result.time).toLocaleTimeString('ko-KR', { hour12: false });
  const clear = () => change({ ...filters, teams: [], sites: [], days: [] });
  const team = access.views.includes('team');
  const axis = team ? '팀' : '현장';
  const suggestions = [
    '지난달 ' + axis + '별 공수 보여줘',
    access.views.includes('daily') ? (answer ? '그중 확정된 출역일보만 보여줘' : '공수가 가장 많은 팀의 출역일보 보여줘') :
      '공수 상위 3' + (team ? '팀' : '개 현장') + ' 보여줘',
    team && access.bills.length ? '지난달 팀별 공수와 ' + access.bills.slice(0, 2).map(k => billKinds[k].label).join('·') + ' 청구액 비교해줘' :
      access.views.includes('site') ? '지난주 가장 바쁜 현장 알려줘' : '이번 달 팀별 실인원 알려줘',
  ];

  const compactPage=warning||proposal||job?'chat':page;
  return <main className={'report agent-desk simple-desk page-'+compactPage+(welcome?' at-home':'')}>
    <div className="heading">
      <div><h1>{welcome?'어떤 일을 도와드릴까요?':'청연 업무 도우미'}</h1></div>
      <span className="tag"><ShieldCheck size={16}/> 조회 전용</span>
    </div>
    {!welcome&&<MobileTabs page={compactPage} select={selectPage} docs={!!(task||documentData)&&!task?.preview&&!warning&&!proposal&&!job}/>}
    <Desk {...{access,trail,go,run,task,prefs,format}} disabled={!!job||!!warning}>
      {welcome&&<Briefing access={access} run={run} focus={focus=>go({flow:'brief',id:workflows.brief.items[0],
        day:today(),...monthRange(today().slice(0,7)),focus,issues:true,follow:false,format:''})}/>}
    </Desk>
    <section className="panel search" aria-label="업무 대화">
      {ledger&&!job&&(ledger.error?<p className="privacy">{ledger.error}</p>:
        <button className="resume-last" onClick={()=>run(ledger.ask,ledger)}>현재 화면 · {ledger.from.slice(0,7)} {ledger.label}
          {ledger.selectedTeamId?' · 선택 팀':''}{ledger.selectedSiteId?' · 선택 현장':''} 분석</button>)}
      <details className="desk-settings">
      <summary><SlidersHorizontal size={16}/>설정 · {assistant?'Gemini':'직접 조회'}</summary>
      <div className="mode">
        <button type="button" aria-pressed={assistant} disabled={!!job} onClick={() => { toggle(true); explain(''); }}>
          <Sparkles size={17}/>Gemini 업무 도우미</button>
        <button type="button" aria-pressed={!assistant} disabled={!!job} onClick={() => { toggle(false); change(filters); }}>
          직접 조회</button>
      </div>
      <p className="privacy">{assistant ?
        '원장과 첨부는 이 탭에서 분석합니다. 복합 계획·일보·추천은 허용된 업무 표현으로 Gemini를 호출하며 AI 사용량이 기록됩니다.' :
        '질문을 이 브라우저에서만 해석합니다. 아래에서 기간과 조회 조건을 직접 고를 수 있습니다.'}</p>
      {access.diagnostics&&<details className="admin-check"><summary>관리자 점검</summary>
        <CheckPanel key={checkSession} paused={!!job} access={access} base={filters} templates={templates} choose={go} assistant={assistant}/>
      </details>}
      </details>
      <ChatLog history={history} messages={messages} clear={()=>{stop('');back();clearChecks(n=>n+1);remember([]);setMessages([]);setTrail([]);store([]);finish(null);openDaily(false);choose(initial(access.views[0]));}}/>
      {welcome&&!warning&&!proposal&&<QuickStarts access={access} run={run} month={from.slice(0,7)} favorites={prefs.value.stars}/>}
      {welcome&&!!trail.length&&<button className="resume-last" onClick={()=>go(replayEntry(trail[0]))}>이어서 하기 · {trail[0].title} <ArrowUpRight size={15}/></button>}
      {!job&&<Picker access={access} pick={q=>{write(q);composer.current?.focus();}}/>}
      {!job&&!!trail.length&&<details className="work-trail">
        <summary>이전 조건으로 다시 조회 · {trail.length}개</summary>
        <p>현재 권한으로 다시 조회합니다. 첨부와 직접 입력은 다시 확인해 주세요.</p>
        {trail.map(({query:q,title},i)=><button key={i} onClick={()=>go(replayEntry(trail[i]))}>
          {i+1}. {title} · {q.from} – {q.to} {[q.direction,q.detail?'현장별':'',q.team|| (q.selectedTeamId?'선택 팀':''),q.basisOnly?'조회 근거':'',q.tabular?.action==='stats'?'요약':q.tabular?.action==='order'?'정렬':''].filter(Boolean).join(' · ')}
        </button>)}
      </details>}
      {welcome&&hasDaily&&<button className="daily-link" onClick={()=>{openDaily(true);selectPage('result');}}>출역일보 열기 <ArrowUpRight size={15}/></button>}
      <form onSubmit={e => { e.preventDefault(); void run(question); }} onKeyDown={e=>{if(e.key==='Enter'&&e.nativeEvent.isComposing)e.preventDefault();}}>
        {assistant ? <Sparkles size={21}/> : <ChartNoAxesColumn size={23}/>}
        <input ref={composer} value={question} maxLength={160} disabled={!!job} onChange={e => {offerPlan(null);write(e.target.value);}}
          aria-label="조회할 내용" placeholder={answer||task ? '이어서 질문하세요' : hasDaily?'지난달 ' + labels[access.views[0]] + ' 보여줘':'업무 선택 또는 질문'} autoComplete="off" />
        <Voice input={composer} disabled={!!job} write={text=>{offerPlan(null);write(text);}}/>
        <button className="primary" aria-label="조회" disabled={!!job || !question.trim()}><ArrowUp size={21}/></button>
      </form>
      {job ? <div className="progress" role="status">
        <LoaderCircle className="spin" size={17}/>
        <strong>{!job.plan ? 'Gemini가 조회 조건을 확인하고 있습니다.' : charges.waiting ?
          '월 청구서와 대조하고 있습니다.' : labels[job.plan.rank === 'none' ? job.plan.query.view : job.plan.rank] + ' 자료를 읽고 있습니다.'}</strong>
        <button onClick={() => stop('조회를 중지했습니다. 이미 보낸 질문은 사용량에 포함될 수 있습니다.')}>중지</button>
      </div> : hasDaily&&!task && assistant && <details className="more-asks"><summary>질문 예시 더보기</summary><div className="suggestions">
        <button type="button" onClick={()=>run('지난달 팀별 매출과 인건비 숙소비 차량비 경비 수익률 분석해줘')}>팀별 수익률과 비용 분석<ArrowUpRight size={14}/></button>
        <button type="button" onClick={()=>run('외부지원 간 곳과 온 곳을 팀별로 분리해줘')}>외부지원 간 곳과 온 곳 비교<ArrowUpRight size={14}/></button>
        {suggestions.map(q => <button type="button" key={q} onClick={() => run(q)}>{q}<ArrowUpRight size={14}/></button>)}
      </div></details>}
      {proposal&&<div className="work-next"><small>{proposal.choices?
        '외부지원과 내부지원은 조회 원장이 다릅니다. 원하는 질문을 선택하고 조건을 확인해 주세요.':
        'Gemini 추천 · 아직 실행하지 않았습니다. 조건을 확인해 주세요.'}</small>
        {(proposal.choices||[proposal]).map(p=><button key={p.id} type="button" onClick={()=>{write(p.ask);propose(null);composer.current?.focus();}}>{p.ask}</button>)}</div>}
      {warning && warning !== problem && <Notice>{warning}
        {!problem && table?.list.length > 0 && ' 아래 표는 이전 조회 조건입니다.'}</Notice>}
      {(warning||proposal)&&(task||table)&&!job&&<button type="button" onClick={()=>{
        write('');suggest('');propose(null);explain('');offerPlan(null);selectPage('result');
      }}>이전 결과로 돌아가기</button>}
      {manualPlan&&!job&&<button type="button" onClick={()=>go(manualPlan)}>같은 범위로 직접 분석 · 추가 호출 없음</button>}
    </section>
    {task&&<Workspace documents={compactPage==='docs'} key={turn} access={access} job={task} format={format} go={go} back={()=>{back();openDaily(false);finish(null);}} activeForm={activeForm} selections={selections} respond={respond} assistant={assistant&&access.diagnostics} preventSave={!!warning||!!job||!!proposal}
      templates={templates} save={x=>store(ts=>[...ts.slice(-19),x])} run={run}/>}
    {!job && !working && <section aria-label="조회 결과" className="panel output">
      {answer && !warning && table && !charges.waiting && !charges.error &&
        <Answer answer={answer} data={data} sources={charges.sources}/>}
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
      {data.error && <Notice>{data.error} <button onClick={clear}>선택 해제</button></Notice>}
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
        {filters.days?.map(day => <button key={day} onClick={() => change({ ...filters, days: filters.days.filter(d => d !== day) })}>
          {dateText(day)}<X size={14}/></button>)}
        {filters.confirmed && <button onClick={() => change({ ...filters, confirmed: false })}>확정 일보만<X size={14}/></button>}
        {selected > 0 && <button onClick={clear}>선택 해제</button>}
      </div>}
      <div className="status">
        <strong>{dateText(from)} – {dateText(to)}</strong>
        <div role="status">{time && <><i/>{access.scoped ? '소속 범위 · 1분 갱신' : '실시간'} · {time}</>}
          <button aria-label="새로고침" onClick={() => { explain(''); retry(i => i + 1); }}><RefreshCw size={16}/></button>
        </div>
      </div>
      {charges.error && <Notice>{charges.error}</Notice>}
      {charges.waiting && <Waiting>월별 청구서를 대조하고 있습니다.</Waiting>}
      {!warning&&!proposal&&documentData&&<Exports documents={compactPage==='docs'} report={documentData} format={format}/>}
      {table && charges.sources && <TeamCharges sources={charges.sources} filters={filters} table={table}/>}
      {!result ? <Waiting>운영 원장에서 확인 중입니다.</Waiting> : result.error ? <Notice>{result.error}</Notice> :
        !table ? null : !table.list.length ? <div className="waiting">이 조건에 맞는 출역일보가 없습니다.</div> : <>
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
    </section>}
  </main>;
}

function Session({ uid,frame }) {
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
  const viewing=visible&&(!framed||frame?.open&&frame.uid===uid);
  useEffect(() => viewing ? watchAccess(uid, next => {
    if (next?.error) saved.current = null;
    update(next);
  }) : undefined, [uid, viewing]);
  useEffect(()=>{if(!viewing)update(null);},[viewing]);
  return <>
    <header><Brand/><div>{access?.title}<button type="button" onClick={logout}><LogOut size={16}/>로그아웃</button></div></header>
    {framed&&frame?.uid!==uid?<Notice>ERP와 같은 계정으로 다시 로그인해 주세요.</Notice>:
      !viewing ? <Waiting>화면과 인터넷 연결이 복구되면 다시 확인합니다.</Waiting> :
      !access ? <Waiting>계정과 직책별 메뉴를 확인하고 있습니다.</Waiting> :
      access.error ? <main className="report"><Notice>{access.error}</Notice></main> :
        <Reports key={access.scope} access={access} saved={saved} frame={frame}/>}
  </>;
}

function App() {
  const [uid, enter] = useState(null);
  const [frame,setFrame]=useState(null);
  useEffect(()=>{
    if(!framed||window.parent===window)return;
    const send=value=>window.parent.postMessage(value,window.location.origin);
    const receive=e=>{
      if(e.origin===window.location.origin&&e.source===window.parent&&e.data?.kind==='cy:context')setFrame(e.data);
    };
    const key=e=>{if(e.key==='Escape')send('cy:close');};
    window.addEventListener('message',receive);
    window.addEventListener('keydown',key);
    send('cy:ready');
    return ()=>{window.removeEventListener('message',receive);window.removeEventListener('keydown',key);};
  },[]);
  if(framed&&!frame)return <Waiting>ERP 화면을 확인하고 있습니다.</Waiting>;
  return uid ? <Session uid={uid} frame={frame}/> : <Login enter={enter}/>;
}
export {Reports};
const mount=document.getElementById('root');
if(mount)createRoot(mount).render(<App/>);
