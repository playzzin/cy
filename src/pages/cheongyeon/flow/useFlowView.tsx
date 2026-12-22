import React, { lazy, Suspense, useEffect, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import type { FlowMode } from './flowModel';

const FlowView = lazy(() => import('./FlowView'));

function routeMode(hash: string): FlowMode | undefined {
    if (!hash || hash === '#flow-map') return 'workers';
    if (hash === '#flow-sites') return 'sites';
    if (hash === '#flow-output') return 'output';
    return undefined;
}

// Section anchors move within the document. Only a map route changes its direction.
export function useFlowView() {
    const [mode, setMode] = useState<FlowMode>(() => routeMode(window.location.hash) ?? 'workers');
    useEffect(() => {
        const change = () => {
            const next = routeMode(window.location.hash);
            if (next) setMode(next);
        };
        window.addEventListener('hashchange', change);
        window.addEventListener('popstate', change);
        return () => {
            window.removeEventListener('hashchange', change);
            window.removeEventListener('popstate', change);
        };
    }, []);
    return mode;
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
            <Suspense fallback={<div className="cy-org-flow-loading" role="status">흐름 지도를 준비하고 있습니다.</div>}>
                <FlowView key={props.company.id} {...props} />
            </Suspense>
        </ErrorBoundary>
    );
}
