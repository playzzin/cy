import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,CheckCircle2,Clock3,FilePenLine,FlaskConical,Plus,RefreshCw,RotateCcw,Sparkles,TriangleAlert} from 'lucide-react';
import {api,Base,combine,Conflict,Desk,formatMonth,formatTime,limit,parseMemo,plain,Receipt,Review,saveApproved,Target,Tips} from './statementMemoModel';
import './preclose.css';
import './statementMemo.css';

const examples=['식대 영수증 확인 완료','교통비 증빙은 별도 첨부','최종 청구 전 현장별 내역 재확인'];
const message=(e:unknown)=>e instanceof Error?e.message:'요청을 확인할 수 없습니다. 다시 조회하세요.';
function Original({base,title}:{base:Base;title:string}){
  const text=plain(base.value);
  return <section className="sm-sheet">
    <div className="sm-label"><h2>{title}</h2><span>{text.length.toLocaleString('ko-KR')}자</span></div>
    {text?<p className="sm-text">{text}</p>:<p className="sm-empty">{base.value.status==='missing'?'아직 작성한 메모가 없습니다.':'내용이 비어 있습니다.'}</p>}
  </section>;
}
function Approval({checked,set,label}:{checked:boolean;set:(v:boolean)=>void;label:string}){
  return <label className="sm-check"><input type="checkbox" checked={checked} onChange={e=>set(e.target.checked)}/>{label}</label>;
}

export function StatementMemo({command='',close}:{command?:string;close:()=>void}){
  const [desk,setDesk]=useState<Desk>(),[base,setBase]=useState<Base>();
  const [target,setTarget]=useState<Target>({month:'',teamKey:''});
  const [addition,setAddition]=useState(''),[warning,setWarning]=useState(''),[error,setError]=useState('');
  const [review,setReview]=useState<Review>(),[conflict,setConflict]=useState<Base>(),[receipt,setReceipt]=useState<Receipt>();
  const [tips,setTips]=useState<Tips>([]),[checked,setChecked]=useState(false),[undo,setUndo]=useState(false);
  const [busy,setBusy]=useState('준비 중'),[retry,setRetry]=useState(0),[pending,setPending]=useState<Target>();
  const [uncertain,setUncertain]=useState(false);
  const lock=useRef(false),heading=useRef<HTMLDivElement>(null);
  const focus=()=>heading.current?.scrollIntoView?.({block:'start'});
  const clearReview=()=>{
    setChecked(false);setTips([]);setUndo(false);setReview(undefined);setConflict(undefined);setReceipt(undefined);
    setUncertain(false);setError('');setWarning('');setPending(undefined);
  };
  useEffect(()=>{
    let stopped=false;
    setBusy('준비 중');setError('');setBase(undefined);setDesk(undefined);clearReview();
    void (async()=>{
      const data=await api<Desk>('list');
      if(stopped)return;
      const {month,teamKey,addition:seed,warning:hint}=parseMemo(command,data);
      setDesk(data);setTarget({month,teamKey});setWarning(hint);setAddition(seed);
      if(month&&teamKey){
        const result=await api<Base>('read',{month,teamKey});
        if(!stopped)setBase(result);
      }
    })().catch(e=>{if(!stopped)setError(message(e));}).finally(()=>{if(!stopped)setBusy('');});
    return ()=>{stopped=true;};
  },[command,retry]);
  const run=async(label:string,work:()=>Promise<void>)=>{
    if(lock.current||busy)return;
    lock.current=true;setBusy(label);setError('');
    try{await work();}
    catch(e){
      const code=String((e as {code?:string})?.code||'');
      if(/unauthenticated|permission-denied/.test(code)||/로그인 계정/.test(message(e))){
        clearReview();setDesk(undefined);setBase(undefined);setAddition('');
      }
      setError(message(e));setChecked(false);
    }finally{lock.current=false;setBusy('');}
  };
  const change=(next:Target,discard=false)=>{
    if(!discard&&base&&addition.trim()&&!receipt){setPending(next);return;}
    clearReview();
    if(base)setAddition('');
    setBase(undefined);setTarget(next);
    if(next.month&&next.teamKey)void run('조회 중',async()=>setBase(await api<Base>('read',next)));
  };
  const nextView=(res:Conflict|Receipt|Review)=>{
    clearReview();
    if(res.kind==='conflict')setConflict(res.latest);
    if(res.kind==='review')setReview(res);
    if(res.kind==='receipt'){setReceipt(res);setBase(res.latest);setAddition('');}
    focus();
  };
  const preview=(s:Base)=>void run('추가안 비교 중',async()=>{
    const result=await api<Conflict|Review>('preview',{month:s.month,teamKey:s.teamKey,expected:s.value,scope:s.scope,addition:addition.trim()});
    if(result.kind==='review'&&(result.month!==s.month||result.teamKey!==s.teamKey||result.memo!==combine(s.value,addition).memo))
      throw new Error('검토안이 입력과 다릅니다. 최신 메모를 다시 조회하세요.');
    setBase(s);nextView(result);
  });
  const confirm=(s:Base,r:Review)=>void run('저장 후 대조 중',async()=>{
    if(!checked)return;
    setUncertain(false);
    try{nextView(await saveApproved(r,s.value));}
    catch(e){
      if(!/failed-precondition|invalid-argument|permission-denied|unauthenticated/.test(String((e as {code?:string})?.code)))setUncertain(true);
      throw e;
    }
  });
  const readBack=(id:string)=>void run('저장 기록 확인 중',async()=>nextView(await api<Receipt>('receipt',{id})));
  const backToEdit=()=>{
    if(review){
      void run('검토 취소 중',async()=>{
        await api('cancel',{id:review.id});clearReview();focus();
      });
    }else{if(conflict)setBase(conflict);clearReview();focus();}
  };
  const quit=()=>{
    if(review&&!uncertain)void run('검토 취소 중',async()=>{await api('cancel',{id:review.id});close();});
    else close();
  };
  const disabled=!!busy,editing=!review&&!receipt&&!conflict;
  const view=conflict||base;
  const diff=view&&combine(view.value,addition);
  const blocked=!!pending||disabled;
  const label=desk?.teams.find(t=>t.id===target.teamKey)?.name;
  const subject=label&&target.month?formatMonth(target.month)+' · '+label:'';
  const restoredText=receipt?plain(receipt.latest.value).slice(0,receipt.size):'';
  return <div className="pc-lab sm-lab">
    <div className="pc-top"><button type="button" className="pc-back" disabled={disabled} onClick={quit}><ArrowLeft size={16}/>업무로 돌아가기</button>
      <span><FlaskConical size={15}/>가상 자료 전용</span></div>
    <header className="pc-head"><div><h1>대납출력부 청구메모</h1>
      <p>선택한 팀의 청구서에만 문구를 추가합니다. 작업자 메모와 팀 정산은 그대로 유지됩니다.</p></div></header>
    {desk&&<div className="sm-filters">
      <label>청구 월<select aria-label="청구 월" value={target.month} disabled={blocked||!editing}
        onChange={e=>change({...target,month:e.target.value})}><option value="">월 선택</option>
        {desk.months.map(m=><option key={m} value={m}>{formatMonth(m)}</option>)}</select></label>
      <label>청구팀<select aria-label="청구팀" value={target.teamKey} disabled={blocked||!editing}
        onChange={e=>change({...target,teamKey:e.target.value})}><option value="">팀 선택</option>
        {desk.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <button type="button" disabled={blocked||!editing||!subject} onClick={()=>void run('최신 메모 조회 중',async()=>{
        const result=await api<Base>('read',target);
        if(base&&addition.trim()&&(result.scope!==base.scope||result.value.revision!==base.value.revision)){
          if(result.scope!==base.scope)throw new Error('권한이나 소속이 변경됐습니다. 화면을 다시 열어 주세요.');
          nextView({kind:'conflict',latest:result});
        }else {setBase(result);setWarning('');}
      })}><RefreshCw size={15}/>다시 조회</button>
    </div>}
    <div className="sm-stage" ref={heading}>
      <div role="status" className="sm-status">{busy||warning}</div>
      {error&&<div className="sm-warn" role="alert">{error}{!desk&&<button disabled={disabled} onClick={()=>setRetry(retry+1)}>다시 시도</button>}</div>}
      {pending&&<div className="sm-warn" role="alert">대상을 바꾸면 작성하던 문구가 사라집니다.
        <button onClick={()=>setPending(undefined)}>계속 작성</button>
        <button onClick={()=>change(pending,true)}>문구를 비우고 변경</button></div>}
      {base&&diff&&<div aria-busy={disabled}>
        <div className="sm-heading"><strong>{subject}</strong><span>{receipt?'처리 결과':conflict?'변경 감지':review?'승인 대기':'문구 작성'}</span></div>
        {editing&&<><div className="sm-pair">
          <Original base={base} title="현재 청구메모"/>
          <section className="sm-sheet sm-write">
            <div className="sm-label"><h2><FilePenLine size={17}/><label htmlFor="sm-extra">추가할 문구</label></h2><span>+{diff.memo.length-diff.original.length}자</span></div>
            <textarea id="sm-extra" value={addition} disabled={blocked} rows={4} aria-describedby="sm-length"
              placeholder="예시를 고르거나 추가할 내용만 입력하세요." onChange={e=>{setAddition(e.target.value);setError('');setWarning('');}}/>
            <div className="sm-examples">{examples.map(x=><button key={x} disabled={blocked||addition.includes(x)||diff.memo.length+x.length+1>limit}
              onClick={()=>{setAddition(s=>s.trim()?s.trimEnd()+'\n'+x:x);setError('');setWarning('');}}><Plus size={13}/>{x}</button>)}</div>
          </section>
        </div>
        <div className="sm-foot"><div id="sm-length" aria-live="polite"><b>저장 후 {diff.memo.length.toLocaleString('ko-KR')} / 3,000자</b>
          <p>{diff.issue||(diff.newline?'기존 메모 다음 줄에 추가합니다.':'새 문구만 추가합니다.')}</p></div>
          <button className="pc-primary" disabled={blocked||!!diff.issue} onClick={()=>preview(base)}>추가안 검토</button></div>
        {base.history.length>0&&<section className="sm-history"><h2><Clock3 size={17}/>내 저장 기록</h2>
          {base.history.map(log=><button key={log.id} disabled={blocked||!!addition.trim()} onClick={()=>readBack(log.id)}>
            {formatTime(log.at)} · +{log.length}자 <span>결과 보기</span></button>)}</section>}</>}
        {conflict&&<>
          <div className="sm-warn" role="alert"><TriangleAlert size={17}/>다른 화면에서 메모가 바뀌어 저장하지 않았습니다. 작성한 문구는 아래에 남아 있습니다.</div>
          <div className="sm-pair"><Original base={base} title="처음 확인한 메모"/><Original base={conflict} title="최신 청구메모"/></div>
          <section className="sm-sheet sm-write"><h2>내 추가안</h2><p className="sm-text">{addition.trim()}</p></section>
          {diff.issue&&<p className="sm-warn">{diff.issue}</p>}
          <div className="sm-foot"><button disabled={disabled} onClick={backToEdit}>최신 메모에서 문구 편집</button>
            <button className="pc-primary" disabled={disabled||!!diff.issue} onClick={()=>preview(conflict)}>최신 내용으로 다시 검토</button></div>
        </>}
        {review&&<>
          <div className="sm-pair"><Original base={base} title="변경 전"/>
            <section className="sm-sheet"><div className="sm-label"><h2>저장할 청구메모</h2><span>{review.memo.length}자</span></div>
              <p className="sm-text">{diff.original}<ins>{review.memo.slice(diff.original.length)}</ins></p>
            </section></div>
          <div className="sm-guide"><button disabled={disabled} onClick={()=>void run('검토 순서 확인 중',async()=>{
            setTips(await api<Tips>('guide',{id:review.id}));
          })}><Sparkles size={16}/>Gemini 검토 순서 추천</button><p>항목 분류만 전달하며 메모 내용은 전송하지 않습니다.</p>
            {tips.length>0&&<ol>{tips.map(t=><li key={t.code}><b>{t.label}</b> {t.text}</li>)}</ol>}</div>
          {uncertain&&<div className="sm-warn">저장 결과 확인 전입니다. 같은 검토안은 한 번만 반영됩니다.
            <button disabled={disabled} onClick={()=>readBack(review.id)}>저장 결과 조회</button></div>}
          <Approval checked={checked} set={setChecked} label="청구 월과 팀, 추가 문구를 확인했습니다."/>
          <div className="sm-foot"><button disabled={disabled} onClick={backToEdit}>검토 취소 및 편집</button>
            <small>{formatTime(review.expires)}까지 승인 가능</small>
            <button className="pc-primary" disabled={disabled||!checked} onClick={()=>confirm(base,review)}>승인 후 가상 메모 저장</button></div></>}
        {receipt&&<>
          <div className={receipt.verified||receipt.restored?'sm-success':'sm-warn'} role="status">
            {receipt.verified||receipt.restored?<CheckCircle2 size={18}/>:<TriangleAlert size={18}/>}
            {receipt.restored?'되돌린 내용을 다시 확인했습니다.':receipt.verified?(receipt.reused?'이미 저장된 내용을 확인했습니다.':'저장 후 원문 대조 완료'):
              '저장 이후 변경이 있습니다. 아래 최신 메모를 확인하세요.'}
          </div>
          <Original base={receipt.latest} title="다시 읽은 청구메모"/>
          {undo&&receipt.verified&&<div className="sm-sheet"><h2>되돌린 뒤의 메모</h2><p className="sm-text">{restoredText||'빈 메모로 돌아갑니다.'}</p>
            <Approval checked={checked} set={setChecked} label="이번에 추가한 문구만 되돌립니다."/></div>}
          <div className="sm-foot"><button disabled={disabled} onClick={backToEdit}>새 문구 작성</button>
            <button disabled={disabled} onClick={()=>readBack(receipt.id)}>결과 다시 조회</button>
            {receipt.verified&&(!undo?<button disabled={disabled} onClick={()=>{setUndo(true);setChecked(false);}}><RotateCcw size={15}/>되돌리기 검토</button>:
              <button disabled={disabled||!checked} className="pc-primary" onClick={()=>void run('되돌리는 중',async()=>{
                nextView(await api<Receipt>('restore',{id:receipt.id,confirmed:true}));
              })}>되돌리기 승인</button>)}</div>
        </>}
      </div>}
    </div>
  </div>;
}
