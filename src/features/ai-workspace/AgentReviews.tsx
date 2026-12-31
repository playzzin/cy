import React,{useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {ArrowLeft,ArrowUpRight,CalendarClock,ChevronRight,FileCheck2,Landmark,Mail,RefreshCw,Users} from 'lucide-react';
import type {Feature} from './AgentAccess';
import type {WorkspaceClient} from './service';
import {ScheduledReports} from './ScheduledReports';
import {isLab,Values} from './operations';
import {CheckResult,clearReview,destinations,requestReview,ReviewKind,reviewKinds,reviewNames,ReviewPage,stageReview,tasks} from './reviews';
import {teamAccountApprovalEnabled} from '../../utils/teamAccountApprovalFeature';
import './agentOperations.css';
import './agentReviews.css';

const icons={bankCheck:Landmark,accountReview:Users,invoiceCheck:FileCheck2,messageDraft:Mail,schedule:CalendarClock};
const errorText=(e:unknown)=>e instanceof Error?e.message:'자료를 다시 확인해 주세요.';
type Item={id:string;label:string;version?:string;amount?:number|null};
type Options={choices?:Item[];recipients?:Item[];sender?:string};
const initial=():Values=>({month:isLab?'2026-07':new Date(Date.now()+9*3600000).toISOString().slice(0,7),tenant:'cheongyeon',
  topic:'invoice',tone:'polite',recipient:'',title:'',body:'',amount:'',issue:'',ledger:'',version:'',cursor:''});
type Props={page:ReviewPage;client:WorkspaceClient;features:Feature[];open:(next?:ReviewPage)=>void};

export default function AgentReviews({page,features,client,open}:Props){
  const [busy,setBusy]=useState(false);
  const catalog=page==='catalog',available=reviewKinds.filter(k=>features.includes(k));
  return <section className="cy-ops cy-reviews" aria-label="사전 점검과 예약">
    <div className="cy-ops-top">
      <button type="button" disabled={busy} onClick={()=>open(catalog?undefined:'catalog')}><ArrowLeft size={16}/>{catalog?'AI 업무 도우미':'점검 목록'}</button>
      {isLab&&<span>가상 자료 전용</span>}
    </div>
    {catalog?<>
      <div className="cy-ops-head"><div><strong>업무 도우미 · 사전 검토</strong><h1>승인 전 점검과 보고 예약</h1>
        <p>송금·승인·발행·발송 전에 놓친 내용을 확인하세요. 도우미는 최종 처리를 실행하지 않습니다.</p>
      </div></div>
      <div className="cy-ops-cards">{available.map(k=>{
        const Icon=icons[k];
        return <button type="button" key={k} onClick={()=>open(k)}>
          <span><Icon size={20}/></span><div><small>{k==='schedule'?'확인 후 예약':k==='messageDraft'?'초안 검토':'사전 점검'}</small>
          <strong>{reviewNames[k]}</strong><p>{tasks[k]}</p></div><ChevronRight size={16}/>
        </button>;
      })}</div>
    </>:!available.includes(page)?<p role="alert">해당 업무에 대한 직책 권한이 필요합니다.</p>:
      page==='schedule'?<>
        <header className="cy-ops-title"><CalendarClock size={28}/><div><small>확인 후 예약</small>
          <h1>{reviewNames.schedule}</h1><p>{tasks.schedule}</p></div><span>조회 전용</span></header>
        <div className="ai-workspace">
        <ScheduledReports expanded canExport={features.includes('export')} client={client} disabled={false} onManaging={setBusy}/>
        </div></>:<ReviewPanel kind={page} key={page} onBusy={setBusy}/>}
  </section>;
}

function ReviewPanel({kind,onBusy}:{kind:ReviewKind;onBusy:(v:boolean)=>void}){
  const bank=kind==='bankCheck',invoice=kind==='invoiceCheck',message=kind==='messageDraft',account=kind==='accountReview';
  const Icon=icons[kind],navigate=useNavigate();
  const [d,set]=useState<Values>(initial);
  const [options,setOptions]=useState<Options>({});
  const [report,setReport]=useState<CheckResult>();
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(!account);
  const [error,setError]=useState(''),[confirmed,confirm]=useState(false),[revision,refresh]=useState(0);
  const [pages,setPages]=useState<string[]>([]);
  const [generated,setGenerated]=useState(false);
  const running=useRef(false),alive=useRef(true);
  const month=d.month,tenant=d.tenant;
  const choices=options.choices||[],recipients=options.recipients||[];
  const enabled=!account||teamAccountApprovalEnabled();
  useEffect(()=>{alive.current=true;clearReview();return ()=>{alive.current=false;};},[]);
  const invalidate=()=>{setReport(undefined);setError('');confirm(false);};
  const edit=(patch:Values)=>{invalidate();set(prev=>({...prev,...patch}));};
  useEffect(()=>{
    if(account)return;
    let valid=true;
    setOptions({});setLoading(true);setError('');setReport(undefined);confirm(false);
    requestReview<Options>(kind,'options',{month,tenant}).then(o=>{
      if(!valid)return;
      setOptions(o);
      const sample=isLab?o.choices?.find(item=>item.id===(bank?'p4-ledger':tenant==='dawon'?'p4-other':'p4-ready')):undefined;
      set(prev=>({...prev,ledger:bank&&sample?sample.id:'',version:sample?.version||'',issue:invoice&&sample?sample.id:'',
        amount:sample?.amount?.toString()||'',recipient:isLab&&o.recipients?.some(r=>r.id==='p4-vendor')?'p4-vendor':''}));
    }).catch(e=>{if(valid)setError(errorText(e));}).finally(()=>{if(valid)setLoading(false);});
    return ()=>{valid=false;};
  },[kind,account,bank,invoice,month,tenant,revision]);
  const valid=bank?!!d.version:invoice?!!d.issue&&!!d.amount:message?!!(d.recipient&&d.title.trim()&&d.body.trim()):enabled;
  const params=(cursor=''):Values=>{
    if(bank)return {month,ledger:d.ledger,version:d.version};
    if(invoice)return {month,tenant,issue:d.issue,amount:d.amount};
    if(message)return {recipient:d.recipient,title:d.title.trim(),body:d.body.trim()};
    return {cursor};
  };
  const perform=async(fn:()=>Promise<void>)=>{
    if(running.current||loading)return;
    running.current=true;setBusy(true);onBusy(true);setError('');
    try{await fn();}catch(e){if(alive.current)setError(errorText(e));}
    finally{running.current=false;if(alive.current){setBusy(false);onBusy(false);}}
  };
  const check=(cursor='',nextPages:string[]=[])=>perform(async()=>{
    if(!valid)return;
    invalidate();
    const result=await requestReview<CheckResult>(kind,'check',params(cursor));
    if(!alive.current)return;
    set(prev=>({...prev,cursor}));setReport(result);setPages(nextPages);
  });
  const draft=()=>perform(async()=>{
    invalidate();
    const r=await requestReview<{title:string;body:string}>(kind,'draft',{topic:d.topic,tone:d.tone});
    if(alive.current){edit(r);setGenerated(true);}
  });
  const handoff=()=>perform(async()=>{
    if(!report||!confirmed)return;
    const data=params(d.cursor);
    confirm(false);
    await requestReview(kind,'verify',data,report.proof);
    if(alive.current){
      onBusy(false);
      navigate(stageReview(kind,data,report.proof));
    }
  });
  const hasContent=!!(d.title||d.body);
  return <>
    <header className="cy-ops-title"><Icon size={28}/><div><small>전용 화면 인계</small><h1>{reviewNames[kind]}</h1><p>{tasks[kind]}</p></div>
      <span>{message?'발송 안 함':'조회 전용'}</span></header>
    <div className="cy-ops-box">
      <form onSubmit={e=>{e.preventDefault();void check();}}>
        <fieldset disabled={loading||busy}>
          {(invoice||bank)&&<label><span>귀속 월</span><input type="month" value={month} required onChange={e=>edit({month:e.target.value,issue:'',ledger:'',version:'',amount:''})}/></label>}
          {invoice&&<label><span>사업자</span><select value={tenant} onChange={e=>edit({tenant:e.target.value,issue:'',amount:''})}>
            <option value="cheongyeon">청연</option><option value="dawon">다원</option></select></label>}
          {(invoice||bank)&&<label><span>{bank?'지급 대상 원장':'발행리스트 거래'}</span>
            <select value={bank?d.ledger:d.issue} onChange={e=>{
              const item=choices.find(r=>r.id===e.target.value);
              if(bank)edit({ledger:item?.id||'',version:item?.version||''});
              else edit({issue:item?.id||'',amount:item?.amount?.toString()||''});
            }}>
              <option value="">{loading?'확인 중…':choices.length?'대상 선택':'조회 가능한 자료 없음'}</option>
              {choices.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>}
          {invoice&&<label><span>확인할 공급가액 (원)</span><input required type="number" step="1" value={d.amount} onChange={e=>edit({amount:e.target.value})}/></label>}
          {message&&<>
            <label><span>발신자</span><input value={options.sender||''} readOnly/></label>
            <label><span>ERP 수신자</span><select value={d.recipient} onChange={e=>edit({recipient:e.target.value})}>
              <option value="">한 명 선택</option>{recipients.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
            <label><span>안내 주제</span><select value={d.topic} disabled={hasContent} onChange={e=>edit({topic:e.target.value})}>
              <option value="invoice">계산서 검토</option><option value="schedule">현장 일정 협의</option>
              <option value="settlement">정산 확인</option><option value="material">자재 인수</option>
            </select></label>
            <label><span>문체</span><select value={d.tone} disabled={hasContent} onChange={e=>edit({tone:e.target.value})}>
              <option value="polite">정중하게</option><option value="short">간결하게</option></select></label>
            <div className="cy-review-words">
              <button type="button" disabled={hasContent} onClick={()=>void draft()}>Gemini 초안 만들기</button>
              <p>선택한 주제와 문체만 Gemini에 보냅니다. 직접 작성해도 됩니다. 새로 생성하려면 제목과 본문을 모두 비우세요.</p>
            </div>
            <label className="cy-review-words"><span>제목</span><input value={d.title} maxLength={80} onChange={e=>edit({title:e.target.value})}/></label>
            <label className="cy-review-words"><span>본문{generated&&hasContent?' · AI 초안 편집 가능':''}</span>
              <textarea maxLength={1800} value={d.body} onChange={e=>edit({body:e.target.value})}/></label>
          </>}
        </fieldset>
        {bank&&d.version&&<p>원장 버전 {d.version.slice(0,10)} · 계좌번호와 예금주는 표시하지 않습니다.</p>}
        {invoice&&<p>사업자 구분이 확인되는 거래만 표시합니다. 외부 응답이 불명확하면 원본 상태를 다시 확인하세요.</p>}
        {account&&<p>{enabled?'소속 팀은 작업자 DB의 팀장 연결로 확인합니다.':'이 환경에서 계정 승인 기능을 사용할 수 없습니다.'}</p>}
        <div className="cy-ops-actions">
          {!account&&<button type="button" className="cy-review-left" disabled={busy||loading} onClick={()=>refresh(n=>n+1)}><RefreshCw size={16}/>목록 새로 읽기</button>}
          <button type="submit" className="cy-ops-primary" disabled={busy||loading||!valid}>
            {loading||busy?'확인 중…':account?'검토 대기 조회':message?'수신자·문안 검토':invoice?report?'상태 다시 확인':'발행 전 확인':'누락 점검'}</button>
        </div>
      </form>
      {error&&<p role="alert">{error}</p>}
    </div>
    {report&&<section className="cy-ops-box cy-ops-result" aria-live="polite">
      <small>사전 검토 결과</small><h2>{report.title}</h2>
      <dl>{report.metrics.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className={invoice?'cy-review-alert':''}>{report.note}</p>
      {message&&<div className="cy-review-body">{d.body}</div>}
      {report.rows.length?<div className="cy-ops-table" role="region" tabIndex={0} aria-label="점검 근거">
        <table><thead><tr>{report.columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>{report.rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}><span>{report.columns[j]}</span>{v}</td>)}</tr>)}</tbody>
        </table>
      </div>:<p>{bank?'표시할 점검 항목이 없습니다.':'이 페이지에 대기 중인 신청이 없습니다.'}</p>}
      {account&&(pages.length>0||report.nextCursor)&&<div className="cy-ops-actions">
        <button disabled={busy||!pages.length} onClick={()=>void check(pages[pages.length-1],pages.slice(0,-1))}>이전</button>
        <button disabled={busy||!report.nextCursor} onClick={()=>void check(report.nextCursor||'',[...pages,d.cursor])}>다음</button>
      </div>}
      <div className="cy-ops-confirm"><label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>confirm(e.target.checked)}/>
        {message?'수신자 한 명과 최종 문안을 확인했습니다.':'점검 결과를 확인했습니다.'}</label>
        <button className="cy-ops-primary" disabled={!confirmed||busy} type="button" onClick={()=>void handoff()}>{destinations[kind][0]} 열기 <ArrowUpRight size={16}/></button>
      </div>
    </section>}
  </>;
}
