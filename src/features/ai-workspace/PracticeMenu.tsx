import React,{useRef,useState} from 'react';
import {practiceExamples,practiceGroups} from './practiceExamples';
import './practiceMenu.css';

type Props={choose:(value:string)=>void;disabled?:boolean};
const clean=(s:string)=>s.replace(/\s/g,'').toLowerCase();

export function PracticeMenu({choose,disabled}:Props){
  const [group,setGroup]=useState('');
  const [search,setSearch]=useState('');
  const details=useRef<HTMLDetailsElement>(null);
  const found=practiceExamples.filter(x=>(!group||x.category===group)&&clean(x.ask+' '+x.category).includes(clean(search)));
  return <details ref={details} className="cy-practice">
    <summary>실습 업무 찾기 <span>가상 자료</span></summary>
    <p>예시를 고르면 요청란에 들어갑니다. 실행 전에 내용을 확인하세요. 실제 발송이나 결재는 진행되지 않습니다.</p>
    <div className="cy-practice-fields">
      <select aria-label="실습 분야" value={group} onChange={e=>setGroup(e.target.value)}>
        <option value="">전체 분야</option>
        {practiceGroups.map(g=><option key={g}>{g}</option>)}
      </select>
      <input type="search" aria-label="실습 업무 검색" placeholder="공제, 출역표, 메모…" value={search} maxLength={80} onChange={e=>setSearch(e.target.value)}/>
    </div>
    <output aria-live="polite">요청 예시 {found.length}개</output>
    {found.length===0?<p>분야를 바꾸거나 검색어를 줄여 보세요.</p>:<div className="cy-practice-list" role="group" aria-label="실습 요청 예시">
      {found.map(x=><button type="button" key={x.id} disabled={disabled} onClick={()=>{
        if(details.current)details.current.open=false;
        setSearch('');setGroup('');choose(x.ask);
      }}><span>{x.category}</span>{x.ask}</button>)}
    </div>}
  </details>;
}
