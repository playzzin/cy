import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { notice } from '../../utils/toast';
import { useLocation, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faArrowLeft,
    faArrowsRotate,
    faCheck,
    faChevronRight,
    faCircleInfo,
    faShieldHalved,
    faSpinner,
    faSitemap,
    faTag,
    faLink,
    faSearch,
    faUserGear
} from '@fortawesome/free-solid-svg-icons';
import Swal from 'sweetalert2';
import { useAuth } from '../../contexts/AuthContext';
import { userService, UserData } from '../../services/userService';
import { manpowerService, Worker } from '../../services/manpowerService';
import { officeStaffService, OfficeStaff } from '../../services/officeStaffService';
import { positionService, Position } from '../../services/positionService';
import { userMenuPositionService, UserMenuPositionMap } from '../../services/userMenuPositionService';
import { userAccessClaimsService } from '../../services/userAccessClaimsService';
import { accountLinkService } from '../../services/accountLinkService';
import { menuServiceV11 } from '../../services/menuServiceV11';
import { permissionAuditService } from '../../services/permissionAuditService';
import { SiteDataType } from '../../types/menu';
import AccountLinkManager from '../../components/admin/AccountLinkManager';
import IntegratedPositionManager from '../../components/admin/IntegratedPositionManager';
import UserApprovalInbox from '../../components/admin/UserApprovalInbox';
import { flattenMenuPermissions } from '../../features/permission-matrix/permissionMatrix';
import { buildMenuAccessRoles, canAccessMenuRoles } from '../../utils/menuAccess';
import { isDevAdminSessionEnabled } from '../../utils/devAdminSession';
import { companyService, type Company } from '../../services/companyService';
import type { AccountLink } from '../../types/accountLink';
import {
    accessRoleLabel,
    describeApprovalRequests,
    normalizeAccessRole,
    selectPositionAccess,
    summarizeAccountConnections,
    userStatusLabel,
    type ApprovalRequestView
} from '../../utils/userManagementPresentation';
import './UserManagementPage.css';
import ResponsiveDetailDialog from '../../components/common/ResponsiveDetailDialog';

type CanonicalSystemRole = 'admin' | 'manager' | 'user';
type UserManagementSection = 'access' | 'approvals' | 'account-links' | 'positions' | 'integrity';
type UserFilter = 'all' | 'pending' | 'unlinked' | 'issues';

const normalizeSystemRole = normalizeAccessRole;

const USER_MANAGEMENT_SECTIONS: Array<{
    id: UserManagementSection;
    label: string;
    path: string;
    icon: typeof faUserGear;
    inNav: boolean;
}> = [
    { id: 'access', label: '사용자', path: '/admin/user-management', icon: faUserGear, inNav: true },
    { id: 'positions', label: '직책 관리', path: '/admin/user-management/positions', icon: faSitemap, inNav: true },
    { id: 'integrity', label: '점검', path: '/admin/user-management/integrity', icon: faCircleInfo, inNav: true },
    { id: 'approvals', label: '승인 요청', path: '/admin/user-management/approvals', icon: faCheck, inNav: false },
    { id: 'account-links', label: '연결 현황', path: '/admin/user-management/account-links', icon: faLink, inNav: false },
];

const getUserManagementSection = (pathname: string): UserManagementSection => {
    if (pathname.endsWith('/approvals')) return 'approvals';
    if (pathname.endsWith('/account-links')) return 'account-links';
    if (pathname.endsWith('/positions')) return 'positions';
    if (pathname.endsWith('/integrity')) return 'integrity';
    return 'access';
};

const statusTone = (status: UserData['status']) => status === 'active' ? 'um-good' : status === 'suspended' || status === 'rejected' ? 'um-muted-badge' : 'um-warning';
const errorText = (error: unknown) => (error instanceof Error && error.message ? error.message : '잠시 후 다시 시도해 주세요.');
const nameOf = (user: Pick<UserData, 'displayName' | 'email' | 'uid'>) => user.displayName || user.email || user.uid;

const UserManagementPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { currentUser } = useAuth();
    const devAdminMode = isDevAdminSessionEnabled();
    const activeSection = getUserManagementSection(location.pathname);

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [users, setUsers] = useState<UserData[]>([]);
    const [workers, setWorkers] = useState<Worker[]>([]);
    const [officeStaffRows, setOfficeStaffRows] = useState<OfficeStaff[]>([]);
    const [positions, setPositions] = useState<Position[]>([]);
    const [companies, setCompanies] = useState<Company[]>([]);
    const [accountLinks, setAccountLinks] = useState<AccountLink[]>([]);
    const [connectionError, setConnectionError] = useState(false);
    const [menuConfig, setMenuConfig] = useState<SiteDataType | null>(null);
    const [userPositionMap, setUserPositionMap] = useState<UserMenuPositionMap>({});

    const [search, setSearch] = useState('');
    const requestedUserId = new URLSearchParams(location.search).get('user') || '';
    const [selectedUserId, setSelectedUserId] = useState(requestedUserId);
    const [userFilter, setUserFilter] = useState<UserFilter>('all');
    const [positionFilter, setPositionFilter] = useState('');
    const [checkedIds, setCheckedIds] = useState<string[]>([]);
    const [bulkPosition, setBulkPosition] = useState('');
    const [connectionUserId, setConnectionUserId] = useState('');
    const [connectionBusy, setConnectionBusy] = useState(false);
    const [integrityFilter, setIntegrityFilter] = useState('all');

    const [draftRole, setDraftRole] = useState<CanonicalSystemRole>('user');
    const [draftPosition, setDraftPosition] = useState('');
    const [draftAdditionalPositions, setDraftAdditionalPositions] = useState<string[]>([]);
    const [syncLinkedWorkerRole, setSyncLinkedWorkerRole] = useState(false);

    const [savingUserAccess, setSavingUserAccess] = useState(false);
    const [runningAutoFix, setRunningAutoFix] = useState(false);
    const [inboxBusyId, setInboxBusyId] = useState('');
    const [bulkBusy, setBulkBusy] = useState(false);

    const loadAll = useCallback(async () => {
        const [usersData, workersData, officeStaffData, positionsData] = await Promise.all([
            userService.getAllUsers(),
            manpowerService.getWorkers(true),
            officeStaffService.getOfficeStaff(true),
            positionService.getPositions()
        ]);
        setUsers(usersData);
        setWorkers(workersData);
        setOfficeStaffRows(officeStaffData);
        setPositions(positionsData);
        if (!isDevAdminSessionEnabled()) {
            try {
                const [companyRows, links] = await Promise.all([companyService.getCompanies(), accountLinkService.getAllLinks()]);
                setCompanies(companyRows);
                setAccountLinks(links);
                setConnectionError(false);
            } catch {
                setConnectionError(true);
                return false;
            }
        }
        return true;
    }, []);

    useEffect(() => {
        let alive = true;
        const boot = async () => {
            try {
                await loadAll();
            } catch (error) {
                console.error('[UserManagementPage] load failed:', error);
                Swal.fire('오류', '사용자 데이터를 불러오지 못했습니다.', 'error');
            } finally {
                if (alive) setLoading(false);
            }
        };
        boot();

        const unsubMenu = menuServiceV11.subscribe((cfg) => setMenuConfig(cfg));
        const unsubUserPositions = userMenuPositionService.subscribe((map) => setUserPositionMap(map));
        return () => {
            alive = false;
            unsubMenu();
            unsubUserPositions();
        };
    }, [loadAll]);

    const workerById = useMemo(() => {
        const map = new Map<string, Worker>();
        workers.forEach((worker) => {
            if (worker.id) map.set(String(worker.id), worker);
            if (worker.legacyId) map.set(String(worker.legacyId), worker);
        });
        return map;
    }, [workers]);

    const officeStaffById = useMemo(() => {
        const map = new Map<string, OfficeStaff>();
        officeStaffRows.forEach((staff) => {
            if (staff.id) map.set(String(staff.id), staff);
            if (staff.legacyId) map.set(String(staff.legacyId), staff);
        });
        return map;
    }, [officeStaffRows]);

    const linkedWorkersByUserId = useMemo(() => {
        const map = new Map<string, Worker[]>();
        users.forEach((user) => {
            const linked = new Map<string, Worker>();
            (user.linkedWorkerIds || []).forEach((id) => {
                const worker = workerById.get(String(id));
                if (worker?.id) linked.set(String(worker.id), worker);
            });
            workers.forEach((worker) => {
                if (worker.uid === user.uid && worker.id) linked.set(String(worker.id), worker);
            });
            accountLinks.filter((link) => link.uid === user.uid && link.entityType === 'worker' && link.status === 'active').forEach((link) => {
                const worker = workerById.get(link.entityId);
                if (worker?.id) linked.set(String(worker.id), worker);
            });
            map.set(user.uid, Array.from(linked.values()));
        });
        return map;
    }, [users, workers, workerById, accountLinks]);

    const linkedOfficeStaffByUserId = useMemo(() => {
        const map = new Map<string, OfficeStaff[]>();
        users.forEach((user) => {
            const linked = new Map<string, OfficeStaff>();
            (user.linkedOfficeStaffIds || []).forEach((id) => {
                const staff = officeStaffById.get(String(id));
                if (staff?.id) linked.set(String(staff.id), staff);
            });
            officeStaffRows.forEach((staff) => {
                if (staff.uid === user.uid && staff.id) linked.set(String(staff.id), staff);
            });
            accountLinks.filter((link) => link.uid === user.uid && link.entityType === 'office' && link.status === 'active').forEach((link) => {
                const staff = officeStaffById.get(link.entityId);
                if (staff?.id) linked.set(String(staff.id), staff);
            });
            map.set(user.uid, Array.from(linked.values()));
        });
        return map;
    }, [users, officeStaffRows, officeStaffById, accountLinks]);

    const validPositionNames = useMemo(() => {
        return new Set(positions.map((position) => String(position.name).trim()).filter(Boolean));
    }, [positions]);

    const integrityRows = useMemo(() => {
        return users.map((user) => {
            const linkedWorkers = linkedWorkersByUserId.get(user.uid) || [];
            const linkedOfficeStaff = linkedOfficeStaffByUserId.get(user.uid) || [];

            const basePosition = String(user.position || '').trim();
            const linkedRoles = Array.from(new Set([
                ...linkedWorkers.map((worker) => String(worker.role || '').trim()),
                ...linkedOfficeStaff.map((staff) => String(staff.role || '').trim())
            ].filter(Boolean)));
            const linkedRole = linkedRoles.join(', ');
            const additionalPositions = userPositionMap[user.uid] || [];
            const invalidAdditionalPositions = additionalPositions.filter((name) => !validPositionNames.has(String(name).trim()));

            const missingBasePosition = basePosition.length === 0;
            const invalidBasePosition = basePosition.length > 0 && !validPositionNames.has(basePosition);
            const mismatchWithLinkedWorker = Boolean(basePosition && linkedRoles.some((role) => role !== basePosition));
            const configuredPosition = positions.find((position) => position.name === basePosition);
            const roleMismatch = Boolean(configuredPosition && normalizeSystemRole(user.role) !== normalizeSystemRole(configuredPosition.systemRole));

            return {
                uid: user.uid,
                displayName: user.displayName || '',
                email: user.email || '',
                basePosition,
                linkedRole,
                linkedRoles,
                missingBasePosition,
                invalidBasePosition,
                mismatchWithLinkedWorker,
                roleMismatch,
                invalidAdditionalPositions
            };
        });
    }, [users, positions, linkedOfficeStaffByUserId, linkedWorkersByUserId, userPositionMap, validPositionNames]);
    type IntegrityRow = typeof integrityRows[number];

    const integritySummary = useMemo(() => {
        return {
            missingBasePosition: integrityRows.filter((row) => row.missingBasePosition).length,
            invalidBasePosition: integrityRows.filter((row) => row.invalidBasePosition).length,
            mismatchWithLinkedWorker: integrityRows.filter((row) => row.mismatchWithLinkedWorker).length,
            invalidAdditional: integrityRows.filter((row) => row.invalidAdditionalPositions.length > 0).length,
            roleMismatch: integrityRows.filter((row) => row.roleMismatch).length,
        };
    }, [integrityRows]);

    const connectionsByUser = useMemo(() => new Map(users.map((user) => [user.uid,
        summarizeAccountConnections(user, workers, officeStaffRows, companies, accountLinks),
    ])), [users, workers, officeStaffRows, companies, accountLinks]);
    const previewLinkData = useMemo(() => devAdminMode ? { companies: [], officeStaff: officeStaffRows, links: [] } : undefined, [devAdminMode, officeStaffRows]);

    const hasIssue = (row: IntegrityRow) => row.missingBasePosition || row.invalidBasePosition || row.mismatchWithLinkedWorker || row.invalidAdditionalPositions.length > 0 || row.roleMismatch;
    const issueRows = integrityRows.filter(hasIssue);
    const issueRowByUid = useMemo(() => new Map(integrityRows.map((row) => [row.uid, row])), [integrityRows]);
    const issueLabels = (row?: IntegrityRow): string[] => !row ? [] : [
        row.missingBasePosition && '직책 미지정',
        row.invalidBasePosition && '삭제된 직책',
        row.mismatchWithLinkedWorker && `연결 인원 직책(${row.linkedRole})과 다름`,
        row.roleMismatch && '직책 기본 권한과 다름',
        row.invalidAdditionalPositions.length > 0 && '삭제된 추가 직책',
    ].filter((label): label is string => Boolean(label));

    const approvalRequests = useMemo(() => connectionError ? [] : describeApprovalRequests({
        users, workers, staffRows: officeStaffRows, companies, links: accountLinks,
    }), [connectionError, users, workers, officeStaffRows, companies, accountLinks]);
    const pendingLinks = accountLinks.filter((link) => link.status === 'pending');
    const pendingAccessUsers = users.filter((user) => user.status === 'pending' && !pendingLinks.some((link) => link.uid === user.uid));
    const approvalCount = pendingLinks.length + pendingAccessUsers.length;
    const selectedRequests = approvalRequests.filter((request) => request.uid === selectedUserId);

    const hasActiveConnection = useCallback((uid: string) => (connectionsByUser.get(uid) || []).some((link) => link.status === 'active'), [connectionsByUser]);
    const matchesFilter = useCallback((user: UserData, filter: UserFilter) => {
        if (filter === 'unlinked') return !connectionError && !hasActiveConnection(user.uid);
        if (filter === 'pending') return user.status === 'pending' || (connectionsByUser.get(user.uid) || []).some((link) => link.status === 'pending');
        if (filter === 'issues') return Boolean(issueRowByUid.get(user.uid) && hasIssue(issueRowByUid.get(user.uid)!));
        return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [connectionError, hasActiveConnection, connectionsByUser, issueRowByUid]);
    const filterCounts = useMemo(() => ({
        all: users.length,
        pending: users.filter((user) => matchesFilter(user, 'pending')).length,
        unlinked: users.filter((user) => matchesFilter(user, 'unlinked')).length,
        issues: users.filter((user) => matchesFilter(user, 'issues')).length,
    }), [users, matchesFilter]);

    const filteredUsers = useMemo(() => {
        const q = search.trim().toLowerCase();
        return users.filter((user) => {
            if (positionFilter && user.position !== positionFilter) return false;
            if (!matchesFilter(user, userFilter)) return false;
            const text = `${user.displayName || ''} ${user.email || ''} ${user.position || ''} ${accessRoleLabel(user.role)} ${(connectionsByUser.get(user.uid) || []).map((link) => link.name).join(' ')}`.toLowerCase();
            return text.includes(q);
        });
    }, [users, search, userFilter, connectionsByUser, positionFilter, matchesFilter]);

    useEffect(() => {
        if ((!selectedUserId || !users.some((u) => u.uid === selectedUserId)) && users.length > 0) {
            setSelectedUserId(users[0].uid);
        }
    }, [users, selectedUserId]);

    useEffect(() => {
        if (requestedUserId) {
            setSelectedUserId(requestedUserId);
            setSearch('');
            setUserFilter('all');
        }
    }, [requestedUserId]);

    useEffect(() => {
        setCheckedIds((current) => current.filter((uid) => users.some((user) => user.uid === uid)));
    }, [users]);

    const selectedUser = useMemo(() => users.find((user) => user.uid === selectedUserId) || null, [users, selectedUserId]);
    const selectedUserIntegrity = issueRowByUid.get(selectedUserId) || null;
    const selectedLinkedWorkers = useMemo(() => {
        if (!selectedUser) return [];
        return linkedWorkersByUserId.get(selectedUser.uid) || [];
    }, [selectedUser, linkedWorkersByUserId]);
    const selectedLinkedOfficeStaff = useMemo(() => {
        if (!selectedUser) return [];
        return linkedOfficeStaffByUserId.get(selectedUser.uid) || [];
    }, [selectedUser, linkedOfficeStaffByUserId]);

    useEffect(() => {
        if (!selectedUser) return;
        setDraftRole(normalizeSystemRole(selectedUser.role));
        setDraftPosition(String(selectedUser.position || ''));
        setDraftAdditionalPositions(userPositionMap[selectedUser.uid] || []);
        setSyncLinkedWorkerRole(false);
    }, [selectedUser, userPositionMap]);

    const refreshAll = async () => {
        setRefreshing(true);
        try {
            await loadAll();
            await userMenuPositionService.refresh();
            await menuServiceV11.refreshFromServer();
        } catch {
            Swal.fire('새로고침 실패', '데이터를 불러오지 못했습니다. 다시 시도해 주세요.', 'error');
        } finally {
            setRefreshing(false);
        }
    };

    const previewMenuRows = useMemo(() => {
        return flattenMenuPermissions(menuConfig, { selectedSite: 'admin' });
    }, [menuConfig]);

    const previewAccessRoles = useMemo(() => {
        return buildMenuAccessRoles(draftPosition, draftAdditionalPositions);
    }, [draftPosition, draftAdditionalPositions]);

    const previewSummary = useMemo(() => {
        const total = previewMenuRows.length;
        const allowed = previewMenuRows.filter((row) => canAccessMenuRoles(previewAccessRoles, row.roles)).length;
        return { total, allowed, blocked: total - allowed };
    }, [previewAccessRoles, previewMenuRows]);

    const menuCountByPosition = useMemo(() => new Map(positions.map((position) => {
        const roles = buildMenuAccessRoles(position.name);
        return [position.name, previewMenuRows.filter((row) => canAccessMenuRoles(roles, row.roles)).length];
    })), [positions, previewMenuRows]);
    // A count is only worth showing when positions actually differ in what they open.
    const showMenuCounts = new Set(menuCountByPosition.values()).size > 1;

    const handleAutoSyncUserPositionFromLinkedWorker = async () => {
        setRunningAutoFix(true);
        let updatedCount = 0;
        try {
            for (const user of users) {
                const basePosition = String(user.position || '').trim();
                const linkedWorkers = linkedWorkersByUserId.get(user.uid) || [];
                const linkedOfficeStaff = linkedOfficeStaffByUserId.get(user.uid) || [];
                const linkedRole = String(linkedWorkers[0]?.role || linkedOfficeStaff[0]?.role || '').trim();
                if (!linkedRole) continue;
                if (!validPositionNames.has(linkedRole)) continue;
                if (basePosition === linkedRole) continue;

                await userService.updateUserProfile(user.uid, { position: linkedRole });
                updatedCount += 1;
            }
            notice.success(`직책 동기화 ${updatedCount}건 완료`);
            await reloadAfterMutation();
        } catch (error) {
            console.error('[UserManagementPage] auto sync user position failed:', error);
            notice.error(`직책 동기화 ${updatedCount}건 후 중단됐습니다. 목록을 확인해 주세요.`);
            await reloadAfterMutation();
        } finally {
            setRunningAutoFix(false);
        }
    };

    const handleAutoSyncLinkedWorkerRoleFromUser = async () => {
        setRunningAutoFix(true);
        let updatedCount = 0;
        try {
            for (const user of users) {
                const basePosition = String(user.position || '').trim();
                if (!basePosition) continue;
                for (const linkedWorker of linkedWorkersByUserId.get(user.uid) || []) {
                    if (!linkedWorker?.id) continue;
                    if (String(linkedWorker.role || '').trim() === basePosition) continue;
                    await manpowerService.updateWorker(String(linkedWorker.id), { role: basePosition }, 'silent');
                    updatedCount += 1;
                }
                for (const linkedStaff of linkedOfficeStaffByUserId.get(user.uid) || []) {
                    if (!linkedStaff?.id) continue;
                    if (String(linkedStaff.role || '').trim() === basePosition) continue;
                    await officeStaffService.updateOfficeStaff(String(linkedStaff.id), { role: basePosition }, 'silent');
                    updatedCount += 1;
                }
            }
            notice.success(`직책 동기화 ${updatedCount}건 완료`);
            await reloadAfterMutation();
        } catch (error) {
            console.error('[UserManagementPage] auto sync linked worker role failed:', error);
            notice.error(`직책 동기화 ${updatedCount}건 후 중단됐습니다. 목록을 확인해 주세요.`);
            await reloadAfterMutation();
        } finally {
            setRunningAutoFix(false);
        }
    };

    const handleCleanInvalidAdditionalPositions = async () => {
        setRunningAutoFix(true);
        try {
            let updatedCount = 0;
            for (const user of users) {
                const current = userPositionMap[user.uid] || [];
                const cleaned = current.filter((name) => validPositionNames.has(String(name).trim()));
                if (cleaned.length === current.length) continue;
                await userMenuPositionService.setPositions(user.uid, cleaned);
                await userAccessClaimsService.syncUser(user.uid).catch((claimError) => {
                    console.warn('[UserManagementPage] claim sync failed:', claimError);
                });
                updatedCount += 1;
            }
            notice.success(`${updatedCount}명의 잘못된 추가 직책을 정리했습니다.`);
            await reloadAfterMutation();
        } catch (error) {
            console.error('[UserManagementPage] clean invalid additional positions failed:', error);
            Swal.fire('오류', '추가 직책 정리에 실패했습니다.', 'error');
        } finally {
            setRunningAutoFix(false);
        }
    };

    const logAccessChange = (user: UserData, before: Record<string, unknown>, after: Record<string, unknown>, extra: Record<string, unknown> = {}) => (
        permissionAuditService.log({
            action: 'USER_ACCESS_UPDATED',
            targetId: user.uid,
            targetName: nameOf(user),
            details: { before, after, ...extra },
        }).catch((auditError) => {
            console.warn('[UserManagementPage] server update succeeded but client audit log failed:', auditError);
        })
    );

    const handleSaveSelectedUserAccess = async () => {
        if (!selectedUser) return;
        if (!draftPosition && selectedUser.uid === currentUser?.uid) {
            Swal.fire('해제할 수 없음', '현재 로그인한 관리자 자신의 승인은 해제할 수 없습니다.', 'warning');
            return;
        }
        setSavingUserAccess(true);
        try {
            const beforeAccess = {
                systemRole: normalizeSystemRole(selectedUser.role),
                position: String(selectedUser.position || ''),
                additionalPositions: [...(userPositionMap[selectedUser.uid] || [])].sort(),
            };
            const afterAccess = {
                systemRole: draftRole,
                position: draftPosition,
                additionalPositions: draftPosition ? [...draftAdditionalPositions].sort() : [],
            };
            if (draftPosition) {
                await accountLinkService.updateUserAccess({
                    uid: selectedUser.uid,
                    role: draftRole,
                    position: draftPosition,
                    additionalPositions: draftAdditionalPositions,
                    syncLinkedProfiles: syncLinkedWorkerRole,
                });
            } else {
                await accountLinkService.revokeUserAccessApproval(selectedUser.uid);
            }
            if (JSON.stringify(beforeAccess) !== JSON.stringify(afterAccess)) {
                await logAccessChange(selectedUser, beforeAccess, afterAccess, { scope: 'user_access', syncedLinkedProfiles: syncLinkedWorkerRole });
            }
            if (draftPosition) notice.success('사용자 권한과 직책을 저장했습니다.');
            else notice.warning('기본 직책과 접근 승인을 해제했습니다.');
            await reloadAfterMutation();
        } catch (error) {
            console.error('[UserManagementPage] save selected user access failed:', error);
            Swal.fire('오류', '저장에 실패했습니다.', 'error');
        } finally {
            setSavingUserAccess(false);
        }
    };

    const mutating = savingUserAccess || bulkBusy || Boolean(inboxBusyId);
    const configuredPosition = positions.find((position) => position.name === draftPosition);
    const selectedConnections = connectionsByUser.get(selectedUserId) || [];
    const hasChanges = Boolean(selectedUser && (draftRole !== normalizeSystemRole(selectedUser.role)
        || draftPosition !== (selectedUser.position || '') || syncLinkedWorkerRole
        || JSON.stringify([...draftAdditionalPositions].sort()) !== JSON.stringify([...(userPositionMap[selectedUserId] || [])].sort())));
    const canSaveAccess = hasChanges && selectedUser?.status !== 'suspended' && (!draftPosition || Boolean(configuredPosition));
    useEffect(() => {
        if (!hasChanges) return;
        const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
        window.addEventListener('beforeunload', beforeUnload);
        return () => window.removeEventListener('beforeunload', beforeUnload);
    }, [hasChanges]);
    const canLeaveEditor = async () => !hasChanges || (await Swal.fire({
        title: '저장하지 않은 변경이 있습니다', text: '변경을 버리고 이동할까요?', icon: 'question',
        showCancelButton: true, confirmButtonText: '변경 버리고 이동', cancelButtonText: '계속 편집',
    })).isConfirmed;
    const resetDraft = () => {
        if (!selectedUser) return;
        setDraftRole(normalizeSystemRole(selectedUser.role)); setDraftPosition(selectedUser.position || '');
        setDraftAdditionalPositions(userPositionMap[selectedUserId] || []); setSyncLinkedWorkerRole(false);
    };
    const openSection = async (section: UserManagementSection, uid = selectedUserId, selectedRequests = false) => {
        if (mutating || !(await canLeaveEditor())) return;
        resetDraft();
        const target = USER_MANAGEMENT_SECTIONS.find((item) => item.id === section)!;
        const params = new URLSearchParams();
        if (uid) params.set('user', uid);
        if (selectedRequests) params.set('scope', 'selected');
        navigate(`${target.path}${params.toString() ? `?${params}` : ''}`);
    };
    const openConnections = async (uid = selectedUserId) => {
        if (mutating || !(await canLeaveEditor())) return;
        resetDraft(); setConnectionUserId(uid);
    };
    const selectUser = async (uid: string) => {
        if (uid === selectedUserId || mutating || !(await canLeaveEditor())) return;
        setSelectedUserId(uid); navigate(`${location.pathname}?user=${encodeURIComponent(uid)}`, { replace: true });
        // On one-column layouts the editor sits below the list; bring it into view.
        if (window.matchMedia?.('(max-width: 900px)').matches) {
            window.requestAnimationFrame(() => document.querySelector('.um-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        }
    };
    const changePosition = (name: string) => {
        const next = selectPositionAccess(positions.find((position) => position.name === name), draftAdditionalPositions);
        setDraftPosition(next.position); setDraftRole(next.role); setDraftAdditionalPositions(next.additionalPositions);
    };
    const saveAccess = async () => {
        if (!selectedUser || !canSaveAccess) return;
        const confirmed = await Swal.fire({
            title: draftPosition ? '직책·권한을 저장할까요?' : '접근 승인을 해제할까요?',
            text: `${selectedUser.displayName || selectedUser.email}: ${selectedUser.position || '미지정'} → ${draftPosition || '미지정'} · ${accessRoleLabel(draftRole)}. ${!draftPosition ? '다시 승인될 때까지 이 계정은 서비스를 사용할 수 없습니다.' : syncLinkedWorkerRole ? '연결된 인원 직책도 함께 변경됩니다.' : '추가 직책의 메뉴 권한도 함께 저장합니다.'}`,
            icon: 'question', showCancelButton: true, confirmButtonText: draftPosition ? '저장' : '승인 해제', cancelButtonText: '취소',
        });
        if (confirmed.isConfirmed) await handleSaveSelectedUserAccess();
    };
    const confirmAutoFix = async (title: string, action: () => Promise<void>) => {
        const result = await Swal.fire({ title, text: '전체 계정의 해당 데이터를 일괄 변경합니다. 점검 목록을 확인한 뒤 실행해 주세요.', icon: 'warning', showCancelButton: true, confirmButtonText: '일괄 적용', cancelButtonText: '취소' });
        if (result.isConfirmed) await action();
    };

    const reloadAfterMutation = async () => {
        try {
            const linksLoaded = await loadAll();
            await userMenuPositionService.refresh();
            if (linksLoaded) return;
        } catch {
            // Only retry the read. The approval or change has already been submitted.
        }
        notice.error('변경 후 최신 목록을 불러오지 못했습니다.', {
            action: { label: '다시 조회', run: refreshAll }
        });
    };

    const approveRequest = async (request: ApprovalRequestView) => {
        if (mutating || !request.quickApprove || !(await canLeaveEditor())) return;
        const confirmed = await Swal.fire({
            title: '연결을 승인할까요?',
            text: `${request.requesterName} (${request.requesterEmail}) → ${request.targetLabel}${request.targetDetail ? ` · ${request.targetDetail}` : ''}. 승인하면 계정을 바로 사용할 수 있습니다.`,
            icon: 'question', showCancelButton: true, confirmButtonText: '승인', cancelButtonText: '취소',
        });
        if (!confirmed.isConfirmed) return;
        setInboxBusyId(request.link.id || '');
        try {
            await accountLinkService.approveLink(request.link, { uid: currentUser?.uid, email: currentUser?.email });
            notice.success('계정 연결 요청을 승인했습니다.');
            await reloadAfterMutation();
        } catch (error) {
            console.error('[UserManagementPage] approve request failed:', error);
            Swal.fire('승인 실패', errorText(error), 'error');
        } finally {
            setInboxBusyId('');
        }
    };

    const rejectRequest = async (request: ApprovalRequestView) => {
        if (mutating || !(await canLeaveEditor())) return;
        const result = await Swal.fire({
            title: '연결 요청을 반려할까요?',
            text: `${request.requesterName}님의 ${request.targetLabel} 연결 요청`,
            input: 'text', inputLabel: '반려 사유 (선택, 요청자에게 표시)', inputPlaceholder: '예: 등록된 작업자 정보와 다릅니다',
            icon: 'warning', showCancelButton: true, confirmButtonText: '반려', cancelButtonText: '취소',
        });
        if (!result.isConfirmed) return;
        setInboxBusyId(request.link.id || '');
        try {
            await accountLinkService.rejectLink(request.link, { uid: currentUser?.uid, email: currentUser?.email }, typeof result.value === 'string' ? result.value : '');
            notice.info('계정 연결 요청을 반려했습니다.');
            await reloadAfterMutation();
        } catch (error) {
            console.error('[UserManagementPage] reject request failed:', error);
            Swal.fire('반려 실패', errorText(error), 'error');
        } finally {
            setInboxBusyId('');
        }
    };

    /** Suspension blocks sign-in access; the server drops access claims for suspended profiles. */
    const changeAccountStatus = async (targets: UserData[], suspend: boolean) => {
        const eligible = targets.filter((user) => user.uid !== currentUser?.uid
            && (suspend ? user.status === 'active' : user.status === 'suspended' && Boolean(user.position)));
        const skipped = targets.length - eligible.length;
        if (eligible.length === 0) {
            Swal.fire('처리할 계정이 없습니다', suspend ? '사용 중인 계정만 중지할 수 있습니다. 로그인한 본인 계정은 제외됩니다.' : '직책이 있는 중지 계정만 다시 허용할 수 있습니다.', 'info');
            return;
        }
        const names = eligible.slice(0, 5).map(nameOf).join(', ') + (eligible.length > 5 ? ` 외 ${eligible.length - 5}명` : '');
        const confirmed = await Swal.fire({
            title: suspend ? `${eligible.length}명의 사용을 중지할까요?` : `${eligible.length}명의 사용을 다시 허용할까요?`,
            text: `${names}. ${suspend ? '중지된 계정은 로그인해도 ERP를 사용할 수 없습니다. 연결과 직책은 그대로 남습니다.' : '기존 연결과 직책으로 다시 사용할 수 있습니다.'}${skipped ? ` (해당되지 않는 ${skipped}명 제외)` : ''}`,
            icon: suspend ? 'warning' : 'question', showCancelButton: true,
            confirmButtonText: suspend ? '사용 중지' : '사용 허용', cancelButtonText: '취소',
        });
        if (!confirmed.isConfirmed) return;
        setBulkBusy(true);
        const failed: string[] = [];
        for (const user of eligible) {
            const nextStatus = suspend ? 'suspended' : 'active';
            try {
                await userService.updateUserProfile(user.uid, { status: nextStatus });
                await userAccessClaimsService.syncUser(user.uid).catch((claimError) => {
                    console.warn('[UserManagementPage] claim sync after status change failed:', claimError);
                });
                await logAccessChange(user, { status: user.status }, { status: nextStatus }, { scope: 'account_status' });
            } catch (error) {
                console.error('[UserManagementPage] status change failed:', error);
                failed.push(nameOf(user));
            }
        }
        setCheckedIds([]);
        await reloadAfterMutation();
        setBulkBusy(false);
        const done = eligible.length - failed.length;
        if (failed.length) {
            Swal.fire('일부 처리 실패', `${done}명의 사용을 ${suspend ? '중지' : '다시 허용'}했습니다.${failed.length ? ` 실패: ${failed.join(', ')}` : ''}`, 'warning');
        } else notice.success(`${done}명의 사용을 ${suspend ? '중지' : '다시 허용'}했습니다.`);
    };

    const checkedUsers = users.filter((user) => checkedIds.includes(user.uid));

    const bulkChangePosition = async () => {
        const position = positions.find((item) => item.name === bulkPosition);
        if (!position || mutating || !(await canLeaveEditor())) return;
        const eligible = checkedUsers.filter((user) => user.status === 'active' && user.uid !== currentUser?.uid);
        if (eligible.length === 0) {
            Swal.fire('처리할 계정이 없습니다', '사용 중인 계정만 직책을 바꿀 수 있습니다. 로그인한 본인 계정은 제외됩니다.', 'info');
            return;
        }
        const role = normalizeSystemRole(position.systemRole);
        const skipped = checkedUsers.length - eligible.length;
        const confirmed = await Swal.fire({
            title: `${eligible.length}명의 직책을 ${position.name}(으)로 바꿀까요?`,
            text: `권한은 ${position.name}의 기본 권한(${accessRoleLabel(role)})으로 맞춰집니다. 개별로 바꿔 둔 권한도 덮어씁니다.${skipped ? ` 승인 대기·중지 계정과 본인 계정 ${skipped}명은 제외합니다.` : ''}`,
            icon: 'question', showCancelButton: true, confirmButtonText: '일괄 변경', cancelButtonText: '취소',
        });
        if (!confirmed.isConfirmed) return;
        setBulkBusy(true);
        const failed: string[] = [];
        for (const user of eligible) {
            const before = { systemRole: normalizeSystemRole(user.role), position: String(user.position || ''), additionalPositions: [...(userPositionMap[user.uid] || [])].sort() };
            const additionalPositions = (userPositionMap[user.uid] || []).filter((name) => name !== position.name && validPositionNames.has(name));
            try {
                await accountLinkService.updateUserAccess({ uid: user.uid, role, position: position.name, additionalPositions, syncLinkedProfiles: false });
                await logAccessChange(user, before, { systemRole: role, position: position.name, additionalPositions: [...additionalPositions].sort() }, { scope: 'user_access', bulk: true });
            } catch (error) {
                console.error('[UserManagementPage] bulk position change failed:', error);
                failed.push(nameOf(user));
            }
        }
        setCheckedIds([]);
        setBulkPosition('');
        await reloadAfterMutation();
        setBulkBusy(false);
        if (failed.length) {
            Swal.fire('일부 처리 실패', `${eligible.length - failed.length}명의 직책을 ${position.name}(으)로 바꿨습니다.${failed.length ? ` 실패: ${failed.join(', ')}` : ''}`, 'warning');
        } else notice.success(`${eligible.length}명의 직책을 변경했습니다.`);
    };

    const bulkApprove = async () => {
        if (mutating || !(await canLeaveEditor())) return;
        const targets = approvalRequests.filter((request) => request.quickApprove && checkedIds.includes(request.uid));
        const needsReview = approvalRequests.filter((request) => !request.quickApprove && checkedIds.includes(request.uid)).length;
        if (targets.length === 0) {
            Swal.fire('바로 승인할 요청이 없습니다', needsReview ? '선택한 요청은 대상 확인이 필요합니다. 승인 요청함에서 검토해 주세요.' : '선택한 사용자에게 대기 중인 연결 요청이 없습니다.', 'info');
            return;
        }
        const confirmed = await Swal.fire({
            title: `${targets.length}건의 연결 요청을 승인할까요?`,
            text: `${targets.slice(0, 5).map((request) => `${request.requesterName} → ${request.targetLabel}`).join(', ')}${targets.length > 5 ? ` 외 ${targets.length - 5}건` : ''}.${needsReview ? ` 대상 확인이 필요한 ${needsReview}건은 제외합니다.` : ''}`,
            icon: 'question', showCancelButton: true, confirmButtonText: '모두 승인', cancelButtonText: '취소',
        });
        if (!confirmed.isConfirmed) return;
        setBulkBusy(true);
        const failed: string[] = [];
        for (const request of targets) {
            try {
                await accountLinkService.approveLink(request.link, { uid: currentUser?.uid, email: currentUser?.email });
            } catch (error) {
                console.error('[UserManagementPage] bulk approve failed:', error);
                failed.push(request.requesterName);
            }
        }
        setCheckedIds([]);
        await reloadAfterMutation();
        setBulkBusy(false);
        if (failed.length) {
            Swal.fire('일부 처리 실패', `${targets.length - failed.length}건을 승인했습니다.${failed.length ? ` 실패: ${failed.join(', ')}` : ''}`, 'warning');
        } else notice.success(`계정 연결 요청 ${targets.length}건을 승인했습니다.`);
    };

    const integrityOptions = [
        { id: 'all', label: '전체 확인 필요', count: issueRows.length },
        { id: 'missingBasePosition', label: '직책 미지정', count: integritySummary.missingBasePosition },
        { id: 'invalidBasePosition', label: '삭제된 직책', count: integritySummary.invalidBasePosition },
        { id: 'mismatchWithLinkedWorker', label: '연결 인원과 불일치', count: integritySummary.mismatchWithLinkedWorker },
        { id: 'roleMismatch', label: '직책 권한과 다름', count: integritySummary.roleMismatch },
        { id: 'invalidAdditional', label: '추가 직책 오류', count: integritySummary.invalidAdditional },
    ];
    const visibleIssues = issueRows.filter((row) => integrityFilter === 'all'
        || (integrityFilter === 'invalidAdditional' ? row.invalidAdditionalPositions.length > 0 : Boolean(row[integrityFilter as keyof typeof row])));

    const filterOptions: Array<{ id: UserFilter; label: string; disabled?: boolean }> = [
        { id: 'all', label: '전체' },
        { id: 'pending', label: '승인 대기' },
        { id: 'unlinked', label: '연결 없음', disabled: connectionError },
        { id: 'issues', label: '확인 필요' },
    ];
    const visibleIds = filteredUsers.map((user) => user.uid);
    const allVisibleChecked = visibleIds.length > 0 && visibleIds.every((uid) => checkedIds.includes(uid));
    const toggleChecked = (uid: string) => setCheckedIds((current) => current.includes(uid) ? current.filter((id) => id !== uid) : [...current, uid]);
    const toggleAllVisible = () => setCheckedIds((current) => allVisibleChecked
        ? current.filter((uid) => !visibleIds.includes(uid))
        : Array.from(new Set([...current, ...visibleIds])));
    const linkedFixPosition = selectedUserIntegrity?.mismatchWithLinkedWorker && selectedUserIntegrity.linkedRoles.length === 1 && validPositionNames.has(selectedUserIntegrity.linkedRoles[0])
        ? selectedUserIntegrity.linkedRoles[0] : '';
    const isSelf = selectedUser?.uid === currentUser?.uid;
    const subView = activeSection === 'approvals' || activeSection === 'account-links';

    if (loading) return <div className="p-6 text-center text-slate-500" role="status"><FontAwesomeIcon icon={faSpinner} spin /> 사용자 정보를 불러오는 중...</div>;
    return (
        <div className="user-management-page">
            <header className="um-header">
                <h1><FontAwesomeIcon icon={faUserGear} /> 사용자 관리</h1>
                <nav aria-label="사용자 관리 메뉴" className="um-nav">
                    {USER_MANAGEMENT_SECTIONS.filter((section) => section.inNav).map((section) => {
                        const active = section.id === activeSection || (section.id === 'access' && subView);
                        return <button key={section.id} type="button" onClick={() => void openSection(section.id)} aria-current={active ? 'page' : undefined}>
                            <FontAwesomeIcon icon={section.icon} /> {section.label}
                            {section.id === 'integrity' && issueRows.length > 0 && <span className="um-count">{issueRows.length}</span>}
                        </button>;
                    })}
                </nav>
                <div className="um-header-actions">
                    <button type="button" className="um-button" onClick={async () => { if (await canLeaveEditor()) { resetDraft(); await refreshAll(); } }} disabled={refreshing || mutating} aria-label="사용자 정보 새로고침"><FontAwesomeIcon icon={refreshing ? faSpinner : faArrowsRotate} spin={refreshing} /></button>
                    <button type="button" className="um-button" onClick={() => void openSection('account-links')}>연결 현황</button>
                    <button type="button" className="um-button" onClick={async () => { if (await canLeaveEditor()) navigate('/admin/role-menu'); }}>메뉴별 권한</button>
                </div>
            </header>
            {subView && <div className="um-subbar">
                <button type="button" className="um-text-button" onClick={() => void openSection('access')}><FontAwesomeIcon icon={faArrowLeft} /> 사용자 목록으로</button>
                <p>{activeSection === 'approvals' ? '대상 확인이 필요한 요청을 검토하고 승인합니다.' : '사용자 계정과 작업자·직원·회사 연결을 한눈에 관리합니다.'}</p>
            </div>}
            {activeSection === 'approvals' && <AccountLinkManager key={location.search} users={users} workers={workers} loading={refreshing} selectedUserId={selectedUserId}
                onSelectUser={setSelectedUserId} onChanged={reloadAfterMutation} actorEmail={currentUser?.email || 'system'} embedded approvalsOnly
                initialPendingScope={new URLSearchParams(location.search).get('scope') === 'selected' ? 'selected' : 'all'}
                onManageConnections={(uid) => void openConnections(uid)}
                onManageAccess={(uid) => void openSection('access', uid)} previewData={previewLinkData} />}
            {activeSection === 'account-links' && <AccountLinkManager users={users} workers={workers} loading={refreshing} selectedUserId={selectedUserId}
                onSelectUser={setSelectedUserId} onChanged={reloadAfterMutation} actorEmail={currentUser?.email || 'system'} embedded
                onManageAccess={(uid) => void openSection('access', uid)} previewData={previewLinkData} />}
            {activeSection === 'positions' && <IntegratedPositionManager positions={positions} users={users} workers={workers} officeStaffRows={officeStaffRows}
                userPositionMap={userPositionMap} onChanged={async () => { await loadAll(); await userMenuPositionService.refresh(); }} />}
            {activeSection === 'access' && connectionError && <p className="um-notice" role="status">연결 요청을 불러오지 못해 승인 요청을 표시하지 않습니다. 새로고침해 주세요.</p>}
            {activeSection === 'access' && <UserApprovalInbox requests={approvalRequests} unrequestedUsers={connectionError ? [] : pendingAccessUsers} busyId={inboxBusyId} disabled={mutating}
                onApprove={(request) => void approveRequest(request)} onReject={(request) => void rejectRequest(request)}
                onReview={(uid) => void openSection('approvals', uid, true)} onAssign={(uid) => void openConnections(uid)}
                onShowAll={() => void openSection('approvals', '')} />}
            {activeSection === 'access' && <div className="um-workspace">
                <section className="um-panel um-users" aria-label="사용자 목록">
                    <div className="um-list-tools">
                        <div className="um-list-toolbar">
                            <div className="um-search"><FontAwesomeIcon icon={faSearch} /><input aria-label="사용자 검색" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="이름, 이메일, 직책, 연결 대상 검색" />{search && <button type="button" aria-label="검색 지우기" onClick={() => setSearch('')}>×</button>}</div>
                            <label className="um-list-position"><span className="um-sr-only">사용자 직책 필터</span><select aria-label="사용자 직책 필터" value={positionFilter} onChange={event => setPositionFilter(event.target.value)}><option value="">모든 직책</option>{positions.map(position => <option key={position.name} value={position.name}>{position.name}</option>)}</select></label>
                        </div>
                        <div className="um-filters" role="group" aria-label="사용자 상태 필터">{filterOptions.map((option) => <button key={option.id} type="button" disabled={option.disabled} aria-pressed={userFilter === option.id} onClick={() => setUserFilter(option.id)}>{option.label} <strong>{option.disabled ? '—' : filterCounts[option.id]}</strong></button>)}</div>
                        {checkedIds.length > 0 && <div className="um-bulkbar" role="group" aria-label="선택한 사용자 일괄 처리">
                            <strong>{checkedIds.length}명 선택</strong>
                            <label className="um-bulk-position">직책 일괄 변경<select aria-label="일괄 변경할 직책" value={bulkPosition} onChange={(event) => setBulkPosition(event.target.value)} disabled={mutating}><option value="">직책 선택</option>{positions.map((position) => <option key={position.name} value={position.name}>{position.name}</option>)}</select></label>
                            <button type="button" className="um-button" disabled={!bulkPosition || mutating} onClick={() => void bulkChangePosition()}>적용</button>
                            {!connectionError && !devAdminMode && <button type="button" className="um-button" disabled={mutating} onClick={() => void bulkApprove()}>요청 승인</button>}
                            <button type="button" className="um-button" disabled={mutating} onClick={() => void changeAccountStatus(checkedUsers, true)}>사용 중지</button>
                            <button type="button" className="um-text-button" disabled={mutating} onClick={() => setCheckedIds([])}>선택 해제</button>
                        </div>}
                    </div>
                    <div className="um-table-scroll">
                        <div className="um-user-table">
                            <div className="um-user-table-head">
                                <label className="um-check"><input type="checkbox" aria-label="보이는 사용자 모두 선택" checked={allVisibleChecked} onChange={toggleAllVisible} disabled={visibleIds.length === 0} /></label>
                                <span>사용자</span><span>상태</span><span>직책 · 권한</span><span>연결 대상</span>
                            </div>
                            <div className="um-user-list">{filteredUsers.map((user) => {
                                const links = connectionsByUser.get(user.uid) || [];
                                const issues = issueLabels(issueRowByUid.get(user.uid));
                                const request = approvalRequests.find((item) => item.uid === user.uid);
                                return <div key={user.uid} className="um-user-row" data-selected={user.uid === selectedUserId || undefined}>
                                    <label className="um-check"><input type="checkbox" aria-label={`${nameOf(user)} 선택`} checked={checkedIds.includes(user.uid)} onChange={() => toggleChecked(user.uid)} /></label>
                                    <button type="button" aria-pressed={user.uid === selectedUserId} onClick={() => void selectUser(user.uid)} className="um-user-main">
                                        <span className="um-user-name"><span className="um-avatar" aria-hidden="true">{(user.displayName || user.email || '?').slice(0, 1)}</span><span><strong>{user.displayName || '이름 없음'}</strong><span className="um-email">{user.email || '이메일 없음'}</span></span></span>
                                        <span><span className={`um-badge ${statusTone(user.status)}`}>{userStatusLabel(user.status)}</span></span>
                                        <span className="um-user-position"><strong>{user.position || '직책 미지정'}</strong><span className="um-muted">{user.position ? `${accessRoleLabel(user.role)} 권한` : '권한 없음'}</span></span>
                                        <span className="um-connection-caption">
                                            <span className={links.some((link) => link.status === 'active') ? '' : 'um-attention'}>{connectionError ? '연결 정보 확인 필요' : links.length ? links.map((link) => `${link.label} ${link.name}${link.status === 'pending' ? ' (승인 대기)' : ''}`).join(' · ') : request ? `요청: ${request.targetLabel}` : '연결 없음'}</span>
                                            {issues.length > 0 && <span className="um-issue-line">확인 필요 · {issues.join(', ')}</span>}
                                        </span>
                                    </button>
                                </div>;
                            })}{filteredUsers.length === 0 && <div className="um-empty">검색 조건에 맞는 사용자가 없습니다.<button className="um-button" type="button" onClick={() => { setSearch(''); setUserFilter('all'); setPositionFilter(''); }}>필터 초기화</button></div>}</div>
                        </div>
                    </div>
                </section>
                {!selectedUser ? <div className="um-panel um-empty">관리할 사용자를 선택해 주세요.</div> : <section className="um-panel um-editor" aria-label="선택 사용자 직책·권한">
                    <div className="um-editor-heading"><span className="um-avatar um-avatar-lg" aria-hidden="true">{(selectedUser.displayName || selectedUser.email || '?').slice(0, 1)}</span><div><h2>{selectedUser.displayName || '이름 없음'}</h2><p className="um-email">{selectedUser.email || '이메일 없음'}</p></div><span className={`um-badge ${statusTone(selectedUser.status)}`}>{userStatusLabel(selectedUser.status)}</span></div>
                    {selectedRequests.length > 0 && <div className="um-approval-notice">
                        <div><strong>확인할 승인 요청 {selectedRequests.length}건</strong><p>{selectedRequests.map((request) => request.targetLabel).join(' · ')} 연결을 요청했습니다.</p></div>
                        {selectedRequests.length === 1 && selectedRequests[0].quickApprove
                            ? <button type="button" className="um-button um-primary" disabled={mutating} onClick={() => void approveRequest(selectedRequests[0])}>요청대로 승인</button>
                            : <button type="button" className="um-button um-primary" disabled={mutating} onClick={() => void openSection('approvals', selectedUserId, true)}>요청 확인·승인 →</button>}
                    </div>}
                    {selectedUser.status === 'pending' && selectedRequests.length === 0 && !connectionError && <div className="um-approval-notice">
                        <div><strong>연결할 대상을 지정해 승인하세요</strong><p>연결할 인원·회사를 선택하고 확인하면 계정이 승인됩니다.</p></div>
                        <button type="button" className="um-button um-primary" disabled={mutating} onClick={() => void openConnections()}>연결 대상 지정·승인 →</button>
                    </div>}
                    <div className="um-editor-section um-linked-overview">
                        <div className="um-section-title"><h3><span className="um-step" aria-hidden="true">1</span> 연결 · 누구의 계정인가요</h3><button type="button" className="um-button" disabled={mutating} onClick={() => void openConnections()}>연결 관리 →</button></div>
                        {connectionError ? <p className="um-notice" role="status">연결 정보를 불러오지 못했습니다. 새로고침해 주세요.</p> : selectedConnections.length ? <div className="um-connection-list">{selectedConnections.map((link) => <div key={link.key} className="um-connection"><span className="um-badge">{link.label}</span><div><strong>{link.name}</strong>{link.detail && <small>{link.detail}</small>}</div><span className={`um-badge ${link.status === 'pending' || link.missing ? 'um-warning' : 'um-good'}`}>{link.status === 'pending' ? '승인 대기' : link.missing ? '대상 확인 필요' : '연결됨'}</span></div>)}</div> : <p className="um-muted">아직 연결된 대상이 없습니다. 연결 관리에서 인원이나 회사를 선택하세요.</p>}
                    </div>
                    <fieldset disabled={mutating} className="um-editor-fields">
                        <div className="um-editor-section">
                            <div className="um-section-title"><h3><span className="um-step" aria-hidden="true">2</span> 직책 · 어떤 일을 하나요</h3><button type="button" className="um-text-button" onClick={() => void openSection('positions')}>직책 관리 →</button></div>
                            <div className="um-position-cards" role="radiogroup" aria-label="기본 직책">
                                {positions.map((position) => {
                                    const checked = draftPosition === position.name;
                                    const menus = menuCountByPosition.get(position.name);
                                    return <label key={position.id || position.name} className="um-position-card" data-checked={checked || undefined}>
                                        <input type="radio" name="um-base-position" value={position.name} checked={checked} onChange={() => changePosition(position.name)} />
                                        <strong>{position.name}</strong>
                                        <small>{accessRoleLabel(position.systemRole)}{showMenuCounts ? ` · 메뉴 ${menus}개` : ''}</small>
                                    </label>;
                                })}
                                {draftPosition && !configuredPosition && <label className="um-position-card" data-checked><input type="radio" name="um-base-position" value={draftPosition} checked readOnly /><strong>{draftPosition}</strong><small>삭제된 직책 · 다른 직책을 선택하세요</small></label>}
                            </div>
                            {linkedFixPosition && linkedFixPosition !== draftPosition && <div className="um-notice"><span>연결된 인원의 직책은 {linkedFixPosition}입니다.</span><button className="um-text-button" type="button" onClick={() => changePosition(linkedFixPosition)}>{linkedFixPosition}(으)로 맞추기</button></div>}
                            {selectedUserIntegrity?.mismatchWithLinkedWorker && !linkedFixPosition && <p className="um-notice">현재 연결 인원의 직책({selectedUserIntegrity.linkedRole})이 계정과 다릅니다.</p>}
                            {configuredPosition && normalizeSystemRole(configuredPosition.systemRole) !== draftRole && <div className="um-notice"><span>이 계정은 직책 기본 권한({accessRoleLabel(configuredPosition.systemRole)}) 대신 {accessRoleLabel(draftRole)} 권한으로 개별 설정되어 있습니다.</span><button className="um-text-button" type="button" onClick={() => setDraftRole(normalizeSystemRole(configuredPosition.systemRole))}>직책 권한으로 맞추기</button></div>}
                            {(selectedLinkedWorkers.length > 0 || selectedLinkedOfficeStaff.length > 0) && <label className="um-checkbox"><input type="checkbox" checked={syncLinkedWorkerRole} onChange={(e) => setSyncLinkedWorkerRole(e.target.checked)} disabled={!draftPosition} /><span>연결된 인원 {selectedLinkedWorkers.length + selectedLinkedOfficeStaff.length}명의 직책도 함께 맞추기</span></label>}
                            {selectedUser.status !== 'active' && selectedUser.status !== 'suspended' && <p className="um-notice">직책 저장만으로 사용 승인되지 않습니다. 승인 요청을 처리하거나 연결할 대상을 지정해 주세요.</p>}
                            {!draftPosition && selectedUser.position && <p className="um-notice">미지정 상태로 저장하면 직책과 접근 승인이 해제됩니다.</p>}
                        </div>
                        <details className="um-editor-section um-details" key={`advanced-${selectedUserId}`}>
                            <summary><FontAwesomeIcon icon={faChevronRight} className="um-details-chevron" /> 고급 설정 <span className="um-muted">개별 권한 · 겸직 · 메뉴 미리보기</span></summary>
                            <div className="um-advanced">
                                <div>
                                    <h4><FontAwesomeIcon icon={faShieldHalved} /> 개별 권한 <span className="um-muted">직책 기본값과 다르게 줄 때만</span></h4>
                                    <div className="um-role-options" role="group" aria-label="시스템 권한 선택">
                                        {([{ value: 'user', label: '일반', detail: '배정된 업무와 메뉴 이용' }, { value: 'manager', label: '매니저', detail: '관리 업무에 필요한 권한' }, { value: 'admin', label: '관리자', detail: '사용자·시스템 관리 권한' }] as const).map(option => <button type="button" key={option.value} aria-pressed={draftRole === option.value} disabled={!draftPosition} onClick={() => setDraftRole(option.value)}><strong>{draftRole === option.value && <FontAwesomeIcon icon={faCheck} />} {option.label}</strong><small>{option.detail}</small></button>)}
                                    </div>
                                </div>
                                <div>
                                    <h4><FontAwesomeIcon icon={faTag} /> 겸직 (추가 직책) <span className="um-badge">{draftAdditionalPositions.length}개</span></h4>
                                    <p className="um-muted">기본 직책을 유지하면서 선택한 직책의 메뉴를 추가합니다.</p>
                                    <div className="um-position-chips">{positions.filter((position) => position.name !== draftPosition).map((position) => <button key={position.id || position.name} type="button" disabled={!draftPosition} aria-pressed={draftAdditionalPositions.includes(position.name)} onClick={() => setDraftAdditionalPositions((prev) => prev.includes(position.name) ? prev.filter((name) => name !== position.name) : [...prev, position.name])}>{draftAdditionalPositions.includes(position.name) && <FontAwesomeIcon icon={faCheck} />} {position.name}</button>)}</div>
                                    {draftAdditionalPositions.filter((name) => !validPositionNames.has(name)).map((name) => <button key={name} type="button" className="um-notice" onClick={() => setDraftAdditionalPositions((prev) => prev.filter((value) => value !== name))}>{name} · 삭제된 직책 제거 ×</button>)}
                                </div>
                                <div>
                                    <h4><FontAwesomeIcon icon={faCircleInfo} /> 메뉴 미리보기 <span className="um-badge um-good">{previewSummary.allowed}개 표시</span> <span className="um-muted">전체 {previewSummary.total}개</span></h4>
                                    <p className="um-muted">선택한 직책의 메뉴 표시 기준입니다. 실제 데이터 접근은 계정 승인과 서버 권한에 따릅니다.</p>
                                    <div className="um-menu-preview">{previewMenuRows.map((row, index) => <div key={`${row.id}:${index}`}><span>{row.menuPath}</span><span className={`um-badge ${canAccessMenuRoles(previewAccessRoles, row.roles) ? 'um-good' : ''}`}>{canAccessMenuRoles(previewAccessRoles, row.roles) ? '표시' : '숨김'}</span></div>)}</div>
                                </div>
                                {selectedUser.position && !isSelf && <div>
                                    <h4>접근 승인 해제</h4>
                                    <p className="um-muted">직책과 접근 승인을 지워 승인 대기 상태로 되돌립니다. 저장해야 적용됩니다.</p>
                                    <button type="button" className="um-button um-danger" disabled={!draftPosition} onClick={() => changePosition('')}>직책·접근 승인 해제</button>
                                </div>}
                            </div>
                        </details>
                    </fieldset>
                    {hasChanges && <div className="um-change-preview" aria-label="저장할 변경 내용"><strong>저장할 변경 내용</strong><span>직책: {selectedUser.position || '미지정'} → {draftPosition || '미지정'}</span><span>권한: {accessRoleLabel(selectedUser.role)} → {accessRoleLabel(draftRole)}</span><span>추가 직책: {draftAdditionalPositions.join(', ') || '없음'}{syncLinkedWorkerRole ? ' · 연결 인원 직책도 변경' : ''}</span></div>}
                    <div className="um-savebar"><span role="status" className="um-muted">{hasChanges ? '저장하지 않은 변경이 있습니다' : selectedUser.status === 'pending' ? '계정 승인은 연결 요청 또는 연결 관리에서 처리해 주세요' : selectedUser.status === 'suspended' ? '사용 중지된 계정은 다시 허용한 뒤 수정할 수 있습니다' : '저장된 설정입니다'}</span><div><button type="button" className="um-button" onClick={resetDraft} disabled={!hasChanges || mutating}>되돌리기</button><button type="button" className="um-button um-primary" onClick={() => void saveAccess()} disabled={!canSaveAccess || mutating}><FontAwesomeIcon icon={savingUserAccess ? faSpinner : faCheck} spin={savingUserAccess} /> 직책·권한 저장</button></div></div>
                    {!isSelf && (selectedUser.status === 'active' || selectedUser.status === 'suspended') && <div className="um-account-status">
                        <span className="um-muted">{selectedUser.status === 'active' ? '퇴사·휴직 등으로 ERP 사용을 막을 때' : selectedUser.position ? '기존 연결과 직책으로 다시 사용할 수 있습니다' : '직책이 없어 다시 허용할 수 없습니다. 연결 관리에서 다시 승인해 주세요'}</span>
                        {selectedUser.status === 'active'
                            ? <button type="button" className="um-text-button um-danger-text" disabled={mutating || hasChanges} onClick={() => void changeAccountStatus([selectedUser], true)}>사용 중지</button>
                            : <button type="button" className="um-text-button" disabled={mutating || !selectedUser.position} onClick={() => void changeAccountStatus([selectedUser], false)}>사용 다시 허용</button>}
                    </div>}
                </section>}
            </div>}
            {activeSection === 'integrity' && <section className="um-panel um-integrity">
                <div className="um-section-title"><div><h2>계정·직책 점검</h2><p className="um-muted">확인이 필요한 사용자를 선택해 직책과 권한을 함께 정리하세요.</p></div><span className={`um-badge ${issueRows.length ? 'um-warning' : 'um-good'}`}>{issueRows.length ? `${issueRows.length}명 확인 필요` : '모두 정상'}</span></div>
                <div className="um-integrity-filters">{integrityOptions.map((option) => <button type="button" key={option.id} aria-pressed={integrityFilter === option.id} onClick={() => setIntegrityFilter(option.id)}>{option.label} <strong>{option.count}</strong></button>)}</div>
                <div className="um-table-scroll"><table className="um-table"><thead><tr><th>사용자 계정</th><th>현재 직책</th><th>확인할 내용</th><th>관리</th></tr></thead><tbody>{visibleIssues.map((row) => <tr key={row.uid}><td><strong>{row.displayName || '이름 없음'}</strong><small>{row.email}</small></td><td>{row.basePosition || '미지정'}{row.linkedRole && <small>연결 인원: {row.linkedRole}</small>}</td><td><div className="um-issue-tags">{row.missingBasePosition && <span className="um-badge um-warning">직책 미지정</span>}{row.invalidBasePosition && <span className="um-badge um-warning">삭제된 기본 직책</span>}{row.mismatchWithLinkedWorker && <span className="um-badge um-warning">연결 인원과 직책 불일치</span>}{row.roleMismatch && <span className="um-badge um-warning">직책 권한과 다름 · 개별 설정 확인</span>}{row.invalidAdditionalPositions.length > 0 && <span className="um-badge um-warning">추가 직책 확인: {row.invalidAdditionalPositions.join(', ')}</span>}</div></td><td><button type="button" className="um-button" onClick={() => void openSection('access', row.uid)}>수정 →</button></td></tr>)}</tbody></table>{visibleIssues.length === 0 && <div className="um-empty"><FontAwesomeIcon icon={faCheck} /> 이 항목에서 확인할 문제가 없습니다.</div>}</div>
                <details className="um-details um-bulk"><summary>일괄 정리 도구</summary><p className="um-muted">여러 계정을 같은 기준으로 맞춰야 할 때 사용하세요.</p><div className="um-bulk-actions"><button type="button" className="um-button" disabled={runningAutoFix} onClick={() => void confirmAutoFix('인원 기준으로 계정 직책 맞추기', handleAutoSyncUserPositionFromLinkedWorker)}>인원 → 계정 직책 맞추기</button><button type="button" className="um-button" disabled={runningAutoFix} onClick={() => void confirmAutoFix('계정 기준으로 인원 직책 맞추기', handleAutoSyncLinkedWorkerRoleFromUser)}>계정 → 인원 직책 맞추기</button><button type="button" className="um-button" disabled={runningAutoFix} onClick={() => void confirmAutoFix('잘못된 추가 직책 정리', handleCleanInvalidAdditionalPositions)}>삭제된 추가 직책 정리</button></div></details>
            </section>}
            <ResponsiveDetailDialog open={Boolean(connectionUserId)} onOpenChange={open => { if (!open && !connectionBusy) setConnectionUserId(''); }} title="계정 연결 관리" description="연결 대상을 검색해 지정하거나 현재 연결을 해제하세요." className="user-management-page um-connection-dialog">
                {connectionUserId && <AccountLinkManager key={connectionUserId} users={users} workers={workers} lockedUserId={connectionUserId} selectedUserId={connectionUserId} onChanged={reloadAfterMutation} actorEmail={currentUser?.email || 'system'} embedded previewData={previewLinkData} onBusyChange={setConnectionBusy}
                    onManageAccess={uid => { if (!connectionBusy) { setConnectionUserId(''); void openSection('access', uid); } }} />}
            </ResponsiveDetailDialog>
        </div>
    );
};

export default UserManagementPage;
