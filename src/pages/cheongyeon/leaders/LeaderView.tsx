import React, { useMemo, useState } from 'react';
import type { OrganizationCompany, OrganizationTeam } from '../organizationModel';
import { useLeaderGallery } from './useLeaderGallery';
import { LeaderStage, PhotoControls } from './LeaderStage';
import LeaderPortrait from './LeaderPortrait';

type Props = {
    company: OrganizationCompany;
    teamIds: ReadonlySet<string>;
    focusedId?: string;
    onOpen: (team: OrganizationTeam, button: HTMLButtonElement) => void;
};

export default function LeaderView({ company, teamIds, focusedId, onOpen }: Props) {
    const gallery = useLeaderGallery(company);
    // Browsing characters must not change the team's output totals or the flow map.
    const [focus, setFocus] = useState(focusedId || '');
    const entries = useMemo(() => gallery.entries.filter(({ team }) => teamIds.has(team.id)), [gallery.entries, teamIds]);
    const current = entries.find(entry => entry.team.id === focus) ?? entries[0];
    if (!current) return <div role="status" className="cy-org-empty">선택한 팀에 연결된 팀장이 없습니다.</div>;

    return <div className="cy-leader-view">
        <LeaderStage entries={entries} focus={current.team.id} onFocus={setFocus} open={onOpen} />
        <div className="cy-leader-directory">
            <div className="cy-leader-heading">
                <strong>팀장 연결 팀 {entries.length}개</strong>
                <PhotoControls gallery={gallery} />
            </div>
            <div className="cy-leader-choices" role="group" aria-label="팀장 선택">
                {entries.map(({ team, style, color }) => <button key={team.id} type="button"
                    aria-pressed={team.id === current.team.id} onClick={() => setFocus(team.id)}>
                    <LeaderPortrait style={style} color={color} />
                    <span><strong>{team.leaderLabel}</strong><small>{team.name}</small></span>
                </button>)}
            </div>
        </div>
    </div>;
}
