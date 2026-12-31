import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowUpRight,Check,CheckCircle2,ChevronRight,FileCheck2,Files,History,Landmark,RefreshCw,ScanLine,ShieldCheck,UserCheck,X,ZoomIn} from 'lucide-react';
import {contact,Draft,examples,Preview,query,Registration,reviewerUrl,reviewLabel,Settings,when,WorkerChoice} from './workerRequestModel';
import './workerApplication.css';

const source=(doc:Preview)=>'data:'+doc.contentType+';base64,'+doc.base64;
const docTitle=(doc:Preview)=>doc.kind==='identity'?'가상 신분증':'가상 통장';
const errorText=(e:unknown)=>e instanceof Error?e.message:'일시적인 오류입니다. 다시 확인해 주세요.';
type Mode='start'|'review'|'history';

export function WorkerApplication({close}:{close:()=>void}){
  const [settings,setSettings]=useState<Settings>();
  const [team,setTeam]=useState('');
  const [example,setExample]=useState<WorkerChoice>('normal');
  const [bank,setBank]=useState(true);
  const [mode,setMode]=useState<Mode>('start');
  const [draft,setDraft]=useState<Draft>();
  const [confirmed,setConfirmed]=useState(false),[extra,setExtra]=useState(false);
  const [busy,setBusy]=useState(''),[error,setError]=useState('');
  const [rows,setRows]=useState<Registration[]>([]);
  const [receipt,setReceipt]=useState('');
  const [reload,setReload]=useState(0);
  const [image,setImage]=useState<Preview>();
  const preview=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null);
  const lock=useRef(false),alive=useRef(true);
  const forced=example==='mismatch'||example==='partial';
  const includeBank=forced||bank;
  useEffect(()=>{
    let current=true;
    alive.current=true;
    const load=async()=>{
      try{
        const data=await query<Settings>('options');
        if(current){setSettings(data);setTeam(data.teams.length===1?data.teams[0].id:'');}
      }catch(e){if(current)setError(errorText(e));}
    };
    void load();
    return ()=>{current=false;alive.current=false;};
  },[reload]);
  useEffect(()=>{if(image)preview.current?.showModal();},[image]);
  const go=(next:Mode)=>{
    setMode(next);
    heading.current?.focus({preventScroll:true});
    heading.current?.scrollIntoView?.({block:'start'});
  };
  const run=async(label:string,task:()=>Promise<void>)=>{
    if(lock.current)return;
    lock.current=true;setBusy(label);setError('');
    try{await task();}
    catch(e){if(alive.current)setError(errorText(e));}
    finally{lock.current=false;if(alive.current)setBusy('');}
  };
  const analyze=()=>run('Gemini가 가상 서류를 판독하고 있습니다',async()=>{
    const result=await query<Draft>('analyze',{teamId:team,scenario:example,bank:includeBank});
    if(!alive.current)return;
    setDraft(result);setConfirmed(false);setExtra(false);setReceipt('');
    go('review');
  });
  const start=()=>run('연습 서류 준비 중',async()=>{
    if(draft?.draftId)await query('cancel',{draftId:draft.draftId});
    setDraft(undefined);setConfirmed(false);setExtra(false);setReceipt('');setExample('normal');go('start');
    const data=await query<Settings>('options');
    setSettings(data);
    if(!data.teams.some(t=>t.id===team))setTeam(data.teams.length===1?data.teams[0].id:'');
  });
  const refreshRows=async(id:string)=>{
    setRows([]);
    const list=await query<Registration[]>('history');
    if(!alive.current)return;
    setRows(list);go('history');
    if(id&&!list.some(r=>r.id===id))setError('이번 신청이 목록에 보이지 않습니다. 다시 신청하지 말고 상태 새로고침 후 접수번호로 사무실에 확인하세요.');
  };
  const history=()=>run('접수 상태 확인 중',()=>refreshRows(receipt));
  useEffect(()=>{
    if(mode!=='history'||busy||!rows.some(r=>r.status==='pending'))return;
    // Recheck on return from the separate reviewer tab. Don't poll or send another application.
    const onReturn=()=>{if(document.visibilityState==='visible')void history();};
    document.addEventListener('visibilitychange',onReturn);
    return ()=>document.removeEventListener('visibilitychange',onReturn);
  });
  const matched=receipt&&rows.some(r=>r.id===receipt&&['pending','approved','rejected','unverified'].includes(r.status));
  const allowed=!!draft?.draftId&&!!draft.confirmation&&!draft.gaps.length&&(!draft.supplement||extra);
  const submit=()=>run('선택한 팀으로 신청 중',async()=>{
    if(!confirmed||!draft||!allowed)return;
    setConfirmed(false);
    const result=await query<{id:string}>('submit',{draftId:draft.draftId,confirmation:draft.confirmation,confirmed:true,contactConfirmed:extra});
    setSettings(prev=>prev?{...prev,repeatTeam:team}:prev);
    setExample('normal');setDraft(undefined);setRows([]);setReceipt(result.id);go('history');
    await refreshRows(result.id);
  });
  const pending=!!busy;
  const returnTo=()=>{
    if(mode==='history'){setError('');setReceipt('');go(draft?'review':'start');return;}
    if(mode==='review'){void start();return;}
    close();
  };
  return <section className="wq" aria-label="팀 작업자 등록 신청" aria-busy={pending}>
    <nav>
      <button disabled={pending} onClick={returnTo}><ArrowLeft size={17}/>{mode==='start'?'AI 업무 도우미':mode==='history'&&draft?'서류 검토':'신청 화면'}</button>
      <span><ShieldCheck size={15}/>가상 자료 전용</span>
      <button disabled={pending||!settings} onClick={history}>{mode==='history'?<><RefreshCw size={16}/>상태 새로고침</>:<><History size={16}/>내 신청 내역</>}</button>
    </nav>
    <header>
      <div><small>청연 ERP · 인력 관리</small>
        <h1 tabIndex={-1} ref={heading}>{mode==='history'?'내 신청 내역':'팀 작업자 등록 신청'}</h1>
      </div>
      <ol>{['서류 선택','판독 확인','접수 내역'].map((step,i)=><li key={step} aria-current={['start','review','history'][i]===mode?'step':undefined}><b>{i+1}</b>{step}</li>)}</ol>
    </header>
    {!error&&!settings&&<p role="status">직책 권한과 소속 확인 중…</p>}
    {error&&<div role="alert" className="wq-alert">{error}
      {!settings&&<button onClick={()=>{setError('');setReload(n=>n+1);}}>다시 확인</button>}
      {mode==='review'&&<p>접수 결과가 불확실하면 내 신청 내역을 먼저 확인하세요. 같은 검토 화면에서 재시도하면 기존 번호를 사용합니다.</p>}</div>}
    {busy&&<p role="status" className="wq-progress">{busy}…</p>}
    {settings&&mode==='start'&&<div className="wq-columns">
      <div className="wq-box">
        <h2>연습할 서류 선택</h2>
        <p>실제 개인정보 없이 신청 과정을 체험합니다. 서버가 만든 연습 서류만 Gemini로 판독합니다.</p>
        <div className="wq-team"><div><small>소속 회사</small><strong>{settings.company}</strong></div>
          <label>신청팀<select value={team} disabled={pending} onChange={e=>{setTeam(e.target.value);setExample('normal');}}>
            <option value="">소속팀 선택</option>{settings.teams.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label></div>
        <div className="wq-examples" role="group" aria-label="가상 서류 종류">
          {examples.map(x=>{
            const locked=x.id==='repeat'&&(!team||settings.repeatTeam!==team);
            return <button aria-pressed={example===x.id} disabled={pending||locked} key={x.id} onClick={()=>setExample(x.id)}>
              <strong>{x.title}</strong><span>{locked?'첫 신청 접수 후 이용 가능':x.note}</span>
              {x.id===example&&<CheckCircle2 size={18}/>}</button>;
          })}
        </div>
        <label className="wq-line"><input type="checkbox" checked={includeBank} disabled={pending||forced} onChange={e=>setBank(e.target.checked)}/>
          <Landmark size={18}/>가상 통장도 함께 판독{forced?' (필수)':' (선택)'}</label>
        <button className="wq-primary" disabled={!team||pending} onClick={analyze}>
          <ScanLine size={19}/>{pending?'처리 중…':'가상 서류 '+(includeBank?'2':'1')+'장 판독'}</button>
      </div>
      <aside className="wq-guide">
        <div className="wq-art" aria-hidden="true"><span><Landmark/></span><span><UserCheck/></span><i><Check/></i></div>
        <h2>신청부터 첫 배정 준비까지</h2>
        <div><Files/><p><b>서류 대조</b>이름과 연락처, 계좌를 원본과 확인합니다. 미기재 정보는 추측하지 않습니다.</p></div>
        <div><FileCheck2/><p><b>사무실 검토</b>신청자가 내용을 확인한 뒤 별도 담당자가 급여 조건을 확인하고 승인합니다.</p></div>
        <div><UserCheck/><p><b>첫 배정 준비</b>작업자 ID와 소속팀, 증빙 연결을 다시 확인합니다. 현장 배정과 계정 연결은 담당자가 진행합니다.</p></div>
      </aside>
    </div>}
    {mode==='review'&&draft&&<div className="wq-columns">
      <div className="wq-box">
        <h2>{draft.company} · {draft.teamName}</h2>
        <div className="wq-proofs">{draft.docs.map(d=><button key={d.kind} onClick={()=>setImage(d)}>
          <img alt="" src={source(d)}/><span><ZoomIn size={16}/>{docTitle(d)} 확대</span></button>)}</div>
        <dl>{[
          ['성명',draft.fields.name],['본인 연락처',extra?draft.supplement:draft.fields.contact],
          ['주소',draft.fields.address],...(draft.docs.length===2?[
            ['은행',draft.fields.bankName],['예금주',draft.fields.accountHolder],['계좌번호',draft.fields.accountNumber]]:[])
        ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value?(label==='본인 연락처'?contact(value):value):'확인 필요'}</dd></div>)}</dl>
        {draft.docs.length===1&&<p>통장 미첨부 · 계좌 정보 없이 신청합니다.</p>}
        <button disabled={pending} onClick={start}>다른 서류 선택</button>
      </div>
      <aside className="wq-box">
        <h2>{draft.gaps.length?'신청 보류':draft.supplement&&!extra?'연락처 확인 필요':'신청 전 최종 확인'}</h2>
        {!!draft.gaps.length&&<div className="wq-alert" role="alert">{draft.gaps.map(g=><p key={g}>{g}</p>)}</div>}
        {!!draft.supplement&&<div className="wq-alert"><p>신분증에 연락처가 없습니다.</p>
          <p>가상 본인 확인 메모 <strong>{contact(draft.supplement)}</strong></p>
          <label className="wq-line"><input type="checkbox" disabled={pending||!!draft.gaps.length} checked={extra}
            onChange={e=>{setExtra(e.target.checked);setConfirmed(false);}}/>메모와 대조한 연락처 사용</label></div>}
        {!draft.gaps.length&&<><p className="wq-positive">중복 후보 없음{draft.docs.length===2?' · 예금주 일치':''}</p>
          <p>신청하면 가상 증빙과 판독값이 사무실에 전달됩니다. 담당자가 승인해야 통합DB에 등록됩니다.</p>
          <label className="wq-line"><input type="checkbox" disabled={pending||!allowed} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
            원본과 신청 정보, 소속 회사와 팀을 확인했습니다.</label>
          <button className="wq-primary" disabled={!allowed||!confirmed||pending} onClick={submit}>사무실에 승인 요청<ChevronRight size={17}/></button>
          <p>검토 기한은 30분입니다. 새로고침하면 제출 전 서류를 다시 판독해야 합니다.</p></>}
      </aside>
    </div>}
    {mode==='history'&&<div className="wq-box">
      {receipt&&<div className={matched?'wq-positive':'wq-alert'} role="status">
        <strong>{matched?'신청 접수 확인':busy?'신청 내역 대조 중':'접수 상태 확인 필요'}</strong>
        <p>접수번호 {receipt}</p></div>}
      <div className="wq-toolbar"><h2>최근 신청 {rows.length}건</h2>
        <button onClick={returnTo} disabled={pending}>{draft?'검토 이어가기':'새 신청'}</button></div>
      <p>본인이 접수한 최근 30건까지 표시합니다. 대기 중인 신청은 이 탭으로 돌아오면 다시 확인합니다. 직접 확인하려면 ‘상태 새로고침’을 누르세요.</p>
      {rows.some(r=>r.status==='pending')&&<><p>새 탭에 가상 담당자로 접속합니다. 신청 내역에서 해당 건을 열고 급여 구분과 연습 단가를 직접 입력하세요.</p><a href={reviewerUrl()} rel="noopener noreferrer" target="_blank">
        가상 사무실 승인 화면 열기<ArrowUpRight size={16}/></a></>}
      {!rows.length&&!busy&&!error&&<p>접수된 신청이 없습니다.</p>}
      {rows.map(r=><StatusCard key={r.id} row={r}/>)}
    </div>}
    <dialog ref={preview} onClose={()=>setImage(undefined)} aria-label="가상 서류 원본">
      <button onClick={()=>preview.current?.close()}><X size={17}/>닫기</button>
      {image&&<img alt={docTitle(image)} src={source(image)}/>}
    </dialog>
  </section>;
}

function StatusCard({row:r}:{row:Registration}){
  return <article className="wq-status">
    <div className="wq-toolbar"><strong>{r.teamName} · {when(r.submittedAt)}</strong>
      <b className={r.status==='approved'&&r.workerId?'wq-positive':'wq-alert'}>{reviewLabel(r)}</b></div>
    <p>접수번호 {r.id.slice(0,10)}… · {r.bank?'신분증과 통장':'신분증만 첨부'}</p>
    {r.status==='rejected'&&<p>사무실에서 반려했습니다. 사유는 기존 작업자 신청 화면에서 확인하세요.</p>}
    {r.status==='pending'&&<p>다른 담당자가 승인하면 작업자 ID와 소속팀을 확인합니다.</p>}
    {(r.status==='approved'||r.status==='unverified')&&<section>
      <h3>{r.ready?'첫 배정 준비 완료':'첫 배정 전 확인 필요'}</h3>
      <ul>{[['작업자 ID 연결',!!r.workerId],['소속팀·재직',r.teamOk],['신청 서류 연결',r.docsOk]].map(([title,ok])=>
        <li key={String(title)}>{ok?<CheckCircle2 size={16}/>:null}{title} · {ok?'확인':'점검 필요'}</li>)}</ul>
      <p>현장 배정과 로그인 계정 연결은 별도 업무입니다.</p>
    </section>}
    <details><summary>전체 번호 보기</summary><p>접수번호 {r.id}</p>{r.workerId&&<p>작업자 ID {r.workerId}</p>}</details>
  </article>;
}
