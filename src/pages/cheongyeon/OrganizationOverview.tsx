import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronLeft, faChevronRight, faPlay, faSitemap, faStop } from '@fortawesome/free-solid-svg-icons';
import { makeOrganizationOverview, OrganizationOverviewDiagram } from './OrganizationOverviewDiagram';
import type { OrganizationCompany } from './organizationModel';
import './OrganizationOverview.css';

const OrganizationOverviewPlayer = lazy(() => import('./OrganizationOverviewPlayer'));

export default function OrganizationOverview({ company, focus }: { company: OrganizationCompany; focus?: string }) {
    const [page, setPage] = useState<number>();
    const [playing, setPlaying] = useState(false);
    const overview = useMemo(() => makeOrganizationOverview(company, focus, page), [company, focus, page]);
    const [reduced, setReduced] = useState(() => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    useEffect(() => {
        const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        const update = () => {
            setReduced(!!media?.matches);
            if (media?.matches) setPlaying(false);
        };
        media?.addEventListener?.('change', update);
        return () => media?.removeEventListener?.('change', update);
    }, []);
    useEffect(() => { setPage(undefined); setPlaying(false); }, [focus]);
    const [size, setSize] = useState<{ width: number; height: number } | null>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const stage = stageRef.current;
        if (!playing || !stage) return;
        const measure = () => {
            const { clientWidth: width, clientHeight: height } = stage;
            if (width && height) setSize(previous => previous?.width === width && previous.height === height ? previous : { width, height });
        };
        measure();
        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', measure);
            return () => window.removeEventListener('resize', measure);
        }
        const resize = new ResizeObserver(measure);
        resize.observe(stage);
        return () => resize.disconnect();
    }, [playing]);

    const still = <OrganizationOverviewDiagram overview={overview} />;
    return <div className="cy-org-overview" aria-label="선택한 회사의 조직 개요">
        <div className="cy-org-overview-header">
            <span><FontAwesomeIcon icon={faSitemap} /> 직속 팀 {overview.directCount}개</span>
            {overview.pageCount > 1 && <div className="org-pages">
                <button type="button" aria-label="이전 직속 팀" disabled={!overview.currentPage} onClick={() => setPage(overview.currentPage - 1)}><FontAwesomeIcon icon={faChevronLeft} /></button>
                <span aria-live="polite">{overview.currentPage + 1} / {overview.pageCount}</span>
                <button type="button" aria-label="다음 직속 팀" disabled={overview.currentPage + 1 === overview.pageCount} onClick={() => setPage(overview.currentPage + 1)}><FontAwesomeIcon icon={faChevronRight} /></button>
            </div>}
            {!reduced && <button type="button" onClick={() => {
                setSize(null);
                setPlaying(value => !value);
            }} aria-pressed={playing}>
                <FontAwesomeIcon icon={playing ? faStop : faPlay} /> {playing ? '정지 화면으로' : '모션 재생'}
            </button>}
        </div>
        <div className="cy-org-overview-stage" ref={stageRef} role="group" aria-label="직속 팀 관계도">
            <span className="cy-org-sr">{overview.branches.map(branch => branch.name + ' ' + branch.members + '명').join(', ')}</span>
            {still}
            {playing && size && <ErrorBoundary fallback={<p className="cy-org-overview-error" role="status">모션을 불러오지 못했습니다.</p>}>
                <Suspense fallback={null}><OrganizationOverviewPlayer key={overview.currentPage} overview={overview} {...size} /></Suspense>
            </ErrorBoundary>}
        </div>
    </div>;
}
