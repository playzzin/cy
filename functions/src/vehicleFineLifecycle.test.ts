import { strict as assert } from 'assert';
import { test } from 'node:test';
import * as admin from 'firebase-admin';
import { hashVehicleImportSource } from './vehicleImportIdentity';
import { fineSourceMimeType, readVehicleFineSource, saveVehicleFineSource, vehicleFineSourcePath } from './vehicleFineSource';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
test('고지서 원본은 허용된 사진·PDF만 표시하고 잘못된 경로를 거부한다', () => {
    assert.equal(fineSourceMimeType(Buffer.from(png, 'base64')), 'image/png');
    assert.equal(fineSourceMimeType(Buffer.from([255, 216, 255, 0])), 'image/jpeg');
    assert.equal(fineSourceMimeType(Buffer.from('RIFF0000WEBP')), 'image/webp');
    assert.equal(fineSourceMimeType(Buffer.from('%PDF-1.4')), 'application/pdf');
    for (const value of ['', '<svg></svg>', '<html></html>']) assert.throws(() => fineSourceMimeType(Buffer.from(value)));
    assert.throws(() => vehicleFineSourcePath('../private'));
});

test('등록→취소→재등록, AI 판독 변경, 실제 중복 방지와 사진 권한을 에뮬레이터에서 검증한다', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
    assert.equal(process.env.GCLOUD_PROJECT, 'demo-cy-vehicle-fine');
    assert(process.env.FIREBASE_STORAGE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST);
    const app = admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT, storageBucket: `${process.env.GCLOUD_PROJECT}.appspot.com` });
    const { commitVehicleFineImports, getVehicleFineNoticeAttachment, getVehicleFineNoticeDetails, deleteVehicleFineNoticeAttachment } = await import('./vehicleFineAnalysis');
    const db = app.firestore();
    const context = { auth: { uid: 'fine-support', token: { role: 'support' } } } as any;
    const denied = (code: string) => (error: any) => error.code === code;
    const sourceSha256 = hashVehicleImportSource(png);
    const analysis = { sourceSha256, originalFileName: 'sample.png', licensePlate: '12가3456', violationDate: '2026-11-01', payableAmount: 32000, electronicPaymentNumber: '1234567' };
    let operation = 0;
    const commit = (payment = '1234567') => commitVehicleFineImports.run({ operationId: `test-fine-${++operation}`, items: [{ fileIndex: 0, vehicleId: 'fine-vehicle', manualMatch: false, expenseDate: '2026-11-01', payableAmount: 32000, analysis: { ...analysis, electronicPaymentNumber: payment } }] }, context);
    const photo = (expenseId: string, actor = context) => getVehicleFineNoticeAttachment.run({ expenseId }, actor);
    try {
        await db.doc('vehicles/fine-vehicle').set({ licensePlate: '12가3456' });
        await db.doc('users/fine-support').set({ role: 'support', status: 'active' });
        const first = await commit();
        assert.equal(first.createdCount, 1);
        const firstId = first.results[0].expenseId;
        assert.equal((await commit()).duplicateCount, 1);
        await assert.rejects(photo(firstId), denied('not-found'));
        await db.doc(`vehicleExpenses/${firstId}`).update({ status: 'CANCELLED', cancelledAt: admin.firestore.FieldValue.serverTimestamp() });
        const restored = await commit();
        assert.equal(restored.createdCount, 1);
        assert.equal(restored.results[0].expenseId, firstId);
        assert.equal((await db.doc(`vehicleExpenses/${firstId}`).get()).data()?.cancelledAt, null);
        await db.doc(`vehicleExpenses/${firstId}`).update({ status: 'CANCELLED' });
        const changed = await commit('7654321');
        assert.equal(changed.createdCount, 1);
        const changedId = changed.results[0].expenseId;
        assert.notEqual(changedId, firstId);
        assert.equal((await commit()).duplicateCount, 1, '같은 원본의 판독이 달라도 활성 건은 중복');
        await db.doc(`vehicleExpenses/${changedId}`).delete();
        assert.equal((await commit('7654321')).createdCount, 1, '실제 삭제 후에도 재등록');

        await Promise.all([saveVehicleFineSource({ base64: png, sourceSha256 }), saveVehicleFineSource({ base64: png, sourceSha256 })]);
        assert.deepEqual(await readVehicleFineSource(sourceSha256), { base64: png, mimeType: 'image/png' });
        assert.equal((await photo(changedId)).base64, png, '기존 기록도 같은 원본을 보관하면 연결');
        const leader = { auth: { uid: 'fine-leader', token: {} } } as any;
        await db.doc('users/fine-leader').set({ status: 'active', position: '팀장', linkedWorkerIds: ['fine-leader-worker'] });
        await db.doc('teams/fine-team').set({ name: '검증 팀' });
        await db.doc('workers/fine-leader-worker').set({ teamId: 'fine-team', role: '팀장', isActive: true });
        const assignment = db.doc('vehicleAssignments/fine-team-assignment');
        await assignment.set({ vehicleId: 'fine-vehicle', assigneeType: 'TEAM', assigneeId: 'fine-team', startDate: '2026-11-01', endDate: '2026-11-15' });
        assert.equal((await photo(changedId, leader)).base64, png, '팀장도 본인 팀 배정 기간의 실제 보관 원본 조회');
        const ownExpense = (await db.doc(`vehicleExpenses/${changedId}`).get()).data()!;
        const anchorId = 'vehicle-ledger__2026-11__fine-vehicle__2026-11-01__2026-11-15__FINE__BILLING_TARGET';
        const anchorRef = db.doc(`vehicleExpenses/${anchorId}`);
        const sourceRef = db.doc(`vehicleExpenses/${changedId}`);
        await sourceRef.update({ status: 'CANCELLED', cancelledAt: admin.firestore.FieldValue.serverTimestamp(), lastOperationId: 'vehicle-monthly-ledger:2026-11', fineChargeTarget: 'DRIVER' });
        await anchorRef.set({ vehicleId: 'fine-vehicle', date: '2026-11-01', type: 'FINE', amount: 50000, status: 'ACTIVE', lastOperationId: 'vehicle-monthly-ledger:2026-11' });
        const details = (actor = context) => getVehicleFineNoticeDetails.run({ expenseIds: [anchorId] }, actor);
        assert.equal((await details()).items[0].notices[0].id, changedId, '청구 대상이 바뀐 기존 월대장의 원본도 유일한 차량/기간/작업으로 복원');
        assert.equal((await details(leader)).items[0].notices[0].originalAvailable, true);
        await anchorRef.update({ operationId: 'vehicle-monthly-ledger:2026-11', fineChargeTarget: 'DRIVER',
            lastOperationId: 'vehicle-fine-target-correction:2026-11:fine-vehicle',
            fineDriverBillingTarget: { workerId: 'test-driver', workerName: '가상 운전자' } });
        assert.equal((await details(leader)).items[0].notices[0].id, changedId, '운전자 정정 후 ID가 유지된 기존 월대장도 원본 조회');
        assert.equal((await commit('7654321')).duplicateCount, 1, '명시 연결 이전 월대장에 보존된 원본 재등록 차단');
        const conflictingId = anchorId.replace('__BILLING_TARGET', '__DRIVER');
        await db.doc(`vehicleExpenses/${conflictingId}`).set({ ...(await anchorRef.get()).data(), lastOperationId: 'vehicle-monthly-ledger:2026-11' });
        assert.equal((await details()).items[0].notices.length, 0, '현재 대장이 둘 이상 일치하면 과거 연결을 추정하지 않음');
        assert.equal((await getVehicleFineNoticeDetails.run({ expenseIds: [conflictingId] }, context)).items[0].notices.length, 0,
            '정정 전과 정정 후의 대장을 각각 조회해도 모호한 연결은 제외');
        await assert.rejects(getVehicleFineNoticeDetails.run({ expenseIds: [anchorId], includeFileAvailability: false }, context),
            denied('failed-precondition'), '겹치는 구 대장을 명시적인 빈 연결로 덮어쓰지 않음');
        await assert.rejects(commit('7654321'), denied('failed-precondition'), '대장 중첩이 해소되기 전에는 취소 원본을 덮어쓰지 않음');
        assert.equal((await sourceRef.get()).data()?.status, 'CANCELLED');
        await db.doc(`vehicleExpenses/${conflictingId}`).delete();
        await assert.rejects(details({ auth: { uid: 'unlinked-reader', token: {} } }), denied('permission-denied'));
        const linkedPhoto = () => getVehicleFineNoticeAttachment.run({ expenseId: changedId, attachmentExpenseId: anchorId }, leader);
        assert.equal((await linkedPhoto()).base64, png);
        await assert.rejects(photo(changedId, leader), denied('not-found'), '취소 원본 단독 접근은 허용하지 않음');
        await anchorRef.update({ fineSourceExpenseIds: [changedId], amount: 0 });
        assert.equal((await details()).items[0].notices[0].id, changedId, '운전자 정정 이후에도 명시 연결 유지');
        await anchorRef.update({ fineChargeTarget: 'BILLING_TARGET', lastOperationId: 'next-monthly-save' });
        assert.equal((await details()).items[0].notices.length, 1, '금액 변경/반복 저장/0원에서도 원본 연결 보존');
        const originalRead = (await import('./vehicleFineSource')).readVehicleFineSource;
        const sourceModuleForLink = await import('./vehicleFineSource');
        try {
            (sourceModuleForLink as any).readVehicleFineSource = async (hash: unknown) => {
                const bytes = await originalRead(hash); await anchorRef.update({ fineSourceExpenseIds: [] }); return bytes;
            };
            await assert.rejects(linkedPhoto(), denied('not-found'), '조회 중 연결 해제 시 원본 반환 차단');
        } finally { (sourceModuleForLink as any).readVehicleFineSource = originalRead; }
        assert.equal((await details()).items[0].notices.length, 0, '빈 명시 연결은 과거 기록으로 대체하지 않음');
        await anchorRef.update({ fineSourceExpenseIds: [changedId] });
        await sourceRef.update({ 'fineNotice.sourceSha256': 'f'.repeat(64) });
        assert.equal((await details()).items[0].notices[0].originalAvailable, false, '파일이 없어도 상세정보는 조회');

        const siblingId = 'fine-linked-sibling';
        const siblingRef = db.doc(`vehicleExpenses/${siblingId}`);
        await siblingRef.set({ ...ownExpense, date: '2026-11-02', amount: 70000, status: 'CANCELLED' });
        await sourceRef.update({ 'fineNotice.sourceSha256': sourceSha256 });
        await anchorRef.update({ fineSourceExpenseIds: [changedId, siblingId], amount: 70000 });
        const removeLinked = { expenseId: changedId, attachmentExpenseId: anchorId };
        await assert.rejects(deleteVehicleFineNoticeAttachment.run({ expenseId: changedId }, context), denied('not-found'));
        await assert.rejects(deleteVehicleFineNoticeAttachment.run(removeLinked, leader), denied('permission-denied'));
        await assert.rejects(deleteVehicleFineNoticeAttachment.run({ ...removeLinked, expenseId: firstId }, context), denied('not-found'));
        await assert.rejects(deleteVehicleFineNoticeAttachment.run({ ...removeLinked, expectedSourceSha256: 'f'.repeat(64) }, context), denied('failed-precondition'));
        await assert.rejects(deleteVehicleFineNoticeAttachment.run({ ...removeLinked, expectedSourceSha256: '' }, context), denied('invalid-argument'));
        assert.equal((await linkedPhoto()).base64, png, '내용이 바뀐 원본을 이전 화면에서 삭제할 수 없음');
        const checkedRemoval = { ...removeLinked, expectedSourceSha256: sourceSha256 };
        assert.equal((await deleteVehicleFineNoticeAttachment.run(checkedRemoval, context)).alreadyRemoved, false);
        assert.equal((await deleteVehicleFineNoticeAttachment.run(checkedRemoval, context)).alreadyRemoved, true);
        assert.equal((await deleteVehicleFineNoticeAttachment.run(removeLinked, context)).alreadyRemoved, true);
        for (const payment of ['7654321', '9876543']) {
            const replay = await commit(payment);
            assert.equal(replay.createdCount, 0, '월대장 연결 사진 삭제 후 판독 결과가 달라져도 재청구 방지');
            assert.equal(replay.duplicateCount, 1);
            assert.equal(replay.results[0].expenseId, changedId);
        }
        const linkedAfter = (await details()).items[0].notices;
        assert.equal(linkedAfter[0].id, changedId);
        assert.equal(linkedAfter[0].fineNotice.attachmentRemoved, true);
        assert.equal(linkedAfter[0].originalAvailable, false);
        assert.equal(linkedAfter[1].id, siblingId);
        assert.equal(linkedAfter[1].originalAvailable, true);
        assert.equal((await anchorRef.get()).data()?.amount, 70000);
        const archivedSource = (await sourceRef.get()).data()!;
        assert.equal(archivedSource.amount, 32000);
        assert.equal(archivedSource.status, 'CANCELLED');
        assert.equal(archivedSource.fineNotice.sourceSha256, sourceSha256);
        assert.equal(archivedSource.fineNotice.attachmentRemovedByUid, context.auth.uid);
        await assert.rejects(linkedPhoto(), denied('not-found'));
        assert.equal((await getVehicleFineNoticeAttachment.run({ expenseId: siblingId, attachmentExpenseId: anchorId }, context)).base64, png);
        await siblingRef.delete();
        await sourceRef.set(ownExpense);
        await anchorRef.delete();
        await db.doc('vehicleExpenses/fine-other-vehicle').set({ ...ownExpense, vehicleId: 'other-vehicle' });
        await db.doc('vehicleExpenses/fine-other-period').set({ ...ownExpense, date: '2026-11-30' });
        for (const id of ['fine-other-vehicle', 'fine-other-period']) await assert.rejects(photo(id, leader), denied('permission-denied'));
        await assignment.update({ endDate: '2026-10-31' });
        await assert.rejects(photo(changedId, leader), denied('permission-denied'), '배정 기간 밖 원본 차단');
        await assignment.update({ endDate: '2026-11-15' });
        for (const changes of [{ status: 'suspended' }, { status: 'active', linkedWorkerIds: [] }, { linkedWorkerIds: ['fine-leader-worker'], position: '작업자', accountType: 'worker' }]) {
            await db.doc('users/fine-leader').update(changes);
            await assert.rejects(photo(changedId, leader), denied('permission-denied'));
        }
        await db.doc('users/fine-leader').set({ status: 'active', position: '팀장', linkedWorkerIds: ['fine-leader-worker'] });
        await assert.rejects(deleteVehicleFineNoticeAttachment.run({ expenseId: changedId }, leader), denied('permission-denied'), '팀장에게 삭제 권한은 추가하지 않음');
        const sourceModule = await import('./vehicleFineSource');
        const readSource = sourceModule.readVehicleFineSource;
        try {
            (sourceModule as any).readVehicleFineSource = async (hash: unknown) => {
                const result = await readSource(hash);
                await db.doc('workers/fine-leader-worker').update({ teamId: 'other-team' });
                return result;
            };
            await assert.rejects(photo(changedId, leader), error => ['permission-denied', 'failed-precondition'].includes((error as any).code), '다운로드 중 소속 변경 시 원본 반환 차단');
        } finally {
            (sourceModule as any).readVehicleFineSource = readSource;
            await db.doc('workers/fine-leader-worker').update({ teamId: 'fine-team' });
        }
        await assert.rejects(photo(changedId, {}), denied('unauthenticated'));
        await assert.rejects(photo(changedId, { auth: { uid: 'ordinary', token: {} } }), denied('permission-denied'));
        await assert.rejects(photo('../private'), denied('invalid-argument'));
        await assert.rejects(photo(firstId), denied('not-found'), '취소된 내역 사진 접근 차단');
        await assert.rejects(saveVehicleFineSource({ base64: png, sourceSha256: 'a'.repeat(64) }), denied('invalid-argument'));
        const [metadata] = await app.storage().bucket().file(vehicleFineSourcePath(sourceSha256)).getMetadata();
        assert(!metadata.metadata?.firebaseStorageDownloadTokens);
        const beforeRemoval = (await db.doc(`vehicleExpenses/${changedId}`).get()).data()!;
        await assert.rejects(deleteVehicleFineNoticeAttachment.run({ expenseId: changedId }, {} as any), denied('unauthenticated'));
        await assert.rejects(deleteVehicleFineNoticeAttachment.run({ expenseId: changedId }, { auth: { uid: 'ordinary', token: {} } } as any), denied('permission-denied'));
        await deleteVehicleFineNoticeAttachment.run({ expenseId: changedId }, context);
        assert.equal((await deleteVehicleFineNoticeAttachment.run({ expenseId: changedId }, context)).alreadyRemoved, true);
        const afterRemoval = (await db.doc(`vehicleExpenses/${changedId}`).get()).data()!;
        assert.equal(afterRemoval.amount, beforeRemoval.amount);
        assert.equal(afterRemoval.fineNotice.sourceSha256, beforeRemoval.fineNotice.sourceSha256);
        assert.equal(afterRemoval.fineNotice.attachmentRemoved, true);
        await assert.rejects(photo(changedId), denied('not-found'));
        await assert.rejects(photo(changedId, leader), denied('not-found'));
        assert.equal((await readVehicleFineSource(sourceSha256)).base64, png, '다른 고지서가 공유하는 원본과 감사 이력은 보존');

        const signUp = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'fine-test@example.test', password: 'test-password-only', returnSecureToken: true }),
        }).then(response => response.json()) as any;
        assert(signUp.idToken);
        await db.doc(`users/${signUp.localId}`).set({ status: 'active', role: 'support' });
        const storageUrl = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${app.storage().bucket().name}/o/${encodeURIComponent(vehicleFineSourcePath(sourceSha256))}`;
        assert.equal((await fetch(storageUrl + '?alt=media', { headers: { Authorization: `Firebase ${signUp.idToken}` } })).status, 403);
        assert.equal((await fetch(storageUrl, { method: 'DELETE', headers: { Authorization: `Firebase ${signUp.idToken}` } })).status, 403);
    } finally { await app.delete(); }
});
