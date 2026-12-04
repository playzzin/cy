import type { UtilityRecord } from '../types/accommodation';
import { Timestamp } from '../types/timestamp';
import { accommodationFirestoreService } from './accommodationFirestoreService';
import { accommodationService } from './accommodationService';
import { accommodationBillingTargetService } from './accommodationBillingTargetService';
import { accommodationAssignmentService } from './accommodationAssignmentService';
import { supportCancellationLogService } from './supportCancellationLogService';
import type { Accommodation } from '../types/accommodation';
import type { SupportCancellationLog } from '../types/supportCancellationLog';

jest.mock('./supportCancellationLogService', () => ({ supportCancellationLogService: { getLogsByResourceType: jest.fn(async () => []) } }));

jest.mock('./accommodationFirestoreService', () => ({
    accommodationFirestoreService: {
        listAccommodations: jest.fn(),
        listUtilityRecords: jest.fn(),
        saveAccommodation: jest.fn(),
        deleteAccommodation: jest.fn(),
        getAccommodation: jest.fn(),
        saveUtilityRecord: jest.fn(),
        saveUtilityRecords: jest.fn(),
        replaceUtilityRecord: jest.fn(),
        deleteUtilityRecord: jest.fn(),
        getLatestUtilityRecord: jest.fn(),
    },
}));

jest.mock('./accommodationAssignmentService', () => ({
    accommodationAssignmentService: {
        getAssignmentsByAccommodation: jest.fn(),
        getAllAssignments: jest.fn(),
    },
}));

jest.mock('./accommodationBillingTargetService', () => ({
    accommodationBillingTargetService: {
        listTargets: jest.fn(),
    },
}));

const mockedListUtilityRecords = accommodationFirestoreService.listUtilityRecords as jest.MockedFunction<
    typeof accommodationFirestoreService.listUtilityRecords
>;
const mockedListAccommodations = accommodationFirestoreService.listAccommodations as jest.MockedFunction<
    typeof accommodationFirestoreService.listAccommodations
>;
const mockedListBillingTargets = accommodationBillingTargetService.listTargets as jest.MockedFunction<
    typeof accommodationBillingTargetService.listTargets
>;
const mockedSaveUtilityRecord = accommodationFirestoreService.saveUtilityRecord as jest.MockedFunction<
    typeof accommodationFirestoreService.saveUtilityRecord
>;
const mockedReplaceUtilityRecord = accommodationFirestoreService.replaceUtilityRecord as jest.MockedFunction<
    typeof accommodationFirestoreService.replaceUtilityRecord
>;
const mockedDeleteUtilityRecord = accommodationFirestoreService.deleteUtilityRecord as jest.MockedFunction<
    typeof accommodationFirestoreService.deleteUtilityRecord
>;

const buildRecord = (patch: Partial<UtilityRecord> = {}): UtilityRecord => ({
    id: 'legacy-id',
    accommodationId: 'room/204',
    accommodationName: '204호',
    yearMonth: '2026-06',
    costs: {
        rent: 0,
        electricity: 19370,
        gas: 0,
        water: 0,
        internet: 0,
        maintenance: 0,
        other: 0,
        total: 19370,
    },
    paymentStatus: 'unpaid',
    ...patch,
});

describe('accommodationService saved utility ledger boundary', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.mocked(accommodationFirestoreService.getAccommodation).mockResolvedValue(null);
        mockedSaveUtilityRecord.mockResolvedValue(undefined);
        mockedListBillingTargets.mockResolvedValue([]);
        jest.mocked(accommodationAssignmentService.getAllAssignments).mockResolvedValue([]);
        jest.mocked(supportCancellationLogService.getLogsByResourceType).mockResolvedValue([]);
    });

    it('종료일과 처리 이력이 없는 기존 숙소도 저장된 계약기간 내 월별 경비를 유지한다', async () => {
        mockedListAccommodations.mockResolvedValue([{
            id: 'room/204', name: '검증숙소', status: 'inactive',
            contract: { startDate: '', endDate: '2026-11-10', monthlyRent: 500000 },
        } as Accommodation]);
        mockedListUtilityRecords.mockImplementation(async yearMonth => yearMonth === '2026-10'
            ? [buildRecord({ yearMonth, costs: { ...buildRecord().costs, rent: 450000 } })] : []);
        const records = await accommodationService.getMonthlyLedger('2026-10');
        expect(records).toHaveLength(1);
        expect(records[0].costs.rent).toBe(450000);
        expect(await accommodationService.getMonthlyLedger('2026-09')).toEqual([]);
        mockedListUtilityRecords.mockResolvedValue([buildRecord({ yearMonth: '2026-12' })]);
        expect(await accommodationService.getMonthlyLedger('2026-12')).toEqual([]);
        expect(accommodationFirestoreService.saveAccommodation).not.toHaveBeenCalled();
        expect(mockedSaveUtilityRecord).not.toHaveBeenCalled();
    });

    it('11월 처리·만기여도 비용 종료월을 10월로 지정하면 10월 비용을 유지하고 11월부터 제외한다', async () => {
        const ended = { id: 'room/204', name: '검증숙소', status: 'inactive',
            contract: { startDate: '2026-01-01', endDate: '2026-11-10', monthlyRent: 500000 } } as Accommodation;
        mockedListAccommodations.mockResolvedValue([ended]);
        mockedListUtilityRecords.mockImplementation(async yearMonth => [buildRecord({ yearMonth, costs: { ...buildRecord().costs, rent: 450000 } })]);
        jest.mocked(supportCancellationLogService.getLogsByResourceType).mockResolvedValue([{
            resourceType: 'accommodation', resourceId: ended.id, statusAfter: 'inactive',
            processedDate: '2026-11-12', createdAtIso: '2026-11-12T01:00:00Z',
            billingEndYearMonth: '2026-10',
        } as SupportCancellationLog]);
        const rooms = await accommodationService.listAllAccommodations();
        expect(rooms[0].endedDate).toBe('2026-11-12');
        expect(rooms[0].billingEndYearMonth).toBe('2026-10');
        expect((await accommodationService.getMonthlyLedger('2026-10'))[0].costs.rent).toBe(450000);
        expect(await accommodationService.getMonthlyLedger('2026-11')).toEqual([]);
        expect(await accommodationService.getMonthlyLedger('2026-12')).toEqual([]);
        expect(accommodationFirestoreService.saveAccommodation).not.toHaveBeenCalled();
    });

    it('종료일이 이미 저장되어 있으면 과거 이력을 추가 조회하지 않는다', async () => {
        mockedListAccommodations.mockResolvedValue([{ id: 'room', status: 'inactive', endedDate: '2026-11-12' } as Accommodation]);
        await accommodationService.listAllAccommodations();
        expect(supportCancellationLogService.getLogsByResourceType).not.toHaveBeenCalled();
    });

    it('종료한 숙소의 이후 경비 재저장은 단건·일괄·롤백 모두 차단한다', async () => {
        jest.mocked(accommodationFirestoreService.getAccommodation).mockResolvedValue({
            id: 'room/204', status: 'inactive', billingEndYearMonth: '2026-10',
        } as Accommodation);
        const future = buildRecord({ yearMonth: '2026-11' });
        await expect(accommodationService.saveUtilityRecord(future)).rejects.toThrow('종료월 이후');
        await expect(accommodationService.saveUtilityRecords([buildRecord(), future])).rejects.toThrow('종료월 이후');
        await expect(accommodationService.replaceUtilityRecord(future)).rejects.toThrow('종료월 이후');
        expect(mockedSaveUtilityRecord).not.toHaveBeenCalled();
        expect(accommodationFirestoreService.saveUtilityRecords).not.toHaveBeenCalled();
        expect(mockedReplaceUtilityRecord).not.toHaveBeenCalled();
    });

    it('does not invent ledger rows when billing target loading fails', async () => {
        mockedListAccommodations.mockResolvedValue([]);
        mockedListUtilityRecords.mockResolvedValue([]);
        mockedListBillingTargets.mockRejectedValueOnce(new Error('target read failed'));
        await expect(accommodationService.getMonthlyLedger('2026-06')).rejects.toThrow('target read failed');
    });

    it('12월에 첫 별도 청구를 예약해도 저장된 11월 원장을 조회한다', async () => {
        mockedListAccommodations.mockResolvedValue([{
            id: 'room/204', name: '204호', status: 'active',
            contract: { startDate: '2026-01-01', endDate: '2027-12-31', monthlyRent: 830000 },
        } as Accommodation]);
        mockedListBillingTargets.mockResolvedValue([{
            id: 'future', accommodationId: 'room/204', targetType: 'team', teamId: 'new-team', startDate: '2026-12-01',
        }]);
        mockedListUtilityRecords.mockImplementation(async yearMonth => yearMonth === '2026-11'
            ? [buildRecord({ yearMonth, costs: { ...buildRecord().costs, rent: 830000, electricity: 21410, gas: 33980, total: 885390 } })]
            : []);

        const [november] = await accommodationService.getMonthlyLedger('2026-11');
        expect(november).toMatchObject({ id: 'legacy-id', yearMonth: '2026-11', costs: { total: 885390 } });
        expect(accommodationAssignmentService.getAllAssignments).not.toHaveBeenCalled();
        expect(await accommodationService.getMonthlyLedger('2026-12')).toEqual([
            expect.objectContaining({ yearMonth: '2026-12', costs: expect.objectContaining({ rent: 830000 }) }),
        ]);
    });

    it('첫 별도 청구 전에 저장 원장이 없어도 그달의 실제 배정이 있는 숙소만 조회한다', async () => {
        const room = { id: 'room/204', name: '204호', status: 'active',
            contract: { startDate: '2026-01-01', endDate: '2027-12-31', monthlyRent: 830000 } } as Accommodation;
        mockedListAccommodations.mockResolvedValue([room, { ...room, id: 'room/205', name: '205호' }]);
        mockedListUtilityRecords.mockResolvedValue([]);
        mockedListBillingTargets.mockResolvedValue([room.id, 'room/205'].map(accommodationId => ({
            id: 'future-' + accommodationId, accommodationId, targetType: 'team', teamId: 'new-team', startDate: '2026-12-01',
        })));
        jest.mocked(accommodationAssignmentService.getAllAssignments).mockResolvedValue([
            { accommodationId: room.id, workerId: '', teamId: 'old-team', source: 'team', status: 'ended', startDate: '2026-10-01', endDate: '2026-11-30' },
            { accommodationId: 'room/205', workerId: '', teamId: 'new-team', source: 'team', status: 'active', startDate: '2026-12-01' },
        ]);

        expect(await accommodationService.getMonthlyLedger('2026-09')).toEqual([]);
        expect(await accommodationService.getMonthlyLedger('2026-11')).toEqual([
            expect.objectContaining({ accommodationId: room.id, yearMonth: '2026-11', costs: expect.objectContaining({ rent: 830000 }) }),
        ]);
    });

    it('validates every row before submitting one atomic save', async () => {
        await expect(accommodationService.saveUtilityRecords([buildRecord(), buildRecord({ accommodationId: 'other', yearMonth: '2026-13' })])).rejects.toThrow('월');
        expect(accommodationFirestoreService.saveUtilityRecords).not.toHaveBeenCalled();
        expect(mockedSaveUtilityRecord).not.toHaveBeenCalled();
        await accommodationService.saveUtilityRecords([buildRecord({ billingSyncPending: true }), buildRecord({ id: 'other', accommodationId: 'other' })]);
        expect(accommodationFirestoreService.saveUtilityRecords).toHaveBeenCalledTimes(1);
        expect(accommodationFirestoreService.saveUtilityRecords).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ billingSyncPending: true })]));
    });

    it('propagates batch failure without retrying individual writes', async () => {
        (accommodationFirestoreService.saveUtilityRecords as jest.Mock).mockRejectedValueOnce(new Error('batch rejected'));
        await expect(accommodationService.saveUtilityRecords([buildRecord()])).rejects.toThrow('batch rejected');
        expect(mockedSaveUtilityRecord).not.toHaveBeenCalled();
    });

    it('returns only an actually stored record and prefers the newest duplicate', async () => {
        const canonical = buildRecord({
            id: 'utility_2026-06_room%2F204',
            updatedAt: Timestamp.fromMillis(1000),
        });
        const newerLegacy = buildRecord({
            id: 'legacy-newer',
            costs: { ...buildRecord().costs, electricity: 25000, total: 25000 },
            updatedAt: Timestamp.fromMillis(2000),
        });
        mockedListUtilityRecords.mockResolvedValue([canonical, newerLegacy]);

        await expect(accommodationService.getSavedUtilityRecord('room/204', '2026-06'))
            .resolves.toEqual(newerLegacy);
    });

    it('returns null when the generated screen row has never been saved', async () => {
        mockedListUtilityRecords.mockResolvedValue([]);

        await expect(accommodationService.getSavedUtilityRecord('room/204', '2026-06'))
            .resolves.toBeNull();
    });

    it('uses the deterministic accommodation/month id for a new saved row', async () => {
        const record = buildRecord();
        const { id: _ignored, ...withoutId } = record;

        await accommodationService.saveUtilityRecord(withoutId);

        expect(mockedSaveUtilityRecord).toHaveBeenCalledWith(expect.objectContaining({
            id: 'utility_2026-06_room%2F204',
            accommodationId: 'room/204',
            yearMonth: '2026-06',
        }));
    });

    it('deletes only the exact newly stored row when an automatic-billing save must roll back', async () => {
        mockedDeleteUtilityRecord.mockResolvedValue(undefined);

        await accommodationService.deleteUtilityRecord('utility_2026-06_room%2F204');

        expect(mockedDeleteUtilityRecord).toHaveBeenCalledTimes(1);
        expect(mockedDeleteUtilityRecord).toHaveBeenCalledWith('utility_2026-06_room%2F204');
    });

    it('fully replaces an existing row with its previous snapshot during rollback', async () => {
        mockedReplaceUtilityRecord.mockResolvedValue(undefined);
        const previous = buildRecord({ billingSyncPending: false });

        await accommodationService.replaceUtilityRecord(previous);

        expect(mockedReplaceUtilityRecord).toHaveBeenCalledTimes(1);
        expect(mockedReplaceUtilityRecord).toHaveBeenCalledWith(previous);
    });

    it('persists the billing retry marker with the utility ledger row', async () => {
        await accommodationService.saveUtilityRecord(buildRecord({ billingSyncPending: true }));

        expect(mockedSaveUtilityRecord).toHaveBeenCalledWith(expect.objectContaining({
            id: 'legacy-id',
            accommodationId: 'room/204',
            yearMonth: '2026-06',
            billingSyncPending: true,
        }));
    });

    it('persists a cleared retry marker after billing sync succeeds', async () => {
        await accommodationService.saveUtilityRecord(buildRecord({ billingSyncPending: false }));

        expect(mockedSaveUtilityRecord).toHaveBeenCalledWith(expect.objectContaining({
            id: 'legacy-id',
            billingSyncPending: false,
        }));
    });

    it('keeps a persisted retry marker when rebuilding the monthly ledger view', async () => {
        mockedListAccommodations.mockResolvedValue([{
            id: 'room/204',
            name: '204호',
            address: '',
            type: 'OneRoom',
            status: 'active',
            ownership: 'Cheongyeon',
            contract: {
                startDate: '2026-01-01',
                endDate: '2026-12-31',
                deposit: 0,
                monthlyRent: 0,
                paymentDay: 1,
                landlordName: '',
                landlordContact: '',
                isReported: false,
            },
            costProfile: {
                electricity: 'variable',
                gas: 'variable',
                water: 'variable',
                internet: 'variable',
                maintenance: 'variable',
            },
        }]);
        mockedListUtilityRecords.mockResolvedValue([buildRecord({ billingSyncPending: true })]);

        const ledger = await accommodationService.getMonthlyLedger('2026-06');

        expect(ledger).toHaveLength(1);
        expect(ledger[0].billingSyncPending).toBe(true);
    });

    it('keeps explicitly stored zero costs instead of restoring contract and fixed defaults', async () => {
        mockedListAccommodations.mockResolvedValue([{
            id: 'room/204',
            name: '204호',
            address: '',
            type: 'OneRoom',
            status: 'active',
            ownership: 'Cheongyeon',
            contract: {
                startDate: '2026-01-01',
                endDate: '2026-12-31',
                deposit: 0,
                monthlyRent: 500000,
                paymentDay: 1,
                landlordName: '',
                landlordContact: '',
                isReported: false,
            },
            costProfile: {
                electricity: 'fixed',
                fixedElectricity: 20000,
                gas: 'variable',
                water: 'variable',
                internet: 'variable',
                maintenance: 'variable',
            },
        }]);
        mockedListUtilityRecords.mockResolvedValue([buildRecord({
            costs: {
                rent: 0,
                electricity: 0,
                gas: 0,
                water: 0,
                internet: 0,
                maintenance: 0,
                other: 0,
                total: 0,
            },
        })]);

        const ledger = await accommodationService.getMonthlyLedger('2026-06');

        expect(ledger[0].costs).toEqual(expect.objectContaining({
            rent: 0,
            electricity: 0,
            total: 0,
        }));
    });
});
