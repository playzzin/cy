import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowUp,CheckCircle2,Download,FileSpreadsheet,FileText,FolderOpen,HardDrive,Inbox,Monitor,RefreshCw,Search,X} from 'lucide-react';
import {saveAs} from 'file-saver';
import {channelName,Channel,examples,Kind,LocalFile,pcCall,PCState,readVerified,submitOnce,Viewer} from './pcModel';
import {Envelope,PCReview} from './PCReview';
import PCFolderTools from './PCFolderTools';
import './pcDesk.css';

type Props={initial:string;back:()=>void};
type Todo={viewer?:Viewer;targets?:Channel[];ids:string[]};
const getMessage=(e:unknown)=>e instanceof Error?e.message:'PC 연결을 확인하세요.';
const compact=(value:string)=>value.trim().toLocaleLowerCase('ko-KR');
const found=(m:NonNullable<PCState['match']>)=>'검색 결과 · 폴더 '+m.folders.length+'개 · 파일 '+m.ids.length+'개';
const time=(stamp:number)=>new Date(stamp).toLocaleString('ko-KR',{hour12:false,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
export default function PCDesk({initial,back}:Props){
  const [home,setHome]=useState<PCState>();
  const [text,setText]=useState(initial);
  const [sent,setSent]=useState('');
  const [working,busy]=useState('');
  const [error,fail]=useState('');
  const [note,say]=useState('');
  const [ids,select]=useState<string[]>([]);
  const [search,query]=useState('');
  const [folder,filter]=useState('');
  const [inbox,showInbox]=useState(false);
  const [edit,setEdit]=useState<''|'copy'|'move'|'folder'|'rename'>('');
  const [name,setName]=useState('');
  const [preview,setPreview]=useState('');
  const [nextTasks,next]=useState<Todo[]>([]);
  const input=useRef<HTMLTextAreaElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  const viewer=useRef<HTMLElement>(null);
  const generation=useRef(0),lock=useRef(false),submitLock=useRef(false);
  const ticket=home?.review;
  const held=useRef('');
  held.current=ticket?.ticket||'';
  const files=home?.files||[];
  const selected=files.filter(f=>ids.includes(f.id));
  const shown=files.filter(f=>(!folder||f.folder===folder)&&
    (!home?.match||home.match.ids.includes(f.id))&&compact(f.name+' '+f.folder).includes(compact(search)));
  const locked=!!working||!!ticket;
  const resetFilter=()=>{query('');filter('');select([]);setHome(v=>v&&({...v,match:undefined}));next([]);};
  useEffect(()=>{
    if(preview)viewer.current?.scrollIntoView({block:'start'});
    return ()=>{if(preview)URL.revokeObjectURL(preview);};
  },[preview]);
  useEffect(()=>{
    if(ticket)panel.current?.scrollIntoView({block:'nearest'});
    if(!ticket)return;
    const timer=window.setTimeout(()=>{
      setHome(v=>v?.review===ticket?{...v,review:undefined}:v);
      fail('검토 기한이 지났습니다. 변경하려면 다시 요청하세요.');
    },Math.max(0,ticket.expires-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[ticket]);
  useEffect(()=>{
    const epoch=++generation.current;
    let starting=true;
    const visible=()=>generation.current===epoch&&!document.hidden;
    const leave=()=>{
      if(!document.hidden)return;
      const id=held.current;
      if(id&&!submitLock.current)void pcCall('pcCancel',{ticket:id}).catch(()=>undefined);
      generation.current++;
      setHome(v=>v&&({...v,review:undefined}));
      if(starting){
        setText(initial);setSent('');
        fail('창이 전환되어 첫 요청이 중단됐습니다. 연결을 확인한 뒤 다시 요청하세요.');
        starting=false;
      }else if(lock.current||id)fail('창이 전환되어 검토를 닫았습니다. 처리 중이었다면 새로고침으로 결과를 확인하세요.');
      setPreview('');busy('');lock.current=false;submitLock.current=false;
    };
    document.addEventListener('visibilitychange',leave);
    busy('PC 연결 확인 중');
    pcCall('pcHome').then(async state=>{
      if(!visible())return;
      setHome(state);
      if(initial){
        setSent(initial);setText('');busy('Gemini가 요청을 확인하고 있습니다.');
        const answer=await pcCall('pcPlan',{question:initial,ids:[]});
        if(visible()){
          setHome(answer);
          if(answer.match)say(found(answer.match));
        }
      }
    }).catch(e=>{if(visible()){setText(initial);fail(getMessage(e));}}).finally(()=>{starting=false;if(visible())busy('');});
    return ()=>{generation.current++;document.removeEventListener('visibilitychange',leave);};
  },[initial]);
  const run=async(label:string,action:()=>Promise<PCState>,mode:'plan'|'approve'|'refresh'|'review'|'cancel')=>{
    if(lock.current||document.hidden)return;
    lock.current=true;submitLock.current=mode==='approve';
    const id=++generation.current;
    busy(label);fail('');say('');setPreview('');
    try{
      const answer=await action();
      if(generation.current!==id||document.hidden)return;
      if(mode==='cancel'){
        setHome(h=>h&&({...h,review:undefined}));say('검토를 취소했습니다. 실행하지 않았습니다.');next([]);
        return;
      }
      if(mode==='refresh'||mode==='plan'){
        resetFilter();showInbox(false);setEdit('');
        if(mode==='refresh')say('저장 위치와 가상 수신함을 다시 확인했습니다.');
      }
      setHome(answer);setEdit('');
      if(answer.match)say(found(answer.match));
      const result=answer.result;
      if(!result)return;
      const {ids:done,receipts,preview:view,next:targets}=result;
      setSent('');say(result.note);select(done);showInbox(!!receipts.length);query('');filter('');
      if(mode==='approve'&&ticket?.kind==='report'){
        next([...(view?[{viewer:view,ids:done}]:[]),...(targets.length?[{targets,ids:done}]:[])]);
      }else if(mode==='approve'){
        if(nextTasks[1])select(nextTasks[1].ids);
        next(tasks=>tasks.slice(1));
      }
      if(ticket?.kind==='open'&&view==='browser'){
        const file=answer.files.find(f=>done.includes(f.id));
        if(file&&file.format==='pdf'){
          const pdf=await readVerified(file);
          if(id===generation.current&&!document.hidden)setPreview(URL.createObjectURL(pdf));
        }
      }
    }catch(e){
      if(id!==generation.current)return;
      fail(getMessage(e));setHome(h=>h&&({...h,review:undefined}));next([]);
    }finally{
      if(id===generation.current){busy('');lock.current=false;submitLock.current=false;}
    }
  };
  const ask=()=>{
    const request=text.trim();
    if(!request||locked)return;
    setSent(request);setText('');next([]);
    void run('Gemini 계획 · 원본 확인 중',()=>pcCall('pcPlan',{question:request,ids}),'plan');
  };
  const review=(kind:Kind,data:object={},selectedIds=ids,continuation=false)=>{
    if(locked)return;
    if(!continuation)next([]);
    setSent('');
    void run('원본과 요청을 대조하고 있습니다.',()=>pcCall('pcReview',{kind,ids:selectedIds,...data}),'review');
  };
  const receive=async(f:LocalFile)=>{
    if(locked||lock.current)return;
    lock.current=true;busy('원본과 저장한 파일 대조 중');fail('');say('');
    const id=++generation.current;
    try{
      const blob=await readVerified(f);
      if(id!==generation.current||document.hidden)return;
      saveAs(blob,f.name);say('대조한 파일의 다운로드를 요청했습니다.');
    }catch(e){if(id===generation.current)fail(getMessage(e));}
    finally{if(id===generation.current){lock.current=false;busy('');}}
  };
  const choose=(f:LocalFile)=>{
    fail('');next([]);setEdit('');say('');
    if(ids.includes(f.id))select(ids.filter(v=>v!==f.id));
    else if(ids.length<2)select([...ids,f.id]);
    else fail('한 번에 두 파일까지 선택하세요.');
  };
  const toggle=(k:typeof edit)=>{setEdit(k===edit?'':k);setName('');next([]);};
  const refresh=()=>void run('연결 확인 중',()=>pcCall('pcHome'),'refresh');
  const one=selected.length===1?selected[0]:undefined;
  const pickExample=(s:string)=>{
    if(s.includes('“월말 확인”')&&home){
      let folder='월말 확인',n=1;
      while(home.folders.includes(folder))folder='월말 확인 '+(++n);
      s=s.replace('월말 확인',folder);
    }
    setText(s);input.current?.focus();
  };
  const tab=(value:boolean)=>{showInbox(value);setEdit('');};
  return <section className="cy-pc" aria-label="PC 작업">
    <header className="pc-mainhead">
      <button type="button" disabled={!!working} onClick={()=>{
        if(ticket)void pcCall('pcCancel',{ticket:ticket.ticket}).catch(()=>undefined);
        back();
      }}><ArrowLeft size={16}/>대화로</button>
      <h1><Monitor size={22}/> PC 작업</h1>
      <span className={'pc-badge'+(home?' pc-live':'')}>{home?'가상 DEV · 연결됨':'연결 확인'}</span>
    </header>
    <div className="pc-grid">
      <section className="pc-command">
        <small className="pc-eyebrow">GEMINI　/　실습 전용</small>
        <h2>PC에서 어떤 일을 할까요?</h2>
        <p>가상 자료만 사용하세요. 파일은 PC에 저장되고, 메시지는 가상 수신함에만 도착합니다.</p>
        <div className="pc-input">
          <textarea aria-label="PC 업무 요청" ref={input} value={text} disabled={locked||!home} rows={3}
            placeholder={examples[0][1]} maxLength={240} onChange={e=>setText(e.target.value)}
            onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&!e.shiftKey){e.preventDefault();ask();}}}/>
          <button type="button" className="pc-primary" disabled={locked||!text.trim()||!home} onClick={ask}>요청하기 <ArrowUp size={16}/></button>
        </div>
        <div className="pc-samples">{examples.map(([label,s])=><button disabled={locked||!home} key={label} type="button" onClick={()=>pickExample(s)}>{label}</button>)}</div>
        {sent&&<p className="pc-quote">{sent}</p>}
        <div ref={panel} className="pc-status">
          {working&&<p role="status">{working}…</p>}
          {error&&<p role="alert">{error}</p>}
          {note&&<p role="status" className="pc-confirm"><CheckCircle2 size={17}/>{note}</p>}
          {ticket&&<PCReview review={ticket} key={ticket.ticket} busy={!!working}
            confirm={()=>void run('승인한 작업 확인 중',()=>submitOnce(ticket.ticket),'approve')}
            cancel={()=>void run('취소 중',()=>pcCall('pcCancel',{ticket:ticket.ticket}),'cancel')}/>}
          {!ticket&&nextTasks.length>0&&<div className="pc-next">
            {nextTasks[0].targets?<button type="button" className="pc-primary" disabled={locked}
              onClick={()=>review('send',{targets:nextTasks[0].targets},nextTasks[0].ids,true)}>다음 · {nextTasks[0].targets.map(channelName).join('·')} 발송 검토</button>:
              <button type="button" className="pc-primary" disabled={locked} onClick={()=>{
                const viewer=nextTasks[0].viewer;
                const needed=viewer==='browser'?selected.filter(f=>f.format==='pdf'):
                  viewer==='verify'?selected.filter(f=>f.format==='xlsx'):selected;
                if(viewer!=='explorer'&&viewer!=='aside'&&needed.length!==1){fail('열 파일 한 개를 선택하세요.');return;}
                review('open',{viewer,name:selected[0]?.folder},needed.map(f=>f.id),true);
              }}>다음 · {nextTasks[0].viewer==='verify'?'Excel 원장 대조':'열기 검토'}</button>}
            <button type="button" disabled={locked} onClick={()=>next([])}>여기서 마치기</button>
          </div>}
          {error&&!working&&<button type="button" onClick={refresh}>결과 다시 확인</button>}
        </div>
      </section>
      <section className="pc-files">
        <div className="pc-toolbar">
          <button type="button" aria-pressed={!inbox} disabled={locked} onClick={()=>tab(false)}><HardDrive size={16}/> 내 파일 {files.length}</button>
          <button type="button" aria-pressed={inbox} disabled={locked} onClick={()=>tab(true)}><Inbox size={16}/> 가상 수신함 {home?.receipts.length||0}</button>
          <button type="button" disabled={locked} onClick={refresh} aria-label="새로고침"><RefreshCw size={16}/></button>
        </div>
        {home&&<>{inbox?<div className="pc-mailbox">
          <p>실제 메시지와 이메일은 전송되지 않습니다.</p>
          {!home.receipts.length&&<p className="pc-empty">발송을 승인한 가상 자료가 여기에 표시됩니다.</p>}
          {home.receipts.map(v=><div key={v.id}><small>{time(v.time)} · {v.bytes.toLocaleString('ko-KR')} bytes · {v.id.slice(0,8)}</small><Envelope view={v}/>
            <details><summary>확인 번호 보기</summary><small>{v.id}</small></details></div>)}
        </div>:<>
        <details className="pc-path"><summary>실습 폴더 · {home.root.split(/[\\/]/).pop()}</summary>{home.root}</details>
        <div className="pc-folders">
          {['',...home.folders].map(f=><button key={f} type="button" disabled={locked} aria-pressed={folder===f}
            onClick={()=>{resetFilter();filter(f);setEdit('');say('');}}>
            {f&&<FolderOpen size={15}/>}{f||'전체'}</button>)}
          <button type="button" disabled={locked} onClick={()=>toggle('folder')}>＋ 새 폴더</button>
        </div>
        <label className="pc-search"><Search size={16}/><input aria-label="저장 파일 검색" type="search" placeholder="파일명 또는 폴더명" value={search} disabled={locked}
          onChange={e=>{resetFilter();query(e.target.value);}}/></label>
        {home.match&&<p>{home.match.query||'검색'} · {home.match.folders.join(', ')} <button type="button" disabled={locked} onClick={resetFilter}>검색 해제</button></p>}
        <div className="pc-list">
          {!shown.length&&<div className="pc-empty"><FolderOpen size={30}/><h3>{files.length?'조건에 맞는 파일이 없습니다.':'첫 보고서를 저장해 보세요.'}</h3>
            {!files.length&&<button type="button" disabled={locked} onClick={()=>pickExample(examples[0][1])}>외부지원 보고서 예시 입력</button>}</div>}
          {shown.map(f=><label key={f.id} className={ids.includes(f.id)?'pc-picked':''}>
            <input type="checkbox" checked={ids.includes(f.id)} disabled={locked} onChange={()=>choose(f)} aria-label={f.name}/>
            {f.format==='pdf'?<FileText color="#ad5238" size={20}/>:<FileSpreadsheet color="#197657" size={20}/>}
            <span><b>{f.name}</b><small>{f.folder} · {time(f.created)} · {Math.ceil(f.size/1024)} KB</small></span>
          </label>)}
        </div>
        {!!selected.length&&<div className="pc-selection">
          <div className="pc-heading"><strong>{selected.length}개 선택</strong><button type="button" disabled={locked} onClick={()=>{select([]);next([]);setEdit('');}}>선택 해제</button></div>
          {one&&<p>{one.summary}</p>}
          <div className="pc-buttons">
            {one&&<>
              {one.format==='pdf'&&<button type="button" disabled={locked} onClick={()=>review('open',{viewer:'browser'})}>미리보기</button>}
              {one.format==='xlsx'&&home.tools.includes('excel')&&<button type="button" disabled={locked} onClick={()=>review('open',{viewer:'verify'})}>Excel 원장 대조</button>}
              <button type="button" disabled={locked} onClick={()=>review('open',{viewer:'office'})}>{one.format==='xlsx'?'Excel':'Edge'}에서 열기</button>
              <button type="button" disabled={locked} onClick={()=>void receive(one)}><Download size={15}/>파일 받기</button>
              <button type="button" disabled={locked} onClick={()=>toggle('copy')}>복사</button>
              <button type="button" disabled={locked} onClick={()=>toggle('move')}>이동</button>
              <button type="button" disabled={locked} onClick={()=>toggle('rename')}>이름 변경</button>
            </>}
            <button type="button" disabled={locked} onClick={()=>review('send',{targets:['kakao']})}>카카오톡 검토</button>
            <button type="button" disabled={locked} onClick={()=>review('send',{targets:['email']})}>이메일 검토</button>
          </div>
        </div>}
        {edit&&<div className="pc-buttons pc-edit">
          <label>{edit==='rename'?'새 이름 (확장자 제외)':edit==='folder'?'새 폴더명':'대상 폴더'}
            <input aria-label="작업 이름" list={edit==='move'||edit==='copy'?'pc-dirs':undefined} value={name} maxLength={40} disabled={locked} onChange={e=>setName(e.target.value)}/></label>
          <datalist id="pc-dirs">{home.folders.map(f=><option key={f} value={f}/>)}</datalist>
          <button type="button" className="pc-primary" disabled={locked||!name.trim()} onClick={()=>review(edit,{name})}>적용 전 확인</button>
          <button type="button" disabled={locked} onClick={()=>setEdit('')}>닫기</button>
        </div>}
        <div className="pc-tools">
          <button type="button" disabled={locked} onClick={()=>review('open',{viewer:'explorer',name:folder||one?.folder||'정산'})}>탐색기에서 폴더 열기</button>
          {home.tools.includes('aside')&&<button type="button" disabled={locked} onClick={()=>review('open',{viewer:'aside'})}>Aside에서 ERP 열기</button>}
        </div>
        <PCFolderTools file={one} locked={locked}/>
        </>}</>}
      </section>
    </div>
    {preview&&<section className="pc-preview" ref={viewer} aria-label="저장한 PDF"><button type="button" onClick={()=>setPreview('')}><X size={16}/>미리보기 닫기</button>
      <iframe title="PDF 미리보기" src={preview}/></section>}
  </section>;
}
