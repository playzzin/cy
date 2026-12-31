import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,FlaskConical,Inbox as InboxIcon,RefreshCw,Send} from 'lucide-react';
import {BillingTransfer,FollowUp,TransferPicker} from './BillingTransfer';
import {Conditions,Desk,initial,Receipt,request,Review,stamp} from './billingTransferModel';
import {choices,consultQuestion,Detail,Inbox,openStatus,Prepared,Rechecked,rememberCase,Row} from './billingConsultModel';
import {Badge,ConsultDetails,LetterView} from './ConsultDetails';
import './billingConsult.css';

type Props={close:()=>void;command?:string;direct?:boolean;canAsk?:boolean};
export function BillingTasks({close,command='',direct,canAsk}:Props){
  const [previous,setPrevious]=useState<Review>();
  if(direct&&!previous)return <BillingTransfer close={close} command={command} ask={canAsk?setPrevious:undefined}/>;
  return <BillingConsult close={close} command={command} previous={previous}/>;
}
type Page='new'|'inbox'|'preview'|'case';
const allowedId=(id:string)=>/^[a-f0-9-]{36}$/.test(id);
export function BillingConsult({close,command='',previous}:{close:()=>void;command?:string;previous?:Review}){
  const [desk,setDesk]=useState<Desk>(),[box,setBox]=useState<Inbox>(),[config,setConfig]=useState<Conditions>();
  const [minutes,setMinutes]=useState(30),[page,setPage]=useState<Page>('new'),[sent,setSent]=useState(false);
  const [draft,setDraft]=useState<Prepared>(),[row,setRow]=useState<Detail>(),[followUp,setFollowUp]=useState<FollowUp>();
  const [checked,setChecked]=useState(false),[warning,setWarning]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('');
  const [expired,setExpired]=useState(false),[version,setVersion]=useState(0);
  const [stale,setStale]=useState(false);
  const lock=useRef(false),seq=useRef(0),top=useRef<HTMLDivElement>(null);
  const focus=()=>requestAnimationFrame(()=>{top.current?.focus();top.current?.scrollIntoView?.({block:'start'});});
  const run=useCallback(async(label:string,work:(active:()=>boolean)=>Promise<void>)=>{
    if(lock.current)return;
    const id=++seq.current,active=()=>seq.current===id;
    lock.current=true;setBusy(label);setWarning('');setError('');setChecked(false);
    try{await work(active);}
    catch(e){
      if(!active())return;
      const code=String((e as {code?:string})?.code||''),text=e instanceof Error?e.message:'연결 상태를 확인하세요.';
      if(/permission-denied|unauthenticated/.test(code)||/로그인 계정|권한|소속/.test(text)){
        setBox(undefined);setDesk(undefined);setRow(undefined);setDraft(undefined);setConfig(undefined);setFollowUp(undefined);
      }
      if(/aborted|failed-precondition/.test(code))setStale(true);
      setError(text);focus();
    }finally{if(active()){lock.current=false;setBusy('');}}
  },[]);
  const show=useCallback((detail:Detail)=>{
    setPage('case');setDraft(undefined);setRow(detail);setVersion(n=>n+1);
    setFollowUp(undefined);setExpired(false);setStale(false);rememberCase(detail.id);focus();
  },[]);
  const start=useCallback(()=>run('청구 이력과 회신함을 확인하고 있습니다.',async active=>{
    const incomingId=new URLSearchParams(window.location.search).get('case')||'';
    const question=consultQuestion(command);
    const inbox=await request<Inbox>('consultInbox');
    const data:Desk=inbox.incoming?{teams:inbox.teams,assets:[],history:[]}:
      await request<Desk>('list',question&&!previous?{question}:{}).catch(async e=>{
        if(!question||!String(e?.code).includes('invalid-argument'))throw e;
        if(active())setWarning('적용일과 기준 팀, 두 후보를 직접 확인하세요.');
        return request<Desk>('list');
      });
    if(!active())return;
    setBox(inbox);setDesk(data);
    if(!inbox.incoming)setConfig(initial(data,question));
    if(inbox.incoming||/회신함|회신.*보여|회신.*확인/.test(command))setPage('inbox');
    if(!previous&&allowedId(incomingId)){
      const d=await request<Detail>('consultDetail',{id:incomingId});
      if(active())show(d);
    }
  }),[run,command,previous,show]);
  useEffect(()=>{void start();return ()=>{seq.current++;lock.current=false;};},[start]);
  const loadCase=useCallback((id:string)=>run('원본과 회신을 대조하고 있습니다.',async active=>{
    const detail=await request<Detail>('consultDetail',{id});
    if(active())show(detail);
  }),[run,show]);
  useEffect(()=>{
    if(page!=='case'||!row||row.incoming||row.status!=='waiting'||followUp)return;
    const back=()=>{if(document.visibilityState==='visible')void loadCase(row.id);};
    document.addEventListener('visibilitychange',back);
    return ()=>document.removeEventListener('visibilitychange',back);
  },[page,row,followUp,loadCase]);
  useEffect(()=>{
    const until=page==='preview'?draft?.prepareUntil:page==='case'&&row&&openStatus(row)?row.deadline:0;
    if(!until)return;
    const timer=window.setTimeout(()=>setExpired(true),Math.max(0,until-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[page,draft,row]);
  const reset=(next:Page)=>{
    rememberCase('');setPage(next);setDraft(undefined);setRow(undefined);setExpired(false);setStale(false);
    setWarning('');setError('');setChecked(false);setFollowUp(undefined);focus();
  };
  const list=()=>void run('회신함을 불러오고 있습니다.',async active=>{
    const data=await request<Inbox>('consultInbox');
    if(active()){setBox(data);reset('inbox');}
  });
  const linked=previous&&!sent?previous:undefined;
  const prepare=()=>void run('담당자와 두 후보를 확인하고 있습니다.',async active=>{
    const data=await request<Prepared>('consultPrepare',linked?{previous:linked.id,minutes}:{conditions:config,minutes});
    if(active()){setDraft(data);setExpired(false);setStale(false);setPage('preview');focus();}
  });
  const transition=(action:'consultAnswer'|'consultSend'|'consultWithdraw',id:string,details:object={})=>
    void run('요청 상태를 저장하고 다시 확인하고 있습니다.',async active=>{
      const response=await request<Row>(action,{id,confirmed:true,...details});
      if(!active())return;
      setSent(true);rememberCase(response.id);
      const data=await request<Detail>('consultDetail',{id:response.id});
      if(active())show(data);
    });
  const recheck=(c:Detail)=>void run('회신과 현재 원장으로 세 달을 다시 비교합니다.',async active=>{
    const review=await request<Rechecked>('consultReview',{id:c.id,previous:c.activeId});
    if(!active())return;
    const note=review.replyChanged?'회신 뒤 원장이 바뀌어 새로 계산했습니다.':review.sourceChanged?
      '요청 뒤 원장이 바뀌어 새로 계산했습니다.':'최신 원장을 다시 대조했습니다.';
    setFollowUp({draft:review,notice:'담당자 회신 · '+review.plan.to+' · '+note+' 직접 확인하기 전에는 변경되지 않습니다.'});
  });
  const receipt=(id:string)=>void run('최종 반영 여부를 확인합니다.',async active=>{
    const saved=await request<Receipt>('receipt',{id});
    if(active())setFollowUp({saved,notice:'회신에 따라 처리한 변경 이력입니다.'});
  });
  if(followUp&&row)return <BillingTransfer followUp={followUp} close={()=>{
    setFollowUp(undefined);void loadCase(row.id);
  }}/>;
  const disabled=!!busy;
  const name=(id:string)=>desk?.teams.find(t=>t.id===id)?.name||'선택 필요';
  const candidateNames=(from:string,first?:string)=>desk?.teams.filter(t=>t.name!==from)
    .sort((a,b)=>Number(b.name===first)-Number(a.name===first)).map(t=>t.name).join(' · ');
  const title=box?.incoming?'받은 요청':'보낸 요청';
  const busyCount=box?.items.filter(v=>openStatus(v)).length;
  return <div className="pc-lab bt-lab bc-lab">
    <div className="pc-top"><button className="pc-back" disabled={disabled} onClick={close}><ArrowLeft size={16}/>업무로 돌아가기</button>
      <span><FlaskConical size={16}/>가상 자료 전용</span></div>
    <div className="pc-head"><div><h1>청구팀 담당자 확인</h1>
      <p>{box?.incoming?'가상 청구 담당자 계정입니다. 원본을 확인하고 후보 한 곳을 선택하거나 반려하세요.':
        '후보 두 팀을 담당자에게 묻고, 회신을 받은 뒤 최신 청구 내역을 검토합니다.'}</p></div>
      {box&&<div className="bc-nav">
        {!box.incoming&&<button aria-pressed={page==='new'||page==='preview'} disabled={disabled} onClick={()=>reset('new')}>새 요청</button>}
        <button aria-pressed={page==='inbox'||page==='case'} disabled={disabled} onClick={list}><InboxIcon size={16}/>{title}</button>
      </div>}
    </div>
    <div tabIndex={-1} ref={top} className="bc-top">
      <div role="status">{(busy||warning)&&<p className="bt-note">{busy||warning}</p>}</div>
      {error&&<div className="bt-warn" role="alert">{error}
        {!box&&<button disabled={disabled} onClick={()=>void start()}>다시 조회</button>}</div>}
      {desk&&box&&page==='new'&&!box.incoming&&config&&<>
        <section className="bc-route" aria-label="담당자 확인 순서">
          <div><b>01</b><span>두 후보 선택</span></div>
          <div><b>02</b><span>담당자 회신</span></div>
          <div><b>03</b><span>재검토 후 승인</span></div>
        </section>
        <div className="bc-config">
          <div><span>받는 사람</span><strong>{box.reviewer}</strong></div>
          <label>회신 기한<select value={minutes} aria-label="회신 기한" disabled={disabled} onChange={e=>setMinutes(Number(e.target.value))}>
            {choices.map(([value,label])=><option key={value} value={value}>미리보기부터 {label}</option>)}</select></label>
          <div><span>후보 청구팀</span><strong>{linked?candidateNames(linked.plan.from,linked.plan.to):
            config.from?candidateNames(name(config.from),name(config.to)):'기존 팀을 선택하세요'}</strong></div>
        </div>
        {linked?<section className="bc-original"><h2>비교 중인 변경안</h2>
          <p>{linked.plan.day} · 기존 {linked.plan.from} · {linked.plan.views.map(v=>v.name).join(' / ')}</p>
          <p>확인 요청을 보내면 이 변경안으로는 승인할 수 없습니다.</p>
          <button className="bc-primary" disabled={disabled} onClick={prepare}>요청문 미리보기</button></section>:
          <TransferPicker desk={desk} c={config} disabled={disabled} update={v=>{setConfig(v);setWarning('');setError('');}} preview={prepare} consult/>}
      </>}
      {desk&&draft&&page==='preview'&&<>
        <h2 className="bc-title">{draft.day} · 기존 {name(draft.conditions.from)} · {draft.count}개 자산</h2>
        <p>{desk.assets.filter(a=>draft.conditions.ids.includes(a.id)).map(v=>v.name).join(' · ')}</p>
        <LetterView row={draft}/>
        {(expired||stale)&&<p className="bc-alert">최신 조건으로 요청문을 다시 확인하세요.</p>}
        <label className="bc-check"><input type="checkbox" checked={checked} disabled={disabled||expired||stale} onChange={e=>setChecked(e.target.checked)}/>
          받는 사람과 요청 내용, 회신 기한을 확인했습니다.</label>
        <div className="bc-actions"><button disabled={disabled} onClick={()=>reset('new')}>조건 수정</button>
          <button className="bc-primary" disabled={!checked||disabled||expired||stale} onClick={()=>transition('consultSend',draft.id)}>
            <Send size={16}/>가상 담당자에게 요청</button></div>
      </>}
      {box&&page==='inbox'&&<>
        <div className="bc-flex"><h2>{title} · 진행 중 {busyCount}건</h2>
          <button disabled={disabled} onClick={list}><RefreshCw size={16}/>새로고침</button></div>
        <div className="bc-list">
          {!box.items.length&&<p>아직 {title}이 없습니다.</p>}
          {box.items.map(r=><button key={r.id} disabled={disabled} onClick={()=>void loadCase(r.id)}>
            <Badge row={r}/><strong>{r.day} · {r.count}개 자산 {r.answer&&'· '+r.answer}</strong>
            <span>{stamp(r.deadline)}까지 · {r.id.slice(0,8)}</span></button>)}
        </div><p>최근 요청 30건까지 표시합니다.</p>
      </>}
      {desk&&row&&page==='case'&&<ConsultDetails key={version} row={row} desk={desk} busy={disabled} expired={expired} stale={stale}
        refresh={()=>void loadCase(row.id)} reply={choice=>transition('consultAnswer',row.id,{choice,evidence:row.evidence})}
        withdraw={()=>transition('consultWithdraw',row.id)} review={()=>recheck(row)} receipt={()=>receipt(row.appliedId)}/>}
      <p className="bt-footer">가상 청구팀 원장만 사용합니다. 카카오톡·이메일·ERP 메시지는 발송하지 않습니다.</p>
    </div>
  </div>;
}
