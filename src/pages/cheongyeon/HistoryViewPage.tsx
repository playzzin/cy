import React from 'react';
import { motion, MotionConfig, useReducedMotion, useScroll } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faAward,
    faBuilding,
    faChartLine,
    faCity,
    faGlobe,
    faHelmetSafety,
    faNetworkWired,
    faRocket,
    faSeedling,
    faTrophy,
    faUsers
} from '@fortawesome/free-solid-svg-icons';
import { useSiteMode } from '../../contexts/SiteModeContext';
import { historyProjects, type HistoryProject } from './historyProjectData';
import { ProjectBrowser, ProjectDetails, ProjectSpotlight, YearProjects } from './HistoryProjects';
import { useProjects } from './showcase/content';
import { Explorer } from './showcase/Atlas';
import HistoryProjectBook from './HistoryProjectBook';

type HistoryItem = {
    year: number;
    title: string;
    summary: string;
    details: string[];
    icon: typeof faCity;
};

const HISTORY_ITEMS: HistoryItem[] = [
    {
        year: 2015,
        title: '안산 현장 착공',
        summary: '2016년 법인 설립에 앞서 안산에서 시작한 공사는 2018년까지 이어졌습니다.',
        details: historyProjects.filter(site => site.startYear === 2015).map(site => `${site.startMonth}월 · ${site.name}`),
        icon: faCity
    },
    {
        year: 2016,
        title: '법인 설립 및 기반 구축',
        summary: '청연ENG 설립과 함께 시스템 비계·동바리 시공 체계를 정비하며 사업의 첫 기반을 다졌습니다.',
        details: ['법인 출범', '핵심 시공 인력 조직 구성', '안전 및 품질 기준 초안 수립'],
        icon: faBuilding
    },
    {
        year: 2017,
        title: '초기 프로젝트 수행 기반 확장',
        summary: '중소형 현장 수행 경험을 축적하며 현장 공정과 운영 매뉴얼을 본격적으로 다듬기 시작했습니다.',
        details: ['공정 수행 범위 확대', '협력사 네트워크 확장', '현장 커뮤니케이션 프로토콜 수립'],
        icon: faCity
    },
    {
        year: 2018,
        title: '안전 중심 운영 고도화',
        summary: '시공 안전관리 체계를 강화하고 현장 리스크 대응 속도를 끌어올렸습니다.',
        details: ['안전 점검 루틴 고도화', '현장 교육 강화', '사고 예방 체크리스트 운영'],
        icon: faHelmetSafety
    },
    {
        year: 2019,
        title: '주요 프로젝트 수주 확대',
        summary: '대형 프로젝트 참여 비중이 높아지며 시공 수행 역량을 검증했습니다.',
        details: ['중대형 현장 다수 수행', '공정 안정성 개선', '납기 준수율 향상'],
        icon: faTrophy
    },
    {
        year: 2020,
        title: '현장 운영 디지털 전환 시작',
        summary: '현장 데이터 기반 관리체계를 도입해 의사결정 속도와 정확도를 높였습니다.',
        details: ['현장 데이터 수집 자동화', '보고 체계 표준화', '인력 배치 정확도 향상'],
        icon: faUsers
    },
    {
        year: 2021,
        title: '성과 지표 중심 경영 정착',
        summary: '원가·생산성·품질 지표를 통합 관리하며 운영 효율을 개선했습니다.',
        details: ['KPI 대시보드 정착', '공정 생산성 개선', '품질 기준 체계화'],
        icon: faChartLine
    },
    {
        year: 2022,
        title: '품질·신뢰 경영 강화',
        summary: '재시공 최소화와 현장 대응 고도화로 고객 신뢰도를 높였습니다.',
        details: ['품질검수 프로세스 강화', '현장 대응 리드타임 단축', '고객 만족도 향상'],
        icon: faAward
    },
    {
        year: 2023,
        title: '광역 단위 작업 네트워크 확장',
        summary: '권역별 협력 체계를 구축해 기동성과 대응 범위를 넓혔습니다.',
        details: ['권역별 협력사 체계화', '긴급 공정 대응력 강화', '자재·인력 연계 최적화'],
        icon: faNetworkWired
    },
    {
        year: 2024,
        title: '지속가능 운영 체계 정비',
        summary: '중장기 성장 기반을 위한 인재·안전·품질 밸런스를 강화했습니다.',
        details: ['인재 육성 체계 정비', '안전·품질 통합 점검', '운영 표준 고도화'],
        icon: faSeedling
    },
    {
        year: 2025,
        title: '브랜드 신뢰 자산 확장',
        summary: '퍼포먼스 고도화와 서비스 안정화를 통해 브랜드 가치를 끌어올렸습니다.',
        details: ['대외 퍼포먼스 강화', '프로세스 안정성 향상', '대내 커뮤니케이션 체계화'],
        icon: faGlobe
    },
    {
        year: 2026,
        title: '스마트 현장 운영 가속',
        summary: '데이터 기반 운영과 자동화 프로세스를 결합해 다음 도약을 준비하고 있습니다.',
        details: ['데이터 기반 운영 고도화', '자동화 워크플로 정착', '차세대 성장 전략 실행'],
        icon: faRocket
    }
];


function HistoryTimeline({ onYear, onOpen }: { onYear: (year: number) => void; onOpen: (site: HistoryProject) => void }) {
    const {projects}=useProjects();
    const items=React.useMemo(()=>{
        const additional=Array.from(new Set(projects.map(p=>p.startYear))).filter(year=>!HISTORY_ITEMS.some(item=>item.year===year));
        return [...HISTORY_ITEMS,...additional.map(year=>({year,title:'시공실적',summary:'등록된 공사 기록입니다.',details:[] as string[],icon:faBuilding}))].sort((a,b)=>a.year-b.year);
    },[projects]);
    const years=items.map(item=>item.year);
    const timeline = React.useRef<HTMLDivElement>(null);
    const rail = React.useRef<HTMLDivElement>(null);
    const [active, setActive] = React.useState(0);
    const reduced = useReducedMotion();
    const behavior = reduced ? 'instant' : 'smooth';
    const { scrollYProgress } = useScroll({ target: timeline, offset: ['start center', 'end center'] });

    React.useEffect(() => {
        const sections = Array.from(timeline.current!.querySelectorAll<HTMLElement>('[data-history-year]'));
        let frame = 0;
        const measure = () => {
            frame = 0;
            const marker = Math.max(180, window.innerHeight * 0.39);
            const last = sections[sections.length - 1].getBoundingClientRect();
            const next = sections.findIndex(section => section.getBoundingClientRect().top > marker);
            setActive(last.bottom <= window.innerHeight + 1 || next < 0 ? sections.length - 1 : Math.max(0, next - 1));
        };
        const update = () => { if (!frame) frame = window.requestAnimationFrame(measure); };
        update();
        window.addEventListener('scroll', update, { passive: true, capture: true });
        window.addEventListener('resize', update);
        return () => {
            window.cancelAnimationFrame(frame);
            window.removeEventListener('scroll', update, true);
            window.removeEventListener('resize', update);
        };
    }, [items]);

    React.useEffect(() => {
        const row = rail.current!;
        const tab = row.children[active] as HTMLElement;
        if (row.scrollWidth > row.clientWidth) {
            row.scrollTo({ left: tab.offsetLeft + (tab.offsetWidth - row.clientWidth) / 2, behavior });
        }
    }, [active, behavior]);

    const jump = (index: number) => {
        const target = timeline.current?.querySelector<HTMLElement>(`[data-history-year="${years[index]}"]`);
        target?.scrollIntoView({ block: 'start', behavior });
    };

    return (
        <>
            <nav className="cy-history-years" aria-label="시공실적 연도 이동">
                <button type="button" disabled={active === 0} onClick={() => jump(active - 1)} aria-label="이전 연도"><ChevronLeft /></button>
                <div className="cy-history-rail" ref={rail}>
                    {years.map((year, index) => (
                        <button key={year} type="button" aria-current={active === index ? 'date' : undefined}
                            aria-label={`${year}년 시공실적으로 이동`} onClick={() => jump(index)}>
                            {year}
                            {active === index && <motion.span className="cy-history-marker" layoutId="cy-history-marker"
                                transition={{ type: 'spring', stiffness: 370, damping: 34 }} />}
                        </button>
                    ))}
                </div>
                <button type="button" disabled={active === years.length - 1} onClick={() => jump(active + 1)} aria-label="다음 연도"><ChevronRight /></button>
            </nav>
            <div ref={timeline} className="cy-history-track">
                <div className="cy-history-line">
                    <motion.div style={{ scaleY: reduced ? 1 : scrollYProgress }} />
                </div>
                {items.map((item, index) => (
                    <article key={item.year} data-history-year={item.year} data-active={active === index} className="cy-history-entry">
                        <div className="cy-history-pin" aria-hidden />
                        <div className={`cy-history-pair${index % 2 ? ' cy-history-reverse' : ''}`}>
                            <motion.div className="cy-history-story" initial={reduced ? false : { opacity: 0, y: 26 }}
                                whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.06 }}
                                transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
                                <div className="cy-history-date">
                                    <span>{item.year}</span>
                                    <i aria-hidden><FontAwesomeIcon icon={item.icon} /></i>
                                </div>
                                <h2>{item.title}</h2>
                                <p>{item.summary}</p>
                                <ul>
                                    {item.details.map((detail, step) => (
                                        <motion.li key={detail} initial={reduced ? false : { x: -12, opacity: 0 }}
                                            whileInView={{ x: 0, opacity: 1 }} viewport={{ once: true }}
                                            transition={{ duration: 0.38, delay: step * 0.07 }}>
                                            {detail}
                                        </motion.li>
                                    ))}
                                </ul>
                            </motion.div>
                            <YearProjects year={item.year} onOpen={onOpen} onYear={onYear} />
                        </div>
                    </article>
                ))}
            </div>
        </>
    );
}

const CheongyeonHistoryPage: React.FC<{ portfolio?: boolean }> = ({ portfolio = false }) => {
    const { projects, ordered } = useProjects();
    const { isDarkMode } = useSiteMode();
    const reduced = useReducedMotion();
    const browserRef = React.useRef<HTMLDivElement>(null);
    const [selected, setSelected] = React.useState<{ project: HistoryProject; group?: HistoryProject[] } | null>(null);
    const [year, setYear] = React.useState<number | null>(null);
    const [query, setQuery] = React.useState('');
    const [gallery, setGallery] = React.useState(false);
    const [book, setBook] = React.useState(false);
    const browsing = portfolio || gallery || year !== null || Boolean(query.trim());
    const openProject = (project: HistoryProject, group?: HistoryProject[]) => setSelected({ project, group:group || (portfolio?ordered:projects) });

    React.useEffect(() => {
        if (!book) return;
        const reader = browserRef.current?.querySelector<HTMLElement>('.cy-book');
        reader?.focus({ preventScroll: true });
        reader?.scrollIntoView?.({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
    }, [book, reduced]);

    const closeBook = () => {
        setBook(false);
        const section = browserRef.current;
        section?.querySelector<HTMLButtonElement>('.cy-history-title button')?.focus({ preventScroll: true });
        section?.scrollIntoView?.({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
    };

    const browse = (filter: number | null, showGallery: boolean) => {
        setBook(false);
        setYear(filter);
        setQuery('');
        setGallery(showGallery);
        const section = browserRef.current;
        section?.focus({ preventScroll: true });
        section?.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
    };

    return (
        <MotionConfig reducedMotion="user">
            <div data-dark={isDarkMode} className="cy-history">
                <div className="cy-history-inner">
                    <ProjectSpotlight onOpen={openProject} onExplore={() => browse(null, false)} paused={Boolean(selected || book)} portfolio={portfolio} />
                    {!book && <Explorer projects={portfolio?ordered:projects} open={openProject} portfolio={portfolio} />}
                    <div ref={browserRef} className="cy-history-browse" tabIndex={-1}>
                        <ProjectBrowser year={year} query={query} isBrowsing={browsing} onYear={setYear} portfolio={portfolio}
                            onSearch={setQuery} onToggle={() => browse(null, !browsing)} onOpen={openProject}
                            onRead={book ? closeBook : () => setBook(true)}
                            renderBook={book ? matches => (
                                <HistoryProjectBook key={JSON.stringify([year, query])} projects={matches} dark={isDarkMode} onClose={closeBook} />
                            ) : undefined} />
                    </div>
                    {!browsing && !book && <HistoryTimeline onOpen={openProject} onYear={value => browse(value, true)} />}
                </div>
                {selected && <ProjectDetails {...selected} dark={isDarkMode} onClose={() => setSelected(null)} />}
            </div>
        </MotionConfig>
    );
};

export default CheongyeonHistoryPage;
