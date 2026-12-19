import React, { useLayoutEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { getTeamScopedRows } from '../../services/teamScopedReadService';
import type { useWorkerReportPrivacy } from './workerReportPrivacy';

type Identifiers = { id: string; idNumber?: string; contact?: string };
type Reveal = { key: string; rows?: Map<string, Identifiers>; error?: boolean };

/** A reveal belongs to one screen and selection, never to the cached roster. */
export function useWorkerIdentifierView(
    privacy: ReturnType<typeof useWorkerReportPrivacy>,
    view: 'summary' | 'detail', workerIds: string[], context: string, includeRetired: boolean,
) {
    const { canReveal, uid, restrictedTeam } = privacy;
    const key = canReveal && workerIds.length
        ? JSON.stringify([uid, restrictedTeam, view, context, includeRetired, workerIds]) : '';
    const generation = useRef(0);
    const [reveal, setReveal] = useState<Reveal | null>(null);
    const current = key && reveal?.key === key ? reveal : null;
    const visible = !!current?.rows;
    const loading = !!current && !current.rows && !current.error;
    useLayoutEffect(() => {
        const hide = () => { generation.current++; setReveal(null); };
        hide();
        const onVisibility = () => { if (document.hidden) hide(); };
        window.addEventListener('beforeprint', hide);
        window.addEventListener('pagehide', hide);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            generation.current++;
            window.removeEventListener('beforeprint', hide);
            window.removeEventListener('pagehide', hide);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [key]);

    const toggle = async () => {
        const request = ++generation.current;
        if (!key || visible || loading) { setReveal(null); return; }
        const rows = new Map<string, Identifiers>();
        setReveal({ key });
        try {
            // The office's own authorized view already loaded its records.
            if (restrictedTeam) {
                for (let start = 0; start < workerIds.length; start += 100) {
                    const ids = workerIds.slice(start, start + 100);
                    const result = await getTeamScopedRows<Identifiers>('worker_report_identifiers', {
                        workerIds: ids, view, includeRetired,
                    });
                    if (generation.current !== request) return;
                    for (const row of result || []) rows.set(row.id, row);
                    if (ids.some(id => !rows.has(id))) throw new Error('Incomplete identifier response');
                }
            }
            setReveal({ key, rows });
        } catch {
            if (generation.current === request) setReveal({ key, error: true });
        }
    };
    return { enabled: !!key, visible, loading, failed: !!current?.error, toggle, rows: current?.rows };
}

export function WorkerPrivacyControl({ state }: { state: ReturnType<typeof useWorkerIdentifierView> }) {
    if (!state.enabled) return null;
    return <div className="my-2 flex flex-wrap items-center gap-2 print:hidden" data-html2canvas-ignore>
        <button type="button" onClick={state.toggle} aria-pressed={state.visible}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-bold text-blue-800">
            {state.visible ? <EyeOff size={17} /> : <Eye size={17} />}
            {state.visible ? '개인정보 숨기기' : state.loading ? '개인정보 조회 취소' : '개인정보 전체보기'}
        </button>
        {state.failed && <span role="alert" className="text-sm text-red-700">개인정보를 불러오지 못했습니다. 권한과 연결 상태를 확인해 주세요.</span>}
    </div>;
}
