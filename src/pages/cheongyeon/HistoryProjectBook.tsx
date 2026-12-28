import { ProjectPicture } from './ProjectPicture';
import React from 'react';
import { BookOpen, ChevronLeft, ChevronRight, List, Maximize2, X } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import { photoPath, type HistoryProject } from './historyProjectData';
import { ProjectDetails, projectFacts } from './HistoryProjects';
import { usePhotoSwipe } from './usePhotoSwipe';
import './HistoryProjectBook.css';

interface BookProps {
    projects: HistoryProject[];
    dark: boolean;
    onClose: () => void;
}

function Spread({ project, onZoom }: { project: HistoryProject; onZoom?: (photo: number) => void }) {
    const photo = (index: number) => (
        <button type="button" className="cy-book-picture" disabled={!onZoom} onClick={() => onZoom?.(index)}
            aria-label={`${project.name} 사진 ${index + 1} 크게 보기`}>
            <ProjectPicture src={project.photos[index] && photoPath(project.photos[index])} alt="" draggable={false} />
            <Maximize2 size={16} aria-hidden />
        </button>
    );
    return (
        <article className={`cy-book-spread ${onZoom ? 'is-current' : 'is-previous'}`} aria-hidden={!onZoom}>
            <div className="cy-book-art">
                <div className="cy-book-imprint">청연ENG <span /> 공사실적</div>
                {photo(0)}
            </div>
            <div className="cy-book-text">
                <div className="cy-book-heading">
                    <div>
                        <span>{project.startYear}</span>
                        <h2>{project.name}</h2>
                    </div>
                    {project.photos.length > 1 && photo(1)}
                </div>
                <dl>{projectFacts(project).map(([label, value]) =>
                    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            </div>
        </article>
    );
}

export default function HistoryProjectBook({ projects, dark, onClose }: BookProps) {
    const reduced = useReducedMotion();
    const [zoom, setZoom] = React.useState<number | null>(null);
    const [{ index, previous }, setPage] = React.useState({ index: 0, previous: -1 });
    const project = projects[index];
    const last = projects.length - 1;

    const go = (next: number) => {
        if (next === index || next < 0 || next > last) return;
        setPage({ index: next, previous: reduced ? -1 : index });
    };
    const swipe = usePhotoSwipe<HTMLDivElement>(step => go(index + step));

    return (
        <>
            <section tabIndex={-1} className="cy-book" data-dark={dark} aria-label="공사실적집"
                onKeyDown={event => {
                    if (event.target instanceof HTMLSelectElement || event.altKey || event.ctrlKey || event.metaKey) return;
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        onClose();
                        return;
                    }
                    const destinations: Record<string, number> = {
                        ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last,
                    };
                    if (Object.hasOwn(destinations, event.key)) {
                        event.preventDefault();
                        go(destinations[event.key]);
                    }
                }}>
                <div className="cy-book-bar">
                    <h3><BookOpen size={21} /> 공사실적집</h3>
                    <button type="button" className="cy-book-close" aria-label="책 닫기" onClick={onClose}><X /></button>
                    <label className="cy-book-index">
                        <List size={17} /> 목차
                        <select aria-label="공사실적 목차" value={index} onChange={e => go(Number(e.target.value))}>
                            {projects.map((item, page) => <option key={item.id} value={page}>
                                {item.startYear} · {item.name}
                            </option>)}
                        </select>
                    </label>
                </div>
                <div className="cy-book-viewport">
                    <div className="cy-book-binding" {...swipe}>
                        <div className="cy-book-pages" key={index} data-turn={previous < 0 ? 'none' : previous < index ? 'next' : 'back'}
                            onAnimationEnd={event => {
                                if (event.animationName === 'cy-book-retire') setPage({ index, previous: -1 });
                            }}>
                            {previous >= 0 && <Spread key="outgoing" project={projects[previous]} />}
                            <Spread key="current" project={project} onZoom={setZoom} />
                        </div>
                    </div>
                </div>
                <nav className="cy-book-nav" aria-label="책장 넘기기">
                    <button type="button" aria-label="이전 페이지" disabled={index === 0} onClick={() => go(index - 1)}>
                        <ChevronLeft /> 이전
                    </button>
                    <div role="status" aria-atomic="true">
                        <span className="sr-only">{project.name} </span>{index + 1} <span>/</span> {projects.length}
                    </div>
                    <button type="button" aria-label="다음 페이지" disabled={index === last} onClick={() => go(index + 1)}>
                        다음 <ChevronRight />
                    </button>
                </nav>
            </section>
            {zoom !== null && <ProjectDetails project={project} group={[project]} initialPhoto={zoom} dark={dark} onClose={() => setZoom(null)} />}
        </>
    );
}
