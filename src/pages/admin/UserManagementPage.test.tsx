import ToastViewport from '../../components/common/ToastViewport';
import { toastStore } from '../../utils/toast';
import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Swal from 'sweetalert2';
import UserManagementPage from './UserManagementPage';
import { userService } from '../../services/userService';
import { manpowerService } from '../../services/manpowerService';
import { officeStaffService } from '../../services/officeStaffService';
import { positionService } from '../../services/positionService';
import { accountLinkService } from '../../services/accountLinkService';
import { permissionAuditService } from '../../services/permissionAuditService';
import { userMenuPositionService } from '../../services/userMenuPositionService';
import { userAccessClaimsService } from '../../services/userAccessClaimsService';
import { companyService } from '../../services/companyService';
import { isDevAdminSessionEnabled } from '../../utils/devAdminSession';

jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'logged-admin', email: 'admin@example.test' } }) }));
jest.mock('../../utils/devAdminSession', () => ({ isDevAdminSessionEnabled: jest.fn() }));
jest.mock('../../services/userService', () => ({ userService: { getAllUsers: jest.fn(), updateUserProfile: jest.fn() } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: jest.fn() } }));
jest.mock('../../services/officeStaffService', () => ({ officeStaffService: { getOfficeStaff: jest.fn() } }));
jest.mock('../../services/positionService', () => ({ positionService: { getPositions: jest.fn() } }));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: jest.fn() } }));
jest.mock('../../services/accountLinkService', () => ({ accountLinkService: { getAllLinks: jest.fn(), updateUserAccess: jest.fn(), revokeUserAccessApproval: jest.fn(), approveLink: jest.fn(), rejectLink: jest.fn() } }));
jest.mock('../../services/userAccessClaimsService', () => ({ userAccessClaimsService: { syncUser: jest.fn() } }));
jest.mock('../../services/permissionAuditService', () => ({ permissionAuditService: { log: jest.fn().mockResolvedValue(undefined) } }));
jest.mock('../../services/menuServiceV11', () => ({ menuServiceV11: { subscribe: () => () => undefined } }));
jest.mock('../../services/userMenuPositionService', () => ({ userMenuPositionService: { subscribe: (callback: (value: unknown) => void) => { callback({ 'sample-user': ['총괄'] }); return () => undefined; }, refresh: jest.fn().mockResolvedValue(undefined) } }));
jest.mock('../../components/admin/IntegratedPositionManager', () => () => <div>직책별 설정 화면</div>);
jest.mock('../../components/admin/AccountLinkManager', () => (props: { selectedUserId: string; approvalsOnly?: boolean; initialPendingScope?: string; onManageAccess: (uid: string) => void }) => <div>{props.approvalsOnly ? `승인 화면: ${props.selectedUserId} · ${props.initialPendingScope}` : `연결 화면: ${props.selectedUserId}`}<button onClick={() => props.onManageAccess(props.selectedUserId)}>직책·권한 돌아가기</button></div>);
jest.mock('sweetalert2', () => ({ fire: jest.fn().mockResolvedValue({ isConfirmed: true }) }));

const users = [
    { uid: 'sample-user', displayName: '예시 사용자', email: 'sample@example.test', role: 'user', position: '일반', status: 'active', linkedWorkerIds: ['worker-1'] },
    { uid: 'pending-user', displayName: '대기 사용자', email: 'pending@example.test', role: 'user', position: '', status: 'pending' },
];

beforeEach(() => {
    toastStore.reset();
    jest.clearAllMocks();
    (isDevAdminSessionEnabled as jest.Mock).mockReturnValue(true);
    (companyService.getCompanies as jest.Mock).mockResolvedValue([]);
    (accountLinkService.getAllLinks as jest.Mock).mockResolvedValue([]);
    (userService.getAllUsers as jest.Mock).mockResolvedValue(users);
    (userService.updateUserProfile as jest.Mock).mockResolvedValue(undefined);
    (userAccessClaimsService.syncUser as jest.Mock).mockResolvedValue({});
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([{ id: 'worker-1', uid: 'sample-user', name: '예시 작업자', role: '일반' }]);
    (officeStaffService.getOfficeStaff as jest.Mock).mockResolvedValue([]);
    (positionService.getPositions as jest.Mock).mockResolvedValue([{ name: '일반', systemRole: '일반' }, { name: '총괄', systemRole: '매니저' }]);
    (accountLinkService.updateUserAccess as jest.Mock).mockResolvedValue({});
    (accountLinkService.approveLink as jest.Mock).mockResolvedValue(undefined);
    (accountLinkService.rejectLink as jest.Mock).mockResolvedValue(undefined);
    (permissionAuditService.log as jest.Mock).mockResolvedValue(undefined);
    (userMenuPositionService.refresh as jest.Mock).mockResolvedValue(undefined);
    (Swal.fire as jest.Mock).mockResolvedValue({ isConfirmed: true });
});

const positionRadio = (name: string) => screen.getByRole('radio', { name: new RegExp(`^${name}`) });
const userList = () => within(screen.getByLabelText('사용자 목록'));
const statusFilter = (name: RegExp) => within(screen.getByRole('group', { name: '사용자 상태 필터' })).getByRole('button', { name });

const open = async (path = '/admin/user-management') => {
    render(<MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><UserManagementPage /></MemoryRouter>);
    await screen.findByRole('heading', { name: '사용자 관리' });
    if (path === '/admin/user-management') await waitFor(() => expect(positionRadio('일반')).toBeChecked());
};

it('직책 카드를 한 번 선택해 권한과 추가 직책을 함께 저장한다', async () => {
    render(<ToastViewport />);
    await open();
    fireEvent.click(positionRadio('총괄'));
    expect(positionRadio('총괄')).toBeChecked();
    expect(screen.getByLabelText('저장할 변경 내용')).toHaveTextContent('권한: 일반 → 매니저');
    fireEvent.click(screen.getByRole('button', { name: '직책·권한 저장' }));
    await waitFor(() => expect(accountLinkService.updateUserAccess).toHaveBeenCalledWith({ uid: 'sample-user', role: 'manager', position: '총괄', additionalPositions: [], syncLinkedProfiles: false }));
    expect(await screen.findByText('사용자 권한과 직책을 저장했습니다.')).toBeVisible();
    expect(accountLinkService.revokeUserAccessApproval).not.toHaveBeenCalled();
});

it('저장을 취소하면 권한 변경 요청을 보내지 않는다', async () => {
    await open();
    (Swal.fire as jest.Mock).mockResolvedValue({ isConfirmed: false });
    fireEvent.click(positionRadio('총괄'));
    fireEvent.click(screen.getByRole('button', { name: '직책·권한 저장' }));
    await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
    expect(accountLinkService.updateUserAccess).not.toHaveBeenCalled();
});

it('직책이 있는 대기 계정도 권한 저장 대신 연결 승인 흐름으로 안내한다', async () => {
    (userService.getAllUsers as jest.Mock).mockResolvedValue([{ ...users[0], status: 'pending' }]);
    await open();
    expect(screen.getByRole('button', { name: '직책·권한 저장' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '연결 대상 지정·승인 →' }));
    expect(await screen.findByText('연결 화면: sample-user')).toBeInTheDocument();
    expect(accountLinkService.updateUserAccess).not.toHaveBeenCalled();
});

it('연결 대상 이름으로 찾고 검색 결과가 없어도 편집 중인 계정을 유지한다', async () => {
    await open();
    fireEvent.click(positionRadio('총괄'));
    fireEvent.change(screen.getByLabelText('사용자 검색'), { target: { value: '예시 작업자' } });
    expect(userList().getAllByRole('button', { name: /예시 사용자/ })).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('사용자 검색'), { target: { value: '없는 사용자' } });
    expect(screen.getByText('검색 조건에 맞는 사용자가 없습니다.')).toBeInTheDocument();
    expect(positionRadio('총괄')).toBeChecked();
});

it('점검 결과에서 해당 계정의 편집 화면으로 이동한다', async () => {
    await open('/admin/user-management/integrity');
    fireEvent.click(screen.getByRole('button', { name: '수정 →' }));
    await screen.findByRole('heading', { name: '대기 사용자' });
    expect(screen.getAllByRole('radio').filter((radio) => (radio as HTMLInputElement).checked)).toHaveLength(0);
});

it('기존 직책 URL을 지원하고 직책 관리 메뉴를 활성화한다', async () => {
    await open('/admin/user-management/positions');
    expect(screen.getByText('직책별 설정 화면')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '직책 관리' })).toHaveAttribute('aria-current', 'page');
});

it('계정 연결과 권한 설정을 이동해도 선택한 계정이 유지된다', async () => {
    await open('/admin/user-management?user=pending-user');
    fireEvent.click(screen.getByRole('button', { name: '연결 관리 →' }));
    await screen.findByText('연결 화면: pending-user');
    fireEvent.click(screen.getByRole('button', { name: '직책·권한 돌아가기' }));
    await screen.findByRole('heading', { name: '대기 사용자' });
});

const requestedLinks = [
    { id: 'request-1', uid: 'sample-user', entityType: 'company', entityId: 'company-1', entityName: '신청 회사', entitySubType: '협력사', status: 'pending', relationRole: 'staff' },
];
const withLinkRequests = (links: unknown[] = requestedLinks) => {
    (isDevAdminSessionEnabled as jest.Mock).mockReturnValue(false);
    (accountLinkService.getAllLinks as jest.Mock).mockResolvedValue(links);
    (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 'company-1', name: '신청 회사', type: '협력사' }]);
};
const newTargetRequest = [{ ...requestedLinks[0], entityId: 'new_company', entityName: '새 회사' }];

it('승인 요청함에 연결 요청과 연결 없는 대기 계정을 함께 보여 준다', async () => {
    withLinkRequests();
    await open();
    const inbox = within(screen.getByRole('region', { name: '처리할 승인 요청' }));
    expect(inbox.getByText('2건')).toBeInTheDocument();
    expect(inbox.getByText('회사 신청 회사 연결 요청')).toBeInTheDocument();
    expect(inbox.getByRole('button', { name: '대기 사용자 연결 대상 지정' })).toBeInTheDocument();
});

it('승인 요청함에서 확인 후 바로 승인한다', async () => {
    render(<ToastViewport />);
    withLinkRequests();
    await open();
    fireEvent.click(screen.getByRole('button', { name: '예시 사용자 승인' }));
    await waitFor(() => expect(accountLinkService.approveLink).toHaveBeenCalledWith(expect.objectContaining({ id: 'request-1' }), { uid: 'logged-admin', email: 'admin@example.test' }));
    expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: '연결을 승인할까요?' }));
    expect(await screen.findByText('계정 연결 요청을 승인했습니다.')).toBeVisible();
});

it('승인 요청함에서 사유를 적어 반려한다', async () => {
    withLinkRequests();
    await open();
    (Swal.fire as jest.Mock).mockResolvedValueOnce({ isConfirmed: true, value: '정보 불일치' });
    fireEvent.click(within(screen.getByRole('region', { name: '처리할 승인 요청' })).getByRole('button', { name: '반려' }));
    await waitFor(() => expect(accountLinkService.rejectLink).toHaveBeenCalledWith(expect.objectContaining({ id: 'request-1' }), expect.anything(), '정보 불일치'));
    expect(accountLinkService.approveLink).not.toHaveBeenCalled();
});

it('대상 확인이 필요한 요청은 바로 승인하지 않고 해당 사용자 검토 화면을 연다', async () => {
    withLinkRequests(newTargetRequest);
    await open();
    expect(screen.queryByRole('button', { name: '예시 사용자 승인' })).not.toBeInTheDocument();
    expect(screen.getByText('새 대상 등록 요청 · 대상 확인 후 승인')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '예시 사용자 요청 검토' }));
    expect(await screen.findByText('승인 화면: sample-user · selected')).toBeInTheDocument();
});

it('사용자 상세의 승인 바로가기는 해당 사용자 요청만 연다', async () => {
    withLinkRequests(newTargetRequest);
    await open('/admin/user-management?user=sample-user');
    expect(await screen.findByText('확인할 승인 요청 1건')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '요청 확인·승인 →' }));
    expect(await screen.findByText('승인 화면: sample-user · selected')).toBeInTheDocument();
});

it('이미 사용 중인 계정의 추가 연결 요청도 승인 대기 필터에서 찾는다', async () => {
    withLinkRequests();
    await open();
    fireEvent.click(statusFilter(/승인 대기/));
    expect(userList().getByRole('button', { name: /예시 사용자/ })).toBeInTheDocument();
    expect(userList().getByRole('button', { name: /대기 사용자/ })).toBeInTheDocument();
});

it('편집 내용 유지 선택 시 상세의 바로 승인을 실행하지 않는다', async () => {
    withLinkRequests();
    await open();
    fireEvent.click(positionRadio('총괄'));
    (Swal.fire as jest.Mock).mockResolvedValueOnce({ isConfirmed: false });
    fireEvent.click(screen.getByRole('button', { name: '요청대로 승인' }));
    await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: '저장하지 않은 변경이 있습니다' })));
    expect(positionRadio('총괄')).toBeChecked();
    expect(accountLinkService.approveLink).not.toHaveBeenCalled();
    expect(accountLinkService.updateUserAccess).not.toHaveBeenCalled();
});

it('연결 조회 실패 시 미완성 집계를 승인 요청으로 표시하지 않는다', async () => {
    withLinkRequests();
    (accountLinkService.getAllLinks as jest.Mock).mockRejectedValue(new Error('read failed'));
    await open();
    expect(screen.getByText('연결 요청을 불러오지 못해 승인 요청을 표시하지 않습니다. 새로고침해 주세요.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '처리할 승인 요청' })).not.toBeInTheDocument();
    expect(statusFilter(/연결 없음/)).toBeDisabled();
});

it('고급 설정의 개별 권한과 저장 전 변경 요약이 같은 값을 사용한다', async () => {
    await open();
    fireEvent.click(screen.getByText('고급 설정'));
    fireEvent.click(within(screen.getByRole('group', { name: '시스템 권한 선택' })).getByRole('button', { name: /관리자/ }));
    expect(screen.getByLabelText('저장할 변경 내용')).toHaveTextContent('권한: 일반 → 관리자');
    expect(accountLinkService.updateUserAccess).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '직책·권한 저장' }));
    await waitFor(() => expect(accountLinkService.updateUserAccess).toHaveBeenCalledWith(expect.objectContaining({ uid: 'sample-user', role: 'admin', position: '일반' })));
});

it('연결 없음·직책 필터로 사용자를 찾고 연결창을 같은 화면에서 연다', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('사용자 직책 필터'), { target: { value: '일반' } });
    expect(userList().queryByRole('button', { name: /대기 사용자/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('사용자 직책 필터'), { target: { value: '' } });
    fireEvent.click(statusFilter(/연결 없음/));
    expect(userList().getByRole('button', { name: /대기 사용자/ })).toBeInTheDocument();
    expect(userList().queryByRole('button', { name: /예시 사용자/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '연결 관리 →' }));
    const dialog = await screen.findByRole('dialog', { name: '계정 연결 관리' });
    expect(dialog).toHaveTextContent('연결 화면: sample-user');
    fireEvent.click(within(dialog).getByRole('button', { name: '상세 닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(positionRadio('일반')).toBeChecked();
});

it('여러 사용자를 골라 직책을 일괄 변경하고 승인 대기 계정은 제외한다', async () => {
    await open();
    fireEvent.click(screen.getByRole('checkbox', { name: '보이는 사용자 모두 선택' }));
    expect(screen.getByText('2명 선택')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('일괄 변경할 직책'), { target: { value: '총괄' } });
    fireEvent.click(screen.getByRole('button', { name: '적용' }));
    await waitFor(() => expect(accountLinkService.updateUserAccess).toHaveBeenCalledTimes(1));
    expect(accountLinkService.updateUserAccess).toHaveBeenCalledWith({ uid: 'sample-user', role: 'manager', position: '총괄', additionalPositions: [], syncLinkedProfiles: false });
    expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining('1명은 제외') }));
    await waitFor(() => expect(screen.queryByText('2명 선택')).not.toBeInTheDocument());
});

it('사용 중인 계정을 확인 후 사용 중지하고 권한을 다시 동기화한다', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));
    await waitFor(() => expect(userService.updateUserProfile).toHaveBeenCalledWith('sample-user', { status: 'suspended' }));
    expect(userAccessClaimsService.syncUser).toHaveBeenCalledWith('sample-user');
    expect(permissionAuditService.log).toHaveBeenCalledWith(expect.objectContaining({ targetId: 'sample-user', details: expect.objectContaining({ scope: 'account_status', after: { status: 'suspended' } }) }));
});

it('로그인한 본인 계정에는 사용 중지 버튼을 표시하지 않는다', async () => {
    (userService.getAllUsers as jest.Mock).mockResolvedValue([{ ...users[0], uid: 'logged-admin' }]);
    await open();
    expect(screen.queryByRole('button', { name: '사용 중지' })).not.toBeInTheDocument();
});
