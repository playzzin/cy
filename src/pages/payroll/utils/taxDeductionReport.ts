import type { Company } from '../../../services/companyService';
import type { DailyReport } from '../../../services/dailyReportService';
import type { MonthlyPayrollSettlement } from '../../../services/monthlyPayrollSettlementService';
import type { PayrollConfig } from '../../../services/payrollConfigService';
import { WITHHOLDING_MAX_MAN_DAY } from '../constants/payroll.constants';
import type { WorkerWorkEntry } from '../types/payroll';
import { forEachPayrollAttendance, normalizeTeamName, toNumber, type PayrollDirectory } from './payrollAttendance';
import { calculateWorkEntryTaxBreakdown } from './workEntryTax';

export const MIN_DAYS = 8;
export const GROUP_LABELS = { constructor: '건설사', site: '현장', team: '팀' } as const;
export type GroupBy = keyof typeof GROUP_LABELS;
type Identity = { id: string; name: string };
type Source = '일보' | '확정' | '지급';
type LaborRow = Record<GroupBy, Identity> & {
    worker: Identity;
    source: Source;
    entries: WorkerWorkEntry[];
    days: Set<string>;
};
export type DeductionConfig = Pick<PayrollConfig, 'insuranceConfig' | 'incomeTaxRate' | 'residentTaxRate'>;
type DeductionSettlement = Pick<MonthlyPayrollSettlement, 'runStatus' | 'yearMonth' | 'teamId' | 'teamName'> & {
    rows: Pick<MonthlyPayrollSettlement['rows'][number], 'workerId' | 'workerName' | 'teamName' | 'paymentSnapshot'>[];
};
export type EmployerRates = { training: number; accident: number };
// 2026, construction, fewer than 150 employees. Allow company-specific rates in the view.
// https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1031431095
// https://www.law.go.kr/LSW/flDownload.do?flSeq=160835807
export const employerDefaults = (month: string): EmployerRates | null =>
    month.startsWith('2026-') ? { training: 0.25, accident: 3.56 } : null;

const percentage = (n: number) => (n * 100).toLocaleString('ko-KR', { maximumFractionDigits: 4 }) + '%';
export function describePayrollRates(month: string, config: DeductionConfig['insuranceConfig']) {
    // Reference only. Never replace the rates configured by payroll.
    // https://www.nps.or.kr/pnsinfo/ntpsklg/getOHAF0016M0.do?menuId=MN24001108
    // https://www.mohw.go.kr/menu.es?mid=a10705010500 and https://www.mohw.go.kr/menu.es?mid=a10712030100
    const rates = [
        { label: '국민연금', actual: config.pensionRate, reference: .0475 },
        { label: '건강보험', actual: config.healthRate, reference: .03595 },
        { label: '장기요양(건강보험료 대비)', actual: config.careRateOfHealth, reference: .1314 },
        { label: '고용보험', actual: config.employmentRate, reference: .009 },
    ];
    const mismatches = month.startsWith('2026-')
        ? rates.filter(r => Math.abs(r.actual - r.reference) > 1e-8)
        : [];
    return {
        applied: rates.map(r => r.label + ' ' + percentage(r.actual)).join(', '),
        warning: mismatches.length ? '2026년 일반 요율과 다른 통합급여 설정을 적용했습니다. ' +
            mismatches.map(r => r.label + ' ' + percentage(r.actual) + ' (일반 ' + percentage(r.reference) + ')').join(', ') : '',
    };
}

const blankAmounts = () => ({
    gross: 0, pension: 0, health: 0, care: 0, employment: 0, incomeTax: 0, residentTax: 0,
    insurance: 0, tax: 0, deduction: 0, training: 0, accident: 0, employer: 0,
});
export type Amounts = ReturnType<typeof blankAmounts>;
export type DeductionRow = Record<GroupBy, Identity> & {
    key: string;
    worker: Identity;
    source: Source;
    days: number;
    dates: string[];
    manDay: number;
    amounts: Amounts;
};
export interface DeductionReport {
    config: DeductionConfig;
    rows: DeductionRow[];
    below: number;
    missing: number;
}
const text = (value: unknown) => String(value ?? '').trim();
const keyOf = (...ids: string[]) => JSON.stringify(ids);
const dateInMonth = (value: string, month: string, last: number) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) && value.slice(0, 7) === month
        && Number(value.slice(8)) >= 1 && Number(value.slice(8)) <= last;

export function lastDayOfMonth(month: string): number {
    const [year, number] = month.split('-').map(Number);
    return new Date(year, number, 0).getDate();
}

// The constructor recorded at the time of work takes precedence over today's site owner.
// A client (발주사) and a worker's employer must never be used as the constructor.
function constructorResolver(companies: Company[]) {
    const byId = new Map<string, Company>();
    companies.forEach(company => {
        if (company.id) byId.set(company.id, company);
        if (company.legacyId) byId.set(company.legacyId, company);
    });
    return (id: string, name: string): Identity => {
        const company = byId.get(id);
        return {
            id: company?.id || id || (name ? 'name:' + name : 'no-constructor'),
            name: name || company?.name || '건설사 미지정',
        };
    };
}

export function buildDeductionReport(
    month: string, directory: PayrollDirectory, reports: DailyReport[], companies: Company[],
    settlements: DeductionSettlement[], config: DeductionConfig,
): DeductionReport {
    const last = lastDayOfMonth(month);
    const resolveConstructor = constructorResolver(companies);
    const closed = new Set<string>();
    const siteDays = new Map<string, Set<string>>();
    const labor = new Map<string, LaborRow>();
    const invalid = new Set<string>();
    let missing = 0;

    function add(worker: Identity, team: Identity, entry: WorkerWorkEntry, source: Source) {
        if (!entry.isLaborSite && text(entry.paymentMethod) !== '노무') return;
        if (toNumber(entry.manDay) <= 0) return;
        const date = text(entry.date).slice(0, 10);
        const rawId = text(entry.siteId);
        const siteInfo = directory.siteMap.get(rawId);
        const siteId = siteInfo?.id || rawId;
        if (!siteId || !worker.id || !dateInMonth(date, month, last)) { missing++; return; }
        const clientId = text(entry.clientCompanyId ?? siteInfo?.clientCompanyId);
        const siteKey = keyOf(worker.id, siteId, clientId);
        const days = siteDays.get(siteKey) ?? new Set<string>();
        days.add(date);
        siteDays.set(siteKey, days);
        const builderId = text(entry.constructorCompanyId);
        const builderName = text(entry.constructorCompanyName);
        const siteBuilderId = text(siteInfo?.constructorCompanyId);
        const siteBuilderName = text(siteInfo?.constructorCompanyName);
        const constructor = resolveConstructor(
            builderId || (!builderName || builderName === siteBuilderName ? siteBuilderId : ''),
            builderName || (!builderId || builderId === siteBuilderId ? siteBuilderName : ''),
        );
        const key = keyOf(siteKey, team.id, constructor.id);
        const group: LaborRow = labor.get(key) ?? {
            worker, team, constructor, source, days, entries: [],
            site: { id: siteId, name: text(entry.siteName) || siteInfo?.name || '현장명 미지정' },
        };
        if (toNumber(entry.amount) <= 0) invalid.add(key);
        group.entries.push({ ...entry, date, siteId, clientCompanyId: clientId });
        labor.set(key, group);
    }

    // A closed team is never supplemented with newer daily reports (including newly added workers).
    for (const record of settlements) {
        if (record.yearMonth !== month || !['confirmed', 'paid'].includes(record.runStatus)) continue;
        const teamId = directory.resolveTeamCanonicalId(record.teamId);
        closed.add(teamId);
        for (const row of record.rows) {
            const entries = row.paymentSnapshot?.workEntries;
            if (!Array.isArray(entries) || !entries.length) { missing++; continue; }
            const worker = { id: directory.resolveWorkerCanonicalId(row.workerId), name: row.workerName || '이름 미지정' };
            const team = { id: teamId, name: record.teamName || row.teamName || '팀 미지정' };
            for (const entry of entries) {
                if (!entry || typeof entry !== 'object') { missing++; continue; }
                add(worker, team, entry, record.runStatus === 'paid' ? '지급' : '확정');
            }
        }
    }
    forEachPayrollAttendance(reports, directory, [month], row => {
        if (!row.isLabor || closed.has(row.teamId)) return;
        add({ id: row.workerId, name: row.workerName || '이름 미지정' }, { id: row.teamId, name: row.teamName || '팀 미지정' }, {
            date: row.reportDate, siteId: row.siteId, siteName: row.siteName, clientCompanyId: row.clientCompanyId,
            constructorCompanyId: row.constructorCompanyId, constructorCompanyName: row.constructorCompanyName,
            isLaborSite: true, paymentMethod: row.paymentMethod, manDay: row.manDay,
            unitPrice: toNumber(row.unitPrice), amount: row.manDay * toNumber(row.unitPrice),
        }, '일보');
    });

    const rows: DeductionRow[] = [];
    const payrollConfig = { ...config, insuranceConfig: { ...config.insuranceConfig, thresholdDays: MIN_DAYS } };
    for (const [key, group] of labor) {
        const { worker, team, constructor, site, days, entries, source } = group;
        if (days.size < MIN_DAYS) continue;
        if (invalid.has(key)) { missing++; continue; }
        const { statementTaxAmounts } = calculateWorkEntryTaxBreakdown({
            workEntries: entries, payrollConfig, applyInsurance: true, applyBusinessIncome: false,
            normalizeSiteName: normalizeTeamName, withholdingThreshold: WITHHOLDING_MAX_MAN_DAY,
            getInsuranceWorkDays: () => days.size,
        });
        const { pension, health, care, employment, incomeTax, residentTax } = statementTaxAmounts;
        const insurance = pension + health + care + employment;
        const tax = incomeTax + residentTax;
        const gross = Math.floor(entries.reduce((sum, entry) => sum + toNumber(entry.amount), 0));
        rows.push({
            key, worker, team, constructor, site, source, days: days.size,
            dates: Array.from(new Set(entries.map(e => e.date))).sort(),
            manDay: entries.reduce((sum, e) => sum + toNumber(e.manDay), 0),
            amounts: { ...blankAmounts(), gross, pension, health, care, employment, incomeTax, residentTax, insurance, tax, deduction: insurance + tax },
        });
    }
    rows.sort((a, b) => a.worker.name.localeCompare(b.worker.name, 'ko') || a.site.name.localeCompare(b.site.name, 'ko'));
    const below = Array.from(siteDays.values()).filter(days => days.size < MIN_DAYS).length;
    return { rows, below, missing, config };
}

/** Company-only charges stay separate from the amount withheld from the worker. */
export function withEmployerRates(row: DeductionRow, rates: EmployerRates | null): DeductionRow {
    if (!rates) return row;
    const { gross, insurance } = row.amounts;
    const percent = (rate: number) => Math.floor(gross * Math.round(rate * 10000) / 1000000);
    const training = percent(rates.training);
    const accident = percent(rates.accident);
    return { ...row, amounts: { ...row.amounts, training, accident, employer: insurance + training + accident } };
}

export function summarizeDeductions(rows: DeductionRow[]) {
    const totals = blankAmounts();
    const keys = Object.keys(totals) as Array<keyof Amounts>;
    rows.forEach(row => keys.forEach(key => { totals[key] += row.amounts[key]; }));
    return { totals, workers: new Set(rows.map(row => row.worker.id)).size };
}

export function groupDeductions(rows: DeductionRow[], field: GroupBy) {
    const groups = new Map<string, { item: Identity; entries: DeductionRow[] }>();
    rows.forEach(row => {
        const item = row[field];
        const group = groups.get(item.id) ?? { item, entries: [] as DeductionRow[] };
        group.entries.push(row);
        groups.set(item.id, group);
    });
    return Array.from(groups.values(), group => ({ ...group, ...summarizeDeductions(group.entries) }))
        .sort((a, b) => b.totals.deduction - a.totals.deduction || a.item.name.localeCompare(b.item.name, 'ko'));
}
