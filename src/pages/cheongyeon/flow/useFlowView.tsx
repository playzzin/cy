import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import AppIntroScreen from '../../../components/common/AppIntroScreen';
import { ErrorBoundary } from 'react-error-boundary';
import type { FlowMode } from './flowModel';
import { companyMapMode } from '../../../constants/publicCompanyPages';

const FlowView = lazy(() => import('./FlowView'));

const nextScene = { workers: 'sites', sites: 'delivery', delivery: 'workers' } as const;

// Automatic playback is transient. Only an explicit map link should change browser history.
function initialView(): { mode: FlowMode; automatic: boolean } {
    const explicit = companyMapMode(window.location.hash);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return { mode: explicit ?? 'workers', automatic: !explicit && !reduced };
}

export function useFlowView() {
    const [view, setView] = useState(initialView);
    const choose = useCallback((mode: FlowMode) => setView({ mode, automatic: false }), []);
    const setAutomatic = useCallback((automatic: boolean) => {
        setView(prev => prev.automatic === automatic ? prev : { ...prev, automatic });
    }, []);
    const advance = useCallback(() => {
        setView(prev => prev.automatic && prev.mode !== 'output'
            ? { ...prev, mode: nextScene[prev.mode] }
            : prev);
    }, []);
    useEffect(() => {
        const change = () => {
            const next = companyMapMode(window.location.hash);
            if (!window.location.hash) setView(initialView());
            else if (next) choose(next);
        };
        window.addEventListener('hashchange', change);
        window.addEventListener('popstate', change);
        return () => {
            window.removeEventListener('hashchange', change);
            window.removeEventListener('popstate', change);
        };
    }, [choose]);
    return { ...view, choose, setAutomatic, advance };
}

export function OrganizationFlow(props: React.ComponentProps<typeof FlowView>) {
    return (
        <ErrorBoundary
            resetKeys={[props.company.id, props.mode]}
            fallback={
                <div className="cy-org-notice is-error" role="alert">
                    지도를 불러오지 못했습니다. 아래에서 조직과 팀 정보를 확인할 수 있습니다.
                    <button type="button" onClick={() => window.location.reload()}>새로고침</button>
                </div>
            }
        >
            <Suspense fallback={<AppIntroScreen message="네트워크 지도를 준비하고 있습니다" />}>
                <FlowView key={props.company.id} {...props} />
            </Suspense>
        </ErrorBoundary>
    );
}
