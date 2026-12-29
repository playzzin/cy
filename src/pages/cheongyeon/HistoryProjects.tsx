import { ProjectPicture } from './ProjectPicture';
import React from 'react';
import { createPortal } from 'react-dom';
import { useInView, useReducedMotion } from 'framer-motion';
import { ArrowDown, ArrowUpRight, BookOpen, ChevronLeft, ChevronRight, Images, LayoutGrid, Maximize2, Minimize2, Pause, Play, Search, X } from 'lucide-react';
import {
    findProjects, historyProjects, periodLabel, photoPath, projectsInYear, type HistoryProject,
} from './historyProjectData';
import { usePhotoSwipe } from './usePhotoSwipe';
import './HistoryProjects.css';
import { useProjects, useMotionPlan } from './showcase/content';
import { ProjectSteps } from './showcase/Atlas';

type OpenProject = { onOpen: (project: HistoryProject, group?: HistoryProject[]) => void };

interface SpotlightProps extends OpenProject {
    onExplore: () => void;
    paused: boolean;
    portfolio?: boolean;
}

const featured = historyProjects.find(project => project.id === 7) ?? historyProjects[0];

export function ProjectSpotlight({ onOpen, onExplore, paused, portfolio }: SpotlightProps) {
    const plan=useMotionPlan(portfolio?'projects':'history');
    const {ordered:historyProjects,featured:highlights,projects}=useProjects();
    const interval = (portfolio ? 7500 : 4000)/plan.speed;
    const container = React.useRef<HTMLElement>(null);
    const inView = useInView(container, { amount: 0.35 });
    const reduced = useReducedMotion();
    const [slide, setSlide] = React.useState({ current: featured, previous: featured });
    const [automatic, setAutomatic] = React.useState(!reduced);
    React.useEffect(()=>{
        const cover=highlights!==projects ? highlights[0] : projects.find(p=>p.id===featured.id)!;
        setSlide({current:cover,previous:cover});
    },[highlights,projects]);
    React.useEffect(()=>{ if(!plan.auto) setAutomatic(false); },[plan.auto]);
    const [hovering, setHovering] = React.useState(false);
    const playing = automatic && inView && !paused && !hovering;
    const project = slide.current;

    const move = React.useCallback((step: number, manual = true) => {
        if (manual) setAutomatic(false);
        setSlide(({ current }) => ({
            current: historyProjects[(historyProjects.indexOf(current) + step + historyProjects.length) % historyProjects.length],
            previous: current,
        }));
    }, [historyProjects]);
    const swipe = usePhotoSwipe<HTMLButtonElement>(move);

    React.useEffect(() => {
        if (!playing) return;
        const timer = window.setTimeout(() => move(1, false), interval);
        return () => window.clearTimeout(timer);
    }, [playing, project, move, interval]);

    return (
        <header className="cy-history-spotlight" ref={container} onKeyDown={event => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();
                move(event.key === 'ArrowLeft' ? -1 : 1);
            }
        }}>
            <div className="cy-history-intro">
                    <h1><small>청연ENG</small> {portfolio ? '프로젝트' : <span>시공실적</span>}</h1>
                    <button type="button" onClick={onExplore} aria-label={portfolio ? '프로젝트 둘러보기' : '시공실적 둘러보기'}>
                        <span>{portfolio ? '현장' : '시공실적'} <span>둘러</span>보기</span> <ArrowDown size={16} />
                </button>
            </div>
            <button type="button" className="cy-history-cover" onClick={() => onOpen(project)}
                onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}
                onFocus={() => setAutomatic(false)} {...swipe} aria-label={`${project.name} 상세 보기`}>
                <span className="cy-history-scenery" style={{ backgroundImage: slide.previous.photos[0] ? `url(${photoPath(slide.previous.photos[0])})` : undefined }}>
                    <ProjectPicture key={project.id} src={project.photos[0] && photoPath(project.photos[0])} alt="" decoding="async" />
                </span>
                <span className="cy-history-cover-link"><ArrowUpRight size={19} /></span>
                <span className="cy-history-cover-label" key={project.id} aria-live={automatic ? 'off' : 'polite'}>
                    <small>{periodLabel(project)}</small>
                    <strong>{project.name}</strong>
                </span>
            </button>
            <div className="cy-history-spotlight-nav">
                <button type="button" aria-label="이전 현장" onClick={() => move(-1)}><ChevronLeft size={21} /></button>
                <button type="button" aria-label={automatic ? '사진 자동 재생 멈춤' : '사진 자동 재생 시작'}
                    onClick={() => setAutomatic(value => !value)}>
                    {automatic ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
                </button>
                <button type="button" aria-label="다음 현장" onClick={() => move(1)}><ChevronRight size={21} /></button>
            </div>
            {playing && <div key={project.id} className="cy-history-timer" style={{ animationDuration: `${interval}ms` }} />}
        </header>
    );
}

function SiteCard({ project, onOpen }: OpenProject & { project: HistoryProject }) {
    return (
        <button type="button" className="cy-history-site" onClick={() => onOpen(project)}
            aria-label={`${project.name} 시공실적 상세 보기`}>
            <span className="cy-history-frame">
                <span className="cy-history-preview">
                    <ProjectPicture src={project.photos[0] && photoPath(project.photos[0])} loading="lazy" decoding="async" alt="" />
                </span>
                <span className="cy-history-hint">상세 보기 <ArrowUpRight size={15} /></span>
                {project.status && <span className="cy-history-status">{project.status}</span>}
                <span className="cy-history-count"><Images size={13} />{project.photos.length}</span>
            </span>
            <span className="cy-history-name">{project.name}<ArrowUpRight size={16} aria-hidden="true" /></span>
            <span className="cy-history-dates">{periodLabel(project)}</span>
        </button>
    );
}

export function YearProjects({ year, onOpen, onYear }: OpenProject & { year: number; onYear: (year: number) => void }) {
    const {projects}=useProjects();
    const active = projectsInYear(year,projects);
    const starts = active.filter(project => project.startYear === year);
    if (!active.length) return null;
    return (
        <section className="cy-history-year" aria-label={`${year}년 시공실적`}>
            <div className="cy-history-year-heading">
                <h3>{starts.length ? '주요 시공실적' : '계속 공사'}</h3>
                <button type="button" onClick={() => onYear(year)}>
                    {year}년 실적 전체보기 <ArrowUpRight size={15} />
                </button>
            </div>
            {starts.length ? (
                <div className="cy-history-sites">
                    {starts.map(project => <SiteCard key={project.id} project={project} onOpen={onOpen} />)}
                </div>
            ) : (
                <button type="button" className="cy-history-continuing" onClick={() => onYear(year)}
                    aria-label={`${year}년 공사 현장 보기`}>
                    {active.slice(0, 3).map(project =>
                        <ProjectPicture key={project.id} src={project.photos[0] && photoPath(project.photos[0])} alt={project.name} loading="lazy" />)}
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
    onRead: () => void;
    renderBook?: (projects: HistoryProject[]) => React.ReactNode;
    portfolio?: boolean;
}

export function ProjectBrowser({ year, query, isBrowsing, onYear, onSearch, onToggle, onOpen, onRead, renderBook, portfolio }: BrowserProps) {
    const {projects,ordered}=useProjects();
    const matches = isBrowsing ? findProjects(year, query, portfolio ? ordered : projects) : projects;
    const first=Math.min(...projects.map(p=>p.startYear));
    const last=Math.max(...projects.map(p=>p.endYear));
    return (
        <section className="cy-history-browser" aria-label="시공실적 찾기">
            <div className="cy-history-toolbar">
                <div>
                    <div className="cy-history-title">
                        <h2>{isBrowsing ? `${year ? year + '년' : '전체'} 시공실적` : '연도별 시공실적'}</h2>
                        <button type="button" onClick={onRead} disabled={!matches.length && !renderBook} aria-expanded={Boolean(renderBook)}>
                            <BookOpen size={17} /> {renderBook ? '책 접기' : '책으로 보기'}
                        </button>
                    </div>
                    <p>{renderBook ? '책장을 좌우로 넘기거나 목차에서 현장을 선택하세요.' : isBrowsing ? '선택한 연도에 걸친 공사와 예정 기간을 포함합니다.' : '착공 연도순으로 정리했습니다. 사진을 눌러 현장 정보를 확인하세요.'}</p>
                </div>
                <div className="cy-history-controls">
                    <label>
                        <Search size={17} aria-hidden="true" />
                        <input type="search" aria-label="시공실적 검색" placeholder="현장명, 지역, 시공사, 협력사"
                            value={query} onChange={e => onSearch(e.target.value)} />
                    </label>
                    <select aria-label="공사 기간 연도" value={year ?? ''} onChange={e => onYear(Number(e.target.value) || null)}>
                        <option value="">전체 기간</option>
                        {Array.from({length:last-first+1},(_,i)=>first+i).map(y => <option key={y} value={y}>{y}년</option>)}
                    </select>
                    <button type="button" onClick={onToggle}>
                        {isBrowsing ? <><X size={16} />{portfolio ? '검색 초기화' : '전체 시공실적'}</> : <><LayoutGrid size={16} />실적 모아보기</>}
                    </button>
                </div>
            </div>
            {!matches.length ? (
                <p className="cy-history-matches" role="status">조건에 맞는 현장이 없습니다. 연도나 검색어를 바꿔 보세요.</p>
            ) : renderBook ? renderBook(matches) : isBrowsing && (
                <div className="cy-history-grid">
                    {matches.map(project => <SiteCard key={project.id} project={project} onOpen={item => onOpen(item, matches)} />)}
                </div>
            )}
        </section>
    );
}

interface ProjectDetailsProps {
    project: HistoryProject;
    group?: HistoryProject[];
    initialPhoto?: number;
    dark: boolean;
    onClose: () => void;
}

export function useHistoryDialog() {
    const dialog = React.useRef<HTMLDialogElement>(null);
    React.useEffect(() => {
        const element = dialog.current!;
        const previous = document.activeElement;
        element.showModal();
        return () => {
            element.close();
            if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
        };
    }, []);
    return dialog;
}

export function projectFacts(project: HistoryProject) {
    return [
        ['공사기간', project.period.replace('00월', '(월 미상)')], ['위치', project.location],
        ['시공사', project.contractor], ['협력사', project.partner], ['단지규모', project.scale],
    ];
}

export function ProjectDetails({ project: initial, group = historyProjects, initialPhoto = 0, dark, onClose }: ProjectDetailsProps) {
    const dialog = useHistoryDialog();
    const [photo, setPhoto] = React.useState(initial.photos[initialPhoto] ? initialPhoto : 0);
    const [expanded, setExpanded] = React.useState(false);
    const [project, setProject] = React.useState(initial);
    const changeProject = (step: number) => {
        setProject(current => group[(group.indexOf(current) + group.length + step) % group.length]);
        setPhoto(0);
        if (dialog.current) dialog.current.scrollTop = 0;
    };
    const [missing, setMissing] = React.useState<string[]>([]);
    const photoUrl = project.photos[photo] && photoPath(project.photos[photo]);
    const available = photoUrl && !missing.includes(photoUrl);
    const changePhoto = (step: number) => project.photos.length && setPhoto(current => (current + project.photos.length + step) % project.photos.length);
    const swipe = usePhotoSwipe<HTMLDivElement>(changePhoto);
    const fields = projectFacts(project);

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
                    <span><Images size={17} /> 시공실적</span>
                    {available && <a href={photoUrl} target="_blank" rel="noopener noreferrer">
                        원본 열기 <ArrowUpRight size={16} aria-hidden />
                    </a>}
                    <button type="button" aria-label="상세 닫기" onClick={onClose}><X size={21} /></button>
                </header>
                <div className="cy-history-detail">
                    <div className="cy-history-viewer">
                        <div className="cy-history-photo" {...swipe}>
                            <ProjectPicture key={photoUrl} onMissing={() => setMissing(list => [...list, photoUrl])} src={photoUrl} alt={`${project.name} 사진 ${photo + 1}`} />
                            <button type="button" className="cy-history-prev" aria-label="이전 사진" onClick={() => changePhoto(-1)}><ChevronLeft /></button>
                            <button type="button" className="cy-history-next" aria-label="다음 사진" onClick={() => changePhoto(1)}><ChevronRight /></button>
                            <button type="button" className="cy-history-expand" aria-label={expanded ? '사진 축소' : '사진 확대'}
                                onClick={() => setExpanded(value => !value)}>
                                {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                            </button>
                            {project.photos.length > 0 && <span aria-live="polite">{photo + 1} / {project.photos.length}</span>}
                        </div>
                        <div className="cy-history-thumbnails">
                            {project.photos.map((file, index) => (
                                <button key={file} type="button" aria-pressed={photo === index} aria-label={`사진 ${index + 1} 보기`}
                                    onClick={() => setPhoto(index)}>
                                    <ProjectPicture src={photoPath(file)} alt="" />
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="cy-history-facts" key={project.id}>
                        <h2 aria-live="polite" id="cy-site-title">{project.name}</h2>
                        <dl>{fields.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
                        <ProjectSteps project={project}/>
                    </div>
                </div>
                {group.length > 1 && !expanded && <nav className="cy-history-jump" aria-label="다른 현장 보기">
                    <button type="button" onClick={() => changeProject(-1)}><ChevronLeft size={17} /> 이전 현장</button>
                    <button type="button" onClick={() => changeProject(1)}>다음 현장 <ChevronRight size={17} /></button>
                </nav>}
            </div>
        </dialog>,
        document.body,
    );
}
