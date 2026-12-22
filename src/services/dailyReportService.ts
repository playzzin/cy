import { getTeamScopedRows, usesTeamScopedReads } from './teamScopedReadService';
import { toast } from '../utils/swal';
import { httpsCallable } from 'firebase/functions';
import { dailyReportFirestoreService } from './dailyReportFirestoreService';
import {
    DailyReportZod as DailyReport,
    DailyReportInputZod as DailyReportInput,
    DailyReportWorkerZod as DailyReportWorker,
    DailyReportWorkerInputZod as DailyReportWorkerInput,
} from '../types/zod/dailyReportSchema';
import { db, functions } from '../config/firebase';
import { applyDailyReportEdits, type DailyReportEdits } from './dailyReportEdits';
import {
    collection,
    getDocs,
} from 'firebase/firestore';
import { normalizeLooseDateString, normalizeLooseDateText } from '../utils/dateNormalization';
import { resolveReportPayType, resolveWorkerPayType, syncPayTypeFields } from '../utils/payType';
import {
    applyDailyReportSiteSnapshotToReport,
    buildDailyReportSiteSnapshot,
    findDailyReportSite,
    DailyReportSiteSnapshot,
    DailyReportSiteSnapshotFallback,
} from '../utils/dailyReportSiteSnapshot';

export type { DailyReport, DailyReportWorker };

export interface DailyReportEditSession {
    date: string;
    version: string;
    reports: DailyReport[];
}

type DailyReportEditRequest = { action: 'open'; date: string } | {
    action: 'replace';
    date: string;
    version: string;
    reports: DailyReport[];
    deleteIds: string[];
};

type SiteSnapshotResolver = (report: DailyReportSiteSnapshotFallback & {
    siteId?: unknown;
    siteName?: unknown;
}) => Promise<DailyReportSiteSnapshot>;

export interface DailyReportWorkerRow {
    /** Present only for an editable list; not part of exports or scoped projections. */
    originalReport?: DailyReport;
    isSiteSupport?: boolean;
    reportId: string;
    isEmptyReport?: boolean;
    workerIndex?: number;
    date: string;
    teamId: string;
    teamName: string | undefined;
    siteId: string;
    siteName: string | undefined;
    siteAddress?: string | undefined;
    responsibleTeamId?: string | undefined;
    responsibleTeamName?: string | undefined;
    siteManagerId?: string | undefined;
    siteManagerName?: string | undefined;
    companyId?: string | undefined;
    companyName?: string | undefined;
    constructorCompanyId?: string | undefined;
    constructorCompanyName?: string | undefined;
    partnerId?: string | undefined;
    partnerName?: string | undefined;
    workerId: string;
    name?: string;
    workerName: string;
    role: string | undefined;
    status: 'attendance' | 'absent' | 'half';
    manDay: number;
    unitPrice: number;
    amount: number;
    payType: string | undefined;
    salaryModel: string | undefined;
    workContent: string | undefined;
    siteType: string;
    paymentType: string;
    createdAt: any;
    workerTeamName?: string | undefined;
    workerTeamId?: string | undefined;
    /** Current team catalog color projected by the scoped attendance endpoint. */
    workerTeamColorHex?: string | undefined;
}

export interface DailyReportWorkerBulkUpdateTarget {
    reportId: string;
    workerId: string;
    workerIndex?: number;
    updates: Partial<DailyReportWorker>;
}

export interface DailyReportWorkerBulkDeleteTarget {
    reportId: string;
    workerId: string;
    workerIndex?: number;
}

const toSnapshotText = (value: unknown): string | undefined => {
    const text = String(value ?? '').trim();
    return text || undefined;
};

export function toDailyReportWorkerRows(reports: readonly DailyReport[]): DailyReportWorkerRow[] {
    const rows: DailyReportWorkerRow[] = [];

    reports.forEach(report => {
        const reportWorkers = Array.isArray(report.workers) ? report.workers : [];

        if (reportWorkers.length === 0) {
            rows.push({
                reportId: report.id || '',
                isEmptyReport: true,
                date: report.date,
                teamId: report.teamId,
                teamName: report.teamName,
                siteId: report.siteId,
                siteName: report.siteName,
                ...(toSnapshotText((report as any).siteAddress) ? { siteAddress: toSnapshotText((report as any).siteAddress) } : {}),
                responsibleTeamId: report.responsibleTeamId ?? report.teamId,
                responsibleTeamName: report.responsibleTeamName ?? report.teamName,
                siteManagerId: toSnapshotText((report as any).siteManagerId),
                siteManagerName: toSnapshotText((report as any).siteManagerName),
                companyId: toSnapshotText(report.companyId),
                companyName: toSnapshotText(report.companyName),
                constructorCompanyId: toSnapshotText(report.constructorCompanyId),
                constructorCompanyName: toSnapshotText(report.constructorCompanyName),
                partnerId: toSnapshotText(report.partnerId),
                partnerName: toSnapshotText(report.partnerName),
                workerId: `__empty__:${report.id || `${report.date}:${report.siteId}:${report.teamId}`}`,
                workerName: '작업자 없음',
                role: undefined,
                status: 'absent',
                manDay: 0,
                unitPrice: 0,
                amount: 0,
                payType: undefined,
                salaryModel: undefined,
                workContent: report.workContent || '작업자 행이 없는 출력일보',
                siteType: toSnapshotText(report.siteType) || '',
                paymentType: toSnapshotText(report.paymentType) || '',
                createdAt: report.createdAt,
                workerTeamName: '',
                workerTeamId: '',
            });
            return;
        }

        reportWorkers.forEach((worker, workerIndex) => {
            const unitPrice = worker.unitPrice || 0;
            const resolvedPayType = resolveReportPayType(worker) || undefined;
            rows.push({
                isSiteSupport: (worker as DailyReportWorker & { isSiteSupport?: boolean }).isSiteSupport,
                reportId: report.id || '',
                workerIndex,
                date: report.date,
                teamId: report.teamId,
                teamName: report.teamName,
                siteId: report.siteId,
                siteName: report.siteName,
                ...(toSnapshotText((report as any).siteAddress) ? { siteAddress: toSnapshotText((report as any).siteAddress) } : {}),
                responsibleTeamId: report.responsibleTeamId ?? report.teamId,
                responsibleTeamName: report.responsibleTeamName ?? report.teamName,
                siteManagerId: toSnapshotText((report as any).siteManagerId),
                siteManagerName: toSnapshotText((report as any).siteManagerName),
                companyId: toSnapshotText(report.companyId),
                companyName: toSnapshotText(report.companyName),
                constructorCompanyId: toSnapshotText(report.constructorCompanyId),
                constructorCompanyName: toSnapshotText(report.constructorCompanyName),
                partnerId: toSnapshotText(report.partnerId),
                partnerName: toSnapshotText(report.partnerName),
                workerId: worker.workerId,
                workerName: worker.name,
                role: worker.role,
                status: worker.status,
                manDay: worker.manDay,
                unitPrice,
                amount: worker.manDay * unitPrice,
                payType: resolvedPayType,
                salaryModel: resolvedPayType,
                workContent: worker.workContent,
                // Read only saved snapshot values. Master-data fallback belongs to write paths.
                siteType: toSnapshotText(worker.siteType) || toSnapshotText(report.siteType) || '',
                paymentType: toSnapshotText(worker.paymentType) || toSnapshotText(report.paymentType) || '',
                createdAt: report.createdAt,
                workerTeamName: worker.workerTeamName,
                workerTeamId: worker.teamId,
                workerTeamColorHex: (worker as DailyReportWorker & { workerTeamColorHex?: string }).workerTeamColorHex,
            });
        });
    });

    return rows;
}

const createSiteSnapshotResolver = (): SiteSnapshotResolver => {
    let sitesPromise: Promise<any[]> | null = null;
    let teamsPromise: Promise<any[]> | null = null;
    let companiesPromise: Promise<any[]> | null = null;

    return async (report) => {
        const reportSiteId = toSnapshotText(report.siteId);
        const reportSiteName = toSnapshotText(report.siteName);
        if (!reportSiteId && !reportSiteName) {
            return buildDailyReportSiteSnapshot({ fallback: report });
        }

        if (!sitesPromise) {
            const { siteService } = await import('./siteService');
            sitesPromise = siteService.getSites();
        }
        if (!teamsPromise) {
            const { teamService } = await import('./teamService');
            teamsPromise = teamService.getTeams();
        }
        if (!companiesPromise) {
            const { companyService } = await import('./companyService');
            companiesPromise = companyService.getCompanies();
        }

        const [sites, teams, companies] = await Promise.all([sitesPromise, teamsPromise, companiesPromise]);
        const matchedSite = findDailyReportSite(sites, reportSiteId, reportSiteName);

        return buildDailyReportSiteSnapshot({
            site: matchedSite,
            siteId: reportSiteId,
            siteName: reportSiteName,
            teams,
            companies,
            fallback: report,
        });
    };
};

const enrichReportWithSiteSnapshot = async <T extends Partial<DailyReportInput> & {
    siteId?: unknown;
    siteName?: unknown;
    workers?: any[];
}>(
    report: T,
    resolveSiteSnapshot: SiteSnapshotResolver = createSiteSnapshotResolver()
): Promise<T> => {
    const snapshot = await resolveSiteSnapshot(report as any);
    return applyDailyReportSiteSnapshotToReport(report, snapshot);
};

const enrichReportsWithSiteSnapshots = async <T extends Partial<DailyReportInput> & {
    siteId?: unknown;
    siteName?: unknown;
    workers?: any[];
}>(reports: T[]): Promise<T[]> => {
    const resolveSiteSnapshot = createSiteSnapshotResolver();
    return Promise.all(reports.map(report => enrichReportWithSiteSnapshot(report, resolveSiteSnapshot)));
};

const normalizeReport = (report: Partial<DailyReport> & { date: string; teamId: string; siteId: string }): DailyReport => ({
    ...report,
    date: normalizeLooseDateText(report.date),
    workers: Array.isArray(report.workers)
        ? report.workers.map((worker) => syncPayTypeFields(worker, { returnUndefinedOnEmpty: true, priority: 'salaryModel' }))
        : [],
    totalManDay: report.totalManDay ?? 0,
    totalAmount: report.totalAmount ?? 0,
}) as DailyReport;

const filterReportsByParams = (reports: DailyReport[], params: {
    startDate?: string;
    endDate?: string;
    teamId?: string;
    siteId?: string;
}): DailyReport[] => {
    const normalizedStartDate = normalizeLooseDateString(params.startDate);
    const normalizedEndDate = normalizeLooseDateString(params.endDate);

    return reports.filter((report) => {
        const normalizedReportDate = normalizeLooseDateString(report.date);
        if (!normalizedReportDate) return false;
        if (normalizedStartDate && normalizedReportDate < normalizedStartDate) return false;
        if (normalizedEndDate && normalizedReportDate > normalizedEndDate) return false;
        if (params.teamId && report.teamId !== params.teamId) return false;
        if (params.siteId && report.siteId !== params.siteId) return false;
        return true;
    }).sort((a, b) => {
        const dateCompare = String(b.date ?? '').localeCompare(String(a.date ?? ''));
        if (dateCompare !== 0) return dateCompare;
        return String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));
    });
};

const notifyDailyReportSystemMessage = async (
    event: 'dailyReport.created' | 'dailyReport.updated' | 'dailyReport.deleted',
    report: DailyReport,
    beforeReport?: DailyReport | null,
    source = 'dailyReportService'
): Promise<void> => {
    let changeLog: any = null;
    const actionMap = {
        'dailyReport.created': 'created',
        'dailyReport.updated': 'updated',
        'dailyReport.deleted': 'deleted',
    } as const;

    try {
        const { dailyReportLogService } = await import('./dailyReportLogService');
        changeLog = await dailyReportLogService.createLog({
            action: actionMap[event],
            before: beforeReport || null,
            after: event === 'dailyReport.deleted' ? null : report,
            source,
        });
    } catch (error) {
        console.warn('[dailyReportService] daily report log failed:', error);
    }

    try {
        const { systemMessageService } = await import('./systemMessageService');
        await systemMessageService.notifyDailyReportEvent(event, report as any, changeLog || undefined);
    } catch (error) {
        console.warn('[dailyReportService] system message notification failed:', error);
    }
};

const applyReportEdits = (input: DailyReportEdits) => {
    const resolve = createSiteSnapshotResolver();
    return applyDailyReportEdits(input, report => enrichReportWithSiteSnapshot(report, resolve));
};

const requestEditor = async (request: DailyReportEditRequest): Promise<DailyReportEditSession> => {
    const call = httpsCallable<DailyReportEditRequest, DailyReportEditSession>(functions, 'dailyReportEditor');
    const { data } = await call(request);
    if (data?.date !== request.date || !data.version || !Array.isArray(data.reports)
        || data.reports.some(row => !row?.id || row.date !== request.date)
        || new Set(data.reports.map(row => row.id)).size !== data.reports.length) {
        throw new Error('서버에서 일보 원본을 확인할 수 없습니다. 다시 조회해 주세요.');
    }
    return { ...data, reports: data.reports.map(normalizeReport) };
};

export const dailyReportService = {
    addReport: async (report: DailyReportInput, feedback: 'auto' | 'silent' = 'auto'): Promise<string> => {
        const enriched = await enrichReportWithSiteSnapshot(report as any);
        const normalized = normalizeReport(enriched as any);
        const docId = await dailyReportFirestoreService.addReport(normalized as any);
        await dailyReportService._updateStats(normalized, 1);
        await notifyDailyReportSystemMessage('dailyReport.created', { ...normalized, id: docId } as DailyReport, null);
        if (feedback === 'auto') toast.saved('일보');
        return docId;
    },

    applyReportEdits,

    updateReport: async (id: string, updates: Partial<DailyReport>, original?: DailyReport): Promise<void> => {
        await applyReportEdits({ reportUpdates: [{ reportId: id, updates }], originalReports: original ? [original] : [] });
        toast.updated('일보');
    },

    addReportsBatch: async (reports: DailyReportInput[], feedback: 'auto' | 'silent' = 'auto'): Promise<void> => {
        const enriched = await enrichReportsWithSiteSnapshots(reports as any[]);
        const normalized = enriched.map(report => normalizeReport(report as any));
        const docIds = await dailyReportFirestoreService.saveReportsBatch(normalized as any[]);
        for (const [index, report] of normalized.entries()) {
            const reportWithId = { ...report, id: docIds[index] } as DailyReport;
            await dailyReportService._updateStats(report, 1);
            await notifyDailyReportSystemMessage('dailyReport.created', reportWithId, null, 'dailyReportBatch');
        }
        if (feedback === 'auto' && reports.length) toast.saved('일보', reports.length);
    },

    openEditor: async (date: string): Promise<DailyReportEditSession> => {
        if (!await usesTeamScopedReads()) {
            try {
                return await requestEditor({ action: 'open', date });
            } catch (error) {
                if ((error as { code?: string }).code !== 'functions/permission-denied') throw error;
            }
        }
        // Readers retain their existing query scope, without a version usable for editing.
        return { date, version: '', reports: await dailyReportService.getReports(date) };
    },

    replaceReports: async (
        session: DailyReportEditSession, reports: DailyReportInput[], deleteIds: string[]
    ): Promise<DailyReportEditSession> => {
        const { date, version } = session;
        const original = new Set(session.reports.map(row => row.id));
        const targets = new Set(deleteIds);
        if (!version || targets.size !== deleteIds.length || deleteIds.some(id => !id || !original.has(id))
            || session.reports.some(row => row.date !== date) || reports.some(row => row.date !== date)) {
            throw new Error('편집할 원본 일보를 확인할 수 없습니다. 다시 조회해 주세요.');
        }
        if (!reports.length && !deleteIds.length) return session;
        if (reports.length + deleteIds.length > 450) {
            throw new Error('한 번에 교체할 수 있는 일보는 삭제와 생성을 합해 450건까지입니다. 저장하지 않았습니다.');
        }
        const enriched = await enrichReportsWithSiteSnapshots(reports);
        try {
            return await requestEditor({
                action: 'replace', date, version, deleteIds,
                reports: enriched.map(report => normalizeReport(report as DailyReport)),
            });
        } catch (error) {
            const code = (error as { code?: string }).code;
            if (code === 'functions/aborted' || code === 'functions/already-exists') {
                throw new Error('다른 화면에서 일보가 변경됐습니다. 다시 조회해 주세요.');
            }
            if (code === 'functions/invalid-argument' || code === 'functions/permission-denied'
                || code === 'functions/failed-precondition' || code === 'functions/resource-exhausted') throw error;
            throw new Error('일보 저장 결과를 확인할 수 없습니다. 다시 조회해 주세요.');
        }
    },

    deleteReport: async (id: string, original?: DailyReport): Promise<void> => {
        await applyReportEdits({ deleteIds: [id], originalReports: original ? [original] : [] });
        toast.deleted('일보');
    },

    deleteReports: async (ids: string[], originals?: DailyReport[]): Promise<void> => {
        await applyReportEdits({ deleteIds: ids, originalReports: originals, source: 'dailyReportBulkDelete' });
    },

    getReport: async (id: string): Promise<DailyReport | null> => {
        const report = await dailyReportFirestoreService.getReport(id);
        return report ? normalizeReport(report as any) : null;
    },

    getReports: async (
        paramsOrDate: {
            startDate?: string;
            endDate?: string;
            teamId?: string;
            teamIds?: string[];
            siteId?: string;
            companyIds?: string[];
        } | string = {},
        legacyTeamId?: string,
        legacySiteId?: string
    ): Promise<DailyReport[]> => {
        const params = typeof paramsOrDate === 'string'
            ? { startDate: paramsOrDate, endDate: paramsOrDate, teamId: legacyTeamId, siteId: legacySiteId }
            : paramsOrDate;

        const normalized = {
            startDate: normalizeLooseDateText(params.startDate ?? params.endDate ?? ''),
            endDate: normalizeLooseDateText(params.endDate ?? params.startDate ?? ''),
            teamId: params.teamId,
            teamIds: Array.from(new Set((params.teamIds || []).map((value) => String(value ?? '').trim()).filter(Boolean))),
            siteId: params.siteId,
            companyIds: Array.from(new Set((params.companyIds || []).map((value) => String(value ?? '').trim()).filter(Boolean))),
        };

        const scoped = await getTeamScopedRows<DailyReport>('daily_reports', {
            ...(normalized.startDate ? { startDate: normalized.startDate } : {}),
            ...(normalized.endDate ? { endDate: normalized.endDate } : {}),
        });
        if (scoped !== null) return filterReportsByParams(scoped, normalized)
            .filter(report => !normalized.teamIds.length || normalized.teamIds.includes(String(report.teamId ?? '')))
            .filter(report => !normalized.companyIds.length || normalized.companyIds.includes(String(report.companyId ?? '')));

        if (normalized.companyIds.length > 0) {
            const reportsByCompany = await Promise.all(
                normalized.companyIds.map((companyId) => dailyReportFirestoreService.getReportsByClientCompany(companyId))
            );
            const uniqueReports = new Map<string, DailyReport>();
            reportsByCompany.flat().forEach((report) => {
                const id = String(report.id || '').trim();
                if (id) uniqueReports.set(id, report as DailyReport);
            });
            return filterReportsByParams(Array.from(uniqueReports.values()), normalized);
        }

        if (normalized.teamIds.length > 0) {
            const hasDateRange = !!normalized.startDate && !!normalized.endDate;
            const reportsByTeam = await Promise.all(normalized.teamIds.map((teamId) => {
                if (hasDateRange) {
                    return dailyReportFirestoreService.getReportsByRange({
                        startDate: normalized.startDate,
                        endDate: normalized.endDate,
                        teamId,
                        siteId: normalized.siteId,
                    });
                }
                return dailyReportFirestoreService.getReportsByTeam(teamId);
            }));
            const uniqueReports = new Map<string, DailyReport>();
            reportsByTeam.flat().forEach((report) => {
                const id = String(report.id || '').trim();
                if (id) uniqueReports.set(id, report as DailyReport);
            });
            return filterReportsByParams(Array.from(uniqueReports.values()), normalized)
                .filter((report) => normalized.teamIds.includes(String(report.teamId ?? '').trim()));
        }

        const hasDateRange = !!normalized.startDate && !!normalized.endDate;
        if (hasDateRange) {
            if (normalized.startDate === normalized.endDate) {
                const daily = await dailyReportFirestoreService.getReportsByDate(normalized.startDate);
                return filterReportsByParams(daily as DailyReport[], normalized);
            }

            const ranged = await dailyReportFirestoreService.getReportsByRange({
                startDate: normalized.startDate,
                endDate: normalized.endDate,
                teamId: normalized.teamId,
                siteId: normalized.siteId,
            });
            return filterReportsByParams(ranged as DailyReport[], normalized);
        }

        const all = await dailyReportService.getAllReports();
        return filterReportsByParams(all, normalized);
    },

    getReportsList: async (): Promise<DailyReport[]> => {
        return dailyReportService.getReports();
    },

    getAllReports: async (): Promise<DailyReport[]> => {
        const scoped = await getTeamScopedRows<DailyReport>('daily_reports');
        if (scoped !== null) return scoped;
        const snapshots = await getDocs(collection(db, 'daily_reports'));
        return snapshots.docs.map(snapshot => normalizeReport({ ...(snapshot.data() as any), id: snapshot.id }));
    },

    _updateStats: async (report: DailyReport, multiplier: number) => {
        try {
            const { manpowerService } = await import('./manpowerService');
            const { teamService } = await import('./teamService');
            const { siteService } = await import('./siteService');
            const { companyService } = await import('./companyService');

            const promises: Promise<any>[] = [];
            const totalManDay = report.totalManDay || 0;

            report.workers.forEach(worker => {
                if (worker.workerId && !worker.workerId.startsWith('unknown') && worker.manDay > 0) {
                    promises.push(manpowerService.incrementManDay(worker.workerId, worker.manDay * multiplier));
                }
            });

            if (totalManDay > 0 && report.teamId) {
                promises.push(teamService.incrementManDay(report.teamId, totalManDay * multiplier));
            }

            if (totalManDay > 0 && report.siteId) {
                promises.push(siteService.incrementManDay(report.siteId, totalManDay * multiplier));
            }

            const clientCompanyId = toSnapshotText(report.companyId);
            if (totalManDay > 0 && clientCompanyId) {
                promises.push(companyService.incrementManDay(clientCompanyId, totalManDay * multiplier));
            }

            const constructorCompanyId = toSnapshotText(report.constructorCompanyId);
            if (totalManDay > 0 && constructorCompanyId) {
                promises.push(companyService.incrementConstructorManDay(constructorCompanyId, totalManDay * multiplier));
            }

            const partnerId = toSnapshotText(report.partnerId);
            if (totalManDay > 0 && partnerId) {
                promises.push(companyService.incrementPartnerManDay(partnerId, totalManDay * multiplier));
            }

            const results = await Promise.allSettled(promises);
            results.forEach((result) => {
                if (result.status === 'rejected') {
                    console.warn('[dailyReportService] cumulative man-day update failed:', result.reason);
                }
            });
        } catch (error) {
            console.warn('[dailyReportService] _updateStats failed (ignored):', error);
        }
    },

    getWorkerRows: async (params: {
        includeOriginal?: boolean;
        includeSiteSupport?: boolean;
        withSiteDirectory?: boolean;
        startDate?: string;
        endDate?: string;
        teamId?: string;
        teamIds?: string[];
        siteId?: string;
        companyIds?: string[];
    } = {}): Promise<DailyReportWorkerRow[]> => {
        const siteReports = params.includeSiteSupport
            ? await getTeamScopedRows<DailyReport>('site_work_reports', { startDate: params.startDate, endDate: params.endDate }, { withSiteDirectory: params.withSiteDirectory })
            : null;
        const reports = siteReports ?? await dailyReportService.getReports(params);
        const rows = toDailyReportWorkerRows(reports);
        if (params.includeOriginal && !siteReports) {
            const byId = new Map(reports.map(report => [report.id, report]));
            rows.forEach(row => { row.originalReport = byId.get(row.reportId); });
        }
        return rows;
    },

    getReportWorkerRowsByRange: async (params: { includeOriginal?: boolean; startDate: string; endDate: string; teamId?: string; teamIds?: string[]; siteId?: string }) => {
        return dailyReportService.getWorkerRows(params);
    },

    getReportsByRange: async (startDate: string, endDate: string, teamId?: string, siteId?: string): Promise<DailyReport[]> => {
        return dailyReportService.getReports({ startDate, endDate, teamId, siteId });
    },

    checkReportExists: async (date: string, teamId: string, siteId: string): Promise<boolean> => {
        const reports = await dailyReportService.getReports(date, teamId, siteId);
        return reports.length > 0;
    },

    getReportsBySite: async (siteId: string): Promise<DailyReport[]> => {
        const normalizedTargetSiteId = String(siteId ?? '').trim();
        if (!normalizedTargetSiteId) return [];

        const reports = await dailyReportService.getAllReports();

        // 현장 ID 체계가 바뀐 경우(legacyId <-> id)에도 과거 일보를 함께 조회한다.
        const { siteService } = await import('./siteService');
        const allSites = await siteService.getSites();

        const candidateSiteIds = new Set<string>();
        const candidateSiteNames = new Set<string>();
        candidateSiteIds.add(normalizedTargetSiteId);

        let expanded = true;
        while (expanded) {
            expanded = false;
            for (const site of allSites) {
                const id = String(site.id ?? '').trim();
                const legacyId = String(site.legacyId ?? '').trim();
                if (!id && !legacyId) continue;

                const isLinked = (id && candidateSiteIds.has(id)) || (legacyId && candidateSiteIds.has(legacyId));
                if (!isLinked) continue;

                if (id && !candidateSiteIds.has(id)) {
                    candidateSiteIds.add(id);
                    expanded = true;
                }
                if (legacyId && !candidateSiteIds.has(legacyId)) {
                    candidateSiteIds.add(legacyId);
                    expanded = true;
                }

                const name = String(site.name ?? '').trim();
                if (name) candidateSiteNames.add(name);
            }
        }

        return reports.filter((report) => {
            const reportSiteId = String(report.siteId ?? '').trim();
            if (reportSiteId && candidateSiteIds.has(reportSiteId)) return true;

            // 일부 구 데이터가 siteId가 비정상인 경우를 대비해 siteName도 보조 매칭한다.
            const reportSiteName = String(report.siteName ?? '').trim();
            return !!reportSiteName && candidateSiteNames.has(reportSiteName);
        });
    },

    syncReportsSalaryModel: async (): Promise<{ updated: number; errors: string[] }> => {
        const errors: string[] = [];
        let updated = 0;

        try {
            const { manpowerService } = await import('./manpowerService');
            const workers = await manpowerService.getWorkers(true);
            const workerMap = new Map(
                workers
                    .filter(worker => worker.id)
                    .map(worker => [
                        String(worker.id),
                        {
                            payType: resolveWorkerPayType(worker) || undefined,
                            salaryModel: resolveWorkerPayType(worker) || undefined,
                        },
                    ])
            );

            const reports = await dailyReportService.getAllReports();
            for (const report of reports) {
                if (!report.id) continue;

                let changed = false;
                const nextWorkers = report.workers.map(worker => {
                    const current = workerMap.get(String(worker.workerId));
                    if (!current) return worker;

                    const nextPayType = resolveReportPayType(worker, current) || undefined;
                    const nextSalaryModel = nextPayType;
                    if (nextPayType !== worker.payType || nextSalaryModel !== worker.salaryModel) {
                        changed = true;
                    }

                    return {
                        ...worker,
                        payType: nextPayType,
                        salaryModel: nextSalaryModel,
                    };
                });

                if (!changed) continue;

                await applyReportEdits({
                    reportUpdates: [{ reportId: report.id, updates: { workers: nextWorkers } }],
                    originalReports: [report], source: 'salaryModelSync',
                });
                updated += 1;
            }
        } catch (error) {
            console.error('Error syncing daily report salary models:', error);
            errors.push(String(error));
        }

        return { updated, errors };
    },

    getLastReportDate: async (teamId: string): Promise<string | null> => {
        const reports = await dailyReportFirestoreService.getReportsByTeam(teamId, 1);
        return reports.length > 0 ? reports[0].date : null;
    },

    addWorkerToReport: async (
        date: string,
        teamId: string,
        teamName: string,
        siteId: string,
        siteName: string,
        worker: DailyReportWorkerInput,
        extraFields: Partial<DailyReport> = {}
    ): Promise<void> => {
        const reports = await dailyReportService.getReports({ startDate: date, endDate: date, teamId, siteId });
        const report = reports[0];

        if (!report) {
            await dailyReportService.addReport({
                ...extraFields,
                date,
                teamId,
                teamName,
                siteId,
                siteName,
                workers: [worker],
                totalManDay: worker.manDay || 0,
                totalAmount: (worker.manDay || 0) * (worker.unitPrice || 0),
            });
            return;
        }

        const updatedWorkers = [...report.workers];
        const existingIndex = updatedWorkers.findIndex(existingWorker => existingWorker.workerId === worker.workerId);
        if (existingIndex >= 0) {
            updatedWorkers[existingIndex] = syncPayTypeFields({ ...updatedWorkers[existingIndex], ...worker } as DailyReportWorker, { returnUndefinedOnEmpty: true, priority: 'salaryModel' });
        } else {
            updatedWorkers.push(syncPayTypeFields(worker as DailyReportWorker, { returnUndefinedOnEmpty: true, priority: 'salaryModel' }));
        }

        const totalManDay = updatedWorkers.reduce((sum, currentWorker) => sum + (currentWorker.manDay || 0), 0);
        const totalAmount = updatedWorkers.reduce((sum, currentWorker) => sum + ((currentWorker.manDay || 0) * (currentWorker.unitPrice || 0)), 0);
        await dailyReportService.updateReport(report.id as string, {
            ...extraFields,
            workers: updatedWorkers,
            totalManDay,
            totalAmount,
        }, report);
    },

    bulkUpdateWorkersInReports: async (targets: DailyReportWorkerBulkUpdateTarget[]) => {
        const result = await applyReportEdits({ workerUpdates: targets, source: 'dailyReportBulkUpdate' });
        return { updatedReportCount: result.updatedReportCount, updatedWorkerCount: result.updatedWorkerCount };
    },

    deleteWorkersFromReports: async (targets: DailyReportWorkerBulkDeleteTarget[]) => {
        const { deletedReportCount, updatedReportCount, deletedWorkerCount } = await applyReportEdits({
            workerDeletes: targets, source: 'dailyReportBulkDelete',
        });
        return { deletedReportCount, updatedReportCount, deletedWorkerCount };
    },

    updateWorkerInReport: async (
        reportId: string, workerId: string, updates: Partial<DailyReportWorker>, workerIndex?: number,
        reportUpdates: Partial<DailyReport> = {}, original?: DailyReport,
    ): Promise<void> => {
        await applyReportEdits({
            reportUpdates: [{ reportId, updates: reportUpdates }],
            workerUpdates: [{ reportId, workerId, updates, workerIndex }],
            originalReports: original ? [original] : [],
        });
        toast.updated('일보');
    },

    removeWorkerFromReport: async (
        reportId: string, workerId: string, workerIndex?: number, original?: DailyReport,
    ): Promise<void> => {
        await applyReportEdits({
            workerDeletes: [{ reportId, workerId, workerIndex }],
            originalReports: original ? [original] : [],
        });
    },

    moveWorkerBetweenReports: async (
        source: DailyReport, target: DailyReport, workerId: string, workerIndex?: number,
    ): Promise<void> => {
        const index = workerIndex ?? source.workers.findIndex(worker => worker.workerId === workerId);
        const worker = source.workers[index];
        if (!source.id || !target.id || source.id === target.id || source.date !== target.date
            || !workerId || workerId.startsWith('unknown_support_') || worker?.role === '팀' || worker?.workerId !== workerId) {
            throw new Error('이동할 작업자와 날짜, 원본 일보를 확인해 주세요.');
        }
        if (target.workers.some(row => row.workerId === workerId)) {
            throw new Error('대상 일보에 이미 같은 작업자가 있습니다. 두 일보의 공수를 확인해 주세요.');
        }
        await applyReportEdits({
            workerDeletes: [{ reportId: source.id, workerId, workerIndex: index }],
            reportUpdates: [{ reportId: target.id, updates: { workers: [...target.workers, worker] } }],
            originalReports: [source, target], source: 'dailyReportWorkerMove',
        });
    },

    getDBStats: async () => {
        return dailyReportFirestoreService.getDBStats();
    },

    addWorkersToReportBatch: async (params: {
        date: string;
        teamId: string;
        teamName: string;
        siteId: string;
        siteName: string;
        workers: DailyReportWorker[];
    }) => {
        const siteSnapshot = await createSiteSnapshotResolver()({
            siteId: params.siteId,
            siteName: params.siteName,
        });
        const nextWorkers = params.workers.map(worker => syncPayTypeFields({
            ...worker,
            siteType: siteSnapshot.siteType,
            paymentType: siteSnapshot.paymentType,
        } as DailyReportWorker, { returnUndefinedOnEmpty: true, priority: 'salaryModel' }));

        const reports = await dailyReportService.getReports({
            startDate: params.date,
            endDate: params.date,
            teamId: params.teamId,
            siteId: params.siteId,
        });
        const report = reports[0];

        if (!report?.id) {
            await dailyReportService.addReport({
                date: params.date,
                teamId: params.teamId,
                teamName: params.teamName,
                siteId: params.siteId,
                siteName: params.siteName,
                siteType: siteSnapshot.siteType,
                paymentType: siteSnapshot.paymentType,
                workers: nextWorkers,
                totalManDay: nextWorkers.reduce((sum, worker) => sum + (worker.manDay || 0), 0),
                totalAmount: nextWorkers.reduce((sum, worker) => sum + ((worker.manDay || 0) * (worker.unitPrice || 0)), 0),
            });
            return;
        }

        const mergedWorkers = [...report.workers];
        nextWorkers.forEach(newWorker => {
            const index = mergedWorkers.findIndex(worker => worker.workerId === newWorker.workerId);
            if (index >= 0) {
                mergedWorkers[index] = syncPayTypeFields({
                    ...mergedWorkers[index],
                    ...newWorker,
                } as DailyReportWorker, { returnUndefinedOnEmpty: true, priority: 'salaryModel' });
            } else {
                mergedWorkers.push(newWorker);
            }
        });

        await dailyReportService.updateReport(report.id, {
            teamName: params.teamName,
            siteName: params.siteName,
            siteType: siteSnapshot.siteType,
            paymentType: siteSnapshot.paymentType,
            workers: mergedWorkers,
            totalManDay: mergedWorkers.reduce((sum, worker) => sum + (worker.manDay || 0), 0),
            totalAmount: mergedWorkers.reduce((sum, worker) => sum + ((worker.manDay || 0) * (worker.unitPrice || 0)), 0),
        }, report);
    },
};


