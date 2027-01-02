import React,{useEffect,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {ArrowUpRight,CircleCheck,LocateFixed,RefreshCw} from 'lucide-react';
import {inspectScreen} from './screenInspection';
import {canInvoke,controlsFor,currentMenu,hasLookup,MenuPick,sameControl,SourceControl,sourceURL,verifyMenu} from './menuCommands';
import {findAnchors,landmarks,MenuAnchor} from './menuLandmarks';
import {ScreenContext} from './menuWork';
import {sourceMap,verbs} from './menuSourceMap';
import {describeError,hubRequest} from './workHubModel';

// The URL fragment chooses only a view. No effect, message, URL or model
// response ever triggers a click. A human selects a visible first-party tool.
export function SourceActions({pick,screen,canInspect}:{pick:MenuPick;screen?:ScreenContext;canInspect:boolean}){
  const {path,mode}=pick;
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
  const [message,setMessage]=useState('');
  const [overview,setOverview]=useState<string[]>([]);
  const [refresh,setRefresh]=useState(0);
  const [rows,setRows]=useState<SourceControl[]>([]);
  const [anchors,setAnchors]=useState<MenuAnchor[]>([]);
  const [selected,setSelected]=useState<SourceControl>();
  const [checking,setChecking]=useState(false);
  const mounted=useRef(0);
  const here=!!screen&&currentMenu()?.path===path;
  const guide=mode==='read'&&Object.hasOwn(landmarks,path);
  const view=mode==='read'&&!hasLookup(path);
  useEffect(()=>{
    const id=++mounted.current;
    setMessage('');setOverview([]);setSelected(undefined);setRows([]);setAnchors([]);setStatus('loading');setChecking(false);
    const choice={path,mode};
    let observer:MutationObserver|undefined,timeout:number|undefined;
    void verifyMenu(choice).then(()=>{
      if(id!==mounted.current)return;
      setStatus('ready');
      if(!here)return;
      const root=document.getElementById('main-content');
      if(!root)throw new Error('원본 로딩 후 다시 확인해 주세요.');
      const scan=()=>{
        if(id!==mounted.current)return;
        if(guide)setAnchors(findAnchors(path,root));
        if(sourceMap[path]?.[mode]?.length)setRows(controlsFor(choice,root));
      };
      scan();
      observer=new MutationObserver(()=>{
        if(timeout!==undefined)return;
        timeout=window.setTimeout(()=>{timeout=undefined;scan();},240);
      });
      observer.observe(root,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden','disabled','aria-disabled']});
    }).catch(e=>{if(id===mounted.current){setMessage(describeError(e));setStatus('error');}});
    return ()=>{mounted.current++;observer?.disconnect();if(timeout!==undefined)window.clearTimeout(timeout);};
  },[path,mode,here,refresh,guide]);
  const execute=async(row?:SourceControl,returnToPage=false,anchor?:MenuAnchor)=>{
    if(checking||!here||!screen||document.hidden)return;
    const id=mounted.current;
    setChecking(true);setMessage('');setOverview([]);
    try{
      await verifyMenu(pick);
      if(id!==mounted.current||document.hidden)return;
      const root=document.getElementById('main-content');
      if(!root||currentMenu()?.path!==path)throw new Error('원본 메뉴가 바뀌었습니다.');
      if(guide&&anchor){
        if(!findAnchors(path,root).some(a=>a.target===anchor.target&&a.label===anchor.label))
          throw new Error('표시된 구역이 바뀌었습니다. 다시 찾기를 눌러주세요.');
        screen.showSource(anchor.target);return;
      }
      if(returnToPage){
        const field=Array.from(root.querySelectorAll<HTMLElement>('input:not([type=hidden]),select,textarea,[role=combobox]'))
          .find(el=>!el.matches(':disabled,[readonly]')&&!el.closest('[inert],[hidden],[aria-hidden=true]')&&
            el.getClientRects().length>0&&getComputedStyle(el).visibility==='visible');
        screen.showSource(field||root);return;
      }
      if(!row){
        if(!canInspect||!(await hubRequest<{allowed:boolean}>('screenCheck')).allowed)throw new Error('화면 점검 권한이 필요합니다.');
        if(id!==mounted.current||document.hidden||!root.isConnected)return;
        const report=inspectScreen(root,mode==='read'?'overview':'required','');
        setOverview([report.title,...report.items]);return;
      }
      if(!sameControl(pick,row,root))throw new Error('표시된 항목이 바뀌었습니다. 버튼을 다시 선택하세요.');
      if(!canInvoke(pick,row)){
        screen.showSource(row.button);return;
      }
      // Commit panel removal before handing control to the native button.
      // A single animation frame can run before React unmounts the dialog.
      flushSync(()=>screen.showSource(row.button));
      if(!document.hidden&&root===document.getElementById('main-content')&&sameControl(pick,row,root)&&
        canInvoke(pick,row)&&!document.querySelector('dialog[open], [aria-modal="true"]'))row.button.click();
    }catch(e){if(id===mounted.current){setMessage(describeError(e));setSelected(undefined);}}
    finally{if(id===mounted.current)setChecking(false);}
  };
  const change=mode==='add'||mode==='edit';
  return <section className="cy-op-source" aria-label={'원본 '+verbs[mode]}>
    {status==='loading'&&<p role="status">메뉴 권한 확인 중…</p>}
    {message&&<p role="alert">{message}</p>}
    {status==='error'&&<button onClick={()=>setRefresh(x=>x+1)} type="button">다시 확인</button>}
    {status==='ready'&&(!here?<div>
      <p>{guide?'원본을 열면 현재 표시된 구역으로 이동할 수 있습니다.':change?'원본 양식에서 대상을 확인해 직접 저장합니다.':mode==='read'?'현재 계정으로 원본을 열어 조회 조건과 실제 표시 항목을 확인합니다.':
        '원본 문서에서 대상과 범위를 선택한 뒤 사용할 수 있는 출력 기능을 확인합니다.'}</p>
      <a className="cy-op-link" target="_blank" rel="noopener noreferrer" href={sourceURL(pick)}>
        {view?'원본 화면 보기':'원본에서 '+verbs[mode]+(change?' 양식':' 기능')+' 열기'} <ArrowUpRight size={15}/></a>
    </div>:<>
      <div className="cy-op-top"><strong>{guide?'화면 안내':view?'현재 화면 확인':'이 화면의 '+verbs[mode]+' 기능'}</strong>
        <button type="button" disabled={checking} onClick={()=>setRefresh(s=>s+1)}><RefreshCw size={14}/> 다시 찾기</button></div>
      {anchors.length>0?<><p>원하는 구역으로 이동합니다. 입력하거나 실행하지 않습니다.</p>
        <div className="cy-op-buttons">{anchors.map(anchor=>
          <button key={anchor.label} type="button" disabled={checking} onClick={()=>void execute(undefined,false,anchor)}>
            <LocateFixed size={14}/>{anchor.label}</button>)}</div></>:
        rows.length>0?<div className="cy-op-buttons">{rows.map(row=>
        <button type="button" disabled={checking} key={row.label} aria-pressed={selected?.button===row.button}
          onClick={()=>{setSelected(row);setMessage('');setOverview([]);}}>
          {row.title}{!canInvoke(pick,row)&&' 위치'}</button>)}</div>:
        <p>{change?'원본에서 입력란이나 수정할 행을 선택해 주세요. 저장은 직접 진행합니다.':
          mode==='output'?'자료나 문서를 먼저 선택하세요. 지금 사용할 수 있는 출력 버튼이 없습니다.':
          '원본에 표시된 내용을 확인할 수 있습니다. 추가 조건은 원본에서 선택하세요.'}</p>}
      {selected&&<div className="cy-op-approval">
        <p>{!canInvoke(pick,selected)?'대상 선택은 원본에서 진행합니다.':
          change?'원본의 편집 화면을 엽니다. 저장되지는 않습니다.':
          mode==='output'?'현재 선택한 자료로 원본의 출력 기능을 실행합니다. 대상과 범위를 확인하세요.':'원본에 설정된 조건으로 다시 조회합니다.'}</p>
        <button type="button" className="cy-op-primary" disabled={checking} onClick={()=>void execute(selected)}>
          {canInvoke(pick,selected)?<CircleCheck size={15}/>:<LocateFixed size={15}/>}
          {selected.title} {canInvoke(pick,selected)?change?'열기':'실행':'위치로 이동'}</button>
      </div>}
      {canInspect&&mode!=='output'&&<button type="button" disabled={checking} onClick={()=>void execute()}>{change?'필수 입력 점검':'현재 화면 읽기'}</button>}
      <button type="button" className="cy-op-original" disabled={checking} onClick={()=>void execute(undefined,true)}>
        <LocateFixed size={15}/>{change?'원본에서 직접 입력':mode==='output'?'원본에서 출력 대상 선택':'원본 화면으로 돌아가기'}</button>
      {!rows.length&&!anchors.length&&<p>원본에서 선택한 뒤 상단 AI 버튼을 누르면 다시 확인할 수 있어요.</p>}
      {!!overview.length&&<ul>{overview.map((line,i)=><li key={i}>{line}</li>)}</ul>}
    </>)}
  </section>;
}
