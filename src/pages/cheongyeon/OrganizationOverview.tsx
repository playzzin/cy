import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlay, faSitemap, faStop } from '@fortawesome/free-solid-svg-icons';
import { makeOrganizationOverview, OrganizationOverviewDiagram } from './OrganizationOverviewDiagram';
import type { OrganizationCompany } from './organizationModel';
import './OrganizationOverview.css';

const OrganizationOverviewPlayer = lazy(() => import('./OrganizationOverviewPlayer'));
const compactOverview = '(max-width: 600px)';

export default function OrganizationOverview({ company }: { company: OrganizationCompany }) {
    const overview = useMemo(() => makeOrganizationOverview(company), [company]);
    const [playing, setPlaying] = useState(false);
    const [compact, setCompact] = useState(false);
    useEffect(() => {
        if (typeof window.matchMedia !== 'function') return;
        const query = window.matchMedia(compactOverview);
        const sync = () => setCompact(query.matches);
        sync();
        query.addEventListener?.('change', sync);
        return () => query.removeEventListener?.('change', sync);
    }, []);

    const still = <OrganizationOverviewDiagram overview={overview} />;
    return <div className="cy-org-overview" aria-label="선택한 회사의 조직 개요">
        <div className="cy-org-overview-header">
            <span><FontAwesomeIcon icon={faSitemap} /> 조직 개요</span>
            <button type="button" onClick={() => setPlaying(value => !value)} aria-pressed={playing}>
                <FontAwesomeIcon icon={playing ? faStop : faPlay} /> {playing ? '정지 화면으로' : '모션 재생'}
            </button>
        </div>
        <div className="cy-org-overview-stage">
            {playing ? <ErrorBoundary fallback={<>{still}<p className="cy-org-overview-error" role="status">모션을 불러오지 못했습니다.</p></>}>
                <Suspense fallback={still}><OrganizationOverviewPlayer overview={overview} compact={compact} /></Suspense>
            </ErrorBoundary> : still}
        </div>
    </div>;
}
