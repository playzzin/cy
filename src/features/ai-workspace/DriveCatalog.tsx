import React,{useState} from 'react';
import {MenuLink,visibleMenus} from './menuWork';
import {sourceMap} from './menuSourceMap';
import {library,reportFor} from './reportCatalog';
import {formRoutes} from './driveState';

const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s·./_-]/g,'');
const native:string[]=[...library.flatMap(d=>'editor' in d?[...d.paths]:[]),'/support/accommodation','/support/vehicles',
  '/database/manpower-db?tab=offices','/database/manpower-db?tab=settlement-targets','/hr/incident-cases','/support/expense-claim-input'];
export function DriveCatalog({fill,busy}:{fill:(q:string)=>void;busy:boolean}){
  const [items,update]=useState<MenuLink[]>([]);
  const [filter,setFilter]=useState('');
  const results=items.filter(m=>normalize((m.group||'')+m.text).includes(normalize(filter)));
  return <details className="cy-drive-catalog" onToggle={event=>{
    if(event.currentTarget.open)update(visibleMenus().filter(m=>Object.hasOwn(sourceMap,m.path)));
  }}>
    <summary>전체 메뉴에서 찾기</summary>
    <input type="search" aria-label="조작할 메뉴 이름" placeholder="메뉴 또는 업무 분류 검색" value={filter} onChange={e=>setFilter(e.target.value)}/>
    <small role="status">{items.length}개 중 {results.length}개 · 누르면 요청란에 메뉴가 들어갑니다.</small>
    <small>조회·파일 {items.filter(m=>reportFor(m.path)).length}개 경로 · 원본 입력 연동 {items.filter(m=>native.includes(m.path)||formRoutes.some(p=>p===m.path)).length}개 경로</small>
    <ul>{results.map(link=>{
      const input=formRoutes.some(path=>path===link.path)||native.includes(link.path);
      return <li key={link.path}><button type="button" disabled={busy} onClick={e=>{
        const container=e.currentTarget.closest('details');
        if(container)container.open=false;
        fill(link.text+' 화면 열어줘');
        const field=document.getElementById('ai-workspace-question') as HTMLTextAreaElement|null;
        field?.focus();
        requestAnimationFrame(()=>field?.setSelectionRange(link.text.length,field.value.length));
      }}><span>{link.group&&<small>{link.group}</small>}{link.text}</span><b>{reportFor(link.path)?input?'조회 · 입력':'조회':input?'원본 입력':'화면 열기'}</b></button></li>;
    })}</ul>
    <small>원본 입력은 일반 등록·수정 양식에서 확인합니다. 개별 권한과 필수 선택, 원본 버튼에 따라 멈출 수 있습니다.</small>
  </details>;
}
