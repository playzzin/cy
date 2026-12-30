import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TeamWorkerDetailPage from './TeamWorkerDetailPage';
import { manpowerService } from '../../services/manpowerService';
import { teamService } from '../../services/teamService';
import { dailyReportService } from '../../services/dailyReportService';
import { useWorkerAccessScope } from '../../hooks/useWorkerAccessScope';
import { useRestrictedTeamWorkflow } from '../../routes/TeamWorkflowGate';
import { useAuth } from '../../contexts/AuthContext';
import { teamResourceStatusService } from '../../services/teamResourceStatusService';
import { getTeamScopedRows } from '../../services/teamScopedReadService';
import { showConfirmAlert } from '../../utils/swal';
import { TeamMobileProvider } from '../../components/team-mobile/TeamMobileUI';

jest.mock('../../config/firebase', () => ({ storage: {} }));
jest.mock('../../routes/TeamWorkflowGate', () => ({ useRestrictedTeamWorkflow: jest.fn(), useActiveOfficeRole: () => true }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../../services/userService', () => ({ userService: {} }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: jest.fn() } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: jest.fn() } }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { getWorkerRows: jest.fn() } }));
jest.mock('../../hooks/useWorkerAccessScope', () => ({
    ...jest.requireActual('../../hooks/useWorkerAccessScope'), useWorkerAccessScope: jest.fn(),
}));
jest.mock('../../components/SecureSignature', () => () => null);
jest.mock('../../components/signatures/SignatureGeneratorModal', () => () => null);
jest.mock('../../services/teamResourceStatusService', () => ({ teamResourceStatusService: { update: jest.fn() } }));
jest.mock('../../services/teamScopedReadService', () => ({ getTeamScopedRows: jest.fn() }));
jest.mock('../../utils/swal', () => ({ showConfirmAlert: jest.fn(), toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }));

const workers = [
    { id: 'one', name: '가상하나', teamId: 'a', teamName: '검증팀', companyName: '청연이엔지', status: '재직', unitPrice: 100000 },
    { id: 'two', name: '가상둘', teamId: 'a', teamName: '검증팀', companyName: '청연이엔지', status: '재직', unitPrice: 200000 },
    { id: 'duplicate', name: '가상둘', teamId: 'a', teamName: '검증팀', companyName: '청연이엔지', status: '재직', unitPrice: 300000 },
    { id: 'outside', name: '다른팀사람', teamId: 'b', teamName: '다른팀', companyName: '청연이엔지', status: '재직', unitPrice: 400000 },
];

beforeEach(() => {
    jest.clearAllMocks();
    (showConfirmAlert as jest.Mock).mockResolvedValue({ isConfirmed: true });
    (teamResourceStatusService.update as jest.Mock).mockImplementation(async input => ({ id: input.id, status: input.status, isActive: input.status === '재직', joinDate: input.joinDate, retirementDate: input.retirementDate }));
    (useAuth as jest.Mock).mockReturnValue({ currentUser: { uid: 'team-detail-test' } });
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(false);
    window.matchMedia = jest.fn().mockReturnValue({ matches: false });
    (teamService.getTeams as jest.Mock).mockResolvedValue([
        { id: 'a', name: '검증팀', companyName: '청연이엔지' }, { id: 'b', name: '다른팀', companyName: '청연이엔지' },
    ]);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue(workers);
    (useWorkerAccessScope as jest.Mock).mockReturnValue({
        mode: 'team', loading: false, label: '소속팀', teamIds: ['a'], teamNameKeys: ['검증팀'],
        teamWorkerIds: [], teamWorkerNameKeys: [], workerIds: [], workerUids: [], workerNameKeys: [],
    });
    (dailyReportService.getWorkerRows as jest.Mock).mockImplementation(async ({ startDate }) => workers.map(worker => ({
        reportId: worker.id, date: startDate, workerId: worker.id, workerName: worker.name,
        teamId: worker.teamId, teamName: worker.teamName, siteId: worker.id, siteName: `${worker.id} 검증현장`,
        manDay: 1, unitPrice: worker.unitPrice, amount: worker.unitPrice, workContent: '검증 작업',
    })));
});

test('빠른 검색 바로 아래에서 결과 수와 빈 결과를 알리고 지우면 목록을 복원한다', async () => {
    render(<TeamWorkerDetailPage view="workHistory" />);
    const search = screen.getByLabelText('작업자 빠른 검색', { selector: 'input' });
    const status = within(screen.getByRole('region', { name: '작업자 빠른 검색' })).getByRole('status');
    await waitFor(() => expect(status).toHaveTextContent('검색 결과 3명'));
    fireEvent.change(search, { target: { value: 'zzQA' } });
    expect(status).toHaveTextContent('검색 결과 0명');
    expect(search).toHaveAccessibleDescription('검색 결과 0명 · 일치하는 작업자가 없습니다.');
    fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }));
    expect(status).toHaveTextContent('검색 결과 3명');
    expect(search).toHaveAccessibleDescription('검색 결과 3명');
});

test('팀장 상세의 주민번호·연락처는 가리고 전화 연결은 유지한다', async () => {
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([{ ...workers[0], idNumber: '991332-1234567', contact: '010-0000-4321' }]);
    render(<TeamWorkerDetailPage />);
    await screen.findByText('991332-*******');
    expect(screen.getByText('***-****-4321')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '전화' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /민감정보/ })).toBeNull();
    expect(document.body.innerHTML).not.toMatch(/1234567|010-0000-4321/);
});

test('팀장은 선택한 작업자의 원문만 확인하고 숨기거나 대상을 바꾸면 다시 가린다', async () => {
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([
        { ...workers[0], idNumber: '991332-*******', contact: '010-0000-4321', address: '가상상세주소', accountNumber: '888888777777' },
        { ...workers[1], idNumber: '001332-*******' },
    ]);
    jest.mocked(getTeamScopedRows).mockResolvedValue([{ id: 'one', idNumber: '991332-1234567', contact: '010-0000-4321' }]);
    render(<TeamWorkerDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: /가상하나.*검증팀/ }));
    const show = await screen.findByRole('button', { name: '개인정보 전체보기' });
    expect(document.body.innerHTML).not.toMatch(/1234567|가상상세주소|888888777777/);
    fireEvent.click(show);
    await screen.findByText('991332-1234567');
    expect(getTeamScopedRows).toHaveBeenCalledWith('worker_report_identifiers', { workerIds: ['one'], view: 'detail', includeRetired: false });
    expect(screen.getByText('010-0000-4321')).toBeInTheDocument();
    expect(screen.getByText('가상상세주소')).toBeInTheDocument();
    expect(screen.getByText('888888777777')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '개인정보 숨기기' }));
    expect(document.body.innerHTML).not.toMatch(/1234567|가상상세주소|888888777777/);
    fireEvent.click(screen.getByRole('button', { name: '개인정보 전체보기' }));
    await screen.findByText('991332-1234567');
    fireEvent.click(screen.getByRole('button', { name: /가상둘.*검증팀/ }));
    expect(await screen.findByText('001332-*******')).toBeInTheDocument();
    expect(screen.queryByText('991332-1234567')).toBeNull();
});

test('팀장 모바일에서 신분증은 상세 전체보기에서만 표시하고 상단에서 즉시 숨긴다', async () => {
    const previousScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: jest.fn() });
    window.matchMedia = jest.fn().mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    jest.mocked(getTeamScopedRows).mockResolvedValue([{ id: 'one' }]);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([{ ...workers[0], fileNameSaved: 'https://example.invalid/fixture.png' }]);
    try {
        render(<TeamMobileProvider enabled><TeamWorkerDetailPage /></TeamMobileProvider>);
        const list = screen.getByRole('region', { name: '작업자 목록' });
        const worker = await within(list).findByRole('button', { name: /가상하나/ });
        expect(within(list).getByRole('button', { name: '팀 선택, 검증팀' })).toHaveAccessibleDescription('1명');
        expect(worker).not.toHaveTextContent('검증팀');
        expect(screen.queryByAltText('가상하나 신분증')).not.toBeInTheDocument();
        fireEvent.click(worker);
        expect(screen.queryByAltText('가상하나 신분증')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '개인정보 전체보기' }));
        expect(await screen.findByAltText('가상하나 신분증')).toHaveAttribute('src', 'https://example.invalid/fixture.png');
        fireEvent.click(screen.getByRole('button', { name: '상단에서 개인정보 숨기기' }));
        expect(screen.queryByAltText('가상하나 신분증')).not.toBeInTheDocument();
    } finally {
        if (previousScroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', previousScroll);
        else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
});

test('급여명세서는 이름 검색 후 명시적으로 선택하며 동명이인과 타 팀의 기록이 섞이지 않는다', async () => {
    render(<TeamWorkerDetailPage view="payslip" />);
    await screen.findByRole('button', { name: /가상하나.*검증팀/ });
    expect(screen.queryByRole('button', { name: /다른팀사람/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('월별 노임명세서')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '인쇄' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('작업자 검색'), { target: { value: '가상둘' } });
    expect(screen.queryByRole('button', { name: /가상하나.*검증팀/ })).not.toBeInTheDocument();
    const results = screen.getAllByRole('button', { name: /가상둘.*검증팀/ });
    expect(results).toHaveLength(2);
    fireEvent.click(results[0]);
    expect(screen.getByRole('button', { name: '인쇄' })).toBeDisabled();
    const document = await screen.findByLabelText('월별 노임명세서');
    expect((await within(document).findAllByText('two 검증현장')).length).toBeGreaterThan(0);
    expect(within(document).queryByText('duplicate 검증현장')).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: '월별 작업자 문서' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '인쇄' })).toBeEnabled();
    expect(await screen.findByRole('button', { name: '사진 저장' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '카톡·공유' })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('작업자 검색'), { target: { value: '없는이름' } });
    expect(screen.queryByLabelText('월별 노임명세서')).not.toBeInTheDocument();
    expect(screen.getByText('조건에 맞는 작업자가 없습니다.')).toBeInTheDocument();
});

async function openLeaderShare(view: 'profile' | 'payslip') {
    jest.mocked(useRestrictedTeamWorkflow).mockReturnValue(true);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([{
        ...workers[0], idNumber: '991332-*******', contact: '***-****-4321', address: '가상상세주소',
        accountNumber: '000-1000-0000-01', email: 'sample@example.invalid',
    }]);
    jest.mocked(getTeamScopedRows).mockResolvedValue([{ id: 'one', idNumber: '991332-1234567', contact: '010-0000-4321' }]);
    render(<TeamWorkerDetailPage view={view} />);
    fireEvent.click(await screen.findByRole('button', { name: /가상하나.*검증팀/ }));
    fireEvent.click(await screen.findByRole('button', { name: '개인정보 전체보기' }));
    return screen.findByRole('checkbox', { name: '공유 자료에 원문 포함' });
}

test('작업자정보 복사와 공유는 원문 선택 뒤에만 노출하고 지정된 정보만 담는다', async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const include = await openLeaderShare('profile');
    expect(include).not.toBeChecked();
    expect(screen.queryByRole('button', { name: /작업자정보 (복사|공유)/ })).toBeNull();
    fireEvent.click(include);
    const text = '이름 가상하나\n주민번호 991332-1234567\n연락처 010-0000-4321\n주소 가상상세주소';
    fireEvent.click(screen.getByRole('button', { name: '작업자정보 복사' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '작업자정보 공유' })).toBeEnabled());
    expect(writeText).toHaveBeenCalledWith(text);
    fireEvent.click(screen.getByRole('button', { name: '작업자정보 공유' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '작업자정보 공유' })).toBeEnabled());
    expect(share).toHaveBeenCalledWith({ text });
    fireEvent.click(screen.getByRole('button', { name: '개인정보 숨기기' }));
    expect(screen.queryByRole('button', { name: /작업자정보 (복사|공유)/ })).toBeNull();
    expect(document.body.innerHTML).not.toMatch(/1234567|가상상세주소|000-1000-0000-01/);
});

test('팀장 명세서는 원문 선택 시 주민번호와 계좌번호를 함께 표시하고 월 변경 시 초기화한다', async () => {
    const include = await openLeaderShare('payslip');
    const sheet = await screen.findByLabelText('월별 노임명세서');
    expect(await within(sheet).findByText('991332-*******')).toBeInTheDocument();
    expect(sheet).not.toHaveTextContent('000-1000-0000-01');
    fireEvent.click(include);
    expect(sheet).toHaveTextContent('991332-1234567');
    expect(sheet).toHaveTextContent('000-1000-0000-01');
    fireEvent.click(screen.getByRole('button', { name: '이전 달' }));
    expect(screen.queryByRole('checkbox', { name: '공유 자료에 원문 포함' })).toBeNull();
    expect(await within(sheet).findByText('991332-*******')).toBeInTheDocument();
    expect(document.body.innerHTML).not.toMatch(/1234567|000-1000-0000-01/);
});

test('작업자 출력일보에서 달력 상세와 조회월 변경을 바로 수행한다', async () => {
    render(<TeamWorkerDetailPage view="dailyReport" />);
    fireEvent.change(screen.getByLabelText('작업자 빠른 검색', { selector: 'input' }), { target: { value: '가상하나' } });
    fireEvent.click(await screen.findByRole('button', { name: /가상하나.*검증팀/ }));
    expect(await screen.findByLabelText(/가상하나의 .* 출력일보 달력/)).toBeInTheDocument();
    expect(screen.queryByLabelText('월별 노임명세서')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /목록보기/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('one 검증현장').length).toBeGreaterThan(0);
    const firstMonth = (dailyReportService.getWorkerRows as jest.Mock).mock.calls[0][0].startDate;
    fireEvent.click(screen.getByRole('button', { name: '이전 달' }));
    await waitFor(() => expect(dailyReportService.getWorkerRows).toHaveBeenCalledTimes(2));
    expect((dailyReportService.getWorkerRows as jest.Mock).mock.calls[1][0].startDate).not.toBe(firstMonth);
    expect(screen.getByRole('heading', { name: '가상하나' })).toBeInTheDocument();
});

test('문서 조회에 실패하면 잘못된 0원 명세서를 보여주거나 인쇄하지 않는다', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (dailyReportService.getWorkerRows as jest.Mock).mockRejectedValue(new Error('test failure'));
    render(<TeamWorkerDetailPage view="payslip" />);
    const workerButton = await screen.findByRole('button', { name: /가상하나.*검증팀/ });
    expect(workerButton).toBeInTheDocument();
    fireEvent.click(workerButton);
    expect(screen.getByRole('heading', { name: '가상하나' })).toBeInTheDocument();
    expect(await screen.findByText('급여명세서를 표시할 수 없습니다. 새로고침해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '인쇄' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'CSV 내보내기' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: '사진 저장' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '카톡·공유' })).not.toBeInTheDocument();
    log.mockRestore();
});

test('작업자정보 메뉴는 기존 기본정보 조회를 유지한다', async () => {
    render(<TeamWorkerDetailPage view="profile" />);
    expect(screen.getByRole('heading', { name: '작업자정보' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '가상둘' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '작업자 정보' })).toBeInTheDocument();
    expect(screen.queryByLabelText('월별 노임명세서')).not.toBeInTheDocument();
});

test('팀장 작업자정보와 별도 근무내역 화면에 중복 탭이나 개인 문서가 섞이지 않는다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(true);
    const view = render(<TeamWorkerDetailPage view="profile" />);
    await screen.findByRole('heading', { name: '작업자 정보' });
    expect(screen.queryByRole('tab', { name: '근무내역' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('작업자 근무내역')).not.toBeInTheDocument();
    view.unmount();
    render(<TeamWorkerDetailPage view="workHistory" />);
    expect(screen.getByRole('heading', { name: '작업자별 출력일보' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /가상하나.*검증팀/ }));
    expect(await screen.findByLabelText(/가상하나의 .* 출력일보 달력/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '작업자 정보' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('월별 노임명세서')).not.toBeInTheDocument();
});

test('재직중이 기본이며 퇴사와 기타 비활성을 구분하고 소속 범위를 유지한다', async () => {
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([...workers,
        { ...workers[0], id: 'retired', name: '퇴사검증', status: '퇴사', isActive: false },
        { ...workers[0], id: 'inactive', name: '비활성검증', status: '출입금지', isActive: false },
    ]);
    render(<TeamWorkerDetailPage />);
    await screen.findByRole('button', { name: /가상하나.*검증팀/ });
    expect(screen.queryByRole('button', { name: /퇴사검증.*검증팀/ })).not.toBeInTheDocument();
    const status = screen.getByRole('group', { name: '작업자 상태' });
    expect(within(status).getByRole('button', { name: '재직중 (3)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('group', { name: '조회월' })).toBeInTheDocument();
    fireEvent.click(within(status).getByRole('button', { name: '퇴사자 (1)' }));
    expect(screen.queryByRole('button', { name: /비활성검증.*검증팀/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /다른팀사람/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /퇴사검증.*검증팀/ })).toBeInTheDocument();
});

test('인원과 서류 요약은 재직자를 기준으로 표시하고 퇴사·비활성 서류를 합산하지 않는다', async () => {
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([
        { ...workers[0], fileNameSaved: 'sample.png', signatureUrl: 'sample-signature' },
        workers[1],
        { ...workers[0], id: 'retired', name: '퇴사검증', status: '퇴사', fileNameSaved: 'old.png', signatureUrl: 'old-signature' },
        { ...workers[0], id: 'blocked', name: '비활성검증', status: '출입금지', fileNameSaved: 'blocked.png' },
    ]);
    render(<TeamWorkerDetailPage />);
    await screen.findByRole('button', { name: /가상하나.*검증팀/ });
    const people = screen.getByLabelText('팀 재직 인원');
    expect(people).toHaveTextContent('재직 인원2명');
    expect(people).toHaveTextContent('퇴사 1명 · 비활성 1명 별도');
    const documents = screen.getByLabelText('재직자 서류 등록 현황');
    expect(documents).toHaveTextContent('신분증 1명');
    expect(documents).toHaveTextContent('서명 1명');
    expect(documents).toHaveTextContent('재직 2명 기준');
    fireEvent.click(screen.getByRole('button', { name: '퇴사자 (1)' }));
    expect(documents).toHaveTextContent('재직 2명 기준');
    expect(people).toHaveTextContent('재직 인원2명');
});

test('팀장은 작업자정보에서 퇴사 처리 후 재직중으로 복귀하며 선택과 인원수가 갱신된다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(true);
    render(<TeamWorkerDetailPage view="profile" />);
    fireEvent.click(await screen.findByRole('button', { name: /가상하나.*검증팀/ }));
    fireEvent.click(screen.getByRole('button', { name: '퇴사 처리' }));
    await waitFor(() => expect(teamResourceStatusService.update).toHaveBeenCalledWith(expect.objectContaining({ kind: 'worker', id: 'one', status: '퇴사', expectedStatus: '재직', expectedIsActive: null, retirementDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })));
    expect(await screen.findByRole('button', { name: '재직중으로 변경' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: '가상하나' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '퇴사자 (1)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /가상둘.*검증팀/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '재직중으로 변경' }));
    await waitFor(() => expect(teamResourceStatusService.update).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'worker', id: 'one', status: '재직', expectedStatus: '퇴사', expectedIsActive: false, retirementDate: '' })));
    expect(await screen.findByRole('button', { name: '퇴사 처리' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '재직중 (3)' })).toHaveAttribute('aria-pressed', 'true');
});

test('팀장은 퇴사 적용일을 선택하고 역전된 기간을 저장할 수 없다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(true);
    render(<TeamWorkerDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: /가상하나.*검증팀/ }));
    fireEvent.change(screen.getByLabelText('재직 시작일'), { target: { value: '2026-10-01' } });
    fireEvent.change(screen.getByLabelText('퇴사 적용일'), { target: { value: '2026-09-30' } });
    fireEvent.click(screen.getByRole('button', { name: '퇴사 처리' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('빠를 수 없습니다');
    expect(teamResourceStatusService.update).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('재직 시작일'), { target: { value: '2026-07-01' } });
    fireEvent.click(screen.getByRole('button', { name: '퇴사 처리' }));
    await waitFor(() => expect(teamResourceStatusService.update).toHaveBeenCalledWith(expect.objectContaining({ joinDate: '2026-07-01', retirementDate: '2026-09-30' })));
    expect(screen.getByLabelText('퇴사 적용일')).toHaveValue('2026-09-30');
});

test('퇴사 취소와 저장 실패 시 기존 상태를 유지하고 중복 저장을 막는다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(true);
    (showConfirmAlert as jest.Mock).mockResolvedValueOnce({ isConfirmed: false });
    render(<TeamWorkerDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: '퇴사 처리' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '퇴사 처리' })).toBeEnabled());
    expect(teamResourceStatusService.update).not.toHaveBeenCalled();
    let reject!: (reason: Error) => void;
    (teamResourceStatusService.update as jest.Mock).mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail; }));
    fireEvent.click(screen.getByRole('button', { name: '퇴사 처리' }));
    await waitFor(() => expect(teamResourceStatusService.update).toHaveBeenCalledTimes(1));
    const pendingButton = screen.getByRole('button', { name: '처리 중…' });
    expect(pendingButton).toBeDisabled();
    fireEvent.click(pendingButton);
    await act(async () => reject(new Error('현재 소속 팀원만 변경할 수 있습니다.')));
    expect(screen.getByRole('alert')).toHaveTextContent('현재 소속 팀원만');
    expect(screen.getByRole('button', { name: '재직중 (3)' })).toHaveAttribute('aria-pressed', 'true');
    expect(teamResourceStatusService.update).toHaveBeenCalledTimes(1);
});

test('근무내역에서도 영문 퇴사 상태를 분리 조회하며 상태 설정은 작업자정보에만 표시한다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(true);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([...workers, { ...workers[0], id: 'retired', name: '퇴사검증', status: 'retired' }]);
    render(<TeamWorkerDetailPage view="workHistory" />);
    fireEvent.click(await screen.findByRole('button', { name: '퇴사자 (1)' }));
    fireEvent.click(screen.getByRole('button', { name: /퇴사검증.*검증팀/ }));
    expect(screen.getByRole('heading', { name: '퇴사검증' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '재직 상태 설정' })).not.toBeInTheDocument();
});

test('출입금지 작업자는 기타 목록에서 조회하며 퇴사 복귀 버튼으로 제한을 해제하지 않는다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(true);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([{ ...workers[0], status: '출입금지', isActive: false }]);
    render(<TeamWorkerDetailPage view="profile" />);
    fireEvent.click(await screen.findByRole('button', { name: '기타 (1)' }));
    expect(await screen.findByRole('heading', { name: '가상하나' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '재직 상태 설정' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '재직중으로 변경' })).not.toBeInTheDocument();
});

test('근무내역의 팀 합계와 작업자 월 합계가 달력의 소수 공수를 그대로 표시한다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(true);
    (dailyReportService.getWorkerRows as jest.Mock).mockImplementation(async ({ startDate }) => [{
        reportId: 'fraction', date: startDate, workerId: 'one', workerName: '가상하나',
        teamId: 'a', teamName: '검증팀', siteId: 'site', siteName: '검증현장',
        manDay: 0.25, unitPrice: 100000, amount: 25000,
    }]);
    render(<TeamWorkerDetailPage view="workHistory" />);
    fireEvent.click(await screen.findByRole('button', { name: /가상하나.*0\.25공수/ }));
    expect(within(screen.getByRole('region', { name: '팀 요약' })).getByText('0.25')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '선택 작업자 월 요약' })).getByText('0.25')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '작업자 근무내역' })).getByText('0.25공수')).toBeInTheDocument();
});

test('월간 조회가 느려도 작업자 검색과 상세 선택을 먼저 사용하고 조회 중 금액은 0원으로 표시하지 않는다', async () => {
    let finishRows!: (rows: unknown[]) => void;
    (dailyReportService.getWorkerRows as jest.Mock).mockReturnValue(new Promise(resolve => { finishRows = resolve; }));
    render(<TeamWorkerDetailPage />);
    await screen.findByRole('button', { name: /가상하나.*검증팀/ });
    expect(within(screen.getByRole('region', { name: '팀 요약' })).getAllByText('조회 중')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'CSV 내보내기' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('작업자 검색'), { target: { value: '가상하나' } });
    fireEvent.click(screen.getByRole('button', { name: /가상하나.*검증팀/ }));
    expect(screen.getByRole('heading', { name: '가상하나' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /가상둘.*검증팀/ })).not.toBeInTheDocument();
    await act(async () => finishRows([{ reportId: 'r', date: '2026-10-01', workerId: 'one', workerName: '가상하나', teamId: 'a', manDay: 0.25, unitPrice: 100000 }]));
    expect(within(screen.getByRole('region', { name: '팀 요약' })).getByText('0.25')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'CSV 내보내기' })).toBeEnabled();
});

test('새로고침 후 선택한 팀과 작업자를 유지한다', async () => {
    render(<TeamWorkerDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: /가상하나.*검증팀/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: '새로고침' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
    await waitFor(() => expect(dailyReportService.getWorkerRows).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('heading', { name: '가상하나' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /팀 선택 검증팀/ })).toBeInTheDocument();
});
