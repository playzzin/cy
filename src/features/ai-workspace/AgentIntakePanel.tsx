import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, FileText, ScanLine } from 'lucide-react';
import { callAgent } from './AgentAccess';
import { documentUpload, Draft, formatReview, intakeLabel, IntakeKind, Options, Review, Upload, Values } from './intake';
import './agentIntake.css';

const lab = process.env.NODE_ENV === 'development' && process.env.REACT_APP_AGENT_LAB === 'true' &&
  process.env.REACT_APP_USE_EMULATORS === 'true';
const send = <T,>(kind: IntakeKind, data: object) => callAgent<T>({ ...data, kind }, 'aiAgentIntake');
type Files = { file: Upload; bank?: Upload };
type Choice = { id: string; name: string };
const choices = (labels: string[]): Choice[] => labels.map(name => ({ id: name, name }));
const errorMessage = (e: unknown) => e instanceof Error ? e.message : '처리하지 못했습니다. 다시 확인해 주세요.';

function Original({ upload, title }: { upload: Upload; title: string }) {
  const [expanded, setExpanded] = useState(false);
  if (upload.contentType === 'application/pdf') return <p><FileText size={18} /> {title} PDF · 선택한 파일과 대조해 주세요.</p>;
  return <button type="button" className="intake-original" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
    <img src={'data:' + upload.contentType + ';base64,' + upload.base64} alt={title} />
    {title} {expanded ? '접기' : '크게 보기'}
  </button>;
}

export function AgentIntakePanel({ kind, onClose }: { kind: IntakeKind; onClose: () => void }) {
  const receipt = kind === 'receipt';
  const [options, setOptions] = useState<Options>();
  const [source, setSource] = useState<Files>();
  const [draft, setDraft] = useState<Draft>();
  const [review, setReview] = useState<Review>();
  const [values, setValues] = useState<Values>({});
  const [approved, setApproved] = useState(false);
  const [registered, setRegistered] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [sample, setSample] = useState(false);
  const [confirmedFile, setConfirmedFile] = useState(false);
  const [selected, setSelected] = useState<File>();
  const [bank, setBank] = useState<File>();
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = registered ? 3 : review ? 2 : draft ? 1 : 0;
  const destination = receipt ? '경비 원장' : '작업자 DB';
  useEffect(() => {
    let active = true;
    send<Options>(kind, { action: 'options' }).then(result => { if (active) setOptions(result); })
      .catch(e => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [kind]);
  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => {
    if (!draft || registered) return;
    const leave = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [draft, registered]);
  const run = async (label: string, action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setError(''); setBusy(label);
    try { await action(); }
    catch (e) { setError(errorMessage(e)); }
    finally { lock.current = false; setBusy(''); }
  };
  const analyze = (demo: boolean) => run('Gemini가 문서를 읽고 있습니다', async () => {
    let files: Files;
    if (demo && lab) {
      const { demoDocument } = await import('./intakeDemo');
      const suffix = String(Math.floor(Math.random() * 9000) + 1000);
      files = { file: demoDocument(kind, suffix), ...(!receipt ? { bank: demoDocument('bank', suffix) } : {}) };
    } else {
      if (!selected || !confirmedFile) throw new Error('파일과 전송 동의를 확인해 주세요.');
      if (selected.size + (bank?.size || 0) > 6 * 1024 * 1024) throw new Error('첨부파일 합계는 6MB 이하여야 합니다.');
      files = { file: await documentUpload(selected), ...(bank ? { bank: await documentUpload(bank) } : {}) };
    }
    setSource(files);
    const result = await send<Draft>(kind, { action: 'analyze', ...files });
    setDraft(result); setSample(demo); setReview(undefined); setApproved(false);
    setValues({ ...result.values, ...(demo ? { teamId: 't1', ...(receipt ? { chargeToTeamId: 't1' } : { unitPrice: 180000, payType: '일급제' }) } : {}) });
  });
  const identity = { draftId: draft?.draftId, revision: draft?.revision };
  const preview = () => run('등록 값과 중복 여부 확인 중', async () => {
    if (!draft) return;
    const result = await send<Review>(kind, { ...identity, action: 'review', values });
    setDraft({ ...draft, revision: result.revision });
    setReview(result); setApproved(false);
  });
  const reset = () => {
    setSource(undefined); setSelected(undefined); setBank(undefined); setConfirmedFile(false);
    setValues({}); setDraft(undefined); setReview(undefined); setApproved(false); setSample(false); setError('');
  };
  const confirm = () => run('승인한 내용을 등록하고 있습니다', async () => {
    if (!review || !approved || !source) return;
    const result = await send<{ id: string; registered: boolean }>(kind, {
      ...identity, action: 'approve', confirmation: review.confirmation, values: review.values, confirmed: true,
      ...(receipt ? { file: source.file } : {}),
    });
    if (!result.registered) throw new Error('등록 결과를 다시 확인해 주세요.');
    setRegistered(result.id); reset();
  });
  const cancel = (exit = false) => run('초안 취소 중', async () => {
    if (draft) await send(kind, { ...identity, action: 'cancel' });
    reset(); setLeaving(false);
    if (exit) onClose();
  });
  const change = (key: string, value: string | number) => setValues(prev => ({ ...prev, [key]: value }));
  const input = (key: string, name: string, type = 'text', max = 80) =>
    <label>{name}<input autoComplete="off" type={type} maxLength={max} value={values[key] ?? ''}
      {...(type === 'number' ? { min: 1, max: 1000000000, inputMode: 'numeric' } as const : {})}
      onChange={e => change(key, type === 'number' && e.target.value ? Number(e.target.value) : e.target.value)} /></label>;
  const select = (key: string, name: string, list: Choice[]) =>
    <label>{name}<select value={values[key] ?? ''} onChange={e => change(key, e.target.value)}><option value="">선택해 주세요</option>
      {list.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>;
  const filePick = (name: string, pick: (file?: File) => void) => <label>{name}
    <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => {
      setConfirmedFile(false); setSource(undefined); pick(e.target.files?.[0]);
    }} /></label>;
  return <section className="ai-workspace cy-intake" aria-label={intakeLabel[kind]}>
    <div className="intake-shell">
      <div className="intake-top">
        <button type="button" disabled={!!busy} onClick={() => draft ? setLeaving(true) : onClose()}><ArrowLeft size={16} /> 업무 도우미</button>
        <span>{lab ? '가상 자료 전용 · 로컬 DB' : 'Gemini 문서 분석'}</span>
      </div>
      <h1 tabIndex={-1} ref={heading}>{intakeLabel[kind]}</h1>
      <ol className="intake-progress">{['자료 선택', '초안 수정', '최종 확인', '등록 완료'].map((title, i) =>
        <li key={title} aria-current={step === i ? 'step' : undefined}>{i < step ? <Check size={16} /> : i + 1} {title}</li>)}</ol>
      {leaving && <div className="intake-box" role="alert">
        <strong>돌아가면 작성 중인 초안이 취소됩니다.</strong>
        <div className="intake-buttons">
          <button type="button" disabled={!!busy} onClick={() => setLeaving(false)}>계속 작성</button>
          <button type="button" disabled={!!busy} onClick={() => void cancel(true)}>초안 취소 후 돌아가기</button>
        </div>
      </div>}
      {registered ? <div className="intake-box" role="status">
        <h2>{lab ? '가상 ' : ''}{destination}에 등록했습니다</h2><p>등록 번호 {registered}</p>
        <div className="intake-buttons"><button type="button" className="intake-primary" onClick={() => setRegistered('')}>한 건 더 등록</button>
          <button type="button" onClick={onClose}>업무 도우미로 돌아가기</button></div></div> :
        <div className="intake-grid" hidden={leaving && !error}>
          <aside className="intake-box">
            <h2>{source ? '첨부한 자료' : '문서 한 건으로 시작하세요'}</h2>
            {source && <><Original upload={source.file} title={receipt ? '영수증' : '신분증'} />
              {source.bank && <Original upload={source.bank} title="통장" />}</>}
            <p>{receipt ? '사용팀과 청구팀을 구분해 주세요. 승인하면 영수증 원본을 경비에 첨부합니다.' :
              '신분증과 통장 원본은 등록하지 않습니다. 주민번호를 가리고, 연락처와 계좌번호를 확인해 주세요.'}</p>
            <p>파일은 Gemini API로 전송됩니다. 대화 기록에 남기지 않습니다.</p>
            {lab && <p className="intake-note">연습용 화면입니다. 실제 영수증이나 신분증을 올리지 마세요.</p>}
          </aside>
          <div className="intake-box">
            {!draft && <fieldset disabled={!!busy || !options}>
              {lab && <div className="intake-demo">
                <h2>가상 자료로 체험</h2>
                <p>{receipt ? '식대 영수증 1장' : '작업자 신분증과 통장 각 1장'}을 만들어 Gemini로 분석합니다.</p>
                <button type="button" className="intake-primary" onClick={() => void analyze(true)}><ScanLine size={18} />{receipt ? '가상 영수증 분석' : '가상 신분증·통장 분석'}</button>
              </div>}
              <h2>파일에서 초안 만들기</h2>
              {filePick(receipt ? '영수증' : '신분증', setSelected)}
              {!receipt && filePick('통장 사본 (선택)', setBank)}
              <p>JPG · PNG · WEBP · PDF / 각 5MB, 합계 6MB 이하</p>
              <label className="intake-check"><input type="checkbox" checked={confirmedFile} onChange={e => setConfirmedFile(e.target.checked)} />
                {lab ? '가상 자료임을 확인하고 Gemini 분석에 동의합니다.' : '처리 권한이 있는 자료이며 Gemini 분석에 동의합니다.'}</label>
              <button type="button" disabled={!selected || !confirmedFile} onClick={() => void analyze(false)}>첨부파일 분석</button>
            </fieldset>}
            {draft && options && <fieldset disabled={!!busy || leaving}>
              <h2>{review ? destination + ' 등록 전 확인' : 'AI 초안 · 아직 미등록'}</h2>
              {!review ? <>
                <p>{draft.model} · {new Date(draft.expiresMs).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}까지 검토 가능</p>
                {sample && <p className="intake-note">연습용으로 {receipt ? '사용팀과 청구팀' : '소속팀과 급여 구분, 단가'}을 미리 선택했습니다.</p>}
                {draft.warnings.length > 0 && <ul className="intake-note">{draft.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul>}
                {!receipt && <p>소속회사 · {options.company?.name}</p>}
                <div className="intake-fields">
                  {select('teamId', receipt ? '사용팀' : '소속팀', options.teams)}
                  {receipt ? <>
                    {select('chargeToTeamId', '청구팀', options.teams)}
                    {input('date', '사용일', 'date')}{input('amount', '결제 금액 (원)', 'number')}
                    {select('category', '경비 구분', options.categories.map(c => ({ id: c.id, name: c.label })))}
                    {select('paymentMethod', '결제수단', choices(['현찰','개인카드','계좌이체']))}
                    {input('description', '사용 내역', 'text', 200)}{input('memo', '메모 (선택)', 'text', 1000)}
                  </> : <>
                    {input('name', '성명')}{input('contact', '연락처', 'tel', 20)}{input('address', '주소', 'text', 300)}
                    {select('payType', '급여 구분', choices(['일급제','주급제','월급제','지원팀','용역팀','가지급']))}
                    {input('unitPrice', '단가 (원)', 'number')}
                    <p>계좌는 선택 사항입니다. 입력할 때는 세 항목을 모두 채워 주세요.</p>
                    {input('bankName', '은행')}{input('accountHolder', '예금주')}{input('accountNumber', '계좌번호', 'text', 30)}
                  </>}
                </div>
              </> : <>
                <dl>{formatReview(kind, review.values).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                {!receipt && review.values.accountHolder && review.values.accountHolder !== review.values.name && <p className="intake-note">성명과 예금주가 다릅니다. 위임 여부를 확인해 주세요.</p>}
                <label className="intake-check"><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} />
                  원본과 대조했고 {lab ? '가상 ' : ''}{destination}에 등록할 내용을 확인했습니다.</label>
              </>}
              <div className="intake-buttons">
                {review ? <><button className="intake-primary" type="button" disabled={!approved} onClick={() => void confirm()}>승인 후 등록</button>
                  <button type="button" onClick={() => { setReview(undefined); setApproved(false); setError(''); }}>다시 수정</button></> :
                  <button type="button" className="intake-primary" onClick={() => void preview()}>등록 내용 확인</button>}
                <button type="button" onClick={() => void cancel()}>초안 취소</button>
              </div>
            </fieldset>}
            {(busy || (!options && !error)) && <p role="status">{busy || '등록 설정 확인 중'}…</p>}
            {error && <p role="alert" className="ai-workspace__error">{error}</p>}
          </div>
        </div>}
    </div>
  </section>;
}
