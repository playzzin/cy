import ToastViewport from '../../components/common/ToastViewport';
import { toastStore } from '../../utils/toast';
import { TeamMobileProvider } from '../../components/team-mobile/TeamMobileUI';
import { clearRequestDrafts } from '../../utils/requestDraftStore';
import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TeamWorkerRequestPage from './TeamWorkerRequestPage';
import { teamWorkerRequestService } from '../../services/teamWorkerRequestService';
import { WorkerFormEntryContext, workerFormMonth, type WorkerFormEntry } from '../../contexts/WorkerFormEntryContext';
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'leader' } }) }));
jest.mock('../../services/teamWorkerRequestService', () => ({ teamWorkerRequestService: { list: jest.fn(), upload: jest.fn(), uploadPair: jest.fn(), submit: jest.fn(), analyze: jest.fn(), review: jest.fn(), document: jest.fn() }, validateWorkerDocument: jest.fn() }));
const service = teamWorkerRequestService as jest.Mocked<typeof teamWorkerRequestService>;
const team = { id: 'team-a', name: 'A팀', color: '#ef4444', icon: 'fa-helmet-safety' };
const data = { canReview: false, teams: [team], company: { id: 'company-dynamic', name: '㈜청연이엔지' }, requests: [] };
const identity = new File(['test'], '신분증.png', { type: 'image/png' });
test.each([
  ['leader', true, 0],
  ['different-user', true, 1],
  ['leader', false, 1],
] as const)('현재 방문의 등록 정보만 사용하고 필요하면 다시 조회한다 (%s, %s)', async (uid, successful, reads) => {
  const media = window.matchMedia;
  window.matchMedia = jest.fn().mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  const result = Promise.resolve(successful ? { ...data, requests: [], historyLoaded: false } : undefined);
  const entry: WorkerFormEntry = { read: { uid, month: workerFormMonth(), started: performance.now(), result } };
  try {
    const view = render(<WorkerFormEntryContext.Provider value={entry}><TeamMobileProvider enabled><TeamWorkerRequestPage /></TeamMobileProvider></WorkerFormEntryContext.Provider>);
    expect(await screen.findByLabelText('이름 *')).toBeEnabled();
    expect(service.list).toHaveBeenCalledTimes(reads);
    expect(entry.read).toBeUndefined();
    view.unmount();
    render(<WorkerFormEntryContext.Provider value={entry}><TeamMobileProvider enabled><TeamWorkerRequestPage /></TeamMobileProvider></WorkerFormEntryContext.Provider>);
    expect(await screen.findByLabelText('이름 *')).toBeEnabled();
    expect(service.list).toHaveBeenCalledTimes(reads + 1);
  } finally { window.matchMedia = media; }
});
beforeEach(() => {
  toastStore.reset();
  clearRequestDrafts();
  jest.clearAllMocks(); URL.createObjectURL = jest.fn(() => 'blob:test-document'); URL.revokeObjectURL = jest.fn();
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID: () => `test-${Math.random()}` } });
  service.list.mockResolvedValue(data); service.upload.mockResolvedValue({}); service.submit.mockResolvedValue({ id: 'request', status: 'pending' }); service.review.mockResolvedValue({});
  service.analyze.mockImplementation(async (_team, kind) => kind === 'identity' ? { fields: { name: '테스트 작업자', address: '테스트 주소', contact: '' }, warnings: ['연락처를 직접 입력해 주세요.'] } : { fields: { bankName: '테스트은행', accountNumber: '001234567890', accountHolder: '테스트 작업자' }, warnings: [] });
});
const fill = async () => {
  await screen.findByText('㈜청연이엔지');
  fireEvent.change(screen.getByLabelText('신분증 파일'), { target: { files: [identity] } });
  await screen.findByDisplayValue('테스트 작업자');
  fireEvent.change(screen.getByLabelText('연락처 *'), { target: { value: '01000000000' } });
};

test('개별 전송에서 한 건만 실패하면 성공한 서류를 다시 보내지 않는다', async () => {
  render(<TeamWorkerRequestPage />); await fill();
  fireEvent.change(screen.getByLabelText('통장 파일'), { target: { files: [new File(['bank'], '통장.png', { type: 'image/png' })] } });
  await screen.findByDisplayValue('001234567890');
  let finishIdentity!: () => void;
  const identityPending = new Promise<void>(resolve => { finishIdentity = resolve; });
  service.upload.mockImplementationOnce(() => identityPending).mockRejectedValueOnce(new Error('통장 재시도'));
  fireEvent.click(screen.getByRole('button', { name: '등록 전 미리보기' }));
  fireEvent.click(screen.getByRole('button', { name: '확인 후 승인 요청' }));
  await waitFor(() => expect(service.upload).toHaveBeenCalledTimes(1));
  expect(service.submit).not.toHaveBeenCalled();
  finishIdentity(); await screen.findByText('통장 재시도');
  fireEvent.click(screen.getByRole('button', { name: '확인 후 승인 요청' }));
  await waitFor(() => expect(service.submit).toHaveBeenCalledTimes(1));
  expect(service.upload.mock.calls.map(call => call[2])).toEqual(['identity', 'bank', 'bank']);
});

test('다른 화면에서 돌아오면 입력·서류를 복원하고 지우기를 선택하면 초안을 폐기한다', async () => {
  const view = render(<TeamWorkerRequestPage />); await fill();
  fireEvent.change(screen.getByLabelText('주소 *'), { target: { value: '보존할 테스트 주소' } });
  view.unmount();
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  render(<TeamWorkerRequestPage />);
  expect(await screen.findByLabelText('주소 *')).toHaveValue('보존할 테스트 주소');
  expect(screen.getByText('이전에 작성하던 내용을 복원했습니다.')).toBeInTheDocument();
  expect(screen.getByRole('img', { name: '신분증 원본' })).toHaveAttribute('src', 'blob:test-document');
  expect(service.upload).not.toHaveBeenCalled();
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: '작성 내용 지우기' }));
  expect(screen.getByLabelText('이름 *')).toHaveValue('');
  expect(screen.queryByRole('img', { name: '신분증 원본' })).not.toBeInTheDocument();
  expect(URL.revokeObjectURL).toHaveBeenCalled();
  confirm.mockRestore();
});
test('현재 소속팀과 회사로 신청하며 분석 결과를 수정하고 미리보기 확인 전에는 업로드하지 않는다', async () => {
  render(<ToastViewport />);
  render(<TeamWorkerRequestPage />); await fill();
  expect(screen.getByText('A팀')).toHaveStyle({ borderColor: '#ef4444' });
  expect(screen.getByText('연락처를 직접 입력해 주세요.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('주소 *'), { target: { value: '수정한 테스트 주소' } });
  fireEvent.click(screen.getByRole('button', { name: '등록 전 미리보기' }));
  expect(service.upload).not.toHaveBeenCalled();
  expect(within(screen.getByRole('dialog')).getByText('수정한 테스트 주소')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '확인 후 승인 요청' }));
  await waitFor(() => expect(service.submit).toHaveBeenCalledWith(expect.any(String), 'team-a', expect.objectContaining({ contact: '01000000000', address: '수정한 테스트 주소' }), expect.any(String), undefined));
  expect(await screen.findByText('작업자 등록 요청을 접수했습니다. 사무실 승인 대기 중입니다.')).toBeInTheDocument();
});
test('통장을 드래그하여 분석하고 계좌번호 앞자리 0을 보존한다', async () => {
  service.list.mockResolvedValueOnce({ ...data, maxUploadBatchBytes: 1000 });
  render(<TeamWorkerRequestPage />); await fill();
  expect(screen.getByLabelText('신분증 촬영 파일')).toHaveAttribute('capture', 'environment');
  fireEvent.drop(screen.getByRole('region', { name: '통장 첨부' }), { dataTransfer: { files: [new File(['test'], '통장.png', { type: 'image/png' })] } });
  await screen.findByDisplayValue('001234567890');
  fireEvent.click(screen.getByRole('button', { name: '등록 전 미리보기' })); fireEvent.click(screen.getByRole('button', { name: '확인 후 승인 요청' }));
  await waitFor(() => expect(service.submit).toHaveBeenCalledTimes(1));
  expect(service.uploadPair).toHaveBeenCalledTimes(1);
  expect(service.upload).not.toHaveBeenCalled();
  expect(service.submit.mock.calls[0][2].accountNumber).toBe('001234567890');
});
test('분석 실패 후 직접 입력할 수 있고 제출 실패 시 동일한 요청으로 재시도한다', async () => {
  service.analyze.mockRejectedValueOnce(new Error('분석 실패')); service.upload.mockRejectedValueOnce(new Error('업로드 실패'));
  render(<TeamWorkerRequestPage />); await screen.findByText('㈜청연이엔지');
  fireEvent.change(screen.getByLabelText('신분증 파일'), { target: { files: [identity] } }); await screen.findByRole('alert');
  for (const [label, value] of [['이름 *', '수동 입력'], ['주소 *', '테스트 주소'], ['연락처 *', '01000000000']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: '등록 전 미리보기' })); fireEvent.click(screen.getByRole('button', { name: '확인 후 승인 요청' }));
  await screen.findByText('업로드 실패'); expect(service.submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '확인 후 승인 요청' })); await waitFor(() => expect(service.submit).toHaveBeenCalledTimes(1));
  expect(service.upload.mock.calls[0][0]).toBe(service.upload.mock.calls[1][0]);
});
test('사무실이 내용을 검토하고 반려 사유 또는 승인으로 처리한다', async () => {
  const row: any = { id: 'request', ownerUid: 'other-leader', name: '테스트 작업자', address: '테스트 주소', contact: '01000000000', teamId: team.id, teamName: team.name, companyName: data.company.name, submitterName: '다른 팀장', status: 'pending', submittedAt: '2026-09-20T00:00:00Z', attachments: [] };
  service.list.mockResolvedValue({ ...data, teams: [], canReview: true, requests: [row] });
  render(<TeamWorkerRequestPage />);
  await screen.findByRole('heading', { name: '작업자 등록 승인' });
  expect(screen.getByText(/승인 권한이 있는 계정입니다.*팀장이 신청한 신규 작업자/)).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: '서류 및 신청 내용 검토' }));
  fireEvent.click(screen.getByRole('button', { name: '반려' })); expect(service.review).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('반려 사유');
  fireEvent.click(screen.getByRole('button', { name: '승인 후 통합DB 등록' }));
  expect(service.review).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('승인 급여 구분'), { target: { value: '일급제' } });
  fireEvent.change(screen.getByLabelText('승인 단가 (원)'), { target: { value: '150000' } });
  fireEvent.click(screen.getByRole('button', { name: '승인 후 통합DB 등록' }));
  await waitFor(() => expect(service.review).toHaveBeenCalledWith('request', 'approved', '', { payType: '일급제', unitPrice: 150000 }));
});
test('조회 실패를 표시하고 다른 팀의 등록 폼을 노출하지 않는다', async () => {
  service.list.mockRejectedValueOnce(new Error('현재 소속팀 권한 확인 필요')); render(<TeamWorkerRequestPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('현재 소속팀'); expect(screen.queryByLabelText('신분증 파일')).not.toBeInTheDocument();
});

test('조회 월을 변경해도 작성 중인 입력은 유지한다', async () => {
  render(<TeamWorkerRequestPage />);
  await screen.findByLabelText('이름 *');
  fireEvent.change(screen.getByLabelText('이름 *'), { target: { value: '작성 중인 이름' } });
  fireEvent.change(screen.getByLabelText('조회 월'), { target: { value: '2000-01' } });
  await waitFor(() => expect(service.list).toHaveBeenLastCalledWith('2000-01'));
  expect(screen.getByLabelText('이름 *')).toHaveValue('작성 중인 이름');
});

test('새로고침은 서버에서 최신 목록을 요청하면서 작성 중인 입력을 유지한다', async () => {
  render(<TeamWorkerRequestPage />);
  await screen.findByLabelText('이름 *');
  fireEvent.change(screen.getByLabelText('이름 *'), { target: { value: '작성 중인 이름' } });
  fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
  await waitFor(() => expect(service.list).toHaveBeenLastCalledWith(expect.any(String), undefined, { forceReload: true }));
  expect(screen.getByLabelText('이름 *')).toHaveValue('작성 중인 이름');
});

test('모바일 등록은 신청 이력을 기다리지 않고 신청 내역을 열 때 조회한다', async () => {
  const original = window.matchMedia;
  window.matchMedia = jest.fn().mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  service.list.mockResolvedValueOnce({ ...data, historyLoaded: false });
  try {
    render(<TeamMobileProvider enabled><TeamWorkerRequestPage /></TeamMobileProvider>);
    expect(await screen.findByLabelText('이름 *')).toBeEnabled();
    expect(service.list).toHaveBeenCalledTimes(1);
    expect(service.list).toHaveBeenLastCalledWith(expect.any(String), undefined, { formOnly: true });
    fireEvent.change(screen.getByLabelText('이름 *'), { target: { value: '작성 중' } });
    fireEvent.click(screen.getByRole('tab', { name: '신청 내역' }));
    await screen.findByText('해당하는 신청이 없습니다.');
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(service.list).toHaveBeenLastCalledWith(expect.any(String));
    fireEvent.click(screen.getByRole('tab', { name: '신청하기' }));
    expect(screen.getByLabelText('이름 *')).toHaveValue('작성 중');
    fireEvent.click(screen.getByRole('tab', { name: '신청 내역' }));
    expect(service.list).toHaveBeenCalledTimes(2);
  } finally { window.matchMedia = original; }
});

test('모바일 등록의 계좌 영역은 선택이며 통장 정보가 빠진 초안은 펼쳐서 수정한다', async () => {
  const original = window.matchMedia;
  window.matchMedia = jest.fn().mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  const request = () => <TeamMobileProvider enabled><TeamWorkerRequestPage /></TeamMobileProvider>;
  const getAccountSection = () => screen.getByText((_, element) =>
    element?.tagName === 'DETAILS' && Boolean(element.textContent?.startsWith('계좌 등록')));
  try {
    const { unmount } = render(request());
    await fill();
    const bankSummary = screen.getByText('계좌 등록');
    const bankSection = getAccountSection();
    expect(bankSection).not.toHaveAttribute('open');
    expect(screen.getByLabelText('연락처 *').compareDocumentPosition(bankSummary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '등록 전 미리보기' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '돌아가서 수정' }));
    fireEvent.click(bankSummary);
    service.analyze.mockResolvedValueOnce({ fields: { bankName: '테스트은행' }, warnings: [] });
    fireEvent.change(screen.getByLabelText('통장 파일'), { target: { files: [new File(['bank'], '통장.png', { type: 'image/png' })] } });
    await screen.findByDisplayValue('테스트은행');
    fireEvent.click(bankSummary);
    await waitFor(() => expect(screen.getByLabelText('계좌번호 *')).not.toBeRequired());
    fireEvent.click(screen.getByRole('button', { name: '등록 전 미리보기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('계좌를 등록하려면');
    expect(bankSection).toHaveAttribute('open');
    expect(screen.getByLabelText('계좌번호 *')).toBeRequired();
    unmount();
    render(request());
    expect(await screen.findByLabelText('은행 *')).toHaveValue('테스트은행');
    expect(getAccountSection()).toHaveAttribute('open');
  } finally { window.matchMedia = original; }
});

test('최종 확인 중에는 배경 입력과 첨부를 잠근다', async () => {
  render(<TeamWorkerRequestPage />); await fill();
  fireEvent.click(screen.getByRole('button', { name: '등록 전 미리보기' }));
  expect(screen.getByLabelText('이름 *')).toBeDisabled();
  expect(screen.getByRole('button', { name: '사진 변경' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '돌아가서 수정' }));
  expect(screen.getByLabelText('이름 *')).toBeEnabled();
});

test('다음 페이지의 신규자 신청을 기존 목록에 이어서 표시한다', async () => {
  const row: any = { id: 'first', ownerUid: 'leader', name: '첫 신청', teamName: 'A팀', status: 'pending', submittedAt: '2026-09-20T00:00:00Z', attachments: [] };
  service.list.mockResolvedValueOnce({ ...data, requests: [row], nextCursor: 'first' }).mockResolvedValueOnce({ ...data, requests: [{ ...row, id: 'second', name: '다음 신청' }], nextCursor: null });
  render(<TeamWorkerRequestPage />);
  fireEvent.click(await screen.findByRole('button', { name: '다음 100건 더 보기' }));
  await screen.findByText('다음 신청');
  expect(screen.getByText('첫 신청')).toBeInTheDocument();
  expect(service.list.mock.calls[1][1]).toBe('first');
});


test('추가 조회에서 승인 권한이 줄면 이전 타인 신청을 제거한다', async () => {
  const other: any = { id: 'other', ownerUid: 'other', submittedAt: '2026-09-20T00:00:00Z', name: '타인 신청', teamName: 'A팀', status: 'pending', attachments: [] };
  service.list.mockResolvedValueOnce({ ...data, canReview: true, requests: [other], nextCursor: 'other' }).mockResolvedValueOnce({ ...data, requests: [], nextCursor: null });
  render(<TeamWorkerRequestPage />);
  await screen.findByText('타인 신청');
  fireEvent.click(screen.getByRole('button', { name: '다음 100건 더 보기' }));
  await waitFor(() => expect(screen.queryByText('타인 신청')).not.toBeInTheDocument());
});

test('최초 조회 중에는 로딩 상태를 알리고 재조회 중에는 작성 화면을 유지한다', async () => {
  let finishInitial!: (value: typeof data) => void;
  let finishRefresh!: (value: typeof data) => void;
  service.list.mockReturnValueOnce(new Promise(resolve => { finishInitial = resolve; }))
    .mockReturnValueOnce(new Promise(resolve => { finishRefresh = resolve; }));
  render(<TeamWorkerRequestPage />);
  expect(screen.getByRole('status')).toHaveTextContent('소속팀과 신청 내역을 불러오고 있습니다');
  expect(screen.getByRole('region', { name: '불러온 신청 현황' })).toHaveAttribute('aria-busy', 'true');
  expect(screen.queryByLabelText('이름 *')).not.toBeInTheDocument();
  await act(async () => { finishInitial(data); });
  fireEvent.change(screen.getByLabelText('이름 *'), { target: { value: '계속 작성 중' } });
  fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
  expect(screen.getByRole('status')).toHaveTextContent('신청 내역을 새로 확인하고 있습니다');
  expect(screen.getByLabelText('이름 *')).toHaveValue('계속 작성 중');
  expect(screen.getByRole('button', { name: '등록 전 미리보기' })).toBeDisabled();
  await act(async () => { finishRefresh(data); });
  expect(screen.getByLabelText('이름 *')).toHaveValue('계속 작성 중');
  expect(screen.getByRole('region', { name: '불러온 신청 현황' })).toHaveAttribute('aria-busy', 'false');
});

test('상태 필터를 바꿔도 요약은 불러온 신청 전체를 기준으로 유지한다', async () => {
  const row: any = { ownerUid: 'leader', teamName: 'A팀', submittedAt: '2026-09-20T00:00:00Z', attachments: [] };
  service.list.mockResolvedValueOnce({ ...data, requests: [
    { ...row, id: 'pending', name: '대기 작업자', status: 'pending' },
    { ...row, id: 'approved', name: '승인 작업자', status: 'approved' },
    { ...row, id: 'rejected', name: '반려 작업자', status: 'rejected' }
  ] });
  render(<TeamWorkerRequestPage />);
  await screen.findByText('대기 작업자');
  const summary = screen.getByRole('region', { name: '불러온 신청 현황' });
  expect(summary).toHaveTextContent(/조회한 신청\s*3\s*건/);
  fireEvent.change(screen.getByLabelText('처리 상태'), { target: { value: 'pending' } });
  expect(screen.getByText('대기 작업자')).toBeInTheDocument();
  expect(screen.queryByText('승인 작업자')).not.toBeInTheDocument();
  expect(summary).toHaveTextContent(/조회한 신청\s*3\s*건/);
  expect(summary).toHaveTextContent(/등록 완료\s*1\s*건/);
});


test('팀장 모바일에서 등록 정보와 신분증을 탭 전환 후에도 유지한다', async () => {
  const original = window.matchMedia;
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() }) });
  const view = render(<TeamMobileProvider enabled><TeamWorkerRequestPage /></TeamMobileProvider>);
  try {
    await fill();
    const name = screen.getByLabelText('이름 *');
    fireEvent.click(screen.getByRole('tab', { name: '신청 내역' }));
    expect(name).not.toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: '신청하기' }));
    expect(screen.getByLabelText('이름 *')).toBe(name);
    expect(name).toHaveValue('테스트 작업자');
    expect(screen.getByRole('img', { name: '신분증 원본' })).toBeVisible();
    expect(service.submit).not.toHaveBeenCalled();
    expect(service.upload).not.toHaveBeenCalled();
  } finally { view.unmount(); Object.defineProperty(window, 'matchMedia', { configurable: true, value: original }); }
});
