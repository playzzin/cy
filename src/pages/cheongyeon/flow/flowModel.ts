import type { OrganizationCompany, OrganizationSite } from '../organizationModel';
import { HUB, inCapital, resolveArea, StreetLookup } from './geoIndex';
import { locateSite, MatchSource, matchLabel } from './siteArea';
export { HUB, resolveArea, createLookup, areaLabel, shortLabel, inCapital, coordinates } from './geoIndex';
export type { StreetLookup } from './geoIndex';
export type FlowMode = 'workers' | 'sites' | 'output';
export type SiteFilter = 'all' | 'active' | 'planned' | 'completed';
export type FlowRow = { area: string; count: number; sites: { name: string; source: MatchSource }[] };
export type FlowSummary = {
    rows: FlowRow[];
    total: number;
    mapped: number;
    local: number;
    missing: number;
    unclear: number;
    unlinked: number;
    paired: number;
    estimates: number;
    needsStreets: boolean;
    pendingSites: { name: string; reason: string; candidates?: string[] }[];
};

export function collectFlows(
    company: OrganizationCompany,
    teamId: string,
    mode: FlowMode,
    status: SiteFilter,
    street?: StreetLookup,
    includeEstimates = true,
): FlowSummary {
    if (mode === 'workers' && company.published) {
        return company.published.areas[teamId] || company.published.areas[''];
    }
    const teams = mode === 'output' ? [] : company.teams.filter((team) => !teamId || team.id === teamId);
    const byArea = new Map<string, FlowRow>();
    const pendingSites: FlowSummary['pendingSites'] = [];
    let needsStreets = false;
    const lookup: StreetLookup =
        street ||
        (() => {
            needsStreets = true;
            return null;
        });
    let missing = 0,
        unclear = 0,
        mapped = 0,
        unlinked = 0;
    let paired = 0,
        estimates = 0;
    const record = (area: string, site?: { name: string; source: MatchSource }) => {
        const row = byArea.get(area) || { area, count: 0, sites: [] };
        row.count++;
        if (site) row.sites.push(site);
        byArea.set(area, row);
        mapped++;
    };
    if (mode === 'workers') {
        const people = teams.flatMap((team) => team.members);
        if (!teamId) people.push(...company.unassigned);
        const seen = new Set<string>();
        for (const person of people) {
            if (!person.id || seen.has(person.id)) continue;
            seen.add(person.id);
            if (!person.address?.trim()) {
                missing++;
                continue;
            }
            const area = resolveArea(person.address, lookup);
            if (area) record(area);
            else unclear++;
        }
    } else {
        const linked = new Map<string, OrganizationSite>();
        for (const team of teams) for (const item of team.sites) linked.set(item.key, item);
        for (const { site } of linked.values()) {
            if (!site) {
                unlinked++;
                continue;
            }
            if (status !== 'all' && site.status !== status) continue;
            const match = locateSite(site.name, site.address, lookup);
            if (match.area === null) {
                if (match.source === 'missing') missing++;
                else unclear++;
                pendingSites.push({ name: site.name, reason: matchLabel[match.source], candidates: match.candidates });
                continue;
            }
            if (match.source === 'paired') paired++;
            if (match.source === 'estimate') {
                estimates++;
                if (!includeEstimates) {
                    pendingSites.push({ name: site.name, reason: '추정 제외' });
                    continue;
                }
            }
            record(match.area, { name: site.name, source: match.source });
        }
    }
    const rows = Array.from(byArea.values()).sort((a, b) => b.count - a.count || a.area.localeCompare(b.area, 'ko'));
    const priority = (reason: string) => (reason === matchLabel.missing ? 2 : reason === '추정 제외' ? 1 : 0);
    return {
        rows,
        total: mapped + missing + unclear + (includeEstimates ? 0 : estimates),
        paired,
        estimates,
        mapped,
        local: byArea.get(HUB)?.count || 0,
        missing,
        unclear,
        unlinked,
        needsStreets,
        pendingSites: pendingSites.sort((a, b) => priority(a.reason) - priority(b.reason)),
    };
}

// Present the busiest regions first. A tour travels inward from outside the capital
// area, then out in the opposite order, without altering the ranking or map filter.
export function tourStops(rows: FlowRow[], inbound: boolean, pass: number): FlowRow[] {
    const near: FlowRow[] = [];
    const far: FlowRow[] = [];
    for (const row of rows) {
        if (row.area === HUB || !row.count) continue;
        (inCapital(row.area) ? near : far).push(row);
    }
    if (near.length && far.length) {
        const pair = [near[pass % near.length], far[pass % far.length]];
        return inbound ? pair.reverse() : pair;
    }
    const group = near.length ? near : far;
    if (group.length < 2) return group;
    return [group[(2 * pass) % group.length], group[(2 * pass + 1) % group.length]];
}
