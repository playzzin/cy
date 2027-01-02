import React,{useEffect,useRef,useState} from 'react';
import {dailyFields} from '../../utils/dailyImportFields';
import {integratedSheet,parseDaily,makeDailyBook,checkDaily,issueRows,required,fieldsFor,Command,InputSheet} from './dailyWorkbook';
import {hubRequest} from './workHubModel';
import './inquiry.css';
import './labWork.css';

type Props={cmd:Command;close:()=>void};
export function DailyWorkshop({cmd,close}:Props){
  const [sheets,set]=useState<InputSheet[]>([]);
  const [error,warn]=useState(''),[active,work]=useState(false);
  const busy=active||!!cmd.blocked;
  const [doc,name]=useState(''),[showMap,toggle]=useState(false);
  const seq=useRef(0),integrated=useRef(false);
  useEffect(()=>{
    if(cmd.integrated!==undefined)integrated.current=cmd.integrated;
    if(cmd.integrated)set(prev=>prev.map(integratedSheet));
    toggle(cmd.stage==='mapping');warn('');seq.current++;work(false);
    return ()=>{seq.current++;};
  },[cmd]);
  const state=checkDaily(sheets),only=cmd.only;
  const activity=async(task:(current:()=>boolean)=>Promise<void>)=>{
    const key=++seq.current;
    work(true);warn('');
    try{await task(()=>key===seq.current);}
    catch(e){if(key===seq.current)warn(e instanceof Error?e.message:'파일을 처리하지 못했습니다.');}
    finally{if(key===seq.current)work(false);}
  };
  const grant=async(output:boolean)=>{
    const {allowed}=await hubRequest<{allowed:boolean}>('agentSheetAccess',{output});
    if(!allowed)throw Error('가상 일보 자료 처리 권한을 확인해 주세요.');
  };
  const open=(file?:File)=>void activity(async current=>{
    set([]);name('');
    if(file&&(!/\.xlsx$/i.test(file.name)||file.size>2097152))throw Error('2MB 이하 가상 XLSX 파일을 선택하세요.');
    await grant(false);
    if(!current())return;
    const list=await parseDaily(file?await file.arrayBuffer():await makeDailyBook(integrated.current?'통합예시':'가상예시'),integrated.current);
    if(!current())return;
    name(file?.name||'가상 출역표.xlsx');set(list);toggle(!checkDaily(list)||cmd.stage==='mapping');
  });
  const download=(template:boolean)=>void activity(async current=>{
    const rows=template?[]:issueRows(sheets,only==='missing');
    if(!template&&!rows.length)throw Error('이 조건에 해당하는 오류가 없습니다.');
    const bytes=await makeDailyBook(template?'양식':'오류',rows);
    if(!current())return;
    await grant(true);
    if(!current())return;
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');a.href=url;
    a.download='CY_일보_'+(template?'입력양식':only==='missing'?'누락행':'오류행')+'.xlsx';
    a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  });
  const errors=state?issueRows(sheets,only==='missing'):[];
  const mapping=showMap||(!state&&!!doc);
  return <section className="cy-inquiry cy-lab" aria-label="출역표 검토">
    <header><strong>출역표 검토</strong><button onClick={close} disabled={active}>자료 닫기</button></header>
    <p>가상 자료 전용 · 원본과 연결한 값은 이 탭에서만 처리합니다. 등록되지 않습니다.</p>
    {cmd.stage==='template'&&<>
      <strong>일보 대량등록과 같은 필수 열 {required.length}개</strong>
      <div className="lab-fields">{(only==='required'?required:dailyFields).map(f=><div key={f.key}>
        <strong>{f.label}</strong> · {f.required?'필수':'선택'}<br/>{f.example}</div>)}</div>
      <p>각 시트 첫 행에 열 제목을 쓰고 다음 행부터 작업자 한 명씩 작성하세요. 예시 행을 교체한 뒤 날짜는 연-월-일, 공수는 양수로 입력하세요.</p>
      <button disabled={busy} onClick={()=>download(true)}>일보 양식 받기</button>
    </>}
    <div className="lab-picks">
      <label>출역표 선택<input type="file" accept=".xlsx" disabled={busy} onChange={e=>{
        const file=e.target.files?.[0];e.target.value='';if(file)open(file);
      }}/></label><button disabled={busy} onClick={()=>open()}>가상 출역표로 연습</button>
    </div>
    {doc&&<p>{doc} · 시트 {sheets.length}개 <button disabled={busy||!state} onClick={()=>toggle(!showMap)}>{mapping?'연결 확인':'열 연결 보기'}</button></p>}
    {mapping&&sheets.map((s,i)=><fieldset key={s.name} disabled={busy}>
      <legend>{s.name} · {s.integrated?'통합DB 일보':'일보 대량등록'}</legend>
      <p>전체 {s.keys.length}열 · 확인 필요 {s.keys.filter(k=>!k||(k!=='-'&&s.keys.filter(v=>v===k).length>1)).length}열</p>
      {s.keys.map((k,j)=>{
        const ambiguous=!k||(k!=='-'&&s.keys.filter(v=>v===k).length>1);
        if(only==='uncertain'&&!ambiguous)return null;
        return <label key={j}>{j+1}열 {s.labels[j]||'(제목 없음)'} · {s.lines[0].values[j]||'빈칸'}{ambiguous?' · 확인 필요':''}
          <select value={k} onChange={e=>{const key=e.target.value;set(prev=>prev.map((sh,a)=>a===i?{...sh,manual:Array.from(new Set([...(sh.manual||[]),j])),keys:sh.keys.map((v,b)=>b===j?key:v)}:sh));}}>
            <option value="">선택</option><option value="-">제외</option>
            {fieldsFor(s.integrated).map(f=><option key={f.key} value={f.key}>{f.label}{f.required?' (필수)':''}</option>)}
          </select>
        </label>;
      })}
      {only==='uncertain'&&s.keys.every(k=>k&&(k==='-'||s.keys.indexOf(k)===s.keys.lastIndexOf(k)))&&<p>미결 열이 없습니다.</p>}
      {fieldsFor(s.integrated).filter(f=>f.required&&!s.keys.includes(f.key)).map(f=><p key={f.key}>{f.label} 열을 연결하세요.</p>)}
    </fieldset>)}
    {state&&<>
      <p role="status">원본 {state.valid.length+state.errors.length}행 · 정상 {state.valid.length}행 · 검토 {state.errors.length}행</p>
      {only!=='valid'&&<><strong>{only==='missing'?'누락':'확인 필요'} {errors.length}행</strong>
        <div className="cy-inquiry-scroll">{errors.map(([sheet,line,note])=><p key={JSON.stringify([sheet,line])}>{sheet} {line}행 · {note}</p>)}</div>
        <button disabled={busy||!errors.length} onClick={()=>download(false)}>{only==='missing'?'누락 행만 엑셀 받기':'오류 행 엑셀 받기'}</button></>}
      {cmd.stage==='draft'&&<><strong>일보 초안 {state.groups.length}건</strong>
        <p>파일 안의 이름과 일자를 기준으로 묶었습니다. 동명이인과 기존 등록 여부는 원장 확인이 필요합니다.</p>
        <div className="cy-inquiry-scroll">{state.groups.map(lines=><details key={JSON.stringify([lines[0].sheet,lines[0].row])}>
          <summary>{lines[0].day} · {lines[0].siteName} · {lines[0].integrated?'현장담당팀 ':''}{lines[0].teamName} · {lines.length}행 · {Number(lines.reduce((n,l)=>n+l.units,0).toFixed(3))}공수</summary>
          {lines.map(l=><p key={JSON.stringify([l.sheet,l.row])}>{l.sheet} {l.row}행 · {l.workerName} · {l.units}공수 {fieldsFor(l.integrated).filter(f=>!f.required&&l.fields[f.key]).map(f=>' · '+f.label+' '+l.fields[f.key])}</p>)}
        </details>)}</div></>}
    </>}
    {cmd.blocked&&<p role="status">원본을 유지했습니다. 지원되는 조건을 다시 입력하세요.</p>}
    {active&&<p role="status">권한과 파일 내용을 확인하고 있습니다.</p>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
