import { notice } from '../../utils/toast';
import { saveInline } from './databaseFeedback';
import SecureSignature from '../../components/SecureSignature';
import React, { useState, useEffect, useRef } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { resolveIcon } from '../../constants/iconMap';
import {
    faUsers, faUser, faPlus, faSearch, faEdit, faTrash,
    faCheckSquare, faSquare, faTable, faBuilding,
    faIdCard, faArrowUp, faArrowDown,
    faEye, faEyeSlash, faLink, faImages, faPenToSquare, faDownload, faMoneyCheck} from '@fortawesome/free-solid-svg-icons';
import { manpowerService, Worker } from '../../services/manpowerService';
import { teamService, Team } from '../../services/teamService';
import { siteService, Site } from '../../services/siteService';
import { companyService, Company } from '../../services/companyService';
import { positionService, Position } from '../../services/positionService';
import { dailyReportService } from '../../services/dailyReportService';
import { statisticsService } from '../../services/statisticsService';
import { geminiService } from '../../services/geminiService';
import { storage } from '../../config/firebase';
import { ref, uploadBytes, getDownloadURL, getBlob } from 'firebase/storage';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import AccountLinkingModal from '../../components/manpower/AccountLinkingModal';
import BulkProgressModal from '../../components/manpower/BulkProgressModal';
import BulkEditWorkerModal from '../../components/manpower/BulkEditWorkerModal';
import BankBookAnalysisModal from '../../components/manpower/BankBookAnalysisModal';
import IdCardAnalysisModal from '../../components/manpower/IdCardAnalysisModal';
import { recordIdentityDocumentLog } from '../../services/identityDocumentLogService';
import WorkerModal from '../manpower/WorkerModal';
import WorkerIdCardRegistrationModal from '../../components/manpower/WorkerIdCardRegistrationModal';
import WorkerAccountSummary from '../../components/accounts/WorkerAccountSummary';
import WorkerAccountRegistrationModal from '../../components/accounts/WorkerAccountRegistrationModal';
import { assertWorkerDirectPayAccount, WorkerDirectPayAccountError } from '../../utils/workerDirectPayAccount';
import type { WorkerAccountPurpose } from '../../utils/workerAccount';
import { normalizeBankAccountFields } from '../../services/bankAccountPhotoService';
import SignatureGeneratorModal from '../../components/signatures/SignatureGeneratorModal';
import { useColumnSettings } from '../../hooks/useColumnSettings';
import SingleSelectPopover, { InputPopover } from '../../components/common/SingleSelectPopover';
import { DEFAULT_TEAM_COLOR } from '../../constants/solidColorPalette';
import './WorkerDatabase.css';
import {
    classifyWorkerAffiliation,
    isCheongyeonEngCompanyName,
    type WorkerAffiliationCategory,
} from '../../utils/cheongyeonTeams';

type WorkerLaborStatementPayType = 'direct' | 'delegate';

const WORKER_LABOR_PAY_TYPE_COLUMN_KEY = 'laborStatementPayType';
const WORKER_LABOR_PAY_TYPE_OPTIONS: Array<{ value: WorkerLaborStatementPayType; label: string }> = [
    { value: 'direct', label: '직불' },
    { value: 'delegate', label: '위임' },
];

const getWorkerLaborStatementPayType = (worker: Worker): WorkerLaborStatementPayType =>
    worker.laborStatementPayType === 'delegate' ? 'delegate' : 'direct';

const WORKER_COLUMNS = [
    { key: WORKER_LABOR_PAY_TYPE_COLUMN_KEY, label: '직불여부' },
    { key: 'name', label: '이름' },
    { key: 'idNumber', label: '주민번호' },
    { key: 'contact', label: '연락처' },
    { key: 'address', label: '주소' },
    { key: 'role', label: '직책' },
    { key: 'salaryModel', label: '구분' },
    { key: 'teamName', label: '소속팀' },
    { key: 'companyName', label: '소속회사' },
    { key: 'status', label: '상태' },
    { key: 'unitPrice', label: '단가' },
    { key: 'bankName', label: '기본 은행' },
    { key: 'accountNumber', label: '기본 계좌번호' },
    { key: 'accountHolder', label: '기본 예금주' },
    { key: 'directPayBankName', label: '직불용 은행' },
    { key: 'directPayAccountNumber', label: '직불용 계좌번호' },
    { key: 'directPayAccountHolder', label: '직불용 예금주' },
    { key: 'signature', label: '서명' },
    { key: 'bloodType', label: '혈액형' },
    { key: 'totalManDay', label: '누적공수' },
];

const ACCOUNT_COLUMN_KEYS = ['bankName', 'accountNumber', 'accountHolder', 'directPayBankName', 'directPayAccountNumber', 'directPayAccountHolder'];
const DETAIL_ROW_COLUMNS = new Set([WORKER_LABOR_PAY_TYPE_COLUMN_KEY, 'address', ...ACCOUNT_COLUMN_KEYS, 'signature', 'bloodType']);
const WORKER_COLUMN_WEIGHTS: Record<string, number> = {
    name: 1.4, idNumber: 1.4, contact: 1.3, teamName: 1.4, companyName: 1.7,
    address: 2.6, accountNumber: 1.8, directPayAccountNumber: 1.8,
    laborStatementPayType: 1.4, signature: 1, bloodType: 0.7,
};
const QUICK_VIEW_PERSONAL_COLUMNS = [WORKER_LABOR_PAY_TYPE_COLUMN_KEY, 'name', 'idNumber', 'contact', 'address', 'unitPrice', ...ACCOUNT_COLUMN_KEYS];
const QUICK_VIEW_WORK_COLUMNS = [WORKER_LABOR_PAY_TYPE_COLUMN_KEY, 'name', 'role', 'salaryModel', 'teamName', 'companyName', 'status', 'totalManDay'];
const QUICK_VIEW_ACCOUNT_COLUMNS = ['name', 'teamName', ...ACCOUNT_COLUMN_KEYS];
const UNASSIGNED_TEAM_FILTER_ID = '__unassigned_team__';
const UNASSIGNED_COMPANY_FILTER_ID = '__unassigned_company__';
const COMPANY_NAME_FILTER_PREFIX = '__company_name__:';
const LEADING_WORKER_COLUMNS = new Set([WORKER_LABOR_PAY_TYPE_COLUMN_KEY]);
const TRAILING_WORKER_COLUMNS = new Set(['totalManDay']);
const moveFixedWorkerColumns = (keys: string[]) => [
    ...keys.filter((key) => LEADING_WORKER_COLUMNS.has(key)),
    ...keys.filter((key) => !LEADING_WORKER_COLUMNS.has(key) && !TRAILING_WORKER_COLUMNS.has(key)),
    ...keys.filter((key) => TRAILING_WORKER_COLUMNS.has(key)),
];

const normalizeCompanyNameKey = (value: unknown): string =>
    String(value ?? '')
        .trim()
        .replace(/\(\s*주\s*\)|㈜|주식회사/g, '')
        .replace(/\s+/g, '')
        .toLowerCase();

const getCompanyNameOptionId = (value: unknown): string => {
    const key = normalizeCompanyNameKey(value);
    return key ? `${COMPANY_NAME_FILTER_PREFIX}${key}` : '';
};

const compareTeamsByName = (a: Team, b: Team): number =>
    String(a.name ?? '').localeCompare(String(b.name ?? ''), 'ko', {
        numeric: true,
        sensitivity: 'base',
    });

interface WorkerDatabaseProps {
    hideHeader?: boolean;
    highlightedId?: string | null;
}

const WorkerDatabase: React.FC<WorkerDatabaseProps> = ({ hideHeader = false, highlightedId }) => {
    const tableId = React.useId();
    const [workers, setWorkers] = useState<Worker[]>([]);
    const [teams, setTeams] = useState<Team[]>([]);
    const [sites, setSites] = useState<Site[]>([]);
    const [companies, setCompanies] = useState<Company[]>([]);
    const [positions, setPositions] = useState<Position[]>([]); // 직책 데이터
    const [manpowerStats, setManpowerStats] = useState<{ [id: string]: number }>({}); // Added state
    const [searchTerm, setSearchTerm] = useState('');
    const [loading, setLoading] = useState(false);

    // Column Settings Hook
    const {
        visibleColumns,
        columnOrder,
        setColumnOrder,
        toggleColumn,
        showColumnSettings,
        setShowColumnSettings,
        resetColumns
    } = useColumnSettings('worker_registration_visible_columns', WORKER_COLUMNS);

    const [quickColumnView, setQuickColumnView] = useState<'personal' | 'work' | 'accounts' | ''>('');

    const orderedVisibleColumnKeys = moveFixedWorkerColumns(columnOrder.filter((key) => visibleColumns.includes(key)));
    const effectiveVisibleColumnKeys = quickColumnView === 'personal'
        ? moveFixedWorkerColumns(columnOrder.filter((key) => QUICK_VIEW_PERSONAL_COLUMNS.includes(key)))
        : (quickColumnView === 'work'
            ? moveFixedWorkerColumns(columnOrder.filter((key) => QUICK_VIEW_WORK_COLUMNS.includes(key)))
            : (quickColumnView === 'accounts' ? QUICK_VIEW_ACCOUNT_COLUMNS : orderedVisibleColumnKeys));
    const tableColSpan = effectiveVisibleColumnKeys.length + 2;
    const workerRowColumns = [
        effectiveVisibleColumnKeys.filter(key => !DETAIL_ROW_COLUMNS.has(key)),
        effectiveVisibleColumnKeys.filter(key => DETAIL_ROW_COLUMNS.has(key)),
    ].filter(keys => keys.length > 0);
    const workerCellLayout = new Map(workerRowColumns.flatMap((keys, rowIndex) => {
        const totalWeight = keys.reduce((total, key) => total + (WORKER_COLUMN_WEIGHTS[key] ?? 1), 0);
        return keys.map(key => [key, {
            row: rowIndex,
            width: `${(WORKER_COLUMN_WEIGHTS[key] ?? 1) / totalWeight * 100}%`,
        }] as const);
    }));

    const applyQuickView = (next: 'personal' | 'work' | 'accounts') => {
        setShowColumnSettings(false);
        setQuickColumnView((prev) => (prev === next ? '' : next));
    };

    // Bulk Actions State
    const [selectedWorkerIds, setSelectedWorkerIds] = useState<string[]>([]);
    const [showLinkingModal, setShowLinkingModal] = useState(false);
    const [isBulkProgressOpen, setIsBulkProgressOpen] = useState(false);
    const [isBulkEditOpen, setIsBulkEditOpen] = useState(false);
    const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0, success: 0, fail: 0 });
    const [bulkLogs, setBulkLogs] = useState<string[]>([]);
    const [isBankBookModalOpen, setIsBankBookModalOpen] = useState(false);
    const [bankBookWorkerId, setBankBookWorkerId] = useState<string | undefined>();
    const openBankBookModal = (workerId?: string) => {
        setBankBookWorkerId(workerId);
        setIsBankBookModalOpen(true);
    };
    const [isIdCardAnalysisModalOpen, setIsIdCardAnalysisModalOpen] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [currentWorker, setCurrentWorker] = useState<Worker | null>(null);
    const [idCardTarget, setIdCardTarget] = useState<Worker | null>(null);
    const [accountTarget, setAccountTarget] = useState<{ worker: Worker; purpose: WorkerAccountPurpose } | null>(null);
    const [isEditMode, setIsEditMode] = useState(false);
    const [showInactive, setShowInactive] = useState(false); // Default: Hide inactive workers
    const [isStickyHeader, setIsStickyHeader] = useState(false); // Sticky header toggle
    const [selectedTeamId, setSelectedTeamId] = useState('');
    const [selectedCompanyFilterId, setSelectedCompanyFilterId] = useState('');
    const [affiliationFilter, setAffiliationFilter] = useState<'all' | WorkerAffiliationCategory>('all');

    // Highlight scroll control (for Data Integrity "관리" navigation)
    const highlightScrolledRef = useRef(false);
    const lastHighlightIdRef = useRef<string | null>(null);

    // Signature Modal State
    const [isSignatureModalOpen, setIsSignatureModalOpen] = useState(false);
    const [signatureTargetWorker, setSignatureTargetWorker] = useState<{ id: string, name: string } | null>(null);

    const openSignatureModal = (worker: Worker) => {
        const id = String((worker.id || worker.legacyId || '') as any).trim();
        setSignatureTargetWorker({ id, name: worker.name });
        setIsSignatureModalOpen(true);
    };

    const handleSignatureSaveComplete = async (newUrl: string) => {
        if (signatureTargetWorker) {
            // Optimistic update
            setWorkers(prev =>
                prev.map(w =>
                    String(w.id ?? '').trim() === String(signatureTargetWorker.id).trim() || String(w.legacyId ?? '').trim() === String(signatureTargetWorker.id).trim()
                        ? { ...w, signatureUrl: newUrl }
                        : w
                )
            );
            // Real fetch to ensure consistency
            await fetchWorkers();
        }
    };

    // Handlers for Inline Editing
    const handleWorkerChange = (id: string, field: keyof Worker, value: any) => {
        setWorkers(prev => prev.map(w => w.id === id ? { ...w, [field]: value } : w));
    };

    const handleWorkerBlur = async (id: string, field: keyof Worker, value: any) => {
        if (field === 'accountNumber' || field === 'directPayAccountNumber') {
            const normalized = normalizeBankAccountFields({ accountNumber: value }).accountNumber;
            if (String(value ?? '').trim() && !normalized) {
                notice.warning('계좌번호는 앞자리 0을 포함한 숫자 6~20자리로 입력해 주세요.');
                await fetchWorkers();
                return;
            }
            value = normalized;
            handleWorkerChange(id, field, value);
        }
        try {
            assertWorkerDirectPayAccount(workers.find(worker => worker.id === id), { [field]: value });
            const ok = await saveInline(() => manpowerService.updateWorker(id, { [field]: value }, 'silent'), '작업자 정보를 저장했습니다.');
            if (!ok) await fetchWorkers();
        } catch (error) {
            notice.warning(error instanceof WorkerDirectPayAccountError ? error.message : '직불용 계좌의 예금주와 작업자 정보를 확인해 주세요.');
            fetchWorkers(); // Revert on error
        }
    };

    const handleWorkerLaborStatementPayTypeChange = async (workerId: string, payType: WorkerLaborStatementPayType) => {
        if (!workerId) return;

        setWorkers(prev => prev.map(w => w.id === workerId ? { ...w, laborStatementPayType: payType } : w));

        try {
            await manpowerService.updateWorker(workerId, { laborStatementPayType: payType }, 'silent');
            notice.info(payType === 'direct' ? '지급구분을 직불로 변경했습니다.' : '지급구분을 위임으로 변경했습니다.');
        } catch (error) {
            console.error('Failed to update worker labor statement pay type', error);
            notice.error('직불여부 변경에 실패했습니다. 다시 시도해 주세요.');
            fetchWorkers();
        }
    };

    // 상태 값을 화면/기존 데이터 형식에 맞게 정규화
    const getCanonicalStatus = (status?: string): string => {
        if (!status) return '미배정';
        if (status === 'active') return '재직';
        if (status === 'inactive') return '퇴사';
        return status;
    };

    // 목록에서 바로 상태 변경 (토글/셀렉트 공통 사용)
    const handleStatusChange = async (workerId: string, newStatus: string) => {
        if (!workerId) return;

        // Optimistic UI 업데이트
        setWorkers(prev => prev.map(w => w.id === workerId ? { ...w, status: newStatus } : w));

        try {
            await manpowerService.updateWorker(workerId, { status: newStatus }, 'silent');
            if (getCanonicalStatus(newStatus) === '퇴사') notice.warning('작업자를 퇴사 처리했습니다.');
            else notice.info('작업자 상태를 변경했습니다.');
        } catch (error) {
            console.error('Failed to update worker status', error);
            notice.error('상태 변경에 실패했습니다. 다시 시도해 주세요.');
            // 실패 시 최신 데이터로 롤백
            fetchWorkers();
        }
    };

    const saveAssignment = async (workerId: string, updates: Partial<Worker>) => {
        const worker = workers.find(row => row.id === workerId);
        if (!worker || (worker.teamId || '') === (updates.teamId || '')) return;
        const task = notice.begin('작업자 소속을 변경하고 있습니다.', 400);
        setWorkers(prev => prev.map(row => row.id === workerId ? { ...row, ...updates } : row));
        try {
            const undo = await manpowerService.changeWorkerTeam(workerId, worker.teamId || '', updates);
            if (undo === null) {
                task.finish('error', '소속이 이미 변경됐습니다. 최신 목록을 확인해 주세요.');
                await fetchWorkers();
                return;
            }
            task.finish('info', updates.teamId ? '작업자 소속팀을 변경했습니다.' : '작업자 팀 배정을 해제했습니다.',
                undo ? { action: { label: '되돌리기', run: async () => {
                    const restored = await undo();
                    if (restored) notice.info('이전 팀 배정으로 되돌렸습니다.');
                    else notice.error('자료가 변경되어 되돌리지 않았습니다. 최신 목록을 확인해 주세요.');
                    await fetchWorkers();
                } } } : undefined);
        } catch {
            task.finish('error', '소속팀을 변경하지 못했습니다. 목록을 확인해 주세요.');
            await fetchWorkers();
        }
    };

    const saveAffiliation = async (id: string, updates: Partial<Worker>) => {
        setWorkers(prev => prev.map(row => row.id === id ? { ...row, ...updates } : row));
        const ok = await saveInline(() => manpowerService.updateWorker(id, updates, 'silent'), '소속 회사를 변경했습니다.');
        if (!ok) await fetchWorkers();
    };

    const handleWorkerTeamSelect = async (workerId: string, teamId: string) => {
        if (!teamId) {
            await saveAssignment(workerId, { teamId: '', teamName: '', teamType: '미배정' });
            return;
        }

        const team = teams.find(t => t.id === teamId);
        if (team) {
            // 팀의 회사 정보도 함께 설정
            const teamCompany = team.companyId ? companies.find(c => c.id === team.companyId) : null;

            // 회사 유형에 따라 급여방식 결정 (협력사면 지원팀, 아니면 팀의 defaultSalaryModel 우선 적용)
            const worker = workers.find(w => w.id === workerId);
            const isPartnerCompany = teamCompany?.type === '협력사';
            const newSalaryModel = isPartnerCompany ? '지원팀' : (worker?.salaryModel || team.defaultSalaryModel || '일급제');

            const updates = {
                teamId: team.id,
                teamName: team.name,
                teamType: team.type,
                companyId: team.companyId || '',
                companyName: team.companyName || '',
                salaryModel: newSalaryModel,
                payType: newSalaryModel,
                color: team.color || DEFAULT_TEAM_COLOR
            };

            await saveAssignment(workerId, updates);
        }
    };


    const handleWorkerCompanySelect = async (workerId: string, companyId: string) => {
        if (!companyId) {
            await saveAffiliation(workerId, { companyId: '', companyName: '' });
            return;
        }
        const company = companies.find(c => c.id === companyId);
        if (company) {
            await saveAffiliation(workerId, { companyId: company.id, companyName: company.name });
        }
    }

    const handleWorkerCompanyNameSelect = async (workerId: string, companyName: string) => {
        const normalizedCompanyName = String(companyName ?? '').trim();
        if (!normalizedCompanyName) {
            await handleWorkerCompanySelect(workerId, '');
            return;
        }

        await saveAffiliation(workerId, {
            companyId: '',
            companyName: normalizedCompanyName
        });
    }

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [workersData, teamsData, sitesData, companiesData, positionsData, statsData] = await Promise.all([
                manpowerService.getWorkers(),
                teamService.getTeams(),
                siteService.getSites(),
                companyService.getCompanies(),
                positionService.getPositions(),
                statisticsService.getCumulativeManpower()
            ]);

            setWorkers(workersData);
            setTeams([...teamsData].sort(compareTeamsByName));
            setSites(sitesData);
            setCompanies(companiesData);
            setPositions(positionsData);
            setManpowerStats(statsData.workerStats);
        } catch (error) {
            console.error("Failed to fetch data:", error);
        } finally {
            setLoading(false);
        }
    };

    const fetchWorkers = async () => {
        try {
            const [workersData, statsData] = await Promise.all([
                manpowerService.getWorkers(),
                statisticsService.getCumulativeManpower()
            ]);
            setWorkers(workersData);
            setManpowerStats(statsData.workerStats);
        } catch (error) {
            console.error("Failed to fetch workers:", error);
        }
    };

    // 작업자 삭제
    const handleDelete = async (workerId: string, workerName: string) => {
        if (window.confirm(`[${workerName}] 작업자를 영구 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`)) {
            try {
                await manpowerService.deleteWorker(workerId);
                await fetchWorkers();
            } catch (error) {
                console.error("삭제 실패:", error);
                notice.error('삭제 중 오류가 발생했습니다.');
            }
        }
    };


    const companyById = React.useMemo(() => {
        const map = new Map<string, Company>();
        companies.forEach((company) => {
            if (company.id) map.set(String(company.id).trim(), company);
            if (company.legacyId) map.set(String(company.legacyId).trim(), company);
        });
        return map;
    }, [companies]);

    const companyByNameKey = React.useMemo(() => {
        const map = new Map<string, Company>();
        companies.forEach((company) => {
            const key = normalizeCompanyNameKey(company.name);
            if (key && !map.has(key)) map.set(key, company);
        });
        return map;
    }, [companies]);

    const cheongyeonCompanyIds = React.useMemo(() => {
        const ids = new Set<string>();
        companies.forEach((company) => {
            if (
                !isCheongyeonEngCompanyName(company.name) &&
                !isCheongyeonEngCompanyName(company.code)
            ) return;

            [company.id, company.legacyId]
                .map((id) => String(id ?? '').trim())
                .filter(Boolean)
                .forEach((id) => ids.add(id));
        });
        return ids;
    }, [companies]);

    const teamById = React.useMemo(() => {
        const map = new Map<string, Team>();
        teams.forEach((team) => {
            if (team.id) map.set(String(team.id).trim(), team);
            if (team.legacyId) map.set(String(team.legacyId).trim(), team);
        });
        return map;
    }, [teams]);

    const teamByNameKey = React.useMemo(() => {
        const map = new Map<string, Team>();
        teams.forEach((team) => {
            const key = String(team.name ?? '').trim().toLowerCase();
            if (key && !map.has(key)) map.set(key, team);
        });
        return map;
    }, [teams]);

    const resolveWorkerCompany = React.useCallback((worker: Worker) => {
        const workerCompanyId = String(worker.companyId ?? '').trim();
        const workerCompanyName = String(worker.companyName ?? '').trim();
        const teamId = String(worker.teamId ?? '').trim();
        const teamName = String(worker.teamName ?? '').trim();
        const team = (teamId ? teamById.get(teamId) : undefined) || (teamName ? teamByNameKey.get(teamName.toLowerCase()) : undefined);
        const teamCompanyId = String(team?.companyId ?? '').trim();
        const teamCompanyName = String(team?.companyName ?? '').trim();
        const workerCompany = workerCompanyId ? companyById.get(workerCompanyId) : undefined;
        const teamCompany = teamCompanyId ? companyById.get(teamCompanyId) : undefined;
        const nameKey = normalizeCompanyNameKey(workerCompanyName);
        const nameMatchedCompany = nameKey ? companyByNameKey.get(nameKey) : undefined;

        const company = workerCompany || nameMatchedCompany || (!workerCompanyName ? teamCompany : undefined);
        const fallbackId = workerCompanyId || (!workerCompanyName ? teamCompanyId : '');
        const fallbackName = workerCompanyName || teamCompanyName || '';
        const id = String(company?.id ?? fallbackId).trim();
        const name = String(company?.name ?? fallbackName).trim();

        return { id, name };
    }, [companyById, companyByNameKey, teamById, teamByNameKey]);

    const getWorkerAffiliation = React.useCallback((worker: Worker): WorkerAffiliationCategory => {
        const resolvedCompany = resolveWorkerCompany(worker);
        const workerTeamId = String(worker.teamId ?? '').trim();
        const workerTeamName = String(worker.teamName ?? '').trim().toLowerCase();
        const workerTeam = (workerTeamId ? teamById.get(workerTeamId) : undefined)
            || (workerTeamName ? teamByNameKey.get(workerTeamName) : undefined);

        return classifyWorkerAffiliation({
            companyId: resolvedCompany.id,
            companyName: resolvedCompany.name,
            teamType: workerTeam?.type ?? worker.teamType,
        }, cheongyeonCompanyIds);
    }, [cheongyeonCompanyIds, resolveWorkerCompany, teamById, teamByNameKey]);

    const affiliationCounts = React.useMemo(() => {
        const counts: Record<'all' | WorkerAffiliationCategory, number> = {
            all: 0,
            cheongyeon: 0,
            external: 0,
            unassigned: 0,
        };

        workers.forEach((worker) => {
            const isActive = worker.status === '재직' || worker.status === 'active' || worker.status === '미배정' || !worker.status;
            if (!showInactive && !isActive) return;

            counts.all += 1;
            counts[getWorkerAffiliation(worker)] += 1;
        });

        return counts;
    }, [getWorkerAffiliation, showInactive, workers]);

    const matchesSelectedCompany = React.useCallback((worker: Worker): boolean => {
        if (!selectedCompanyFilterId) return true;

        const workerCompany = resolveWorkerCompany(worker);
        const workerCompanyNameKey = normalizeCompanyNameKey(workerCompany.name);

        if (selectedCompanyFilterId === UNASSIGNED_COMPANY_FILTER_ID) {
            return !workerCompany.id && !workerCompanyNameKey;
        }

        if (selectedCompanyFilterId.startsWith(COMPANY_NAME_FILTER_PREFIX)) {
            return workerCompanyNameKey === selectedCompanyFilterId.slice(COMPANY_NAME_FILTER_PREFIX.length);
        }

        const selectedCompany = companyById.get(selectedCompanyFilterId);
        const selectedCompanyNameKey = normalizeCompanyNameKey(selectedCompany?.name);

        return (
            workerCompany.id === selectedCompanyFilterId ||
            (!!selectedCompanyNameKey && workerCompanyNameKey === selectedCompanyNameKey)
        );
    }, [companyById, resolveWorkerCompany, selectedCompanyFilterId]);

    // 필터링된 작업자 목록
    const filteredWorkers = workers.filter(worker => {
        const lowerSearch = searchTerm.trim().toLowerCase();
        const selectedTeamNameForFilter = teams.find((team) => team.id === selectedTeamId)?.name?.trim() ?? '';
        const workerTeamId = String(worker.teamId ?? '').trim();
        const workerTeamName = String(worker.teamName ?? '').trim();
        const matchesTeam = !selectedTeamId
            ? true
            : selectedTeamId === UNASSIGNED_TEAM_FILTER_ID
                ? !workerTeamId && !workerTeamName
                : workerTeamId === selectedTeamId || (!workerTeamId && selectedTeamNameForFilter.length > 0 && workerTeamName === selectedTeamNameForFilter);

        // Status filter: If showInactive is false, only show 'active'/'재직' or 'unassigned'/'미배정'.
        const isActive = worker.status === '재직' || worker.status === 'active' || worker.status === '미배정' || !worker.status;
        if (!showInactive && !isActive) return false;
        if (affiliationFilter !== 'all' && getWorkerAffiliation(worker) !== affiliationFilter) return false;
        if (!matchesTeam) return false;
        if (!matchesSelectedCompany(worker)) return false;

        if (!lowerSearch) return true;

        const resolvedCompany = resolveWorkerCompany(worker);

        return (
            worker.name.toLowerCase().includes(lowerSearch) ||
            String(worker.idNumber ?? '').toLowerCase().includes(lowerSearch) ||
            String(worker.contact ?? '').toLowerCase().includes(lowerSearch) ||
            String(worker.teamName ?? '').toLowerCase().includes(lowerSearch) ||
            resolvedCompany.name.toLowerCase().includes(lowerSearch) ||
            [worker.bankName, worker.accountNumber, worker.accountHolder, worker.directPayBankName, worker.directPayAccountNumber, worker.directPayAccountHolder]
                .some(value => String(value ?? '').toLowerCase().includes(lowerSearch))
        );
    });

    const affiliationOptions: Array<{
        id: 'all' | WorkerAffiliationCategory;
        label: string;
        description: string;
        activeClassName: string;
    }> = [
        {
            id: 'all',
            label: '전체',
            description: '모든 소속의 작업자를 표시합니다.',
            activeClassName: 'border-slate-700 bg-slate-800 text-white',
        },
        {
            id: 'cheongyeon',
            label: '청연 소속회사',
            description: '청연이엔지 소속 회사와 팀의 작업자입니다.',
            activeClassName: 'border-blue-600 bg-blue-600 text-white',
        },
        {
            id: 'external',
            label: '외부팀',
            description: '협력사 또는 외부 지원팀 소속 작업자입니다.',
            activeClassName: 'border-amber-500 bg-amber-500 text-white',
        },
        {
            id: 'unassigned',
            label: '소속 미지정',
            description: '소속회사 구분이 아직 지정되지 않은 작업자입니다.',
            activeClassName: 'border-slate-500 bg-slate-500 text-white',
        },
    ];

    // 선택 기능
    const selectedTeamName = React.useMemo(
        () => teams.find((team) => team.id === selectedTeamId)?.name?.trim() ?? '',
        [teams, selectedTeamId]
    );

    const teamFilterOptions = React.useMemo(() => {
        const teamNameToId = new Map<string, string>();
        const teamCounts = new Map<string, number>();
        let unassignedCount = 0;

        teams.forEach((team) => {
            const normalizedName = String(team.name ?? '').trim().toLowerCase();
            if (team.id && normalizedName) {
                teamNameToId.set(normalizedName, team.id);
            }
        });

        workers.forEach((worker) => {
            const rawTeamId = String(worker.teamId ?? '').trim();
            if (rawTeamId) {
                teamCounts.set(rawTeamId, (teamCounts.get(rawTeamId) ?? 0) + 1);
                return;
            }

            const normalizedTeamName = String(worker.teamName ?? '').trim().toLowerCase();
            const mappedTeamId = normalizedTeamName ? teamNameToId.get(normalizedTeamName) : undefined;
            if (mappedTeamId) {
                teamCounts.set(mappedTeamId, (teamCounts.get(mappedTeamId) ?? 0) + 1);
                return;
            }

            unassignedCount += 1;
        });

        const options = [...teams]
            .filter((team) => Boolean(team.id))
            .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
            .map((team) => ({
                id: team.id!,
                name: `${team.name} (${teamCounts.get(team.id!) ?? 0}명)`
            }));

        if (unassignedCount > 0) {
            options.unshift({
                id: UNASSIGNED_TEAM_FILTER_ID,
                name: `미배정 (${unassignedCount}명)`
            });
        }

        return options;
    }, [teams, workers]);

    const companyFilterOptions = React.useMemo(() => {
        const companyCounts = new Map<string, number>();
        const derivedCompanies = new Map<string, { id: string; name: string; count: number }>();
        let unassignedCount = 0;

        workers.forEach((worker) => {
            const workerCompany = resolveWorkerCompany(worker);
            const nameKey = normalizeCompanyNameKey(workerCompany.name);
            const matchedCompany = workerCompany.id
                ? companyById.get(workerCompany.id)
                : (nameKey ? companyByNameKey.get(nameKey) : undefined);

            if (matchedCompany?.id) {
                companyCounts.set(matchedCompany.id, (companyCounts.get(matchedCompany.id) ?? 0) + 1);
                return;
            }

            if (nameKey) {
                const optionId = getCompanyNameOptionId(workerCompany.name);
                const existing = derivedCompanies.get(optionId);
                if (existing) {
                    existing.count += 1;
                } else {
                    derivedCompanies.set(optionId, {
                        id: optionId,
                        name: workerCompany.name,
                        count: 1
                    });
                }
                return;
            }

            unassignedCount += 1;
        });

        const options = [...companies]
            .filter((company) => Boolean(company.id))
            .map((company) => ({
                id: company.id!,
                name: company.name,
                count: companyCounts.get(company.id!) ?? 0
            }));

        const companyOptions = [...Array.from(derivedCompanies.values()), ...options]
            .sort((a, b) => {
                if (a.count !== b.count) return b.count - a.count;
                return a.name.localeCompare(b.name, 'ko');
            })
            .map((company) => ({
                id: company.id,
                name: `${company.name} (${company.count}명)`
            }));

        if (unassignedCount > 0) {
            companyOptions.unshift({
                id: UNASSIGNED_COMPANY_FILTER_ID,
                name: `소속회사 미지정 (${unassignedCount}명)`
            });
        }

        return companyOptions;
    }, [companies, companyById, companyByNameKey, resolveWorkerCompany, workers]);

    const selectedCompanyFilterName = React.useMemo(
        () => companyFilterOptions.find((option) => option.id === selectedCompanyFilterId)?.name ?? '',
        [companyFilterOptions, selectedCompanyFilterId]
    );

    const toggleSelectAll = () => {
        if (selectedWorkerIds.length === filteredWorkers.length && filteredWorkers.length > 0) {
            setSelectedWorkerIds([]);
        } else {
            setSelectedWorkerIds(filteredWorkers.map(w => w.id!).filter(Boolean));
        }
    };

    const toggleSelectWorker = (id: string) => {
        if (selectedWorkerIds.includes(id)) {
            setSelectedWorkerIds(selectedWorkerIds.filter(wid => wid !== id));
        } else {
            setSelectedWorkerIds([...selectedWorkerIds, id]);
        }
    };

    // 일괄 삭제
    const handleBulkDelete = async () => {
        if (selectedWorkerIds.length === 0) return;

        if (window.confirm(`선택한 ${selectedWorkerIds.length}명의 작업자를 정말 퇴사 처리하시겠습니까? (일보 이력은 유지됩니다)`)) {
            const task = notice.begin('일괄 퇴사 처리 중', 350);
            try {
                await manpowerService.retireWorkers(selectedWorkerIds);
                setSelectedWorkerIds([]);
                await fetchWorkers();
                task.finish('warning', '작업자 ' + selectedWorkerIds.length + '명을 퇴사 처리했습니다.');
            } catch (error) {
                console.error("Failed to delete workers", error);
                task.finish('error', '일괄 퇴사 처리에 실패했습니다.');
            }
        }
    };



    // 선택 항목 다운로드 (신분증)
    const showBulkResult = (task: ReturnType<typeof notice.begin>, label: string, success: number, failed: number) => {
        task.finish(failed ? 'error' : 'success', label + ' · 성공 ' + success + '건 · 실패 ' + failed + '건',
            failed ? { action: { label: '결과 보기', run: () => setIsBulkProgressOpen(true) } } : undefined);
    };

    const handleBulkDownload = async () => {
        if (selectedWorkerIds.length === 0) return;

        const workersToDownload = workers.filter(w => selectedWorkerIds.includes(w.id!) && w.fileNameSaved);
        if (workersToDownload.length === 0) {
            notice.warning("선택한 작업자 중 다운로드할 신분증 이미지가 없습니다.");
            return;
        }

        const task = notice.begin('신분증 파일을 모으고 있습니다.');
        setIsBulkProgressOpen(true);
        setBulkProgress({ current: 0, total: workersToDownload.length, success: 0, fail: 0 });
        setBulkLogs([]);

        const zip = new JSZip();
        let successCount = 0;
        let failCount = 0;

        for (let i = 0; i < workersToDownload.length; i++) {
            const worker = workersToDownload[i];
            setBulkProgress(prev => ({ ...prev, current: i + 1 }));

            try {
                // Use getBlob directly from SDK
                const blob = await getBlob(ref(storage, worker.fileNameSaved!));

                const ext = worker.fileNameSaved!.split('.').pop() || 'jpg';
                const cleanName = (worker.name || '').replace(/[0-9]/g, '');
                const filename = `${cleanName}_${worker.idNumber}.${ext}`;

                zip.file(filename, blob);

                successCount++;
                setBulkLogs(prev => [`[성공] ${worker.name} 이미지 다운로드 완료`, ...prev]);
            } catch (error: any) {
                console.error(error);
                failCount++;
                // Try to provide a helpful error message
                let msg = error.code === 'storage/unauthorized' ? '권한 없음' :
                    error.code === 'storage/object-not-found' ? '파일 없음' :
                        error.message;
                setBulkLogs(prev => [`[실패] ${worker.name}: ${msg}`, ...prev]);
            }
            const nextSuccessCount = successCount;
            const nextFailCount = failCount;
            setBulkProgress(prev => ({ ...prev, success: nextSuccessCount, fail: nextFailCount }));
            task.update('처리 중 · ' + (i + 1) + ' / ' + workersToDownload.length + '건', 100 * (i + 1) / workersToDownload.length);
        }

        if (successCount > 0) {
            setBulkLogs(prev => [`[압축] 파일 압축 중...`, ...prev]);
            try {
                const content = await zip.generateAsync({ type: "blob" });
                saveAs(content, `신분증_모음_${new Date().toISOString().slice(0, 10)}.zip`);
                void recordIdentityDocumentLog({ action: 'download_zip', status: failCount > 0 ? 'partial' : 'success',
                    personNames: workersToDownload.map((worker) => worker.name), personCount: workersToDownload.length, fileCount: successCount,
                    ...(failCount > 0 ? { reason: 'processing_failed' as const } : {}) });
                showBulkResult(task, '신분증 다운로드', successCount, failCount);
                setBulkLogs(prev => [`[완료] 다운로드 시작`, ...prev]);
            } catch (zipError) {
                void recordIdentityDocumentLog({ action: 'download_zip', status: 'failure', personNames: workersToDownload.map((worker) => worker.name),
                    personCount: workersToDownload.length, fileCount: 0, reason: 'processing_failed' });
                task.finish('error', '압축 파일을 만들지 못했습니다.');
                console.error("Zip generation failed:", zipError);
                setBulkLogs(prev => [`[오류] 압축 파일 생성 실패`, ...prev]);
            }
        } else {
            showBulkResult(task, '신분증 다운로드', 0, failCount);
            setBulkLogs(prev => [`[알림] 다운로드 가능한 파일이 없습니다.`, ...prev]);
            void recordIdentityDocumentLog({ action: 'download_zip', status: 'failure', personNames: workersToDownload.map((worker) => worker.name),
                personCount: workersToDownload.length, fileCount: 0, reason: 'processing_failed' });
        }
    };



    // 개별 신분증 다운로드
    const handleDownloadIdCard = async (worker: Worker) => {
        if (!worker.fileNameSaved) {
            notice.warning("등록된 신분증 이미지가 없습니다.");
            return;
        }

        try {
            const url = await getDownloadURL(ref(storage, worker.fileNameSaved));

            const ext = worker.fileNameSaved.split('.').pop() || 'jpg';
            const safeIdNumber = worker.idNumber || '미등록';
            const cleanName = (worker.name || '').replace(/[0-9]/g, '');
            const filename = `${cleanName}_${safeIdNumber}.${ext}`;

            const downloadUrl = new URL(url);
            downloadUrl.searchParams.set(
                'response-content-disposition',
                `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`
            );

            const anchor = document.createElement('a');
            anchor.href = downloadUrl.toString();
            anchor.rel = 'noopener noreferrer';
            anchor.style.display = 'none';
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            void recordIdentityDocumentLog({ action: 'download_image', status: 'success', workerId: worker.id, personNames: [worker.name], fileCount: 1 });
        } catch (error: unknown) {
            console.error("Download failed:", error);
            void recordIdentityDocumentLog({ action: 'download_image', status: 'failure', workerId: worker.id, personNames: [worker.name], fileCount: 1, reason: 'processing_failed' });
            notice.error("파일을 찾을 수 없거나 접근 권한이 없습니다.");
        }
    };

    const handleSaveWorker = async (workerData: Partial<Worker>, savedId?: string) => {
        const id = savedId || currentWorker?.id;
        if (id) {
            await manpowerService.updateWorker(id, workerData, 'silent');
            return { id };
        }
        const existingWorker = workers.find(w => w.name === workerData.name);
        if (existingWorker?.id) {
            if (!window.confirm("'" + workerData.name + "' 작업자가 이미 존재합니다.\n기존 정보를 업데이트하시겠습니까?")) return null;
            await manpowerService.updateWorker(existingWorker.id, workerData, 'silent');
            return { id: existingWorker.id, bankPhotoId: existingWorker.bankPhotoId, directPayBankPhotoId: existingWorker.directPayBankPhotoId };
        }
        return { id: await manpowerService.addWorker(workerData as Omit<Worker, 'id'>, true) };
    };

    const handleBankBookUpdate = async (updates: { workerId: string, bankName: string, accountNumber: string, accountHolder: string }[]) => {
        setLoading(true);
        try {
            await Promise.all(updates.map(update =>
                manpowerService.updateWorker(update.workerId, {
                    bankName: update.bankName,
                    accountNumber: update.accountNumber,
                    accountHolder: update.accountHolder
                }, 'silent')
            ));
            await fetchData(); // 데이터 새로고침
        } finally {
            setLoading(false);
        }
    };

    const handleIdCardRegister = async (newWorkers: {
        name: string,
        idNumber: string,
        address: string,
        file: File,
        matchType: 'new' | 'update' | 'duplicate',
        matchedWorkerId?: string
    }[]) => {
        setLoading(true);
        const task = notice.begin('작업자 등록 중');
        setIsBulkProgressOpen(true);
        setBulkProgress({ current: 0, total: newWorkers.length, success: 0, fail: 0 });
        setBulkLogs([]);

        let successCount = 0;
        let failCount = 0;

        for (let i = 0; i < newWorkers.length; i++) {
            const worker = newWorkers[i];
            setBulkProgress(prev => ({ ...prev, current: i + 1 }));

            try {
                // 1. Upload image to Firebase Storage
                const storagePath = `id_cards/${Date.now()}_${worker.file.name}`;
                const storageRef = ref(storage, storagePath);
                await uploadBytes(storageRef, worker.file);

                // 2. 분기 처리: 신규 / 업데이트 / 중복
                let processed = false;

                if (worker.matchType === 'new') {
                    // 신규 작업자 생성
                    await manpowerService.addWorker({
                        name: worker.name,
                        idNumber: worker.idNumber,
                        address: worker.address,
                        role: '작업자',
                        teamType: '미배정',
                        status: '미배정',
                        unitPrice: 0,
                        fileNameSaved: storagePath
                    }, true);
                    setBulkLogs(prev => [`[신규] ${worker.name} 등록 완료`, ...prev]);
                    processed = true;
                } else if (worker.matchType === 'update' && worker.matchedWorkerId) {
                    // 기존 작업자 업데이트 (누락 필드만)
                    const updates: Partial<Worker> = { fileNameSaved: storagePath };
                    if (worker.name) updates.name = worker.name;
                    if (worker.idNumber) updates.idNumber = worker.idNumber;
                    if (worker.address) updates.address = worker.address;

                    await manpowerService.updateWorker(worker.matchedWorkerId, updates, 'silent');
                    setBulkLogs(prev => [`[업데이트] ${worker.name} 정보 보충 완료`, ...prev]);
                    processed = true;
                } else if (worker.matchType === 'duplicate' && worker.matchedWorkerId) {
                    // 중복 - 사진만 업데이트
                    await manpowerService.updateWorker(worker.matchedWorkerId, {
                        fileNameSaved: storagePath
                    }, 'silent');
                    setBulkLogs(prev => [`[사진] ${worker.name} 신분증 사진 업데이트`, ...prev]);
                    processed = true;
                }

                if (processed) {
                    successCount++;
                } else {
                    failCount++;
                    const reason = !worker.matchedWorkerId ? '매칭된 작업자 ID 없음' : '알 수 없는 유형';
                    void recordIdentityDocumentLog({ action: 'worker_updated', status: 'failure', personNames: [worker.name], fileNames: [worker.file.name], fileCount: 1, reason: 'processing_failed' });
                    setBulkLogs(prev => [`[실패] ${worker.name}: 처리되지 않음 (${worker.matchType}, ${reason})`, ...prev]);
                }
            } catch (error: any) {
                void recordIdentityDocumentLog({ action: worker.matchType === 'new' ? 'worker_created' : 'worker_updated', status: 'failure',
                    workerId: worker.matchedWorkerId, personNames: [worker.name], fileNames: [worker.file.name], fileCount: 1, reason: 'processing_failed' });
                console.error(error);
                failCount++;
                // Try to provide a helpful error message
                let msg = error.code === 'storage/unauthorized' ? '권한 없음' :
                    error.code === 'storage/object-not-found' ? '파일 없음' :
                        error.message;
                setBulkLogs(prev => [`[실패] ${worker.name}: ${msg}`, ...prev]);
            }
            const nextSuccessCount = successCount;
            const nextFailCount = failCount;
            setBulkProgress(prev => ({ ...prev, success: nextSuccessCount, fail: nextFailCount }));
            task.update('처리 중 · ' + (i + 1) + ' / ' + newWorkers.length + '건', 100 * (i + 1) / newWorkers.length);
        }

        setLoading(false);
        fetchWorkers();
        showBulkResult(task, '작업자 등록', successCount, failCount);
    };

    return (
        <div className="flex flex-col h-full bg-slate-50">
            {/* Header & Toolbar - Single Row */}
            <div className={`bg-white border-b border-slate-200 p-4 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 flex-shrink-0 ${!hideHeader ? 'border-t-0' : ''}`}>
                {!hideHeader && (
                    <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 whitespace-nowrap">
                        <FontAwesomeIcon icon={faUsers} className="text-blue-600" />
                        작업자 등록 관리
                    </h2>
                )}

                <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto xl:ml-auto justify-end">
                    {/* 열 설정 */}
                    <button
                        onClick={() => setShowColumnSettings(!showColumnSettings)}
                        className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition-colors shadow-sm whitespace-nowrap relative"
                    >
                        <FontAwesomeIcon icon={faTable} />
                        <span className="hidden sm:inline">열 설정</span>
                        {showColumnSettings && (
                            <div className="absolute top-full right-0 mt-2 w-72 bg-white rounded-lg shadow-xl border border-slate-200 z-50 p-3 text-left" onClick={e => e.stopPropagation()}>
                                <div className="text-xs font-bold text-slate-700 mb-3 px-1 flex items-center justify-between">
                                    <span>열 표시 및 순서 설정</span>
                                    <button
                                        onClick={() => {
                                            resetColumns();
                                        }}
                                        className="text-xs text-blue-600 hover:text-blue-700 font-normal"
                                    >
                                        초기화
                                    </button>
                                </div>
                                <div className="space-y-1 max-h-96 overflow-y-auto">
                                    {columnOrder.map((key) => {
                                        const col = WORKER_COLUMNS.find(c => c.key === key);
                                        if (!col) return null;

                                        const isVisible = visibleColumns.includes(col.key);
                                        const currentIndex = columnOrder.indexOf(col.key);

                                        return (
                                            <div
                                                key={col.key}
                                                className={`flex items-center gap-2 px-2 py-2 rounded hover:bg-slate-50 ${!isVisible ? 'opacity-50' : ''}`}
                                            >
                                                <button
                                                    onClick={() => toggleColumn(col.key)}
                                                    className={`flex-shrink-0 w-6 h-6 rounded flex items-center justify-center transition-colors ${isVisible ? 'bg-blue-500 text-white' : 'bg-slate-200 text-slate-400'}`}
                                                    title={isVisible ? '숨기기' : '표시'}
                                                >
                                                    <FontAwesomeIcon icon={isVisible ? faEye : faEyeSlash} className="text-xs" />
                                                </button>
                                                <span className="flex-1 text-sm text-slate-700">{col.label}</span>
                                                <div className="flex gap-1">
                                                    <button
                                                        onClick={() => {
                                                            if (currentIndex > 0) {
                                                                const nextOrder = [...columnOrder];
                                                                const temp = nextOrder[currentIndex - 1];
                                                                nextOrder[currentIndex - 1] = nextOrder[currentIndex];
                                                                nextOrder[currentIndex] = temp;
                                                                setColumnOrder(nextOrder);
                                                            }
                                                        }}
                                                        disabled={currentIndex === 0}
                                                        className={`w-6 h-6 rounded flex items-center justify-center transition-colors ${currentIndex === 0 ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}
                                                        title="위로"
                                                    >
                                                        <FontAwesomeIcon icon={faArrowUp} className="text-xs" />
                                                    </button>
                                                    <button
                                                        onClick={() => {
                                                            if (currentIndex < columnOrder.length - 1) {
                                                                const nextOrder = [...columnOrder];
                                                                const temp = nextOrder[currentIndex + 1];
                                                                nextOrder[currentIndex + 1] = nextOrder[currentIndex];
                                                                nextOrder[currentIndex] = temp;
                                                                setColumnOrder(nextOrder);
                                                            }
                                                        }}
                                                        disabled={currentIndex === columnOrder.length - 1}
                                                        className={`w-6 h-6 rounded flex items-center justify-center transition-colors ${currentIndex === columnOrder.length - 1 ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}
                                                        title="아래로"
                                                    >
                                                        <FontAwesomeIcon icon={faArrowDown} className="text-xs" />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="fixed inset-0 -z-10" onClick={() => setShowColumnSettings(false)}></div>
                            </div>
                        )}
                    </button>

                    <button
                        onClick={() => applyQuickView('personal')}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all shadow-sm whitespace-nowrap ${quickColumnView === 'personal'
                            ? 'bg-blue-100 text-blue-700 border border-blue-200'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                    >
                        <FontAwesomeIcon icon={faMoneyCheck} />
                        <span className="hidden sm:inline">개인/급여</span>
                    </button>

                    <button
                        onClick={() => applyQuickView('work')}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all shadow-sm whitespace-nowrap ${quickColumnView === 'work'
                            ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                    >
                        <FontAwesomeIcon icon={faUsers} />
                        <span className="hidden sm:inline">소속/상태</span>
                    </button>

                    <button
                        type="button"
                        aria-pressed={quickColumnView === 'accounts'}
                        onClick={() => applyQuickView('accounts')}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all shadow-sm whitespace-nowrap ${quickColumnView === 'accounts'
                            ? 'bg-orange-100 text-orange-700 border border-orange-200'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                    >
                        <FontAwesomeIcon icon={faMoneyCheck} />
                        <span>계좌만 보기</span>
                    </button>

                    {/* 계정 연결 */}
                    <button
                        onClick={() => setShowLinkingModal(true)}
                        title="계정 연동"
                        className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition-colors shadow-sm whitespace-nowrap"
                    >
                        <FontAwesomeIcon icon={faLink} className="text-slate-500" />
                        <span className="hidden sm:inline">계정 연결</span>
                    </button>

                    {/* 신분증 등록 */}
                    {/* 신분증 등록 - Modal Trigger */}
                    <button
                        onClick={() => setIsIdCardAnalysisModalOpen(true)}
                        title="신분증 대량 등록 (AI)"
                        className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition-colors shadow-sm whitespace-nowrap"
                    >
                        <FontAwesomeIcon icon={faImages} className="text-brand-600" />
                        <span className="hidden sm:inline">신분증 등록</span>
                    </button>

                    {/* 수정모드 */}
                    <button
                        type="button"
                        onClick={() => openBankBookModal()}
                        title="사진에서 은행·계좌번호·예금주를 읽어 계좌정보 등록"
                        className="flex items-center gap-2 px-3 py-2 bg-orange-50 border border-orange-200 text-orange-700 rounded-lg hover:bg-orange-100 transition-colors shadow-sm whitespace-nowrap"
                    >
                        <FontAwesomeIcon icon={faMoneyCheck} />
                        <span>계좌번호 등록 (사진 분석)</span>
                    </button>

                    <button
                        onClick={() => setIsEditMode(!isEditMode)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all shadow-sm whitespace-nowrap ${isEditMode
                            ? 'bg-indigo-100 text-indigo-700 border border-indigo-200'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                    >
                        <FontAwesomeIcon icon={faPenToSquare} />
                        <span className="hidden sm:inline">{isEditMode ? '수정 종료' : '수정모드'}</span>
                    </button>

                    {/* 선택 다운로드 */}
                    <button
                        onClick={handleBulkDownload}
                        disabled={selectedWorkerIds.length === 0}
                        title="선택 항목 다운로드"
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all shadow-sm whitespace-nowrap ${selectedWorkerIds.length > 0
                            ? 'bg-blue-100 text-blue-600 hover:bg-blue-200 border border-blue-200'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            }`}
                    >
                        <FontAwesomeIcon icon={faDownload} />
                        <span className="hidden sm:inline">선택 다운로드</span>
                    </button>

                    {/* 일괄 수정 */}
                    <button
                        onClick={() => setIsBulkEditOpen(true)}
                        disabled={selectedWorkerIds.length === 0}
                        title="일괄 수정"
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all shadow-sm whitespace-nowrap ${selectedWorkerIds.length > 0
                            ? 'bg-indigo-100 text-indigo-600 hover:bg-indigo-200 border border-indigo-200'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            }`}
                    >
                        <FontAwesomeIcon icon={faEdit} />
                        <span className="hidden sm:inline">일괄 수정</span>
                    </button>

                    {/* 일괄 삭제 */}
                    <button
                        onClick={handleBulkDelete}
                        disabled={selectedWorkerIds.length === 0}
                        title="일괄 삭제"
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all shadow-sm whitespace-nowrap ${selectedWorkerIds.length > 0
                            ? 'bg-red-100 text-red-600 hover:bg-red-200 border border-red-200'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            }`}
                    >
                        <FontAwesomeIcon icon={faTrash} />
                        <span className="hidden sm:inline">일괄 삭제</span>
                    </button>

                    {/* 근로자 등록 */}
                    <button
                        onClick={() => {
                            setCurrentWorker(null);
                            setIsModalOpen(true);
                        }}
                        title="근로자 등록"
                        className="flex items-center gap-2 px-3 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors shadow-sm shadow-indigo-200 whitespace-nowrap ml-auto xl:ml-0"
                    >
                        <FontAwesomeIcon icon={faPlus} />
                        근로자 등록
                    </button>
                </div>
            </div>

            {/* 검색 및 목록 - Content Area */}
            <div className={`flex-1 overflow-auto ${!hideHeader ? 'p-6 pb-80' : 'pb-80'}`}>
                <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
                    <div className="p-4 border-b border-gray-200 flex items-center justify-between gap-3 flex-wrap">
                        <h3 className="text-md font-semibold text-gray-800 flex items-center gap-2">
                            <FontAwesomeIcon icon={faUsers} className="text-blue-600" />
                            등록된 작업자 ({filteredWorkers.length}명)
                        </h3>
                        <div className="flex flex-wrap items-center justify-end gap-3">
                            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={showInactive}
                                    onChange={(e) => setShowInactive(e.target.checked)}
                                    className="rounded text-indigo-600 focus:ring-indigo-500"
                                />
                                퇴사자 포함
                            </label>
                            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer bg-white px-2 py-1 rounded border border-gray-200 hover:bg-gray-50">
                                <input
                                    type="checkbox"
                                    checked={isStickyHeader}
                                    onChange={(e) => setIsStickyHeader(e.target.checked)}
                                    className="rounded text-indigo-600 focus:ring-indigo-500"
                                />
                                목록 고정
                            </label>
                            <div className="flex items-center gap-2">
                                <FontAwesomeIcon icon={faSearch} className="text-gray-400" />
                                <input
                                    type="text"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    placeholder="이름, 주민번호, 연락처, 회사, 계좌 검색"
                                    className="px-3 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500 focus:border-blue-500 w-64"
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-sm text-gray-600 whitespace-nowrap">팀</span>
                                <div className="w-56 min-w-[14rem]">
                                    <SingleSelectPopover
                                        options={teamFilterOptions}
                                        selectedId={selectedTeamId}
                                        onSelect={(id) => setSelectedTeamId(id)}
                                        placeholder="전체 팀"
                                    />
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-sm text-gray-600 whitespace-nowrap">소속회사</span>
                                <div className="w-60 min-w-[15rem]">
                                    <SingleSelectPopover
                                        options={companyFilterOptions}
                                        selectedId={selectedCompanyFilterId}
                                        onSelect={(id) => setSelectedCompanyFilterId(id)}
                                        placeholder="전체 소속회사"
                                    />
                                </div>
                            </div>
                            {(selectedTeamId || selectedCompanyFilterId) && (
                                <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-slate-500">
                                    {selectedTeamId && (
                                        <span className="whitespace-nowrap">
                                            조회 팀: {teamFilterOptions.find((option) => option.id === selectedTeamId)?.name ?? selectedTeamName}
                                        </span>
                                    )}
                                    {selectedCompanyFilterId && (
                                        <span className="whitespace-nowrap">
                                            소속회사: {selectedCompanyFilterName}
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                        <div
                            className="flex flex-wrap items-center gap-2"
                            role="group"
                            aria-label="작업자 소속 구분"
                        >
                            <span className="mr-1 text-sm font-semibold text-slate-700">소속 구분</span>
                            {affiliationOptions.map((option) => {
                                const isSelected = affiliationFilter === option.id;
                                return (
                                    <button
                                        key={option.id}
                                        type="button"
                                        aria-pressed={isSelected}
                                        title={option.description}
                                        onClick={() => setAffiliationFilter(option.id)}
                                        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
                                            isSelected
                                                ? option.activeClassName
                                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-100'
                                        }`}
                                    >
                                        <span>{option.label}</span>
                                        <span className={`rounded-full px-1.5 py-0.5 text-xs ${
                                            isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                                        }`}>
                                            {affiliationCounts[option.id]}명
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        <p className="mt-2 text-xs text-slate-500">
                            {affiliationOptions.find((option) => option.id === affiliationFilter)?.description}
                        </p>
                    </div>

                    <div className={`worker-database-scroll overflow-auto ${isStickyHeader ? 'h-[calc(100vh-250px)] border-b border-gray-200' : 'pb-80'}`}>
                        <table className="worker-database-list w-full text-sm" aria-label="작업자 목록">
                            <thead className={`worker-database-head ${isStickyHeader ? 'sticky top-0 z-10' : ''}`}>
                                <tr>
                                    <th id={`${tableId}-selection`} className="worker-database-select">
                                        <button onClick={toggleSelectAll} aria-label="작업자 전체 선택" aria-pressed={selectedWorkerIds.length === filteredWorkers.length && filteredWorkers.length > 0} className="text-gray-500 hover:text-indigo-600">
                                            <FontAwesomeIcon icon={selectedWorkerIds.length === filteredWorkers.length && filteredWorkers.length > 0 ? faCheckSquare : faSquare} />
                                        </button>
                                    </th>
                                    {effectiveVisibleColumnKeys.map((key) => {
                                        const col = WORKER_COLUMNS.find(c => c.key === key);
                                        if (!col) return null;
                                        return (
                                            <th key={col.key} id={`${tableId}-${col.key}`} className="sr-only" scope="col">
                                                {col.label}
                                            </th>
                                        );
                                    })}
                                    <th className="worker-database-heading" aria-hidden="true">
                                        <span>작업자 정보</span>
                                        <span className="worker-database-heading-hint">인적·근무 정보 / 주소·계좌 정보</span>
                                    </th>
                                    <th id={`${tableId}-actions`} className="worker-database-actions-heading">관리</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {loading ? (
                                    <tr>
                                        <td colSpan={tableColSpan} className="px-4 py-8 text-center text-gray-500">
                                            데이터를 불러오는 중입니다...
                                        </td>
                                    </tr>
                                ) : filteredWorkers.length === 0 ? (
                                    <tr>
                                        <td colSpan={tableColSpan} className="px-4 py-8 text-center text-gray-500">
                                            등록된 작업자가 없습니다.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredWorkers.map((worker) => {
                                        const isInactive = worker.status === '퇴사' || worker.status === 'inactive' || worker.status === '출입금지';
                                        const workerTeam = worker.teamId ? teams.find(t => t.id === worker.teamId) : undefined;
                                        const workerCompany = worker.companyId ? companies.find(c => c.id === worker.companyId) : undefined;
                                        const iconColor = workerTeam?.color || worker.color || '#e5e7eb';
                                        const isHighlighted = worker.id === highlightedId;

                                        return (
                                            <tr
                                                key={worker.id}
                                                className={`worker-database-row border-b transition-colors
                                                    ${isHighlighted ? 'bg-red-50 border border-red-300 ring-1 ring-red-300 z-10 relative' :
                                                        selectedWorkerIds.includes(worker.id!) ? 'bg-indigo-50' :
                                                            'hover:bg-gray-50'} 
                                                    ${isInactive && !isHighlighted ? 'bg-slate-50 text-slate-400' : ''}
                                                `}
                                                ref={isHighlighted
                                                    ? (el) => {
                                                        if (!el) return;
                                                        // Reset scroll flag when highlighted target changes
                                                        const currentId = highlightedId || null;
                                                        if (lastHighlightIdRef.current !== currentId) {
                                                            lastHighlightIdRef.current = currentId;
                                                            highlightScrolledRef.current = false;
                                                        }
                                                        // Scroll only once per highlightedId
                                                        if (!highlightScrolledRef.current) {
                                                            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                                            highlightScrolledRef.current = true;
                                                        }
                                                    }
                                                    : null}
                                            >
                                                <td headers={`${tableId}-selection`} className="worker-database-select">
                                                    <button onClick={() => toggleSelectWorker(worker.id!)} aria-label={`${worker.name} 선택`} aria-pressed={selectedWorkerIds.includes(worker.id!)} className={`${selectedWorkerIds.includes(worker.id!) ? 'text-indigo-600' : 'text-gray-400'} hover:text-indigo-600`}>
                                                        <FontAwesomeIcon icon={selectedWorkerIds.includes(worker.id!) ? faCheckSquare : faSquare} />
                                                    </button>
                                                </td>
                                                {workerRowColumns.flat().map((key) => {
                                                    const cell = (() => {
                                                    switch (key) {
                                                        case WORKER_LABOR_PAY_TYPE_COLUMN_KEY: {
                                                            const currentPayType = getWorkerLaborStatementPayType(worker);
                                                            const workerId = String(worker.id ?? '').trim();
                                                            return (
                                                                <td key={key} className="px-3 py-3 text-center border border-slate-200">
                                                                    <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                                                                        {WORKER_LABOR_PAY_TYPE_OPTIONS.map((option) => {
                                                                            const selected = currentPayType === option.value;
                                                                            return (
                                                                                <button
                                                                                    key={option.value}
                                                                                    type="button"
                                                                                    aria-pressed={selected}
                                                                                    disabled={!workerId}
                                                                                    onClick={() => handleWorkerLaborStatementPayTypeChange(workerId, option.value)}
                                                                                    className={`h-7 min-w-[42px] rounded-md px-2 text-xs font-black transition ${
                                                                                        selected
                                                                                            ? option.value === 'direct'
                                                                                                ? 'bg-blue-600 text-white shadow-sm'
                                                                                                : 'bg-amber-500 text-white shadow-sm'
                                                                                            : 'text-slate-500 hover:bg-white'
                                                                                    } disabled:cursor-not-allowed disabled:opacity-50`}
                                                                                >
                                                                                    {option.label}
                                                                                </button>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </td>
                                                            );
                                                        }
                                                        case 'name':
                                                            return (
                                                                <td key={key} className="px-4 py-3 font-medium text-gray-900 border border-slate-200">
                                                                    {isEditMode ? (
                                                                        <div className="flex items-center gap-2">
                                                                            <span
                                                                                className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded border border-slate-300"
                                                                                style={{ backgroundColor: iconColor }}
                                                                                title="소속팀 색상"
                                                                            >
                                                                                <FontAwesomeIcon icon={faUsers} className="text-white text-xs" />
                                                                            </span>
                                                                            <input
                                                                                type="text"
                                                                                value={worker.name}
                                                                                onChange={(e) => handleWorkerChange(worker.id!, 'name', e.target.value)}
                                                                                onBlur={(e) => handleWorkerBlur(worker.id!, 'name', e.target.value)}
                                                                                className="w-full border rounded px-2 py-1 text-sm"
                                                                            />
                                                                        </div>
                                                                    ) : (
                                                                        <div className="flex items-center gap-2">
                                                                            <span
                                                                                className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-slate-200 flex-shrink-0"
                                                                                style={{ backgroundColor: iconColor }}
                                                                            >
                                                                                <FontAwesomeIcon icon={faUser} className="text-white text-xs" />
                                                                            </span>
                                                                            <span>{worker.name}</span>
                                                                            {worker.fileNameSaved && (
                                                                                <button
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        handleDownloadIdCard(worker);
                                                                                    }}
                                                                                    className="text-slate-400 hover:text-indigo-600 transition-colors ml-1"
                                                                                    title="신분증 다운로드"
                                                                                >
                                                                                    <FontAwesomeIcon icon={faIdCard} size="sm" />
                                                                                </button>
                                                                            )}
                                                                            {isInactive && <span className="px-1.5 py-0.5 rounded text-[10px] bg-gray-200 text-gray-500">퇴사</span>}
                                                                        </div>
                                                                    )}
                                                                </td>
                                                            );
                                                        case 'idNumber':
                                                            return (
                                                                <td key={key} className="px-4 py-3 text-gray-600 border border-slate-200">
                                                                    {isEditMode ? (
                                                                        <input
                                                                            type="text"
                                                                            value={worker.idNumber}
                                                                            onChange={(e) => handleWorkerChange(worker.id!, 'idNumber', e.target.value)}
                                                                            onBlur={(e) => handleWorkerBlur(worker.id!, 'idNumber', e.target.value)}
                                                                            className="w-full border rounded px-2 py-1 text-sm"
                                                                        />
                                                                    ) : worker.idNumber}
                                                                </td>
                                                            );
                                                        case 'contact':
                                                            return (
                                                                <td key={key} className="px-4 py-3 text-gray-600 border border-slate-200">
                                                                    <InputPopover
                                                                        value={worker.contact || ''}
                                                                        type="tel"
                                                                        placeholder="연락처"
                                                                        onChange={(val) => {
                                                                            handleWorkerChange(worker.id!, 'contact', String(val));
                                                                            handleWorkerBlur(worker.id!, 'contact', String(val));
                                                                        }}
                                                                        minimal={!isEditMode}
                                                                        formatDisplay={(val) => val || '-'}
                                                                    />
                                                                </td>
                                                            );
                                                        case 'address':
                                                            return (
                                                                <td key={key} className="px-4 py-3 text-gray-600 border border-slate-200">
                                                                    <InputPopover
                                                                        value={worker.address || ''}
                                                                        placeholder="주소"
                                                                        onChange={(val) => {
                                                                            handleWorkerChange(worker.id!, 'address', String(val));
                                                                            handleWorkerBlur(worker.id!, 'address', String(val));
                                                                        }}
                                                                        minimal={!isEditMode}
                                                                        formatDisplay={(val) => <span>{val || '-'}</span>}
                                                                    />
                                                                </td>
                                                            );
                                                        case 'role': {
                                                            const workerPosition = positions.find(p => p.name === worker.role);
                                                            const posColor = workerPosition?.color || 'gray';
                                                            const colorClass = {
                                                                red: 'bg-red-500',
                                                                orange: 'bg-orange-500',
                                                                yellow: 'bg-yellow-500',
                                                                green: 'bg-emerald-500',
                                                                blue: 'bg-blue-500',
                                                                indigo: 'bg-indigo-500',
                                                                purple: 'bg-purple-500',
                                                                pink: 'bg-pink-500',
                                                                gray: 'bg-slate-500',
                                                                slate: 'bg-slate-500',
                                                                black: 'bg-slate-900',
                                                            }[posColor] || 'bg-slate-500';

                                                            return (
                                                                <td key={key} className="px-4 py-3 text-gray-600 border border-slate-200">
                                                                    <div className="w-full">
                                                                        <SingleSelectPopover
                                                                            options={positions.map(p => ({
                                                                                id: p.name,
                                                                                name: p.name,
                                                                                icon: <FontAwesomeIcon icon={resolveIcon(p.icon, faUser)} />
                                                                            }))}
                                                                            selectedId={worker.role || '일반'}
                                                                            onSelect={(val) => {
                                                                                handleWorkerChange(worker.id!, 'role', val);
                                                                                handleWorkerBlur(worker.id!, 'role', val);
                                                                            }}
                                                                            placeholder="직책 선택"
                                                                            minimal={!isEditMode}
                                                                            renderSelected={(opt) => (
                                                                                <div className="flex items-center gap-2">
                                                                                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-md ${colorClass}`}>
                                                                                        {opt.icon && <span className="text-white text-xs">{opt.icon}</span>}
                                                                                    </span>
                                                                                    <span>{opt.name}</span>
                                                                                </div>
                                                                            )}
                                                                        />
                                                                    </div>
                                                                </td>
                                                            );
                                                        }
                                                        case 'salaryModel': {
                                                            const companyType = workerCompany?.type;
                                                            const isPartner = companyType === '협력사';
                                                            const currentValue = isPartner ? '지원팀' : (worker.salaryModel || '일급제');

                                                            return (
                                                                <td key={key} className="px-4 py-3 border border-slate-200">
                                                                    <SingleSelectPopover
                                                                        options={isPartner
                                                                            ? [{ id: '지원팀', name: '지원팀' }]
                                                                            : [
                                                                                { id: '일급제', name: '일급제' },
                                                                                { id: '주급제', name: '주급제' },
                                                                                { id: '월급제', name: '월급제' },
                                                                                { id: '지원팀', name: '지원팀' },
                                                                                { id: '용역팀', name: '용역팀' },
                                                                                { id: '가지급', name: '가지급' }
                                                                            ]
                                                                        }
                                                                        selectedId={currentValue}
                                                                        onSelect={(val) => {
                                                                            handleWorkerChange(worker.id!, 'salaryModel', val);
                                                                            handleWorkerBlur(worker.id!, 'salaryModel', val);
                                                                        }}
                                                                        disabled={isPartner}
                                                                        minimal={!isEditMode}
                                                                        renderSelected={(opt) => (
                                                                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${opt.id === '일급제' ? 'bg-yellow-100 text-yellow-700' :
                                                                                opt.id === '월급제' ? 'bg-green-100 text-green-700' :
                                                                                    opt.id === '지원팀' ? 'bg-orange-100 text-orange-700' :
                                                                                        opt.id === '용역팀' ? 'bg-gray-100 text-slate-600' :
                                                                                            'bg-gray-100 text-gray-600'
                                                                                }`}>
                                                                                {opt.name}
                                                                            </span>
                                                                        )}
                                                                    />
                                                                </td>
                                                            );
                                                        }
                                                        case 'teamName': {
                                                            return (
                                                                <td key={key} className="px-4 py-3 text-gray-600 border border-slate-200">
                                                                    <SingleSelectPopover
                                                                        options={[
                                                                            { id: '', name: '미배정' },
                                                                            ...teams.map(t => ({
                                                                                id: t.id || '',
                                                                                name: t.name,
                                                                                icon: <FontAwesomeIcon icon={resolveIcon(t.icon, faUsers)} className="text-xs" />,
                                                                                color: t.color || DEFAULT_TEAM_COLOR
                                                                            }))
                                                                        ]}
                                                                        selectedId={worker.teamId || ''}
                                                                        onSelect={(val) => handleWorkerTeamSelect(worker.id!, val)}
                                                                        placeholder="미배정"
                                                                        minimal={!isEditMode}
                                                                        renderSelected={(opt) => {
                                                                            const tColor = teams.find(t => t.id === opt.id)?.color || '#94a3b8';
                                                                            if (!opt.id) return <span>미배정</span>;
                                                                            return (
                                                                                <div className="flex items-center gap-2">
                                                                                    <span
                                                                                        className="inline-flex items-center justify-center w-6 h-6 rounded-md flex-shrink-0"
                                                                                        style={{ backgroundColor: tColor }}
                                                                                    >
                                                                                        <FontAwesomeIcon icon={faUsers} className="text-white text-xs" />
                                                                                    </span>
                                                                                    <span>{opt.name}</span>
                                                                                </div>
                                                                            );
                                                                        }}
                                                                    />
                                                                </td>
                                                            );
                                                        }
                                                        case 'companyName': {
                                                            const resolvedCompany = resolveWorkerCompany(worker);
                                                            const companyNameOptionId = resolvedCompany.id ? '' : getCompanyNameOptionId(resolvedCompany.name);
                                                            const currentCompanyNameOption = companyNameOptionId
                                                                ? { id: companyNameOptionId, name: resolvedCompany.name }
                                                                : null;
                                                            const companySelectOptions = [
                                                                { id: '', name: '미배정' },
                                                                ...(currentCompanyNameOption ? [currentCompanyNameOption] : []),
                                                                ...companies.map(c => ({
                                                                    id: c.id || '',
                                                                    name: c.name,
                                                                    color: c.color
                                                                }))
                                                            ];
                                                            const selectedCompanyId = resolvedCompany.id || companyNameOptionId || '';

                                                            return (
                                                                <td key={key} className="px-4 py-3 text-gray-600 border border-slate-200">
                                                                    <SingleSelectPopover
                                                                        options={companySelectOptions}
                                                                        selectedId={selectedCompanyId}
                                                                        onSelect={(val) => {
                                                                            if (val.startsWith(COMPANY_NAME_FILTER_PREFIX)) {
                                                                                const option = companySelectOptions.find((item) => item.id === val);
                                                                                handleWorkerCompanyNameSelect(worker.id!, option?.name ?? resolvedCompany.name);
                                                                                return;
                                                                            }
                                                                            handleWorkerCompanySelect(worker.id!, val);
                                                                        }}
                                                                        placeholder="미배정"
                                                                        minimal={!isEditMode}
                                                                        renderSelected={(opt) => {
                                                                            const cColor = companies.find(c => c.id === opt.id)?.color || worker.color || '#e5e7eb';
                                                                            if (!opt.id) return <span>미배정</span>;
                                                                            return (
                                                                                <div className="flex items-center gap-2">
                                                                                    <span
                                                                                        className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-slate-200 flex-shrink-0"
                                                                                        style={{ backgroundColor: cColor }}
                                                                                    >
                                                                                        <FontAwesomeIcon icon={faBuilding} className="text-white text-xs" />
                                                                                    </span>
                                                                                    <span>{opt.name}</span>
                                                                                </div>
                                                                            );
                                                                        }}
                                                                    />
                                                                </td>
                                                            );
                                                        }
                                                        case 'status':
                                                            return (
                                                                <td key={key} className="px-4 py-3 border border-slate-200">
                                                                    {isEditMode ? (
                                                                        <select
                                                                            value={getCanonicalStatus(worker.status) === '퇴사' ? '퇴사' : '재직'}
                                                                            onChange={(e) => handleStatusChange(worker.id!, e.target.value)}
                                                                            className="w-full border rounded px-2 py-1 text-sm"
                                                                        >
                                                                            <option value="재직">재직</option>
                                                                            <option value="퇴사">퇴사</option>
                                                                        </select>
                                                                    ) : (
                                                                        (() => {
                                                                            const canonicalStatus = getCanonicalStatus(worker.status);
                                                                            const isWorkerActive = canonicalStatus === '재직';
                                                                            return (
                                                                                <div className="flex items-center gap-2">
                                                                                    <button
                                                                                        onClick={() => handleStatusChange(worker.id!, isWorkerActive ? '퇴사' : '재직')}
                                                                                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${isWorkerActive ? 'bg-green-500' : 'bg-slate-300'}`}
                                                                                    >
                                                                                        <span className="sr-only">상태 변경</span>
                                                                                        <span
                                                                                            className={`${isWorkerActive ? 'translate-x-5' : 'translate-x-1'} inline-block h-3 w-3 transform rounded-full bg-white transition duration-200 ease-in-out`}
                                                                                        />
                                                                                    </button>
                                                                                    <span className="text-xs text-slate-500">{canonicalStatus}</span>
                                                                                </div>
                                                                            );
                                                                        })()
                                                                    )}
                                                                </td>
                                                            );
                                                        case 'totalManDay': {
                                                            const workerId = String(worker.id ?? worker.legacyId ?? '').trim();
                                                            const totalManDay = workerId
                                                                ? (manpowerStats[workerId] ?? Number(worker.totalManDay ?? 0))
                                                                : Number(worker.totalManDay ?? 0);
                                                            return (
                                                                <td key={key} className="px-4 py-3 text-right font-mono border border-slate-200">
                                                                    <span className="font-bold text-blue-600">{Number(totalManDay || 0).toFixed(1)}공수</span>
                                                                </td>
                                                            );
                                                        }
                                                        case 'unitPrice':
                                                            return (
                                                                <td key={key} className="px-4 py-3 text-right font-mono text-gray-600 border border-slate-200">
                                                                    <InputPopover
                                                                        value={worker.unitPrice || 0}
                                                                        type="number"
                                                                        placeholder="0"
                                                                        onChange={(val) => {
                                                                            handleWorkerChange(worker.id!, 'unitPrice', Number(val));
                                                                            handleWorkerBlur(worker.id!, 'unitPrice', Number(val));
                                                                        }}
                                                                        formatDisplay={(val) => val ? Number(val).toLocaleString() : '0'}
                                                                        minimal={!isEditMode}
                                                                    />
                                                                </td>
                                                            );
                                                        case 'bankName':
                                                        case 'accountNumber':
                                                        case 'accountHolder':
                                                        case 'directPayBankName':
                                                        case 'directPayAccountNumber':
                                                        case 'directPayAccountHolder': {
                                                            const directPay = key.startsWith('directPay');
                                                            const accountNumber = key === 'accountNumber' || key === 'directPayAccountNumber';
                                                            const label = WORKER_COLUMNS.find(column => column.key === key)!.label;
                                                            return (
                                                                <td key={key} aria-label={label} className={`px-3 py-3 text-gray-600 border border-slate-200 whitespace-nowrap ${directPay ? 'bg-indigo-50/40' : ''}`}>
                                                                    <div className="flex items-center gap-1">
                                                                        <InputPopover
                                                                            value={worker[key] || ''}
                                                                            placeholder={label}
                                                                            onChange={(val) => {
                                                                                handleWorkerChange(worker.id!, key, String(val));
                                                                                handleWorkerBlur(worker.id!, key, String(val));
                                                                            }}
                                                                            minimal={!isEditMode}
                                                                            formatDisplay={(val) => <span className={`text-xs ${accountNumber ? 'font-mono' : ''}`}>{val || '-'}</span>}
                                                                        />
                                                                        {key === 'accountNumber' && <button
                                                                            type="button"
                                                                            aria-label={`${worker.name} 계좌번호 등록 (사진 분석)`}
                                                                            title="기본 계좌번호 등록 (사진 분석)"
                                                                            onClick={() => openBankBookModal(worker.id)}
                                                                            disabled={!worker.id || loading}
                                                                            className="shrink-0 rounded p-1 text-orange-600 hover:bg-orange-100 disabled:opacity-50"
                                                                        >
                                                                            <FontAwesomeIcon icon={faImages} />
                                                                        </button>}
                                                                    </div>
                                                                </td>
                                                            );
                                                        }
                                                        case 'signature':
                                                            return (
                                                                <td key={key} className="px-4 py-3 text-center border border-slate-200">
                                                                    {worker.signatureUrl ? (
                                                                        <div className="flex justify-center group relative">
                                                                            <SecureSignature
                                                                                src={worker.signatureUrl}
                                                                                alt="서명"
                                                                                className="h-8 w-auto object-contain cursor-pointer hover:scale-150 transition-transform bg-white border border-slate-200 rounded"
                                                                                onClick={() => openSignatureModal(worker)}
                                                                            />
                                                                            <button
                                                                                onClick={(e) => {
                                                                                    e.stopPropagation();
                                                                                    openSignatureModal(worker);
                                                                                }}
                                                                                className="absolute -top-1 -right-1 bg-slate-800 text-white text-[10px] w-4 h-4 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                                                                            >
                                                                                <FontAwesomeIcon icon={faPenToSquare} />
                                                                            </button>
                                                                        </div>
                                                                    ) : (
                                                                        <button
                                                                            onClick={() => openSignatureModal(worker)}
                                                                            className="px-2 py-1 text-xs border border-dashed border-slate-300 rounded text-slate-400 hover:text-blue-600 hover:border-blue-400 hover:bg-blue-50 transition-colors"
                                                                        >
                                                                            <FontAwesomeIcon icon={faPenToSquare} className="mr-1" />
                                                                            생성
                                                                        </button>
                                                                    )}
                                                                </td>
                                                            );
                                                        case 'bloodType':
                                                            return (
                                                                <td key={key} className="px-4 py-3 text-gray-600 border border-slate-200">
                                                                    <InputPopover
                                                                        value={worker.bloodType || ''}
                                                                        placeholder="혈액형"
                                                                        onChange={(val) => {
                                                                            handleWorkerChange(worker.id!, 'bloodType', String(val));
                                                                            handleWorkerBlur(worker.id!, 'bloodType', String(val));
                                                                        }}
                                                                        minimal={!isEditMode}
                                                                        formatDisplay={(val) => val || '-'}
                                                                    />
                                                                </td>
                                                            );
                                                        default:
                                                            const value = worker[key as keyof Worker];
                                                            return (
                                                                <td key={key} className="px-4 py-3 text-gray-600 border border-slate-200">
                                                                    {value === undefined || value === null ? '-' : String(value)}
                                                                </td>
                                                            );
                                                    }
                                                    })();
                                                    const layout = workerCellLayout.get(key)!;
                                                    return React.cloneElement(cell, {
                                                        className: `worker-database-cell ${cell.props.className}`,
                                                        headers: `${tableId}-${key}`,
                                                        'data-column': key,
                                                        'data-detail-row': layout.row > 0 || undefined,
                                                        style: { flexBasis: layout.width },
                                                    }, <>
                                                        <span className="worker-database-field-label" aria-hidden="true">
                                                            {WORKER_COLUMNS.find(column => column.key === key)?.label}
                                                        </span>
                                                        <div className="worker-database-field-value">{cell.props.children}</div>
                                                    </>);
                                                })}

                                                <td headers={`${tableId}-actions`} className="worker-database-actions">
                                                    <WorkerAccountSummary worker={worker} disabled={loading}
                                                        onRegister={purpose => setAccountTarget({ worker: { ...worker }, purpose })} />
                                                    <div className="flex items-center justify-center gap-2">
                                                        {worker.fileNameSaved ? (
                                                            <button
                                                                onClick={() => handleDownloadIdCard(worker)}
                                                                className="p-1.5 text-xs font-medium bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors flex items-center gap-1"
                                                                title="신분증 다운로드"
                                                            >
                                                                <FontAwesomeIcon icon={faCheckSquare} />
                                                                <span>신분증</span>
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                aria-label={`${worker.name} 신분증 등록`}
                                                                title="미등록 · 신분증 사진 등록"
                                                                disabled={loading || !worker.id}
                                                                onClick={() => setIdCardTarget(worker)}
                                                                className="p-1.5 text-xs font-medium border border-dashed border-indigo-300 text-indigo-700 rounded hover:bg-indigo-50 disabled:opacity-50 whitespace-nowrap"
                                                            >
                                                                <FontAwesomeIcon icon={faPlus} className="mr-1" />신분증 등록
                                                            </button>
                                                        )}
                                                        {worker.fileNameSaved && <button
                                                            type="button"
                                                            aria-label={`${worker.name} 신분증 교체`}
                                                            title="신분증 사진 교체"
                                                            disabled={loading || !worker.id}
                                                            onClick={() => setIdCardTarget(worker)}
                                                            className="p-1.5 text-xs text-slate-600 rounded hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                                                        >교체</button>}
                                                        <button
                                                            onClick={() => {
                                                                setCurrentWorker(worker);
                                                                setIsModalOpen(true);
                                                            }}
                                                            className="p-1 text-blue-600 hover:bg-blue-100 rounded transition-colors"
                                                            title="수정"
                                                        >
                                                            <FontAwesomeIcon icon={faEdit} />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDelete(worker.id!, worker.name)}
                                                            className="p-1 text-red-600 hover:bg-red-100 rounded transition-colors"
                                                            title="삭제"
                                                        >
                                                            <FontAwesomeIcon icon={faTrash} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div >

            {/* Modals */}
            {idCardTarget && <WorkerIdCardRegistrationModal
                worker={idCardTarget}
                onSaved={storagePath => setWorkers(previous => previous.map(worker => worker.id === idCardTarget.id ? { ...worker, fileNameSaved: storagePath } : worker))}
                onClose={() => setIdCardTarget(null)}
            />}
            {accountTarget && <WorkerAccountRegistrationModal
                worker={accountTarget.worker} purpose={accountTarget.purpose}
                onSaved={updates => setWorkers(previous => previous.map(worker => worker.id === accountTarget.worker.id ? { ...worker, ...updates } : worker))}
                onClose={() => setAccountTarget(null)}
            />}
            {isModalOpen && (
                <WorkerModal
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                    onSave={handleSaveWorker}
                    onComplete={() => currentWorker?.id ? notice.info('작업자 정보를 수정했습니다.') : notice.success('작업자 정보를 저장했습니다.')}
                    onSaved={() => { void fetchWorkers(); }}
                    initialData={currentWorker}
                    teams={teams}
                    companies={companies}
                    positions={positions}
                />
            )}

            <IdCardAnalysisModal
                isOpen={isIdCardAnalysisModalOpen}
                onClose={() => setIsIdCardAnalysisModalOpen(false)}
                onAddWorkers={handleIdCardRegister}
                existingWorkers={workers}
            />

            {isBankBookModalOpen && (
                <BankBookAnalysisModal
                    isOpen={isBankBookModalOpen}
                    onClose={() => setIsBankBookModalOpen(false)}
                    workers={filteredWorkers}
                    initialWorkerId={bankBookWorkerId}
                    onUpdateWorkers={handleBankBookUpdate}
                    onPhotoSaved={(workerId, bankPhotoId) => setWorkers(previous => previous.map(worker => worker.id === workerId ? { ...worker, bankPhotoId } : worker))}
                />
            )}

            {showLinkingModal && (
                <AccountLinkingModal
                    onClose={() => setShowLinkingModal(false)}
                />
            )}

            {signatureTargetWorker && (
                <SignatureGeneratorModal
                    isOpen={isSignatureModalOpen}
                    onClose={() => setIsSignatureModalOpen(false)}
                    workerId={signatureTargetWorker.id}
                    workerName={signatureTargetWorker.name}
                    onSaveComplete={handleSignatureSaveComplete}
                />
            )}

            <BulkProgressModal
                isOpen={isBulkProgressOpen}
                onClose={() => setIsBulkProgressOpen(false)}
                progress={bulkProgress}
                logs={bulkLogs}
            />

            <BulkEditWorkerModal
                isOpen={isBulkEditOpen}
                onClose={() => setIsBulkEditOpen(false)}
                onSave={async (updates) => {
                    await manpowerService.updateWorkersBatch(selectedWorkerIds, updates);
                    await fetchWorkers();
                    setSelectedWorkerIds([]);
                    notice.info('작업자 ' + selectedWorkerIds.length + '명을 수정했습니다.');
                }}
                selectedCount={selectedWorkerIds.length}
                teams={teams}
                sites={sites}
                companies={companies}
                positions={positions}
            />
        </div>
    );
};

export default WorkerDatabase;
