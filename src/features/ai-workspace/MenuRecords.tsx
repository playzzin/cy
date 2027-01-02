import React,{useEffect,useRef,useState} from 'react';
import {CheckCircle2,FileDown,RefreshCw,ShieldCheck} from 'lucide-react';
import {saveAs} from 'file-saver';
import {MenuPick,checkVisible,personal} from './menuCommands';
import {describeError,hubRequest} from './workHubModel';
import {explainFailure,Receipt,retryRead,settleWrite} from './recovery';
import {MenuDraft,MenuPreview,MenuRow,MenuSheet,formDraft,matchSheet,menuWorkbook,priorityText,readSheet,sheetName} from './menuSheet';

export function MenuRecords({pick,summary}:{pick:MenuPick;summary?:(value:string)=>void}){
  const {path,mode}=pick;
  const todo=path==='/todo',add=mode==='add',edit=mode==='edit';
  const [sheet,setSheet]=useState<MenuSheet>();
  const [draft,setDraft]=useState<MenuDraft>(()=>formDraft(todo));
  const [preview,setPreview]=useState<MenuPreview>();
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState('');
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [search,setSearch]=useState('');
  const [refresh,setRefresh]=useState(0);
  const [saved,setSaved]=useState('');
  const serial=useRef(0),lock=useRef(false),epoch=useRef(0);
  useEffect(()=>{
    const leave=()=>{
      if(!document.hidden)return;
      epoch.current++;setConfirm(false);setPreview(undefined);
    };
    document.addEventListener('visibilitychange',leave);
    return ()=>document.removeEventListener('visibilitychange',leave);
  },[]);
  useEffect(()=>{
    const id=++serial.current;
    setSheet(undefined);setPreview(undefined);setConfirm(false);setDraft(formDraft(path==='/todo'));
    setNotice('');setError('');setSaved('');setSearch('');setBusy('원본 확인 중…');
    void retryRead(()=>readSheet({path,mode}),()=>{
      if(id!==serial.current||document.hidden)throw new Error('화면에서 다시 조회해 주세요.');
    },setBusy).then(data=>{if(id===serial.current)setSheet(data);})
      .catch(e=>{if(id===serial.current)setError(explainFailure(e));})
      .finally(()=>{if(id===serial.current)setBusy('');});
    return ()=>{serial.current++;};
  },[mode,path,refresh]);
  const rows=sheet?.rows.filter(row=>!search.trim()||row.title.toLowerCase().includes(search.trim().toLowerCase()))||[];
  const update=(next:MenuDraft)=>{
    setDraft(next);setPreview(undefined);setConfirm(false);setError('');setNotice('');setSaved('');
  };
  const select=(row:MenuRow)=>{update(formDraft(todo,row));};
  const run=async(action:'preview'|'save'|'download')=>{
    if(!sheet||busy||lock.current||document.hidden)return;
    if(action==='save'&&(!preview||!confirm))return;
    const n=++serial.current;
    const start=epoch.current;
    const live=()=>n===serial.current&&!document.hidden&&start===epoch.current;
    const guard=()=>{
      if(!live())throw new Error('화면이 전환됐습니다. 원본을 다시 조회하세요.');
      checkVisible(pick);
    };
    setBusy(action==='preview'?'변경 전후 확인 중…':action==='download'?'파일과 원본 대조 중…':'저장 후 원본 재조회 중…');
    lock.current=true;
    setError('');setNotice('');
    let committed=false;
    try{
      checkVisible(pick);
      if(action==='preview'){
        const check=await hubRequest<MenuPreview>('menuPreview',{...pick,draft});
        if(!live())return;
        checkVisible(pick);
        if(!check.ticket||(edit&&(check.before?.version!==draft.version||check.before.id!==draft.id))||
          (add&&check.before)||check.after.title!==draft.title.trim().normalize('NFKC')||
          check.after.priority!==draft.priority||(check.after.dueDate||'')!==draft.date)
          throw new Error('변경 내용이 일치하지 않습니다.');
        setPreview(check);setConfirm(false);
      }else if(action==='save'&&preview){
        const values={...pick,draft,ticket:preview.ticket};
        const {record,recovered}=await settleWrite({
          send:()=>hubRequest<{record:string}>('menuCommit',{...values,confirmed:true}),
          inspect:()=>hubRequest<Receipt>('menuInspect',values),check:guard,notice:setBusy
        });
        committed=true;
        if(n!==serial.current)return;
        const current=await retryRead(()=>readSheet(pick),guard,setBusy);
        if(!live())return;
        const verified=current.rows.find(r=>r.id===record);
        if(!verified||(edit&&verified.id!==draft.id)||verified.title!==preview.after.title||verified.priority!==preview.after.priority||
          (todo&&verified.detail!==draft.date)||verified.version===draft.version)throw new Error('재조회 불일치');
        const message=sheetName(path)+' '+(add?'등록':'수정')+' 완료 · 원본 재조회 일치 · 1.2초 뒤 확인'+(recovered?' · 연결 복구':'');
        setSheet(current);setPreview(undefined);setDraft(formDraft(todo));setConfirm(false);setSearch('');
        setSaved(record);summary?.(message);setNotice(message);
      }else if(action==='download'){
        const blob=await menuWorkbook(sheet);
        if(!live())return;
        matchSheet(sheet,await retryRead(()=>readSheet(pick),guard,setBusy));
        if(!live())return;
        saveAs(blob,'가상_'+sheetName(path)+'.xlsx');
        const message='엑셀 '+sheet.rows.length+'건 · 원본 일치 · 다운로드 요청됨';
        setNotice(message);summary?.(message);
      }
    }catch(e){
      if(n!==serial.current)return;
      setConfirm(false);
      const message=committed?'저장 후 대조를 마치지 못했습니다. 원본을 확인해 주세요.':
        action==='save'?explainFailure(e)+' 다시 저장하기 전에 원본을 조회하세요.':describeError(e);
      if(action!=='preview'||/permission-denied|aborted/.test((e as {code?:string})?.code||'')){
        setSheet(undefined);setPreview(undefined);setDraft(formDraft(todo));
      }
      setError(message);
    }finally{
      lock.current=false;
      if(n===serial.current){
        setBusy('');
        if(!live()){
          setConfirm(false);setPreview(undefined);setSheet(undefined);
          setError(action==='save'?'저장 결과는 원본에서 확인한 뒤 다시 조회하세요.':'화면을 벗어났습니다. 다시 조회해 주세요.');
        }
      }
    }
  };
  const form=sheet&&(add||(edit&&draft.id))&&!saved;
  return <section className="cy-op-records" aria-label={sheetName(path)}>
    <header><strong>{sheetName(path)} {sheet&&<span>{sheet.rows.length}건</span>}</strong>
      <button type="button" onClick={()=>setRefresh(x=>x+1)} disabled={!!busy||!!preview}><RefreshCw size={14}/> 다시 조회</button>
    </header>
    {busy&&<p role="status">{busy}</p>}
    {error&&<p role="alert">{error}</p>}
    {notice&&<div className="cy-op-success" role="status"><CheckCircle2 size={16}/>{notice}</div>}
    {sheet&&<>
      {mode==='output'&&<>
        <p>전부 {sheet.rows.length}건을 엑셀로 만듭니다. 표시 항목과 최신 원본이 같을 때만 전달합니다.</p>
        <button type="button" className="cy-op-primary" disabled={!!busy||!sheet.rows.length} onClick={()=>void run('download')}>
          <FileDown size={16}/> 원본 대조 후 엑셀 받기</button>
      </>}
      {edit&&!form&&!saved&&<p>{todo?'아직 진행 전인 내 요청을 선택하세요.':'제목이나 중요도를 바꿀 내 비공개 메모를 선택하세요.'}</p>}
      {form&&!preview&&<fieldset disabled={!!busy}>
        <legend>{todo?add?'나에게 요청할 일':'요청 내용 변경':add?'새 비공개 메모':'비공개 메모 변경'}</legend>
        <label>제목<input type="text" value={draft.title} onChange={e=>update({...draft,title:e.target.value})} maxLength={80}
          placeholder={todo?'예) 자재 반입 일정 확인':'예) 다음 주 현장 방문 준비'}/></label>
        <div className="cy-op-fields">
          {todo&&<label>마감일<input type="date" value={draft.date} onChange={e=>update({...draft,date:e.target.value})}/></label>}
          <label>우선순위<select value={draft.priority} onChange={e=>update({...draft,priority:e.target.value})}>
            {(todo?['보통','긴급']:['low','medium','high']).map(v=><option key={v} value={v}>{priorityText(v)}</option>)}
          </select></label>
        </div>
        <p>가상 자료만 사용하세요. 제목을 Gemini로 전송하지 않습니다. {todo?'다른 사람에게 알림을 보내지 않습니다.':add?'본문은 원본 메모에서 이어서 작성하세요.':'본문과 체크 항목은 유지합니다.'}</p>
        <button type="button" className="cy-op-primary" disabled={!draft.title.trim()} onClick={()=>void run('preview')}>저장 전 검토</button>
      </fieldset>}
      {preview&&<fieldset disabled={!!busy} className="cy-op-review">
        <legend>저장 전 확인</legend>
        {preview.before&&<p>기존 · {preview.before.title} · {priorityText(preview.before.priority)} {todo&&preview.before.detail}</p>}
        <strong>{add?'신규':'변경'} · {preview.after.title} · {priorityText(preview.after.priority)} {todo&&(preview.after.dueDate||'마감 미지정')}</strong>
        <label className="cy-op-confirm"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>
          {add?'새로 등록할 내용을 확인했습니다':'변경 전후 내용을 확인했습니다'}</label>
        <button type="button" onClick={()=>update(draft)}>다시 편집</button>
        <button type="button" className="cy-op-primary" disabled={!confirm} onClick={()=>void run('save')}><ShieldCheck size={16}/>
          {add?'승인하고 등록':'승인하고 수정'}</button>
      </fieldset>}
      {saved&&<button type="button" onClick={()=>update(formDraft(todo))}>{add?'한 건 더 등록':'다른 항목 수정'}</button>}
      {!add&&mode!=='output'&&<input type="search" aria-label="원본 목록 검색" placeholder="목록에서 찾기" value={search} disabled={!!busy||!!preview}
        onChange={e=>setSearch(e.target.value)} />}
      {!rows.length?<p>표시할 항목이 없습니다.</p>:<div className="cy-op-rows" role="list">
        {rows.map(row=><div key={row.id} role="listitem" data-picked={row.id===(draft.id||saved)}>
          <div><strong>{row.title||'제목 없음'}</strong><small>{[row.status,personal(path)&&priorityText(row.priority),
            row.detail&&todo?'마감 '+row.detail:row.detail].filter(Boolean).join(' · ')}</small></div>
          {edit&&row.editable&&!preview&&<button type="button" aria-label={row.title+' 수정'} disabled={!!busy} onClick={()=>select(row)}>수정</button>}
        </div>)}
      </div>}
    </>}
  </section>;
}
