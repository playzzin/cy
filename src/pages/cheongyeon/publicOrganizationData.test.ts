import { collectFlows } from './flow/flowModel';
import { projectOutput } from './flow/outputModel';
import { numberedOrganization, OrganizationData } from './organizationModel';
import { publicOrganizationData } from './publicOrganizationData';

it('로그인 후와 같은 팀 번호, 팀장, 배정, 지역 및 월별 집계를 공개하되 원본 필드를 복제하지 않는다', () => {
    const employee = {
        id: 'private-worker', name: '예시작업자', role: '설치', teamId: 'private-team', siteId: 'private-site',
        address: '경기도 안산시 private-street', phone: 'private-phone', bankAccount: 'private-bank',
        fileNameSaved: 'private-file', unitPrice: 9876543, profileImageUrl: 'private-photo',
    };
    const data: OrganizationData = {
        companies: [{ id: 'private-company', name: '청연', code: 'private-code' }],
        teams: [
            { id: 'private-parent', name: '가팀', companyId: 'private-company', type: '운영' },
            { id: 'private-team', name: '나팀', companyId: 'private-company', type: '시공', parentTeamId: 'private-parent',
                leaderId: 'private-worker', status: 'active' },
        ],
        workers: [employee, { ...employee, id: 'private-inactive', name: '퇴사자', isActive: false }],
        sites: [{ id: 'private-site', name: '예시현장', address: '서울 강남구', code: 'A1', status: 'active' }],
    };
    const reports = [
        { id: 'private-report', teamId: 'private-team', date: '2026-10-02', siteName: '예시현장', siteId: 'private-site',
            workers: [{ workerId: 'private-worker', manDay: 1, status: 'attendance' as const }] },
    ];
    const [original] = numberedOrganization(data);
    const snapshot = publicOrganizationData(data, reports);
    const [company] = snapshot.groups;
    expect(company.teams.map(team => team.name)).toEqual(original.teams.map(team => team.name));
    const [parent, team] = company.teams;
    expect(team.parentId).toBe(parent.id);
    expect(team.leader?.name).toBe(employee.name);
    expect(team.members).toHaveLength(1);
    expect(team.members[0].siteName).toBe('예시현장');
    expect(team.sites[0].members).toEqual(team.members);
    for (const mode of ['workers', 'sites'] as const) {
        expect(collectFlows(company, team.id, mode, 'all')).toEqual(collectFlows(original, 'private-team', mode, 'all'));
    }
    const [entry] = projectOutput(reports, original, data.sites, '2026-10');
    expect(company.published?.output['2026-10']).toEqual([{ ...entry, key: expect.any(String), teamId: team.id }]);
    expect(JSON.stringify(snapshot)).not.toMatch(/private-|가팀|나팀|퇴사자|9876543|profileImageUrl|phone|bankAccount|fileNameSaved/);
});
