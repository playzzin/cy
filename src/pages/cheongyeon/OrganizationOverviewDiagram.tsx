import React, { type CSSProperties } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBuilding, faUsers } from '@fortawesome/free-solid-svg-icons';
import { text, type OrganizationCompany, type OrganizationTeam } from './organizationModel';

export function organizationTeamColor(team: OrganizationTeam) {
    const color = text(team.source.color);
    return /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color) ? color : '#79dfcc';
}

export const overviewPageSize = 3;

export function makeOrganizationOverview(company: OrganizationCompany, focus?: string, page?: number) {
    const direct = company.teams.filter(team => team.parentId === null);
    const lineage = new Set<string>();
    let cursor = company.teams.find(team => team.id === focus);
    while (cursor && !lineage.has(cursor.id)) {
        lineage.add(cursor.id);
        const parent = cursor.parentId;
        cursor = company.teams.find(team => team.id === parent);
    }
    const pageCount = Math.max(1, Math.ceil(direct.length / overviewPageSize));
    const focusedPage = Math.floor(direct.findIndex(team => lineage.has(team.id)) / overviewPageSize);
    const currentPage = Math.min(pageCount - 1, Math.max(0, page ?? focusedPage));
    const shown = direct.slice(currentPage * overviewPageSize, (currentPage + 1) * overviewPageSize);
    return {
        companyName: company.name,
        currentPage,
        pageCount,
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

export const OrganizationOverviewDiagram = ({ overview, reveal }: {
    overview: OrganizationOverviewData;
    reveal?: (seconds: number, part?: 'stem' | 'rail' | 'team') => CSSProperties;
}) => {
    const remaining = overview.directCount - overview.branches.length;
    return <div className="cy-org-overview-diagram" aria-hidden="true">
        <div className="cy-org-overview-root" style={reveal?.(0)}>
            <span><FontAwesomeIcon icon={faBuilding} /></span>
            <div><small>회사</small><strong>{overview.companyName}</strong></div>
        </div>
        <div className="cy-org-overview-connector" style={reveal?.(.28, 'stem')} />
        <div className="cy-org-overview-branches" data-branches={overview.branches.length}>
            <div className="cy-org-overview-bus" style={reveal?.(.42, 'rail')} />
            {overview.branches.map((branch, index) => <div className={'cy-org-overview-branch' + (branch.active ? ' is-active' : '')}
                key={branch.id} style={{ '--branch-color': branch.color, ...reveal?.(.62 + index * .19, 'team') } as CSSProperties}>
                <div className="cy-org-overview-node">
                    <i style={{ backgroundColor: branch.color }} />
                    <strong>{branch.name}</strong>
                    <span><FontAwesomeIcon icon={faUsers} /> {branch.members.toLocaleString('ko-KR')}명</span>
                </div>
                {branch.firstChild && <div className="cy-org-overview-child" style={reveal?.(1.02 + index * .19)}>
                    <span>{branch.firstChild}</span>{branch.moreChildren > 0 && <small>외 {branch.moreChildren}개</small>}
                </div>}
            </div>)}
        </div>
        {remaining > 0 && <span className="cy-org-overview-remaining" style={reveal?.(1.48)}>외 직속 팀 {remaining}개</span>}
    </div>;
};
