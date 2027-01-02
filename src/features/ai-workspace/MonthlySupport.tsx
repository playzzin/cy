import React,{useCallback,useEffect,useRef,useState} from 'react';
import {FileSpreadsheet} from 'lucide-react';
import {RequestComposer} from './RequestComposer';
import {callAgent} from './AgentAccess';
import {isLab} from './operations';
import {MonthlySupportVoice} from './MonthlySupportVoice';
import {amount,blank,Desk,Direction,directions,Filters,interpret,nameOf,Report} from './monthlySupportModel';
import './monthlySupport.css';

async function request<T>(action:string,params:object={}){
  if(!isLab)throw new Error('가상 월별 지원 보고 전용입니다.');
  return callAgent<T>({action,...params},'aiAgentMonthlySupport');
}
const scopeText=(d:Desk,f:Filters)=>[f.month||'월 선택',directions[f.direction as Direction]||'방향 선택',nameOf(d,f.team),
  f.sites.length?d.sites.filter(s=>f.sites.includes(s.id)).map(s=>s.name).join(' · '):'전체 현장'].join(' / ');

type Props = {
  command?:string;
  close:()=>void;
  onSend?:(value:string)=>void;
  prepared?:{desk:Desk;report:Report};
  automaticFile?:boolean;
  startManual?:()=>void;
  onTranscript?:(value:string)=>void;
  onExport?:(value:boolean)=>void;
  onLock?:(locked:boolean)=>void;
  onInvalid?:(message:string)=>void;
};
export function MonthlySupport({command='',close,onSend,prepared,automaticFile,startManual,onTranscript,onExport,onLock,onInvalid}:Props){
  const [desk,setDesk]=useState<Desk|undefined>(prepared?.desk),[filter,setFilter]=useState<Filters>(prepared?.report.filter||blank),[report,setReport]=useState<Report|undefined>(prepared?.report);
  const [query,setQuery]=useState(''),[voice,setVoice]=useState(false);
  const [checked,setChecked]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const [busy,setBusy]=useState(''),[file,setFile]=useState('');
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
    onInvalid?.(msg||'원본이나 권한이 변경되었습니다. 다시 요청해 주세요.');
    return true;
  },[clearOutput,onInvalid]);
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
  const preview=useCallback(async(d:Desk,next:Filters,active:()=>boolean)=>{
    const data=await request<Report>('preview',{revision:d.revision,filter:next});
    if(active()){setReport(data);focus(result.current);}
  },[]);
  const ask=useCallback((value:string,source?:Desk,previous?:Filters)=>run('가상 일보에서 지원 내역을 확인합니다.',async active=>{
    clearOutput();
    setQuery('');
    const d=source||await request<Desk>('desk');
    if(!active())return;
    setDesk(d);
    if(!value)return;
    const {filters,problem}=interpret(value,d,previous);
    setFilter(filters);
    if(problem){setError(problem);focus(form.current);return;}
    await preview(d,filters,active);
  }),[clearOutput,preview,run]);
  useEffect(()=>{
    if(!prepared)void ask(command);
    return ()=>{serial.current++;lock.current=false;};
  },[command,ask,prepared]);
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
  useEffect(()=>{onLock?.(disabled);return ()=>onLock?.(false);},[disabled,onLock]);
  useEffect(()=>{onExport?.(!!file);},[file,onExport]);
  const edit=(value:string)=>{
    setQuery(value);clearOutput();setError('');setNotice('');
  };
  const changeAccounts=(accounts:boolean)=>{
    if(!desk?.canBank||!report||disabled)return;
    const next={...report.filter,accounts};
    void run('출력 범위를 다시 확인합니다.',async active=>{
      clearOutput();setFilter(next);
      await preview(desk,next,active);
    });
  };
  const download=()=>void run('엑셀을 만들고 다시 열어 원본과 대조합니다.',async active=>{
    if(!desk||!checked||!report||!desk.canExport||!report.count)return;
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
  return <>
    {!prepared&&<RequestComposer disabled={disabled} limit={120} value={query} onChange={edit}
      placeholder="지난달 지원 나간 곳을 보여줘" onSend={value=>{
        onSend?.(value);
        void ask(value,desk,desk&&(filter.direction||filter.month||filter.team!=='all'||filter.sites.length)?filter:undefined);
      }}>
      <button type="button" disabled={disabled} onClick={close}>지원 내역 조회 끝내기</button>
    </RequestComposer>}
    <div className="cy-monthly-lab">
      <header><div><h2>월별 지원 노무내역서</h2>
        <p>가상 자료 전용{desk?' · '+desk.company+' · '+desk.anchor+' 기준':''}</p></div>
      </header>
    <div tabIndex={-1} className="cy-monthly-message" ref={form}>
      <div role="status">{(busy||notice)&&<p>{busy||notice}</p>}</div>
      {error&&<p role="alert">{error}</p>}
    </div>
    {desk&&<>
      {desk.canVoice&&<MonthlySupportVoice revision={desk.revision} disabled={!!busy} onPending={setVoice} blocked={blocked}
        receive={v=>{if(onTranscript){onTranscript(v);return;}edit(v);setNotice('인식한 문장을 확인한 뒤 요청하기를 누르세요.');}}/>}
      {report&&<>
        <section className="cy-monthly-output" aria-label="월별 보고 결과" ref={result} tabIndex={-1}>
          <div className="cy-monthly-cover">
            <div>{scopeText(desk,filter)}</div>
            <h2>{report.count?amount(report.amount+report.extra):'해당 내역 없음'}</h2>
            <p>{report.count?report.sheets.length+'개 현장 · '+report.sheets.length+'개 시트 · '+report.count+'건 · 실인원 '+report.workers+'명 · '+report.days+'공수':
              '선택한 범위에 일보가 없습니다. 팀이나 현장을 확인하세요.'}</p>
          </div>
          {!!report.count&&<>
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
            {automaticFile?<div className="cy-monthly-export">
              <p>자동 출력은 계좌·주민번호·연락처를 제외합니다.</p>
              {desk.canBank&&desk.canExport&&<button type="button" className="cy-account-options" disabled={disabled} onClick={startManual}>가상 계좌 포함 여부 직접 선택</button>}
            </div>:<>
            {desk.canBank&&desk.canExport&&<label className="cy-monthly-check"><input type="checkbox" checked={filter.accounts} disabled={disabled}
              onChange={e=>changeAccounts(e.target.checked)}/>엑셀에 가상 계좌 포함</label>}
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
          </>}
        </section>
      </>}
    </>}
    </div>
  </>;
}
