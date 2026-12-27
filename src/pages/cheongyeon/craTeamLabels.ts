type TeamRef = { id?: string | null; name?: string | null; companyId?: string | null };
export type TeamLabel = (id?: string | null, name?: string | null) => string;

// Match the organization chart's company grouping and Korean numeric order before filtering.
export function craTeamLabels(teams: TeamRef[], fallback: TeamRef[]): TeamLabel {
    const byId = new Map<string, string>();
    const byName = new Map<string, string>();
    const counts = new Map<string, number>();
    const sorted = (items: TeamRef[]) => [...items].sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', 'ko', { numeric: true }));
    let last = 0;
    for (const team of sorted(teams)) {
        if (!team.id || byId.has(team.id)) continue;
        const company = team.companyId?.trim() || '';
        const number = (counts.get(company) || 0) + 1;
        counts.set(company, number);
        last = Math.max(last, number);
        const label = number + '팀';
        byId.set(team.id, label);
        const name = team.name?.trim();
        if (name) byName.set(name, byName.has(name) ? '' : label);
    }
    // Historical records can refer to a team no longer in the directory.
    for (const { id, name } of sorted(fallback)) {
        const key = name?.trim();
        if (id && byId.has(id)) continue;
        if (!id && !key) continue;
        const label = (key && byName.get(key)) || ++last + '팀';
        if (id) byId.set(id, label);
        if (key && !byName.has(key)) byName.set(key, label);
    }
    return (id, name) => (id && byId.get(id)) || (name && byName.get(name.trim())) || '';
}

export async function fetchCraTeams(): Promise<TeamRef[]> {
    try {
        const { teamService } = await import('../../services/teamService');
        return (await teamService.getTeams()).map(({ id, name, companyId }) => ({ id, name, companyId }));
    } catch {
        return [];
    }
}
