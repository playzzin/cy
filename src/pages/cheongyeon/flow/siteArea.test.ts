import { createLookup } from './geoIndex';
import { locateSite } from './siteArea';
import { collectFlows } from './flowModel';
import { buildOrganization } from '../organizationModel';
import streets from './streets.json';

const roads = createLookup(streets);
describe('site name and partial address matching', () => {
    it('shows alternative areas without assigning any of them', () => {
        expect(locateSite('광주 예시', '송정동 0', roads)).toEqual({
            area: null,
            source: 'ambiguous',
            candidates: expect.arrayContaining(['경기 광주시', '광주 광산구']),
        });
    });
    it.each([
        ['시흥 검증 현장', '하중동 00', '경기 시흥시'],
        ['서울 검증 현장', '하중동 00', '서울 마포구'],
        ['노량진 가상공사', '대방동 00', '서울 동작구'],
        ['인천 가상현장', '고잔동 0', '인천 남동구'],
        ['포천 검증', '마명리 0', '경기 포천시'],
        ['안산 검증', '해안로 000', '경기 안산시'],
        ['검단 검증', '서구 원당동 0', '인천 검단구'],
        ['신당동 검증', '중구 다산로 0', '서울 중구'],
        ['서울 검증', '봉래동2가 0', '서울 중구'],
        ['대전 검증', '평촌동 0', '대전'],
        ['코엑스 검증', '삼성동 코엑스 내', '서울 강남구'],
        ['한양대학교 검증', '경기도 안산시 상록구 가상동', '경기 안산시'],
    ])('narrows %s using %s', (name, address, area) => expect(locateSite(name, address, roads).area).toBe(area));

    it.each([
        ['광주 가상', '송정동 0'],
        ['삼성동 검증', '삼성동 0'],
        ['창동 가상', '창동 0'],
        ['시흥건설', '하중동 0'],
        ['서울대 검증', '서울대학교 내'],
        ['가상', '하중동 0'],
        ['안산 검증', '주소 확인 중'],
        ['안산 검증', ''],
        ['부산 가상', '하중동 0'],
        ['파주 검증', '안양초등학교'],
        ['용인 가상', '중구 신당동'],
    ])('does not guess when ambiguous or conflicting %s %s', (name, address) =>
        expect(locateSite(name, address, roads).area).toBeNull(),
    );
    it('keeps a specific address even if a project is named after a different place', () => {
        expect(locateSite('안산 가상', '경기도 수원시', roads)).toEqual({ area: '경기 수원시', source: 'address' });
    });
    it('distinguishes inferred facilities from paired sites and excludes only estimates on request', () => {
        const company = buildOrganization({
            companies: [{ id: 'c', name: '검증', type: '시공사', code: '01' }],
            teams: [{ id: 'team', companyId: 'c', name: '가상팀', type: '시공팀', status: 'active' }],
            workers: [],
            sites: [
                {
                    id: 's1',
                    code: 's1',
                    name: '파주 예시',
                    address: '가상중학교(본교)',
                    responsibleTeamId: 'team',
                    status: 'active',
                },
                {
                    id: 's2',
                    code: 's2',
                    name: '시흥 예시',
                    address: '하중동 0',
                    responsibleTeamId: 'team',
                    status: 'active',
                },
                {
                    id: 's3',
                    code: 's3',
                    name: '서울 예시',
                    address: '',
                    responsibleTeamId: 'team',
                    status: 'completed',
                },
            ],
        })[0];
        expect(collectFlows(company, '', 'sites', 'all', roads)).toMatchObject({
            mapped: 2,
            total: 3,
            paired: 1,
            estimates: 1,
            missing: 1,
        });
        expect(collectFlows(company, 'team', 'sites', 'active', roads, false)).toMatchObject({
            mapped: 1,
            total: 2,
            estimates: 1,
            paired: 1,
            missing: 0,
            unclear: 0,
            pendingSites: [{ name: '파주 예시', reason: '추정 제외' }],
        });
        expect(collectFlows(company, 'team', 'workers', 'all', roads)).toMatchObject({
            mapped: 0,
            total: 0,
            estimates: 0,
            paired: 0,
        });
    });
});
