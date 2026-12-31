import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,ArrowUpRight,ArrowDownLeft,FileSpreadsheet,FlaskConical,RefreshCw} from 'lucide-react';
import {callAgent} from './AgentAccess';
import {isLab} from './operations';
import {MonthlySupportVoice} from './MonthlySupportVoice';
import {amount,blank,defaults,Desk,Direction,directions,Filters,interpret,issue,nameOf,outgoing,Report} from './monthlySupportModel';
import './monthlySupport.css';

async function request<T>(action:string,params:object={}){
  if(!isLab)throw new Error('가상 월별 지원 보고 전용입니다.');
  return callAgent<T>({action,...params},'aiAgentMonthlySupport');
}
const prompts=['지난달 지원 나간 곳','그중 1팀만','전체 팀','이번 달로','A현장만','전체 현장'];
const scopeText=(d:Desk,f:Filters)=>[f.month||'월 선택',directions[f.direction as Direction]||'방향 선택',nameOf(d,f.team),
  f.sites.length?d.sites.filter(s=>f.sites.includes(s.id)).map(s=>s.name).join(' · '):'전체 현장'].join(' / ');

export function MonthlySupport({command='',close}:{command?:string;close:()=>void}){
  const [desk,setDesk]=useState<Desk>(),[filter,setFilter]=useState<Filters>(blank),[report,setReport]=useState<Report>();
  const [query,setQuery]=useState(command),[pending,setPending]=useState(false),[voice,setVoice]=useState(false);
  const [checked,setChecked]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const [busy,setBusy]=useState(''),[file,setFile]=useState('');
  const panel=useRef<HTMLDivElement>(null);
  const serial=useRef(0),lock=useRef(false),form=useRef<HTMLDivElement>(null),result=useRef<HTMLDivElement>(null);
  const focus=(node:HTMLDivElement|null)=>requestAnimationFrame(()=>{
    if(node?.isConnected){node.focus({preventScroll:true});node.scrollIntoView?.({block:'start'});}
  });
  const clearOutput=useCallback(()=>{setReport(undefined);setFile('');setChecked(false);},[]);
  const blocked=useCallback((e:unknown)=>{
    const code=String((e as {code?:string})?.code||'');
    const msg=e instanceof Error?e.message:'';
    if(!/aborted|permission-denied|unauthenticated/.test(code)&&!/소속|로그인 계정/.test(msg))return false;
    clearOutput();setDesk(undefined);setVoice(false);setQuery('');setFilter(blank());setNotice('');
    setError(msg||'이전 화면을 닫았습니다. 원본과 직책 권한을 확인하세요.');focus(form.current);
    return true;
  },[clearOutput]);
  const run=useCallback(async(label:string,task:(active:()=>boolean)=>Promise<void>)=>{
    if(lock.current)return;
    const id=++serial.current,active=()=>id===serial.current;
    lock.current=true;setBusy(label);setError('');setNotice('');setChecked(false);setFile('');
    try{await task(active);}
    catch(e){
      if(active()&&!blocked(e)){
        setError(e instanceof Error?e.message:'조회할 수 없습니다. 연결을 확인하고 다시 시도하세요.');
        focus(form.current);
      }
    }finally{if(active()){lock.current=false;setBusy('');}}
  },[blocked]);
  const load=useCallback((initial:string,first:boolean)=>run('조회 권한과 가상 일보를 확인합니다.',async active=>{
    clearOutput();setDesk(undefined);setPending(false);setVoice(false);
    const d=await request<Desk>('desk');
    if(!active())return;
    setDesk(d);setQuery(initial);
    if(initial){
      const parsed=interpret(initial,d);
      setFilter(parsed.filters);
      if(parsed.problem){setError(parsed.problem);setPending(!issue(parsed.filters));}
      else setNotice('요청에서 읽은 조건입니다. 범위를 확인하고 조회하세요.');
    }else{
      const f=first?defaults(d):blank();
      setFilter(f);
      if(first&&!issue(f)){
        const data=await request<Report>('preview',{revision:d.revision,filter:f});
        if(active())setReport(data);
      }
    }
  }),[run,clearOutput]);
  useEffect(()=>{
    focus(panel.current);
    void load(command,true);
    return ()=>{serial.current++;lock.current=false;};
  },[command,load]);
  useEffect(()=>{
    const hide=()=>{
      if(!document.hidden)return;
      setChecked(false);
      if(lock.current){
        serial.current++;lock.current=false;setBusy('');setNotice('화면이 바뀌어 진행 중이던 작업을 중단했습니다.');
      }
    };
    document.addEventListener('visibilitychange',hide);
    return ()=>document.removeEventListener('visibilitychange',hide);
  },[]);
  const disabled=!!busy||voice;
  const update=(patch:Partial<Filters>)=>{
    clearOutput();setQuery('');setPending(false);setError('');setNotice('');
    setFilter({...filter,accounts:false,...patch});
  };
  const edit=(value:string)=>{
    setQuery(value);setPending(!!value.trim());clearOutput();setError('');setNotice('');
  };
  const apply=(value:string)=>{
    if(!desk||disabled)return;
    clearOutput();setQuery(value);
    const parsed=interpret(value,desk,filter);
    setFilter(parsed.filters);setPending(!!parsed.problem&&!issue(parsed.filters));setError(parsed.problem);
    setNotice(parsed.problem?'':(parsed.excel?'엑셀은 조회 후 직접 요청하세요. ':'')+'조건을 반영했습니다. '+scopeText(desk,parsed.filters));
  };
  const preview=()=>void run('방향과 팀별 가상 일보를 구분합니다.',async active=>{
    if(!desk||pending||issue(filter))return;
    setReport(undefined);
    const data=await request<Report>('preview',{revision:desk.revision,filter});
    if(active()){setReport(data);focus(result.current);}
  });
  const download=()=>void run('엑셀을 만들고 다시 열어 원본과 대조합니다.',async active=>{
    if(!desk||!checked||!report||pending||!desk.canExport||!report.count)return;
    const verify=async()=>{
      if(!active())throw new Error('화면이 바뀌었습니다.');
      const proof=await request<{proof:string}>('verify',{revision:desk.revision,filter:report.filter,proof:report.proof,confirmed:true});
      if(!active()||proof.proof!==report.proof)throw new Error('원본을 다시 확인하세요.');
    };
    await verify();
    const writer=await import('./monthlySupportFile');
    if(!active())return;
    await writer.exportMonthly(desk,report,verify);
    if(active()){setFile(writer.fileName(desk,report));focus(result.current);}
  });
  return <div ref={panel} tabIndex={-1} className="cy-monthly-lab">
    <div className="cy-monthly-toolbar">
      <button disabled={disabled} onClick={close}><ArrowLeft size={16}/>업무로 돌아가기</button>
      <span><FlaskConical size={15}/>가상 자료 전용</span>
    </div>
    <header><div><h1>월별 지원 노무내역서</h1><p>{desk?.company} · 한국 시간 기준{desk?' '+desk.anchor:''}</p></div>
      <button disabled={disabled} onClick={()=>void load('',false)}><RefreshCw size={15}/>원본 다시 조회</button>
    </header>
    <div tabIndex={-1} className="cy-monthly-message" ref={form}>
      <div role="status">{(busy||notice)&&<p>{busy||notice}</p>}</div>
      {error&&<p role="alert">{error}</p>}
    </div>
    {desk&&<>
      <section className="cy-monthly-query" aria-label="지원 보고 요청">
        <form onSubmit={e=>{e.preventDefault();if(query.trim())apply(query);}}>
          <textarea rows={2} aria-label="지원 보고 요청" placeholder="지난달 지원 나간 곳 1팀만 보여줘" maxLength={120} disabled={disabled}
            onKeyDown={e=>{
              if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){
                e.preventDefault();
                if(query.trim())apply(query);
              }
            }}
            value={query} onChange={e=>edit(e.target.value)}/>
          <button className="cy-monthly-primary" disabled={disabled||!query.trim()}>조건 반영<ArrowRight size={16}/></button>
        </form>
        <div className="cy-monthly-prompts">{prompts.map(p=><button disabled={disabled} key={p} onClick={()=>apply(p)}>{p}</button>)}</div>
        {desk.canVoice&&<MonthlySupportVoice revision={desk.revision} disabled={!!busy} onPending={setVoice} blocked={blocked}
          receive={v=>{edit(v);setNotice('인식한 문장을 확인한 뒤 조건 반영을 누르세요.');}}/>}
      </section>
      <div className="cy-monthly-grid">
        <section className="cy-monthly-form" aria-label="보고 조건">
          <div className="cy-monthly-fields">
            <label>조회 월<select value={filter.month} onChange={e=>update({month:e.target.value})} disabled={disabled}>
              <option value="">월 선택</option>{desk.months.map(m=><option key={m}>{m}</option>)}</select></label>
            <label>{!filter.direction?'기준 팀':outgoing(filter.direction)?'작업팀':'현장담당팀'}
              <select aria-label="기준 팀" value={filter.team} onChange={e=>update({team:e.target.value})} disabled={disabled}>
                <option value="all">전체 팀</option>{desk.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          </div>
          <fieldset disabled={disabled}><legend>지원 방향</legend><div className="cy-monthly-directions">
            {(Object.keys(directions) as Direction[]).map(dir=><button key={dir} aria-pressed={filter.direction===dir}
              onClick={()=>update({direction:dir})}>{outgoing(dir)?<ArrowUpRight size={16}/>:<ArrowDownLeft size={16}/>}
              {directions[dir]}</button>)}
          </div></fieldset>
          <fieldset disabled={disabled}><legend>현장 선택</legend><div className="cy-monthly-sites">
            <button aria-pressed={!filter.sites.length} onClick={()=>update({sites:[]})}>전체</button>
            {desk.sites.map(s=>{const on=filter.sites.includes(s.id);
              return <button key={s.id} aria-pressed={on} onClick={()=>update({
                sites:on?filter.sites.filter(v=>v!==s.id):[...filter.sites,s.id]})}>{s.name}</button>;})}
          </div></fieldset>
          {desk.canBank&&<label className="cy-monthly-check"><input type="checkbox" checked={filter.accounts} disabled={disabled}
            onChange={e=>update({accounts:e.target.checked})}/>엑셀에 가상 계좌 포함</label>}
          <small>{pending?'입력한 문장의 조건 반영을 누르세요.':issue(filter)||'월과 방향을 바꿔도 선택한 팀과 현장은 유지됩니다.'}</small>
          <button className="cy-monthly-primary cy-monthly-wide" disabled={disabled||pending||!!issue(filter)} onClick={preview}>선택 조건 조회</button>
        </section>
        <section className="cy-monthly-output" aria-label="월별 보고 결과" ref={result} tabIndex={-1}>
          <div className="cy-monthly-cover">
            <div>{scopeText(desk,filter)}</div>
            <h2>{report?.count?amount(report.amount+report.extra):report?'해당 내역 없음':'조회 전'}</h2>
            <p>{report?.count?report.sheets.length+'개 현장 · '+report.sheets.length+'개 시트 · '+report.count+'건 · 실인원 '+report.workers+'명 · '+report.days+'공수':
              report?'선택한 범위에 일보가 없습니다. 팀이나 현장을 확인하세요.':'월·방향·팀·현장을 확인하세요.'}</p>
          </div>
          {!!report?.count&&<>
            <div className="cy-monthly-totals"><div>노무비<strong>{amount(report.amount)}</strong></div><div>후청구 경비<strong>{amount(report.extra)}</strong></div></div>
            <h3>현장별 원본</h3>
            {report.sheets.map(sheet=><details key={sheet.id}>
              <summary><b>{sheet.name}</b><span>{sheet.days}공수</span><strong>{amount(sheet.amount+sheet.extra)}</strong></summary>
              {sheet.rows.map(row=><div className="cy-monthly-line" key={row.id}>
                <b>{row.date} · {row.id} · {row.workerName}</b>
                <span>{row.teamName} → {row.target}</span>
                <span>{row.manDay}공수 × {amount(row.billingUnitPrice)} = {amount(row.billingAmount)}</span>
                {row.expense>0&&<span>후청구 경비 {amount(row.expense)}</span>}
              </div>)}
            </details>)}
            <div className="cy-monthly-export">
              <p>현장별 노무내역서 · {filter.accounts?'가상 계좌 포함':'계좌 제외'} · 주민번호와 연락처 제외</p>
              {desk.canExport?<><label className="cy-monthly-check"><input type="checkbox" checked={checked} disabled={disabled}
                onChange={e=>setChecked(e.target.checked)}/>지원 방향과 출력 범위, 금액을 확인했습니다.</label>
                <button className="cy-monthly-primary cy-monthly-wide" disabled={!checked||disabled} onClick={download}>
                  <FileSpreadsheet size={17}/>{file?'엑셀 다시 받기':'엑셀 대조 후 다운로드'} · {report.sheets.length}개 시트</button>
                {file&&<p className="cy-monthly-done" role="status">파일 생성·재대조 완료 · 다운로드 요청됨<br/>{file}<br/>기기 저장 여부는 다운로드 목록에서 확인하세요.</p>}
              </>:<p>현재 직책은 조회만 가능합니다.</p>}
            </div>
          </>}
        </section>
      </div>
    </>}
  </div>;
}
