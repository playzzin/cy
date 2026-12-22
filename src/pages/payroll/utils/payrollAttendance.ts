import type { DailyReport } from '../../../services/dailyReportService';
import type { Worker } from '../../../services/manpowerService';
import type { Site } from '../../../services/siteService';
import type { Team } from '../../../services/teamService';
import { resolveReportPayType } from '../../../utils/payType';

// Helper: Convert any value to number safely
export const toNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const normalized = value.replace(/,/g, '').trim();
    if (!normalized) return 0;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

// Helper: Normalize team name for comparison
export const normalizeTeamName = (value: string | undefined): string => {
  return (value ?? '')
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, '')
    .trim();
};

export const normalizeSalaryModelLabel = (value: unknown): '월급제' | '일급제' | '용역팀' | '' => {
  const normalized = String(value ?? '').trim();
  if (!normalized) return '';
  const lower = normalized.toLowerCase();
  if (normalized.includes('용역') || lower === 'service' || lower.includes('service')) return '용역팀';
  if (normalized.includes('월급') || lower === 'monthly' || lower.includes('monthly')) return '월급제';
  if (normalized.includes('일급') || normalized.includes('일당') || lower === 'daily' || lower.includes('daily')) return '일급제';
  return '';
};

export function createPayrollDirectory(allWorkers: Worker[], allSites: Site[], allTeams: Team[]) {
  const workerMap = new Map<string, Worker>();
  const workerCanonicalIdByAnyId = new Map<string, string>();
  allWorkers.forEach((w) => {
    const workerId = String(w.id ?? '').trim();
    const legacyId = String(w.legacyId ?? '').trim();
    const canonicalWorkerId = workerId || legacyId;
    if (!canonicalWorkerId) return;

    workerMap.set(canonicalWorkerId, w);
    if (workerId) {
      workerMap.set(workerId, w);
      workerCanonicalIdByAnyId.set(workerId, canonicalWorkerId);
    }
    if (legacyId) {
      workerMap.set(legacyId, w);
      workerCanonicalIdByAnyId.set(legacyId, canonicalWorkerId);
    }
  });

  const siteMap = new Map<string, Site>();
  allSites.forEach(s => {
    const id = (s.id ?? '').trim();
    if (id) siteMap.set(id, s);
    const legacyId = (s.legacyId ?? '').trim();
    if (legacyId && !siteMap.has(legacyId)) siteMap.set(legacyId, s);
  });

  const teamMap = new Map<string, Team>();
  const teamCanonicalIdByAnyId = new Map<string, string>();
  allTeams.forEach((t) => {
    const teamId = String(t.id ?? '').trim();
    const legacyId = String(t.legacyId ?? '').trim();
    const canonicalTeamId = teamId || legacyId;
    if (!canonicalTeamId) return;

    teamMap.set(canonicalTeamId, t);
    if (teamId) {
      teamMap.set(teamId, t);
      teamCanonicalIdByAnyId.set(teamId, canonicalTeamId);
    }
    if (legacyId) {
      teamMap.set(legacyId, t);
      teamCanonicalIdByAnyId.set(legacyId, canonicalTeamId);
    }
  });

  const resolveWorkerCanonicalId = (rawId: string | undefined | null): string => {
    const safe = String(rawId ?? '').trim();
    if (!safe) return '';
    return workerCanonicalIdByAnyId.get(safe) ?? safe;
  };

  const resolveTeamCanonicalId = (rawId: string | undefined | null): string => {
    const safe = String(rawId ?? '').trim();
    if (!safe) return '';
    return teamCanonicalIdByAnyId.get(safe) ?? safe;
  };

  return { allTeams, workerMap, siteMap, teamMap, resolveWorkerCanonicalId, resolveTeamCanonicalId };
}

export type PayrollDirectory = ReturnType<typeof createPayrollDirectory>;

export interface PayrollAttendance {
  workerId: string;
  workerName: string;
  teamId: string;
  teamName: string;
  companyId: string;
  companyName: string;
  salaryModel: '월급제' | '일급제' | '용역팀';
  month: string;
  reportDate: string;
  siteId: string;
  siteName: string;
  clientCompanyId: string;
  clientAtWork: { id: string; name: string };
  manDay: number;
  unitPrice: number;
  isLabor: boolean;
  paymentMethod: string;
}

/** Use the same parent and child teams for report rows, historical payroll and the worker filter. */
export function payrollTeamScope(
  allTeams: Team[],
  resolveTeamCanonicalId: (id?: string) => string,
  selectedTeamId?: string,
): Set<string> | null {
  if (!selectedTeamId) return null;
  const selectedId = resolveTeamCanonicalId(selectedTeamId);
  const selectedTeam = allTeams.find(team => resolveTeamCanonicalId(team.id) === selectedId);
  const selectedName = normalizeTeamName(selectedTeam?.name);
  const ids = new Set<string>(selectedId ? [selectedId] : []);
  allTeams.forEach(team => {
    const teamId = resolveTeamCanonicalId(team.id);
    const parentId = resolveTeamCanonicalId(team.parentTeamId);
    const matchesParent = parentId ? parentId === selectedId
      : selectedName && normalizeTeamName(team.parentTeamName) === selectedName;
    if (teamId && matchesParent) ids.add(teamId);
  });
  return ids;
}

/** Keep the report's worker, pay type, team and price resolution identical to monthly payroll. */
export function forEachPayrollAttendance(
  monthlyReports: DailyReport[],
  directory: PayrollDirectory,
  months: string[],
  visit: (row: PayrollAttendance) => void,
  selectedTeamId?: string,
  selectedWorkerId?: string,
  observeBeforeTeamFilter?: (row: PayrollAttendance) => void,
) {
  const { allTeams, workerMap, siteMap, teamMap, resolveWorkerCanonicalId, resolveTeamCanonicalId } = directory;
  const allowedTeamIds = payrollTeamScope(allTeams, resolveTeamCanonicalId, selectedTeamId);

  monthlyReports.forEach(report => {
    const reportYM = (report.date ?? '').slice(0, 7);
    if (!months.includes(reportYM)) return;

    const reportSite = siteMap.get(String(report.siteId ?? '').trim());
    // Match 통합DB → 현장 → 발주사. Only use the daily report when the site has no client.
    const siteClientId = reportSite?.clientCompanyId?.trim() || '';
    const siteClientName = reportSite?.clientCompanyName?.trim() || '';
    const clientAtWork = siteClientId || siteClientName
      ? { id: siteClientId, name: siteClientName }
      : { id: report.companyId?.trim() || '', name: report.companyName?.trim() || '' };
    const reportTeamId = resolveTeamCanonicalId(report.teamId)
      || resolveTeamCanonicalId(allTeams.find(t => normalizeTeamName(t.name) === normalizeTeamName(report.teamName))?.id)
      || '';
    const reportTeamName = report.teamName || teamMap.get(reportTeamId)?.name || '';

    report.workers.forEach(rw => {
      const canonicalWorkerId = resolveWorkerCanonicalId(rw.workerId);
      const w = workerMap.get(canonicalWorkerId) ?? workerMap.get(String(rw.workerId ?? '').trim());
      if (!w) return;
      if (selectedWorkerId && canonicalWorkerId !== resolveWorkerCanonicalId(selectedWorkerId)) return;

      const manDay = toNumber(rw.manDay);
      if (manDay <= 0) return;

      const salaryModel = normalizeSalaryModelLabel(resolveReportPayType(rw, w));
      if (!salaryModel) return;

      // A worker row can belong to a different team than the report header.
      const rowTeamId = resolveTeamCanonicalId(rw.teamId);
      const rowTeamName = String(rw.workerTeamName ?? '').trim();
      const rowTeamIdByName = rowTeamName
        ? resolveTeamCanonicalId(allTeams.find(t => normalizeTeamName(t.name) === normalizeTeamName(rowTeamName))?.id)
        : '';
      const workerTeamId = resolveTeamCanonicalId(w.teamId);
      const resolvedTeamId = rowTeamId || rowTeamIdByName || reportTeamId || workerTeamId || '';
      const resolvedTeamName =
        (teamMap.get(resolvedTeamId)?.name ?? '').trim()
        || rowTeamName
        || reportTeamName
        || (w.teamName ?? '').trim()
        || '';

      const inSelectedTeam = !allowedTeamIds || allowedTeamIds.has(resolvedTeamId);
      if (!inSelectedTeam && !observeBeforeTeamFilter) return;
      const safeTeamKey = resolvedTeamId || (normalizeTeamName(resolvedTeamName) ? `unresolved:${normalizeTeamName(resolvedTeamName)}` : 'no-team');
      const unitPrice = rw.unitPrice ?? w.unitPrice ?? 0;
      const reportPaymentMethod = String(
        rw.paymentType ?? report.paymentType ?? reportSite?.paymentMethod ?? ''
      ).trim();
      const isLabor = reportPaymentMethod === '노무';

      const row: PayrollAttendance = {
        salaryModel,
        clientAtWork,
        workerId: canonicalWorkerId || String(rw.workerId ?? '').trim(),
        workerName: String(rw.name ?? '').trim() || w.name || '',
        companyId: w.companyId || teamMap.get(resolvedTeamId)?.companyId || report.companyId || '',
        companyName: w.companyName || teamMap.get(resolvedTeamId)?.companyName || report.companyName || '',
        teamId: safeTeamKey,
        teamName: resolvedTeamName,
        month: reportYM,
        manDay,
        unitPrice,
        isLabor,
        reportDate: report.date,
        siteName: report.siteName || reportSite?.name || '-',
        siteId: report.siteId,
        clientCompanyId: reportSite?.clientCompanyId || '',
        paymentMethod: reportPaymentMethod || '-'
      };
      observeBeforeTeamFilter?.(row);
      if (inSelectedTeam) visit(row);
    });
  });
}
