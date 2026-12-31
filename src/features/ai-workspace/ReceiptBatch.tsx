import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,CheckCircle2,ChevronRight,FileStack,History as HistoryIcon,RefreshCw,ScanLine,UploadCloud,X} from 'lucide-react';
import {isLab} from './operations';
import {analyze,attachments,canCheck,canJoin,editable,Expense,History,message,newRows,Options,readFiles,
  practiceDate,receiptDemo,request,reviewOne,Row,sendOne,similar,summary,won} from './receiptModel';
import './receiptBatch.css';

type Mode='start'|'work'|'history';
const statusName=(status:string)=>status==='pending'?'사무실 확인 대기':status==='approved'?'승인 완료':status==='rejected'?'반려':'처리 상태 확인';
const labels=['첨부·판독','거래 검토','선택 신청'];
const loadHistory=()=>request<History[]>('history');

export function ReceiptBatch({close}:{close:()=>void}){
  const [options,setOptions]=useState<Options>();
  const [rows,setRows]=useState<Row[]>([]);
  const [files,setFiles]=useState<File[]>([]);
  const [mode,setMode]=useState<Mode>('start'),[records,setRecords]=useState<History[]>([]);
  const [consent,setConsent]=useState(false),[approved,setApproved]=useState(false);
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [confirmExit,setConfirmExit]=useState<'start'|'close'>();
  const [reload,setReload]=useState(0),[picture,setPicture]=useState<Row>();
  const submitPanel=useRef<HTMLElement>(null);
  const [demoDay,setDemoDay]=useState('');
  const preview=useRef<HTMLDialogElement>(null);
  const lock=useRef(false),active=useRef(true);
  const {rows:groups,ready,selected,sent,total,sentTotal,excluded}=summary(rows);
  const pending=groups.filter(r=>canCheck(rows,r));
  const edit=(index:number,patch:Partial<Row>)=>{
    setRows(old=>old.map(r=>r.index===index?{...r,...patch}:r));
    setApproved(false);setNotice('');
  };
  useEffect(()=>{
    active.current=true;
    let current=true;
    request<Options>('options').then(o=>{if(current)setOptions(o);})
      .catch(e=>{if(current)setError(message(e));});
    return ()=>{current=false;active.current=false;};
  },[reload]);
  useEffect(()=>{if(picture)preview.current?.showModal();},[picture]);
  const run=async(label:string,fn:()=>Promise<void>)=>{
    if(lock.current)return;
    lock.current=true;setBusy(label);setError('');setNotice('');setConfirmExit(undefined);
    try{await fn();}
    catch(e){setError(message(e));}
    finally{lock.current=false;setBusy('');}
  };
  const start=(demo:boolean)=>run('영수증 준비 중',async()=>{
    if(!options||(!demo&&!consent))return;
    const date=demo&&isLab?practiceDate(await loadHistory()):'';
    if(!active.current)return;
    const initial=newRows(date?await receiptDemo(date):await readFiles(files));
    setDemoDay(date);
    if(!active.current)return;
    setRows(initial);setMode('work');setApproved(false);setFiles([]);setConsent(false);
    const fresh=initial.filter(r=>!r.problem);
    let cursor=0,done=0;
    const next=async()=>{
      while(active.current&&cursor<fresh.length){
        const row=fresh[cursor++];
        const result=await analyze(row,options);
        if(!active.current)return;
        edit(row.index,result);
        setBusy('Gemini 판독 '+(++done)+' / '+fresh.length);
      }
    };
    setBusy('Gemini 판독 0 / '+fresh.length);
    await Promise.all([next(),next()]);
    setNotice('판독을 마쳤습니다. 같은 거래는 대표 영수증에 묶고 사용팀·청구팀을 확인하세요.');
  });
  const check=(targets:Row[])=>run('기존 내역 대조 중',async()=>{
    let count=0;
    for(const row of targets){
      if(!active.current)break;
      const result=await reviewOne(rows,row);
      if(result.review)count++;
      edit(row.index,result);
    }
    setNotice(count+'건 대조 완료 · 각 거래의 원본을 확인하고 신청할 건을 선택하세요.');
  });
  const send=()=>run('선택한 거래 신청 중',async()=>{
    if(!approved||!selected.length)return;
    setApproved(false);
    let success=0,attempted=0;
    for(const row of selected){
      if(!active.current)break;
      attempted++;
      setBusy('신청 중 '+attempted+' / '+selected.length);
      try{
        const result=await sendOne(rows,row);
        edit(row.index,{sent:result,selected:false,error:''});success++;
      }catch(e){
        edit(row.index,{error:message(e),selected:true});
        if(/permission-denied|unauthenticated/.test(String((e as {code?:string})?.code)))break;
      }
    }
    const failed=selected.length-success;
    setNotice(success+'건 접수'+(failed?' · '+failed+'건 미완료. 내 접수 내역을 확인한 뒤 미완료 건만 다시 시도하세요.':' · 사무실 확인 후 전표가 생성됩니다.'));
  });
  const leave=(destination:'close'|'start')=>{
    if(groups.some(r=>!r.sent&&!r.problem&&!r.excluded)&&confirmExit!==destination){
      setConfirmExit(destination);return;
    }
    if(destination==='close')return close();
    setRows([]);setFiles([]);setConsent(false);setApproved(false);setError('');setNotice('');setConfirmExit(undefined);setMode('start');
  };
  const history=()=>run('접수 상태 확인 중',async()=>{
    const next=await loadHistory();setRecords(next);setMode('history');
  });
  const top=mode==='history'?'내 접수 내역':'영수증 묶음 신청';
  return <section className="rb-page" aria-label="영수증 묶음 신청">
    <nav>
      <button disabled={!!busy} onClick={()=>mode==='history'?setMode(rows.length?'work':'start'):leave('close')}>
        <ArrowLeft size={16}/>{mode==='history'?'묶음 신청으로':'AI 업무 도우미'}</button>
      {isLab&&<strong>가상 자료 전용</strong>}
      <button disabled={!!busy||!options} onClick={history}>
        {mode==='history'?<RefreshCw size={16}/>:<HistoryIcon size={16}/>}{mode==='history'?'상태 새로고침':'내 접수 내역'}</button>
    </nav>
    {confirmExit&&<div className="rb-warning" role="alert">나가면 미접수한 자료를 다시 첨부해야 합니다. 접수한 건은 유지됩니다.
      <button onClick={()=>setConfirmExit(undefined)}>계속 검토</button><button onClick={()=>leave(confirmExit)}>미접수 자료 닫기</button></div>}
    <header><div><small>청연 ERP · 팀 경비</small><h1>{top}</h1></div>
      {mode!=='history'&&<ol>{labels.map((title,i)=><li key={title} aria-current={i===(rows.length?(ready.length||sent.length?2:1):0)?'step':undefined}>
        <b>{i+1}</b>{title}</li>)}</ol>}
    </header>
    {error&&<p className="rb-warning" role="alert">{error}
      {!options&&<button onClick={()=>{setError('');setReload(n=>n+1);}}>다시 확인</button>}</p>}
    {!options&&!error&&<p role="status">신청 권한과 현재 소속팀을 확인하고 있습니다.</p>}
    {busy&&<p className="rb-progress" role="status">{busy}…</p>}
    {notice&&mode!=='history'&&<p className="rb-notice" role="status">{notice}</p>}
    {options&&mode==='start'&&<div className="rb-start">
      <section className="rb-box rb-add">
        <div className="rb-symbol"><FileStack size={28}/></div>
        <h2>한 번에 영수증 10장까지</h2>
        <p>거래마다 한 장씩 골라 주세요. 같은 거래의 증빙은 판독 후 최대 5장까지 묶을 수 있습니다.</p>
        <label className="rb-choose"><UploadCloud size={23}/>{files.length?files.length+'장 선택 · 다시 고르기':'영수증 선택'}
          <input type="file" multiple disabled={!!busy} accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>{
            const next=Array.from(e.target.files||[]);setFiles(next);setConsent(false);
            setError(next.length>10?'영수증은 한 번에 10장까지만 선택해 주세요.':'');
          }}/>
          <small>JPG · PNG · WEBP · PDF / 한 장당 5MB 이하</small></label>
        {!!files.length&&<><ul>{files.map((f,i)=><li key={i}>{f.name}</li>)}</ul>
          <label className="rb-check"><input type="checkbox" disabled={!!busy} checked={consent} onChange={e=>setConsent(e.target.checked)}/>
            {isLab?'가상 자료입니다.':'처리 권한이 있는 자료입니다.'} 개인정보를 확인하고 Gemini 판독에 동의합니다.</label>
          <button className="rb-primary" disabled={!!busy||!consent||files.length>10} onClick={()=>void start(false)}>선택한 {files.length}장 분석</button></>}
      </section>
      <section className="rb-box rb-guide">
        {isLab&&<><small>연습용 증빙 5장</small><h2>가상 영수증으로 체험</h2>
          <p>1·2번 식대는 같은 거래입니다. 두 장을 묶고 3번 주차비와 함께 대조해 보세요. 사본과 취소 건은 제외됩니다.</p>
          <button className="rb-primary" disabled={!!busy} onClick={()=>void start(true)}><ScanLine size={18}/>가상 영수증 5장 분석</button>
          <p>최근 접수와 겹치지 않는 연습 날짜로 만듭니다. Gemini에 가상 영수증만 보내세요.</p></>}
        <h3>신청 전에 확인해 주세요</h3>
        <p>사용팀은 현재 소속 기준입니다. 이전 소속 이력이 없을 수 있으니 사용일 당시 소속과 청구팀을 직접 확인하세요.</p>
        <p>취소·혼합 거래, 금액이나 날짜가 불명확한 사진은 따로 표시합니다. 선택한 거래만 사무실로 접수합니다.</p>
      </section>
    </div>}
    {mode==='history'&&<div className="rb-box">
      <h2>최근 신청 {records.length}건</h2><p>이 계정으로 접수한 최근 30건까지 확인할 수 있습니다.</p>
      {!records.length&&<p className="rb-empty">아직 묶음 신청으로 접수한 거래가 없습니다.</p>}
      {records.map(r=><article className="rb-history" key={r.id}>
        <strong>{r.date} · {won(r.amount)}</strong><span>{statusName(r.status)}</span>
        <p>{r.teamName} → {r.chargeToTeamName} · 증빙 {r.count}장</p>
        <details><summary>접수번호 {r.id.slice(0,10)}…</summary><p>{r.id}</p></details>
        {r.claimId&&<p>전표번호 {r.claimId}</p>}{r.reason&&<p>반려 사유 · {r.reason}</p>}
      </article>)}
      <a href="/support/team-expense-requests" target="_blank" rel="noopener noreferrer">경비 신청 원본 화면 열기 ↗</a>
    </div>}
    {mode==='work'&&options&&<>
      <div className="rb-counts">
        {demoDay&&<span>연습일 <b>{demoDay}</b></span>}
        <span>증빙 <b>{rows.length}장</b></span><span>대조 완료 <b>{ready.length}건</b></span>
        <span>제외 <b>{excluded}건</b></span><span>접수 <b>{sent.length}건 · {won(sentTotal)}</b></span>
      </div>
      <div className="rb-actions"><p>검토 기한은 판독 후 30분입니다. 새로고침하면 미접수 사진을 다시 올려야 합니다.</p>
        <button disabled={!!busy} onClick={()=>leave('start')}>새 묶음</button>
        <button className="rb-dark" disabled={!!busy||!pending.length} onClick={()=>void check(pending)}>가능한 {pending.length}건 일괄 대조</button></div>
      <div className="rb-layout">
        <div className="rb-list">
          {groups.map(row=><ReceiptCard key={row.index} row={row} rows={rows} options={options} edit={edit}
            disabled={!!busy} open={setPicture} check={()=>void check([row])} run={run}/>)}
          {selected.length>0&&<button className="rb-jump" disabled={!!busy} onClick={()=>{
            submitPanel.current?.focus({preventScroll:true});
            submitPanel.current?.scrollIntoView({block:'center'});
          }}>신청 내역 보기 · {selected.length}건 {won(total)} ↓</button>}
        </div>
        <aside ref={submitPanel} tabIndex={-1} className="rb-box rb-submit" aria-label="선택 신청">
          {busy.startsWith('신청 중')&&<strong>{busy}</strong>}
          {sent.length>0&&<><small>접수한 거래</small><h2>{sent.length}건 · {won(sentTotal)}</h2>
            <button disabled={!!busy} onClick={history}>접수번호와 상태 보기</button></>}
          {selected.some(r=>r.error)&&<p>미완료 건이 있습니다. 각 거래의 안내와 접수 내역을 먼저 확인하세요.</p>}
          {(!sent.length||ready.length>0)&&<><small>신청할 거래</small>
          <h2 aria-live="polite">{selected.length}건 · {won(total)}</h2>
          <p>미선택 {ready.length-selected.length}건 · 제외 {excluded}건</p>
          <ul>{selected.map(r=><li key={r.index}>{r.index}번 {r.review?.values.chargeToTeamName} · {won(r.review!.values.amount)}</li>)}</ul>
          {selected.length>0&&<label className="rb-check"><input type="checkbox" disabled={!!busy} checked={approved} onChange={e=>setApproved(e.target.checked)}/>
            사진을 대조하고 사용일·금액·사용팀·청구팀이 맞는지 확인했습니다.</label>}
          <button className="rb-primary" disabled={!approved||!selected.length||!!busy} onClick={()=>void send()}>
            {selected.some(r=>r.error)?'미완료 건 다시 신청':'선택한 '+selected.length+'건 신청'}<ChevronRight size={17}/></button>
          <p>선택한 증빙을 첨부하고 사무실에 승인을 요청합니다.</p></>}
        </aside>
      </div>
    </>}
    <dialog ref={preview} aria-label="영수증 원본" onClose={()=>setPicture(undefined)}>
      <button onClick={()=>preview.current?.close()}><X size={18}/>닫기</button>
      {picture&&<img alt={picture.name} src={fileUrl(picture)}/>}
    </dialog>
  </section>;
}

const fileUrl=(r:Row)=>'data:'+r.file.contentType+';base64,'+r.file.base64;
type CardProps={
  row:Row;rows:Row[];options:Options;disabled:boolean;open:(r:Row)=>void;check:()=>void;
  edit:(index:number,patch:Partial<Row>)=>void;run:(label:string,task:()=>Promise<void>)=>Promise<void>;
};
function ReceiptCard({row,rows,options,edit,disabled,open,check,run}:CardProps){
  const v=row.values,review=row.review,group=attachments(rows,row);
  const others=similar(rows,row);
  const targets=rows.filter(t=>canJoin(rows,row,t));
  const update=(patch:Partial<Row>)=>edit(row.index,patch);
  const change=(patch:Partial<Expense>)=>update({values:{...v!,...patch},reason:'',warnings:[],error:''});
  const undo=()=>run('검토 해제 중',async()=>{
    await request('cancel',{reviewId:review!.reviewId});
    update({review:undefined,selected:false,reason:'',error:''});
  });
  const title=row.index+'번 · '+row.name;
  return <article aria-label={title} className={'rb-box rb-item'+(row.selected?' is-checked':'')+(row.problem||row.excluded?' is-out':'')}>
    <div className="rb-head"><h3>{title}</h3>
      <span>{row.sent?statusName(row.sent.status):row.problem||row.excluded?'제외':review?'대조 완료':!v?'판독 중':others.length||row.warnings?.length?'확인 필요':'검토 중'}</span></div>
    <div className="rb-proof">{group.map(r=><div key={r.index}>
      {r.file.contentType==='application/pdf'?<a download={'원본-'+r.index+'.pdf'} href={fileUrl(r)}>PDF 원본 {r.index} ↓</a>:
        <button type="button" aria-label={r.index+'번 원본 보기'} onClick={()=>open(r)}>
          <img src={fileUrl(r)} alt=""/>{r.index}번 확대</button>}
      {row.index!==r.index&&!review&&<button disabled={disabled} onClick={()=>edit(r.index,{parent:undefined})}>묶음 해제</button>}
    </div>)}</div>
    {row.problem&&<p>{row.problem}</p>}
    {row.retry&&<button disabled={disabled} onClick={()=>void run('다시 판독 중',async()=>update(await analyze(row,options)))}>이 사진만 다시 분석</button>}
    {row.sent&&<><p className="rb-good"><CheckCircle2 size={16}/> {won(review!.values.amount)} · 증빙 {group.length}장</p>
      <details><summary>접수번호 {row.sent.id.slice(0,10)}…</summary><p>{row.sent.id}</p></details></>}
    {!row.sent&&review&&<>
      <div className="rb-summary">
        <strong>{review.values.description} · {won(review.values.amount)}</strong>
        <p>{review.values.date} · {review.values.paymentMethod} · {review.values.categoryLabel} · 증빙 {group.length}장</p>
        <p>사용팀 {review.values.teamName} → 청구팀 {review.values.chargeToTeamName}</p>
        <p>현재 소속 기준입니다. 사용일 당시 소속과 대조하세요.</p>
        {review.values.memo&&<p>{review.values.memo}</p>}
        {review.warnings.map(w=><p key={w}>{w}</p>)}
      </div>
      <div className="rb-actions"><label className="rb-check"><input type="checkbox" disabled={disabled} checked={!!row.selected}
        aria-label={row.index+'번 신청 선택'} onChange={e=>update({selected:e.target.checked})}/>이 거래 신청</label>
        <button disabled={disabled} onClick={()=>void undo()}>검토 해제·수정</button></div>
    </>}
    {editable(row)&&v&&<>
      {!!row.scan?.warnings.length&&<p className="rb-note">{row.scan.warnings.join(' ')}</p>}
      {!!others.length&&<p className="rb-warning">{others.map(r=>r.index).join('·')}번과 날짜·금액이 같습니다. 같은 거래의 증빙은 묶어 주세요. 별도 거래면 한 건을 제외하고 먼저 접수한 뒤 다시 포함하세요.</p>}
      {targets.length>0&&<div className="rb-merge">{targets.map(t=><button disabled={disabled} key={t.index}
        onClick={()=>update({parent:t.index,error:'',reason:'',warnings:[]})}>{t.index}번에 증빙 묶기</button>)}
        <small>대표 거래 금액만 한 번 신청합니다.</small></div>}
      <fieldset disabled={disabled}>
        <label>사용일<input type="date" value={v.date} onChange={e=>change({date:e.target.value})}/></label>
        <label>금액(원)<input type="number" min="1" max="1000000000" inputMode="numeric" value={v.amount||''} onChange={e=>change({amount:Number(e.target.value)})}/></label>
        <label>사용팀<select value={v.teamId} onChange={e=>change({teamId:e.target.value,chargeToTeamId:e.target.value})}>
          <option value="">선택</option>{options.payers.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label>청구팀<select value={v.chargeToTeamId} onChange={e=>change({chargeToTeamId:e.target.value})}>
          <option value="">선택</option>{options.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label>경비 구분<select value={v.category} onChange={e=>change({category:e.target.value})}>
          <option value="">선택</option>{options.categories.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        <label>결제수단<select value={v.paymentMethod} onChange={e=>change({paymentMethod:e.target.value})}>
          <option value="">선택</option>{['현찰','개인카드','계좌이체'].map(t=><option key={t}>{t}</option>)}</select></label>
        <label className="rb-full">거래처·사용 내역<input value={v.description} maxLength={200} onChange={e=>change({description:e.target.value})}/></label>
        <label className="rb-full">메모 (선택)<input value={v.memo} maxLength={800} onChange={e=>change({memo:e.target.value})}/></label>
      </fieldset>
      {!!row.warnings?.length&&<div className="rb-warning">{row.warnings.map(w=><p key={w}>{w}</p>)}
        <label>원본 대조 사유 (메모에 추가)<input value={row.reason||''} maxLength={120} disabled={disabled}
          placeholder="별도 거래임을 확인한 근거" onChange={e=>update({reason:e.target.value})}/></label></div>}
      <div className="rb-actions">
        <button disabled={disabled} onClick={()=>update({excluded:true})}>이번 신청 제외</button>
        <button className="rb-dark" disabled={disabled||!canCheck(rows,row)}
          onClick={check}>이 거래 대조</button>
      </div>
    </>}
    {row.excluded&&<button disabled={disabled} onClick={()=>update({excluded:false})}>다시 포함</button>}
    {row.error&&<p role="alert" className="rb-warning">{row.error}</p>}
  </article>;
}
