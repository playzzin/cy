import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { Route } from 'lucide-react';
import type { OrganizationCompany } from '../organizationModel';
import type { DirectorySite } from './outputModel';

const FlowView = lazy(() => import('./FlowView'));

export function useFlowView({
    company,
    ...info
}: {
    company?: OrganizationCompany;
    directory?: readonly DirectorySite[];
    loading: boolean;
    refresh: () => void;
    error: string;
    siteError: string;
}) {
    const [hash, setHash] = useState(window.location.hash);
    const [initialTeam, setTeam] = useState('');
    const wasOpen = useRef(false);
    const mode =
        hash === '#flow-map' ? 'workers' : hash === '#flow-sites' ? 'sites' : hash === '#flow-output' ? 'output' : null;
    useEffect(() => {
        const change = () => setHash(window.location.hash);
        window.addEventListener('hashchange', change);
        return () => window.removeEventListener('hashchange', change);
    }, []);
    useEffect(() => {
        if (!mode && wasOpen.current) {
            const origin = document.getElementById(initialTeam ? 'team-flow-link' : 'org-flow-link');
            origin?.focus({ preventScroll: true });
            origin?.scrollIntoView?.({ block: initialTeam ? 'center' : 'nearest' });
        }
        wasOpen.current = !!mode;
    }, [mode, initialTeam]);
    const close = () => {
        window.location.hash = '';
    };
    const link = (teamId = '', sites = false) => (
        <a
            className="cy-org-button"
            id={teamId ? 'team-flow-link' : 'org-flow-link'}
            href={sites ? '#flow-sites' : '#flow-map'}
            onClick={() => setTeam(teamId)}
        >
            <Route size={16} aria-hidden="true" />
            {teamId ? '이 팀 흐름 지도' : '흐름 지도'}
        </a>
    );
    const view =
        mode && company ? (
            <ErrorBoundary
                fallback={
                    <div className="cy-org cy-org-loading" role="alert">
                        <p>지도를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.</p>
                        <button type="button" className="cy-org-button" onClick={close}>
                            조직도로 돌아가기
                        </button>
                    </div>
                }
            >
                <Suspense
                    fallback={
                        <div className="cy-org cy-org-loading" role="status">
                            지역별 주소를 집계하고 있습니다.
                        </div>
                    }
                >
                    <FlowView
                        key={company.id}
                        company={company}
                        initialTeam={initialTeam}
                        mode={mode}
                        onClose={close}
                        {...info}
                    />
                </Suspense>
            </ErrorBoundary>
        ) : null;
    return { view, link };
}
