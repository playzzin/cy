import { collectFlows } from './flow/flowModel';
import { projectOutput, summarizeOutput } from './flow/outputModel';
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
    for (const scope of ['', team.id]) {
        for (const period of ['2026-10', '2026-10-02']) {
            const summary = company.published?.output[scope][period].all;
            expect(summary?.totals).toEqual(summarizeOutput([entry], '', '', true).totals);
            expect(summary?.regions[0].list[0].teams).toEqual([team.id]);
        }
    }
    expect(JSON.stringify(snapshot)).not.toMatch(/private-|가팀|나팀|퇴사자|9876543|profileImageUrl|phone|bankAccount|fileNameSaved|workerKeys|workerId|"day":/);
});

it('공개 월별·일별 공수와 실인원은 중복을 제거하고 추정 현장을 제외해도 일치한다', () => {
    const data: OrganizationData = {
        companies: [{ id: 'c', code: 'A', name: '검증' }],
        teams: [{ id: 't', name: '검증', type: '시공', companyId: 'c' }],
        workers: [], sites: [],
    };
    const reports = ['2026-12-01', '2026-12-02', '2026-12-02'].map((date, index) => ({
        date, id: 'private-report' + index, teamId: 't', siteId: 'private-site',
        siteAddress: '가상중학교', siteName: '안양 예시',
        workers: [{ workerId: 'private-person', manDay: 0.5, status: 'attendance' as const }],
    }));
    const [group] = publicOrganizationData(data, reports).groups;
    const month = group.published!.output['']['2026-12'];
    expect(month.all.totals).toMatchObject({ people: 1, reports: 3, sites: 1, work: 1.5 });
    expect(month.all.capital.work).toBe(1.5);
    expect(month.exact?.mapped.work).toBe(0);
    expect(month.exact?.totals).toEqual(month.all.totals);
    expect(group.published!.output[group.teams[0].id]['2026-12-02'].all.totals)
        .toMatchObject({ people: 1, reports: 2, sites: 1, work: 1 });
    expect(JSON.stringify(group.published)).not.toMatch(/private-|workerKeys|workerId|"day":/);
});
