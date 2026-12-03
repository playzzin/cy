import { freelancerFirestoreService } from './freelancerFirestoreService';
import { FreelancerPaymentSchema } from '../types/zod/freelancerSchema';
import type { FreelancerPaymentEdit, FreelancerPaymentField } from '../types/freelancer';

const mockPayments = new Map<string, Record<string, unknown>>();
const mockWrites = jest.fn();
let mockQueue: Promise<unknown> = Promise.resolve();

jest.mock('../config/firebase', () => ({ db: {} }));
jest.mock('./firestoreCrudCompat', () => ({}));
jest.mock('firebase/firestore', () => ({
    doc: (_db: unknown, collection: string, id: string) => ({ id, path: collection + '/' + id }),
    serverTimestamp: () => 'timestamp',
    runTransaction: (_db: unknown, callback: (transaction: unknown) => Promise<void>) => {
        const job = mockQueue.then(async () => {
            const pending: Array<[string, Record<string, unknown>]> = [];
            await callback({
                get: async (ref: { path: string }) => ({
                    ref, exists: () => mockPayments.has(ref.path), data: () => mockPayments.get(ref.path),
                }),
                set: (ref: { path: string }, data: Record<string, unknown>) => pending.push([ref.path, data]),
            });
            pending.forEach(([path, data]) => {
                mockPayments.set(path, { ...mockPayments.get(path), ...data });
                mockWrites(path, data);
            });
        });
        mockQueue = job.catch(() => {});
        return job;
    },
}));

const payment = (id: string) => mockPayments.get('freelancerPayments/' + id);
const edit = (
    row: Partial<FreelancerPaymentEdit['row']>,
    original: Array<[FreelancerPaymentField, unknown]>,
): FreelancerPaymentEdit => ({
    row: { id: 'worker', teamId: 'a', teamName: '검증 A팀', name: '가상 작업자', ...row },
    originalValues: new Map(original),
});

beforeEach(() => {
    mockWrites.mockClear();
    mockPayments.clear();
    mockQueue = Promise.resolve();
});

it('각 팀 지급 문서의 원래 ID를 유지하면서 수기 0원과 수정한 요약 필드만 저장한다', async () => {
    mockPayments.set('freelancerPayments/a9', { amount: 150, isManualTaxOverride: true, memo: '기존 A팀 메모' });
    mockPayments.set('freelancerPayments/b9', { amount: 240, isManualTaxOverride: true, memo: '기존 B팀 메모' });
    await freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [
        edit({ m09: 0, m09_sourceAmount: 100, m09_id: 'a9', summaryPaymentId: 'a9', performanceBonus: 10 }, [['m09', 150], ['performanceBonus', 0]]),
        edit({ teamId: 'b', m09: 250, m09_sourceAmount: 200, m09_id: 'b9' }, [['m09', 240]]),
    ]);
    expect(payment('a9')).toMatchObject({ teamId: 'a', amount: 0, isManualTaxOverride: true, performanceBonus: 10, memo: '기존 A팀 메모' });
    expect(payment('b9')).toMatchObject({ teamId: 'b', amount: 250, isManualTaxOverride: true, memo: '기존 B팀 메모' });
    expect(mockWrites).toHaveBeenCalledTimes(2);
});

it('두 화면에서 같은 자료의 다른 달을 편집하면 두 금액을 보존한다', async () => {
    mockPayments.set('freelancerPayments/oct', { amount: 150, isManualTaxOverride: true });
    mockPayments.set('freelancerPayments/nov', { amount: 220, isManualTaxOverride: true });
    const source = { m10: 150, m10_sourceAmount: 100, m10_id: 'oct', m11: 220, m11_sourceAmount: 200, m11_id: 'nov' };
    await Promise.all([
        freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [edit({ ...source, m10: 175 }, [['m10', 150]])]),
        freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [edit({ ...source, m11: 260 }, [['m11', 220]])]),
    ]);
    expect(payment('oct')?.amount).toBe(175);
    expect(payment('nov')?.amount).toBe(260);
    expect(mockWrites).toHaveBeenCalledTimes(2);
});

it('같은 달 첫 수기 저장을 동시에 실행하면 먼저 저장한 금액 한 건을 유지한다', async () => {
    const results = await Promise.allSettled([
        freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [edit({ m11: 120, m11_sourceAmount: 100 }, [['m11', 100]])]),
        freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [edit({ m11: 140, m11_sourceAmount: 100 }, [['m11', 100]])]),
    ]);
    expect(results.map(result => result.status)).toEqual(['fulfilled', 'rejected']);
    expect(results[1]).toMatchObject({ reason: expect.objectContaining({ message: expect.stringContaining('11월 신고 금액') }) });
    expect(Array.from(mockPayments.values())).toEqual([expect.objectContaining({ month: 11, amount: 120, isManualTaxOverride: true })]);
});

it('기존 수기값을 원본으로 복원한 뒤 두 창에서 수정해도 같은 문서와 메모를 유지한다', async () => {
    mockPayments.set('freelancerPayments/legacy9', { amount: 145_000, isManualTaxOverride: true, memo: '검증 메모' });
    const source = { m09_id: 'legacy9', m09_sourceAmount: 130_000 };
    await freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [edit({ ...source, m09: 130_000 }, [['m09', 145_000]])]);
    expect(payment('legacy9')).toMatchObject({ amount: 130_000, isManualTaxOverride: false, hasManualTaxOverrideHistory: true });

    const results = await Promise.allSettled([
        freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [edit({ ...source, m09: 165_000 }, [['m09', 130_000]])]),
        freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [edit({ ...source, m09: 170_000 }, [['m09', 130_000]])]),
    ]);
    expect(results.map(result => result.status)).toEqual(['fulfilled', 'rejected']);
    expect(payment('legacy9')).toMatchObject({ amount: 165_000, isManualTaxOverride: true, memo: '검증 메모' });
    expect(mockPayments.size).toBe(1);
});

it('같은 12월 문서에 신고 금액과 연간 메모를 한 번에 병합한다', async () => {
    await freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [
        edit({ m12: 300, m12_sourceAmount: 200, paymentMemo: '확인' }, [['m12', 200], ['paymentMemo', '']]),
    ]);
    expect(Array.from(mockPayments.values())).toEqual([expect.objectContaining({ month: 12, amount: 300, memo: '확인', isManualTaxOverride: true })]);
    expect(mockWrites).toHaveBeenCalledTimes(1);
});

it('활성 수기값이 없는 기존 12월 문서에 첫 메모와 금액을 함께 저장한다', async () => {
    mockPayments.set('freelancerPayments/legacy12', { month: 12, amount: 200, isManualTaxOverride: false });
    await freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [
        edit({ m12_id: 'legacy12', m12: 300, m12_sourceAmount: 200, paymentMemo: '확인' }, [['m12', 200], ['paymentMemo', '']]),
    ]);
    expect(payment('legacy12')).toMatchObject({ month: 12, amount: 300, memo: '확인', isManualTaxOverride: true });
    expect(mockPayments.size).toBe(1);
});

it('신규 작업자와 신고액을 같은 ID로 저장하고 동일 요청을 재시도해도 중복되지 않는다', async () => {
    const request = edit({ id: 'new-worker', name: '  새 가상 작업자  ', isNewFreelancer: true, gridNo: 5, m10: 180_000 }, [['m10', null]]);
    await freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [request]);
    await freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [request]);
    expect(mockPayments.get('freelancers/new-worker')).toMatchObject({ name: '새 가상 작업자', status: 'active', teamId: 'a', gridNo: 5 });
    expect(payment('report:2026:10:a:new-worker')).toMatchObject({ freelancerId: 'new-worker', month: 10, amount: 180_000 });
    expect(mockPayments.size).toBe(2);
    expect(mockWrites).toHaveBeenCalledTimes(2);
});

it('이름만 입력한 신규 작업자도 저장한다', async () => {
    await freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [edit({ id: 'name-only', isNewFreelancer: true }, [])]);
    expect(mockPayments.get('freelancers/name-only')).toMatchObject({ name: '가상 작업자', teamId: 'a' });
    expect(mockPayments.size).toBe(1);
});

it('다른 월 수정과 충돌하면 같이 요청한 신규 작업자와 신고액도 저장하지 않는다', async () => {
    mockPayments.set('freelancerPayments/old9', { amount: 210_000, isManualTaxOverride: true });
    await expect(freelancerFirestoreService.saveYearlyPaymentsBatch(2026, [
        edit({ id: 'new-worker', isNewFreelancer: true, m10: 180_000 }, [['m10', 0]]),
        edit({ m09_id: 'old9', m09: 240_000 }, [['m09', 200_000]]),
    ])).rejects.toThrow('9월 신고 금액');
    expect(mockPayments.size).toBe(1);
    expect(mockWrites).not.toHaveBeenCalled();
});

it('결제 검증 스키마가 팀 스냅샷을 제거하지 않는다', () => {
    expect(FreelancerPaymentSchema.parse({ freelancerId: 'worker', teamId: 'b', teamName: '검증 B팀', year: 2026, month: 9 })).toMatchObject({ teamId: 'b', teamName: '검증 B팀' });
});
