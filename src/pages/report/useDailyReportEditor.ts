import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { dailyReportService, type DailyReportEditSession, type DailyReportWorker } from '../../services/dailyReportService';

// A single selector represents the editable reports, not hidden rows or other dates.
export const editorWeather = (reports: DailyReportEditSession['reports'], emptyDay = '') => {
    if (!reports.length) return emptyDay;
    const values = new Set(reports.map(row => row.weather || ''));
    const first = reports[0].weather || '';
    return values.size === 1 && ['맑음', '흐림', '비', '눈'].includes(first) ? first : '';
};

type EditorSource = {
    session: DailyReportEditSession;
    deleteIds: string[];
    preservedIds: Set<string>;
    readOnlyReason: string;
};

const assignmentKey = (siteId: string, worker: Pick<DailyReportWorker, 'workerId' | 'role' | 'teamId'>) => {
    const site = String(siteId ?? '').trim();
    const id = String(worker.workerId ?? '').trim();
    // 협력사 팀 배정은 개인 ID가 비어 있어 소속 팀으로 구분한다.
    return worker.role === '팀' && !id
        ? JSON.stringify([site, 'team', String(worker.teamId ?? '').trim()])
        : JSON.stringify([site, 'worker', id]);
};

const getSource = (session: DailyReportEditSession, date: string, represented: string[], reason: string): EditorSource => {
    if (session.date !== date || session.reports.some(report => report.date !== date)) {
        throw new Error('선택한 날짜와 일보 날짜가 다릅니다. 다시 불러오세요.');
    }
    const preservedIds = new Set(session.reports.map(report => report.id || ''));
    let validIds = !preservedIds.has('') && preservedIds.size === session.reports.length;
    for (const id of represented) {
        if (!preservedIds.delete(id)) validIds = false;
    }
    return {
        session,
        deleteIds: [...represented],
        preservedIds,
        readOnlyReason: reason || (!session.version || !validIds ? '조회 전용 일보입니다. 이 화면에서는 저장할 수 없습니다.' : ''),
    };
};

// 교체 범위는 이 화면이 실제로 편집할 수 있었던 원본 ID로 한정한다.
// 같은 날짜를 다시 열어도 직전 조회나 저장의 응답은 새 편집 상태를 변경할 수 없다.
export const useDailyReportEditor = (date: string, actor?: string) => {
    const generation = useRef(0);
    const active = useRef<EditorSource | null>(null);
    const pending = useRef<EditorSource | null>(null);
    const [source, setSource] = useState<EditorSource | null>(null);

    useLayoutEffect(() => {
        setSource(null);
        return () => {
            generation.current++;
            active.current = null;
        };
    }, [date, actor]);

    const beginLoad = useCallback(() => {
        const request = ++generation.current;
        active.current = null;
        setSource(null);
        const isCurrent = () => generation.current === request;
        const accept = (session: DailyReportEditSession, represented: string[], reason = '') => {
            if (!isCurrent()) return;
            const next = getSource(session, date, represented, reason);
            active.current = next;
            setSource(next);
        };
        return { isCurrent, accept };
    }, [date]);

    const isCurrentEditor = useCallback(() => Boolean(source && active.current === source), [source]);

    const replace = useCallback(async (reports: Parameters<typeof dailyReportService.replaceReports>[1]) => {
        if (!source || active.current !== source || pending.current === source ||
            source.readOnlyReason || source.session.date !== date || reports.some(row => row.date !== date)) return false;

        // 편집할 수 없었던 원본과 같은 현장·작업자를 다시 입력하면 기존 공수가 중복될 수 있다.
        if (source.preservedIds.size) {
            const hidden = new Set<string>();
            source.session.reports.forEach(row => {
                if (row.id && source.preservedIds.has(row.id)) {
                    row.workers?.forEach(worker => hidden.add(assignmentKey(row.siteId, worker)));
                }
            });
            if (reports.some(row => row.workers?.some(worker => hidden.has(assignmentKey(row.siteId, worker))))) {
                throw new Error('표시되지 않은 일보와 현장·작업자가 중복됩니다. 원본을 확인하세요.');
            }
        }

        const requestGeneration = generation.current;
        pending.current = source;
        try {
            // The board has no weather control. Keep the original site's weather
            // there, and when a mixed selection was left untouched.
            const visible = source.session.reports.filter(row => row.id && !source.preservedIds.has(row.id));
            const prepared = reports.map(row => {
                if (row.weather) return row;
                const prior = visible.filter(old => old.siteId === row.siteId && old.teamId === row.teamId);
                const values = new Set(prior.map(old => old.weather || ''));
                if (values.size > 1) {
                    throw new Error('같은 현장과 팀의 일보마다 날씨가 다릅니다. 원본을 확인하고 장부나 배차판에서 날씨를 선택하세요.');
                }
                return prior[0]?.weather ? { ...row, weather: prior[0].weather } : row;
            });
            const session = await dailyReportService.replaceReports(source.session, prepared, source.deleteIds);
            if (active.current !== source) return false;
            const ids = session.reports.map(row => row.id || '').filter(id => !source.preservedIds.has(id));
            if (ids.length !== reports.length || session.reports.length !== ids.length + source.preservedIds.size) {
                active.current = null;
                setSource(null);
                throw new Error('저장된 일보 목록을 확인할 수 없습니다. 다시 불러오세요.');
            }
            const next = getSource(session, date, ids, '');
            active.current = next;
            setSource(next);
            return true;
        } catch (error) {
            if (generation.current !== requestGeneration) return false;
            throw error;
        } finally {
            if (pending.current === source) pending.current = null;
        }
    }, [date, source]);

    return {
        beginLoad,
        isCurrentEditor,
        replace,
        editorVersion: source?.session.version,
        loaded: Boolean(source),
        canSave: Boolean(source && source.session.date === date && !source.readOnlyReason),
        readOnlyReason: source?.readOnlyReason || '',
        preservedCount: source?.preservedIds.size || 0,
    };
};
