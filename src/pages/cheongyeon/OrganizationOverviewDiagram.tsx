import React, { type CSSProperties } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBuilding, faUsers } from '@fortawesome/free-solid-svg-icons';
import { text, type OrganizationCompany, type OrganizationTeam } from './organizationModel';

export function organizationTeamColor(team: OrganizationTeam) {
    const color = text(team.source.color);
    return /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color) ? color : '#79dfcc';
}

export function makeOrganizationOverview(company: OrganizationCompany) {
    const direct = company.teams.filter(team => team.parentId === null);
    const shown = direct.slice(0, 3);
    return {
        companyName: company.name,
        branches: shown.map(team => {
            const children = company.teams.filter(child => child.parentId === team.id);
            return {
                id: team.id,
                name: team.name,
                color: organizationTeamColor(team),
                members: team.members.length,
                firstChild: children[0]?.name,
                moreChildren: Math.max(0, children.length - 1),
            };
        }),
        directCount: direct.length,
    };
}

export type OrganizationOverviewData = ReturnType<typeof makeOrganizationOverview>;

export const OrganizationOverviewDiagram = ({ overview, reveal }: {
    overview: OrganizationOverviewData;
    reveal?: (seconds: number) => CSSProperties;
}) => {
    const remaining = overview.directCount - overview.branches.length;
    return <div className="cy-org-overview-diagram" aria-hidden="true">
        <div className="cy-org-overview-root" style={reveal?.(0)}>
            <span><FontAwesomeIcon icon={faBuilding} /></span>
            <div><small>회사</small><strong>{overview.companyName}</strong></div>
        </div>
        <div className="cy-org-overview-connector" style={reveal?.(.28)} />
        <div className="cy-org-overview-branches" data-branches={overview.branches.length}>
            <div className="cy-org-overview-bus" style={reveal?.(.42)} />
            {overview.branches.map((branch, index) => <div className="cy-org-overview-branch" key={branch.id} style={reveal?.(.6 + index * .15)}>
                <div className="cy-org-overview-node">
                    <i style={{ backgroundColor: branch.color }} />
                    <strong>{branch.name}</strong>
                    <span><FontAwesomeIcon icon={faUsers} /> {branch.members.toLocaleString('ko-KR')}명</span>
                </div>
                {branch.firstChild && <div className="cy-org-overview-child" style={reveal?.(.94 + index * .15)}>
                    <span>{branch.firstChild}</span>{branch.moreChildren > 0 && <small>외 {branch.moreChildren}개</small>}
                </div>}
            </div>)}
        </div>
        {remaining > 0 && <span className="cy-org-overview-remaining" style={reveal?.(1.25)}>외 직속 팀 {remaining}개</span>}
    </div>;
};
