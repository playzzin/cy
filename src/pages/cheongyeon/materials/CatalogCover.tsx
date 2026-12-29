import React, { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Download, Search, X } from 'lucide-react';
import { figure, pdfUrl } from './catalog';
import { catalogLink } from './catalogSelection';
import { MaterialViewer } from './MaterialViewer';

export default function CatalogCover({query, onQuery}: {query:string; onQuery:(value:string)=>void}) {
    const search = useRef<HTMLInputElement>(null);
    const navigate = useNavigate();
    const searching = !!query.trim();
    return <header className="mc-cover" data-searching={searching}>
        <div className="mc-headline">
            <span className="mc-eyebrow">청연ENG　/　자재소개</span>
            <h1>가설자재 <em>카탈로그</em></h1>
            <div className="mc-finder">
                <Search aria-hidden="true" />
                <input type="search" ref={search} aria-label="품목·모델·규격 검색" value={query}
                    placeholder="품목, 모델명, 규격 검색" onChange={event=>onQuery(event.target.value)}
                    onKeyDown={event=>{ if (event.key === 'Escape') onQuery(''); }} />
                {query && <button type="button" aria-label="검색어 지우기" onClick={()=>{onQuery('');search.current?.focus();}}><X /></button>}
            </div>
            <div className="mc-samples">
                {['H-18','500 × 1817','잭 베이스'].map(sample=><button type="button" key={sample} onClick={()=>onQuery(sample)}>{sample}</button>)}
            </div>
            {!searching && <nav aria-label="주요 자재">
                <Link to={catalogLink(9)}>시스템비계<ArrowUpRight /></Link>
                <Link to={catalogLink(5)}>시스템동바리<ArrowUpRight /></Link>
                <Link to={catalogLink(3)}>대표 자재 비교<ArrowUpRight /></Link>
                <a href={pdfUrl} download="청연ENG_가설자재_카탈로그.pdf"><Download /> 원본 PDF</a>
            </nav>}
        </div>
        {!searching && <div className="mc-blueprint">
            <svg viewBox="0 0 480 400" fill="none" aria-hidden="true">
                <circle cx="240" cy="200" r="165" strokeDasharray="1 8" strokeWidth="7" />
                <circle cx="240" cy="200" r="145" pathLength="1" strokeDasharray="1" />
                <path d="M0 200H480M240 0V400M20 310 462 90M60 20 410 380" strokeDasharray="4 7" />
            </svg>
            <MaterialViewer page={9} cover onPick={i=>navigate(catalogLink(9,{part:String(i+1)}))}
                fallback={<img src={figure('1-0')} alt="가설자재 결합부 예시" />} />
        </div>}
    </header>;
}
