import React from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Images, LayoutGrid, Maximize2, Minimize2, Search, X } from 'lucide-react';
import {
    findProjects, historyProjects, periodLabel, photoPath, projectYears, projectsInYear, type HistoryProject,
} from './historyProjectData';
import './HistoryProjects.css';

type OpenProject = { onOpen: (project: HistoryProject) => void };

export function ProjectSpotlight({ onOpen }: OpenProject) {
    const [index, setIndex] = React.useState(() => Math.max(0, historyProjects.findIndex(site => site.id === 7)));
    const project = historyProjects[index];
    const move = (step: number) => setIndex(current => (current + step + historyProjects.length) % historyProjects.length);
    return (
        <div className="cy-history-spotlight" aria-label="대표 현장 사진" role="group">
            <button type="button" className="cy-history-cover" onClick={() => onOpen(project)} aria-label={`${project.name} 상세 보기`}>
                <img src={photoPath(project.photos[0])} alt="" decoding="async" />
                <span className="cy-history-cover-link"><ArrowUpRight size={19} /></span>
                <span className="cy-history-cover-label" aria-live="polite">
                    <small>{periodLabel(project)}</small>
                    <strong>{project.name}</strong>
                </span>
            </button>
            <div className="cy-history-spotlight-nav">
                <button type="button" aria-label="이전 현장" onClick={() => move(-1)}><ChevronLeft /></button>
                <button type="button" aria-label="다음 현장" onClick={() => move(1)}><ChevronRight /></button>
            </div>
        </div>
    );
}

function SiteCard({ project, onOpen }: OpenProject & { project: HistoryProject }) {
    return (
        <button type="button" className="cy-history-site" onClick={() => onOpen(project)}
            aria-label={`${project.name} 공사 실적 상세 보기`}>
            <span className="cy-history-frame">
                <img src={photoPath(project.photos[0])} loading="lazy" decoding="async" alt="" />
                {project.status && <span className="cy-history-status">{project.status}</span>}
                <span className="cy-history-count"><Images size={13} />{project.photos.length}</span>
            </span>
            <span className="cy-history-name">{project.name}<ArrowUpRight size={16} aria-hidden="true" /></span>
            <span className="cy-history-dates">{periodLabel(project)}</span>
        </button>
    );
}

export function YearProjects({ year, onOpen, onYear }: OpenProject & { year: number; onYear: (year: number) => void }) {
    const active = projectsInYear(year);
    const starts = active.filter(project => project.startYear === year);
    if (!active.length) return null;
    return (
        <section className="cy-history-year" aria-label={`${year}년 공사 실적`}>
            <div className="cy-history-year-heading">
                <h3>{starts.length ? `착공 현장 ${starts.length}곳` : '공사 기간에 포함된 현장'}</h3>
                <button type="button" onClick={() => onYear(year)}>
                    {year}년 전체 {active.length}곳 <ArrowUpRight size={15} />
                </button>
            </div>
            {starts.length ? (
                <div className="cy-history-sites">
                    {starts.map(project => <SiteCard key={project.id} project={project} onOpen={onOpen} />)}
                </div>
            ) : (
                <button type="button" className="cy-history-continuing" onClick={() => onYear(year)}
                    aria-label={`${year}년 공사 현장 ${active.length}곳 보기`}>
                    {active.slice(0, 3).map(project =>
                        <img key={project.id} src={photoPath(project.photos[0])} alt={project.name} loading="lazy" />)}
                </button>
            )}
        </section>
    );
}

interface BrowserProps extends OpenProject {
    year: number | null;
    query: string;
    isBrowsing: boolean;
    onYear: (year: number | null) => void;
    onSearch: (query: string) => void;
    onToggle: () => void;
}

export function ProjectBrowser({ year, query, isBrowsing, onYear, onSearch, onToggle, onOpen }: BrowserProps) {
    const matches = isBrowsing ? findProjects(year, query) : [];
    return (
        <section className="cy-history-browser" aria-label="공사 실적 찾기">
            <div className="cy-history-toolbar">
                <div>
                    <h2>{isBrowsing ? `${year ? year + '년' : '전체'} 공사 실적` : '연도별 연혁'}</h2>
                    <p>{isBrowsing ? '선택한 기간과 겹치는 공사를 표시합니다. 예정 기간도 포함됩니다.' : '착공 연도순으로 정리했습니다. 현장을 누르면 사진과 상세 내역을 볼 수 있습니다.'}</p>
                </div>
                <div className="cy-history-controls">
                    <label>
                        <Search size={17} aria-hidden="true" />
                        <input type="search" aria-label="공사 실적 검색" placeholder="현장명, 지역, 시공사, 협력사"
                            value={query} onChange={e => onSearch(e.target.value)} />
                    </label>
                    <select aria-label="공사 기간 연도" value={year ?? ''} onChange={e => onYear(Number(e.target.value) || null)}>
                        <option value="">전체 기간</option>
                        {projectYears.map(y => <option key={y} value={y}>{y}년 · {projectsInYear(y).length}곳</option>)}
                    </select>
                    <button type="button" onClick={onToggle}>
                        {isBrowsing ? <><X size={16} />전체 연혁</> : <><LayoutGrid size={16} />실적 모아보기</>}
                    </button>
                </div>
            </div>
            {isBrowsing && (
                <>
                    <div className="cy-history-matches" role="status">
                        <ArrowDownRight size={18} /> {matches.length ? `공사 현장 ${matches.length}곳` : '조건에 맞는 현장이 없습니다. 연도나 검색어를 바꿔 보세요.'}
                    </div>
                    <div className="cy-history-grid">
                        {matches.map(project => <SiteCard key={project.id} project={project} onOpen={onOpen} />)}
                    </div>
                </>
            )}
        </section>
    );
}

export function ProjectDetails({ project, dark, onClose }: { project: HistoryProject; dark: boolean; onClose: () => void }) {
    const dialog = React.useRef<HTMLDialogElement>(null);
    const [photo, setPhoto] = React.useState(0);
    const [expanded, setExpanded] = React.useState(false);
    const startTouch = React.useRef<React.Touch | null>(null);
    const photoUrl = photoPath(project.photos[photo]);
    const changePhoto = (step: number) => setPhoto(current => (current + project.photos.length + step) % project.photos.length);
    const period = project.period.replace('00월', '(월 미상)');
    const fields = [
        ['공사기간', period], ['위치', project.location], ['시공사', project.contractor],
        ['협력사', project.partner], ['단지규모', project.scale],
    ];

    React.useEffect(() => {
        const element = dialog.current!;
        const previous = document.activeElement;
        element.showModal();
        return () => {
            element.close();
            if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
        };
    }, []);

    return createPortal(
        <dialog ref={dialog} className={`cy-history-dialog${expanded ? ' is-expanded' : ''}`} data-dark={dark}
            aria-labelledby="cy-site-title"
            onCancel={event => {
                event.preventDefault();
                if (expanded) setExpanded(false);
                else onClose();
            }}
            onClick={event => { if (event.target === event.currentTarget) onClose(); }}
            onKeyDown={event => {
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                    event.preventDefault();
                    changePhoto(event.key === 'ArrowLeft' ? -1 : 1);
                }
            }}>
            <div className="cy-history-dialog-body">
                <header>
                    <span><Images size={17} /> 공사 실적</span>
                    <a href={photoUrl} target="_blank" rel="noopener noreferrer">
                        원본 열기 <ArrowUpRight size={16} aria-hidden />
                    </a>
                    <button type="button" aria-label="상세 닫기" onClick={onClose}><X size={21} /></button>
                </header>
                <div className="cy-history-detail">
                    <div className="cy-history-viewer">
                        <div className="cy-history-photo"
                            onTouchStart={e => { startTouch.current = e.touches.length === 1 ? e.touches[0] : null; }}
                            onTouchCancel={() => { startTouch.current = null; }}
                            onTouchEnd={e => {
                                const start = startTouch.current;
                                startTouch.current = null;
                                if (!start || !e.changedTouches.length) return;
                                const dx = e.changedTouches[0].clientX - start.clientX;
                                const dy = e.changedTouches[0].clientY - start.clientY;
                                if (Math.abs(dx) > Math.max(55, Math.abs(dy))) changePhoto(dx < 0 ? 1 : -1);
                            }}>
                            <img key={photo} src={photoUrl} alt={`${project.name} 사진 ${photo + 1}`} />
                            <button type="button" className="cy-history-prev" aria-label="이전 사진" onClick={() => changePhoto(-1)}><ChevronLeft /></button>
                            <button type="button" className="cy-history-next" aria-label="다음 사진" onClick={() => changePhoto(1)}><ChevronRight /></button>
                            <button type="button" className="cy-history-expand" aria-label={expanded ? '사진 축소' : '사진 확대'}
                                onClick={() => setExpanded(value => !value)}>
                                {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                            </button>
                            <span aria-live="polite">{photo + 1} / {project.photos.length}</span>
                        </div>
                        <div className="cy-history-thumbnails">
                            {project.photos.map((file, index) => (
                                <button key={file} type="button" aria-pressed={photo === index} aria-label={`사진 ${index + 1} 보기`}
                                    onClick={() => setPhoto(index)}>
                                    <img src={photoPath(file)} alt="" />
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="cy-history-facts">
                        <h2 id="cy-site-title">{project.name}</h2>
                        <dl>{fields.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
                    </div>
                </div>
            </div>
        </dialog>,
        document.body,
    );
}
