import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowUpDown,Bookmark,CheckCircle2,ChevronDown,FileText,History,RefreshCw,ShieldCheck,Sparkles} from 'lucide-react';
import {clock,Code,Desk,Filter,Guide,Item,labels,matches,Original,request,Review,Summary} from './payrollCloseModel';
import './preclose.css';
import './payrollClose.css';

type Props={close:()=>void;command?:string};
type Alive=()=>boolean;
const types=Object.keys(labels) as Code[];
const empty={month:'',teamId:'all'};
function Finding({item,original,disabled,toggle}:{item:Item;original?:Original;disabled:boolean;toggle:()=>void}){
  return <li className="pay-finding">
    <button type="button" disabled={disabled} aria-expanded={!!original} onClick={toggle} className="pay-show">
      <span className={'pay-type pay-'+item.code}>{labels[item.code]}</span>
      <span className="pay-person"><strong>{item.name}</strong><small>{item.team} · {item.state}</small></span>
      <span className="pay-comparison"><strong>{item.title}</strong><span>{item.detail}</span></span>
      <span className="pay-detail">{original?'닫기':'원본 확인'} <ChevronDown size={15}/></span>
    </button>
    {original&&<div className="pay-lines">
      <strong><FileText size={16}/>원본 대조 · {item.name}</strong>
      {original.lines.map((line,i)=><div key={i}><strong>{line.title}</strong><small>{line.ref}</small><span>{line.value}</span></div>)}
      <p>{original.advice}</p>
    </div>}
  </li>;
}
export function PayrollClose({close,command=''}:Props){
  const [desk,setDesk]=useState<Desk>(),[filter,setFilter]=useState<Filter>(empty),[review,setReview]=useState<Review>();
  const [original,setOriginal]=useState<Original>(),[guide,setGuide]=useState<Guide>();
  const [type,setType]=useState<Code|'all'>('all'),[search,setSearch]=useState('');
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[note,setNote]=useState('');
  const [confirm,setConfirm]=useState(false),[openHistory,setOpenHistory]=useState(false);
  const seq=useRef(0),locked=useRef(false);
  const clear=useCallback(()=>{
    setReview(undefined);setOriginal(undefined);setGuide(undefined);setType('all');setSearch('');
    setConfirm(false);setNote('');setError('');
  },[]);
  const run=useCallback(async(label:string,action:(alive:Alive)=>Promise<void>)=>{
    if(locked.current)return;
    locked.current=true;
    const n=++seq.current,alive=()=>n===seq.current;
    setBusy(label);setError('');setNote('');
    try{await action(alive);}
    catch(e){
      if(!alive())return;
      const reason=e instanceof Error?e.message:'점검에 실패했습니다. 다시 시도하세요.';
      const code=(e as {code?:string})?.code||'';
      if(/permission-denied|unauthenticated/.test(code)||/접근 권한|소속|로그인|계정|사용이 중지/.test(reason)){
        clear();setDesk(undefined);setOpenHistory(false);
      }else if(/다시 점검|변경되었습니다/.test(reason))clear();
      setError(reason);
    }finally{if(alive()){locked.current=false;setBusy('');}}
  },[clear]);
  const init=useCallback(()=>run('급여 원장을 대조하고 있습니다',async alive=>{
    clear();
    const data=await request<Desk>('list');
    if(!alive())return;
    setDesk(data);
    const base={month:data.sampleMonth,teamId:'all'};
    setFilter(base);
    const params=command?await request<Filter>('parse',{question:command}):base;
    if(!alive())return;
    setFilter(params);
    const current=await request<Review>('preview',params);
    if(alive())setReview(current);
  }),[command,run,clear]);
  useEffect(()=>{
    void init();
    return ()=>{seq.current++;locked.current=false;};
  },[init]);
  useEffect(()=>{
    if(!review)return;
    const timer=window.setTimeout(()=>{
      seq.current++;locked.current=false;setBusy('');clear();
      setNote('10분이 지나 원본을 닫았습니다. 다시 점검해 주세요.');
    },Math.max(0,review.expires-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[review,clear]);
  const check=(next:Filter,saved?:Summary)=>run('원본 6종을 다시 확인하고 있습니다',async alive=>{
    clear();setFilter(next);setOpenHistory(false);
    const data=await (saved?request<Review>('inspect',{id:saved.id}):request<Review>('preview',next));
    if(!alive())return;
    setReview(data);
    if(saved)setNote(data.changed?'보관 이후 원장이 바뀌어 최신 결과를 표시합니다.':'보관한 시점과 원장이 같습니다.');
  });
  const view=review?.view,proof=review?.proof;
  const choose=(value:Code|'all')=>{setType(value);setOriginal(undefined);};
  const expand=(item:Item)=>{
    if(original?.id===item.id){setOriginal(undefined);return;}
    void run('원본과 점검 시점을 확인하고 있습니다',async alive=>{
      setOriginal(undefined);
      const data=await request<Original>('source',{proof,issueId:item.id});
      if(alive()&&data.id===item.id)setOriginal(data);
    });
  };
  const rank=()=>run('Gemini가 확인 순서를 정리하고 있습니다',async alive=>{
    const data=await request<Guide>('guide',{proof});
    if(!alive())return;
    setGuide(data);choose('all');setSearch('');
  });
  const save=()=>run('내 점검함에 보관하고 있습니다',async alive=>{
    const saved=await request<{existing:boolean;id:string;at:number}>('save',{proof,confirmed:true});
    if(!alive()||!desk||!view)return;
    const entry={...filter,id:saved.id,at:saved.at,count:view.findings.length};
    setDesk({...desk,recent:[entry,...desk.recent.filter(r=>r.id!==saved.id)].slice(0,8)});
    setConfirm(false);setNote(saved.existing?'같은 결과가 이미 보관되어 있습니다.':'내 점검함에 보관했습니다. 급여 원장은 그대로입니다.');
  });
  const shown=view?matches(view,type,search,guide):[];
  const disabled=!!busy;
  const nameOf=(id:string)=>id==='all'?'전체 팀':desk?.teams.find(t=>t.id===id)?.name;
  return <div className="pc-lab pay-lab">
    <div className="pc-top">
      <button type="button" className="pc-back" onClick={close}><ArrowLeft size={16}/>업무로 돌아가기</button>
      <span><ShieldCheck size={16}/>가상 자료 · 원장 읽기 전용</span>
    </div>
    <div className="pc-head">
      <div><h1>급여 마감 점검</h1><p>확인이 필요한 작업자만 모았습니다. 항목을 누르면 해당 월의 원본 행을 볼 수 있습니다.</p></div>
      {desk?.canSave&&<button type="button" aria-expanded={openHistory} disabled={disabled} onClick={()=>setOpenHistory(v=>!v)}>
        <History size={16}/>내 점검함 {desk.recent.length}</button>}
    </div>
    {openHistory&&desk?.canSave&&<section className="pay-history">
      <h2>최근 보관한 점검</h2><p>월·팀마다 마지막 점검을 보관합니다. 다시 열면 최신 원장으로 대조합니다.</p>
      {!desk.recent.length&&<p>아직 보관한 점검이 없습니다.</p>}
      {desk.recent.map(r=><button key={r.id} type="button" disabled={disabled}
        onClick={()=>check({month:r.month,teamId:r.teamId},r)}>{r.month} · {nameOf(r.teamId)} · 확인 {r.count}건</button>)}
    </section>}
    {desk&&<form className="pay-form" onSubmit={e=>{e.preventDefault();void check(filter);}}>
      <label>급여월<input type="month" required min="2000-01" max="2099-12" value={filter.month} disabled={disabled}
        onChange={e=>{clear();setFilter({...filter,month:e.target.value});}}/></label>
      <label>소속 팀<select value={filter.teamId} disabled={disabled}
        onChange={e=>{clear();setFilter({...filter,teamId:e.target.value});}}>
        <option value="all">전체 팀</option>{desk.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select></label>
      <button type="submit" className="pay-primary" disabled={disabled||!filter.month}><RefreshCw size={16}/>{view?'다시 점검':'급여 점검'}</button>
    </form>}
    {(busy||note)&&<p role="status" className="pay-message">{busy||note}</p>}
    {error&&<p role="alert" className="pay-message">{error} {!desk&&<button onClick={init}>다시 열기</button>}</p>}
    {view&&review&&(view.people===0?<section className="pay-empty"><h2>해당 월과 팀에 가상 원장이 없습니다.</h2>
      <button type="button" disabled={disabled} onClick={()=>check({month:desk!.sampleMonth,teamId:'all'})}>가상 예시로 돌아가기</button></section>:
      <>
        <section className="pay-summary" aria-label="점검 결과">
          <div><small>{view.month} · {view.label} · {clock(review.proof.at)} 기준</small>
            <h2>확인할 항목 <strong>{view.findings.length}건</strong></h2>
            <p>{view.people}명 중 {view.affected}명{view.held>0?' · 판단 보류 '+view.held+'건':''}</p>
          </div>
          <div className="pay-teams">{view.byTeam.map(t=><button key={t.id} type="button"
            disabled={disabled} onClick={()=>check({month:view.month,teamId:view.teamId==='all'?t.id:'all'})}>
            <span>{t.name}</span><b>{t.count}건</b><small>{view.teamId==='all'?t.people+'명 점검':'전체 팀 보기'}</small>
          </button>)}</div>
        </section>
        <div className="pay-actions">
          {view.findings.length>0&&<button disabled={disabled} type="button" onClick={guide?()=>setGuide(undefined):rank}>
            {guide?<ArrowUpDown size={16}/>:<Sparkles size={16}/>}{guide?'기본 순서로 보기':'Gemini 확인 순서 추천'}</button>}
          {desk?.canSave&&<button disabled={disabled} type="button" onClick={()=>setConfirm(v=>!v)} aria-expanded={confirm}>
            <Bookmark size={16}/>점검 보관</button>}
        </div>
        {confirm&&<section className="pay-history">
          <h2>{view.month} · {view.label} 점검을 보관할까요?</h2>
          <p>검색과 필터에 관계없이 점검 전체의 기준 시점과 건수만 보관합니다. 기존 보관본은 갱신됩니다.</p>
          <button type="button" disabled={disabled} onClick={()=>setConfirm(false)}>취소</button>
          <button type="button" disabled={disabled} className="pay-primary" onClick={save}>내 점검함에 보관</button>
        </section>}
        {guide&&<section className="pay-guide">
          <h2><Sparkles size={17}/>Gemini 추천 순서</h2><p>항목 종류만 전달해 순서를 정했습니다. 원본과 금액은 전송하지 않습니다.</p>
          <ol>{guide.map(g=><li key={g.code}><b>{labels[g.code]}</b> {g.text}</li>)}</ol>
        </section>}
        {view.findings.length===0?<div className="pay-empty"><CheckCircle2 size={22}/>점검한 여섯 항목에서 차이가 발견되지 않았습니다.</div>:
          <section className="pay-results">
            <div className="pay-filter" role="group" aria-label="항목별 필터">
              <button type="button" aria-pressed={type==='all'} onClick={()=>choose('all')}>전체 {view.findings.length}</button>
              {types.map(k=><button type="button" key={k} aria-pressed={type===k} onClick={()=>choose(k)}>
                {labels[k]} {view.findings.filter(f=>f.code===k).length}</button>)}
              <input type="search" placeholder="이름·팀 검색" aria-label="이름·팀 검색" value={search}
                onChange={e=>{setOriginal(undefined);setSearch(e.target.value);}}/>
            </div>
            {shown.length>0&&<ul aria-label="확인할 급여 항목">{shown.map(item=><Finding key={item.id} item={item} disabled={disabled}
              original={item.id===original?.id?original:undefined} toggle={()=>expand(item)}/>)}</ul>}
            {!shown.length&&<div className="pay-empty">일치하는 항목이 없습니다. <button type="button" onClick={()=>{choose('all');setSearch('');}}>필터 초기화</button></div>}
          </section>}
        <p className="pay-basis">확정 일보와 저장된 급여, 가불·공제 내역, 가상 위임장, ERP 신고 표시를 대조합니다.
          세무기관 접수 여부는 별도 확인이 필요합니다. 급여 확정·송금은 실행하지 않습니다.</p>
      </>)}
  </div>;
}
