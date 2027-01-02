import React,{useEffect,useMemo,useState} from 'react';
import {FileDown,ListFilter,PenLine,Plus,Search} from 'lucide-react';
import type {Feature} from './AgentAccess';
import {useMenuCommands,currentMenu,matchCommand,menuNames,normalizeMenu} from './menuCommands';
import {reportFor} from './reportCatalog';
import {MenuLink,ScreenContext,visibleMenus} from './menuWork';
import {MenuMode,sourceMap,verbs} from './menuSourceMap';
import {MenuRecords} from './MenuRecords';
import {SourceActions} from './SourceActions';
import './menuAbility.css';
const ReportDesk=React.lazy(()=>import('./ReportDesk'));

const icons={read:Search,add:Plus,edit:PenLine,output:FileDown};
type Props={features:Feature[];screen?:ScreenContext;summary?:(s:string)=>void};
export function MenuAbility({link,features,screen,initial,summary}:{link:MenuLink;initial?:MenuMode}&Props){
  const {availableModes,hasSheet,modeName}=useMenuCommands(features);
  const available=availableModes(link.path);
  const [choice,setChoice]=useState<MenuMode|undefined>(initial);
  const [original,setOriginal]=useState(false);
  const mode=choice&&available.includes(choice)?choice:undefined;
  if(!available.length)return null;
  const pick=mode&&{path:link.path,mode};
  const sheet=!!mode&&hasSheet(link.path,mode);
  const native=sheet&&mode&&(!!reportFor(link.path)||sourceMap[link.path][mode]?.length);
  return <section className="cy-op" aria-label={link.text+' 업무 기능'}>
    <div className="cy-op-modes">
      {available.map(value=>{
        const Icon=icons[value];
        return <button type="button" key={value} aria-pressed={mode===value} onClick={()=>{setChoice(value);setOriginal(false);}}>
          <Icon size={16} aria-hidden/><span>{modeName(link.path,value)}</span>
          <small>{hasSheet(link.path,value)?'도우미':'원본'}</small>
        </button>;
      })}
    </div>
    {!mode&&<p>{choice?'이 메뉴에 연결된 '+verbs[choice]+' 기능이 없습니다.':'실행할 기능을 고르세요. 도우미에서 처리하거나 원본 화면과 연결합니다.'}</p>}
    {mode&&!!native&&<button className="cy-op-switch" type="button" onClick={()=>setOriginal(v=>!v)}>
      {original?'도우미 '+modeName(link.path,mode)+'로 돌아가기':'원본 '+verbs[mode]+' 기능 보기'}</button>}
    {pick&&(sheet&&!original?(reportFor(pick.path)?
      <React.Suspense fallback={<p role="status">원본 메뉴 확인 중…</p>}>
        <ReportDesk key={pick.path+pick.mode} path={pick.path} features={features}/>
      </React.Suspense>:<MenuRecords key={pick.mode} pick={pick} summary={summary}/>):
      <SourceActions key={pick.mode} pick={pick} screen={screen} canInspect={features.includes('screenCheck')}/>)}
  </section>;
}

// A47 never uses a model-supplied URL or field value. Resolve the original
// command locally against visible menu names and present ties to the user.
export function MenuActionReview({features,screen,summary,command,back}:Props&{command:string;back:()=>void}){
  const [list,setList]=useState(visibleMenus);
  const [selected,setSelected]=useState<string>();
  const [search,setSearch]=useState('');
  useEffect(()=>{
    const update=()=>setList(visibleMenus());
    window.addEventListener('cy-agent-menu-refresh',update);
    return ()=>window.removeEventListener('cy-agent-menu-refresh',update);
  },[]);
  const {availableModes,modeName}=useMenuCommands(features);
  const allowed=useMemo(()=>list.filter(m=>availableModes(m.path).length>0),[availableModes,list]);
  const {candidates,mode}=matchCommand(command,allowed,screen?currentMenu():undefined);
  const active=allowed.find(m=>m.path===(selected??(candidates.length===1?candidates[0].path:undefined)));
  const choices=(selected===undefined&&candidates.length>1&&!search?candidates:allowed)
    .filter(m=>menuNames(m).some(name=>name.includes(normalizeMenu(search))));
  return <section className="cy-op-review-page" aria-label="메뉴 업무 검토">
    <div className="cy-op-top"><h2>{active?.text||'원본 메뉴 선택'}</h2>
      {active&&<button type="button" onClick={()=>setSelected('')}><ListFilter size={15}/> 메뉴 변경</button>}
      <button type="button" onClick={back}>대화로 돌아가기</button></div>
    {active?<MenuAbility key={active.path} link={active} initial={mode} features={features} screen={screen} summary={summary}/>:
      <><p>현재 직책에서 사용할 메뉴를 선택하세요. 요청문에 포함한 개인 정보나 제목은 자동으로 입력하지 않습니다.</p>
        <input aria-label="실행할 메뉴 검색" placeholder="메뉴 검색" type="search" value={search} onChange={e=>setSearch(e.target.value)}/>
        <div className="cy-menu-grid">{choices.map(link=><button key={link.path} type="button" onClick={()=>setSelected(link.path)}>
          <small>{link.group}</small><strong>{link.text}</strong>
          <span>{availableModes(link.path).map(op=>modeName(link.path,op)).join(' · ')}</span></button>)}</div></>}
  </section>;
}
