import { accommodationFirestoreService } from './accommodationFirestoreService';
import { accommodationAssignmentService } from './accommodationAssignmentService';
import { accommodationBillingTargetService } from './accommodationBillingTargetService';
import { supportCancellationLogService } from './supportCancellationLogService';
import { applyAccommodationTerminationHistory, getAccommodationStatusForMonth, isAccommodationContractInMonth, isAccommodationExpenseAfterEnd } from '../utils/accommodationLifecycle';
import { isAccommodationAssignmentInMonth } from '../utils/accommodationStatusScope';
import { Accommodation, UtilityRecord } from '../types/accommodation';
import { AccommodationAssignment } from '../types/accommodationAssignment';
import { DEFAULT_SUPPORT_BILLING_START_DATE, isSupportBillingMonthEnabled, minIsoDate } from '../utils/supportBillingPeriod';
import {
    buildAccommodationUtilityRecordId,
    dedupeAccommodationUtilityRecords,
    dedupeAccommodationUtilityRecordWrites,
} from '../utils/accommodationUtilityDeduplication';

const makeId = (prefix: string): string => {
    const c = typeof crypto !== 'undefined' ? crypto : undefined;
    if (c && typeof c.randomUUID === 'function') {
        return c.randomUUID();
    }
    return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
};

const getMonthPaymentDate = (yearMonth: string, rawDay?: number): string | undefined => {
    const matched = /^(\d{4})-(\d{2})$/.exec(String(yearMonth ?? '').trim());
    const paymentDay = Number(rawDay ?? 0);
    if (!matched || !Number.isFinite(paymentDay) || paymentDay <= 0) return undefined;

    const year = Number(matched[1]);
    const month = Number(matched[2]);
    const lastDay = new Date(year, month, 0).getDate();
    const day = Math.min(Math.max(1, Math.floor(paymentDay)), lastDay);
    return `${matched[1]}-${matched[2]}-${String(day).padStart(2, '0')}`;
};

const normalizeUtilityMemo = (value: unknown): string => {
    if (typeof value !== 'string') return '';
    return value.trim() ? value : '';
};

const getStoredUtilityCostOrDefault = (
    existingCosts: Partial<UtilityRecord['costs']>,
    field: keyof UtilityRecord['costs'],
    fallback: number
): number => {
    const stored = existingCosts[field];
    if (stored === undefined || stored === null) return fallback;
    const amount = Number(stored);
    return Number.isFinite(amount) ? amount : 0;
};

const buildUtilityRecord = (
    accommodation: Accommodation,
    yearMonth: string,
    existing?: Partial<UtilityRecord> | null
): UtilityRecord => {
    const existingCosts = existing?.costs ?? ({} as Partial<UtilityRecord['costs']>);
    const costProfile = accommodation.costProfile;
    const fixedElectricity = costProfile?.electricity === 'fixed' ? Number(costProfile.fixedElectricity ?? 0) || 0 : 0;
    const fixedGas = costProfile?.gas === 'fixed' ? Number(costProfile.fixedGas ?? 0) || 0 : 0;
    const fixedWater = costProfile?.water === 'fixed' ? Number(costProfile.fixedWater ?? 0) || 0 : 0;
    const fixedInternet = costProfile?.internet === 'fixed' ? Number(costProfile.fixedInternet ?? 0) || 0 : 0;
    const fixedMaintenance = costProfile?.maintenance === 'fixed' ? Number(costProfile.fixedMaintenance ?? 0) || 0 : 0;
    const rent = getStoredUtilityCostOrDefault(
        existingCosts,
        'rent',
        Number(accommodation.contract?.monthlyRent ?? 0) || 0
    );
    const electricity = getStoredUtilityCostOrDefault(existingCosts, 'electricity', fixedElectricity);
    const gas = getStoredUtilityCostOrDefault(existingCosts, 'gas', fixedGas);
    const water = getStoredUtilityCostOrDefault(existingCosts, 'water', fixedWater);
    const internet = getStoredUtilityCostOrDefault(existingCosts, 'internet', fixedInternet);
    const maintenance = getStoredUtilityCostOrDefault(existingCosts, 'maintenance', fixedMaintenance);
    const other = getStoredUtilityCostOrDefault(existingCosts, 'other', 0);
    const total = rent + electricity + gas + water + internet + maintenance + other;
    const paymentDay = accommodation.contract?.rentPayDate ?? accommodation.contract?.paymentDay;
    const defaultPaymentDate = getMonthPaymentDate(yearMonth, paymentDay);

    return {
        id: String(existing?.id ?? buildAccommodationUtilityRecordId(accommodation.id, yearMonth)),
        accommodationId: accommodation.id,
        accommodationName: accommodation.name,
        yearMonth,
        costs: {
            rent,
            electricity,
            gas,
            water,
            internet,
            maintenance,
            other,
            total
        },
        paymentDate: existing?.paymentDate || defaultPaymentDate,
        paymentStatus: existing?.paymentStatus ?? 'unpaid',
        memo: normalizeUtilityMemo(existing?.memo),
        electricityBillImport: existing?.electricityBillImport,
        gasBillImport: existing?.gasBillImport,
        waterBillImport: existing?.waterBillImport,
        billingSyncPending: existing?.billingSyncPending,
        isAnomaly: existing?.isAnomaly,
        createdAt: existing?.createdAt,
        updatedAt: existing?.updatedAt
    };
};

const isAccommodationBillableForMonth = (accommodation: Accommodation, yearMonth: string, savedRecord?: UtilityRecord): boolean => {
    if (getAccommodationStatusForMonth(accommodation, yearMonth, savedRecord) !== 'active') return false;

    return isAccommodationContractInMonth(accommodation, yearMonth);
};

const loadAccommodations = async (status?: 'active' | 'inactive'): Promise<Accommodation[]> => {
    const rooms = await accommodationFirestoreService.listAccommodations(status);
    if (!rooms.some(room => room.status === 'inactive' && !room.endedDate && !room.billingEndYearMonth)) return rooms;
    const logs = await supportCancellationLogService.getLogsByResourceType('accommodation');
    return applyAccommodationTerminationHistory(rooms, logs);
};

const assertUtilityRecordsWithinPeriod = async (records: Array<Partial<UtilityRecord>>) => {
    const ids = [...new Set(records.map(record => String(record.accommodationId ?? '').trim()).filter(Boolean))];
    const rooms = await Promise.all(ids.map(id => accommodationFirestoreService.getAccommodation(id)));
    records.forEach(record => {
        const room = rooms.find(value => value?.id === record.accommodationId);
        if (room && isAccommodationExpenseAfterEnd(room, record.yearMonth || '')) {
            throw new Error('종료월 이후에는 숙소 경비를 저장할 수 없습니다. 새로고침해 주세요.');
        }
    });
};

export const accommodationService = {
    listAllAccommodations: async (status?: 'active' | 'inactive') => {
        return loadAccommodations(status);
    },

    getAccommodations: async (status?: 'active' | 'inactive') => {
        return loadAccommodations(status);
    },

    getAccommodation: async (id: string) => {
        return accommodationFirestoreService.getAccommodation(id);
    },

    addAccommodation: async (data: Omit<Accommodation, 'id'>) => {
        const id = makeId('accommodation');
        const next = { ...data, id } as Accommodation;
        await accommodationFirestoreService.saveAccommodation(next);
        return next;
    },

    createAccommodation: async (data: Omit<Accommodation, 'id'>) => {
        return accommodationService.addAccommodation(data);
    },

    updateAccommodation: async (id: string, data: Partial<Accommodation>) => {
        if ('status' in data || 'contract' in data || 'endedDate' in data || 'billingEndYearMonth' in data) {
            const { saveAccommodationAndCleanupExpenses } = await import('./accommodationTerminationCleanupService');
            await saveAccommodationAndCleanupExpenses(id, data);
            return;
        }
        await accommodationFirestoreService.saveAccommodation({ ...data, id } as Accommodation);
    },

    deleteAccommodation: async (id: string) => {
        await accommodationFirestoreService.deleteAccommodation(id);
    },

    listAllUtilityRecords: async (yearMonth?: string) => {
        const records = await accommodationFirestoreService.listUtilityRecords(yearMonth);
        return dedupeAccommodationUtilityRecords(records);
    },

    getSavedUtilityRecord: async (accommodationId: string, yearMonth: string): Promise<UtilityRecord | null> => {
        const normalizedAccommodationId = String(accommodationId ?? '').trim();
        if (!normalizedAccommodationId || !/^\d{4}-\d{2}$/.test(String(yearMonth ?? '').trim())) return null;
        const records = dedupeAccommodationUtilityRecords(
            await accommodationFirestoreService.listUtilityRecords(yearMonth)
        );
        return records.find((record) => String(record.accommodationId ?? '').trim() === normalizedAccommodationId) ?? null;
    },

    getMonthlyLedger: async (yearMonth: string): Promise<UtilityRecord[]> => {
        const [accommodations, utilityRecords, billingTargets] = await Promise.all([
            loadAccommodations(),
            accommodationFirestoreService.listUtilityRecords(yearMonth),
            accommodationBillingTargetService.listTargets()
        ]);

        const existingByAccommodationId = new Map<string, UtilityRecord>();
        dedupeAccommodationUtilityRecords(utilityRecords).forEach((record) => {
            const key = String(record.accommodationId ?? '').trim();
            if (key) {
                existingByAccommodationId.set(key, record);
            }
        });

        const rows = accommodations
            .filter((accommodation) => {
                const savedRecord = existingByAccommodationId.get(String(accommodation.id).trim());
                return isSupportBillingMonthEnabled(yearMonth, DEFAULT_SUPPORT_BILLING_START_DATE)
                    && isAccommodationBillableForMonth(accommodation, yearMonth, savedRecord);
            })
            .map(accommodation => {
                const accommodationId = String(accommodation.id ?? '').trim();
                const savedRecord = existingByAccommodationId.get(accommodationId);
                if (savedRecord) return { accommodation, savedRecord, needsHistoricalAssignment: false };

                const accommodationName = String(accommodation.name ?? '').trim();
                const firstBillingTargetStart = minIsoDate(
                    ...billingTargets
                        .filter((target) => {
                            const targetAccommodationId = String(target.accommodationId ?? '').trim();
                            const targetAccommodationName = String(target.accommodationName ?? '').trim();
                            return (
                                (accommodationId && targetAccommodationId === accommodationId) ||
                                (accommodationName && targetAccommodationName === accommodationName)
                            );
                        })
                        .map((target) => target.startDate)
                );
                // A later separate billing target cannot hide an earlier month that used the actual assignment.
                return { accommodation, savedRecord, needsHistoricalAssignment: !isSupportBillingMonthEnabled(yearMonth, firstBillingTargetStart) };
            });
        const assignments = rows.some(row => row.needsHistoricalAssignment)
            ? await accommodationAssignmentService.getAllAssignments()
            : [];
        const assignedRoomIds = new Set(assignments
            .filter(assignment => isAccommodationAssignmentInMonth(assignment, yearMonth))
            .map(assignment => String(assignment.accommodationId ?? '').trim()));
        return rows
            .filter(({ accommodation, needsHistoricalAssignment }) => !needsHistoricalAssignment
                || assignedRoomIds.has(String(accommodation.id).trim()))
            .map(({ accommodation, savedRecord }) => buildUtilityRecord(accommodation, yearMonth, savedRecord));
    },

    saveUtilityRecord: async (data: Partial<UtilityRecord> & { id?: string }) => {
        const accommodationId = String(data.accommodationId ?? '').trim();
        const yearMonth = String(data.yearMonth ?? '').trim();
        if (!accommodationId || !/^\d{4}-\d{2}$/.test(yearMonth)) {
            throw new Error('공과금 대장 저장에는 숙소와 yyyy-MM 형식의 대장 월이 필요합니다.');
        }
        const id = data.id
            ? String(data.id)
            : buildAccommodationUtilityRecordId(accommodationId, yearMonth);
        await assertUtilityRecordsWithinPeriod([data]);
        await accommodationFirestoreService.saveUtilityRecord({ ...data, id } as Partial<UtilityRecord> & { id: string });
    },

    saveUtilityRecords: async (records: Array<Partial<UtilityRecord> & { id?: string }>) => {
        // Validate the complete request before deduplication or any Firestore write.
        const validated = records.map(record => {
            const accommodationId = String(record.accommodationId ?? '').trim();
            const yearMonth = String(record.yearMonth ?? '').trim();
            if (!accommodationId || !/^\d{4}-(0[1-9]|1[0-2])$/.test(yearMonth)) {
                throw new Error('공과금 대장의 숙소와 월을 확인해 주세요. 저장하지 않았습니다.');
            }
            if (record.costs && Object.values(record.costs).some(value => typeof value !== 'number' || !Number.isFinite(value))) {
                throw new Error('공과금 대장 금액을 확인해 주세요. 저장하지 않았습니다.');
            }
            const id = String(record.id || buildAccommodationUtilityRecordId(accommodationId, yearMonth)).trim();
            if (!id || id.includes('/')) throw new Error('공과금 대장 ID를 확인해 주세요. 저장하지 않았습니다.');
            return { ...record, accommodationId, yearMonth, id };
        });
        await assertUtilityRecordsWithinPeriod(validated);
        await accommodationFirestoreService.saveUtilityRecords(dedupeAccommodationUtilityRecordWrites(validated));
    },

    replaceUtilityRecord: async (record: UtilityRecord) => {
        await assertUtilityRecordsWithinPeriod([record]);
        await accommodationFirestoreService.replaceUtilityRecord(record);
    },

    deleteUtilityRecord: async (id: string) => {
        await accommodationFirestoreService.deleteUtilityRecord(id);
    },

    getLatestUtilityRecord: async (accommodationId: string) => {
        return accommodationFirestoreService.getLatestUtilityRecord(accommodationId);
    },

    listAssignments: async (accommodationId: string): Promise<AccommodationAssignment[]> => {
        return accommodationAssignmentService.getAssignmentsByAccommodation(accommodationId);
    },

    getAssignments: async (accommodationId?: string): Promise<AccommodationAssignment[]> => {
        if (accommodationId) {
            return accommodationAssignmentService.getAssignmentsByAccommodation(accommodationId);
        }
        return accommodationAssignmentService.getAllAssignments();
    }
};
