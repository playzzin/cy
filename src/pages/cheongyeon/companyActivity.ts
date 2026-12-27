import { useEffect, useState } from 'react';
import { isStaging } from '../../config/deploymentEnvironment';

export type ActivityDay = {
    date: string; workers: number; teams: number; sites: number; reports: number; manDays: number;
};
export type ActivityReport = {
    through: string; updatedAt: number; days: ActivityDay[];
};
export type ActivityFeed = { report?: ActivityReport; state: 'loading' | 'current' | 'offline' | 'failed' };

const day = 86400000;
export const dateAt = (date: string, shift: number) => new Date(Date.parse(date) + shift * day).toISOString().slice(0, 10);
export const koreaToday = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const isDay = (date: string) => typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date)
    && Number.isFinite(Date.parse(date)) && dateAt(date, 0) === date;

export function readReport(data: Record<string, any> | undefined): ActivityReport | undefined {
    const updatedAt = data?.updatedAt?.toMillis?.();
    if (data?.version !== 1 || !isDay(data.through) || !Number.isFinite(updatedAt)
        || !Array.isArray(data.days) || data.days.length > 366) return;
    const days: ActivityDay[] = [];
    for (const row of data.days) {
        if (!row || !isDay(row.date) || row.date > data.through || row.date <= (days[days.length - 1]?.date || '')
            || ![row.sites, row.teams, row.reports, row.workers].every(n => Number.isSafeInteger(n) && n >= 0)
            || !Number.isFinite(row.manDays) || row.manDays <= 0 || !row.workers || !row.sites || !row.reports) return;
        const { date, workers, sites, teams, reports, manDays } = row;
        days.push({ date, workers, sites, teams, reports, manDays });
    }
    return { through: data.through, updatedAt, days };
}

export function periodDays(report: ActivityReport, count: number) {
    const byDate = new Map(report.days.map(item => [item.date, item]));
    return Array.from({ length: count }, (_, index) => {
        const date = dateAt(report.through, index + 1 - count);
        return { date, row: byDate.get(date) };
    });
}

async function activitySubscription(useOfficialSummary: boolean) {
    const [{ doc, getFirestore, onSnapshot }, { db }] = await Promise.all([
        import('firebase/firestore'), import('../../config/firebase'),
    ]);
    // Keep the default app, its auth and all ERP operations on the configured project.
    // The separate reader has no auth, app ID or API key. Only expose this public document.
    let source = db;
    if (useOfficialSummary) {
        const { initializeApp } = await import('firebase/app');
        const reader = initializeApp({ projectId: 'cyee-9c1e4' }, 'cy-public-company-activity');
        source = getFirestore(reader);
    }
    return { onSnapshot, summary: doc(source, 'company_activity_public', 'summary') };
}

export function useCompanyActivity() {
    const showPublicSource = isStaging && process.env.REACT_APP_USE_EMULATORS !== 'true';
    const [feed, setFeed] = useState<ActivityFeed>({ state: 'loading' });
    const [revision, setRevision] = useState(0);
    const [today, setToday] = useState(() => koreaToday(Date.now()));
    useEffect(() => {
        let active = true;
        let unsubscribe: (() => void) | undefined;
        const failed = () => {
            if (active) setFeed(previous => ({ report: previous.report, state: 'failed' }));
        };
        const offline = () => setFeed(previous => ({ report: previous.report, state: 'offline' }));
        const refresh = () => setRevision(value => value + 1);
        const clock = window.setInterval(() => setToday(koreaToday(Date.now())), 30000);
        const startup = window.setTimeout(() => {
            if (active) setFeed(previous => previous.state === 'loading' ? { ...previous, state: 'failed' } : previous);
        }, 12000);
        window.addEventListener('online', refresh);
        window.addEventListener('offline', offline);
        // The browser subscribes to one server-owned aggregate, never attendance rows or site lists.
        void activitySubscription(showPublicSource).then(({ onSnapshot, summary }) => {
            if (!active) return;
            unsubscribe = onSnapshot(summary, { includeMetadataChanges: true }, snapshot => {
                if (!active || snapshot.metadata.hasPendingWrites) return;
                const report = readReport(snapshot.data());
                if (!report) {
                    if (!snapshot.metadata.fromCache) failed();
                    return;
                }
                window.clearTimeout(startup);
                setFeed({ report, state: snapshot.metadata.fromCache || !navigator.onLine ? 'offline' : 'current' });
            }, failed);
        }).catch(failed);
        return () => {
            active = false;
            unsubscribe?.();
            window.clearInterval(clock);
            window.clearTimeout(startup);
            window.removeEventListener('online', refresh);
            window.removeEventListener('offline', offline);
        };
    }, [revision, showPublicSource]);
    const retry = () => {
        setFeed(previous => ({ ...previous, state: 'loading' }));
        setRevision(value => value + 1);
    };
    return { ...feed, today, retry, showPublicSource };
}
