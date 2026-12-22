import { buildOrganization, OrganizationData } from '../organizationModel';
import { collectFlows, createLookup, HUB, resolveArea, coordinates, FlowRow, tourStops } from './flowModel';
import { arrangeMap } from './geometry';
import streets from './streets.json';
import localities from './localities.json';

const lookup = createLookup(streets);
describe('local address matching', () => {
    it.each([
        ['경기도 안산시 단원구 예시로 22', HUB],
        ['경기 안산 상록구', HUB],
        ['(12345) 경기 안산시', HUB],
        ['단원구 1', HUB],
        ['F-4 가상(경기도 안산시 상록구 예시동 11)', HUB],
        ['(H-2가상)경기도 고양시 일산동구 가상로 10', '경기 고양시'],
        ['서울특별시 강남구 가상동', '서울 강남구'],
        ['서울시 강남구', '서울 강남구'],
        ['강원특별자치도 원주시', '강원 원주시'],
        ['경기도 광주시', '경기 광주시'],
        ['광주광역시 북구', '광주 북구'],
        ['광주 광산구', '광주 광산구'],
        ['전남광주통합특별시 목포시', '전남 목포시'],
        ['전라북도 전주시 완산구', '전북 전주시'],
        ['세종특별자치시 가상로 11', '세종'],
        ['경남 고성군', '경남 고성군'],
        ['청담동 123-4', '서울 강남구'],
        ['경기 고잔동 12', HUB],
        ['상록수로 12-3', HUB],
        ['판교역로21', '경기 성남시'],
        ['구미시', '경북 구미시'],
    ])('%s → %s', (input, expected) => expect(resolveArea(input, lookup)).toBe(expected));
    it.each([
        '',
        '   ',
        '주소 확인 중',
        '고잔동 12',
        '송도동',
        '중구',
        '고성군',
        '광주',
        '광주시',
        '중앙로 30',
        '안산로 23',
        '주소 없음 (안산)',
        '경기도',
        '임시현장',
    ])('does not assign a city to ambiguous input %s', (input) => {
        expect(resolveArea(input, lookup)).toBeNull();
    });
    it('anchors every offline district to an available coordinate', () => {
        for (const id of new Set([...Object.keys(streets), ...Object.keys(localities)]))
            expect(coordinates[id]).toHaveLength(2);
    });
});
const org: OrganizationData = {
    companies: [{ id: 'cy', name: '가상회사', code: 'cy', type: '시공사' }],
    teams: [
        { id: 'a', name: 'A', companyId: 'cy', type: '시공팀', status: 'active', siteIds: ['a1', 'shared', 'lost'] },
        { id: 'b', name: 'B', companyId: 'cy', type: '시공팀', status: 'active', siteIds: ['shared', 'b1', 'b2'] },
    ],
    workers: [
        {
            id: 'w',
            name: '보호할 이름',
            address: '안산시 단원구 가상동 123',
            teamId: 'a',
            status: '재직',
            role: '기사',
        },
        { id: 'x', name: 'X', address: '경기도 화성시 123-45', teamId: 'b', status: '재직', role: '기사' },
        { id: 'd', name: 'D', address: '강원 원주시', teamId: 'b', status: '퇴사', role: '기사' },
        { id: 'n', name: 'N', address: '  ', teamId: '', companyId: 'cy', status: '재직', role: '기사' },
    ],
    sites: [
        { id: 'shared', name: '공동', address: '상록수로 123', code: '01', status: 'active', responsibleTeamId: 'a' },
        { id: 'a1', name: 'A1', address: '부산광역시 해운대구', code: '02', status: 'completed' },
        { id: 'b1', name: '전주 현장', address: '송도동', code: '03', status: 'active' },
        { id: 'b2', name: '서울 현장', address: '', code: '04', status: 'planned' },
    ],
};
const company = buildOrganization(org)[0];
describe('organization flows', () => {
    it('includes current team members and company unassigned only for all teams, without returning names or addresses', () => {
        const stats = collectFlows(company, '', 'workers', 'all');
        expect(stats).toMatchObject({ mapped: 2, total: 3, local: 1, missing: 1, unclear: 0 });
        expect(collectFlows(company, 'a', 'workers', 'all')).toMatchObject({ total: 1, local: 1 });
        expect(collectFlows(company, 'b', 'workers', 'all')).toMatchObject({ total: 1, local: 0 });
        expect(JSON.stringify(stats)).not.toMatch(/보호할 이름|가상동|123-45/);
    });
    it('loads the national street index only when a road is required', () => {
        expect(collectFlows(company, '', 'workers', 'all').needsStreets).toBe(false);
        expect(collectFlows(company, '', 'sites', 'all').needsStreets).toBe(true);
        expect(collectFlows(company, '', 'sites', 'all', lookup).needsStreets).toBe(false);
    });
    it('avoids double-counting, rejects contradictory location clues and separates unknown links', () => {
        const before = JSON.stringify(company);
        const all = collectFlows(company, '', 'sites', 'all', lookup);
        expect(all).toMatchObject({ total: 4, mapped: 2, local: 1, missing: 1, unclear: 1, unlinked: 1 });
        expect(all.pendingSites).toHaveLength(2);
        expect(collectFlows(company, 'a', 'sites', 'active', lookup)).toMatchObject({ total: 1, local: 1 });
        expect(collectFlows(company, 'b', 'sites', 'all', lookup)).toMatchObject({ total: 3, local: 1 });
        expect(collectFlows(company, '', 'sites', 'completed', lookup)).toMatchObject({
            total: 1,
            mapped: 1,
            local: 0,
        });
        expect(JSON.stringify(company)).toEqual(before);
    });
    it('draws paths in the correct direction, omitting same-city and off-map legs', () => {
        const rows: FlowRow[] = [HUB, '경기 화성시', '부산 해운대구'].map((area) => ({ area, count: 1, sites: [] }));
        const inbound = arrangeMap(rows, 412, 540, false, true, '');
        const outbound = arrangeMap(rows, 412, 540, false, false, '');
        expect(inbound.nodes).toHaveLength(2);
        for (const node of inbound.nodes)
            expect(node.route.endsWith(' ' + inbound.hub.x + ',' + inbound.hub.y)).toBe(true);
        for (const node of outbound.nodes)
            expect(node.route.startsWith('M' + outbound.hub.x + ',' + outbound.hub.y + 'Q')).toBe(true);
        expect(arrangeMap(rows, 340, 270, true, false, '').nodes.map((n) => n.area)).toEqual(['경기 화성시']);
    });
});

it('alternates capital and other regions in travel order, rotating stops and skipping local or empty routes', () => {
    const rows: FlowRow[] = [HUB, '서울 마포구', '경기 수원시', '강원 강릉시', '울산 동구', '충북 청주시']
        .map((area, i) => ({ area, count: 5 - i, sites: [] }));
    const route = (inbound: boolean, pass: number) => tourStops(rows, inbound, pass).map(r => r.area);
    expect(route(true, 0)).toEqual(['강원 강릉시', '서울 마포구']);
    expect(route(false, 1)).toEqual(['경기 수원시', '울산 동구']);
    expect(route(true, 2)).toEqual(route(true, 0));
    expect(tourStops(rows.slice(0, 3), false, 1)).toEqual(rows.slice(1, 3));
    expect(tourStops(rows.slice(0, 2), true, 1)).toEqual([rows[1]]);
    expect(tourStops([rows[0], rows[5]], true, 0)).toEqual([]);
});
