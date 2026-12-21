import { buildOrganization } from '../organizationModel';
import { dailyTotals, measure, monthWindow, projectOutput, shiftMonth, summarizeOutput } from './outputModel';
import { arrangeMap } from './geometry';
const company = buildOrganization({
    companies: [{ id: 'c', name: '검증회사', code: 'demo', type: '시공사' }],
    teams: ['a', 'b'].map((id) => ({ id, name: '팀' + id, companyId: 'c', status: 'active' as const, type: '시공팀' })),
    workers: [],
    sites: [],
})[0];
const worker = (workerId: string, manDay: number, status: 'absent' | 'attendance' | 'half' = 'attendance') => ({
    workerId,
    manDay,
    status,
    name: '가상 비공개',
    unitPrice: 12345678,
});
const sites = [
    { id: 's1', name: '시흥 검증', address: '하중동 00' },
    { id: 's2', name: '다른 현장', address: '경기 안산시' },
    { id: 's3', name: '동명', address: '대구광역시 중구' },
    { id: 's4', name: '동명', address: '부산광역시 서구' },
];
const report = {
    id: '1',
    date: '2026-12-01',
    siteId: 's1',
    teamId: 'a',
    workers: [
        worker('retired', 1),
        worker('2', 0.5, 'half'),
        worker('x', 3, 'absent'),
        worker('x', 0),
        worker('y', -1),
    ],
};
const load = (records: Parameters<typeof projectOutput>[0]) => projectOutput(records, company, sites, '2026-12');
describe('output report map', () => {
    it('uses valid reporting teams and actual positive rows, once per document, independent of current employment', () => {
        const data = load([
            report,
            report,
            { ...report, id: '2', teamId: 'other' },
            { ...report, id: '3', date: '2026-11-30' },
            { ...report, id: '4', date: '2026-12-32' },
            { ...report, id: '5', workers: [] },
        ]);
        expect(measure(data)).toEqual({ work: 1.5, people: 2, sites: 1, reports: 1, anonymous: 0 });
        expect(data[0].location).toEqual({ area: '경기 시흥시', source: 'paired' });
        expect(JSON.stringify(data)).not.toMatch(/retired|가상 비공개|하중동|12345678/);
    });
    it('recounts unique workers at each grouping, adds partial shifts, and keeps anonymous support work out of headcounts', () => {
        const data = load([
            report,
            {
                ...report,
                id: '2',
                teamId: 'b',
                siteId: 's2',
                workers: [worker('2', 0.3), worker('unknown_support_1', 2)],
            },
            { ...report, id: '3', date: '2026-12-02', workers: [worker('2', 0.1), worker('2', 0.2)] },
        ]);
        const month = summarizeOutput(data, '', '', true);
        expect(month.totals).toMatchObject({ work: 4.1, people: 2, sites: 2, anonymous: 2, reports: 3 });
        expect(month.regions).toHaveLength(2);
        expect(month.regions[0]).toMatchObject({ area: '경기 시흥시', work: 1.8, people: 2 });
        expect(summarizeOutput(data, 'b', '', true).totals).toMatchObject({ people: 1, work: 2.3 });
        expect(summarizeOutput(data, 'a', '2026-12-02', true).totals).toMatchObject({ people: 1, work: 0.3 });
        expect(dailyTotals(data, '2026-12', '').slice(0, 3)).toMatchObject([
            { work: 3.8, people: 2 },
            { work: 0.3, people: 1 },
            { work: 0, people: 0 },
        ]);
    });
    it('uses a recorded address before the current site and never redirects stale or ambiguous links', () => {
        const data = load([
            { ...report, siteAddress: '서울 강남구' },
            { ...report, id: '2', siteId: '', siteName: '  시흥   검증 ' },
            { ...report, id: '3', siteId: 'stale', siteName: '다른 현장' },
            { ...report, id: '4', siteId: '', siteName: '동명' },
        ]);
        expect(data.map((e) => e.location.area)).toEqual(['서울 강남구', '경기 시흥시', null, null]);
        const summary = summarizeOutput(data, '', '', true);
        expect(summary.totals.work).toBe(6);
        expect(summary.mapped.work).toBe(3);
        expect(summary.unmapped.work).toBe(3);
        expect(summary.pending).toHaveLength(2);
    });
    it('retains the full output when estimates are turned off', () => {
        const data = load([{ ...report, siteAddress: '가상중학교', siteName: '안양 예시' }]);
        const before = summarizeOutput(data, '', '', true),
            after = summarizeOutput(data, '', '', false);
        expect(before.totals).toEqual(after.totals);
        expect(before.mapped.work).toBe(1.5);
        expect(after.mapped.work).toBe(0);
        expect(after.pending[0].source).toBe('estimate');
    });
    it('shows Ansan as a weighted point only when reported', () => {
        const { nodes } = arrangeMap([{ area: '경기 안산시', count: 2.5, sites: [] }], 420, 510, true, false, '', true);
        expect(nodes).toHaveLength(1);
        expect(nodes[0].radius).toBeGreaterThan(5);
        expect(arrangeMap([], 420, 510, false, false, '', true).nodes).toHaveLength(0);
    });
    it('handles calendar and year boundaries and rejects bad ranges', () => {
        expect(monthWindow('2024-02').endDate).toBe('2024-02-29');
        expect(shiftMonth('2026-12', 1)).toBe('2027-01');
        expect(shiftMonth('2026-01', -1)).toBe('2025-12');
        expect(() => monthWindow('2026-13')).toThrow();
    });
});
