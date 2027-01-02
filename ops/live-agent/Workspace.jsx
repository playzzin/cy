import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Download, FileSpreadsheet, FileText, RefreshCw, ChevronDown} from 'lucide-react';
import {askGemini,watchWorkSource} from './live.mjs';
import {requestCount,reviewExamples} from './work/review.mjs';
import {resumeKey,readCheckpoint,persistCheckpoint} from './work/resume.mjs';
import {shiftMonth} from './work/memory.mjs';
import {canCompare,compareMonths,payScope,siteScope} from './work/scope.mjs';
import {framed,sourceLinks} from './work/entry.mjs';
import {reportChecks,checkText} from './work/quality.mjs';
import {Process,StylePicker,replySummary} from './Process.jsx';
import {present} from './work/presentation.mjs';
import {plus} from './work/common.mjs';
import {Steps,Overview,Preview} from './Activity.jsx';
import {FollowActions,explanation} from './FollowActions.jsx';
import {previews} from './work/previews.mjs';
import {checkAll,checkJob,reviewFields,selectChecks} from './work/check.mjs';
import {monthRange,today} from './reports.mjs';
import {work,permitted,ledgers,reportSpec} from './work/catalog.mjs';
import {practiceExamples,practiceGroups} from './work/practiceExamples.ts';
import {analyze,examples,refine,followUp,formReply,emptyReceipt,restoredJob} from './work/engine.mjs';
import {readAttachment,excelBytes,pdfBytes,saveBytes,verifyFiles,verifyWorkbook,verifyDocument,bundleFiles} from './work/files.mjs';

export function Picker({access,pick}) {
  const [group,choose]=useState('');
  const [filter,set]=useState('');
  const matches=practiceExamples.filter(x=>(!group||group===x.category)&&
    [x.id,x.ask,work[x.id].label].join('').toLowerCase().replaceAll(' ','').includes(filter.toLowerCase().replaceAll(' ','')));
  return <>
    <details className="work-picker">
      <summary>업무 더보기 · {practiceExamples.length}개 <ChevronDown size={16}/></summary>
      <p>예문을 골라 질문을 편집하고 조회하세요. 등록·변경·승인 요청은 검토용으로만 표시합니다.</p>
      <div className="work-filter">
        <select aria-label="업무 분류" value={group} onChange={e=>choose(e.target.value)}>
          <option value="">모든 업무</option>{practiceGroups.map(g=><option key={g}>{g}</option>)}
        </select>
        <input aria-label="업무 검색" placeholder="급여, 견적, 미결…" value={filter} onChange={e=>set(e.target.value)}/>
      </div>
      <div className="work-list">
        {matches.map(x=>{
          const def=work[x.id], denied=def.sources.some(k=>!permitted(access,k));
          return <button type="button" key={x.id} onClick={e=>{e.currentTarget.closest('details').open=false;pick(x.ask);}}>
            <strong>{def.label}{def.draft?' · 초안':''}</strong>
            <small>#{practiceExamples.indexOf(x)+1} · {x.id}</small>
            <small>{denied?'메뉴 권한 필요':x.ask}</small>
          </button>;
        })}
        {!matches.length&&<p>해당하는 업무가 없습니다.</p>}
      </div>
    </details>
  </>;
}

export function Exports({report,format,documents=false}) {
  const [busy,setBusy]=useState('');
  const [state,show]=useState(null);
  const [prepared,ready]=useState(null);
  const latest=useRef(null);
  useLayoutEffect(()=>{latest.current=report;show(null);return ()=>{latest.current=null;};},[report]);
  useEffect(()=>{
    ready(null);
    if(!format||!report?.rows?.length||report.missing?.length||report.previewOnly)return;
    let alive=true;
    const current=()=>alive&&latest.current===report&&!document.hidden&&navigator.onLine;
    const prepare=async()=>{
      try{
        const files={};
        if(format!=='pdf')files.xlsx=await excelBytes(report);
        if(current()&&format!=='xlsx')files.pdf=await pdfBytes(report,undefined,current);
        if(current()&&format==='both')await verifyFiles(report,current,undefined,files);
        else if(current()&&format==='pdf')await verifyDocument(report,current,files.pdf);
        else if(current()&&format==='xlsx')await verifyWorkbook(report,current,files.xlsx);
        if(current())ready({report,format,files});
      }catch{
        if(current())ready({report,format,error:true});
      }
    };
    const timer=setTimeout(prepare,300);
    return ()=>{alive=false;clearTimeout(timer);};
  },[format,report]);
  if (!report?.rows?.length || report.missing?.length || report.previewOnly) return null;
  const current=()=>latest.current===report&&!document.hidden&&navigator.onLine;
  const result=prepared?.report===report&&prepared.format===format?prepared:null;
  const generating=format&&!result;
  async function get(kind) {
    if (busy||!current()) return;
    setBusy(kind);show(null);
    try {
      const files={...result?.files};
      if(kind==='zip'&&!(files.xlsx&&files.pdf)){
        files.xlsx??=await excelBytes(report);
        if(current())files.pdf??=await pdfBytes(report,undefined,current);
        if(current())await verifyFiles(report,current,undefined,files);
        if(current())ready({report,format,files});
      }
      const bytes=current()&&(files[kind]||(kind==='zip'?await bundleFiles(report,files):
        kind==='xlsx'?await excelBytes(report):await pdfBytes(report,undefined,current)));
      if(current()&&!files[kind]&&kind==='xlsx')await verifyWorkbook(report,current,bytes);
      if(current()&&!files[kind]&&kind==='pdf')await verifyDocument(report,current,bytes);
      if (current()) {
        saveBytes(bytes,report,kind);
        show({message:({xlsx:'엑셀',pdf:'PDF',zip:'엑셀과 PDF 묶음'})[kind]+' 다운로드를 요청했습니다.'});
      } else if (latest.current) show({error:true,message:'조회가 갱신되어 저장을 중지했습니다. 결과를 확인하고 다시 눌러 주세요.'});
    } catch (e) {
      if (current()) show({error:true,message:e.message==='size'?'파일이 큽니다. 조회 대상을 좁혀 주세요.':'파일을 생성하지 못했습니다. 자료와 브라우저를 확인해 주세요.'});
    } finally {if (latest.current) setBusy('');}
  }
  const fmt=format||'';
  return <div className="work-files">
    <span role="status"><Download size={16}/> {generating?'요청 파일 생성·확인 중':result?.files?'요청 파일 준비 완료':'현재 결과 저장'} · {report.rows.length.toLocaleString('ko-KR')}행
      {result?.files?.pdf&&result.files.xlsx?' · 엑셀·PDF 재열기 확인':''}</span>
    {['xlsx','pdf'].map(kind=><button key={kind} type="button" disabled={!!busy||!!generating}
      className={fmt===kind||fmt==='both'?'primary':''} onClick={()=>get(kind)}>
      {kind==='xlsx'?<FileSpreadsheet size={17}/>:<FileText size={17}/>}{busy===kind?'생성 중':kind==='xlsx'?'엑셀 다운로드':'PDF 다운로드'}
    </button>)}
    {!generating&&<button type="button" disabled={!!busy} onClick={()=>get('zip')}>
      {busy==='zip'?'두 파일 확인 중…':'둘 다 받기 (ZIP)'}</button>}
    {result?.error&&<small role="alert">파일을 만들거나 대조하지 못했습니다. 각 파일을 다시 검사하거나 조회 범위를 줄여 보세요.</small>}
    {state&&<small role={state.error?'alert':'status'}>{state.message}</small>}
    <Preview report={report} auto={documents&&format!=='xlsx'}/>
  </div>;
}

const attachmentHelp={
  S037:'선택 사항 · 현장ID, 자재ID, 단위, 기초수량, 실사수량 또는 출고ID, 반납기한, 반납일(선택). ID는 텍스트, 날짜는 YYYY-MM-DD.',
  S091:'선택 사항 · 작업자ID(텍스트), 근로계약서(등록/미등록/체결/미체결)',
  S026:'명함 회사, 사업자 회사',S027:'현장명',S022:'성명, 예금주',S023:'성명',S072:'원장ID, 자산명, 수량',
  S090:'직책, 경로',S024:'성명, 기존계좌, 변경계좌, 증빙계좌',S060:'성명, 기존계좌, 변경계좌, 증빙계좌',
  S079:'선택한 발행본 원본 PDF · 최대 20MB',
};
function Attach({id,file,change,label='검토 파일'}) {
  const [msg,set]=useState('');
  const ref=useRef(0);
  const pdf=id==='S079';
  useEffect(()=>()=>{ref.current++;},[]);
  const load=async e=>{
    const f=e.target.files?.[0];if (!f) return;
    const key=++ref.current;
    e.target.value='';change(null);set('파일 확인 중…');
    try {
      const loaded=await readAttachment(f,pdf);
      if (key===ref.current) {change(loaded);set('');}
    } catch (err) {
      if (key===ref.current) set(err.message==='size'?'크기 또는 행 수를 확인해 주세요.':
        pdf?'PDF 형식을 확인해 주세요.':'첫 행에 중복 없는 열 이름을 넣고 수식과 링크를 값으로 바꿔 주세요.');
    }
  };
  return <div className="work-attach">
    <label>이 탭에서만 자료 대조 <input aria-label={label} type="file" accept={pdf?'.pdf':'.xlsx'} onChange={load}/></label>
    <small>{!pdf&&'XLSX · 5MB · 2,500행까지　'}{attachmentHelp[id]||'일자, 현장, 팀, 작업자, 공수, 단가'}</small>
    {file&&<button onClick={()=>change(null)}>{file.pdf?'PDF':file.rows.length+'행'} 첨부 해제</button>}
    {msg&&<small role="status">{msg}</small>}
  </div>;
}

function Sources({state,keys,access}) {
  const links=framed&&access?sourceLinks(keys,access):[];
  return <><p className="work-src">{keys.map(k=>{
    const t=state[k]?.at;
    return ledgers[k].name+(t?' '+new Date(t).toLocaleTimeString('ko-KR',{hour12:false}):'');
  }).join('　·　')}</p>
    {!!links.length&&<div className="work-next"><small>ERP 원장 열기 · 원장 화면에서 기간과 대상을 확인하세요.</small>
      {links.map(({key,index,label})=><button key={key} type="button" onClick={()=>
        window.parent.postMessage({kind:'cy:open-ledger',uid:access.uid,key,index},window.location.origin)
      }>{label} 열기</button>)}</div>}</>;
}
const errors='원장의 형식과 필수 항목을 확인할 수 없어 분석을 보류했습니다.';
function ResultRow({columns,row,index}){
  const [open,expand]=useState(false);
  const compact=columns.length>5;
  const amount=columns.findIndex(name=>/금액|실지급|청구액|^공수$|수익률/.test(name));
  return <tr className={compact&&!open?'compact-row':''}>
    {row.map((value,i)=>{
      const display=typeof value==='number'?value.toLocaleString('ko-KR',{maximumFractionDigits:4}):value;
      return <td key={i} data-field={columns[i]}
      className={[typeof value==='number'?'amount':'',i<2||i===amount||i===row.length-1||columns[i]==='현장'?'key-cell':''].join(' ')}>
      {i===0&&compact?<span className="row-heading">{display}
        <button type="button" className="row-more" aria-label={(index+1)+'행 상세 '+(open?'접기':'보기')}
          aria-expanded={open} onClick={()=>expand(!open)}>{open?'접기':'상세 보기'}</button></span>:
        display}
    </td>;})}
  </tr>;
}
function Result({documents,report,job,fields,edit,format,store,restore,preventSave,go,run}) {
  const [limit,more]=useState(50);
  const [raw,showRaw]=useState(false);
  const audit=useMemo(()=>reportChecks(report),[report]);
  const ready=!report.missing.length;
  const receipt=useMemo(()=>emptyReceipt(report),[report]);
  return <>
    {!!report.controls.length&&<div className="work-controls">{report.controls.map(x=>
      <label key={x.key}>{x.label}{x.optional?' (선택)':''}
        {x.options?<select value={x.unresolved?'__unresolved':x.selected} onChange={e=>edit(x.key,e.target.value)}>
          {x.unresolved&&<option value="__unresolved" disabled>다시 선택하세요</option>}
          <option value="">{x.optional&&['site','team'].includes(x.key)?(x.key==='site'?'전체 현장':'전체 팀'):x.options.length?'선택하세요':'항목 없음'}</option>
          {x.options.map(([v,name])=><option key={v} value={v}>{name}</option>)}
        </select>:<input type={x.type} maxLength={200} value={fields[x.key]||''} onChange={e=>edit(x.key,e.target.value)}/>}
      </label>)}</div>}
    <FollowActions {...{job,report,go,run}} disabled={preventSave}/>
    {report.note&&(report.noRank?<details className="rank-note"><summary>정산 기준과 계산식</summary><p>{report.note}</p></details>:<p>{report.note}</p>)}
    {!ready?<p className="work-needed" role="status">{report.missing.join(' · ')}</p>:<>
      {job.id==='S003'&&<button onClick={restore} disabled={preventSave}>이 양식으로 다시 조회</button>}
      {!!report.rows.length?<><p className="result-quality">{checkText(audit)}
        {audit.duplicates>0&&' · 표시값이 같은 행은 원본 확인 전까지 그대로 유지합니다.'}</p>
        {!audit.failures&&!job.preview&&<Overview report={report} requested={job.chart}/>}
        {job.preview&&<div className="proposal-diff" aria-label="변경 전후 확인">
          {report.rows.slice(0,4).map(([target,field,before,after,diff,status],i)=><article key={i}>
            <strong>{target} · {field}</strong>
            <div><span>변경 전<b>{before.toLocaleString('ko-KR')}</b></span><span aria-hidden="true">→</span>
              <span>제안 값<b>{after.toLocaleString('ko-KR')}</b></span></div>
            <small>{Number.isFinite(diff)?'증감 '+(diff>0?'+':'')+diff.toLocaleString('ko-KR')+'원 · ':''}{status}</small>
          </article>)}
          {report.rows.length>4&&<small>나머지 {report.rows.length-4}건은 아래 전체 표에서 확인하세요.</small>}
        </div>}
        {audit.failures>0?<p role="alert">계산 또는 형식이 일치하지 않아 파일 생성을 중지했습니다.</p>:
          !preventSave&&!job.preview&&job.id!=='S003'&&<Exports documents={documents} report={report} format={format}/>}
        {!!report.sections&&!job.monthCompare&&<button className="raw-toggle" aria-expanded={raw} onClick={()=>showRaw(!raw)}>
          {raw?'요약표 접기':'전체 요약표 보기'}</button>}
        <div className={'work-scroll'+(raw?' show-raw':'')} tabIndex={0}><table>
          <thead><tr>{report.columns.map((h,i)=><th key={i}>{h}</th>)}</tr></thead>
          <tbody>{report.rows.slice(0,limit).map((row,i)=>
            <ResultRow key={i} index={i} row={row} columns={report.columns}/>)}</tbody>
        </table></div>
        {report.rows.length>limit&&<button className="more" onClick={()=>more(limit+50)}>50행 더 보기</button>}
      </>:<>
        <p className="work-needed">{report.emptyMessage||'조건에 맞는 결과가 없습니다. 원본과 선택 기간을 확인해 주세요.'}</p>
        {!preventSave&&!job.preview&&report.noRank&&<button className="primary previous-month" onClick={()=>go({
          ...job,...shiftMonth(job.from,-1),follow:true,format,planned:false,localPlan:false,marginOrder:undefined,elapsed:undefined,
        })}>{shiftMonth(job.from,-1).from.slice(0,7)} 같은 조건으로 보기</button>}
        {!preventSave&&!job.preview&&receipt&&<><small>조회 확인서에는 빈 결과의 사유만 기록합니다.</small>
          <Exports documents={documents} report={receipt} format={format}/></>}
      </>}
      {store&&<button type="button" className="work-store" onClick={store}>이 탭에 분석 조건 보관</button>}
    </>}
  </>;
}

function ExampleCheck({id,uid}){
  const controller=useRef(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  useLayoutEffect(()=>()=>controller.current?.abort(),[]);
  const example=examples.get(id);
  async function check(){
    if(controller.current)return;
    const c=new AbortController();
    controller.current=c;
    setBusy(true);setMessage('');
    let error;
    try{
      const answers=await reviewExamples({onlyIds:[id],signal:c.signal,
        ask:(body,signal)=>askGemini(uid,body,signal),progress:p=>{error=p.error;}});
      if(!c.signal.aborted)setMessage(error||answers.get(id)||'응답 미확인');
    }catch{if(!c.signal.aborted)setMessage('분류 확인을 마치지 못했습니다.');}
    finally{if(!c.signal.aborted){setBusy(false);controller.current=null;}}
  }
  return <details className="work-check">
    <summary>이 업무의 Gemini 분류 확인</summary>
    <p>기본 예문 2개만 묻습니다. 내 질문과 원장 값은 보내지 않습니다. AI 사용량과 호출 기록이 남습니다.</p>
    <p>{example.ask} → {example.next}</p>
    <div className="work-bar">
      <button type="button" disabled={busy} onClick={check}>{busy?'분류 확인 중':'이 업무만 Gemini로 확인 (1회)'}</button>
      {message&&<span role="status">{message}</span>}
    </div>
  </details>;
}

export function Workspace({documents,access,job,format,go,back,templates,save,run,preventSave,activeForm,assistant,selections,respond}) {
  const {id,from,to}=job;
  const spec=useMemo(()=>reportSpec(id,access,null,job),[id,access,job.portfolio,job.compare,job.mode,job.flow,job.documentsOnly,job.order,job.preview,job.previewSiteId,job.expenseReview]);
  const [fields,setFields]=useState(job.restore||{});
  const [file,setFile]=useState(null);
  const [results,receive]=useState({});
  const [version,retry]=useState(0);
  const [saved,note]=useState(false);
  const [event,updateEvent]=useState(null);
  const denied=spec.sources.filter(k=>!permitted(access,k));
  const blocked=denied.length>0;
  const previous=canCompare(job)&&job.monthCompare;
  const keys=useMemo(()=>{
    const sources=spec.sources.filter(k=>!['local','attachment','history','events'].includes(ledgers[k].filter));
    return previous?[...sources,...sources.map(k=>'previous/'+k)]:sources;
  },[spec,previous]);
  const brief=job.flow==='brief'?job.day:'';
  const token=[id,from,to,brief,version,keys.join(',')].join('/');
  const state=results.token===token?results:{};
  const plan=id==='S079'&&state.plans?.rows?.find(r=>r.id===fields.plan&&r.issuedExportId&&r.issuedExportSha256)?.id;
  useEffect(()=>{
    if (blocked) return;
    let alive=true;
    const stops=keys.map(k=>{
      const next=value=>{if (alive) receive(prev=>({...prev.token===token?prev:{},token,[k]:value}));};
      const onDay=brief&&(k==='daily'?plus(brief,-1):['shifts','boards'].includes(k)?plus(brief,1):'');
      try {return watchWorkSource(access,k.replace(/^previous\//,''),onDay?{from:onDay,to:onDay}:k==='priorSettlement'||k.startsWith('previous/')?shiftMonth(from,-1):{from,to},next);}
      catch {next({error:errors});return ()=>{};}
    });
    return ()=>{alive=false;stops.forEach(stop=>stop());};
  },[keys,token,from,to,access,blocked,brief]);
  useEffect(()=>{
    if (blocked||!plan) return;
    const next=value=>updateEvent({token,plan,value});
    try {return watchWorkSource(access,'events',{plan,from,to},next);}
    catch {next({error:errors});}
  },[plan,token,access,blocked,from,to]);
  const events=plan&&event?.plan===plan&&event.token===token?event.value:undefined;
  const failed=keys.find(k=>state[k]?.error);
  const problem=failed?(failed.startsWith('previous/')?'전월 ':'')+ledgers[failed.replace(/^previous\//,'')].name+' · '+state[failed].error:events?.error;
  const waiting=keys.some(k=>!state[k]?.rows);
  const report=useMemo(()=>{
    if (waiting || blocked || problem) return null;
    try {
      const sources=Object.fromEntries(spec.sources.map(k=>[k,k==='saved'?templates:k==='events'?events?.rows||[]:results[k]?.rows||[]]));
      const base=analyze(job,sources,access,fields,file);
      const comparison=previous?compareMonths(job,base,Object.fromEntries(spec.sources.map(k=>[k,results['previous/'+k].rows])),
        (j,d)=>analyze(j,d,access)):base;
      const result=present(refine(comparison,job.tabular),job.audience);
      const stamps=keys.map(k=>results[k]?.at).filter(Number.isFinite);
      if(stamps.length){
        const stamp=t=>new Date(t+32400000).toISOString().slice(0,19).replace('T',' ');
        const a=stamp(Math.min(...stamps)),b=stamp(Math.max(...stamps));
        result.readAt=(a===b?a:a+' – '+b)+' KST';
        if(result.sections)result.sections=result.sections.map(x=>({...x,readAt:result.readAt}));
      }
      return result;
    } catch (e) {return {error:e.message==='inventory'?'실사표 또는 반납 확인표 열 이름을 확인하세요.':e.message==='contract'?'확인표 첫 행에 작업자ID와 근로계약서 열을 넣어 주세요.':e.message==='duplicate'?'같은 원본 ID가 중복되어 합산과 저장을 보류했습니다.':e.message==='limit'?'건수가 많아 전체 분석을 보류했습니다. 기간이나 조건을 좁혀 주세요.':errors};}
  },[job,access,spec,templates,fields,file,results,waiting,blocked,events,problem,previous,keys]);
  useEffect(()=>{
    if(!respond)return;
    if(blocked)return respond('이 업무에 필요한 메뉴 권한을 확인해 주세요.');
    if(problem||report?.error)return respond('원장 연결과 조회 조건을 확인해 주세요.');
    if(!report||waiting)return;
    const message=report.missing.length?report.missing.join(' · '):
      report.rows.length?report.rows.length+'행 분석'+(format?' · '+({both:'엑셀과 PDF',xlsx:'엑셀',pdf:'PDF'})[format]+' 요청':''):
      report.summary||report.emptyMessage;
    respond(report.title+' · '+from+' – '+to+'\n'+message+(report.rows.length&&!report.missing.length&&!job.preview?'\n'+(explanation(job,report)||replySummary(report)):''));
  },[report,waiting,blocked,problem,format,respond,from,to]);
  function edit(k,value) {
    note(false);
    if(job.preview&&k==='target'){setFields({target:value});return;}
    if(k==='site'&&siteScope(job)){
      go({...job,siteName:'',selectedSiteId:value,tabular:undefined,follow:true,format:''});
      return;
    }
    if(k==='team'&&!job.preview&&(payScope(job)||job.portfolio||['S041','S029','S052'].includes(id))){
      go({...job,team:'',selectedTeamId:value,tabular:undefined,follow:true,format:''});
      return;
    }
    if((k==='person'&&job.candidate!=null)||job.tabular)go({...job,candidate:undefined,tabular:undefined,follow:true,format:''});
    setFields(prev=>{
      const next={...prev,[k]:value};
      if(k==='estimate')delete next.item;
      if(k==='first')delete next.second;
      if(k==='site'&&id==='S040'&&next.siteB===value)delete next.siteB;
      return next;
    });
  }
  useLayoutEffect(()=>{
    if(selections)selections.current=job.preview?{}:Object.fromEntries((report?.controls||[]).filter(x=>x.options&&x.selected).map(x=>[x.key,x.selected]));
    if(!activeForm||!report?.controls)return;
    activeForm.current=text=>{
      const reply=formReply(text,report.controls);
      if(reply?.key)edit(reply.key,reply.value);
      return reply;
    };
    return ()=>{activeForm.current=null;};
  });
  const replay=useMemo(()=>id==='S003'&&report?.rows?.length&&!report.missing.length?
    restoredJob(templates.find(x=>x.id===fields.template),from,format):null,
    [id,report,templates,fields.template,from,format]);
  const restore=()=>{if(replay&&!preventSave)go(replay);};
  useEffect(()=>{
    if(replay&&format&&!preventSave)go(replay);
  },[replay,format,go,preventSave]);
  const store=job.preview||job.flow||job.basisOnly||['S003','S001'].includes(id)?null:()=>{
    save({job:{...job,restore:undefined},fields:Object.fromEntries(report.controls.filter(x=>x.options).map(x=>[x.key,x.selected])),
      from,to,label:spec.label,when:today(),id:crypto.randomUUID()});
    note(true);
  };
  const attach=['people','stock'].includes(job.flow)||spec.sources.some(k=>['local','attachment'].includes(ledgers[k].filter));
  const suggestion=followUp(job,report);
  const previewKey=job.flow==='pay'?'slip':job.flow==='trade'?'invoice':job.portfolio||job.flow==='cost'?'settlement':
    ({S053:'slip',S029:'expense',S068:'invoice',S065:'quote',S023:'worker',S046:'settlement'})[id];
  const multiSite=id==='S040'&&report?.controls?.[0]?.options.length===1;
  return <section className="panel output workbook" aria-label="업무 분석 결과">
    <div className="work-top"><div><small>{examples.get(id).category}　/　{spec.draft?'검토 초안 · 미반영':'조회 전용'}</small>
      <h2>{report?.title||spec.label}</h2></div>
      <button onClick={back}>처음으로</button></div>
    {job.preview&&<div className="flow-box" role="status"><b>승인 전 · 미반영</b>
      <p>선택한 원본과 제안만 비교합니다. 승인 요청과 실행 기능은 없습니다.</p>
      {(job.previewSiteId||job.previewTeamId)&&<p>{[job.previewSiteId&&'선택 현장 출역자',job.previewTeamId&&'선택 팀'].filter(Boolean).join(' · ')}의 월 원본만 표시합니다.</p>}
      {job.preview==='expense'&&<p>새 경비 후보입니다. 기준 월의 원장에서 입력한 팀명·일자·금액이 같은 건을 찾습니다.</p>}
      <label>검토할 업무 <select value={job.preview} onChange={e=>run(previews[e.target.value].label+' 승인 전 미리보기')}>
        {Object.entries(previews).filter(([,p])=>permitted(access,p.source)).map(([k,p])=><option key={k} value={k}>{p.label}</option>)}
      </select></label>
      <button onClick={()=>setFields({})}>입력한 제안 지우기</button>
      {job.returnTo&&<button type="button" onClick={()=>go({...job.returnTo,format:'',replay:true})}>제안 버리고 분석으로</button>}</div>}
    <Steps sources={keys.length} loaded={keys.filter(k=>state[k]?.rows).length} blocked={blocked}
      error={problem||report?.error} report={report} waiting={waiting}/>
    <div className="work-bar">
      {!brief&&id!=='S016'&&<label>기준 월 <input aria-label="업무 기준 월" type="month" value={from.slice(0,7)}
        onChange={e=>{if (e.target.value) go({...job,...monthRange(e.target.value),follow:!job.preview});}}/></label>}
      {id==='S016'&&<label>휴무 검토일 <input type="date" value={from} onChange={e=>{
        if(e.target.value)go({...job,from:e.target.value,to:e.target.value,follow:true});
      }}/></label>}
      <span>{brief?brief+' 기준':from+' – '+to}</span>
      {!job.preview&&<StylePicker job={job} go={go} disabled={preventSave}/>}
      <button className="source-refresh" aria-label="원장 새로고침" onClick={()=>retry(v=>v+1)}><RefreshCw size={16}/></button>
    </div>
    {blocked?<p className="notice" role="alert">이 계정에서 {denied.map(k=>ledgers[k].name).join(' · ')} 조회 메뉴가 확인되지 않습니다. 이 업무의 원장을 불러오지 않았습니다.</p>:<>
      {job.localPlan&&<p className="plan-fallback" role="status">Gemini가 제안한 순서를 확인할 수 없어 같은 범위를 기본 순서로 분석합니다. 추가 호출은 없습니다.</p>}
      {(job.flow||job.portfolio)?<details className="work-plan">
        <summary>점검 순서와 원장 보기{job.flow?' · 항목별 상세 조회':''}</summary>
        <Process {...{job,report,access,state,go}} disabled={preventSave}/>
        <Sources state={state} keys={spec.sources} access={access}/>
      </details>:<Sources state={state} keys={spec.sources} access={job.preview?null:access}/>}
      {attach&&<Attach id={id} file={file} change={f=>{setFile(f);setFields({});}}/>}
      {problem||report?.error?<p className="notice" role="alert">{problem||report.error}</p>:
        waiting?<p className="waiting" role="status">허용된 원장을 확인하고 있습니다.</p>:<>
          {plan&&!events&&<p role="status">선택한 발행본의 이력을 확인하고 있습니다.</p>}
          <Result {...{documents,report,job,fields,edit,store,restore,format,go,run}} preventSave={preventSave||(id==='S003'&&!replay)}/>
          {id==='S003'&&report?.rows?.length>0&&!replay&&<p role="alert">보관한 조건과 선택한 월의 날짜를 확인해 주세요.</p>}
          {saved&&<small>이 탭에 선택 조건을 보관했습니다. 첨부와 직접 입력한 값은 저장하지 않습니다.</small>}
        </>}
      {!job.preview&&<div className="work-next"><small>이어서 물어보기</small>
        {previewKey&&permitted(access,previews[previewKey].source)&&<button disabled={preventSave||!report||!!report.error||!!report.missing?.length}
          onClick={()=>run(previews[previewKey].label+' 승인 전 미리보기')}>{previews[previewKey].label} 미리보기</button>}
        {job.basisOnly?<button onClick={()=>run('원래 결과 보여줘')}>원래 결과 보여줘</button>:report?.basis&&<>
          <button onClick={()=>run('근거 분석해줘')}>근거 분석해줘</button>
          <button onClick={()=>run('근거 분석해줘 엑셀과 PDF로 만들어줘')}>근거 분석표 엑셀·PDF</button>
          <small>원본 결과가 비었거나 조건이 부족할 때, 조회된 자료와 제외 사유를 별도로 확인합니다.</small>
        </>}
        {job.tabular&&job.tabular.action!=='reset'?<button onClick={()=>run('원래 표 보여줘')}>분석 전 표 보기</button>:
          !!report?.rows?.length&&!report.missing.length&&!job.preview&&!report.separateCounts&&<button onClick={()=>run('요약해줘')}>결과 요약</button>}
        {report?.canGroupDays&&<button onClick={()=>run(job.basisDaily?'팀별로 보여줘':'일자별로 보여줘')}>{job.basisDaily?'팀별로 보여줘':'일자별로 보여줘'}</button>}
        {!!report?.controls?.some(c=>c.options?.length)&&<small>질문으로도 선택할 수 있습니다. 예시 “첫 번째 {report.controls.find(c=>c.options?.length).label} 선택해줘”</small>}
        {job.portfolio&&!job.basisOnly&&['수익률 낮은 3팀만 보여줘','비용 구조 보여줘','전월과 비교해줘','원장 대조해줘','전체 팀 정산표 보여줘'].map(q=>
          <button key={q} onClick={()=>run(q)}>{q}</button>)}
        {!job.basisOnly&&!job.portfolio&&!job.flow&&!job.preview&&(multiSite?<small>선택 기간에 출고 현장이 한 곳입니다. 두 현장을 비교하려면 월을 변경하세요.</small>:
          <button onClick={()=>run(suggestion)}>{suggestion}</button>)}
        {file&&['S082','S084','S011'].includes(id)&&['S082','S084','S011'].filter(k=>k!==id).map(k=>
          <button key={k} onClick={()=>run(examples.get(k).ask)}>같은 파일로 {work[k].label}</button>)}
        {id==='S041'&&['간 곳만 보여줘','온 곳만 보여줘','양쪽을 보여줘','현장별로 보여줘','전체 팀'].filter(q=>q!==suggestion).map(q=>
          <button key={q} onClick={()=>run(q)}>{q}</button>)}
      </div>}
      {assistant&&!preventSave&&!job.portfolio&&!job.flow&&!job.preview&&<ExampleCheck key={id} id={id} uid={access.uid}/>}
    </>}
  </section>;
}

export function CheckPanel({access,base,choose,templates,assistant=true,paused=false}) {
  const [rows,update]=useState([]);
  const [running,start]=useState(false);
  const [error,fail]=useState(false);
  const controller=useRef(null);
  const [month,setMonth]=useState(base.from.slice(0,7));
  const [audited,mark]=useState(false);
  const [progress,showProgress]=useState(null);
  const [monthly,setMonthly]=useState(false);
  const [inputs,setInputs]=useState({});
  const [sheet,attach]=useState(null);
  const [supplement,enableInputs]=useState(false);
  const [numbers,setNumbers]=useState('');
  const [recovery,setRecovery]=useState(null);
  const recoveryKey=useRef('');
  useEffect(()=>{
    let active=true;
    setRecovery(null);recoveryKey.current='';
    resumeKey(access).then(key=>{
      if(!active)return;
      recoveryKey.current=key;
      const saved=readCheckpoint(key);
      if(saved){
        setMonth(saved.month);setMonthly(saved.monthly);
        setNumbers(saved.ids.length===practiceExamples.length?'':saved.ids.join(','));
        setRecovery(saved);
      }
    }).catch(()=>{});
    return ()=>{active=false;};
  },[access]);
  const chosen=useMemo(()=>selectChecks(numbers),[numbers]);
  const total=chosen.length;
  const range=monthRange(month);
  useLayoutEffect(()=>{
    start(false);update([]);showProgress(null);fail(false);
    return ()=>{controller.current?.abort();};
  },[access,month,monthly,assistant,inputs,sheet,supplement,numbers]);
  const complete=total>0&&rows.length===total;
  const pending=complete&&progress?rows.filter(r=>r.review!=='두 질문 일치').map(r=>r.id):[];
  const stop=()=>{
    controller.current?.abort();
    start(false);
    if(!complete){showProgress(null);update([]);}
    else showProgress(p=>({...p,cancelled:true}));
  };
  const saveCheck=value=>{
    if(persistCheckpoint(recoveryKey.current,value))setRecovery(value);
    else setRecovery(null);
  };
  const canResume=recovery&&!supplement&&recovery.month===month&&monthly===recovery.monthly&&chosen.join()===recovery.ids.join();
  const classify=(signal,day,onlyIds,retry=false,onBatch)=>reviewExamples({signal,day,onlyIds,onBatch,
    ask:(body,abort)=>askGemini(access.uid,body,abort),
    progress:value=>{if(!signal.aborted)showProgress({...value,retry});}});
  const retryUnmatched=async()=>{
    if(running||!assistant||!pending.length)return;
    const c=new AbortController();
    controller.current=c;
    start(true);fail(false);
    try{
      const results=await classify(c.signal,today(),pending,true,current=>{
        if(c.signal.aborted)return;
        const matches=rows.filter(r=>current.get(r.id)==='두 질문 일치'||r.review==='두 질문 일치').map(r=>r.id);
        saveCheck(matches.length===total?null:{ids:chosen,month,monthly,matches,done:total,at:Date.now()});
      });
      if(c.signal.aborted)return;
      // Never replay the ledger calls, change the checked period or overwrite
      // an earlier match when the gateway stops part way through a retry.
      update(old=>old.map(r=>results.has(r.id)?
        {...r,original:r.original||r.review,review:results.get(r.id)}:r));
    }catch{if(!c.signal.aborted)fail(true);}
    finally{if(!c.signal.aborted)start(false);}
  };
  const check=async(full,live=false,resume=false)=>{
    if(running||!total)return;
    const saved=resume&&canResume&&readCheckpoint(recoveryKey.current);
    if(resume&&(!saved||saved.at!==recovery.at)){setRecovery(null);fail(true);return;}
    const c=new AbortController();
    controller.current=c;
    update([]);fail(false);start(true);mark(full);showProgress(null);
    try {
      const day=today();
      const matches=new Set(saved?saved.matches:[]);
      const record=done=>{
        if(live&&!c.signal.aborted)saveCheck({ids:chosen,month,monthly,matches:[...matches],done,at:Date.now()});
      };
      record(0);
      const outstanding=chosen.filter(id=>!matches.has(id));
      const reviews=live&&assistant?await classify(c.signal,day,outstanding,false,current=>{
        for(const [id,result] of current)if(result==='두 질문 일치')matches.add(id);
        record(0);
      }):null;
      if(c.signal.aborted)return;
      if(saved&&reviews){
        for(const id of saved.matches)reviews.set(id,'두 질문 일치');
        showProgress(p=>({...p,started:p?.started||0,total:requestCount(outstanding),answered:p?.answered||0,previous:saved.matches.length}));
      }
      await checkAll({access,read:watchWorkSource,base:range,day,signal:c.signal,templates,verify:full?verifyFiles:null,
        reviews,monthly,onlyIds:chosen,...(supplement?{sheet,inputs}:{}),
        notify:list=>{if(!c.signal.aborted){
          update(saved?list.map(r=>saved.matches.includes(r.id)?{...r,resumed:true}:r):list);
          record(list.length);
        }}});
      if(live&&!c.signal.aborted&&matches.size===total)saveCheck(null);
    }catch{if(!c.signal.aborted)fail(true);}
    finally{if(!c.signal.aborted)start(false);}
  };
  const counts=new Map();
  for(const r of rows) counts.set(r.status,(counts.get(r.status)||0)+1);
  const columns=['업무','결과','확인 사항','조회 기간','첫 표','후속','파일 재검사',...(progress?['Gemini 분류']:[]),'근거 분석표','첫 표 자체 점검','추가 확인'];
  const line=r=>[r.label,[r.status,r.provided,r.selected?'표본':''].filter(Boolean).join(' · '),r.reason,r.from+' ~ '+r.to,r.count==null?'—':r.count+'행',
    [r.follow,r.unchanged?'첫 표와 동일':'',r.alternate].filter(Boolean).join(' · '),r.files,...(progress?[r.resumed?'이전 점검 · '+r.review:r.original?r.review+' · 최초 '+r.original:r.review]:[]),r.basisFiles,r.checks,r.extraFiles];
  const summary={title:(progress?'Gemini ':'')+'업무 '+total+'개 점검',...range,columns,rows:rows.map(line),sources:['로그인 계정 · 조회 전용'],
    note:audited?(progress?'Gemini는 기본 예문 두 개를 분류합니다. ':'')+'표본은 첫 선택지입니다. 다른 질문은 후속 칸에 표시합니다. 조회 확인서는 빈 사유만, 근거 분석표는 원장 범위와 제외 근거를 담습니다. 두 자료는 업무 결과 건수에서 제외합니다.':'조회와 첫 분석을 점검했습니다. 파일은 검사하지 않았습니다.'};
  return <details className="work-check" hidden={paused&&!running}>
    <summary>내 계정으로 80개 업무 점검</summary>
    {!running&&assistant&&recovery&&!complete&&<div className="resume-check">
      <strong>{recovery.month} · 중단한 점검 {recovery.ids.length}개</strong>
      <p>분류 일치 {recovery.matches.length}개 · 원장 점검 {recovery.done}개. 이 탭에서 1시간 동안 업무 코드와 진행 상태만 기억합니다. 원장과 파일은 현재 권한으로 다시 확인합니다. 첨부와 직접 입력은 다시 선택해 주세요.</p>
      {canResume?<button onClick={()=>check(true,true,true)}>이어서 점검 · Gemini 최대 {requestCount(total-recovery.matches.length)}회</button>:
        <button onClick={()=>{setMonth(recovery.month);setMonthly(recovery.monthly);setNumbers(recovery.ids.join(','));enableInputs(false);}}>중단한 조건 불러오기</button>}
      <button onClick={()=>saveCheck(null)}>복구 기록 지우기</button>
    </div>}
    <div className="work-controls">
      <label>점검할 업무 번호 또는 코드
        <input disabled={running} maxLength={500} autoComplete="off" value={numbers}
          placeholder="비우면 전체 · 예시 2, 9, 10 또는 S041" onChange={e=>setNumbers(e.target.value)}/>
      </label>
    </div>
    {!total?<p role="alert">1부터 80까지의 번호나 목록에 있는 업무 코드를 쉼표 또는 공백으로 구분해 주세요.</p>:
      !!numbers.trim()&&<p>선택 {total}개 · {chosen.map(id=>work[id].label).join(' · ')}</p>}
    <p>월별 업무는 선택한 월로, 오늘·이번 주 등은 실제 날짜로 확인합니다. 대화·파일 점검은 필수 선택지의 첫 항목을 표본으로 사용합니다. 금액과 첨부는 임의로 채우지 않습니다.</p>
    {templates.length>0&&<p>이 탭에서 처음 보관한 양식도 현재 권한으로 다시 조회합니다. 첨부와 직접 입력은 양식에 적용하지 않습니다.</p>}
    <label className="review-option"><input disabled={running} type="checkbox" checked={monthly} onChange={e=>setMonthly(e.target.checked)}/>부족 인원·대납·메모도 선택한 월 전체로 조회</label>
    <label className="review-option"><input disabled={running} type="checkbox" checked={supplement} onChange={e=>{
      enableInputs(e.target.checked);attach(null);setInputs({});
    }}/>추가 검토값과 엑셀 첨부로 입력 업무도 점검</label>
    {supplement&&<fieldset className="review-fields" disabled={running}>
      <legend>검토에만 사용할 값</legend>
      <div className="work-controls">{Object.entries(reviewFields).filter(([k])=>chosen.includes(k.split('.')[0])).map(([k,[field,label]])=>
        <label key={k}>{label}<input type={['amount','quantity','count','split'].includes(field)?'number':'text'} maxLength={120}
          value={inputs[k]||''} onChange={e=>setInputs({...inputs,[k]:e.target.value})}/></label>)}</div>
      <small>첨부 한 개를 일보·등록·증빙·자산·메뉴 등 11개 업무에서 공통으로 검사합니다. 실제 개인정보는 넣지 마세요. 값과 파일은 이 탭에만 남습니다.</small>
      <Attach id="batch" label="일괄 점검 엑셀" file={sheet} change={attach}/>
    </fieldset>}
    {assistant&&!!total&&<p>Gemini 포함 시 기본 예문과 후속 질문만 10개 업무씩 최대 {requestCount(total)}회 분류합니다. AI 사용량과 로그가 기록됩니다. 원장과 입력값은 보내지 않습니다.</p>}
    <div className="work-bar">
      <label>점검 월 <input type="month" value={month} disabled={running} onChange={e=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value))setMonth(e.target.value);}}/></label>
      <button type="button" disabled={!total} onClick={running?stop:()=>check(false)}>{running?'점검 중지':'권한과 조회 점검 시작'}</button>
      {!running&&<button type="button" disabled={!total} onClick={()=>check(true)}>대화·파일까지 점검</button>}
      {!running&&assistant&&<button type="button" disabled={!total} className="primary" onClick={()=>check(true,true)}>Gemini 포함 {total}개 점검</button>}
      <span role="status">원장·조건 {rows.length} / {total} {complete?'확인 완료':running?'점검 중':''}</span>
    </div>
    {running&&<progress aria-label="전체 점검 진행" max={total*(progress?2:1)} value={rows.length+(progress?progress.answered+(progress.previous||0):0)}/>}
    {progress&&<p role="status">Gemini {progress.retry?'재검사 ':''}{progress.started} / {progress.total}회 요청 · 유효 응답 {progress.answered}개 업무
      {progress.previous>0&&' · 이전 일치 '+progress.previous+'개'}
      {progress.cancelled&&' · 재검사 중지, 이전 결과 유지'}
      {rows.length>0&&' · 두 질문 일치 '+rows.filter(r=>r.review==='두 질문 일치').length+'개'}</p>}
    {progress?.error&&<p role="alert">{progress.error} 남은 Gemini 호출을 멈췄습니다. {progress.retry?'원장과 파일 검사 결과는 유지됩니다.':'원장과 파일은 별도로 검사합니다.'}</p>}
    {!running&&assistant&&pending.length>0&&<div className="work-next">
      <button type="button" onClick={retryUnmatched}>Gemini 미확인 {pending.length}개만 재검사 (최대 {requestCount(pending.length)}회)</button>
      <small>불일치·보류·미호출 예문만 분류합니다. 사용량이 기록되며 원장 조회와 파일 검사는 반복하지 않습니다.</small>
    </div>}
    {error&&<p role="alert">점검을 마치지 못했습니다. 연결 상태를 확인해 주세요.</p>}
    {!!rows.length&&<>
      <p>{[...counts.entries()].map(([k,n])=>k+' '+n).join(' · ')}</p>
      {audited&&<p>후속 결과 {rows.filter(r=>/^[1-9]\d*행$/.test(r.follow)).length}개
        {' '}(첫 표와 동일 {rows.filter(r=>r.unchanged).length}개 포함) · 결과표 두 파일 재검사 {rows.filter(r=>/^(후속|첫 표)/.test(r.files)).length}개
        {' '}· 조회 확인서 {rows.filter(r=>r.files.startsWith('조회 확인서')).length}개
        {' '}· 근거 분석표 {rows.filter(r=>r.basisFiles.startsWith('엑셀')).length}개
        {' '}· 첫 표 건수 재질문 {rows.filter(r=>r.extraFiles?.includes('건수 재질문')).length}개
        {' '}· 파일 오류 {rows.filter(r=>[r.files,r.basisFiles,r.extraFiles].includes('파일 확인 필요')).length}개</p>}
      {!running&&complete&&<Exports report={summary}/>}
      <div className="work-scroll"><table>
        <thead><tr>{columns.map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(r=><tr key={r.id}><td><button type="button" onClick={e=>{
          if(running)stop();e.currentTarget.closest('details').open=false;choose({...checkJob(r.id,range,today(),monthly),from:r.from,to:r.to});
        }}>{r.label}</button></td>
          {line(r).slice(1).map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody>
      </table></div>
      <small>{summary.note} 업무명을 누르면 같은 기간으로 다시 조회합니다.</small>
    </>}
  </details>;
}
