import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,CheckCircle2,History,LockKeyhole,RefreshCw,ShieldCheck,Sparkles,Undo2} from 'lucide-react';
import {Advice,Changes,delta,Desk,Draft,money,Report,request,Saved,selection,stamp,Summary} from './dailyCorrectionModel';
import './preclose.css';
import './dailyCorrection.css';

function Totals({summary:s}:{summary:Summary}){
  return <div className="dc-totals">
    <div><small>일보 전체 공수</small><strong>{s.beforeDays} <ArrowRight size={17}/> {s.afterDays}공수</strong></div>
    <div><small>일보 전체 금액</small><strong>{money(s.beforeAmount)} <ArrowRight size={17}/> {money(s.afterAmount)}</strong></div>
    <div><small>금액 차이</small><strong>{delta(s.afterAmount-s.beforeAmount)}</strong></div>
  </div>;
}
function Details({summary:s}:{summary:Summary}){
  return <>
    <p className="dc-info">{s.date} · {s.site} · {s.team} · {s.changes.length}명 {s.undo?'되돌리기':'공수 정정'}</p>
    <Totals summary={s}/>
    <ul className="dc-lines">{s.changes.map(c=><li key={c.index}>
      <div><b>{c.index+1}번 {c.name}</b><small>{c.workerId} · {c.team}</small></div>
      <div><b>{c.before} → {c.manDay}공수</b><small>단가 {money(c.price)}</small></div>
      <div><b>{delta(c.difference)}</b><small>{money(c.before*c.price)} → {money(c.manDay*c.price)}</small></div>
    </li>)}</ul>
  </>;
}
type ListProps={report:Report;values:Changes;setValues:(v:Changes)=>void;busy:boolean};
function Roster({report,values,setValues,busy}:ListProps){
  const set=(i:number,v?:string)=>{
    const next={...values};
    if(v===undefined)delete next[i];else next[i]=v;
    setValues(next);
  };
  return <ul className="dc-lines">{report.rows.map(w=>{
    const i=w.index,chosen=values[i]!==undefined;
    const title=(i+1)+'번 '+w.name;
    return <li key={i} className={chosen?'dc-selected':''}>
      <label><input type="checkbox" disabled={busy} checked={chosen} aria-label={title+' 선택'}
        onChange={()=>set(i,chosen?undefined:String(w.manDay))}/>
        <span><strong>{title}</strong><small>{w.workerId} · {w.team}</small></span>
      </label>
      <div><strong>{w.manDay}공수 · {money(w.manDay*w.unitPrice)}</strong><small>단가 {money(w.unitPrice)}</small></div>
      {chosen?<div className="dc-input">
        <label htmlFor={'dc-input-'+i}>새 공수</label>
        <input id={'dc-input-'+i} aria-label={title+' 새 공수'} value={values[i]} inputMode="decimal" disabled={busy}
          onFocus={e=>e.currentTarget.select()} onChange={e=>set(i,e.target.value)} maxLength={5}/>
        <button type="button" disabled={busy} onClick={()=>set(i,String(Math.min(24,Math.round((w.manDay+0.5)*100)/100)))}
          aria-label={title+' 기존 공수에서 0.5 더하기'}>+0.5</button>
      </div>:<button type="button" disabled={busy} className="dc-select" aria-label={title+' 정정하기'}
        onClick={()=>set(i,String(w.manDay))}>정정하기</button>}
    </li>;
  })}</ul>;
}
type Alive=()=>boolean;
type Props={close:()=>void;command?:string};
export function DailyCorrection({close,command=''}:Props){
  const [desk,setDesk]=useState<Desk>(),[selected,setSelected]=useState(''),[values,setValues]=useState<Changes>({});
  const [draft,setDraft]=useState<Draft>(),[saved,setSaved]=useState<Saved>(),[checked,setChecked]=useState(false);
  const [history,setHistory]=useState(false),[tips,setTips]=useState<Advice>(),[message,setMessage]=useState('');
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[retry,setRetry]=useState(false);
  const serial=useRef(0),lock=useRef(false),top=useRef<HTMLDivElement>(null);
  const disabled=!!busy,report=desk?.reports.find(r=>r.id===selected),{edits,reason}=selection(report,values);
  const focus=()=>requestAnimationFrame(()=>top.current?.focus());
  const reset=useCallback(()=>{
    setSaved(undefined);setDraft(undefined);setChecked(false);setTips(undefined);
    setMessage('');setError('');setHistory(false);setRetry(false);
  },[]);
  const run=useCallback(async(label:string,work:(alive:Alive)=>Promise<void>,saving=false)=>{
    if(lock.current)return;
    const ticket=++serial.current,alive=()=>serial.current===ticket;
    lock.current=true;setBusy(label);setError('');setMessage('');
    try{await work(alive);}
    catch(e){
      if(!alive())return;
      const code=(e as {code?:string})?.code||'',msg=e instanceof Error?e.message:'연결을 다시 확인하세요.';
      if(/permission-denied|unauthenticated/.test(code)||/권한|계정|소속|로그인/.test(msg)){
        reset();setDesk(undefined);setValues({});
      }else if((/aborted|failed-precondition/.test(code)&&!/Gemini/.test(msg))||/다시 조회|마감된|검토 시간이/.test(msg)){
        reset();setDesk(undefined);setValues({});
      }else if(saving){setRetry(true);setChecked(false);}
      setError(msg);
    }finally{if(alive()){lock.current=false;setBusy('');}}
  },[reset]);
  const load=useCallback((question='',id='')=>run('가상 일보와 마감 상태를 확인하고 있습니다',async alive=>{
    reset();setValues({});setDesk(undefined);
    let data:Desk;
    try{data=await request<Desk>('list',question?{question}:{});}
    catch(e){
      if(!question||!(e instanceof Error)||!String((e as {code?:string}).code).includes('invalid-argument'))throw e;
      if(!alive())return;
      setError(e.message);data=await request<Desk>('list');
    }
    if(!alive())return;
    const pick=data.selection?.reportId||id,chosen=data.reports.find(r=>r.id===pick)||data.reports[0];
    setDesk(data);setSelected(chosen?.id||'');
    if(data.selection&&chosen&&!chosen.blocked){
      setValues(Object.fromEntries(data.selection.edits.map(e=>[e.index,String(e.manDay)])));
      setMessage('요청한 공수를 입력했습니다. 작업자 번호와 값을 검토하세요.');
    }
  }),[run,reset]);
  useEffect(()=>{
    void load(command);
    return ()=>{serial.current++;lock.current=false;};
  },[command,load]);
  useEffect(()=>{
    if(!draft||retry||busy)return;
    const timer=window.setTimeout(()=>{
      reset();setDesk(undefined);setValues({});setError('검토 시간이 지났습니다. 다시 조회하세요.');
    },Math.max(0,draft.expires-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[busy,draft,retry,reset]);
  const preview=(undo=false)=>run('원본과 변경안을 대조하고 있습니다',async alive=>{
    if(!report||(!undo&&reason))return;
    const data=undo?await request<Draft>('undo',{id:saved?.id}):await request<Draft>('preview',{reportId:report.id,version:report.version,edits});
    if(alive()){reset();setDraft(data);focus();}
  });
  const cancel=()=>run('변경안을 취소하고 있습니다',async alive=>{
    await request('cancel',{id:draft?.id});
    if(alive()){reset();setMessage('변경안을 취소했습니다. 원본은 그대로입니다.');focus();}
  });
  const guide=()=>run('Gemini가 확인 순서를 정리하고 있습니다',async alive=>{
    const data=await request<Advice>('guide',{id:draft?.id});
    if(alive())setTips(data);
  });
  const result=(id:string,save=false)=>run(save?'저장 후 일보와 누계를 다시 대조하고 있습니다':'정정 이력을 확인하고 있습니다',async alive=>{
    const data=save?await request<Saved>('confirm',{id,confirmed:true}):await request<Saved>('receipt',{id});
    if(alive()){
      reset();setSelected(data.report.id);setValues({});setSaved(data);
      setDesk(old=>old?{...old,reports:old.reports.map(r=>r.id===data.report.id?data.report:r),
        recent:[{id:data.id,site:data.summary.site,date:data.summary.date,at:data.savedAt,undo:data.summary.undo,
          count:data.summary.changes.length},...old.recent.filter(r=>r.id!==data.id)].sort((a,b)=>b.at-a.at).slice(0,8)}:old);
      focus();
    }
  },save);
  const outcome=draft||saved;
  return <div className="pc-lab dc-lab">
    <div className="pc-top">
      <button type="button" disabled={disabled} className="pc-back" onClick={close}><ArrowLeft size={16}/>업무로 돌아가기</button>
      <span><ShieldCheck size={15}/>가상 자료 전용</span>
    </div>
    <div className="pc-head">
      <div><h1>출력일보 공수 정정</h1><p>선택한 작업자의 공수와 일보 합계를 확인하고 저장합니다.</p></div>
      {!draft&&desk&&<button type="button" disabled={disabled} aria-expanded={history}
        onClick={()=>setHistory(v=>!v)}><History size={16}/>정정 이력 {desk.recent.length}</button>}
    </div>
    {history&&desk&&<div className="dc-history">
      <h2>최근 저장한 정정</h2>
      {!desk.recent.length&&<p>저장한 이력이 없습니다.</p>}
      {desk.recent.map(h=><button type="button" key={h.id} disabled={disabled} onClick={()=>result(h.id)}>
        <span>{h.site} · {h.count}명 {h.undo?'되돌리기':'정정'}</span><small>{stamp(h.at)} 저장</small>
      </button>)}
    </div>}
    <div className="dc-stage" tabIndex={-1} ref={top}>
      <ol aria-label="정정 진행 단계">{['행 선택','변경안 검토','저장 결과'].map((s,i)=>
        <li key={s} aria-current={i===(draft?1:saved?2:0)?'step':undefined}><b>{i+1}</b> {s}</li>)}</ol>
      {(busy||message)&&<p className="dc-note" role="status">{busy||message}</p>}
      {error&&<p className="dc-note" role="alert">{error} {!desk&&<button onClick={()=>load('',selected)} disabled={disabled}>다시 조회</button>}</p>}
      {desk&&!outcome&&<>
        <div className="dc-picker"><label>대상 일보<select aria-label="대상 일보" value={selected} disabled={disabled}
          onChange={e=>{reset();setSelected(e.target.value);setValues({});}}>
          {desk.reports.map(r=><option key={r.id} value={r.id}>{r.date} · {r.site} · {r.team}{r.blocked?' · 잠김':''}</option>)}
        </select></label><button type="button" disabled={disabled} onClick={()=>load('',selected)}><RefreshCw size={15}/>다시 조회</button></div>
        {!report?<p>준비된 가상 일보가 없습니다.</p>:report.blocked?
          <div className="dc-locked"><LockKeyhole size={18}/>{report.blocked}</div>:<>
          <div className="dc-report"><b>{report.site} · {report.team}</b>
            <span>{report.rows.length}명 · {report.days}공수 · {money(report.amount)}</span></div>
          <p>이름이 같으면 작업자 번호로 구분하세요. 여러 행을 선택할 수 있습니다.</p>
          <Roster report={report} values={values} setValues={setValues} busy={disabled}/>
          <div className="dc-cta">
            <p>{reason||edits.length+'명 선택 · 저장 전 금액을 확인하세요.'}</p>
            <button className="dc-primary" disabled={disabled||!!reason} onClick={()=>preview()}>변경안 확인 <ArrowRight size={16}/></button>
          </div>
        </>}
      </>}
      {outcome&&<>
        {saved&&<h2 className={saved.verified?'dc-good':'dc-locked'} role="status">
          {saved.verified?<><CheckCircle2 size={20}/>{saved.summary.undo?'되돌리기 완료':'정정 저장 완료'} · 원본과 누계 일치</>:
            '저장 이력이 있습니다. 현재 원장과 일치하는지 다시 확인하세요.'}</h2>}
        <Details summary={outcome.summary}/>
        {draft&&<>
          {!retry&&<div className="dc-help">
            <button type="button" disabled={disabled} onClick={guide}><Sparkles size={16}/>Gemini 검토 순서 추천</button>
            <small>항목 종류만 전달합니다. 이름과 금액은 전송하지 않습니다.</small>
            {tips&&<ol>{tips.map(t=><li key={t.code}><b>{t.label}</b> {t.text}</li>)}</ol>}
          </div>}
          <p>단가와 출근 상태는 유지됩니다. 검토 기한은 {stamp(draft.expires)}까지입니다.</p>
          {retry&&<p className="dc-note">저장 여부가 불분명합니다. 같은 요청 번호로 확인하거나 정정 이력을 다시 조회하세요.</p>}
          <label className="dc-agree"><input type="checkbox" disabled={disabled} checked={checked}
            onChange={e=>setChecked(e.target.checked)}/>선택한 행과 변경 전후 금액을 확인했습니다.</label>
          <div className="dc-cta">
            {retry?<button disabled={disabled} onClick={()=>load('',selected)}>다시 조회</button>:
              <button disabled={disabled} onClick={cancel}>변경안 취소</button>}
            <button disabled={disabled||!checked} className="dc-primary" onClick={()=>result(draft.id,true)}>
              {retry?'같은 요청으로 재확인':draft.summary.undo?'되돌리기 승인':'승인 후 가상 일보 저장'}</button>
          </div>
        </>}
        {saved&&<>
          <p className="dc-audit">{stamp(saved.savedAt)} · 변경 이력 {saved.logId}{saved.reused?' · 기존 처리 결과':''}</p>
          <div className="dc-cta">
            {saved.verified&&!saved.summary.undo&&<button disabled={disabled} onClick={()=>preview(true)}><Undo2 size={16}/>되돌리기 검토</button>}
            <button disabled={disabled} className="dc-primary" onClick={()=>load('',selected)}>일보 다시 열기</button>
          </div>
        </>}
      </>}
    </div>
    <p className="dc-foot">가상 일보, 공수 누계와 정정 이력에만 반영됩니다. 확정 일보와 마감된 팀 정산, 검토·확정된 급여는 보호됩니다.</p>
  </div>;
}
