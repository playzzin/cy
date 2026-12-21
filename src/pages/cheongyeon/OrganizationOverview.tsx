import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlay, faSitemap, faStop } from '@fortawesome/free-solid-svg-icons';
import { makeOrganizationOverview, OrganizationOverviewDiagram } from './OrganizationOverviewDiagram';
import type { OrganizationCompany } from './organizationModel';
import './OrganizationOverview.css';

const OrganizationOverviewPlayer = lazy(() => import('./OrganizationOverviewPlayer'));

export default function OrganizationOverview({ company, focus }: { company: OrganizationCompany; focus?: string }) {
    const overview = useMemo(() => makeOrganizationOverview(company, focus), [company, focus]);
    const [playing, setPlaying] = useState(false);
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
            <span><FontAwesomeIcon icon={faSitemap} /> 조직 개요</span>
            <button type="button" onClick={() => {
                setSize(null);
                setPlaying(value => !value);
            }} aria-pressed={playing}>
                <FontAwesomeIcon icon={playing ? faStop : faPlay} /> {playing ? '정지 화면으로' : '모션 재생'}
            </button>
        </div>
        <div className="cy-org-overview-stage" ref={stageRef}>
            {still}
            {playing && size && <ErrorBoundary fallback={<p className="cy-org-overview-error" role="status">모션을 불러오지 못했습니다.</p>}>
                <Suspense fallback={null}><OrganizationOverviewPlayer overview={overview} {...size} /></Suspense>
            </ErrorBoundary>}
        </div>
    </div>;
}
