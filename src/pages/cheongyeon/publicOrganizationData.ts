import { numberedOrganization, OrganizationCompany, OrganizationData, text, UNASSIGNED_COMPANY, workerRole } from './organizationModel';
import { collectFlows, StreetLookup } from './flow/flowModel';
import { projectOutput } from './flow/outputModel';

type Report = Parameters<typeof projectOutput>[0][number];
export type PublicOrganizationData = { version: 1; asOf: string; groups: OrganizationCompany[] };

// Run only in the publisher. Resolve legacy assignments and hierarchy before replacing ERP keys.
// No worker address, account, contact, file reference, individual time entry or raw document leaves here.
export function publicOrganizationData(
    data: OrganizationData, reports: readonly Report[], street?: StreetLookup, now = new Date(),
): PublicOrganizationData {
    const directory = new Map(data.sites.map(site => [site.id, site.name]));
    const groups = numberedOrganization(data);
    const months = new Map<string, Report[]>();
    for (const report of reports) {
        if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])-\d{2}$/.test(report.date)) continue;
        const month = report.date.slice(0, 7);
        if (!months.has(month)) months.set(month, []);
        months.get(month)!.push(report);
    }
    const project = (company: OrganizationCompany, index: number): OrganizationCompany => {
        const id = company.id === UNASSIGNED_COMPANY ? UNASSIGNED_COMPANY : 'c' + index;
        const teamIds = new Map(company.teams.map((team, n) => [team.id, id + 't' + n]));
        const aliases = new Map<string, string>();
        function siteKey(key: string) {
            if (!aliases.has(key)) aliases.set(key, 's' + aliases.size);
            return aliases.get(key)!;
        }
        const published: NonNullable<OrganizationCompany['published']> = {
            areas: { '': collectFlows(company, '', 'workers', 'all', street) }, output: {},
        };
        if (teamIds.size) {
            for (const [month, rows] of months) {
                const entries = projectOutput(rows, company, data.sites, month, street);
                if (!entries.length) continue;
                // projectOutput uses month-local ordinals to count distinct people. They do not
                // reference a roster member. Re-key its site and team references as well.
                published.output[month] = entries.map(entry => ({
                    day: entry.day, key: siteKey(entry.key), name: entry.name,
                    teamId: teamIds.get(entry.teamId)!, location: entry.location,
                    workerKeys: entry.workerKeys, work: entry.work, anonymous: entry.anonymous,
                }));
            }
        }
        return {
            id, name: text(company.name), type: text(company.type), published,
            unassigned: company.unassigned.map((worker, n) => ({
                id: 'u' + n, name: text(worker.name), role: workerRole(worker),
            })),
            teams: company.teams.map(team => {
                const teamId = teamIds.get(team.id)!;
                published.areas[teamId] = collectFlows(company, team.id, 'workers', 'all', street);
                const members = team.members.map((worker, n) => ({
                    id: teamId + 'm' + n, name: text(worker.name), role: workerRole(worker),
                    status: text(worker.status) || '재직',
                    siteName: worker.siteId ? text(directory.get(worker.siteId)) || '현장 연결 확인 필요' : text(worker.siteName),
                }));
                return {
                    id: teamId, name: team.name, members,
                    source: { name: team.name, type: text(team.source.type), status: team.source.status, color: text(team.source.color) },
                    parentId: team.parentId ? teamIds.get(team.parentId) || null : null,
                    issues: team.issues, leaderLabel: text(team.leaderLabel),
                    leader: team.leader ? members[team.members.indexOf(team.leader)] : undefined,
                    sites: team.sites.map(({ key, name, site, members: assigned }) => ({
                        key: siteKey(key), name: text(name),
                        members: assigned.map(worker => members[team.members.indexOf(worker)]),
                        site: site && { name: text(site.name), code: text(site.code), address: text(site.address), status: site.status },
                    })),
                };
            }),
        };
    };
    return { version: 1, asOf: now.toISOString(), groups: groups.map(project) };
}
