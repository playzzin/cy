import React,{useEffect,useRef,useState} from 'react';
import {ArrowUpRight,ChevronDown,ClipboardCheck,Compass,Search,Table2} from 'lucide-react';
import type {Feature} from './AgentAccess';
import {canOpen,isReviewTool,Selection} from './WorkspaceTools';
import {describeError,examples,HubItem,hubRequest} from './workHubModel';
import {extentLabel,findCurrent,menuMatches,MenuLink,relatedIds,requestFor,ScreenContext,visibleMenus,workspacePath} from './menuWork';
import {isLab} from './operations';
import './menuDesk.css';

type Props={
  screen?:ScreenContext; features:Feature[]; busy:boolean; started:boolean;
  choose:(s:Selection)=>void; fill:(s:string)=>void;inspect:(command:string)=>void;
};
const summary=(item:HubItem)=>item.extent?extentLabel[item.extent]:item.mode;
const opensTool=(t:HubItem,features:Feature[])=>isReviewTool(t.feature,features)&&
  (!isLab||!['A15','A17','A44'].includes(t.id));
type Filter='all'|'approval'|'undo'|'screen';
const scopes:Record<Filter,string>={all:'모두',approval:'직접 승인',undo:'복구 가능',screen:'공통 점검만'};
export function MenuDesk({screen,features,busy,started,choose,fill,inspect}:Props){
  const [opened,setOpened]=useState(()=>screen?window.innerWidth>620&&window.innerHeight>760:
    new URLSearchParams(window.location.search).get('hub')==='menus');
  const [directory,setDirectory]=useState(!screen);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState<Filter>('all');
  const [menu,setMenu]=useState<MenuLink[]>([]);
  const [selected,setSelected]=useState('');
  const [tasks,setTasks]=useState<HubItem[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [reload,setReload]=useState(0);
  const serial=useRef(0);
  const unlocked=features.includes('screenCheck');
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>{
    if(started||busy)setOpened(false);
  },[started,busy]);
  useEffect(()=>{
    if(!opened&&!screen)return;
    const refresh=()=>setMenu(visibleMenus().filter(m=>m.path.split('?')[0]!==workspacePath));
    refresh();
    window.addEventListener('cy-agent-menu-refresh',refresh);
    return ()=>window.removeEventListener('cy-agent-menu-refresh',refresh);
  },[opened,screen]);
  useEffect(()=>{
    if(!opened)return;
    const n=++serial.current;
    setLoading(true);setError('');setTasks([]);
    void hubRequest('list').then(data=>{
      if(n!==serial.current)return;
      setTasks(data.items.filter(t=>!isLab||!['A05','A06'].includes(t.id)));
    }).catch(e=>{if(n===serial.current)setError(describeError(e));})
      .finally(()=>{if(n===serial.current)setLoading(false);});
    return ()=>{serial.current++;};
  },[opened,reload]);
  const permitted=tasks.filter(t=>canOpen(t.feature,features));
  const menuTasks=(link:MenuLink)=>relatedIds(link.path).map(id=>permitted.find(t=>t.id===id)).filter((t):t is HubItem=>!!t);
  const filtered=(task:HubItem)=>filter==='approval'?task.extent==='approve'||task.extent==='reversible':
    filter==='undo'?task.extent==='reversible':true;
  const current=screen&&findCurrent(menu,screen.path,window.location.search);
  const picked=directory?menu.find(m=>m.path===selected):current;
  const isHere=screen&&(!directory||(picked&&picked.path===current?.path));
  const matches=directory&&!picked?menu.map(link=>({link,tools:menuTasks(link)}))
    .filter(({link,tools})=>menuMatches(link,search,tools)&&(filter==='all'||(filter==='screen'?!tools.length:tools.some(filtered))))
    .sort((a,b)=>Number(menuMatches(b.link,search,[]))-Number(menuMatches(a.link,search,[]))):[];
  const recommended=picked?menuTasks(picked).filter(t=>!directory||filtered(t)):[];
  const disabled=busy||(loading&&opened);
  const selectTool=async(item:HubItem)=>{
    if(disabled||!picked)return;
    const n=++serial.current;
    setLoading(true);setError('');
    try{
      const data=await hubRequest('open',{id:item.id});
      if(n!==serial.current)return;
      if(!data.items.some(t=>t.id===item.id&&t.feature===item.feature)||!visibleMenus().some(m=>m.path===picked.path))
        throw new Error('메뉴나 업무 권한이 바뀌었습니다. 목록을 새로 확인해 주세요.');
      if(opensTool(item,features)){
        choose({id:item.id,feature:item.feature,data});
      }else {
        const text=requestFor(item.id,picked.path)||examples[item.id]||item.title;
        fill(text);
        document.getElementById('ai-workspace-question')?.focus();
      }
      setOpened(false);
    }catch(e){if(n===serial.current)setError(describeError(e));}
    finally{if(n===serial.current)setLoading(false);}
  };
  const openDirectory=()=>{setDirectory(true);setSelected('');setSearch('');setFilter('all');setExpanded(false);};
  return <section className="cy-menu-desk" aria-label="메뉴별 업무">
    <button type="button" className="cy-menu-toggle" aria-expanded={opened} disabled={disabled} onClick={()=>setOpened(!opened)}>
      <Compass size={17} aria-hidden/><strong>{screen?'이 화면에서 할 수 있는 일':'전체 메뉴 업무'}</strong>
      {screen&&current&&<span>{current.text}</span>}<ChevronDown size={16} aria-hidden/>
    </button>
    {screen&&!opened&&unlocked&&!started&&<div className="cy-screen-shortcuts">
      <button type="button" disabled={disabled} onClick={()=>inspect('이 화면 요약해줘')}>화면 요약</button>
      <button type="button" disabled={disabled} onClick={()=>inspect('이 화면 표 집계해줘')}>표 집계</button>
      <button type="button" disabled={disabled} onClick={()=>inspect('이 화면 필수 입력 점검해줘')}>필수 입력 점검</button>
    </div>}
    {opened&&<div className="cy-menu-body">
      {screen&&<div className="cy-menu-modes">
        <button type="button" disabled={disabled} aria-pressed={!directory} onClick={()=>{setDirectory(false);setExpanded(false);}}>현재 메뉴</button>
        <button type="button" disabled={disabled} aria-pressed={directory} onClick={openDirectory}>전체 메뉴 {menu.length}</button>
      </div>}
      {directory&&!picked&&<>
        <div className="cy-menu-search">
          <Search size={17} aria-hidden/><input type="search" value={search} placeholder="메뉴 또는 업무 검색" aria-label="메뉴 또는 업무 검색"
            onChange={e=>setSearch(e.target.value)} maxLength={80}/>
          <span>{matches.length}개</span>
        </div>
        <div className="cy-menu-filters" role="group" aria-label="업무 범위">
          {(Object.keys(scopes) as Filter[]).filter(key=>key!=='screen'||unlocked).map(key=>
            <button type="button" key={key} disabled={disabled} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{scopes[key]}</button>)}
        </div>
        <div className="cy-menu-grid">
          {matches.map(({link,tools})=>{
            const count=tools.filter(filtered).length;
            return <button type="button" key={link.path} disabled={disabled} onClick={()=>{setSelected(link.path);setExpanded(false);}}>
              {link.group&&<small>{link.group}</small>}
              <strong>{link.text}</strong><span>{loading?'확인 중':count?'관련 업무 '+count+'개':unlocked?'화면 점검':'원본에서 처리'}</span>
            </button>;
          })}
        </div>
        {!matches.length&&!loading&&<p>{menu.length?'일치하는 메뉴가 없습니다.':'현재 표시되는 ERP 메뉴가 없습니다.'}</p>}
      </>}
      {directory&&picked&&<button type="button" className="cy-menu-back" disabled={disabled} onClick={()=>setSelected('')}>← 메뉴 목록</button>}
      {picked&&<div className="cy-menu-heading"><strong>{picked.text}</strong>
        {!isHere&&<a href={picked.path} target="_blank" rel="noopener noreferrer">원본 화면 열기 <ArrowUpRight size={14} aria-hidden/></a>}
      </div>}
      {!!recommended.length&&<>
        <div className="cy-menu-cards">
          {(expanded?recommended:recommended.slice(0,3)).map(t=><button type="button" key={t.id} onClick={()=>void selectTool(t)}
            disabled={disabled} title={t.detail}>
            <span><strong>{t.title}</strong><small>{summary(t)}</small></span>
            <span>{opensTool(t,features)?'열기':'요청문 채우기'}</span>
          </button>)}
        </div>
        {recommended.length>3&&<button type="button" className="cy-menu-back" onClick={()=>setExpanded(!expanded)}>{expanded?'접기':'업무 '+(recommended.length-3)+'개 더 보기'}</button>}
        <p>등록·변경은 직접 확인해야 합니다. 복구 표시가 있는 업무만 원본 대조 후 되돌릴 수 있습니다.</p>
      </>}
      {isHere&&unlocked&&<div className="cy-screen-checks">
        <button type="button" disabled={disabled} onClick={()=>inspect('이 화면 요약해줘')}>화면 요약</button>
        <button type="button" disabled={disabled} onClick={()=>inspect('이 화면 표 집계해줘')}><Table2 size={15} aria-hidden/>표 집계</button>
        <button type="button" disabled={disabled} onClick={()=>inspect('이 화면 필수 입력 점검해줘')}><ClipboardCheck size={15} aria-hidden/>필수 입력 점검</button>
        <p>표와 입력칸은 이 기기에서만 점검합니다. “이 화면에서 ‘조회’ 찾아줘”로 위치도 확인할 수 있어요.</p>
      </div>}
      {picked&&!isHere&&unlocked&&<p>원본 화면의 AI 버튼에서 표 집계와 필수 입력을 점검할 수 있습니다.</p>}
      {(picked||isHere)&&!loading&&!error&&!recommended.length&&<p>전용 도구가 연결되지 않은 메뉴입니다. 변경·승인·복구는 원본 화면에서 확인해 주세요.</p>}
      {loading&&<p role="status">업무 권한을 확인하고 있습니다.</p>}
      {error&&<p role="alert">{error} <button type="button" onClick={()=>setReload(reload+1)}>새로 확인</button></p>}
    </div>}
  </section>;
}
