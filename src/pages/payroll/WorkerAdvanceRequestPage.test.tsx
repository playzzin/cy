import ToastViewport from '../../components/common/ToastViewport';
import { toastStore } from '../../utils/toast';
import { TeamMobileProvider } from '../../components/team-mobile/TeamMobileUI';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WorkerAdvanceRequestPage from './WorkerAdvanceRequestPage';
import { useRestrictedTeamWorkflow } from '../../routes/TeamWorkflowGate';
import { manpowerService } from '../../services/manpowerService';
import { dailyReportService } from '../../services/dailyReportService';
import { advancePaymentService } from '../../services/advancePaymentService';
import { advanceRequestService } from '../../services/advanceRequestService';
import { getTeamScopedRows } from '../../services/teamScopedReadService';
jest.mock('../../services/teamScopedReadService', () => ({ getTeamScopedRows: jest.fn() }));

jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'leader' } }) }));
jest.mock('../../routes/TeamWorkflowGate', () => ({ useRestrictedTeamWorkflow: jest.fn() }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: jest.fn() } }));
jest.mock('../../services/userService', () => ({ userService: { getUser: async () => ({ linkedWorkerIds: ['worker-a'] }) } }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { getWorkerRows: jest.fn() } }));
jest.mock('../../services/advancePaymentService', () => ({ advancePaymentService: { getAdvancePaymentsByYearMonth: jest.fn() } }));
jest.mock('../../services/advanceRequestService', () => ({ advanceRequestService: { listForWorkerIds: jest.fn(), createRequest: jest.fn(), cancelRequest: jest.fn(), deleteRequest: jest.fn(), setCategory: jest.fn() } }));
jest.mock('../../services/payrollConfigService', () => ({ ADVANCE_ITEM_LABEL_KEYS: ['advance1'] }));

const worker = { id: 'worker-a', legacyId: 'legacy-a', uid: 'leader', name: '테스트 팀장', teamId: 'team-a', status: '재직', payType: '월급제' };
const month = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};
beforeEach(() => {
    toastStore.reset();
    jest.clearAllMocks();
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID: () => 'delegation-request-id' } });
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(false);
    (getTeamScopedRows as jest.Mock).mockResolvedValue(null);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([worker]);
    (dailyReportService.getWorkerRows as jest.Mock).mockResolvedValue([
        { workerId: 'legacy-a', workerName: worker.name, date: `${month()}-01`, amount: 300000 },
        { workerId: 'different-worker', workerName: worker.name, date: `${month()}-01`, amount: 900000 },
    ]);
    (advancePaymentService.getAdvancePaymentsByYearMonth as jest.Mock).mockImplementation(async (year, m) =>
        `${year}-${String(m).padStart(2, '0')}` === month() ? [{ workerId: 'worker-a', items: { advance1: 50000 } }] : []);
    (advanceRequestService.listForWorkerIds as jest.Mock).mockResolvedValue([
        { id: 'request-a', workerId: 'worker-a', requesterUid: 'leader', yearMonth: month(), requestedAmount: 20000, status: 'requested' },
    ]);
    (advanceRequestService.cancelRequest as jest.Mock).mockResolvedValue(undefined);
    (advanceRequestService.deleteRequest as jest.Mock).mockResolvedValue(undefined);
});

it.each([false, true])('팀장 메뉴에서 월급제 작업자만 표시하고 검색한다 (모바일: %s)', async mobile => {
    const original = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true,
        value: () => ({ matches: mobile, addEventListener: jest.fn(), removeEventListener: jest.fn() }) });
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(!mobile);
    const member = { teamId: worker.teamId, status: '재직' };
    jest.mocked(getTeamScopedRows).mockResolvedValue([
        { ...worker, payType: '일급제' },
        { ...member, id: 'monthly', name: '월급 작업자', payType: '월급제' },
        { ...member, id: 'legacy-monthly', name: '이전 급여형태 작업자', salaryModel: ' 월급 ' },
        { ...member, id: 'weekly', name: '주급 작업자', payType: '주급제' },
        { ...member, id: 'unknown', name: '급여형태 미지정 작업자' },
        { ...member, id: 'retired', name: '퇴사한 월급 작업자', payType: '월급제', status: '퇴사' },
    ]);
    const view = render(<TeamMobileProvider enabled={mobile}><WorkerAdvanceRequestPage /></TeamMobileProvider>);
    try {
        await screen.findByRole('button', { name: /월급 작업자/ });
        expect(screen.getByRole('button', { name: /이전 급여형태 작업자/ })).toBeInTheDocument();
        for (const name of [/테스트 팀장/, /주급 작업자/, /급여형태 미지정 작업자/, /퇴사한 월급 작업자/]) {
            expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
        }
        const search = screen.getByPlaceholderText(mobile ? '이름 검색' : '이름, 팀 검색');
        fireEvent.change(search, { target: { value: worker.name } });
        expect(screen.getByText('작업자 없음')).toBeInTheDocument();
        expect(dailyReportService.getWorkerRows).not.toHaveBeenCalled();
    } finally { view.unmount(); window.matchMedia = original; }
});

it('팀장 메뉴 새로고침에서 일급제로 바뀐 작업자의 선택을 해제한다', async () => {
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    jest.mocked(getTeamScopedRows).mockResolvedValueOnce([worker]).mockResolvedValue([{ ...worker, payType: '일급제' }]);
    render(<WorkerAdvanceRequestPage />);
    const history = screen.getByRole('button', { name: '신청 내역·취소' });
    await screen.findByRole('article');
    expect(history).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
    await screen.findByText('작업자 없음');
    expect(history).toBeDisabled();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
});

it('일급제 작업자는 일반 작업자 메뉴에서 본인의 신청 내역을 조회한다', async () => {
    jest.mocked(getTeamScopedRows).mockResolvedValue([{ ...worker, payType: '일급제' }]);
    render(<WorkerAdvanceRequestPage />);
    await screen.findByRole('article');
    expect(screen.getByRole('heading', { name: worker.name })).toBeInTheDocument();
});

it('모바일은 작업자를 선택하면 가능액과 회차별 신청 금액을 표시한다', async () => {
    render(<ToastViewport />);
    const original = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: () => ({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() }) });
    (getTeamScopedRows as jest.Mock).mockResolvedValue([{ ...worker, role: '표시하지 않을 직책', teamName: '색상 팀', color: '#ff3300' }]);
    (advanceRequestService.createRequest as jest.Mock).mockResolvedValue('saved');
    const view = render(<WorkerAdvanceRequestPage />);
    try {
        expect(screen.queryByRole('textbox', { name: /신청 금액/ })).not.toBeInTheDocument();
        fireEvent.click(await screen.findByRole('button', { name: worker.name }));
        const first = await screen.findByRole('textbox', { name: '테스트 팀장 1회차 신청 금액' });
        await screen.findAllByText('230,000원');
        expect(screen.getByRole('img', { name: '색상 팀' })).toHaveStyle({ backgroundColor: '#ff3300' });
        expect(screen.queryByText('표시하지 않을 직책')).not.toBeInTheDocument();
        expect(screen.queryByText('당시 가능액')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: '선입금' })).not.toBeInTheDocument();
        fireEvent.change(first, { target: { value: '10000' } });
        fireEvent.blur(first);
        fireEvent.click(screen.getByRole('button', { name: '2회차' }));
        const second = screen.getByRole('textbox', { name: '테스트 팀장 2회차 신청 금액' });
        expect(second).toHaveValue('');
        fireEvent.change(second, { target: { value: '20000' } });
        fireEvent.click(screen.getByRole('button', { name: '1회차' }));
        expect(screen.getByRole('textbox', { name: '테스트 팀장 1회차 신청 금액' })).toHaveValue('10,000');
        fireEvent.click(screen.getByRole('button', { name: '테스트 팀장 가불 신청' }));
        await screen.findByText('가불 신청을 접수했습니다. 신청 내역에서 처리 상태를 확인하세요.');
        expect(advanceRequestService.createRequest).toHaveBeenCalledWith(expect.objectContaining({ category: 'first', requestedAmount: 10000, workerId: 'worker-a' }), expect.any(String));
    } finally { view.unmount(); window.matchMedia = original; }
});

it('팀장이 서버에서 허용한 소속 팀원을 선택해 가불을 대신 신청한다', async () => {
    render(<ToastViewport />);
    const member = { ...worker, id: 'member-a', legacyId: '', uid: '', name: '팀원 테스트' };
    (getTeamScopedRows as jest.Mock).mockResolvedValue([worker, member]);
    (dailyReportService.getWorkerRows as jest.Mock).mockResolvedValue([{ workerId: 'member-a', date: `${month()}-01`, amount: 300000 }]);
    (advanceRequestService.createRequest as jest.Mock).mockResolvedValue('saved');
    render(<WorkerAdvanceRequestPage />);
    fireEvent.click(await screen.findByRole('button', { name: /팀원 테스트/ }));
    await screen.findAllByText('300,000원');
    fireEvent.click(screen.getByRole('button', { name: '2회차' }));
    fireEvent.change(screen.getByRole('textbox', { name: '신청 금액 원' }), { target: { value: '10000' } });
    fireEvent.click(screen.getByRole('button', { name: '가불 신청' }));
    await waitFor(() => expect(advanceRequestService.createRequest).toHaveBeenCalledWith(
        expect.objectContaining({ workerId: 'member-a', requesterUid: 'leader', requestedAmount: 10000, category: 'second' }), expect.any(String)));
    await waitFor(() => expect(screen.getByRole('button', { name: '새로고침' })).toBeEnabled());
    expect(screen.getByText('가불 신청을 접수했습니다. 신청 내역에서 처리 상태를 확인하세요.')).toBeInTheDocument();
});

it.each([false, true])('금액 편집과 전각 숫자 입력을 유지하고 정규화된 금액으로 신청한다 (모바일: %s)', async mobile => {
    render(<ToastViewport />);
    const original = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true,
        value: () => ({ matches: mobile, addEventListener: jest.fn(), removeEventListener: jest.fn() }) });
    (getTeamScopedRows as jest.Mock).mockResolvedValue([worker]);
    (advanceRequestService.createRequest as jest.Mock).mockResolvedValue('saved');
    const view = render(<WorkerAdvanceRequestPage />);
    try {
        if (mobile) fireEvent.click(await screen.findByRole('button', { name: worker.name }));
        await screen.findAllByText('230,000원');
        const input = screen.getByRole('textbox', { name: mobile ? '테스트 팀장 1회차 신청 금액' : '신청 금액 원' }) as HTMLInputElement;
        const submit = screen.getByRole('button', { name: mobile ? '테스트 팀장 가불 신청' : '가불 신청' });
        userEvent.type(input, '123000');
        input.setSelectionRange(1, 1);
        userEvent.type(input, '45', { skipClick: true });
        expect(input).toHaveValue('14523000');
        expect(submit).toBeDisabled();
        fireEvent.blur(input);
        expect(input).toHaveValue('14,523,000');

        userEvent.clear(input);
        fireEvent.compositionStart(input);
        fireEvent.change(input, { target: { value: '１２３' } });
        expect(input).toHaveValue('１２３');
        fireEvent.change(input, { target: { value: '１２３０００' } });
        fireEvent.compositionEnd(input, { data: '１２３０００' });
        expect(input).toHaveValue('１２３０００');
        fireEvent.blur(input);
        expect(input).toHaveValue('123,000');
        expect(submit).toBeEnabled();
        userEvent.click(submit);
        await screen.findByText('가불 신청을 접수했습니다. 신청 내역에서 처리 상태를 확인하세요.');
        expect(advanceRequestService.createRequest).toHaveBeenCalledWith(
            expect.objectContaining({ workerId: worker.id, requestedAmount: 123000, category: 'first' }), expect.any(String));
    } finally { view.unmount(); window.matchMedia = original; }
});

it('신청 취소 후 취소 내역과 삭제 버튼을 유지하고 삭제하면 재조회에서도 사라진다', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    (advanceRequestService.cancelRequest as jest.Mock).mockImplementation(async () => {
        (advanceRequestService.listForWorkerIds as jest.Mock).mockResolvedValue([
            { id: 'request-a', workerId: 'worker-a', requesterUid: 'leader', yearMonth: month(), requestedAmount: 20000, status: 'cancelled' },
        ]);
    });
    (advanceRequestService.deleteRequest as jest.Mock).mockImplementation(async () => {
        (advanceRequestService.listForWorkerIds as jest.Mock).mockResolvedValue([]);
    });
    try {
        render(<WorkerAdvanceRequestPage />);
        fireEvent.click(await screen.findByRole('button', { name: '신청 취소' }));
        await waitFor(() => expect(advanceRequestService.cancelRequest).toHaveBeenCalled());
        await waitFor(() => expect(screen.getByRole('button', { name: '새로고침' })).toBeEnabled());
        expect(screen.getByText('신청을 취소했습니다.')).toBeInTheDocument();
        expect(within(screen.getByRole('article')).getByText('취소')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: '신청 취소' })).not.toBeInTheDocument();
        expect(screen.getAllByText('250,000원').length).toBeGreaterThan(0);
        fireEvent.click(screen.getByRole('button', { name: '삭제' }));
        await screen.findByText('신청 내역을 삭제했습니다.');
        expect(advanceRequestService.deleteRequest).toHaveBeenCalledWith('request-a');
        fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
        await waitFor(() => expect(screen.getByRole('button', { name: '새로고침' })).toBeEnabled());
        expect(screen.queryByRole('article')).not.toBeInTheDocument();
    } finally { confirm.mockRestore(); }
});

it('모바일 팀원 옆 내역·취소에서 전체 회차를 열고 대리 신청을 한 번만 취소한다', async () => {
    const originalMedia = window.matchMedia;
    const originalScroll = HTMLElement.prototype.scrollIntoView;
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true,
        value: () => ({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() }) });
    HTMLElement.prototype.scrollIntoView = jest.fn();
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    const member = { ...worker, id: 'member-a', legacyId: '', uid: '', name: '팀원 테스트' };
    const request = { id: 'member-request', workerId: member.id, requesterUid: 'leader', yearMonth: month(), requestedAmount: 20000, category: 'second', status: 'requested' };
    (getTeamScopedRows as jest.Mock).mockResolvedValue([worker, member]);
    (dailyReportService.getWorkerRows as jest.Mock).mockResolvedValue([{ workerId: member.id, date: `${month()}-01`, amount: 300000 }]);
    (advanceRequestService.listForWorkerIds as jest.Mock).mockResolvedValue([request]);
    let finishCancel!: () => void;
    (advanceRequestService.cancelRequest as jest.Mock).mockImplementation(() => new Promise<void>(resolve => {
        finishCancel = () => {
            (advanceRequestService.listForWorkerIds as jest.Mock).mockResolvedValue([{ ...request, status: 'cancelled' }]);
            resolve();
        };
    }));
    const view = render(<WorkerAdvanceRequestPage />);
    try {
        fireEvent.click(await screen.findByRole('button', { name: member.name }));
        fireEvent.change(screen.getByRole('combobox', { name: '신청 내역 분류' }), { target: { value: 'first' } });
        fireEvent.click(screen.getByRole('button', { name: '팀원 테스트 신청 내역·취소' }));
        expect(screen.getByRole('combobox', { name: '신청 내역 분류' })).toHaveValue('all');
        expect(screen.getByRole('heading', { name: member.name })).toHaveFocus();
        expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
        const cancel = await screen.findByRole('button', { name: '신청 취소' });
        await waitFor(() => expect(cancel).toBeEnabled());
        expect(screen.getAllByText('280,000원').length).toBeGreaterThan(0);
        fireEvent.click(cancel);
        expect(advanceRequestService.cancelRequest).not.toHaveBeenCalled();
        confirm.mockReturnValue(true);
        fireEvent.click(cancel);
        fireEvent.click(cancel);
        expect(advanceRequestService.cancelRequest).toHaveBeenCalledTimes(1);
        expect(advanceRequestService.cancelRequest).toHaveBeenCalledWith(request.id, 'leader');
        expect(cancel).toBeDisabled();
        expect(screen.getByRole('button', { name: '팀원 테스트 신청 내역·취소' })).toBeDisabled();
        await act(async () => finishCancel());
        expect(await screen.findByRole('status')).toHaveTextContent('신청을 취소했습니다.');
        expect(within(screen.getByRole('article')).getByText('취소')).toBeInTheDocument();
        expect(screen.getAllByText('300,000원').length).toBeGreaterThan(0);
    } finally {
        view.unmount(); window.matchMedia = originalMedia;
        HTMLElement.prototype.scrollIntoView = originalScroll; confirm.mockRestore();
    }
});

it('상단 신청 내역·취소는 필터를 풀고 선택한 작업자의 취소 버튼으로 이동한다', async () => {
    const originalScroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = jest.fn();
    const view = render(<WorkerAdvanceRequestPage />);
    try {
        await screen.findByRole('button', { name: '신청 취소' });
        fireEvent.change(screen.getByRole('combobox', { name: '신청 내역 분류' }), { target: { value: 'first' } });
        expect(screen.queryByRole('button', { name: '신청 취소' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '신청 내역·취소' }));
        expect(screen.getByRole('heading', { name: worker.name })).toHaveFocus();
        expect(screen.getByRole('button', { name: '신청 취소' })).toBeEnabled();
    } finally { view.unmount(); HTMLElement.prototype.scrollIntoView = originalScroll; }
});

it('확인에서 돌아오거나 서버가 거부하면 신청을 유지한다', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    try {
        render(<WorkerAdvanceRequestPage />);
        fireEvent.click(await screen.findByRole('button', { name: '신청 취소' }));
        expect(advanceRequestService.cancelRequest).not.toHaveBeenCalled();
        confirm.mockReturnValue(true);
        (advanceRequestService.cancelRequest as jest.Mock).mockRejectedValueOnce(new Error('failed-precondition'));
        fireEvent.click(screen.getByRole('button', { name: '신청 취소' }));
        await screen.findByText(/처리하지 못했습니다/);
        expect(screen.getByRole('article')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '신청 취소' })).toBeEnabled();
    } finally { confirm.mockRestore(); }
});

it('타인 신청과 승인·지급 내역에는 취소·삭제를 제공하지 않는다', async () => {
    (advanceRequestService.listForWorkerIds as jest.Mock).mockResolvedValue([
        { id: 'other', workerId: 'worker-a', requesterUid: 'other', requestedAmount: 10000, status: 'requested' },
        { id: 'other-cancelled', workerId: 'worker-a', requesterUid: 'other', requestedAmount: 10000, status: 'cancelled' },
        ...['approved', 'paid'].map(status => ({ id: status, workerId: 'worker-a', requesterUid: 'leader', requestedAmount: 10000, status })),
    ]);
    render(<WorkerAdvanceRequestPage />);
    await screen.findAllByRole('article');
    expect(screen.queryByRole('button', { name: '신청 취소' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '삭제' })).not.toBeInTheDocument();
});

it('1회차·2회차만 신청할 수 있고 기존 회차 누락은 미지정으로 표시한다', async () => {
    render(<WorkerAdvanceRequestPage />);
    const first = await screen.findByRole('button', { name: '1회차' });
    expect(first).toHaveAttribute('aria-pressed', 'true');
    for (const name of ['1회차', '2회차']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '선입금' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2회차' }));
    expect(first).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: '2회차' })).toHaveAttribute('aria-pressed', 'true');
    await screen.findByRole('button', { name: '신청 취소' });
    expect(within(screen.getByRole('article')).getByText('회차 미지정')).toBeInTheDocument();
});

it('신청 내역은 회차별로 조회하되 신청 입력 분류와 한도 계산에는 영향을 주지 않는다', async () => {
    (advanceRequestService.listForWorkerIds as jest.Mock).mockResolvedValue([
        { id: 'one', workerId: 'worker-a', yearMonth: month(), requestedAmount: 10000, category: 'first', status: 'requested' },
        { id: 'two', workerId: 'worker-a', yearMonth: month(), requestedAmount: 15000, category: 'second', status: 'approved' },
        { id: 'legacy', workerId: 'worker-a', yearMonth: month(), requestedAmount: 20000, status: 'requested' },
    ]);
    render(<WorkerAdvanceRequestPage />);
    await screen.findAllByText('205,000원');
    expect(screen.getAllByRole('article')).toHaveLength(3);
    const select = screen.getByRole('combobox', { name: '신청 내역 분류' });
    fireEvent.change(select, { target: { value: 'second' } });
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(within(screen.getByRole('article')).getByText('15,000원')).toBeInTheDocument();
    expect(screen.getAllByText('205,000원').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: '1회차' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(select, { target: { value: 'unclassified' } });
    expect(within(screen.getByRole('article')).getByText('20,000원')).toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'all' } });
    expect(screen.getAllByRole('article')).toHaveLength(3);
});

it('본인의 처리 전 미분류 신청을 1회차로 수정하고 내역을 다시 불러온다', async () => {
    render(<ToastViewport />);
    const row = { id: 'legacy', workerId: 'worker-a', requesterUid: 'leader', yearMonth: month(), requestedAmount: 20000, status: 'requested' };
    (advanceRequestService.listForWorkerIds as jest.Mock).mockResolvedValue([row]);
    (advanceRequestService.setCategory as jest.Mock).mockImplementation(async () => {
        (advanceRequestService.listForWorkerIds as jest.Mock).mockResolvedValue([{ ...row, category: 'first' }]);
    });
    render(<WorkerAdvanceRequestPage />);
    const select = await screen.findByRole('combobox', { name: '20,000원 신청 분류 수정' });
    expect(select).toHaveValue('unclassified');
    fireEvent.change(select, { target: { value: 'first' } });
    await screen.findByText('신청 분류를 수정했습니다.');
    expect(advanceRequestService.setCategory).toHaveBeenCalledWith('legacy', 'first', 'unclassified');
    expect(screen.getByRole('combobox', { name: '20,000원 신청 분류 수정' })).toHaveValue('first');
    expect(advanceRequestService.createRequest).not.toHaveBeenCalled();
});

it('다른 신청자 또는 이미 처리된 신청에는 분류 수정 입력을 제공하지 않는다', async () => {
    (advanceRequestService.listForWorkerIds as jest.Mock).mockResolvedValue([
        { id: 'other', workerId: 'worker-a', requesterUid: 'someone-else', yearMonth: month(), requestedAmount: 10000, status: 'requested' },
        { id: 'approved', workerId: 'worker-a', requesterUid: 'leader', yearMonth: month(), requestedAmount: 10000, status: 'approved' },
    ]);
    render(<WorkerAdvanceRequestPage />);
    await screen.findAllByText('230,000원');
    expect(screen.queryByRole('combobox', { name: /신청 분류 수정/ })).not.toBeInTheDocument();
});

it('저장 실패 후 동일 신청은 재시도 ID를 유지하고 분류가 바뀌면 새 ID를 사용한다', async () => {
    render(<ToastViewport />);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    let sequence = 0;
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID: () => `request-${++sequence}` } });
    (advanceRequestService.createRequest as jest.Mock).mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('saved');
    try {
        render(<WorkerAdvanceRequestPage />);
        await screen.findAllByText('230,000원');
        fireEvent.change(screen.getByRole('textbox', { name: '신청 금액 원' }), { target: { value: '10000' } });
        const submit = screen.getByRole('button', { name: '가불 신청' });
        fireEvent.click(submit);
        await waitFor(() => expect(submit).toBeEnabled());
        fireEvent.click(submit);
        await waitFor(() => expect(submit).toBeEnabled());
        fireEvent.click(screen.getByRole('button', { name: '2회차' }));
        fireEvent.change(screen.getByRole('textbox', { name: '신청 금액 원' }), { target: { value: '10000' } });
        fireEvent.click(submit);
        await waitFor(() => expect(advanceRequestService.createRequest).toHaveBeenCalledTimes(3));
        expect((advanceRequestService.createRequest as jest.Mock).mock.calls.map(call => call[1])).toEqual(['request-1', 'request-1', 'request-2']);
        expect(advanceRequestService.createRequest).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'second' }), 'request-2');
        await screen.findByText('가불 신청을 접수했습니다. 신청 내역에서 처리 상태를 확인하세요.');
    } finally { log.mockRestore(); }
});

it('본인 근무금액에서 기존 가불과 유효 신청을 빼고 동명이인은 합산하지 않는다', async () => {
    render(<WorkerAdvanceRequestPage />);
    await screen.findAllByText('230,000원');
    fireEvent.change(screen.getByRole('textbox', { name: '신청 금액 원' }), { target: { value: '230000' } });
    expect(screen.getByRole('button', { name: '가불 신청' })).toBeEnabled();
    fireEvent.change(screen.getByRole('textbox', { name: '신청 금액 원' }), { target: { value: '230001' } });
    expect(screen.getByRole('button', { name: '가불 신청' })).toBeDisabled();
    expect(screen.queryByText('900,000원')).not.toBeInTheDocument();
});

it('신청 조회 실패를 내역 없음이나 신청 가능액으로 표시하지 않고 재조회 후 회복한다', async () => {
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    (advanceRequestService.listForWorkerIds as jest.Mock).mockRejectedValueOnce({ code: 'permission-denied' });
    render(<WorkerAdvanceRequestPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('신청 내역을 불러오지 못해');
    expect(screen.queryByText('신청 내역 없음')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '가불 신청' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
    await screen.findAllByText('230,000원');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    errorLog.mockRestore();
});

it('월 변경 후 늦게 도착한 이전 응답이 새 금액을 덮어쓰지 않는다', async () => {
    let resolveOld!: (rows: any[]) => void;
    (dailyReportService.getWorkerRows as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    render(<WorkerAdvanceRequestPage />);
    await waitFor(() => expect(resolveOld).toBeDefined());
    fireEvent.change(screen.getByLabelText('기준월'), { target: { value: '2025-01' } });
    await waitFor(() => expect(screen.getByRole('button', { name: '새로고침' })).toBeEnabled());
    await act(async () => resolveOld([{ workerId: 'worker-a', date: `${month()}-01`, amount: 999999 }]));
    expect(screen.queryByText('929,999원')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '최대' })).toBeDisabled();
});


it('저장 중 월을 바꿔도 완료 후 현재 월을 다시 계산하며 요청 ID를 재사용한다', async () => {
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID: () => 'fixture-request-id' } });
    let resolveSave!: (id: string) => void;
    (advanceRequestService.createRequest as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { resolveSave = resolve; }));
    render(<WorkerAdvanceRequestPage />);
    await screen.findAllByText('230,000원');
    fireEvent.change(screen.getByRole('textbox', { name: '신청 금액 원' }), { target: { value: '10000' } });
    fireEvent.click(screen.getByRole('button', { name: '가불 신청' }));
    await waitFor(() => expect(resolveSave).toBeDefined());
    fireEvent.change(screen.getByLabelText('기준월'), { target: { value: '2025-01' } });
    await act(async () => resolveSave('saved'));
    await waitFor(() => expect(screen.getByRole('button', { name: '새로고침' })).toBeEnabled());
    expect(screen.queryByText('계산 중')).not.toBeInTheDocument();
    expect(dailyReportService.getWorkerRows).toHaveBeenLastCalledWith({ startDate: '2024-12-01', endDate: '2025-01-31' });
    expect(advanceRequestService.createRequest).toHaveBeenCalledWith(expect.objectContaining({ yearMonth: month() }), 'fixture-request-id');
});


it('팀장 모바일에서 가불 입력을 보존하고 내역 탭에서 같은 작업자의 신청을 확인한다', async () => {
  const original = window.matchMedia;
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() }) });
  const view = render(<TeamMobileProvider enabled><WorkerAdvanceRequestPage /></TeamMobileProvider>);
  try {
    fireEvent.click(await screen.findByRole('button', { name: worker.name }));
    const amount = await screen.findByRole('textbox', { name: '테스트 팀장 1회차 신청 금액' });
    fireEvent.change(amount, { target: { value: '15000' } });
    fireEvent.click(screen.getByRole('tab', { name: '신청 내역' }));
    expect(amount).not.toBeVisible();
    expect(await screen.findByText('20,000원')).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: '신청하기' }));
    expect(screen.getByRole('textbox', { name: '테스트 팀장 1회차 신청 금액' })).toBe(amount);
    expect(amount).toHaveValue('15000');
    expect(advanceRequestService.createRequest).not.toHaveBeenCalled();
  } finally { view.unmount(); Object.defineProperty(window, 'matchMedia', { configurable: true, value: original }); }
});
