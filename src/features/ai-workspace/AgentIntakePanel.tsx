import type {Activity} from './executionTrace';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, FileText } from 'lucide-react';
import { callAgent } from './AgentAccess';
import {recheckLater,retryRead} from './recovery';
import { IntakeTicket, changedFields, missingFields, ReceiptCheck, suggestedTeams, documentUpload, Draft, formatReview, intakeLabel, IntakeKind, Options, Review, Upload, Values } from './intake';
import './agentIntake.css';

const lab = process.env.NODE_ENV === 'development' && process.env.REACT_APP_AGENT_LAB === 'true' &&
  process.env.REACT_APP_USE_EMULATORS === 'true';
const send = <T,>(kind: IntakeKind, data: object) => callAgent<T>({ ...data, kind }, 'aiAgentIntake');
type Files = { file: Upload; bank?: Upload };
type Choice = { id: string; name: string };
const choices = (labels: string[]): Choice[] => labels.map(name => ({ id: name, name }));
const errorMessage = (e: unknown) => e instanceof Error ? e.message : '처리하지 못했습니다. 다시 확인해 주세요.';

function Original({ upload, file, title }: { upload?: Upload; file?: File; title: string }) {
  const [expanded, setExpanded] = useState(false);
  const [local,setLocal]=useState('');
  useEffect(()=>{
    setExpanded(false);
    if(!file||!URL.createObjectURL||!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)||file.size>5242880){
      setLocal('');return;
    }
    const url=URL.createObjectURL(file);
    setLocal(url);
    return ()=>URL.revokeObjectURL(url);
  },[file,upload]);
  if(file?.type==='application/pdf')return local?
    <a className="intake-preview" href={local} target="_blank" rel="noopener noreferrer"><FileText size={18}/> {title} PDF 원본 열기</a>:
    <p>{title} PDF · 선택한 파일과 대조해 주세요.</p>;
  if(!local&&!upload)return null;
  return <button type="button" className="intake-original" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
    <img src={local||(upload?'data:' + upload.contentType + ';base64,' + upload.base64:'')} alt={title} />
    {title} {expanded ? '접기' : '크게 보기'}
  </button>;
}

export function AgentIntakePanel({ kind, onClose, command, activity }: { activity?:Activity; kind: IntakeKind; onClose: (message?:string, ticket?:IntakeTicket) => void; command?:string }) {
  const embedded=command!==undefined;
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
  const [confirmedFile, setConfirmedFile] = useState(false);
  const [selected, setSelected] = useState<File>();
  const [bank, setBank] = useState<File>();
  const lock = useRef(false);
  const session=useRef(0);
  useEffect(()=>{
    const leave=()=>{if(document.hidden)session.current++;};
    document.addEventListener('visibilitychange',leave);
    return ()=>{session.current++;document.removeEventListener('visibilitychange',leave);};
  },[kind]);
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
    setError(''); setBusy(label+' 중'); activity?.stage(label);
    try { await action(); activity?.finish(); }
    catch (e) { activity?.finish('failed','내용과 접수 상태 확인 필요'); setError(errorMessage(e)); }
    finally { lock.current = false; setBusy(''); }
  };
  const fileKey = useRef(0);
  const [similar,setSimilar] = useState(false);
  const [uncertain,setUncertain] = useState(false);
  const [expired,setExpired] = useState(false);
  const [readback,setReadback] = useState<ReceiptCheck>();
  const [ticket,setTicket] = useState<{draftId:string;revision:number}>();
  const [example,setExample] = useState(false);
  const [failedCheck,setFailedCheck] = useState(false);
  const hints = options && command ? suggestedTeams(kind,command,options) : {};
  const missing = missingFields(kind,values);
  const differences = draft&&options ? changedFields(kind,draft.values,values,options) : [];
  const dirty=draft&&!registered;
  useEffect(()=>{
    if(!dirty||!draft)return;
    const timer=window.setTimeout(()=>setExpired(true),Math.max(0,draft.expiresMs-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[dirty,draft]);
  const pick = (file: File|undefined, isBank: boolean) => {
    setConfirmedFile(false); setError(''); setSource(undefined); setExample(false);
    if(isBank)setBank(file);
    else {setSelected(file);if(example)setBank(undefined);}
  };
  const sample = () => run('가상 자료 준비',async()=>{
    setConfirmedFile(false);
    const files=await send<Files>(kind,{action:'sample'});
    setSource(files);setSelected(undefined);setBank(undefined);setExample(true);
    fileKey.current++;
  });
  const analyze = () => run('Gemini 문서 판독', async () => {
    if ((!selected && !source) || !confirmedFile) throw new Error('파일과 전송 동의를 확인해 주세요.');
    if ((selected?.size||0) + (bank?.size || 0) > 6 * 1024 * 1024) throw new Error('첨부파일 합계는 6MB 이하여야 합니다.');
    const files: Files = source || { file: await documentUpload(selected!), ...(bank ? { bank: await documentUpload(bank) } : {}) };
    setSource(files);
    const result = await send<Draft>(kind, { action: 'analyze', consent:true, ...files });
    activity?.finish('waiting','판독 초안 검토 필요');
    setDraft(result); setReview(undefined); setApproved(false); setExpired(false);
    setValues({ ...result.values, ...hints });
  });
  const identity = { draftId: draft?.draftId, revision: draft?.revision };
  const preview = () => run('등록 값과 중복 여부 확인', async () => {
    if (!draft || missing.length || expired) return;
    const result = await send<Review>(kind, { ...identity, action: 'review', values });
    setDraft({ ...draft, revision: result.revision });
    activity?.finish('waiting','직접 승인 전 · 미등록');
    setReview(result); setApproved(false); setSimilar(false);
  });
  const edit = () => run('이전 확인 번호 해제',async()=>{
    if(!draft||!review||uncertain)return;
    setApproved(false); setSimilar(false);
    const {revision}=await send<{revision:number}>(kind,{...identity,action:'edit'});
    setDraft({...draft,revision});setReview(undefined);
  });
  const reset = () => {
    setSource(undefined); setSelected(undefined); setBank(undefined); setConfirmedFile(false); fileKey.current++;
    setValues({}); setDraft(undefined); setReview(undefined); setApproved(false); setError(''); setSimilar(false);
    setExpired(false);setExample(false);setUncertain(false);setFailedCheck(false);
  };
  const verify = async (ref:{draftId:string;revision:number}, failure?:unknown,attempt=session.current) => {
    if(failure)activity?.finish('attention','응답 확인 불가 · 재등록 없이 대조');
    activity?.stage('접수 번호와 원장 재대조');
    setBusy('접수 번호로 원장 대조 중');
    const check=()=>{
      if(attempt!==session.current||document.hidden)throw Error('화면을 다시 확인하세요.');
    };
    const read=async()=>{
      const current=await retryRead(()=>send<ReceiptCheck>(kind,{...ref,action:'status'}),check,setBusy);
      if(current.id!=='agent-'+ref.draftId||typeof current.registered!=='boolean')throw new Error();
      return current;
    };
    let result:ReceiptCheck;
    try{
      result=await read();
      if(!ticket&&(!result.registered||result.matches)){
        const wasRegistered=result.registered;
        setBusy('잠시 후 같은 접수 번호로 원장을 다시 확인합니다.');
        await recheckLater(check);
        result=await read();
        // A disappearing record cannot release the approval for another write.
        if(wasRegistered&&!result.registered)throw new Error();
      }
      if(ticket&&!result.registered)throw new Error();
    }catch{
      activity?.finish('attention','처리 상태 재확인 필요');
      setFailedCheck(true);
      throw new Error('등록 결과를 아직 확인할 수 없습니다. 새로 등록하지 말고 같은 번호로 상태를 다시 확인해 주세요.');
    }
    setFailedCheck(false);
    if(!result.registered){
      setUncertain(false);setApproved(false);setSimilar(false);
      throw new Error(failure ? errorMessage(failure) : '현재 원장에 등록되지 않았습니다. 내용을 다시 확인해 주세요.');
    }
    activity?.finish(result.matches?'done':'attention',result.matches?'등록 번호와 원장 일치':'등록 내역 재확인 필요');
    setTicket(ref);setRegistered(result.id);setReadback(result);reset();
  };
  const confirm = () => run('승인 내용 등록 요청', async () => {
    if (!draft || !review || !approved || !source || (review.similar&&!similar) || expired || uncertain) return;
    const ref={draftId:draft.draftId,revision:draft.revision};
    const attempt=session.current;
    setUncertain(true);
    let failure:unknown;
    try{
      await send(kind, {
        ...ref, action: 'approve', confirmation: review.confirmation, values: review.values,
        confirmed: true, similarConfirmed:similar, ...(receipt ? { file: source.file } : {}),
      });
    }catch(e){failure=e;}
    // A lost response does not mean the transaction failed. Never retry a write here.
    await verify(ref,failure,attempt);
  });
  const cancel = (exit = false) => run('초안 취소', async () => {
    if(uncertain)return;
    if (draft&&!expired) await send(kind, { ...identity, action: 'cancel' });
    reset(); setLeaving(false);
    if (exit) onClose(draft?'초안을 취소했습니다. 등록하지 않았습니다.':'');
  });
  const back=()=>{
    const reference=ticket||(uncertain&&draft?{draftId:draft.draftId,revision:draft.revision}:undefined);
    onClose(registered?destination+' 등록 번호 '+registered+
    (readback?.matches&&!failedCheck?' · 원장 일치':' · 원장 재확인 필요'):uncertain&&draft?'등록 여부 확인 필요 · 접수 번호 agent-'+draft.draftId:'',reference?{kind,...reference}:undefined);
  };
  const status=()=>run('원장 재조회',async()=>{
    if(ticket)await verify(ticket);
    else if(draft)await verify({draftId:draft.draftId,revision:draft.revision});
  });
  const change = (key: string, value: string | number) => setValues(prev => ({ ...prev, [key]: value }));
  const input = (key: string, name: string, type = 'text', max = 80) =>
    <label>{name}<input autoComplete="off" type={type} maxLength={max} value={values[key] ?? ''}
      {...(type === 'number' ? { min: 1, max: 1000000000, inputMode: 'numeric' } as const : {})}
      onChange={e => change(key, type === 'number' && e.target.value ? Number(e.target.value) : e.target.value)} /></label>;
  const select = (key: string, name: string, list: Choice[]) =>
    <label>{name}<select value={values[key] ?? ''} onChange={e => change(key, e.target.value)}><option value="">선택해 주세요</option>
      {list.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>;
  const filePick = (name: string, isBank=false) => <label>{name}
    <input key={fileKey.current} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => {
      pick(e.target.files?.[0],isBank);
    }} /></label>;
  return <section className={embedded?'cy-intake cy-intake--chat':'ai-workspace cy-intake'} aria-label={intakeLabel[kind]}>
    <div className="intake-shell">
      <div className="intake-top">
        {embedded&&<h2 tabIndex={-1} ref={heading}>{intakeLabel[kind]}</h2>}
        {!(embedded&&registered)&&<button type="button" disabled={!!busy} onClick={() => draft&&!uncertain&&!expired ? setLeaving(true) : back()}>
          <ArrowLeft size={16} /> {embedded?(uncertain?'결과 확인 보류':'닫기'):'업무 도우미'}</button>}
        {!embedded&&<span>{lab ? '가상 자료 전용 · 로컬 DB' : 'Gemini 문서 분석'}</span>}
      </div>
      {!embedded&&<h1 tabIndex={-1} ref={heading}>{intakeLabel[kind]}</h1>}
      <ol className="intake-progress">{['자료 선택', '초안 수정', '최종 확인', '등록 완료'].map((title, i) =>
        <li key={title} aria-current={step === i ? 'step' : undefined}>{i < step ? <Check size={16} /> : i + 1} {title}</li>)}</ol>
      {leaving && <div className="intake-box" role="alert">
        <strong>돌아가면 작성 중인 초안이 취소됩니다.</strong>
        <div className="intake-buttons">
          <button type="button" disabled={!!busy} onClick={() => setLeaving(false)}>계속 작성</button>
          <button type="button" disabled={!!busy} onClick={() => void cancel(true)}>초안 취소 후 돌아가기</button>
        </div>
      </div>}
      {registered ? <div className="intake-box intake-receipt" role="status">
        <h2>{lab ? '가상 ' : ''}{destination}에 등록했습니다</h2>
        <p>등록 번호 {registered}</p>
        {readback?.matches&&readback.values&&!failedCheck?
          <><p className="intake-ok"><Check size={17}/> 승인한 내용과 원장이 일치합니다.</p>
            <details><summary>저장된 내용 보기</summary><dl>{formatReview(kind, readback.values).map(([label,value])=>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></details></>:
          !failedCheck&&<p className="intake-note">현재 원장과 승인한 내용이 다릅니다. 다시 등록하지 말고 원장을 확인해 주세요.</p>}
        {error&&<p role="alert" className="ai-workspace__error">{error}</p>}
        {busy&&<p>{busy}…</p>}
        <div className="intake-buttons">
          <button type="button" className="intake-primary" disabled={!!busy} onClick={()=>void status()}>원장 다시 확인</button>
          {!embedded&&<button type="button" disabled={!!busy} onClick={()=>{setTicket(undefined);setReadback(undefined);setRegistered('');reset();}}>한 건 더 등록</button>}
          <button type="button" disabled={!!busy} onClick={back}>{embedded?'대화 계속하기':'업무 도우미로 돌아가기'}</button>
        </div></div> :
        <div className="intake-grid" hidden={leaving && !error}>
          <aside className="intake-box">
            <h2>{(source||selected) ? '첨부한 자료' : '문서 한 건으로 시작하세요'}</h2>
            {(source||selected)&&<Original file={selected} upload={source?.file} title={receipt?'영수증':'신분증'}/>}
            {(source?.bank||bank)&&<Original file={bank} upload={source?.bank} title="통장"/>}
            <p>{receipt ? '사용팀과 청구팀을 구분해 주세요. 승인하면 영수증 원본을 경비에 첨부합니다.' :
              '신분증과 통장 원본은 등록하지 않습니다. 주민번호를 가리고, 연락처와 계좌번호를 확인해 주세요.'}</p>
            <p>동의 후 선택한 파일만 Gemini API로 보냅니다. 증빙과 판독값은 채팅 기록에 남기지 않습니다.</p>
            {lab && <p className="intake-note">실제 영수증이나 신분증을 올리지 마세요.</p>}
          </aside>
          <div className="intake-box">
            {!draft && <fieldset disabled={!!busy || !options}>
              <h2>파일에서 초안 만들기</h2>
              {lab&&<button type="button" className="intake-sample" onClick={()=>void sample()}>
                <FileText size={17}/> {example?'다른 가상 자료로 바꾸기':receipt?'가상 영수증 불러오기':'가상 신분증 불러오기'}
              </button>}
              {example&&<p className="intake-ok">연습용 {receipt?'영수증':'신분증'} 한 장을 선택했습니다.</p>}
              {filePick(receipt ? '영수증' : '신분증')}
              {!receipt && !example && filePick('통장 사본 (선택)',true)}
              <p>JPG · PNG · WEBP · PDF / 각 5MB, 합계 6MB 이하</p>
              <label className="intake-check"><input type="checkbox" checked={confirmedFile} onChange={e => setConfirmedFile(e.target.checked)} />
                {lab ? '가상 자료임을 확인하고 Gemini 분석에 동의합니다.' : '처리 권한이 있는 자료이며 Gemini 분석에 동의합니다.'}</label>
              <button type="button" className="intake-primary" disabled={(!selected&&!source) || !confirmedFile} onClick={() => void analyze()}>첨부파일 분석</button>
            </fieldset>}
            {draft&&uncertain&&<div className="intake-note">
              <p>접수 번호 agent-{draft.draftId}</p>
              <button type="button" disabled={!!busy} onClick={()=>void status()}>등록 상태 다시 확인</button>
            </div>}
            {draft && options && !uncertain && <fieldset disabled={!!busy || leaving || expired}>
              <h2>{review ? destination + ' 등록 전 확인' : 'AI 초안 · 아직 미등록'}</h2>
              {expired&&<p className="intake-note" role="alert">검토 시간이 지났습니다. 닫고 새로 요청해 주세요.</p>}
              {differences.length>0&&<div className="intake-note"><strong>판독값에서 수정한 항목</strong>
                {differences.map(d=><div key={d.label}>{d.label} · {d.before} → {d.after}</div>)}</div>}
              {!review ? <>
                <p>{draft.model} · {new Date(draft.expiresMs).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}까지 검토 가능</p>
                {draft.warnings.length > 0 && <ul className="intake-note">{draft.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul>}
                {!receipt && <p>소속회사 · {options.company?.name}</p>}
                {!!Object.keys(hints).length&&<p>요청에 적힌 팀을 선택했습니다. 맞는지 확인해 주세요.</p>}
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
                <p className={review.similar?'intake-note':'intake-ok'}>{review.similar?
                  (receipt?'사용팀·사용일·금액이 같은 경비':'이름이 같은 작업자')+' '+review.similar+'건이 있습니다.':
                  '원장 대조 완료 · 중복 후보 없음'}</p>
                {!!review.similar&&<label className="intake-check"><input type="checkbox" checked={similar}
                  onChange={e=>setSimilar(e.target.checked)}/>기존 내역과 다른 건임을 확인했습니다.</label>}
                <dl>{formatReview(kind, review.values).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                {!receipt && review.values.accountHolder && review.values.accountHolder !== review.values.name && <p className="intake-note">성명과 예금주가 다릅니다. 위임 여부를 확인해 주세요.</p>}
                <label className="intake-check"><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} />
                  원본과 대조했고 {lab ? '가상 ' : ''}{destination}에 등록할 내용을 확인했습니다.</label>
              </>}
              {!review&&<p className={missing.length?'intake-missing':'intake-ok'}>{missing.length?
                '더 필요한 정보 · '+missing.join(', '):'필수 항목을 입력했습니다. 중복 여부를 확인해 주세요.'}</p>}
              {review?.requestId&&<p>접수 번호 {review.requestId} · 아직 미등록</p>}
              <div className="intake-buttons">
                {review ? <><button className="intake-primary" type="button" disabled={!approved||(!!review.similar&&!similar)} onClick={() => void confirm()}>승인 후 등록</button>
                  <button type="button" onClick={() => void edit()}>다시 수정</button></> :
                  <button type="button" className="intake-primary" disabled={!!missing.length} onClick={() => void preview()}>등록 내용 확인</button>}
                <button type="button" onClick={() => void cancel(embedded)}>초안 취소</button>
              </div>
            </fieldset>}
            {(busy || (!options && !error)) && <p role="status">{busy || '등록 설정 확인 중'}…</p>}
            {error && <p role="alert" className="ai-workspace__error">{error}</p>}
          </div>
        </div>}
    </div>
  </section>;
}

// Keep only a receipt reference in conversation state. Read values on demand with fresh authorization.
export function IntakeResult({ticket}:{ticket:IntakeTicket}){
  const [view,setView]=useState<ReceiptCheck>();
  const [checking,setChecking]=useState(false);
  const [error,setError]=useState('');
  const show=async()=>{
    if(checking)return;
    if(view){setView(undefined);return;}
    setChecking(true);setError('');
    try{
      const result=await send<ReceiptCheck>(ticket.kind,{action:'status',draftId:ticket.draftId,revision:ticket.revision});
      if(result.id!=='agent-'+ticket.draftId)throw new Error('접수 번호가 달라 열 수 없습니다.');
      if(!result.registered)setError('현재 미등록입니다. 처리 중일 수 있으니 잠시 후 다시 확인해 주세요.');
      else setView(result);
    }catch(e){setError(errorMessage(e));}
    finally{setChecking(false);}
  };
  return <div className="cy-intake intake-lookup">
    <button type="button" disabled={checking} aria-expanded={!!view} onClick={()=>void show()}>
      <FileText size={16} aria-hidden="true"/>{checking?'권한 확인 중':view?'원장 닫기':ticket.kind==='receipt'?'등록 경비 원장 보기':'등록 작업자 원장 보기'}
    </button>
    {view&&<div className="intake-box">{view.matches&&view.values?
      <><strong>등록 완료 · 원장 일치</strong><dl>{formatReview(ticket.kind,view.values).map(([label,value])=>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></>:
      <p role="status">등록 후 원장이 달라졌습니다. 기존 등록 내역을 확인해 주세요.</p>}</div>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}
