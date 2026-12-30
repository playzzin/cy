import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import WorkerSummaryPage from './WorkerSummaryPage';
import { manpowerService } from '../../services/manpowerService';
import html2canvas from 'html2canvas';
import { useActiveOfficeRole, useRestrictedTeamWorkflow } from '../../routes/TeamWorkflowGate';
import { TeamMobileProvider } from '../../components/team-mobile/TeamMobileUI';
import { getTeamScopedRows } from '../../services/teamScopedReadService';
import { deleteWorkerDirectPayAccount, readWorkerBankPhoto, saveWorkerBankPhoto } from '../../services/workerBankPhotoService';
import { analyzeBankAccountPhoto } from '../../services/bankAccountPhotoService';
import { supportTeamDocumentService } from '../../services/supportTeamDocumentService';

let mockIsPreviewFrame = false;
let mockDevAdmin = false;
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: mockDevAdmin ? 'dev-admin' : 'test-user' } }) }));
jest.mock('../../utils/devPreviewRuntime', () => ({ get isDevPreviewFrame() { return mockIsPreviewFrame; } }));
jest.mock('../../routes/TeamWorkflowGate', () => ({ useRestrictedTeamWorkflow: jest.fn(), useActiveOfficeRole: jest.fn() }));
jest.mock('../../services/teamScopedReadService', () => ({ getTeamScopedRows: jest.fn() }));
jest.mock('../../services/supportTeamDocumentService', () => ({ supportTeamDocumentService: { list: jest.fn(), read: jest.fn() } }));

jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: jest.fn(), updateWorker: jest.fn() } }));
jest.mock('../../services/bankAccountPhotoService', () => ({
    ...jest.requireActual('../../services/bankAccountPhotoService'), analyzeBankAccountPhoto: jest.fn(),
}));
jest.mock('../../services/workerBankPhotoService', () => ({
    ...jest.requireActual('../../services/workerBankPhotoService'), deleteWorkerDirectPayAccount: jest.fn(), readWorkerBankPhoto: jest.fn(), saveWorkerBankPhoto: jest.fn(),
}));
jest.mock('../../services/teamService', () => ({
    teamService: { getTeams: async () => [
        { id: 'a', name: '가상 A팀', companyName: '청연', color: '#228be6' },
        { id: 'b', name: '가상 B팀', companyName: '청연', color: '#12b886' }
    ] }
}));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: async () => [] } }));
jest.mock('../../config/firebase', () => ({ storage: {} }));
jest.mock('firebase/storage', () => ({ ref: jest.fn(), getDownloadURL: jest.fn() }));
jest.mock('../../services/identityDocumentLogService', () => ({ recordIdentityDocumentLog: jest.fn() }));
jest.mock('../../utils/swal', () => ({ toast: { error: jest.fn(), warning: jest.fn(), info: jest.fn(), success: jest.fn() } }));
jest.mock('html2canvas', () => jest.fn());
jest.mock('file-saver', () => ({ saveAs: jest.fn() }));

beforeEach(() => {
    jest.clearAllMocks();
    mockIsPreviewFrame = false;
    mockDevAdmin = false;
    jest.mocked(useActiveOfficeRole).mockReturnValue(false);
    jest.mocked(supportTeamDocumentService.list).mockResolvedValue([]);
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(false);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([
        { id: 'one', name: '가상가', teamId: 'a', teamName: '가상 A팀', status: '재직', fileNameSaved: 'synthetic/identity.png', bankPhotoId: 'basic-photo' },
        { id: 'two', name: '가상나', teamId: 'a', teamName: '가상 A팀', status: '재직', fileNameSaved: ' ', directPayBankPhotoId: 'direct-pay-photo' },
        { id: 'three', name: '가상다', teamId: 'b', teamName: '가상 B팀', status: '재직' },
        { id: 'inactive', name: '가상퇴사', teamId: 'a', status: '퇴사' }
    ]);
});

test.each([
    ['팀장', true, false, false, false],
    ['권한 미확인', false, false, false, false],
    ['사무실의 팀장 메뉴', false, true, true, false],
    ['사용자 미리보기', false, true, false, true],
    ['개발 관리자', false, true, false, false],
    ['사무실', false, true, false, false],
] as const)('%s의 요약 표와 검색에서 같은 개인정보 범위를 적용한다', async (role, restricted, office, teamMenu, preview) => {
    mockIsPreviewFrame = preview;
    mockDevAdmin = role === '개발 관리자';
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(restricted);
    jest.mocked(useActiveOfficeRole).mockReturnValue(office);
    const worker = { id: 'one', teamId: 'a', name: '가상가', status: '재직', idNumber: '001332-1234567', contact: '01000004567' };
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([worker]);
    jest.mocked(getTeamScopedRows).mockResolvedValue([{ teams: [{ id: 'a', name: '가상팀' }], workers: [worker], documentWorkerIds: [] }]);
    render(<TeamMobileProvider enabled={teamMenu}><WorkerSummaryPage /></TeamMobileProvider>);
    fireEvent.click(await screen.findByRole('checkbox', { name: '가상가 선택' }));
    const table = screen.getByRole('table');
    const officeView = role === '사무실';
    expect(table).toHaveTextContent(officeView ? worker.idNumber : '001332-*******');
    expect(table).toHaveTextContent(officeView ? worker.contact : '***-****-4567');
    expect(/1234567|01000004567/.test(document.body.innerHTML)).toBe(officeView);
    expect(Boolean(screen.queryByRole('button', { name: '개인정보 전체보기' }))).toBe(restricted || teamMenu);
    if (teamMenu) fireEvent.click(screen.getByRole('button', { name: '개인정보 전체보기' }));
    expect(table).toHaveTextContent(officeView || teamMenu ? worker.idNumber : '001332-*******');
    expect(screen.queryByRole('checkbox', { name: '공유 자료에 원문 포함' })).toBeNull();
    act(() => { window.dispatchEvent(new Event('beforeprint')); });
    expect(screen.getByRole('table')).toHaveTextContent(officeView ? worker.idNumber : '001332-*******');
    expect(/1234567|01000004567/.test(document.body.innerHTML)).toBe(officeView);
    act(() => { window.dispatchEvent(new Event('afterprint')); });
    fireEvent.change(screen.getByPlaceholderText(/이름 또는/), { target: { value: '1234567' } });
    expect(Boolean(screen.queryByRole('checkbox', { name: '가상가 선택' }))).toBe(officeView);
});

test('팀장 요약은 선택 인원만 다시 조회하고, 취소한 응답이나 선택 변경 후에 원문을 남기지 않는다', async () => {
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    const original = { id: 'one', idNumber: '991332-1234567', contact: '010-0000-4321' };
    const directory = { teams: [{ id: 'a', name: '가상팀' }], documentWorkerIds: ['one'], workers: [
        { id: 'one', name: '가상가', teamId: 'a', idNumber: '991332-*******', contact: '***-****-4321', address: '가상주소' },
        { id: 'two', name: '가상나', teamId: 'a' },
    ] };
    let finish!: (rows: typeof original[]) => void;
    jest.mocked(getTeamScopedRows).mockResolvedValueOnce([directory])
        .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
        .mockResolvedValueOnce([original]).mockResolvedValueOnce([original]).mockRejectedValueOnce(new Error('denied'));
    render(<WorkerSummaryPage />);
    fireEvent.click(await screen.findByRole('checkbox', { name: '가상가 선택' }));
    const show = () => fireEvent.click(screen.getByRole('button', { name: '개인정보 전체보기' }));
    show();
    expect(getTeamScopedRows).toHaveBeenLastCalledWith('worker_report_identifiers', { workerIds: ['one'], view: 'summary', includeRetired: false });
    fireEvent.click(screen.getByRole('button', { name: '개인정보 조회 취소' }));
    await act(async () => finish([original]));
    expect(document.body.innerHTML).not.toMatch(/1234567|010-0000|가상주소/);
    show();
    expect(await screen.findByText('991332-1234567')).toHaveAttribute('data-share-value', '991332-*******');
    expect(screen.getByText('010-0000-4321')).toHaveAttribute('data-share-value', '***-****-4321');
    act(() => { window.dispatchEvent(new Event('beforeprint')); });
    expect(document.body.innerHTML).not.toMatch(/1234567|010-0000|가상주소/);
    show();
    await screen.findByText('991332-1234567');
    fireEvent.click(screen.getByRole('checkbox', { name: '가상나 선택' }));
    expect(document.body.innerHTML).not.toMatch(/1234567|010-0000|가상주소/);
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('개인정보를 불러오지 못했습니다');
    expect(document.body.innerHTML).not.toMatch(/1234567|010-0000|가상주소/);
});

const setupLeaderShare = async () => {
    const original = { id: 'one', idNumber: '991332-1234567', contact: '010-0000-4321' };
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    jest.mocked(getTeamScopedRows).mockResolvedValueOnce([{
        teams: [{ id: 'a', name: '가상팀' }], documentWorkerIds: ['one'],
        workers: [
            { id: 'one', teamId: 'a', name: '가상하나', idNumber: '991332-*******', contact: '***-****-4321', address: '가상주소', bloodType: 'AB' },
            { id: 'two', teamId: 'a', name: '가상둘' },
        ],
    }]).mockResolvedValue([original]);
    const write = jest.fn().mockResolvedValue(undefined);
    const share = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } });
    Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: jest.fn() });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:sample') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });

    const captures: string[] = [];
    (html2canvas as jest.Mock).mockImplementation(async (table, options) => {
        const clone = table.cloneNode(true) as HTMLTableElement;
        // eslint-disable-next-line testing-library/no-node-access -- match the exporter's clone
        clone.querySelectorAll('[data-html2canvas-ignore]').forEach(node => node.remove());
        options.onclone(document, clone);
        captures.push(clone.textContent || '');
        return { toBlob: (callback: BlobCallback) => callback(new Blob(['synthetic'], { type: 'image/png' })) };
    });
    render(<WorkerSummaryPage />);
    fireEvent.click(await screen.findByRole('checkbox', { name: '가상하나 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '개인정보 전체보기' }));
    const include = await screen.findByRole('checkbox', { name: '공유 자료에 원문 포함' });
    return { include, captures, write, share };
};

test('팀장 명단은 전체보기와 공유 동의를 구분하고 PC 복사와 모바일 미리보기에 같은 선택 행만 담는다', async () => {
    const { include, captures, write, share } = await setupLeaderShare();
    expect(include).not.toBeChecked();
    const copy = screen.getByRole('button', { name: 'PC 공유' });
    fireEvent.click(copy);
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(captures[0]).toContain('991332-*******');
    expect(captures[0]).not.toMatch(/1234567|010-0000|가상주소|AB형/);
    fireEvent.click(include);
    fireEvent.click(copy);
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    for (const value of ['991332-1234567', '010-0000-4321', '가상주소', 'AB형']) expect(captures[1]).toContain(value);
    expect(captures[1]).not.toMatch(/가상둘|신분증|통장사본/);
    fireEvent.click(screen.getByRole('button', { name: '모바일 공유' }));
    const dialog = await screen.findByRole('dialog', { name: '작업자 요약 공유 미리보기' });
    // The preview canvas stays white, even when the team menu uses dark native controls.
    expect(dialog).toHaveStyle({ colorScheme: 'light' });
    expect(captures[2]).toBe(captures[1]);
    expect(share).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: '공유창 열기' }));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ files: [expect.any(File)] }));
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:sample'));
    fireEvent.click(screen.getByRole('checkbox', { name: '가상둘 선택' }));
    expect(screen.queryByRole('checkbox', { name: '공유 자료에 원문 포함' })).toBeNull();
    expect(document.body.innerHTML).not.toContain('991332-1234567');
});

test('명단의 원문이 일부만 도착하면 확인되지 않은 인원과 함께 원문 공유를 열지 않는다', async () => {
    const { include, write, share } = await setupLeaderShare();
    fireEvent.click(include);
    fireEvent.click(screen.getByRole('checkbox', { name: '가상둘 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '개인정보 전체보기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('개인정보를 불러오지 못했습니다');
    expect(screen.queryByRole('checkbox', { name: '공유 자료에 원문 포함' })).toBeNull();
    expect(document.body.innerHTML).not.toContain('991332-1234567');
    expect(write).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
});

test('명단 캡처 도중 숨기면 원문을 클립보드로 전달하지 않고 다음 조회도 가림으로 시작한다', async () => {
    const { include, write } = await setupLeaderShare();
    let finish!: BlobCallback;
    (html2canvas as jest.Mock).mockResolvedValueOnce({ toBlob: (callback: BlobCallback) => { finish = callback; } });
    fireEvent.click(include);
    fireEvent.click(screen.getByRole('button', { name: 'PC 공유' }));
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '개인정보 숨기기' }));
    await act(async () => finish(new Blob(['synthetic'], { type: 'image/png' })));
    expect(write).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '개인정보 전체보기' }));
    expect(await screen.findByRole('checkbox', { name: '공유 자료에 원문 포함' })).not.toBeChecked();
});

test('팀장 미리보기의 내 팀 서류도 동일한 조회 API를 사용하고 등록은 비활성화한다', async () => {
    mockIsPreviewFrame = true;
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    jest.mocked(getTeamScopedRows).mockResolvedValue([{
        teams: [{ id: 'a', name: '가상 A팀' }],
        workers: [{ id: 'one', name: '가상가', teamId: 'a', status: '재직', directPayBankPhotoId: 'fixture' }], documentWorkerIds: ['one'],
    }]);
    jest.mocked(supportTeamDocumentService.read).mockResolvedValue(new File(['fixture'], 'own.png', { type: 'image/png' }));
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:own') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    await openPage();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상가 선택' }));
    expect(screen.queryByRole('button', { name: '개인정보 전체보기' })).toBeNull();
    expect(screen.getByRole('button', { name: '직불용 통장사본 등록' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '직불용 통장사본 공유' }));
    await screen.findByAltText('가상가 직불용 통장사본 공유 미리보기');
    expect(supportTeamDocumentService.read).toHaveBeenCalledWith('one', 'directPayBank', expect.any(String), expect.any(AbortSignal), false);
    expect(readWorkerBankPhoto).not.toHaveBeenCalled();
});

test('서버 조회 대상에서 제외된 인원의 서류를 미등록으로 표시하거나 공유하지 않는다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(true);
    (getTeamScopedRows as jest.Mock).mockResolvedValue([{
        teams: [{ id: 'a', legacyId: 'legacy-a', name: '가상 A팀' }, { id: 'b', name: '가상 B팀' }],
        workers: [
            { id: 'one', name: '가상가', teamId: 'a', status: '재직' },
            { id: 'two', name: '가상나', teamId: 'legacy-a', status: '재직' },
            { id: 'other', name: '다른 팀 인원', teamId: 'b' },
            { id: 'unassigned', name: '미배정 인원' },
            { id: 'retired', name: '퇴사 인원', teamId: 'b', status: '퇴사' },
        ], documentWorkerIds: ['one', 'two'],
    }]);
    await openPage();
    expect(getTeamScopedRows).toHaveBeenCalledWith('worker_summary_directory', { includeRetired: true });
    expect(manpowerService.getWorkers).not.toHaveBeenCalled();
    expect(screen.getByRole('option', { name: '전체 팀 보기 (3명)' })).toBeInTheDocument();
    expect(screen.queryByText('미배정 인원')).not.toBeInTheDocument();
    expect(screen.queryByText('퇴사 인원')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상가 선택' }));
    fireEvent.change(screen.getByRole('combobox', { name: '소속 팀' }), { target: { value: 'b' } });
    fireEvent.click(screen.getByRole('checkbox', { name: '다른 팀 인원 선택' }));
    expect(screen.getByRole('status')).toHaveTextContent('2명 선택');
    expect(screen.getByRole('table')).toHaveTextContent('가상가');
    expect(screen.getByRole('table')).toHaveTextContent('다른 팀 인원');
    expect(screen.getByText(/선택 인원 중 1명은 서류 공유 대상에서 제외/)).toBeInTheDocument();
    const otherTeamRow = screen.getByRole('row', { name: /다른 팀 인원/ });
    expect(within(otherTeamRow).getByLabelText('신분증 조회 대상 아님')).toBeInTheDocument();
    expect(within(otherTeamRow).getByLabelText('직불용 통장사본 조회 대상 아님')).toBeInTheDocument();
    expect(within(otherTeamRow).queryByText('미등록')).not.toBeInTheDocument();
});

test('지원 이력이나 월 조건 없이 다른 팀장의 등록 여부와 신분증·통장 공유를 제공한다', async () => {
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    jest.mocked(getTeamScopedRows).mockResolvedValue([{
        teams: [{ id: 'a', name: '가상 A팀' }],
        workers: [{ id: 'one', name: '가상가', teamId: 'a', status: '재직' }], documentWorkerIds: ['one'],
    }]);
    jest.mocked(supportTeamDocumentService.list).mockResolvedValue([{
        id: 'guest', name: '가상 방문자', teamId: 'other', teamName: '다른 팀', role: '팀장', relation: 'other',
        hasIdentity: true, hasBank: false, hasDirectPayBank: true,
    }]);
    jest.mocked(supportTeamDocumentService.read).mockResolvedValue(new File(['fixture'], 'guest.png', { type: 'image/png' }));
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:guest') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    await openPage();
    fireEvent.click(await screen.findByRole('checkbox', { name: '가상 방문자 선택' }));
    const row = screen.getByRole('row', { name: /가상 방문자/ });
    expect(within(row).getByLabelText('신분증 등록')).toBeInTheDocument();
    expect(within(row).getByLabelText('직불용 통장사본 등록')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '직불용 통장사본 등록' })).toBeDisabled();
    for (const [button, kind, preview] of [
        ['신분증 공유', 'identity', '가상 방문자 신분증 공유 미리보기'],
        ['직불용 통장사본 공유', 'directPayBank', '가상 방문자 직불용 통장사본 공유 미리보기'],
    ]) {
        fireEvent.click(screen.getByRole('button', { name: button }));
        await screen.findByAltText(preview);
        expect(supportTeamDocumentService.read).toHaveBeenLastCalledWith('guest', kind, expect.any(String), expect.any(AbortSignal), false);
        fireEvent.click(screen.getByRole('button', { name: `${button} 닫기` }));
    }
    expect(readWorkerBankPhoto).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('서류 기준월')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '신분증 공유' })).toBeEnabled();
    expect(supportTeamDocumentService.list).toHaveBeenLastCalledWith(expect.any(AbortSignal), true);
});

test('지원팀 서버 조회 실패를 미등록과 구별하고 재시도 후 등록 상태로 갱신한다', async () => {
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    jest.mocked(getTeamScopedRows).mockResolvedValue([{
        teams: [{ id: 'a', name: '가상 A팀' }, { id: 'b', name: '가상 B팀' }],
        workers: [{ id: 'one', name: '가상가', teamId: 'a' }, { id: 'other', name: '다른 팀 인원', teamId: 'b' }], documentWorkerIds: ['one'],
    }]);
    jest.mocked(supportTeamDocumentService.list).mockRejectedValueOnce(new Error('functions/not-found'));
    await openPage();
    fireEvent.click(screen.getByRole('checkbox', { name: '다른 팀 인원 선택' }));
    await screen.findByRole('alert');
    const row = screen.getByRole('row', { name: /다른 팀 인원/ });
    expect(within(row).getByLabelText('신분증 조회 실패')).toBeInTheDocument();
    expect(within(row).queryByText('미등록')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '신분증 공유' })).toBeDisabled();
    jest.mocked(supportTeamDocumentService.list).mockResolvedValue([{
        id: 'other', name: '다른 팀 인원', teamId: 'b', teamName: '가상 B팀', role: '', relation: 'other',
        hasIdentity: true, hasBank: false, hasDirectPayBank: false,
    }]);
    fireEvent.click(screen.getByRole('button', { name: '서류 다시 확인' }));
    await within(row).findByLabelText('신분증 등록');
    expect(within(row).getByLabelText('직불용 통장사본 미등록')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '신분증 공유' })).toBeEnabled();
});

test('팀 조회 권한을 확인하지 못하면 전체 작업자 조회로 대체하지 않는다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(true);
    (getTeamScopedRows as jest.Mock).mockResolvedValue(null);
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<WorkerSummaryPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('소속 팀 연결');
    expect(manpowerService.getWorkers).not.toHaveBeenCalled();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    log.mockRestore();
});

async function openPage() {
    render(<WorkerSummaryPage />);
    await screen.findByRole('checkbox', { name: '가상가 선택' });
}

test('퇴사자 포함은 인원수·검색·전체 선택에 적용되고 해제하면 퇴사자 선택만 지운다', async () => {
    await openPage();
    const toggle = screen.getByRole('checkbox', { name: '퇴사자 포함' });
    expect(toggle).not.toBeChecked();
    expect(screen.getByRole('option', { name: '전체 팀 보기 (3명)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상가 선택' }));
    fireEvent.click(toggle);
    expect(screen.getByRole('option', { name: '전체 팀 보기 (4명)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /가상 A팀 \(3명\)/ })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '가상퇴사' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /목록 전체 선택/ }));
    expect(screen.getByRole('table')).toHaveTextContent('가상퇴사');
    expect(screen.getByRole('status')).toHaveTextContent('2명 선택');
    fireEvent.click(toggle);
    expect(screen.queryByRole('checkbox', { name: '가상퇴사 선택' })).not.toBeInTheDocument();
    expect(screen.getByRole('table')).not.toHaveTextContent('가상퇴사');
    expect(screen.getByRole('table')).toHaveTextContent('가상가');
    expect(screen.getByRole('status')).toHaveTextContent('1명 선택');
    fireEvent.click(toggle);
    expect(screen.getByRole('checkbox', { name: '가상퇴사 선택' })).not.toBeChecked();
});

test.each([false, true])('퇴사자의 신분증과 직불용 통장사본을 서버 권한 확인으로 조회한다 (팀 제한: %s)', async restricted => {
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(restricted);
    const workers = [
        { id: 'one', name: '가상가', teamId: 'a', status: '재직' },
        { id: 'retired', name: '가상퇴사', teamId: 'a', status: '퇴사', fileNameSaved: 'id_cards/synthetic.png', directPayBankPhotoId: 'photo' },
        { id: 'blocked', name: '가상출입금지', teamId: 'a', status: '출입금지', isActive: false },
        { id: 'deleted', name: '가상삭제', teamId: 'a', status: 'deleted', isActive: false },
    ];
    jest.mocked(manpowerService.getWorkers).mockResolvedValue(workers as any);
    jest.mocked(getTeamScopedRows).mockResolvedValue([{ teams: [{ id: 'a', name: '가상 A팀' }], workers, documentWorkerIds: ['one', 'retired'] }]);
    jest.mocked(supportTeamDocumentService.read).mockResolvedValue(new File(['fixture'], 'retired.png', { type: 'image/png' }));
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:retired') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    await openPage();
    fireEvent.click(screen.getByRole('checkbox', { name: '퇴사자 포함' }));
    expect(screen.queryByText('가상출입금지')).not.toBeInTheDocument();
    expect(screen.queryByText('가상삭제')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상퇴사 선택' }));
    expect(screen.getByRole('button', { name: '직불용 통장사본 등록' })).toBeDisabled();
    for (const [label, kind] of [['신분증', 'identity'], ['직불용 통장사본', 'directPayBank']]) {
        fireEvent.click(screen.getByRole('button', { name: `${label} 공유` }));
        await screen.findByAltText(`가상퇴사 ${label} 공유 미리보기`);
        expect(supportTeamDocumentService.read).toHaveBeenLastCalledWith('retired', kind, expect.any(String), expect.any(AbortSignal), true);
        fireEvent.click(screen.getByRole('button', { name: `${label} 공유 닫기` }));
    }
    expect(readWorkerBankPhoto).not.toHaveBeenCalled();
});

test('서류 조회 명단으로만 들어온 퇴사자도 기본 목록에서 제외한다', async () => {
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    jest.mocked(getTeamScopedRows).mockResolvedValue([{ teams: [{ id: 'a', name: '가상 A팀' }], workers: [{ id: 'one', name: '가상가', teamId: 'a' }], documentWorkerIds: ['one'] }]);
    jest.mocked(supportTeamDocumentService.list).mockResolvedValue([{ id: 'guest-retired', name: '가상타팀퇴사', teamId: 'a', teamName: '가상 A팀', role: '', relation: 'other', status: '퇴사', hasIdentity: true, hasBank: true, hasDirectPayBank: true }]);
    await openPage();
    expect(screen.queryByText('가상타팀퇴사')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: '퇴사자 포함' }));
    expect(await screen.findByRole('checkbox', { name: '가상타팀퇴사 선택' })).toBeInTheDocument();
});

test('팀과 검색어를 바꿔도 선택을 유지하고 전체 선택은 현재 목록에만 적용한다', async () => {
    await openPage();
    expect(screen.queryByRole('checkbox', { name: '가상퇴사 선택' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상다 선택' }));
    fireEvent.change(screen.getByRole('combobox', { name: '소속 팀' }), { target: { value: 'a' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /목록 전체 선택/ }));
    expect(screen.getByRole('status')).toHaveTextContent('3명 선택');
    const firstRow = screen.getByRole('row', { name: /가상가/ });
    expect(within(firstRow).getByLabelText('신분증 등록')).toBeInTheDocument();
    expect(within(firstRow).getByLabelText('직불용 통장사본 미등록')).toBeInTheDocument();
    const secondRow = screen.getByRole('row', { name: /가상나/ });
    expect(within(secondRow).getByLabelText('신분증 미등록')).toBeInTheDocument();
    expect(within(secondRow).getByLabelText('직불용 통장사본 등록')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /목록 전체 선택/ }));
    expect(screen.getByRole('status')).toHaveTextContent('1명 선택');
    expect(screen.getByRole('status')).toHaveTextContent('현재 목록 밖 1명 포함');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '' } });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '  가상다  ' } });
    expect(screen.getByRole('checkbox', { name: '가상다 선택' })).toBeChecked();
});

test('부분 선택을 표시하고 선택만 보기에서 개별 해제와 빈 목록 복구가 가능하다', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상가 선택' }));
    expect((screen.getByRole('checkbox', { name: /목록 전체 선택/ }) as HTMLInputElement).indeterminate).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '선택만 1' }));
    expect(screen.queryByRole('checkbox', { name: '가상나 선택' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상가 선택' }));
    expect(screen.getByRole('checkbox', { name: /목록 전체 선택/ })).toBeDisabled();
    expect(screen.getByText('선택한 작업자가 없습니다')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '전체 작업자 보기' }));
    expect(screen.getByRole('checkbox', { name: '가상나 선택' })).toBeInTheDocument();
});

test('화면 전환 후 요약에 초점을 옮기고 카드에서 선택을 해제한다', async () => {
    await openPage();
    expect(screen.getByRole('button', { name: '요약 보기' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상가 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '요약 보기' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: '작업자 요약 1명 선택됨' })).toHaveFocus());
    expect(screen.getByRole('button', { name: '요약 확인 1' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '가상가 선택 해제' }));
    expect(screen.getByRole('status')).toHaveTextContent('0명 선택');
    expect(screen.getByRole('button', { name: 'PC 공유' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '모바일 공유' })).toBeDisabled();
});

test('검색 결과가 없어도 선택은 보존되며 검색어만 지울 수 있다', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상가 선택' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '없는 이름' } });
    expect(screen.getByText('조건에 맞는 작업자가 없습니다')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1명 선택');
    fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }));
    expect(screen.getByRole('checkbox', { name: '가상가 선택' })).toBeChecked();
});

test.each(['PC 공유', '모바일 공유'])('%s는 신분증·직불용 통장사본 사진을 제외한 명단만 만든다', async action => {
    const share = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    const write = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } });
    Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: jest.fn() });
    (html2canvas as jest.Mock).mockImplementation(async (table, options) => {
        const clone = table.cloneNode(true) as HTMLTableElement;
        // html2canvas omits these UI-only cells before invoking onclone.
        // eslint-disable-next-line testing-library/no-node-access -- reproduce html2canvas's detached export clone
        clone.querySelectorAll('[data-html2canvas-ignore]').forEach(node => node.remove());
        options.onclone(document, clone);
        expect(clone).toHaveAttribute('data-export', 'true');
        expect(clone.style.width).toBe('1080px');
        expect(clone.textContent).not.toContain('신분증');
        expect(clone.textContent).not.toContain('직불용 통장사본');
        expect(within(clone).queryByRole('img')).not.toBeInTheDocument();
        expect(options.windowWidth).toBe(1280);
        expect(table).not.toHaveAttribute('data-export');
        return { toBlob: (callback: BlobCallback) => callback(new Blob(['synthetic'], { type: 'image/png' })) };
    });
    await openPage();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상가 선택' }));
    expect(screen.queryByRole('checkbox', { name: '신분증 보기' })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '신분증' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '통장사본 직불용' })).toBeInTheDocument();
    expect(readWorkerBankPhoto).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: action }));
    await waitFor(() => expect(action === 'PC 공유' ? write : share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls.map(([data]) => data.files.length)).toEqual(action === '모바일 공유' ? [1] : []);
});

test.each([false, true])('작업자 요약에서 직불용 통장사본을 등록·공유한다 (팀 제한: %s)', async restricted => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(restricted);
    (getTeamScopedRows as jest.Mock).mockResolvedValue([{
        teams: [{ id: 'a', name: '가상 A팀' }],
        workers: [{ id: 'one', name: '가상가', teamId: 'a', status: '재직', bankPhotoId: 'a'.repeat(32) }],
        documentWorkerIds: ['one'],
    }]);
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:bank-copy') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    Object.defineProperty(window, 'crypto', { configurable: true, value: jest.requireActual('crypto').webcrypto });
    const file = new File(['synthetic-original'], 'bank.png', { type: 'image/png' });
    (saveWorkerBankPhoto as jest.Mock).mockImplementation(async (_id, _file, photoId) => photoId);
    (readWorkerBankPhoto as jest.Mock).mockResolvedValue(file);
    await openPage();
    for (const label of ['PC 공유', '모바일 공유', '신분증 공유', '직불용 통장사본 공유', '직불용 통장사본 등록']) {
        expect(screen.getByRole('button', { name: label })).toBeDisabled();
    }
    fireEvent.click(screen.getByRole('checkbox', { name: '가상가 선택' }));
    const selectedRow = screen.getByRole('row', { name: /가상가/ });
    expect(within(selectedRow).getByLabelText('직불용 통장사본 미등록')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '직불용 통장사본 등록' }));
    if (!restricted) fireEvent.click(screen.getByRole('button', { name: '계좌 입력 없이 사진만 등록' }));
    expect(screen.queryByRole('button', { name: /직불용 계좌 등록\/수정/ })).not.toBeInTheDocument();
    expect(screen.getByText(/은행명·계좌번호·예금주는 변경되지 않습니다/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('가상가 직불용 통장사본 선택'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: '사진 1장 원본 등록' }));
    await screen.findByText(/1장 등록 완료/);
    expect(saveWorkerBankPhoto).toHaveBeenCalledWith('one', file, expect.any(String), '', 'directPay');
    expect(manpowerService.updateWorker).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '직불용 통장사본 등록 닫기' }));
    expect(within(selectedRow).getByLabelText('직불용 통장사본 등록')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '직불용 통장사본 공유' }));
    await screen.findByAltText('가상가 직불용 통장사본 공유 미리보기');
    expect(readWorkerBankPhoto).toHaveBeenCalledWith('one', '01_가상가_직불용 통장사본', expect.any(AbortSignal), 'directPay');
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(manpowerService.updateWorker).not.toHaveBeenCalled();
    const savedPhotoId = (saveWorkerBankPhoto as jest.Mock).mock.calls[0][2];
    fireEvent.click(screen.getByRole('button', { name: '직불용 통장사본 공유 닫기' }));
    fireEvent.click(screen.getByRole('button', { name: '직불용 통장사본 등록' }));
    if (!restricted) fireEvent.click(screen.getByRole('button', { name: '계좌 입력 없이 사진만 등록' }));
    expect(screen.getByText('기존 직불용 통장사본 있음')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('가상가 직불용 통장사본 선택'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: '사진 1장 원본 등록' }));
    await waitFor(() => expect(saveWorkerBankPhoto).toHaveBeenCalledTimes(2));
    expect(saveWorkerBankPhoto).toHaveBeenLastCalledWith('one', file, expect.any(String), savedPhotoId, 'directPay');
});

test('선택한 작업자별로 새 사진과 기존 원본을 분석하고 확인한 직불 계좌만 저장한다', async () => {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:fixture') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    Object.defineProperty(window, 'crypto', { configurable: true, value: jest.requireActual('crypto').webcrypto });
    const file = new File(['synthetic'], 'bank.png', { type: 'image/png' });
    const fields = { bankName: '검증은행', accountNumber: '000123456789', accountHolder: '가상가' };
    jest.mocked(analyzeBankAccountPhoto).mockResolvedValue(fields);
    jest.mocked(readWorkerBankPhoto).mockResolvedValue(file);
    jest.mocked(saveWorkerBankPhoto).mockImplementation(async (_id, _file, photoId) => photoId);
    await openPage();
    for (const name of ['가상가', '가상나']) fireEvent.click(screen.getByRole('checkbox', { name: `${name} 선택` }));
    fireEvent.click(screen.getByRole('button', { name: '직불용 통장사본 등록' }));
    fireEvent.click(screen.getByRole('button', { name: '가상가 직불용 계좌 등록/수정' }));
    fireEvent.change(screen.getByLabelText('직불용 계좌 사진 선택'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByLabelText('직불용 계좌 계좌번호')).toHaveValue(fields.accountNumber));
    expect(manpowerService.updateWorker).not.toHaveBeenCalled();
    expect(saveWorkerBankPhoto).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('직불용 계좌 계좌번호'), { target: { value: '000987654321' } });
    fireEvent.click(screen.getByRole('button', { name: '직불용 계좌 저장' }));
    await screen.findByRole('button', { name: '가상가 직불용 계좌 등록/수정' });
    expect(manpowerService.updateWorker).toHaveBeenCalledWith('one', {
        directPayBankName: fields.bankName, directPayAccountNumber: '000987654321', directPayAccountHolder: fields.accountHolder,
    }, 'silent');
    expect(saveWorkerBankPhoto).toHaveBeenCalledWith('one', file, expect.any(String), '', 'directPay');
    expect(screen.getByText('직불 계좌 등록됨 · 통장사본 등록됨')).toBeVisible();

    jest.mocked(analyzeBankAccountPhoto).mockResolvedValue({ ...fields, accountHolder: '가상나' });
    fireEvent.click(screen.getByRole('button', { name: '가상나 직불용 계좌 등록/수정' }));
    fireEvent.click(screen.getByRole('button', { name: '등록된 사진 보기' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Gemini로 자동입력' }));
    await waitFor(() => expect(screen.getByLabelText('직불용 계좌 계좌번호')).toHaveValue(fields.accountNumber));
    fireEvent.click(screen.getByRole('button', { name: '직불용 계좌 저장' }));
    await screen.findByRole('button', { name: '가상나 직불용 계좌 등록/수정' });
    expect(manpowerService.updateWorker).toHaveBeenLastCalledWith('two', {
        directPayBankName: fields.bankName, directPayAccountNumber: fields.accountNumber, directPayAccountHolder: '가상나',
    }, 'silent');
    expect(saveWorkerBankPhoto).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('직불 계좌 등록됨 · 통장사본 등록됨')).toHaveLength(2);
});

test('작업자 요약에서 직불용 계좌를 삭제하면 통장사본도 미등록으로 갱신한다', async () => {
    jest.mocked(deleteWorkerDirectPayAccount).mockResolvedValue({ directPayBankName: '', directPayAccountNumber: '', directPayAccountHolder: '', directPayBankPhotoId: '' });
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    await openPage();
    fireEvent.click(screen.getByRole('checkbox', { name: '가상나 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '직불용 통장사본 등록' }));
    fireEvent.click(screen.getByRole('button', { name: '가상나 직불용 계좌 등록/수정' }));
    fireEvent.click(screen.getByRole('button', { name: '직불용 계좌 삭제' }));
    expect(deleteWorkerDirectPayAccount).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '삭제 확인' }));
    await screen.findByRole('button', { name: '가상나 직불용 계좌 등록/수정' });
    expect(screen.getByText('직불 계좌 미등록 · 통장사본 미등록')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '직불용 통장사본 등록 닫기' }));
    expect(within(screen.getByRole('row', { name: /가상나/ })).getByLabelText('직불용 통장사본 미등록')).toBeInTheDocument();
});
