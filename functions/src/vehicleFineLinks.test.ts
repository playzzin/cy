import { strict as assert } from 'assert';
import { test } from 'node:test';
import { claimedFineExpenseIds, fineLedgerPeriod, sourceBelongsToFine, publicFineNotice } from './vehicleFineLinks';

const anchor = { id: 'vehicle-ledger__2026-11__car__2026-11-01__2026-11-15__FINE__BILLING_TARGET',
    type: 'FINE', date: '2026-11-01', vehicleId: 'car', status: 'ACTIVE', lastOperationId: 'vehicle-monthly-ledger:2026-11' };
const source = { id: 'notice', type: 'FINE', date: '2026-11-05', vehicleId: 'car', status: 'CANCELLED',
    lastOperationId: anchor.lastOperationId, fineChargeTarget: 'DRIVER', fineNotice: { violationDescription: '가상 위반', sourceSha256: 'a'.repeat(64), attachmentRemovedByUid: 'private' } };
test('월별대장 원본은 같은 차량·기간·저장 작업에만 연결하고 청구 대상 변경은 허용한다', () => {
    assert.deepEqual(fineLedgerPeriod(anchor), { start: '2026-11-01', end: '2026-11-15' });
    assert(sourceBelongsToFine(anchor, source, false));
    for (const patch of [{ vehicleId: 'other' }, { date: '2026-11-16' }, { lastOperationId: 'manual-cancel' }, { type: 'TOLL' }, { fineNotice: undefined }]) {
        assert(!sourceBelongsToFine(anchor, { ...source, ...patch }, false));
    }
    assert(!fineLedgerPeriod({ ...anchor, id: anchor.id.replace('__car__', '__other__') }));
    assert(!fineLedgerPeriod({ ...anchor, date: '2026-11-02' }));
});
test('명시적으로 보존한 연결은 다음 저장 작업에서도 유지하고 내부 감사 정보는 내보내지 않는다', () => {
    assert(sourceBelongsToFine({ ...anchor, lastOperationId: 'next-save' }, source, true));
    const detail = publicFineNotice(source, anchor.id);
    assert.equal(detail.attachmentExpenseId, anchor.id);
    assert.equal(detail.fineNotice.violationDescription, '가상 위반');
    assert(!('attachmentRemovedByUid' in detail.fineNotice));
    assert(!('status' in detail));
});

const corrected = { ...anchor, vehicleId: 'car__unit', id: anchor.id.replace('__car__', '__car__unit__'),
    operationId: anchor.lastOperationId, fineChargeTarget: 'DRIVER', lastOperationId: 'vehicle-fine-target-correction:2026-11:car__unit' };
const archived = { ...source, vehicleId: corrected.vehicleId, amount: 32000,
    fineNotice: { ...source.fineNotice, attachmentRemoved: true } };

test('운전자 정정은 원 대장 ID와 일치하는 차량·기간·정정 작업 안에서만 연결한다', () => {
    assert.deepEqual(fineLedgerPeriod(corrected), { start: '2026-11-01', end: '2026-11-15' });
    assert(sourceBelongsToFine(corrected, archived, true));
    assert(sourceBelongsToFine(corrected, archived, false));
    assert(!sourceBelongsToFine({ ...corrected, operationId: 'manual' }, archived, false));
    assert(sourceBelongsToFine({ ...corrected, operationId: 'manual' }, archived, true));
    for (const patch of [{ id: corrected.id + '__other' }, { id: corrected.id.replace('11-15', '11-31') },
        { id: corrected.id.replace('11-15', '12-01') }, { vehicleId: 'car' }, { type: 'TOLL' },
        { lastOperationId: 'vehicle-fine-target-correction:2026-11:car' }, { lastOperationId: corrected.lastOperationId.replace('11', '12') },
        { lastOperationId: 'manual' }, { fineChargeTarget: 'OTHER' }]) {
        assert(!fineLedgerPeriod({ ...corrected, ...patch }));
    }
    for (const patch of [{ vehicleId: 'car' }, { date: undefined }, { date: '2026-11-04T03:00' }, { date: '2026-11-16' }]) {
        assert(!sourceBelongsToFine(corrected, { ...archived, ...patch }, true));
    }
});

test('활성 대장의 0원·사진 삭제 건은 재등록을 막고 같은 차량·월의 두 중복 경로는 한 번만 조회한다', async () => {
    const sibling = { ...archived, id: 'sibling', date: '2026-11-11' };
    const live = { ...source, id: 'already-active', status: 'ACTIVE' };
    const lookups: string[] = [];
    const ids = await claimedFineExpenseIds([live, archived, sibling, archived], async prefix => {
        lookups.push(prefix);
        return [{ ...corrected, amount: 0, fineSourceExpenseIds: [archived.id, sibling.id] }];
    });
    assert.deepEqual(lookups, ['vehicle-ledger__2026-11__car__unit__2026-11-']);
    assert.deepEqual(ids, new Set([live.id, archived.id, sibling.id]));
    assert.deepEqual(await claimedFineExpenseIds([live], async () => assert.fail('활성 건은 월대장 조회 불필요')), new Set([live.id]));
});

test('유일한 구 대장만 중복으로 보호하고 명시 해제·수동 취소·다른 차량/기간은 재등록을 허용한다', async () => {
    const conflicting = { ...corrected, id: corrected.id.replace('BILLING_TARGET', 'DRIVER'), lastOperationId: anchor.lastOperationId };
    assert((await claimedFineExpenseIds([archived], async () => [corrected])).has(archived.id));
    for (const rows of [[], [anchor], [{ ...corrected, status: 'CANCELLED' }],
        [{ ...corrected, cancelledAt: 1 }], [{ ...corrected, fineSourceExpenseIds: [] }],
        [{ ...corrected, fineSourceExpenseIds: ['another'] }], [{ ...corrected, id: corrected.id.replace('11-15', '11-03'), fineSourceExpenseIds: [archived.id] }]]) {
        assert.equal((await claimedFineExpenseIds([archived], async () => rows)).size, 0);
    }
    assert.equal((await claimedFineExpenseIds([{ ...archived, lastOperationId: 'manual-cancel' }], async () => [corrected])).size, 0);
    assert.equal((await claimedFineExpenseIds([archived], async () => [
        { ...corrected, fineSourceExpenseIds: [] }, { ...conflicting, fineSourceExpenseIds: [] },
    ])).size, 0);
    await assert.rejects(claimedFineExpenseIds([archived], async () => [{ ...corrected, fineSourceExpenseIds: null }]),
        (error: any) => error.code === 'failed-precondition');
});

test('구 대장 중첩은 재등록을 보류하되 명시 연결과 수동 취소까지 막지 않는다', async () => {
    const conflicting = { ...corrected, id: corrected.id.replace('BILLING_TARGET', 'DRIVER'), lastOperationId: anchor.lastOperationId };
    await assert.rejects(claimedFineExpenseIds([archived], async () => [corrected, conflicting]),
        (error: any) => error.code === 'failed-precondition' && error.message.includes('중복 청구'));
    const explicit = { ...corrected, fineSourceExpenseIds: [archived.id] };
    assert((await claimedFineExpenseIds([archived], async () => [explicit, conflicting])).has(archived.id));
    assert.equal((await claimedFineExpenseIds([{ ...archived, lastOperationId: 'manual-cancel' }], async () => [corrected, conflicting])).size, 0);
});
