import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import AccommodationQuickAssignmentModal from './QuickAssignmentModal';
import { accommodationBillingTargetService } from '../../services/accommodationBillingTargetService';
import type { Accommodation } from '../../types/accommodation';

const mockDocuments = new Map<string, Record<string, unknown>>();
const mockSnapshot = (path: string) => ({
    id: path.split('/').pop(),
    exists: () => mockDocuments.has(path),
    data: () => mockDocuments.get(path),
});

jest.mock('../../config/firebase', () => ({ db: {} }));
jest.mock('../../services/teamScopedReadService', () => ({ getTeamScopedRows: async () => null }));
jest.mock('../../services/accommodationAssignmentService', () => ({ accommodationAssignmentService: {} }));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: async () => [] } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: async () => [] } }));
jest.mock('../../services/officeStaffService', () => ({ officeStaffService: { getOfficeStaff: async () => [] } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: async () => [
    { id: 'old-team', name: '기존팀', companyName: '청연이엔지' },
    { id: 'new-team', name: '새팀', companyName: '청연이엔지' },
] } }));
jest.mock('../../utils/swal', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock('firebase/firestore', () => ({
    doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`,
    collection: (_db: unknown, collection: string) => collection,
    where: (_field: string, _op: string, value: string) => value,
    query: (collection: string, roomId: string) => ({ collection, roomId }),
    getDocs: async ({ collection, roomId }: { collection: string; roomId: string }) => ({
        docs: [...mockDocuments.keys()].filter(path => path.startsWith(collection + '/')
            && mockDocuments.get(path)?.accommodationId === roomId).map(mockSnapshot),
    }),
    getDoc: async (path: string) => mockSnapshot(path),
    getDocFromServer: async (path: string) => mockSnapshot(path),
    serverTimestamp: () => null,
    runTransaction: async (_db: unknown, run: (transaction: unknown) => Promise<void>) => {
        const writes: (() => void)[] = [];
        const merge = (path: string, data: Record<string, unknown>) => {
            writes.push(() => mockDocuments.set(path, { ...mockDocuments.get(path), ...data }));
        };
        await run({ get: async (path: string) => mockSnapshot(path), update: merge, set: merge });
        writes.forEach(write => write());
    },
}));

const room = { id: 'room', name: '가상 숙소', address: '', status: 'active' } as Accommodation;
const oldPath = 'accommodation_billing_targets/room';

beforeEach(() => {
    mockDocuments.clear();
    mockDocuments.set(oldPath, {
        accommodationId: 'room', accommodationName: room.name, targetType: 'team', teamId: 'old-team',
        teamName: '기존팀', startDate: '2026-01-01', memo: '기존 청구 이력'
    });
});

it('청구 화면에서 12월 1일 적용을 저장하면 기존 청구 이력이 11월 30일까지 남는다', async () => {
    const onSuccess = jest.fn();
    render(<AccommodationQuickAssignmentModal accommodation={room} activeAssignments={[]}
        isOpen initialBillingSplitMode onClose={jest.fn()} onSuccess={onSuccess} />);
    const select = await screen.findByLabelText('청구대상 선택');
    await screen.findByRole('option', { name: /^새팀/ });
    const date = screen.getByLabelText('청구 적용 시작일');
    const save = screen.getByRole('button', { name: '청구대상 수정' });
    expect(save).toBeDisabled();
    fireEvent.change(select, { target: { value: 'team:new-team' } });
    fireEvent.change(date, { target: { value: '2026-12-01' } });
    fireEvent.click(save);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));

    expect(mockDocuments.get(oldPath)).toMatchObject({
        teamId: 'old-team', startDate: '2026-01-01', endDate: '2026-11-30', memo: '기존 청구 이력'
    });
    const timeline = await accommodationBillingTargetService.listTargetsByAccommodationId('room');
    expect(timeline).toHaveLength(2);
    expect(timeline[0]).toMatchObject({ teamId: 'new-team', startDate: '2026-12-01' });
});

it('같은 시작일을 다시 저장해도 중복 이력이 생기지 않고 다음 예약 이력이 유지된다', async () => {
    mockDocuments.set('accommodation_billing_targets/future', {
        accommodationId: 'room', targetType: 'team', teamId: 'future-team', startDate: '2027-01-01'
    });
    const target = { accommodationId: 'room', targetType: 'team' as const, teamId: 'new-team' };
    await accommodationBillingTargetService.changeTargetFromDate('room', '2026-12-01', target);
    await accommodationBillingTargetService.changeTargetFromDate('room', '2026-12-01', target);
    const timeline = await accommodationBillingTargetService.listTargetsByAccommodationId('room');
    expect(timeline.map(row => [row.teamId, row.startDate, row.endDate])).toEqual([
        ['future-team', '2027-01-01', undefined],
        ['new-team', '2026-12-01', '2026-12-31'],
        ['old-team', '2026-01-01', '2026-11-30'],
    ]);
});
