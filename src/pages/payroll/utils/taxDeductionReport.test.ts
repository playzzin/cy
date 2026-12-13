import type { DailyReport } from '../../../services/dailyReportService';
import { createPayrollDirectory } from './payrollAttendance';
import { buildDeductionReport, describePayrollRates, employerDefaults, groupDeductions, summarizeDeductions, withEmployerRates } from './taxDeductionReport';

const directory = createPayrollDirectory(
    [{ id: 'w', legacyId: 'old-w', name: '동명', teamId: 't1', payType: '일급제', companyId: 'employer', companyName: '소속회사' }, { id: 'w2', name: '동명', payType: '월급제' }] as Parameters<typeof createPayrollDirectory>[0],
    ['s1', 's2'].map(id => ({ id, name: id, legacyId: 'old-' + id, clientCompanyId: 'client', constructorCompanyId: 'builder', paymentMethod: '노무' })) as Parameters<typeof createPayrollDirectory>[1],
    [{ id: 't1', name: '가팀' }, { id: 't2', legacyId: 'old-t2', name: '나팀' }] as Parameters<typeof createPayrollDirectory>[2],
);
const config = {
    incomeTaxRate: .03, residentTaxRate: .003,
    insuranceConfig: {
        thresholdDays: 8, pensionRate: .0475, healthRate: .03595, careRateOfHealth: .1295, employmentRate: .009,
        withholdingIncomeTaxRate: .06, withholdingResidentTaxRate: .1,
    },
};
const reports = (count: number, { first = 1, site = 's1', team = 't1', worker = 'w', price = 200000, units = 1, type = '노무' } = {}) =>
    Array.from({ length: count }, (_, i) => ({
        date: '2026-12-' + String(i + first).padStart(2, '0'), siteId: site, teamId: 't1', paymentType: '법인',
        workers: [{ workerId: worker, teamId: team, manDay: units, unitPrice: price, paymentType: type }],
    } as DailyReport));
const run = (data: DailyReport[], settlements: Parameters<typeof buildDeductionReport>[4] = []) =>
    buildDeductionReport('2026-12', directory, data, [
        { id: 'client', legacyId: 'legacy-client', name: '청연건설', code: 'A' },
        { id: 'other', name: '이전발주사', code: 'O' },
        { id: 'builder', name: '별도시공사', code: 'B' },
    ], settlements, config);

test('통합급여의 요율이 다른 경우 해당 연도에만 알리고 기존 설정은 유지한다', () => {
    const actual = describePayrollRates('2026-12', config.insuranceConfig);
    expect(actual.applied).toContain('12.95%');
    expect(actual.warning).toContain('일반 13.14%');
    expect(describePayrollRates('2026-12', { ...config.insuranceConfig, careRateOfHealth: .1314 }).warning).toBe('');
    expect(describePayrollRates('2025-12', config.insuranceConfig).warning).toBe('');
});

test('동일 날짜는 한 번만 세며 8공수로 7일을 대체하거나 현장끼리 합치지 않는다', () => {
    const result = run([...reports(7), ...reports(1), ...reports(7, { site: 's2' }), ...reports(2, { first: 8, type: '법인' })]);
    expect(result.rows).toHaveLength(0);
    expect(result.below).toBe(2);
    expect(run(reports(8, { units: .5 })).rows[0]).toMatchObject({ days: 8, manDay: 4, amounts: { pension: 38000 } });
});

test('근로자 부담 보험과 원천세만 공제한다. 회사 요율은 급여에서 빠지지 않는다', () => {
    const row = withEmployerRates(run(reports(8)).rows[0], employerDefaults('2026-12'));
    expect(row.amounts).toEqual({
        gross: 1600000, pension: 76000, health: 57520, care: 7448, employment: 14400,
        incomeTax: 10800, residentTax: 1080, insurance: 155368, tax: 11880, deduction: 167248,
        training: 4000, accident: 56960, employer: 216328,
    });
    const changed = withEmployerRates(row, { training: .65, accident: 3.56 });
    expect(changed.amounts.employer - row.amounts.employer).toBe(6400);
    expect(changed.amounts.deduction).toBe(row.amounts.deduction);
    expect(employerDefaults('2027-01')).toBeNull();
});

test('구 ID도 통합하고 팀을 옮긴 작업자의 8일을 판정한 뒤에 팀별 금액만 나눈다', () => {
    const { rows } = run([...reports(3), ...reports(5, { first: 4, team: 'old-t2', worker: 'old-w', site: 'old-s1' })]);
    expect(rows.map(r => r.days)).toEqual([8, 8]);
    expect(groupDeductions(rows, 'team').map(g => [g.item.id, g.totals.gross, g.totals.pension])).toEqual([
        ['t2', 1000000, 47500], ['t1', 600000, 28500],
    ]);
    expect(groupDeductions(rows, 'client')).toMatchObject([{ item: { id: 'client', name: '청연건설' }, workers: 1 }]);
    expect(groupDeductions(rows, 'site')).toHaveLength(1);
    expect(summarizeDeductions(rows).workers).toBe(1);
});

test('통합DB 현장에 연결된 건설사를 표시하고 일보의 과거 회사명이나 시공사로 분리하지 않는다', () => {
    const siteDirectory = createPayrollDirectory(
        Array.from(directory.workerMap.values()),
        [{ id: 'site', name: '노량진 고이건설', code: 'S', status: 'active', clientCompanyId: 'goi',
            clientCompanyName: '변경 전 회사명', constructorCompanyId: 'builder', companyName: '별도시공사' }],
        directory.allTeams,
    );
    const daily = reports(8, { site: 'site' }).map((r, i) => ({
        ...r, companyId: i < 4 ? 'old-client' : 'goi', companyName: '과거 일보 회사명', constructorCompanyName: '별도시공사',
    }));
    const result = buildDeductionReport('2026-12', siteDirectory, daily, [
        { id: 'goi', name: '고이건설', code: 'C', type: '건설사' },
        { id: 'old-client', name: '이전발주사', code: 'O' },
    ], [], config);
    expect(result.rows).toMatchObject([{
        site: { name: '노량진 고이건설' }, client: { id: 'goi', name: '고이건설' },
        days: 8, amounts: { gross: 1600000, deduction: 167248 },
    }]);
});

test('현장 정보가 없을 때만 일보의 발주사를 사용하고 동명 근로자와 시공사, 소속 회사를 섞지 않는다', () => {
    const prior = reports(8, { site: 'deleted-site', worker: 'w2' }).map(report => ({
        ...report, companyId: 'other', companyName: '이전건설', constructorCompanyId: 'builder',
    }));
    const { rows } = run([...reports(8), ...prior, ...reports(8, { type: '법인' })]);
    expect(rows).toHaveLength(2);
    expect(groupDeductions(rows, 'client').map(g => g.item.name).sort()).toEqual(['이전발주사', '청연건설']);
    expect(summarizeDeductions(rows)).toMatchObject({ workers: 2, totals: { gross: 3200000 } });
});

test('일보에 과거 이름만 있어도 현재 현장에 등록된 발주사로 묶는다', () => {
    const history = reports(8, { worker: 'w2' }).map(report => ({ ...report, companyName: '과거건설' }));
    const { rows } = run([...reports(8), ...history]);
    expect(groupDeductions(rows, 'client')).toMatchObject([{ item: { name: '청연건설' }, workers: 2 }]);
});

test('현장 연결이 없을 때 서로 다른 일보 발주사 4일씩은 분리하고, 같은 발주사 구 ID는 합친다', () => {
    const first = reports(4, { site: 'missing' }).map(r => ({ ...r, companyId: 'client' }));
    const last = reports(4, { first: 5, site: 'missing' });
    const other = last.map(r => ({ ...r, companyId: 'other' }));
    expect(run([...first, ...other])).toMatchObject({ below: 2, rows: [] });
    const legacy = last.map(r => ({ ...r, companyId: 'legacy-client', constructorCompanyId: 'second-builder' }));
    expect(run([...first, ...legacy]).rows).toMatchObject([{ client: { id: 'client', name: '청연건설' }, days: 8 }]);
});

test('발주사가 없으면 시공사나 근로자 소속사로 대체하지 않는다', () => {
    const result = run(reports(8, { site: 'unknown' }).map(r => ({
        ...r, constructorCompanyId: 'builder', constructorCompanyName: '별도시공사',
    })));
    expect(result.rows[0].client.name).toBe('발주사 미지정');
});

test.each<'paid' | 'confirmed'>(['paid', 'confirmed'])('마감 팀의 저장된 근무만 사용하고 변경된 일보나 중복 일보를 섞지 않는다 (%s)', runStatus => {
    const entries = reports(8).map(r => ({ date: r.date, siteId: 's1', clientCompanyId: 'other', manDay: 1, amount: 180000, unitPrice: 180000, isLaborSite: true }));
    const settlement = { runStatus, yearMonth: '2026-12', teamId: 't1', teamName: '가팀', rows: [
        { workerId: 'old-w', workerName: '기존', teamName: '가팀', paymentSnapshot: { workEntries: entries } },
        { workerId: 'w2', workerName: '동명', teamName: '가팀' },
    ] };
    const result = run([...reports(9), ...reports(8, { worker: 'w2' })], [settlement]);
    expect(result.missing).toBe(1);
    expect(result.rows).toMatchObject([{ days: 8, client: { id: 'other', name: '이전발주사' }, worker: { id: 'w', name: '기존' }, amounts: { gross: 1440000 } }]);
});

test('단가 누락으로 8일분을 온전히 계산할 수 없으면 해당 건을 보류한다', () => {
    expect(run([...reports(7), ...reports(1, { first: 8, price: 0 })])).toMatchObject({ missing: 1, rows: [] });
});
