import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,Boxes,CheckCircle2,ClipboardList,Expand,History,Plus,ScanLine,Sparkles,X} from 'lucide-react';
import {Analysis,Desk,kinds,Mode,money,Preview,RecordView,slipApi,Source,stamp} from './materialSlipModel';
import {Approval,CheckRows,Receipt} from './SlipReview';
import './materialSlip.css';

type Props={close:()=>void};
export function MaterialSlip({close}:Props){
  const [desk,setDesk]=useState<Desk>();
  const [serial,setSerial]=useState(''),[photo,setPhoto]=useState<Source>();
  const [data,setData]=useState<Analysis>(),[proof,setProof]=useState<Preview>();
  const [selected,choose]=useState<number[]>([]),[record,setRecord]=useState<RecordView>();
  const [history,showHistory]=useState(false),[busy,setBusy]=useState(''),[error,setError]=useState('');
  const [zoom,setZoom]=useState<'fit'|'full'|'rows'>('fit');
  const current=useRef(0),lock=useRef(false),dialog=useRef<HTMLDialogElement>(null);
  const pane=useRef<HTMLElement>(null);
  const reset=useCallback(()=>{
    setData(undefined);setProof(undefined);choose([]);setRecord(undefined);setError('');
  },[]);
  const run=useCallback(async(label:string,task:(alive:()=>boolean)=>Promise<void>)=>{
    if(lock.current)return;
    const token=++current.current;
    const alive=()=>current.current===token;
    lock.current=true;setBusy(label);setError('');
    try{await task(alive);}
    catch(err){
      if(!alive())return;
      const message=err instanceof Error?err.message:'상태를 확인하지 못했습니다. 최근 입고를 확인해 주세요.';
      if(/권한|로그인|소속|계정/.test(message)){reset();setDesk(undefined);setPhoto(undefined);}
      if(/다시 대조/.test(message))reset();
      setError(message);
    }finally{
      if(alive()){setBusy('');lock.current=false;}
    }
  },[reset]);
  const open=useCallback(async(id:string,alive:()=>boolean)=>{
    reset();showHistory(false);setPhoto(undefined);setSerial(id);
    const source=await slipApi<Source>('open',{serial:id});
    if(alive())setPhoto(source);
  },[reset]);
  const load=useCallback((previous?:string)=>run('전표 불러오는 중',async alive=>{
    const next=await slipApi<Desk>('list');
    if(!alive())return;
    setDesk(next);
    if(!next.items.length)throw new Error('가상 자재·주문 자료를 먼저 준비해 주세요.');
    await open(next.items.find(i=>i.serial===previous)?.serial||next.items[0].serial,alive);
  }),[open,run]);
  useEffect(()=>{
    void load();
    return ()=>{current.current++;lock.current=false;};
  },[load]);
  const focus=()=>requestAnimationFrame(()=>{
    pane.current?.focus({preventScroll:true});
    pane.current?.scrollIntoView?.({block:'start'});
  });
  const issue=()=>run('새 가상 전표 준비 중',async alive=>{
    const issued=await slipApi<{serial:string}>('issue');
    const next=await slipApi<Desk>('list');
    if(alive()){setDesk(next);await open(issued.serial,alive);}
  });
  const analyze=(mode:Mode)=>run(mode==='source'?'원본과 주문서 비교 중':'Gemini가 가상 전표를 읽는 중',async alive=>{
    const result=await slipApi<Analysis>('read',{serial,mode});
    if(alive()){reset();setData(result);focus();}
  });
  const preview=()=>run('선택 품목과 잔량 재확인 중',async alive=>{
    const result=await slipApi<Preview>('preview',{id:data?.id,lines:selected});
    if(alive()){setProof(result);focus();}
  });
  const confirm=()=>run('입고 후 원장 확인 중',async alive=>{
    const result=await slipApi<RecordView>('confirm',{id:proof?.id,confirmed:true});
    if(alive()){reset();setRecord(result);focus();}
  });
  const inspect=(id:string)=>run('입고 원장 대조 중',async alive=>{
    const result=await slipApi<RecordView>('verify',{id});
    if(alive()){reset();showHistory(false);setRecord(result);focus();}
  });
  const recent=()=>run('최근 입고 불러오는 중',async alive=>{
    const next=await slipApi<Desk>('list');
    if(alive()){reset();setDesk(next);showHistory(true);focus();}
  });
  const back=()=>load(serial);
  const frozen=!!busy;
  const step=record?3:proof?2:data?1:0;
  const changed=history||!!record;
  return <section className="ms-lab" aria-label="자재 입고 전표 대조" aria-busy={frozen}>
    <div className="ms-pair ms-toolbar">
      <button disabled={frozen} onClick={close}><ArrowLeft size={16}/>AI 업무 도우미</button>
      <button disabled={frozen} onClick={history?back:recent}><History size={16}/>{history?'전표 목록':'최근 입고'}</button>
    </div>
    <header className="ms-hero">
      <div><span className="ms-eyebrow"><Boxes size={17}/>자재 관리 · 가상 자료 전용</span>
        <h1>자재 입고 전표 대조</h1>
        <p>{desk?.company||'가상 현장'} · 주문 잔량과 규격을 대조하고 선택한 품목만 입고합니다.</p>
      </div>
      {!history&&<ol>{['전표','대조','확인','결과'].map((title,i)=>
        <li key={title} aria-current={i===step?'step':undefined} data-complete={i<step}>
          {i<step?<CheckCircle2 size={19}/>:<b>{i+1}</b>} {title}</li>)}</ol>}
    </header>
    {busy&&<p role="status" className="ms-state">{busy}…</p>}
    {error&&<div role="alert" className="ms-err">{error} <button onClick={back} disabled={frozen}>다시 불러오기</button></div>}
    <div className={changed?'ms-single':'ms-grid'}>
      {!changed&&desk&&<aside className="ms-card ms-original">
        <div className="ms-pair"><h2>납품 전표</h2>
          <button onClick={issue} disabled={frozen||!!data}><Plus size={15}/>새 연습 전표</button>
        </div>
        <select aria-label="연습 전표" disabled={frozen||!!proof} value={serial}
          onChange={e=>{const id=e.target.value;void run('전표 불러오는 중',alive=>open(id,alive));}}>
          {desk.items.map(i=><option key={i.serial} value={i.serial}>IN-{i.serial} · {kinds[i.kind]}</option>)}
        </select>
        {photo&&<>
          <button className="ms-image" aria-label="전표 원본 크게 보기" onClick={()=>{
            setZoom(window.innerWidth<768?'rows':'fit');
            dialog.current?.showModal();
          }}>
            <img src={'data:image/png;base64,'+photo.image} alt={photo.invoice+' 가상 전표'}/>
            <span><Expand size={14}/>크게 보기</span>
          </button>
          <dialog ref={dialog} aria-label="전표 원본" className="ms-zoom">
            <div className="ms-pair"><b>가상 전표 · {photo.invoice}</b><button onClick={()=>dialog.current?.close()}><X size={16}/>닫기</button></div>
            <div className="ms-views" role="group" aria-label="표시 방식">
              <button aria-pressed={zoom==='rows'} onClick={()=>setZoom('rows')}>품목별 원문</button>
              <button aria-pressed={zoom==='fit'} onClick={()=>setZoom('fit')}>전체 사진</button>
              <button aria-pressed={zoom==='full'} onClick={()=>setZoom('full')}>확대</button>
            </div>
            <div key={zoom} className="ms-scroll" tabIndex={0} aria-label="원본 내용" role="region">
              {zoom==='rows'?<>
                <p className="ms-help">{photo.site} · {photo.order} · {photo.date} · {photo.supplier}</p>
                {photo.rows?.map(r=><div key={r.line} className="ms-result-line">
                  <strong>{r.line}. {r.itemName} · {r.spec}</strong>
                  <p>수량 {r.quantity} {r.unit} · 단가 {money(r.unitPrice)}</p>
                </div>)}
              </>:<img className={zoom==='full'?'ms-full':''} src={'data:image/png;base64,'+photo.image} alt="가상 납품 전표 원본"/>}
            </div>
          </dialog>
          <dl className="ms-info">
            <div><dt>현장</dt><dd>{photo.site}</dd></div><div><dt>공급처</dt><dd>{photo.supplier}</dd></div>
            <div><dt>납품일</dt><dd>{photo.date}</dd></div><div><dt>주문서</dt><dd>{photo.order}</dd></div>
          </dl>
        </>}
      </aside>}
      <section className="ms-card ms-work" ref={pane} tabIndex={-1} aria-label="입고 처리">
        {history?<><h2>최근 입고 기록</h2><p className="ms-help">이 계정에서 처리한 최근 20건입니다. 선택하면 원장을 다시 확인합니다.</p>
          {!desk?.results.length&&<p>아직 입고한 전표가 없습니다.</p>}
          {desk?.results.map(r=><button key={r.id} className="ms-history" disabled={frozen} onClick={()=>inspect(r.id)}>
            <span><b>{r.invoice}</b> · {r.count}건 <small>{stamp(r.at)}</small></span><strong>{money(r.amount)}</strong>
          </button>)}</>:record?<Receipt busy={frozen} record={record} back={back} reload={()=>inspect(record.id)}/>:
        proof?<Approval busy={frozen} proof={proof} back={()=>{setProof(undefined);setError('');focus();}} submit={confirm}/>:
        data?<CheckRows data={data} busy={frozen} selected={selected} choose={choose} preview={preview} back={()=>{reset();focus();}}/>:
        photo?<div className="ms-intro">
          <div className="ms-symbol"><ScanLine size={30}/></div>
          <h2>무엇을 입고할지 확인해 보세요</h2>
          <p>전표에서 품명·규격·단위·수량·단가를 읽어 자재 목록, 주문서와 기존 입고 기록을 비교합니다.</p>
          <button className="ms-primary" disabled={frozen} onClick={()=>analyze('gemini')}><Sparkles size={18}/>Gemini로 전표 읽기</button>
          <button disabled={frozen} onClick={()=>analyze('source')}><ClipboardList size={17}/>가상 원본으로 바로 대조</button>
          <small>Gemini에는 표시된 가상 전표 이미지만 전송합니다. 직접 대조는 AI를 호출하지 않습니다. 확인 전에는 입고되지 않습니다.</small>
        </div>:null}
      </section>
    </div>
  </section>;
}
