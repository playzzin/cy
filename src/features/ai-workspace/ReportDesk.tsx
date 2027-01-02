import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowUpRight,CheckCircle2,FileDown,FileSpreadsheet,FolderOpen,RefreshCw,ShieldCheck,X} from 'lucide-react';
import {hubRequest} from './workHubModel';
import type {Feature} from './AgentAccess';
import {visibleMenus} from './menuWork';
import {library,reportFor,isHR,isDocument,samples} from './reportCatalog';
import {retryRead,explainFailure} from './recovery';
import {allowed,amount,commitDraft,Draft,downloadFile,empty,FileKind,Filter,Plan,Report,requestFile,selected,validate} from './reportModel';
import {ReportTable,Items} from './ReportTable';
import './reportDesk.css';

type Props={initial?:string;path?:string;back?:()=>void;features:Feature[];requestedScope?:Filter};
const paths=()=>visibleMenus().map(link=>link.path);
const groups=Array.from(new Set(library.map(r=>r.group)));
const transaction='/transaction/manage';
export default function ReportDesk({initial='',path,back,features,requestedScope=empty}:Props){
  const canSave=features.includes('save'),canExport=features.includes('export');
  const [routes,refresh]=useState(paths);
  const [text,setText]=useState(initial);
  const [data,setData]=useState<Report>();
  const [mode,setMode]=useState<Plan['mode']>('read');
  const [choice,pick]=useState('');
  const [purpose,setPurpose]=useState('확인용');
  const [draft,review]=useState<Draft>();
  const [consent,approve]=useState(false);
  const [receipt,setReceipt]=useState<{number:string;month:string}>();
  const [busy,wait]=useState('');
  const [error,fail]=useState('');
  const [notice,say]=useState('');
  const [preview,show]=useState('');
  const [open,expand]=useState(!initial&&!path);
  const epoch=useRef(0),lock=useRef(false),panel=useRef<HTMLDivElement>(null),checkPanel=useRef<HTMLDivElement>(null);
  const menuKey=useRef(JSON.stringify(routes.slice().sort()));
  const hasReview=useRef(false);
  hasReview.current=!!draft;
  const reset=useCallback(()=>{
    show('');say('');fail('');review(undefined);approve(false);setReceipt(undefined);pick('');setPurpose('확인용');
  },[]);
  const run=useCallback(async(label:string,task:(guard:()=>void)=>Promise<void>)=>{
    if(lock.current||document.hidden)return;
    const n=++epoch.current;
    const guard=()=>{if(n!==epoch.current||document.hidden)throw Error('화면이 바뀌었습니다.');};
    lock.current=true;wait(label);fail('');say('');show('');
    try{await task(guard);}
    catch(e){
      if(n===epoch.current){
        fail(explainFailure(e));review(undefined);approve(false);setData(undefined);pick('');expand(true);
      }
    }finally{if(n===epoch.current){lock.current=false;wait('');}}
  },[]);
  const read=useCallback((route:string,scope:Filter=empty,question='')=>{
    void run(question?'Gemini가 업무를 분류하고 원본을 확인합니다':'메뉴 권한과 원본을 확인합니다',async guard=>{
      reset();setData(undefined);
      const result:Plan=question?await hubRequest<Plan>('menuReportPlan',{question}):
        {report:await retryRead(()=>hubRequest<Report>('menuReport',{path:route,scope}),guard,wait),mode:'read',model:''};
      guard();
      const d=validate(result.report,question?result.report.path:route,question?undefined:scope);
      if(path&&d.path!==path)throw Error('다른 메뉴 자료입니다.');
      setData(d);setMode(result.mode);expand(false);
      if(question)say('Gemini 분류 완료 · '+d.title+' 원본 '+d.rows.length+'건 확인');
    });
  },[run,path,reset]);
  useEffect(()=>{
    const clear=()=>{
      const interrupted=lock.current;
      epoch.current++;lock.current=false;wait('');reset();setData(undefined);expand(true);
      fail(interrupted?'요청 중 화면이 바뀌었습니다. 저장 여부는 거래명세표 목록에서 먼저 확인하세요.':'화면이나 메뉴가 바뀌었습니다. 다시 조회하세요.');
    };
    const refreshMenu=()=>{
      const next=paths(),key=JSON.stringify(next.slice().sort());
      if(key===menuKey.current)return;
      if(menuKey.current!=='[]')clear();
      menuKey.current=key;refresh(next);
    };
    const leave=()=>{
      if(!document.hidden)return;
      if(lock.current||hasReview.current)clear();
      else {show('');pick('');setPurpose('확인용');say('');}
    };
    window.addEventListener('cy-agent-menu-refresh',refreshMenu);
    document.addEventListener('visibilitychange',leave);
    refreshMenu();
    return ()=>{
      epoch.current++;lock.current=false;
      document.removeEventListener('visibilitychange',leave);
      window.removeEventListener('cy-agent-menu-refresh',refreshMenu);
    };
  },[reset]);
  const ready=routes.length>0;
  useEffect(()=>{
    if(ready&&(path||initial))read(path||'',requestedScope,initial);
  },[initial,path,read,ready,requestedScope]);
  useEffect(()=>{
    if(data)panel.current?.scrollIntoView({block:'nearest'});
  },[data]);
  useEffect(()=>{
    if(!draft)return;
    checkPanel.current?.scrollIntoView({block:'nearest'});
    const timer=setTimeout(()=>{review(undefined);approve(false);fail('검토 시간이 지났습니다. 다시 조회하세요.');},Math.max(0,draft.expires-Date.now()));
    return ()=>clearTimeout(timer);
  },[draft]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  const selectedRow=data?.rows.find(r=>r.id===choice);
  const hr=!!data&&isHR(data.key);
  const conversion=data&&isDocument(data.key)&&data.key!=='transaction'&&canSave&&routes.includes(transaction);
  const disabled=!!busy||!!draft;
  const getFile=(format:FileKind,view=false)=>{
    if(!data||!canExport||disabled)return;
    void run('원본을 다시 읽고 '+(format==='xlsx'?'엑셀':'PDF')+' 파일을 대조합니다',async guard=>{
      const file=await requestFile(data,format,choice,purpose,guard);guard();
      if(view)show(URL.createObjectURL(file.blob));else downloadFile(file);
      say((view?'미리보기 준비 완료':'다운로드 요청 완료')+' · 원본 일치 · '+file.name);
    });
  };
  const prepare=()=>{
    if(!data||!selectedRow||!conversion||disabled)return;
    void run('견적 품목과 세액을 대조합니다',async guard=>{
      const v=await hubRequest<Draft>('menuConvertReview',selected(data,choice));guard();
      if(!allowed(data.path)||!allowed(transaction)||v.source!==selectedRow.cells[1]||v.title!==selectedRow.cells[2]||
        v.client!==selectedRow.cells[3]||v.subtotal!==selectedRow.cells[5]||v.tax!==selectedRow.cells[6]||v.total!==selectedRow.cells[7]||
        JSON.stringify(v.parts)!==JSON.stringify(selectedRow.parts))throw Error('선택한 견적과 항목이 다릅니다.');
      approve(false);review(v);
    });
  };
  const save=()=>{
    if(!data||!draft||busy||!consent||!conversion)return;
    void run('거래명세표 초안을 저장하고 원본을 재확인합니다',async guard=>{
      await commitDraft(data,choice,draft,guard,wait);guard();
      setReceipt({number:draft.number,month:draft.day.slice(0,7)});
      review(undefined);approve(false);setData(undefined);expand(false);
      say('거래명세표 초안 저장 완료 · 저장 직후와 1.2초 뒤 확인');
    });
  };
  const updateFilter=(field:keyof Filter,value:string)=>{
    if(data)read(data.path,{...(field==='month'?empty:data.scope),[field]:value});
  };
  return <section className={'cy-rp'+(path?' rp-embed':'')} aria-label="메뉴 보고서">
    {back&&<header className="rp-heading">
      <button type="button" onClick={back} disabled={!!busy}><ArrowLeft size={16}/> 대화로</button>
      <strong>보고서·증명서</strong><span>가상 DEV</span>
    </header>}
    {!path&&<div className="rp-input">
      <div className="rp-kicker">청연 ERP　 /　 가상 자료 전용</div>
      <h2>어떤 자료를 정리할까요?</h2>
      <p>메뉴 이름과 조회 월을 적으세요. 개인정보는 입력하지 마세요.</p>
      <form onSubmit={e=>{e.preventDefault();if(text.trim()&&!disabled)read('',empty,text.trim());}}>
        <textarea aria-label="보고서 요청" placeholder={samples[0]} maxLength={180} value={text} disabled={disabled}
          onChange={e=>setText(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(text.trim()&&!disabled)read('',empty,text.trim());}}}/>
        <button type="submit" className="rp-primary" disabled={disabled||!text.trim()}>요청하기 <ArrowUpRight size={16}/></button>
      </form>
      <div className="rp-buttons">{['팀별 출력','현장별 공수','숙소 청구','자재 입출고','재직증명서','견적 → 거래명세표'].map((s,i)=>
        <button type="button" key={s} aria-label={s+' 예시 입력'} disabled={disabled} onClick={()=>setText(samples[i])}>{s}</button>)}</div>
      <button type="button" disabled={disabled} className="rp-toggle" aria-expanded={open} onClick={()=>expand(!open)}>
        <FolderOpen size={17}/>{open?'메뉴 접기':'메뉴에서 선택'}</button>
      {open&&<div className="rp-catalog">{groups.map(group=>{
        const entries=library.filter(d=>d.group===group&&features.includes(d.feature)&&d.paths.some(p=>routes.includes(p)));
        return entries.length?<div key={group}><b>{group}</b><div className="rp-buttons">{entries.map(d=>
          <button key={d.key} type="button" disabled={disabled} aria-pressed={data?.key===d.key} onClick={()=>{
            const route=(d.paths as readonly string[]).find(p=>routes.includes(p));
            if(route){setText('');read(route);}
          }}>{d.title}</button>)}</div></div>:null;
      })}</div>}
    </div>}
    <div className="rp-feedback" aria-live="polite">
      {busy&&<p role="status">{busy}…</p>}
      {error&&<p role="alert">{error}</p>}
      {notice&&<p role="status" className="rp-ok"><CheckCircle2 size={17}/>{notice}</p>}
      {path&&!busy&&!data&&!receipt&&<button type="button" onClick={()=>read(path)}>다시 조회</button>}
    </div>
    {receipt&&<div className="rp-receipt"><h3>{receipt.number}</h3><p>초안은 거래명세표 관리에서 확인할 수 있습니다. 거래처에는 발송되지 않았습니다.</p>
      {!path&&<button className="rp-primary" type="button" onClick={()=>read(transaction,{...empty,month:receipt.month})}>저장한 달의 거래명세표 확인</button>}
      {path&&<button type="button" onClick={()=>read(path)}>견적서 다시 조회</button>}
    </div>}
    {data&&<div className="rp-result" ref={panel}>
      <div className="rp-result-title"><h3>{data.title}</h3>
        <button type="button" disabled={disabled} onClick={()=>read(data.path,data.scope)}><RefreshCw size={15}/> 다시 조회</button>
      </div>
      <div className="rp-filters">{(['month','team','site'] as const).map(field=>{
        const options=field==='month'?data.periods:field==='team'?data.teams:data.sites;
        if(!options.length)return null;
        return <label key={field}>{field==='month'?'조회 월':field==='team'?'팀':'현장'}
          <select disabled={disabled} value={data.scope[field]} onChange={e=>updateFilter(field,e.target.value)}>
            {field!=='month'&&<option value="">전체</option>}
            {options.map(o=><option key={o} value={o}>{o}</option>)}
          </select>
        </label>;
      })}</div>
      <p>{data.note}</p>
      {mode==='convert'&&<p className="rp-tip">승인된 견적 한 건을 고르면 품목과 금액을 그대로 가져와 거래명세표 초안을 준비합니다.</p>}
      <ReportTable data={data} choice={choice} disabled={disabled} pick={r=>{pick(r.id);say('');fail('');show('');}}/>
      {selectedRow&&hr&&<div className="rp-subject">
        <strong>{selectedRow.cells[0]} · {selectedRow.cells[1]}</strong>
        <p>{selectedRow.cells[2]} ~ {selectedRow.cells[3]} · {selectedRow.cells[4]}</p>
        <label>발급 용도<select disabled={disabled} value={purpose} onChange={e=>{setPurpose(e.target.value);show('');say('');}}>
          {['확인용','제출용','보관용'].map(v=><option key={v}>{v}</option>)}</select></label>
      </div>}
      {selectedRow?.parts&&!draft&&<div className="rp-subject">
        <strong>{selectedRow.cells[2]} · {selectedRow.cells[1]}</strong>
        <Items parts={selectedRow.parts}/>
        {conversion&&(selectedRow.created?<p>이미 작성한 명세표가 있습니다.</p>:
          <button className="rp-primary" type="button" disabled={disabled||selectedRow.cells[4]!=='승인'} onClick={prepare}>거래명세표 초안 검토</button>)}
      </div>}
      {draft&&<div className="rp-review" ref={checkPanel}>
        <h3><ShieldCheck size={18}/>거래명세표 저장 전 확인</h3>
        <p>견적 {draft.source} → 명세표 {draft.number}</p>
        <strong>{draft.title}</strong>
        <p>{draft.supplier} → {draft.client} · {draft.day}</p>
        <Items parts={draft.parts}/>
        <p>공급가액 {amount(draft.subtotal)}원 + 세액 {amount(draft.tax)}원</p>
        <strong>합계 {amount(draft.total)}원</strong>
        <p>원본 견적을 유지하고 새 초안 한 건만 저장합니다. 외부 발송은 없습니다.</p>
        <label><input type="checkbox" checked={consent} disabled={!!busy} onChange={e=>approve(e.target.checked)}/> 거래처·품목·금액을 확인했습니다.</label>
        <div className="rp-buttons">
          <button type="button" disabled={!!busy} onClick={()=>{review(undefined);approve(false);say('초안 검토를 취소했습니다. 저장하지 않았습니다.');}}>취소</button>
          <button type="button" className="rp-primary" disabled={!consent||!!busy} onClick={save}>승인하고 초안 저장</button>
        </div>
      </div>}
      {!draft&&canExport&&!!data.rows.length&&<div className="rp-actions">
        <p>{hr?'선택한 한 명의 실습용 증명서를 만듭니다.':'현재 조건의 전체 '+data.rows.length+'건을 원본과 다시 대조합니다.'}</p>
        <div className="rp-buttons">
          {!hr&&<button type="button" className={mode==='xlsx'||mode==='both'?'rp-primary':''} disabled={disabled} onClick={()=>getFile('xlsx')}><FileSpreadsheet size={16}/>엑셀 받기</button>}
          <button type="button" disabled={disabled||(hr&&!selectedRow)} onClick={()=>getFile('pdf',true)}>PDF 미리보기</button>
          <button type="button" disabled={disabled||(hr&&!selectedRow)} className={hr||mode==='pdf'||mode==='both'?'rp-primary':''} onClick={()=>getFile('pdf')}><FileDown size={16}/>PDF 받기</button>
        </div>
      </div>}
      {preview&&<div className="rp-preview"><button type="button" onClick={()=>show('')}><X size={15}/>미리보기 닫기</button>
        <iframe title={data.title+' PDF 미리보기'} src={preview}/></div>}
    </div>}
  </section>;
}
