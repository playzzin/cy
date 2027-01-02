import type {Activity} from './executionTrace';
import React, {useEffect, useRef, useState} from 'react';
import {ArrowLeft,ArrowUpRight,Boxes,CalendarRange,ClipboardCheck,FileDiff,FileSearch,Landmark,Layers3,ShieldCheck,WalletCards,Warehouse} from 'lucide-react';
import {callAgent,featureLabels,Feature} from './AgentAccess';
import {autoCompare,chatValues} from './operationChat';
import {Choices,defaults,forms,isLab,Operation,Report,Values} from './operations';
import {compareEstimates,Ledger,receivableReport,Snapshot} from './operationResults';
import './agentOperations.css';

const icons={receivable:FileSearch,lodging:Warehouse,cardCheck:WalletCards,material:Boxes,dispatch:CalendarRange,
  dailyEdit:ClipboardCheck,estimateDiff:FileDiff,planReview:Layers3,declaration:ShieldCheck,wageSource:Landmark};
const title=(k:Operation)=>featureLabels[k];
const actionName=(k:Operation)=>k==='material'?'재고 확인 후 승인':forms[k].preview?'변경안 미리보기':'조회·대조';
const api=<T,>(kind:Operation,action:string,data:Values,extra:object={})=>callAgent<T>({kind,action,data,...extra},'aiAgentOperations');
const problem=(err:unknown)=>err instanceof Error?err.message:'요청을 처리하지 못했습니다. 다시 확인해 주세요.';
export type WorkContinuation={
  command?:string;
  activity?:Activity;
  onSummary?:(summary:string)=>void;
  initial?:Values;
  stamp?:string;
  hasCondition:boolean;
  keep?:(values:Values,stamp:string)=>Promise<void>;
  compareAgain?:boolean;
  remember?:(values:Values)=>Promise<void>;
};
type Props={page:Operation;features:Feature[];onOpen:()=>void;continuation?:WorkContinuation};

export function AgentOperations({page,features,onOpen,continuation}:Props){
  const [saving,setSaving]=useState(false);
  return <section className="cy-ops" aria-label="원장·현장 업무">
    <div className="cy-ops-top">
      <button type="button" disabled={saving} onClick={onOpen}><ArrowLeft size={16}/>대화로 돌아가기</button>
      {isLab&&<span>가상 자료 전용</span>}
    </div>
    {features.includes(page)?<OperationPanel key={page} kind={page} continuation={continuation} lockNavigation={setSaving} />:<p role="alert">이 업무에 대한 직책 권한이 필요합니다.</p>}
  </section>;
}

function OperationPanel({kind,continuation,lockNavigation}:{kind:Operation;continuation?:WorkContinuation;lockNavigation:(v:boolean)=>void}){
  const [held,setHeld]=useState(false);
  const activity=continuation?.activity;
  const expected=useRef(continuation?.stamp);
  const form=forms[kind],material=kind==='material',estimate=kind==='estimateDiff',daily=kind==='dailyEdit',plan=kind==='planReview';
  const rememberFirst=useRef(continuation?.remember);
  const compareAgain=useRef(continuation?.compareAgain);
  const pendingCommand=useRef(continuation?.initial?undefined:continuation?.command);
  const [values,setValues]=useState(()=>continuation?.initial||(pendingCommand.current?chatValues(kind,pendingCommand.current):defaults(kind)));
  const [options,setOptions]=useState<Choices>({});
  const [details,setDetails]=useState<Choices>({});
  const [version,setVersion]=useState('');
  const [base,setBase]=useState<Snapshot>();
  const [report,setReport]=useState<Report>();
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [nonce,reload]=useState(0);
  const pending=useRef(false);
  const parent=daily?values.report:estimate?values.estimate:plan?values.plan:'';
  const date=daily?values.date:'',tenant=values.tenant,site=plan?values.site:'';
  useEffect(()=>{
    let live=true;
    setLoading(true);setError('');setOptions({});setDetails({});setVersion('');
    const params:Values={date,tenant:tenant||'',site,report:parent,estimate:parent,plan:parent};
    async function load(){
      const first=await api<Choices>(kind,'options',params);
      if(!live)return;
      setOptions(first);
      let resolved=first;
      if(parent){
        const response=await api<{version?:string}&Choices>(kind,'details',params);
        if(!live)return;
        const {version:stamp,...items}=response;
        if(daily&&expected.current&&expected.current!==stamp){
          setValues(v=>({...v,index:''}));
          setError('보관 후 일보 구성이 바뀌었습니다. 작업자를 다시 선택해 주세요.');
        }
        expected.current=undefined;
        setDetails(items);setVersion(stamp||'');
        resolved={...first,...items};
      }
      const command=pendingCommand.current;
      if(command)setValues(v=>chatValues(kind,command,resolved,v));
    }
    if(daily&&!/^20\d\d-\d{2}-\d{2}$/.test(date)){setLoading(false);return;}
    activity?.stage(parent?'선택한 원본의 상세 항목 확인':'현재 권한으로 선택할 수 있는 자료 조회');
    load().then(()=>{if(live)activity?.finish('waiting','조회 조건 확인');}).catch(err=>{
      if(live){activity?.finish('failed','선택지 조회 실패');setError(problem(err));}
    }).finally(()=>{if(live)setLoading(false);});
    return ()=>{live=false;};
  },[kind,nonce,parent,date,tenant,site,daily,activity]);

  const reset=()=>{
    pendingCommand.current=undefined;compareAgain.current=false;
    expected.current=undefined;
    setHeld(false);
    setError('');setReport(undefined);setConfirmed(false);setBase(undefined);setValues(continuation?.command?chatValues(kind,''):defaults(kind));reload(n=>n+1);
  };
  const edit=(name:string,value:string)=>{
    pendingCommand.current=undefined;compareAgain.current=false;
    if(name==='report'||name==='date')expected.current=undefined;
    setHeld(false);
    const next={...values,[name]:value};
    setError('');setReport(undefined);setConfirmed(false);
    const clear:Record<string,string[]>={company:['card'],site:['plan','package','assignment'],plan:['package'],date:['report','index'],
      report:['index'],tenant:['partner'],estimate:['base','snapshot']};
    for(const key of clear[name]||[])if(key in next)next[key]='';
    if(name==='base'||name==='estimate')setBase(undefined);
    if(name==='direction')next.price='';
    setValues(next);
  };
  const fields=form.fields.filter(([name])=>!(material&&name==='price'&&values.direction==='outbound'));
  const list=(name:string,type:typeof fields[number][2])=>{
    const source=Array.isArray(type)?type:details[name]||options[name]||[];
    return source.filter(x=>!x.group||x.group===(name==='card'?values.company:values.site));
  };
  const valid=(name:string,type:typeof fields[number][2])=>{
    if(!type||Array.isArray(type))return list(name,type).some(x=>x.id===values[name]);
    return type==='optional'||(daily&&name==='price')||!!values[name]?.trim();
  };
  const ready=fields.every(([name,,type])=>valid(name,type))&&(!daily||!!version);
  const keep=async()=>{
    if(!continuation?.keep||!ready||pending.current||loading||report?.saved)return;
    pending.current=true;setBusy(true);lockNavigation(true);setError('');setConfirmed(false);
    try{await continuation.keep(values,version);setHeld(true);}
    catch(e){setError(problem(e));}
    finally{pending.current=false;lockNavigation(false);setBusy(false);}
  };
  const run=async(mode:'check'|'approve'|'capture')=>{
    if(pending.current||loading||(!ready&&mode!=='capture')||(mode==='approve'&&(!confirmed||!report?.receipt)))return;
    pending.current=true;lockNavigation(true);setBusy(true);setError('');setConfirmed(false);
    if(mode!=='approve')setReport(undefined);
    activity?.stage(mode==='approve'?'승인한 거래 등록':estimate?'기준 견적 확인':material?'재고와 기존 입출고 대조':'원장 조회와 대조');
    try{
      if(estimate){
        const read=(snapshot:string)=>api<Snapshot>(kind,'check',{...values,snapshot});
        if(mode==='capture'){setBase(await read(values.base));activity?.finish('done','기준본 조회');return;}
        const left=base||await read(values.base);
        activity?.stage('비교 견적 조회와 항목별 차이 계산');
        const right=await read(values.snapshot);
        if(!base)setBase(left);
        setReport(compareEstimates(left,right));
      }else if(kind==='receivable'){
        const ledger=await api<Ledger>(kind,'check',values);
        setReport(await receivableReport(ledger,values.tenant==='dawon'?'dawon':'cheongyeon'));
      }else{
        const response=await api<Report>(kind,mode,{...values,version},mode==='approve'?{confirmed,token:report?.receipt}:{});
        if(mode==='approve'&&!response.saved)throw new Error('등록 결과를 확인하지 못했습니다. 거래 ID로 먼저 조회해 주세요.');
        setReport(response);
        if(material)activity?.finish(response.saved?'done':'waiting',response.saved?'입출고 등록 응답 확인':'재고 검토 · 등록 전');
      }
      if(mode==='check'&&rememberFirst.current&&(kind==='cardCheck'||estimate)){
        const save=rememberFirst.current;
        rememberFirst.current=undefined;
        try{await save(values);}
        catch{activity?.finish('attention','비교 완료 · 조건 기억 실패');setError('비교 결과를 확인해 주세요. 이전 대화에는 이 조건을 보관하지 못했습니다.');return;}
      }
      activity?.finish('done',form.preview?'변경 전 미리보기':'비교 결과 표시');
    }catch(e){activity?.finish('failed',mode==='approve'?'거래 내역 확인 필요':'자료 확인 실패');setError(problem(e));}
    finally{pending.current=false;lockNavigation(false);setBusy(false);}
  };
  useEffect(()=>{
    const command=pendingCommand.current;
    if(loading||busy||error||!ready)return;
    if(compareAgain.current&&(kind==='cardCheck'||estimate)){
      compareAgain.current=false;
      void run('check');
      return;
    }
    if(!command)return;
    pendingCommand.current=undefined;
    if(autoCompare(kind,command))void run('check');
  });
  const onSummary=continuation?.onSummary;
  useEffect(()=>{
    if(!onSummary)return;
    const summarize=report&&(kind==='cardCheck'||estimate||report.saved);
    onSummary(summarize&&report?report.title+' · '+report.metrics.map(([k,v])=>k+' '+v).join(' · '):'');
  },[report,kind,estimate,onSummary]);
  const href=material&&values.direction==='outbound'?'/materials/outbound':form.path;
  const Icon=icons[kind];
  const label=material?'재고·거래 검토':form.preview?'변경안 확인':estimate?'차이 비교':'조회하기';
  return <>
    <header className="cy-ops-title"><Icon size={28}/><div><small>{form.group} · {actionName(kind)}</small>
      <h1>{title(kind)}</h1><p>{form.description}</p></div><a target="_blank" href={href} rel="noreferrer">원본 열기 <ArrowUpRight size={14}/></a>
    </header>
    <div className="cy-ops-box">
      {continuation?.command&&!loading&&!report&&!busy&&<p>요청과 일치하는 조건을 채웠습니다. 빈 항목은 직접 선택해 주세요.</p>}
      {continuation?.initial&&!held&&!report&&<p>보관한 조건을 불러왔습니다. 현재 선택 항목을 확인하고 다시 조회하세요.</p>}
      <form onSubmit={e=>{e.preventDefault();void run('check');}}>
        <fieldset disabled={busy||!!report?.saved}>
          {fields.map(([name,caption,type])=>{
            const items=list(name,type),value=values[name]||'';
            return <label key={name}><span>{caption}</span>
              {name==='tradeId'?<textarea rows={2} wrap="soft" spellCheck={false} value={value}
                onChange={e=>edit(name,e.target.value.replace(/[\r\n]/g,''))}/>
              :typeof type==='string'?<input type={type==='optional'?'text':type} value={value} onChange={e=>edit(name,e.target.value)}
                min={type==='number'?name==='quantity'?1:0:undefined} step={type==='number'?name==='manDay'?'any':1:undefined} />
              :<select value={items.some(x=>x.id===value)?value:''} onChange={e=>edit(name,e.target.value)} disabled={!items.length||loading}>
                <option value="">{loading?'불러오는 중…':items.length?'선택하세요':'선택 가능한 자료 없음'}</option>
                {items.map(x=><option value={x.id} key={x.id}>{x.label}</option>)}
              </select>}
            </label>;
          })}
        </fieldset>
        {estimate&&<div className="cy-ops-capture"><button type="button" disabled={!values.base||busy||loading||!details.base?.some(x=>x.id===values.base)} onClick={()=>void run('capture')}>기준본 불러오기</button>
          <p>{base?'기준본 보관 중 · '+base.label:'기준본은 이 화면을 열어 둔 동안만 보관합니다.'}
          {details.base?.length===1&&' 이전 버전이 없습니다. 현재 기준본을 불러온 뒤 다른 탭에서 저장한 변경본과 비교할 수 있습니다.'}</p></div>}
        {kind==='cardCheck'&&<p>사업자 연결이 확인되는 카드만 조회합니다.</p>}
        {continuation?.keep&&!report?.saved&&<p role="status">{held?'내 작업함에서 7일간 이어갈 수 있습니다.':'업무별로 마지막 조건 한 건을 7일간 보관합니다. 조회 결과와 승인은 저장하지 않습니다.'}</p>}
        {material&&<p>같은 거래를 재시도할 때는 거래 ID를 유지하세요. 기존 거래는 덮어쓰지 않습니다.</p>}
        <div className="cy-ops-actions">
          {continuation?.keep&&!report?.saved&&<button type="button" disabled={held||busy||loading||!ready} onClick={()=>void keep()}>
            {held?'작업함에 보관됨':continuation.hasCondition?'보관 조건 바꾸기':'작업함에 조건 보관'}
          </button>}
          {report?.saved?<button type="button" onClick={reset}>새 거래 시작</button>:
          <button className="cy-ops-primary" disabled={busy||loading||!ready} type="submit">{busy?'확인 중…':loading?'자료 확인 중…':label}</button>}
        </div>
      </form>
      {error&&<div role="alert">{error} <button disabled={busy} type="button" onClick={()=>{setReport(undefined);setBase(undefined);reload(n=>n+1);}}>자료 다시 읽기</button></div>}
    </div>
    {report&&<section className="cy-ops-box cy-ops-result" aria-live="polite">
      <small>{report.saved?'등록 완료':material?'승인 대기 · 등록 전':form.preview?'미리보기 · 저장 안 함':'조회 결과'}</small>
      <h2>{report.title}</h2>
      <dl>{report.metrics.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
      <p>{report.note}</p>
      {report.rows.length?<div className="cy-ops-table" tabIndex={0} role="region" aria-label="상세 근거">
        <table><thead><tr>{report.columns.map((v,i)=><th key={i} scope="col">{v}</th>)}</tr></thead>
          <tbody>{report.rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}><span>{report.columns[j]}</span>{v}</td>)}</tr>)}</tbody>
        </table>
      </div>:<p>{estimate?'비교한 항목에 차이가 없습니다.':'해당 조건에 표시할 자료가 없습니다.'}</p>}
      {material&&report.receipt&&!report.saved&&<div className="cy-ops-confirm">
        <label><input type="checkbox" disabled={busy} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>현장·품목·수량과 재고를 확인했습니다.</label>
        <button type="button" disabled={!confirmed||busy} className="cy-ops-primary" onClick={()=>void run('approve')}>{busy?'등록 확인 중…':'승인하고 '+(values.direction==='inbound'?'입고':'출고')+' 등록'}</button>
      </div>}
    </section>}
  </>;
}
