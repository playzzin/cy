import { publicOrganizationData } from './publicOrganizationData';
import { todayKorea } from './flow/outputModel';

// The staging project has no public Storage bucket. Do not fetch production data in a preview.
export function organizationPreview() {
    return publicOrganizationData({
        companies: [{ id: 'company', name: '청연이엔지 · 검증용 예시', code: 'TEST', type: '시공사' }],
        teams: [
            { id: 'a', companyId: 'company', name: '시공', type: '시공팀', leaderId: 'leader', status: 'active' },
            { id: 'b', companyId: 'company', name: '지원', type: '지원팀', parentTeamId: 'a', status: 'active' },
        ],
        workers: [
            { id: 'leader', teamId: 'a', name: '김예시', role: '팀장', siteId: 's', address: '경기도 안산시' },
            { id: 'worker', teamId: 'a', name: '이예시', role: '설치', siteId: 's', address: '경기도 수원시' },
            { id: 'staff', teamId: 'b', name: '박예시', role: '자재', address: '인천광역시 연수구' },
        ],
        sites: [
            { id: 's', name: '안산 예시 현장', code: 'SAMPLE', status: 'active', address: '경기도 안산시' },
            { id: 'near', name: '파주 예시 현장', code: 'SAMPLE-2', status: 'active', address: '경기도 파주시', responsibleTeamId: 'a' },
            { id: 'west', name: '인천 예시 현장', code: 'SAMPLE-4', status: 'active', address: '인천광역시 연수구', responsibleTeamId: 'a' },
            { id: 'east', name: '이천 예시 현장', code: 'SAMPLE-5', status: 'active', address: '경기도 이천시', responsibleTeamId: 'b' },
            { id: 'far', name: '부산 예시 현장', code: 'SAMPLE-3', status: 'active', address: '부산광역시 동구', responsibleTeamId: 'b' },
        ],
    }, [{
        id: 'report', date: todayKorea(), teamId: 'a', siteId: 's', siteName: '안산 예시 현장',
        workers: [{ workerId: 'leader', manDay: 1, status: 'attendance' }],
    }]);
}
