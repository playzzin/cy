import React, { useEffect, useState } from 'react';
import { callAgent, featureLabels } from './AgentAccess';
import { businessDate } from './agentActions';
import type { IntakeKind } from './intake';
import { checkWorkbook, inspectRows, sampleRows, templates } from './preflight';

type Item = { id: string; name: string };
type Memo = { memo: string; version: string };
type Missing = { checked: number; missing: { team: string; site: string }[]; uncertain: number };
export const officeKinds = ['advance', 'memo', 'notice', 'preflight'] as const;
export type OfficeKind = typeof officeKinds[number];
const agentOffice = <T,>(kind: OfficeKind, action: string, data: object = {}) => callAgent<T>({ ...data, kind, action }, 'aiAgentOffice');
const errorText = (e: unknown) => e instanceof Error ? e.message : '다시 시도해 주세요.';

export function officeIntent(input: string): OfficeKind | undefined {
  const value = input.replace(/\s+/g, '');
  if (/삭제|취소|지급|발송|보내|송금/.test(value)) return undefined;
  if (/가불신청/.test(value)) return 'advance';
  if (/청구메모/.test(value)) return 'memo';
  if (/미제출/.test(value) && /안내|문구|문자/.test(value)) return 'notice';
  if (/엑셀/.test(value) && /사전점검|오류행|등록전|중복검사/.test(value)) return 'preflight';
  return undefined;
}
function Application({ kind }: { kind: 'memo' | 'advance' }) {
  const [teams, setTeams] = useState<Item[]>([]);
  const [workers, setWorkers] = useState<Item[]>([]);
  const [team, setTeam] = useState('');
  const [worker, setWorker] = useState('');
  const [month, setMonth] = useState(() => businessDate().slice(0, 7));
  const [before, setBefore] = useState<Memo>();
  const [memo, setMemo] = useState('');
  const [amount, setAmount] = useState('');
  const [round, setRound] = useState('first');
  const [review, setReview] = useState('');
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const advance = kind === 'advance';
  const target = { teamId: team, teamName: teams.find(t => t.id === team)?.name, month };
  const workerName = workers.find(w => w.id === worker)?.name;
  const clear = () => { setReview(''); setError(''); setBefore(undefined); setWorkers([]); setWorker(''); setAmount(''); setMemo(''); };
  useEffect(() => {
    let current = true;
    agentOffice<Item[]>(kind, 'teams').then(items => { if (current) setTeams(items); })
      .catch(e => { if (current) setError(errorText(e)); }).finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [kind]);
  const load = async () => {
    setBusy(true); setError(''); setReview('');
    try {
      if (advance) {
        const next = await agentOffice<Item[]>(kind, 'workers', target);
        setWorkers(next);
        setWorker(''); setMemo(''); setAmount('');
        if (!next.length) setError('이 팀에는 신청 가능한 재직 작업자가 없습니다.');
      }
      else {
        const prior = await agentOffice<Memo>(kind, 'load', target);
        setBefore(prior); setMemo(prior.memo);
      }
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };
  const submit = async () => {
    if (!review || busy) return;
    setBusy(true); setError('');
    try {
      if (advance) {
        const result = await agentOffice<{id: string}>(kind, 'submit', { ...target, workerId: worker, workerName, memo, amount: Number(amount),
          category: round, confirmed: true, requestId: review });
        setDone('신규 가불 신청을 접수했습니다. 지급 전 단계입니다. 접수번호 ' + result.id);
      } else if (before) {
        const latest = await agentOffice<Memo>(kind, 'save', { ...target, before: before.memo, version: before.version, memo, confirmed: true });
        setDone((latest.memo === memo ? '저장 후 확인한 청구메모' : '저장 후 다시 변경된 최신 메모') + ' · ' + latest.memo);
      }
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };
  if (done) return <p role="status">{done}</p>;
  return <>
    <p>{advance ? '신청만 접수합니다. 신청 가능한 금액은 기존 일보·가불·처리 중인 신청을 기준으로 다시 확인합니다.' :
      '월과 팀을 선택하고 기존 메모를 먼저 불러오세요. 저장하면 해당 팀 청구서에 반영됩니다.'}</p>
    <fieldset disabled={busy}>
      {!review ? <>
        <div className="intake-fields">
          <label>대상 월<input type="month" value={month} onChange={e => { setMonth(e.target.value); clear(); }} /></label>
          <label>팀<select value={team} onChange={e => { setTeam(e.target.value); clear(); }}>
            <option value="">팀 선택</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        </div>
        <button disabled={!team || !month} onClick={() => void load()}>{advance ? '소속 작업자 조회' : '기존 청구메모 불러오기'}</button>
        {advance && workers.length > 0 && <>
          <label>작업자<select value={worker} onChange={e => { setWorker(e.target.value); setMemo(''); setAmount(''); }}>
            <option value="">작업자 선택</option>{workers.map(w => <option value={w.id} key={w.id}>{w.name} · {w.id}</option>)}</select></label>
          <div className="intake-fields">
            <label>신청 금액 (원)<input type="number" min="1" step="1" value={amount} onChange={e => setAmount(e.target.value)} /></label>
            <label>분류<select value={round} onChange={e => setRound(e.target.value)}><option value="first">1차</option><option value="second">2차</option></select></label>
          </div>
        </>}
        {(before || worker) && <>
          <label>{advance ? '신청 메모 (선택)' : '청구메모'}<textarea value={memo} maxLength={advance ? 1000 : 3000} onChange={e => setMemo(e.target.value)} /></label>
          <button className="intake-primary" disabled={advance ? !worker || !(+amount > 0) || !Number.isSafeInteger(+amount) :
            !memo.trim() || memo === before?.memo} onClick={() => { setError(''); setReview(crypto.randomUUID()); }}>변경 내용 확인</button>
        </>}
      </> : <>
        <h2>{month} · {target.teamName}</h2>
        {advance ? <p>{workerName} · {worker} · {round === 'first' ? '1차' : '2차'} · {Number(amount).toLocaleString('ko-KR')}원</p> :
          <p>변경 전 · {before?.memo || '등록된 메모 없음'}</p>}
        <p>{advance ? '메모' : '변경 후'} · {memo || '없음'}</p>
        <div className="intake-buttons"><button className="intake-primary" onClick={() => void submit()}>{advance ? '확인 후 신청 접수' : '확인 후 메모 저장'}</button>
          <button onClick={() => { setReview(''); setError(''); }}>다시 수정</button></div>
      </>}
    </fieldset>
    {busy && <p role="status">처리 중…</p>}
    {error && <p role="alert" className="ai-workspace__error">{error}</p>}
  </>;
}

function Notices() {
  const [date, setDate] = useState(businessDate(1));
  const [report, setReport] = useState<Missing>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const prepare = async () => {
    setBusy(true); setReport(undefined); setError('');
    try { setReport(await callAgent<Missing>({ date }, 'aiMissingDaily')); }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };
  return <>
    <p>확정 배정표에서 일보가 확인되지 않은 현장별로 문구를 만듭니다. 수신자는 직접 확인해 주세요. 발송 0건</p>
    <label>배정일<input type="date" disabled={busy} value={date} onChange={e => { setDate(e.target.value); setReport(undefined); }} /></label>
    <button disabled={busy || !date} onClick={() => void prepare()}>안내문 초안 만들기</button>
    {report && <><p>확인 {report.checked}건 · 미제출 후보 {report.missing.length}건 · 식별 불가 {report.uncertain}건</p>
      {report.missing.map(({ team, site }, index) => <label key={index}>{team} · {site}
        <textarea defaultValue={team + ' 안녕하세요. ' + date + ' ' + site + ' 일보가 확인되지 않아 안내드립니다. 작성 여부를 확인해 주시고 미제출 시 등록 부탁드립니다.'} /></label>)}</>}
    {error && <p role="alert">{error}</p>}
  </>;
}

function Preflight() {
  const [kind, setKind] = useState<IntakeKind>('receipt');
  const [report, setReport] = useState<ReturnType<typeof inspectRows>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (file?: File) => {
    setReport(undefined); setBusy(true); setError('');
    try { setReport(file ? await checkWorkbook(file, kind) : inspectRows(kind, sampleRows(kind))); }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };
  return <>
    <p>첫 시트의 첫 행을 기준으로 확인합니다. 파일은 이 브라우저에서만 읽으며 DB 등록이나 외부 전송을 하지 않습니다.</p>
    <label>검사 양식<select value={kind} disabled={busy} onChange={e => { setKind(e.target.value as IntakeKind); setReport(undefined); setError(''); }}>
      <option value="receipt">경비</option><option value="worker">작업자</option></select></label>
    <p>필수 열 · {templates[kind].join(' / ')}</p>
    <label>엑셀 파일 (2MB 이하)<input type="file" accept=".xlsx" disabled={busy} onChange={e => {
      const file = e.target.files?.[0];
      if (file) void run(file);
      e.target.value = '';
    }} /></label>
    <button disabled={busy} onClick={() => void run()}>가상 3행 점검</button>
    {report && <><h2>총 {report.total}행 · 오류 {report.invalid}행 · 중복 후보 {report.duplicates}행</h2>
      <p>파일 내부 기준입니다. 팀·작업자 ID와 기존 DB 중복은 등록 전에 별도로 확인하세요.</p>
      {report.issues.map(issue => <p key={issue}>{issue}</p>)}</>}
    {error && <p role="alert">{error}</p>}
  </>;
}

export function AgentOfficeTools({ kind, close }: { kind: OfficeKind; close: () => void }) {
  return <section className="ai-workspace cy-intake"><div className="intake-shell">
    <div className="intake-top"><button onClick={close}>← 업무 도우미</button>
      {process.env.REACT_APP_AGENT_LAB === 'true' && <span>가상 자료 전용 · 로컬 DB</span>}</div>
    <div className="intake-box"><h1>{featureLabels[kind]}</h1>
      {kind === 'notice' ? <Notices /> : kind === 'preflight' ? <Preflight /> : <Application kind={kind} />}</div>
  </div></section>;
}
