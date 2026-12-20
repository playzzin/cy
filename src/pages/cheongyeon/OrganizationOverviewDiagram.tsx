import React, { type CSSProperties } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBuilding, faUsers } from '@fortawesome/free-solid-svg-icons';
import { text, type OrganizationCompany, type OrganizationTeam } from './organizationModel';

export function organizationTeamColor(team: OrganizationTeam) {
    const color = text(team.source.color);
    return /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color) ? color : '#79dfcc';
}

export function makeOrganizationOverview(company: OrganizationCompany, focus?: string) {
    const direct = company.teams.filter(team => team.parentId === null);
    const lineage = new Set<string>();
    let current = company.teams.find(team => team.id === focus);
    while (current && !lineage.has(current.id)) {
        lineage.add(current.id);
        const parentId: string | null = current.parentId;
        current = company.teams.find(team => team.id === parentId);
    }
    const index = direct.findIndex(team => lineage.has(team.id));
    const start = Math.max(0, Math.min(index - 1, direct.length - 3));
    const shown = direct.slice(start, start + 3);
    return {
        companyName: company.name,
        branches: shown.map(team => {
            const children = company.teams.filter(child => child.parentId === team.id);
            return {
                id: team.id,
                name: team.name,
                color: organizationTeamColor(team),
                members: team.members.length,
                active: lineage.has(team.id),
                firstChild: (children.find(child => lineage.has(child.id)) || children[0])?.name,
                moreChildren: Math.max(0, children.length - 1),
            };
        }),
        directCount: direct.length,
    };
}

export type OrganizationOverviewData = ReturnType<typeof makeOrganizationOverview>;

export type MotionPart = 'root' | 'connector' | 'bus' | 'branch' | 'child' | 'caption';
export const OrganizationOverviewDiagram = ({ overview, reveal }: {
    overview: OrganizationOverviewData;
    reveal?: (part: MotionPart, index?: number) => CSSProperties;
}) => {
    const remaining = overview.directCount - overview.branches.length;
    return <div className="cy-org-overview-diagram" aria-hidden="true">
        <div className="cy-org-overview-root" style={reveal?.('root')}>
            <span><FontAwesomeIcon icon={faBuilding} /></span>
            <div><small>회사</small><strong>{overview.companyName}</strong></div>
        </div>
        <div className="cy-org-overview-connector" style={reveal?.('connector')} />
        <div className="cy-org-overview-branches" data-branches={overview.branches.length}>
            <div className="cy-org-overview-bus" style={reveal?.('bus')} />
            {overview.branches.map((branch, index) => <div className={'cy-org-overview-branch' + (branch.active ? ' is-active' : '')}
                key={branch.id} style={{ '--branch-color': branch.color, ...reveal?.('branch', index) } as CSSProperties}>
                <div className="cy-org-overview-node">
                    <i style={{ backgroundColor: branch.color }} />
                    <strong>{branch.name}</strong>
                    <span><FontAwesomeIcon icon={faUsers} /> {branch.members.toLocaleString('ko-KR')}명</span>
                </div>
                {branch.firstChild && <div className="cy-org-overview-child" style={reveal?.('child', index)}>
                    <span>{branch.firstChild}</span>{branch.moreChildren > 0 && <small>외 {branch.moreChildren}개</small>}
                </div>}
            </div>)}
        </div>
        {remaining > 0 && <span className="cy-org-overview-remaining" style={reveal?.('caption')}>외 직속 팀 {remaining}개</span>}
    </div>;
};
