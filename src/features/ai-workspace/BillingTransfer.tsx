import type {Activity} from './executionTrace';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,CheckCircle2,History,ShieldCheck,Sparkles,Undo2} from 'lucide-react';
import {Conditions,Desk,group,initial,issue,labels,Receipt,request,Review,stamp,Tips} from './billingTransferModel';
import {explanation,symbols,TransferComparison} from './TransferComparison';
import './preclose.css';
import './billingTransfer.css';

type FormProps={desk:Desk;c:Conditions;update:(v:Conditions)=>void;preview:()=>void;disabled:boolean;consult?:boolean};
export function TransferPicker({desk,c,update,preview,disabled,consult}:FormProps){
  const reason=issue(c);
  const select=(field:'from'|'to',label:string)=><label>{label}
    <select value={c[field]} disabled={disabled} onChange={e=>update({...c,[field]:e.target.value})}>
      <option value="">팀 선택</option>{desk.teams.filter(t=>!consult||field!=='to'||t.id!==c.from).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  </label>;
  return <>
    <div className="bt-form">
      <div className="bt-controls"><label>적용 시작일
        <input type="date" value={c.day} min="2026-11-01" max="2027-01-31" disabled={disabled}
          onChange={e=>update({...c,day:e.target.value})}/></label>
        {select('from','기존 청구팀')}{select('to',consult?'첫 번째 후보':'새 청구팀')}
      </div>
      <div className="bt-examples">{[['2026-12-01','12월 1일'],['2026-12-15','12월 15일'],['2027-01-01','1월 1일']].map(([day,title])=>
        <button key={day} type="button" aria-pressed={c.day===day} disabled={disabled} onClick={()=>update({...c,day})}>{title}</button>)}</div>
      <p>2026년 11월~2027년 1월 · 11월 청구와 3팀의 12월 정산은 마감되었습니다.</p>
    </div>
    <div className="bt-section-head"><h2>대상 선택</h2><b>{c.ids.length}개 선택</b></div>
    <div className="bt-assets">{desk.assets.map(a=>{
      const Icon=symbols[a.kind],chosen=c.ids.includes(a.id);
      const period=a.history.find(p=>p.startDate<=c.day&&p.endDate>=c.day);
      const team=desk.teams.find(t=>t.id===period?.teamId)?.name;
      return <label key={a.id} data-chosen={chosen}>
        <span className="bt-inline"><i><Icon size={19}/></i><b>{labels[a.kind]}</b>
          {a.attention&&<em data-state="hold">확인 필요</em>}
          <input type="checkbox" checked={chosen} aria-label={a.name+' 선택'} disabled={disabled}
            onChange={()=>update({...c,ids:chosen?c.ids.filter(k=>k!==a.id):[...c.ids,a.id]})}/></span>
        <strong>{a.name}</strong>
        <span>{team?'적용일 기준 '+team:'적용일 확인'}</span><small>{explanation[a.kind]}</small>
      </label>;
    })}</div>
    <div className="bt-actions"><p>{reason||(consult?'기존 팀을 제외한 두 후보를 함께 표시합니다.':'변경안을 먼저 확인하세요. 승인 전까지 원장은 유지됩니다.')}</p>
      <button className="bt-primary" disabled={disabled||!!reason} onClick={preview}>{consult?'요청문 미리보기':'세 달 비교하기'} <ArrowRight size={16}/></button>
    </div>
  </>;
}
export type FollowUp={source?:'chat';draft?:Review;saved?:Receipt;notice:string};
type Props={activity?:Activity;onReceipt?:(receipt:Receipt)=>void;close:()=>void;command?:string;ask?:(review:Review)=>void;followUp?:FollowUp};
export function BillingTransfer({close,command='',ask,followUp,onReceipt,activity}:Props){
  const [desk,setDesk]=useState<Desk>(),[cond,setCond]=useState<Conditions>();
  const [draft,setDraft]=useState<Review>(),[saved,setSaved]=useState<Receipt>();
  const [tips,setTips]=useState<Tips>(),[checked,setChecked]=useState(false),[retry,setRetry]=useState(false);
  const [history,setHistory]=useState(false),[busy,setBusy]=useState(''),[status,setStatus]=useState(''),[error,setError]=useState('');
  const top=useRef<HTMLDivElement>(null),lock=useRef(false),seq=useRef(0);
  const reset=useCallback(()=>{
    setSaved(undefined);setDraft(undefined);setTips(undefined);setRetry(false);setChecked(false);setHistory(false);
    setStatus('');setError('');
  },[]);
  const focus=()=>requestAnimationFrame(()=>{top.current?.focus();top.current?.scrollIntoView?.({block:'start'});});
  const run=useCallback(async(text:string,work:(alive:()=>boolean)=>Promise<void>,saving=false)=>{
    if(lock.current)return;
    const serial=++seq.current,alive=()=>seq.current===serial;
    lock.current=true;setBusy(text+' 중');setStatus('');setError('');
    activity?.stage(text);
    try{await work(alive);if(alive())activity?.finish();}
    catch(e){
      if(!alive())return;
      activity?.finish(saving?'attention':'failed',saving?'처리 번호로 결과 확인 필요':'변경안 검토 중단');
      const msg=e instanceof Error?e.message:'연결 상태를 확인하세요.',code=(e as {code?:string})?.code||'';
      if(/permission-denied|unauthenticated|aborted/.test(code)||/권한|소속|로그인|다시 조회|기한/.test(msg)||
        (code.includes('failed-precondition')&&!msg.includes('Gemini'))){
        reset();setDesk(undefined);setCond(undefined);
      }else if(saving){setChecked(false);setRetry(true);}
      setError(msg);focus();
    }finally{if(alive()){setBusy('');lock.current=false;}}
  },[reset,activity]);
  const load=useCallback((question='',showHistory=false)=>run('청구 이력 조회',async alive=>{
    reset();setDesk(undefined);setCond(undefined);
    let data:Desk;
    try{data=await request<Desk>('list',question?{question}:{});}
    catch(e){
      if(!question||!(e instanceof Error)||!String((e as {code?:string}).code).includes('invalid-argument'))throw e;
      if(!alive())return;
      setError(e.message);data=await request<Desk>('list');
    }
    if(!alive())return;
    setDesk(data);setCond(initial(data,question));setHistory(showHistory);
    if(data.selection)setStatus('요청에서 확인한 조건을 채웠습니다. 날짜와 두 팀, 자산을 확인하세요.');
    if(showHistory)focus();
  }),[reset,run]);
  useEffect(()=>{
    if(followUp){
      setDraft(followUp.draft);setSaved(followUp.saved);setStatus(followUp.notice);focus();
    }else void load(command);
    return ()=>{seq.current++;lock.current=false;};
  },[load,command,followUp]);
  useEffect(()=>{
    if(!draft||busy||retry)return;
    const id=window.setTimeout(()=>{
      reset();setCond(undefined);setDesk(undefined);setError('검토 시간이 지났습니다. 다시 조회하세요.');focus();
    },Math.max(0,draft.expires-Date.now()));
    return ()=>window.clearTimeout(id);
  },[draft,busy,retry,reset]);
  const preview=(undo=false)=>run('3개월 청구와 마감 대조',async alive=>{
    const data=undo?await request<Review>('undo',{id:saved?.id}):await request<Review>('preview',{conditions:cond});
    if(alive()){activity?.finish('waiting','적용 내용과 금액 확인 필요');reset();setDraft(data);focus();}
  });
  const cancel=()=>run('변경안 취소',async alive=>{
    await request('cancel',{id:draft?.id});
    if(alive()&&followUp){activity?.finish('stopped','변경안 취소');close();return;}
    if(alive()){reset();setStatus('변경안을 취소했습니다. 원장은 그대로입니다.');focus();}
  });
  const guide=()=>run('Gemini 검토 순서 추천',async alive=>{
    const data=await request<Tips>('guide',{id:draft?.id});
    if(alive())setTips(data);
  });
  const result=(id:string,save=false)=>run(save?'저장 이력과 청구 대조':'승인 결과 재조회',async alive=>{
    const data=save?await request<Receipt>('confirm',{id,confirmed:true}):await request<Receipt>('receipt',{id});
    if(alive()){
      if(data.id!==id)throw new Error('처리 번호를 다시 확인하세요.');
      activity?.finish(data.verified?'done':'attention',data.verified?'청구와 저장 이력 일치':'청구 원장 재확인 필요');
      reset();setSaved(data);onReceipt?.(data);focus();
    }
  },save);
  const outcome=draft||saved,disabled=!!busy;
  const counts=outcome?group(outcome.plan):undefined;
  return <div className="pc-lab bt-lab">
    <div className="pc-top"><button className="pc-back" disabled={disabled} onClick={close}><ArrowLeft size={16}/>{followUp?.source==='chat'?'대화로 돌아가기':followUp?'회신함으로 돌아가기':'업무로 돌아가기'}</button>
      <span><ShieldCheck size={15}/>가상 자료 전용</span></div>
    <div className="pc-head"><div><h1>청구팀 변경</h1><p>숙소·차량·카드의 적용일과 청구 금액을 비교합니다.</p></div>
      {desk&&!draft&&!saved&&<button disabled={disabled} aria-expanded={history} onClick={()=>setHistory(!history)}>
        <History size={16}/>변경 이력 {desk.history.length}</button>}</div>
    <div ref={top} className="bt-top" tabIndex={-1}>
      <ol className="bt-steps" aria-label="변경 단계">{['조건 선택','세 달 비교','처리 결과'].map((s,i)=>
        <li key={s} aria-current={i===(draft?1:saved?2:0)?'step':undefined}><b>{i+1}</b>{s}</li>)}</ol>
      {history&&desk&&<div className="bt-history"><h2>최근 변경 이력</h2>
        {!desk.history.length&&<p>아직 저장한 변경이 없습니다.</p>}
        {desk.history.map(h=><button key={h.id} disabled={disabled} onClick={()=>result(h.id)}>
          <span>{h.day} · {h.reverse?h.to:h.from} → {h.reverse?h.from:h.to}</span>
          <b>{h.reverse?'복원':'반영'} {h.done}건 · 보류 {h.held}건</b><small>{stamp(h.at)} 저장</small></button>)}</div>}
      {(status||busy)&&<p role="status" className="bt-note">{busy||status}</p>}
      {error&&<p role="alert" className="bt-warn">{error} {!desk&&<button disabled={disabled} onClick={()=>followUp?close():load()}>다시 조회</button>}</p>}
      {desk&&cond&&!outcome&&<TransferPicker c={cond} desk={desk} update={v=>{setError('');setStatus('');setCond(v);}}
        disabled={disabled} preview={()=>preview()}/>}
      {saved&&<h2 role="status" className={saved.verified?'bt-note':'bt-warn'}>{saved.verified?
        <><CheckCircle2 size={19}/>{saved.plan.reverse?'되돌리기 완료':'변경 저장 완료'} · 청구와 이력 일치</>:
        '저장 이력이 현재 원장과 다릅니다. 최신 이력을 확인하세요.'}</h2>}
      {outcome&&<TransferComparison key={outcome.id} plan={outcome.plan} saved={!!saved}/>}
      {draft&&counts&&<>
        {!retry&&<div className="bt-assist">
          <button disabled={disabled} onClick={guide}><Sparkles size={16}/>Gemini 검토 순서 추천</button>
          <small>검토 항목만 전송합니다. 팀과 자산 이름, 금액은 전송하지 않습니다.</small>
          {tips&&<ol>{tips.map(t=><li key={t.code}><b>{t.label}</b> {t.text}</li>)}</ol>}
        </div>}
        {counts.ready>0?<div className="bt-confirm">
          <p>{retry?'저장 여부가 불분명합니다. 같은 요청 번호로 확인하거나 이력을 조회하세요.':
            '승인 기한 '+stamp(draft.expires)+' · 보류된 자산과 실제 배정은 유지됩니다.'}</p>
          <strong>{draft.plan.views.filter(v=>!v.hold).map(v=>v.name).join(' · ')}</strong>
          <label><input type="checkbox" checked={checked} disabled={disabled} onChange={e=>setChecked(e.target.checked)}/>
            적용일과 자산별 금액을 확인했습니다.</label>
        </div>:<p className="bt-warn">모든 자산이 보류되었습니다. 조건을 다시 선택하세요.</p>}
        <div className="bt-actions">
          {ask&&!retry&&!draft.plan.reverse&&<button disabled={disabled} onClick={()=>ask(draft)}>담당자에게 두 후보 확인</button>}
          {retry?<button disabled={disabled} onClick={()=>followUp?close():load('',true)}>이력 다시 조회</button>:
            <button disabled={disabled} onClick={cancel}>{counts.ready?'변경안 취소':'조건 다시 선택'}</button>}
          {counts.ready>0&&<button className="bt-primary" disabled={disabled||!checked} onClick={()=>result(draft.id,true)}>
            {retry?'같은 요청으로 재확인':draft.plan.reverse?'되돌리기 승인':'승인 후 가상 원장 반영'}</button>}
        </div>
      </>}
      {saved&&<>
        <p>{stamp(saved.savedAt)} 저장 {saved.reused&&'· 기존 처리 결과'}</p>
        <div className="bt-actions">
          {saved.verified&&!saved.plan.reverse&&<button disabled={disabled} onClick={()=>preview(true)}><Undo2 size={16}/>되돌리기 검토</button>}
          <button disabled={disabled} onClick={()=>followUp?close():load('',true)}>{followUp?.source==='chat'?'대화에서 결과 보기':followUp?'회신 결과 보기':'이력 다시 조회'}</button>
          {!followUp&&<button className="bt-primary" disabled={disabled} onClick={()=>{void load();focus();}}>새 변경 시작</button>}
        </div>
      </>}
      <p className="bt-footer">가상 청구팀 이력과 청구 초안만 변경합니다. 확정·마감 내역과 2027년 2월의 예약은 유지됩니다.</p>
    </div>
  </div>;
}
