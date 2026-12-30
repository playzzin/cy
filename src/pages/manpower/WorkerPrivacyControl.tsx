import React, { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Eye, EyeOff } from 'lucide-react';
import { getTeamScopedRows } from '../../services/teamScopedReadService';
import type { useWorkerReportPrivacy } from './workerReportPrivacy';

type Identifiers = { id: string; idNumber?: string; contact?: string };
type Reveal = { key: string; rows?: Map<string, Identifiers>; error?: boolean; shareOriginal?: boolean };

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
        // The print engine takes a snapshot before React's queued updates can finish.
        const hideBeforePrint = () => flushSync(hide);
        window.addEventListener('beforeprint', hideBeforePrint);
        window.addEventListener('pagehide', hide);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            generation.current++;
            window.removeEventListener('beforeprint', hideBeforePrint);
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
    // Only a verified team leader can opt in. Viewing, printing and sharing are separate decisions.
    const canShareOriginal = restrictedTeam && visible;
    const shareOriginal = canShareOriginal && !!current.shareOriginal;
    const setShareOriginal = (checked: boolean) => {
        setReveal(previous => canShareOriginal && previous?.key === key && previous.rows
            ? { ...previous, shareOriginal: checked } : previous);
    };
    return { enabled: !!key, visible, loading, failed: !!current?.error, toggle, rows: current?.rows,
        canShareOriginal, shareOriginal, setShareOriginal };
}

export function WorkerPrivacyControl({ state, shareFields }: {
    state: ReturnType<typeof useWorkerIdentifierView>;
    shareFields?: string;
}) {
    if (!state.enabled) return null;
    return <div className="my-2 flex flex-wrap items-center gap-2 print:hidden" data-html2canvas-ignore>
        <button type="button" onClick={state.toggle} aria-pressed={state.visible}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-bold text-blue-800">
            {state.visible ? <EyeOff size={17} /> : <Eye size={17} />}
            {state.visible ? '개인정보 숨기기' : state.loading ? '개인정보 조회 취소' : '개인정보 전체보기'}
        </button>
        {state.canShareOriginal && shareFields && <div className="flex min-w-0 flex-wrap items-center gap-x-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1 text-sm text-amber-950">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-amber-700" checked={state.shareOriginal}
                    onChange={event => state.setShareOriginal(event.target.checked)} />
                공유 자료에 원문 포함
            </label>
            <span className="pb-1 text-xs leading-5" role="status">
                {state.shareOriginal ? `${shareFields} 포함 · 받는 사람을 확인해 주세요.` : `${shareFields} · 원문은 화면에만 표시됩니다.`}
            </span>
        </div>}
        {state.failed && <span role="alert" className="text-sm text-red-700">개인정보를 불러오지 못했습니다. 권한과 연결 상태를 확인해 주세요.</span>}
    </div>;
}
