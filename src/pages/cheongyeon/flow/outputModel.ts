import type { DailyReport } from '../../../services/dailyReportService';
import type { Site } from '../../../services/siteService';
import type { OrganizationCompany } from '../organizationModel';
import { inCapital, StreetLookup } from './geoIndex';
import { locateSite, SiteLocation } from './siteArea';

export type DirectorySite = Pick<Site, 'id' | 'name' | 'address'>;
type Report = Pick<DailyReport, 'id' | 'date' | 'siteId' | 'teamId' | 'siteAddress' | 'siteName'> & {
    workers: Pick<DailyReport['workers'][number], 'workerId' | 'manDay' | 'status'>[];
};
export type OutputEntry = {
    day: string;
    teamId: string;
    key: string;
    name: string;
    location: SiteLocation;
    workerKeys: number[];
    work: number;
    anonymous: number;
};
export const metrics = {
    work: { title: '공수', unit: '공수' },
    people: { title: '실인원', unit: '명' },
    sites: { title: '현장 수', unit: '곳' },
};
export type Metric = keyof typeof metrics;
export const todayKorea = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
export function monthWindow(month: string) {
    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('올바른 연월을 선택해 주세요.');
    const [year, m] = month.split('-').map(Number);
    const length = new Date(Date.UTC(year, m, 0)).getUTCDate();
    const days = Array.from({ length }, (_, i) => month + '-' + String(i + 1).padStart(2, '0'));
    return { startDate: days[0], endDate: days[days.length - 1], days };
}
export const shiftMonth = (month: string, step: number) => {
    const [y, m] = month.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 7);
};
const clean = (s?: string | null) =>
    String(s ?? '')
        .normalize('NFKC')
        .trim();
const normalized = (s?: string | null) => clean(s).toLocaleLowerCase('ko-KR').replace(/\s+/g, ' ');
// Scope by the reporting team, including historical workers. Never substitute the
// site's current manager, employer or today's roster for a report's team.
export function projectOutput(
    reports: readonly Report[],
    company: OrganizationCompany,
    sites: readonly DirectorySite[],
    month: string,
    street?: StreetLookup,
) {
    const { startDate, endDate } = monthWindow(month);
    const teams = new Set(company.teams.map((t) => t.id));
    const byId = new Map<string, DirectorySite>();
    const byName = new Map<string, DirectorySite | null>();
    for (const s of sites) {
        if (s.id) byId.set(s.id, s);
        const key = normalized(s.name);
        if (key) byName.set(key, byName.has(key) ? null : s);
    }
    const entries: OutputEntry[] = [];
    const seen = new Set<string>();
    const people = new Map<string, number>();
    const locations = new Map<string, SiteLocation>();
    for (const r of reports) {
        if (!teams.has(r.teamId) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.date < startDate || r.date > endDate)
            continue;
        if (r.id && seen.has(r.id)) continue;
        if (r.id) seen.add(r.id);
        const workerKeys: number[] = [];
        let work = 0,
            anonymous = 0;
        for (const w of r.workers || []) {
            const days = Number(w.manDay);
            if (w.status === 'absent' || !Number.isFinite(days) || days <= 0) continue;
            work += days;
            const id = clean(w.workerId);
            if (!id || /^(?:unknown|__empty__)/i.test(id)) {
                anonymous += days;
                continue;
            }
            if (!people.has(id)) people.set(id, people.size);
            workerKeys.push(people.get(id)!);
        }
        if (!work) continue;
        // Preserve the historic snapshot. A missing ID can use a unique exact
        // name, but a stale ID must not redirect to an unrelated namesake.
        const id = clean(r.siteId);
        const site = id ? byId.get(id) : byName.get(normalized(r.siteName));
        const siteKey = id || site?.id;
        const name = clean(r.siteName) || clean(site?.name) || '현장명 미등록';
        const key = siteKey ? 'id:' + siteKey : 'name:' + (normalized(r.siteName) || r.id || entries.length);
        const snapshot = clean(r.siteAddress);
        const address = snapshot || clean(site?.address);
        const label = snapshot ? name : clean(site?.name) || name;
        const locationKey = JSON.stringify([address, label]);
        let location = locations.get(locationKey);
        if (!location) {
            location = locateSite(label, address, street);
            locations.set(locationKey, location);
        }
        entries.push({ key, teamId: r.teamId, name, location, day: r.date, work, workerKeys, anonymous });
    }
    return entries;
}
const round = (n: number) => Math.round(n * 10000) / 10000;
export function measure(entries: OutputEntry[]) {
    const ids = new Set<number>(),
        keys = new Set<string>();
    let work = 0,
        anonymous = 0;
    for (const e of entries) {
        work += e.work;
        anonymous += e.anonymous;
        keys.add(e.key);
        for (const k of e.workerKeys) ids.add(k);
    }
    return {
        work: round(work),
        people: ids.size,
        sites: keys.size,
        anonymous: round(anonymous),
        reports: entries.length,
    };
}
function bucket(entries: OutputEntry[], key: (item: OutputEntry) => string) {
    const buckets = new Map<string, OutputEntry[]>();
    for (const entry of entries) {
        const k = key(entry);
        const list = buckets.get(k);
        if (list) list.push(entry);
        else buckets.set(k, [entry]);
    }
    return buckets;
}
function siteRows(entries: OutputEntry[]) {
    return Array.from(
        bucket(entries, (e) => e.key),
        ([key, group]) => ({
            key,
            name: group[0].name,
            ...measure(group),
            teams: Array.from(new Set(group.map((e) => e.teamId))),
            source:
                group.find((e) => e.location.source === 'estimate')?.location.source ??
                group.find((e) => e.location.source === 'paired')?.location.source ??
                group[0].location.source,
        }),
    ).sort((a, b) => b.work - a.work || a.name.localeCompare(b.name, 'ko'));
}
export function dailyTotals(entries: OutputEntry[], month: string, teamId: string) {
    const days = bucket(
        entries.filter((e) => !teamId || e.teamId === teamId),
        (e) => e.day,
    );
    return monthWindow(month).days.map((day) => ({ day, ...measure(days.get(day) || []) }));
}
export function summarizeOutput(entries: OutputEntry[], teamId: string, day: string, includeEstimates: boolean) {
    const all = entries.filter((e) => (!teamId || e.teamId === teamId) && (!day || e.day === day));
    const known: OutputEntry[] = [],
        pending: OutputEntry[] = [];
    for (const e of all) {
        if (e.location.area && (includeEstimates || e.location.source !== 'estimate')) known.push(e);
        else pending.push(e);
    }
    const regions = Array.from(
        bucket(known, (e) => e.location.area!),
        ([area, group]) => ({
            area,
            ...measure(group),
            list: siteRows(group),
        }),
    );
    return {
        totals: measure(all),
        capital: measure(known.filter(e => e.location.area && inCapital(e.location.area))),
        mapped: measure(known),
        unmapped: measure(pending),
        estimates: measure(all.filter((e) => e.location.source === 'estimate')),
        pending: siteRows(pending),
        regions,
    };
}
