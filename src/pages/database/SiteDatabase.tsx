import { useSiteSelection } from '../../features/ai-workspace/screenSelection';
import { deleteDatabaseRows, saveInline } from './databaseFeedback';
import { notice } from '../../utils/toast';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faSearch, faPenToSquare, faPlus, faTable, faTrash,
    faChevronDown, faChevronRight, faBuilding, faMapMarkerAlt, faTimes, faUsers, faHardHat,
    faBriefcase, faHandshake, faFileInvoiceDollar, faUserTie, faShieldHalved, faExclamationTriangle
} from '@fortawesome/free-solid-svg-icons';
import { siteService, Site } from '../../services/siteService';
import { Team } from '../../services/teamService';
import { Company } from '../../services/companyService';
import { manpowerService, Worker } from '../../services/manpowerService';
import { dailyReportService } from '../../services/dailyReportService';
import { statisticsService } from '../../services/statisticsService';
import SiteForm from '../../components/manpower/SiteForm';
import { Timestamp } from '../../types/timestamp';
import { useColumnSettings } from '../../hooks/useColumnSettings';
import { useMasterData } from '../../contexts/MasterDataContext';
import SingleSelectPopover, { InputPopover } from '../../components/common/SingleSelectPopover';
import { useAuth } from '../../contexts/AuthContext';
import { userService } from '../../services/userService';
import { useNavigate } from 'react-router-dom';
import { DEFAULT_TEAM_COLOR } from '../../constants/solidColorPalette';
import { useDatabaseListLayout, DatabaseListCell, DatabaseListHeading, DatabaseListViewToggle } from './DatabaseListLayout';

const SITE_COLUMNS = [
    { key: 'name', label: '현장명' },
    { key: 'address', label: '주소' },
    { key: 'responsibleTeamName', label: '담당팀' },
    { key: 'siteManagerName', label: '현장책임자' },
    { key: 'clientCompanyName', label: '발주사' },
    { key: 'companyName', label: '시공사' },
    { key: 'partnerName', label: '협력사' },
    { key: 'siteType', label: '현장구분' },
    { key: 'paymentMethod', label: '결제구분' },
    { key: 'status', label: '상태' },
    { key: 'totalManDay', label: '누적공수' }
];

interface SiteDatabaseProps {
    hideHeader?: boolean;
    highlightedId?: string | null;
}

interface SiteHistoryData {
    teams: { id: string; name: string; lastDate: string; totalManDay: number }[];
    workers: { id: string; name: string; role: string; lastDate: string; totalManDay: number }[];
}

const SiteDatabase: React.FC<SiteDatabaseProps> = ({ hideHeader = false, highlightedId }) => {
    // Context & Auth
    const { companies, teams, sites, refreshTeams, refreshSites } = useMasterData();
    const { currentUser } = useAuth();
    const navigate = useNavigate();
    const [workers, setWorkers] = useState<Worker[]>([]);

    // Permission State
    const [isRestricted, setIsRestricted] = useState<boolean | null>(null);
    const [userData, setUserData] = useState<any>(null);

    const companyUuidByAnyId = useMemo(() => {
        const map = new Map<string, string>();
        companies.forEach(c => {
            if (c.id) map.set(String(c.id), String(c.id));
            if (c.legacyId) map.set(String(c.legacyId), String(c.id));
        });
        return map;
    }, [companies]);

    const companiesSortedByName = useMemo(
        () => [...companies].sort((a, b) =>
            String(a.name ?? '').localeCompare(String(b.name ?? ''), 'ko-KR')
        ),
        [companies]
    );

    const teamLookup = useMemo(() => {
        const byAnyId = new Map<string, Team>();
        const byName = new Map<string, Team>();

        teams.forEach((team) => {
            if (team.id) byAnyId.set(String(team.id).trim(), team);
            if (team.legacyId) byAnyId.set(String(team.legacyId).trim(), team);
            if (team.name) byName.set(String(team.name).trim().toLowerCase(), team);
        });

        return { byAnyId, byName };
    }, [teams]);

    const resolveResponsibleTeam = (site: Site): Team | undefined => {
        const rawTeamId = String(site.responsibleTeamId ?? '').trim();
        if (rawTeamId) {
            const byId = teamLookup.byAnyId.get(rawTeamId);
            if (byId) return byId;
        }

        const rawTeamName = String(site.responsibleTeamName ?? '').trim().toLowerCase();
        if (rawTeamName) {
            return teamLookup.byName.get(rawTeamName);
        }

        return undefined;
    };

    const getFilteredTeamsForSite = (site: Site): Team[] => {
        const rawCompanyId = site.companyId ? String(site.companyId).trim() : '';
        const targetCompanyId = rawCompanyId ? (companyUuidByAnyId.get(rawCompanyId) ?? rawCompanyId) : '';
        const currentTeam = resolveResponsibleTeam(site);

        const constructorCompanyIds = new Set(
            companies
                .filter((company) => {
                    const type = String(company.type ?? '').trim();
                    return type === '시공사' || type === '미지정';
                })
                .map((company) => String(company.id ?? '').trim())
                .filter(Boolean)
        );

        const normalizeTeamCompanyId = (team: Team): string => {
            const teamCompanyIdRaw = team.companyId ? String(team.companyId).trim() : '';
            return teamCompanyIdRaw ? (companyUuidByAnyId.get(teamCompanyIdRaw) ?? teamCompanyIdRaw) : '';
        };

        const isExternalTeam = (team: Team): boolean => {
            const teamType = String(team.type ?? '').trim();
            const teamCompanyName = String(team.companyName ?? '').trim();
            return normalizeTeamCompanyId(team).length === 0 && (teamCompanyName === '외부팀' || teamType === '지원팀');
        };

        const constructorTeams = teams.filter((team) => {
            const teamCompanyId = normalizeTeamCompanyId(team);
            if (!teamCompanyId) return false;
            return constructorCompanyIds.has(teamCompanyId);
        });

        const baseTeams = !targetCompanyId
            ? constructorTeams
            : constructorTeams.filter((team) => normalizeTeamCompanyId(team) === targetCompanyId);

        const externalTeams = teams.filter(isExternalTeam);
        const mergedTeams = currentTeam
            ? [currentTeam, ...baseTeams, ...externalTeams]
            : [...baseTeams, ...externalTeams];

        const seen = new Set<string>();
        return mergedTeams.filter((team) => {
            const key = String(team.id || team.legacyId || team.name || '').trim();
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    };

    const getSiteManagerCandidates = (site: Site): Worker[] => {
        const responsibleTeam = resolveResponsibleTeam(site);
        const teamIds = new Set(
            [
                site.responsibleTeamId,
                responsibleTeam?.id,
                responsibleTeam?.legacyId,
            ]
                .map(value => String(value ?? '').trim())
                .filter(Boolean)
        );
        const teamName = String(responsibleTeam?.name ?? site.responsibleTeamName ?? '').trim();
        const roleRank: Record<string, number> = { '팀장': 0, '반장': 1 };

        return workers
            .filter((worker) => {
                const role = String(worker.role ?? '').trim();
                if (role !== '팀장' && role !== '반장') return false;

                const workerTeamId = String(worker.teamId ?? '').trim();
                const workerTeamName = String(worker.teamName ?? '').trim();
                return (workerTeamId && teamIds.has(workerTeamId)) || (!!teamName && workerTeamName === teamName);
            })
            .sort((a, b) => {
                const rankA = roleRank[String(a.role ?? '').trim()] ?? 99;
                const rankB = roleRank[String(b.role ?? '').trim()] ?? 99;
                if (rankA !== rankB) return rankA - rankB;
                return String(a.name ?? '').localeCompare(String(b.name ?? ''), 'ko');
            });
    };

    const getSiteManagerOptions = (site: Site) => {
        const candidates = getSiteManagerCandidates(site);
        const currentManagerId = String(site.siteManagerId ?? '').trim();
        const currentManagerName = String(site.siteManagerName ?? '').trim();
        const currentManager = currentManagerId
            ? workers.find(worker => String(worker.id ?? '') === currentManagerId)
            : undefined;

        const options = candidates.map(worker => ({
            id: String(worker.id ?? ''),
            name: `${worker.name} (${worker.role || '-'})`,
            icon: <FontAwesomeIcon icon={faUserTie} className="text-slate-400" />
        }));

        if (
            currentManagerId
            && !options.some(option => option.id === currentManagerId)
            && (currentManager || currentManagerName)
        ) {
            options.unshift({
                id: currentManagerId,
                name: `${currentManager?.name || currentManagerName} (${currentManager?.role || '기존 책임자'})`,
                icon: <FontAwesomeIcon icon={faUserTie} className="text-amber-500" />
            });
        }

        return options;
    };

    const resolveSiteManagerSelection = (site: Site, selectedId: string): Partial<Site> => {
        const managerId = String(selectedId ?? '').trim();
        if (!managerId) {
            return {
                siteManagerId: '',
                siteManagerName: '',
            };
        }

        const manager = workers.find(worker => String(worker.id ?? '') === managerId);
        const option = getSiteManagerOptions(site).find(item => item.id === managerId);
        const fallbackName = option?.name.replace(/\s*\([^)]*\)\s*$/, '') || '';

        return {
            siteManagerId: managerId,
            siteManagerName: manager?.name || fallbackName,
        };
    };

    const [siteStats, setSiteStats] = useState<{ [id: string]: number }>({});
    const [loading, setLoading] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [showInactive, setShowInactive] = useState(false);
    const [isStickyHeader, setIsStickyHeader] = useState(false);

    // Selection & Edit State
    const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);
    const [isEditMode, setIsEditMode] = useState(false);
    const [showSiteModal, setShowSiteModal] = useState(false);
    const [editingSite, setEditingSite] = useState<Site | null>(null);

    // Accordion State
    const [expandedSiteId, setExpandedSiteId] = useState<string | null>(null);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [siteHistory, setSiteHistory] = useState<SiteHistoryData | null>(null);

    // Highlight scroll control
    const highlightScrolledRef = useRef(false);
    const lastHighlightIdRef = useRef<string | null>(null);

    // Column Settings Hook
    const {
        visibleColumns,
        toggleColumn,
        showColumnSettings,
        setShowColumnSettings
    } = useColumnSettings('site_db_v6', SITE_COLUMNS);
    const listLayout = useDatabaseListLayout(SITE_COLUMNS, visibleColumns,
        ['address', 'clientCompanyName', 'companyName', 'partnerName'],
        { name: 2.4, responsibleTeamName: 1.4, siteManagerName: 1.3, address: 3.2, clientCompanyName: 1.6, companyName: 1.6, partnerName: 1.6 });

    useEffect(() => {
        const checkPermission = async () => {
            if (!currentUser) return;
            try {
                const user = await userService.getUser(currentUser.uid);
                setUserData(user);
                
                // 청연 소속이며 admin/사장이 아닌 경우 제한
                const isCheongyeon = user?.department?.includes('청연');
                const isAdmin = user?.role === 'admin' || user?.role === '사장';
                
                if (isCheongyeon && !isAdmin) {
                    setIsRestricted(true);
                } else {
                    setIsRestricted(false);
                }
            } catch (error) {
                console.error("Error checking permission:", error);
                setIsRestricted(false);
            }
        };
        checkPermission();
    }, [currentUser]);

    const loadStats = async () => {
        setLoading(true);
        try {
            const statsData = await statisticsService.getCumulativeManpower();
            setSiteStats(statsData.siteStats);
        } catch (error) {
            console.error("Failed to load stats:", error);
        } finally {
            setLoading(false);
        }
    };

    // 통계 데이터 로드
    useEffect(() => {
        loadStats();
    }, []);

    useEffect(() => {
        refreshTeams();
    }, [refreshTeams]);

    useEffect(() => {
        let cancelled = false;
        manpowerService.getWorkers()
            .then((rows) => {
                if (!cancelled) setWorkers(rows);
            })
            .catch((error) => {
                console.error('Failed to load workers for site manager column', error);
            });

        return () => {
            cancelled = true;
        };
    }, []);

    // Filter Logic
    const filteredSites = sites.filter(site => {
        // Status Filter
        if (!showInactive && site.status === 'completed') return false;

        // Search Filter
        if (searchTerm) {
            const searchLower = searchTerm.toLowerCase();
            return (
                site.name.toLowerCase().includes(searchLower) ||
                site.address?.toLowerCase().includes(searchLower) ||
                site.companyName?.toLowerCase().includes(searchLower)
            );
        }
        return true;
    });

    useSiteSelection(isRestricted===false?selectedSiteIds:[], filteredSites.map(site => site.id), searchTerm, showInactive);

    if (isRestricted === true) {
        return (
            <div style={{ 
                height: '80vh', 
                display: 'flex', 
                flexDirection: 'column', 
                alignItems: 'center', 
                justifyContent: 'center',
                gap: '20px',
                color: '#64748b'
            }}>
                <div style={{ display: 'flex', position: 'relative' }}>
                    <FontAwesomeIcon icon={faShieldHalved} size="4x" style={{ color: '#cbd5e1' }} />
                    <FontAwesomeIcon icon={faExclamationTriangle} size="2x" style={{ 
                        color: '#ef4444', 
                        position: 'absolute',
                        bottom: '-5px',
                        right: '-5px'
                    }} />
                </div>
                <h2 style={{ color: '#1e293b' }}>접근 권한이 없습니다</h2>
                <p>현장 데이터베이스 관리 권한이 없습니다. 관리자에게 문의하세요.</p>
                <button 
                    onClick={() => navigate('/site/management')}
                    style={{
                        padding: '10px 20px',
                        backgroundColor: '#3b82f6',
                        color: 'white',
                        border: 'none',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        fontWeight: 'bold'
                    }}
                >
                    현장 관리 페이지로 이동
                </button>
            </div>
        );
    }

    if (isRestricted === null) {
        return <div style={{ padding: '20px', textAlign: 'center' }}>권한 확인 중...</div>;
    }




    const renderCellValue = (site: Site, column: any) => {
        const value = site[column.key as keyof Site];

        if (column.key === 'totalManDay' || column.key === 'totalGongsu') {
            // Try matching by ID first, then Name
            const gongsu = siteStats[site.id!] || siteStats[site.name] || 0;
            return (
                <span className="font-bold text-blue-600">
                    {gongsu.toFixed(1)}공수
                </span>
            );
        }

        if (column.key === 'status') {
            return (
                <span className={`px-2 py-0.5 rounded text-xs font-bold ${site.status === 'completed' ? 'bg-slate-100 text-slate-500' : 'bg-green-100 text-green-600'}`}>
                    {site.status === 'completed' ? '종료' : '진행중'}
                </span>
            );
        }

        if (value === undefined || value === null) return '';
        if (typeof value === 'object' && 'toDate' in value) {
            return (value as any).toDate().toLocaleDateString();
        }
        if (typeof value === 'object') return JSON.stringify(value);
        return String(value);
    };

    const toggleSelectAll = () => {
        if (selectedSiteIds.length === sites.length) setSelectedSiteIds([]);
        else setSelectedSiteIds(sites.map(s => s.id!).filter(Boolean));
    };

    const toggleSelect = (id: string) => {
        setSelectedSiteIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
    };

    const handleBulkDelete = async () => {
        if (selectedSiteIds.length === 0) return;
        if (!window.confirm(`${selectedSiteIds.length}개의 현장을 삭제 하시겠습니까?`)) return;

        try {
            setLoading(true);
            const failed = await deleteDatabaseRows('현장', selectedSiteIds, id => siteService.deleteSite(id, 'silent'));
            await refreshSites(); // Context 새로고침
            setSelectedSiteIds(failed);
        } catch (error) {
            console.error("Bulk delete failed:", error);
            notice.error('삭제 후 목록을 다시 불러오지 못했습니다. 새로고침해 주세요.');
        } finally {
            setLoading(false);
        }
    };

    const handleSiteBlur = async (id: string, field: keyof Site, value: string | number, input?: HTMLInputElement) => {
        const before = sites.find(site => site.id === id);
        if (String(before?.[field] ?? '') === String(value)) return;
        const saved = await saveInline(() => siteService.updateSite(id, { [field]: value }, 'silent'), '현장 정보를 저장했습니다.');
        if (!saved && input?.value === value) input.value = String(before?.[field] ?? '');
        await refreshSites();
    };

    const handleSiteSelectChange = async (id: string, updates: Partial<Site>) => {
        const message = 'status' in updates ? '현장 상태를 변경했습니다.'
            : 'responsibleTeamId' in updates ? '현장 담당팀을 변경했습니다.' : '현장 정보를 변경했습니다.';
        await saveInline(() => siteService.updateSite(id, updates, 'silent'), message);
        await refreshSites();
    };

    const handleSiteSave = async () => {
        await refreshSites(); // Context 새로고침
        setShowSiteModal(false);
        setEditingSite(null);
    };



    const toggleExpand = async (siteId: string) => {
        if (expandedSiteId === siteId) {
            setExpandedSiteId(null);
            setSiteHistory(null);
            return;
        }

        setExpandedSiteId(siteId);
        setHistoryLoading(true);
        setSiteHistory(null);

        try {
            const reports = await dailyReportService.getReportsBySite(siteId);

            // Aggregate Data
            const teamMap = new Map<string, { name: string; lastDate: string; totalManDay: number }>();
            const workerMap = new Map<string, { name: string; role: string; lastDate: string; totalManDay: number }>();

            reports.forEach(report => {
                // Team Aggregation
                if (report.teamId) {
                    const existing = teamMap.get(report.teamId);
                    const currentTotal = existing ? existing.totalManDay : 0;
                    const newTotal = currentTotal + (report.totalManDay || 0);

                    if (!existing) {
                        teamMap.set(report.teamId, {
                            name: report.teamName || '',
                            lastDate: report.date,
                            totalManDay: newTotal
                        });
                    } else {
                        teamMap.set(report.teamId, {
                            ...existing,
                            totalManDay: newTotal
                        });
                    }
                }

                // Worker Aggregation
                report.workers.forEach(worker => {
                    const existing = workerMap.get(worker.workerId);
                    const currentTotal = existing ? existing.totalManDay : 0;
                    const newTotal = currentTotal + (worker.manDay || 0);

                    if (!existing) {
                        workerMap.set(worker.workerId, {
                            name: worker.name,
                            role: worker.role || '작업자',
                            lastDate: report.date,
                            totalManDay: newTotal
                        });
                    } else {
                        workerMap.set(worker.workerId, {
                            ...existing,
                            totalManDay: newTotal
                        });
                    }
                });
            });

            const teamsArr = Array.from(teamMap.entries())
                .map(([id, data]) => ({ id, ...data }))
                .filter(t => t.totalManDay > 0);

            const workersArr = Array.from(workerMap.entries())
                .map(([id, data]) => ({ id, ...data }))
                .filter(w => w.totalManDay > 0);

            setSiteHistory({
                teams: teamsArr,
                workers: workersArr
            });

        } catch (error) {
            console.error("Failed to fetch site history:", error);
            notice.error('현장 이력을 불러오지 못했습니다.');
        } finally {
            setHistoryLoading(false);
        }
    };

    return (
        <div className="flex flex-col h-full bg-slate-50">
            {/* Header & Toolbar */}
            <div className={`bg-white border-b border-slate-200 p-4 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 flex-shrink-0 ${!hideHeader ? 'border-t-0' : ''}`}>
                {!hideHeader && (
                    <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 whitespace-nowrap">
                        <FontAwesomeIcon icon={faMapMarkerAlt} className="text-emerald-600" />
                        <span>현장 등록 관리</span>
                    </h2>
                )}

                <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto xl:ml-auto justify-end">
                    <button
                        onClick={handleBulkDelete}
                        disabled={selectedSiteIds.length === 0}
                        className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 whitespace-nowrap ${selectedSiteIds.length > 0 ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-slate-100 text-slate-400 cursor-not-allowed'}`}
                    >
                        <FontAwesomeIcon icon={faTrash} /> <span className="hidden sm:inline">삭제</span>
                    </button>

                    <button onClick={() => setIsEditMode(!isEditMode)} className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 whitespace-nowrap ${isEditMode ? 'bg-indigo-50 text-indigo-600' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                        <FontAwesomeIcon icon={faPenToSquare} /> <span className="hidden sm:inline">{isEditMode ? '수정 종료' : '수정모드'}</span>
                    </button>

                    <div className="relative">
                        <button
                            onClick={() => setShowColumnSettings(!showColumnSettings)}
                            className="px-3 py-2 bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-2 text-sm font-medium whitespace-nowrap"
                        >
                            <FontAwesomeIcon icon={faTable} /> <span className="hidden sm:inline">열 설정</span>
                        </button>
                        {showColumnSettings && (
                            <div className="absolute top-full right-0 mt-2 w-48 bg-white rounded-lg shadow-xl border border-slate-200 z-50 p-2 text-left">
                                <div className="text-xs font-bold text-slate-500 mb-2 px-2">표시할 열 선택</div>
                                <div className="space-y-1">
                                    {SITE_COLUMNS.map(col => (
                                        <label key={col.key} className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 rounded cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={visibleColumns.includes(col.key)}
                                                onChange={() => toggleColumn(col.key)}
                                                className="rounded text-indigo-600 focus:ring-indigo-500"
                                            />
                                            <span className="text-sm text-slate-700">{col.label}</span>
                                        </label>
                                    ))}
                                </div>
                                <div className="fixed inset-0 -z-10" onClick={() => setShowColumnSettings(false)}></div>
                            </div>
                        )}
                    </div>

                    <button data-cy-open="add" onClick={() => setShowSiteModal(true)} className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors flex items-center gap-2 shadow-sm whitespace-nowrap">
                        <FontAwesomeIcon icon={faPlus} /> <span className="hidden sm:inline">현장 등록</span>
                    </button>
                </div>
            </div>

            {/* Table */}
            <div className={`flex-1 overflow-auto ${!hideHeader ? 'p-6 pb-[400px]' : 'pb-[400px]'}`}>
                <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
                    <div className="p-4 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
                        <h3 className="text-md font-semibold text-gray-800 flex items-center gap-2">
                            <FontAwesomeIcon icon={faMapMarkerAlt} className="text-emerald-600" />
                            등록된 현장 ({filteredSites.length}개)
                        </h3>
                        <div className="flex flex-wrap items-center gap-3">
                            <DatabaseListViewToggle layout={listLayout} />
                            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={showInactive}
                                    onChange={(e) => setShowInactive(e.target.checked)}
                                    className="rounded text-indigo-600 focus:ring-indigo-500"
                                />
                                마감현장 포함
                            </label>
                            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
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
                                    placeholder="현장명, 주소, 회사 검색"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="border-none focus:ring-0 text-sm text-gray-600 w-48 placeholder-gray-400"
                                />
                            </div>
                        </div>
                    </div>

                    <div className={`${isStickyHeader ? 'overflow-auto h-[calc(100vh-300px)]' : 'overflow-x-auto'}`}>
                        <table className={`${listLayout.className} w-full divide-y divide-slate-200 text-sm`} data-list="sites" aria-label="현장 목록">
                            <thead className={`bg-slate-900 text-white ${isStickyHeader ? 'sticky top-0 z-10' : ''}`}>
                                <tr>
                                    <th className="database-list-select px-6 py-3 w-10 border border-slate-700">
                                        <input
                                            type="checkbox"
                                            aria-label="현장 전체 선택"
                                            checked={filteredSites.length > 0 && selectedSiteIds.length === filteredSites.length}
                                            onChange={toggleSelectAll}
                                            className="rounded text-indigo-600 focus:ring-indigo-500"
                                        />
                                    </th>
                                    <th className="database-list-expand px-2 py-3 w-8 border border-slate-700"><span className="sr-only">상세 보기</span></th>
                                    <DatabaseListHeading layout={listLayout} title="현장 정보" hint="담당·현장·결제 정보 / 주소·관련 회사" />
                                    {listLayout.columns.map(col => (
                                        <th key={col.key} id={`${listLayout.id}-${col.key}`} data-column={col.key} scope="col" className="px-6 py-3 font-semibold text-left text-white whitespace-nowrap border border-slate-700">
                                            {col.label}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white">
                                {filteredSites.length > 0 ? (
                                    filteredSites.map((site) => {
                                        const isHighlighted = site.id === highlightedId;

                                        const responsibleTeam = resolveResponsibleTeam(site);
                                        const responsibleTeamColor = responsibleTeam?.color || DEFAULT_TEAM_COLOR;

                                        const siteCompany = site.companyId
                                            ? companies.find(c => c.id === site.companyId)
                                            : undefined;
                                        const siteCompanyColor = siteCompany?.color || '#e5e7eb';

                                        return (
                                            <React.Fragment key={site.id || site.name}>
                                                <tr
                                                    data-record="site"
                                                    className={`transition-colors border-b ${isHighlighted
                                                        ? 'bg-red-50 border border-red-300 ring-1 ring-red-300 z-10 relative'
                                                        : expandedSiteId === site.id
                                                            ? 'bg-slate-50'
                                                            : 'bg-white hover:bg-slate-50'
                                                        }`}
                                                >
                                                    <td className="database-list-select px-6 py-4 align-top border border-slate-200">
                                                        <input
                                                            type="checkbox"
                                                            aria-label={`${site.name} 선택`}
                                                            checked={!!site.id && selectedSiteIds.includes(site.id)}
                                                            onChange={() => site.id && toggleSelect(site.id)}
                                                            className="rounded text-indigo-600 focus:ring-indigo-500"
                                                        />
                                                    </td>
                                                    <td
                                                        className="database-list-expand px-2 py-4 text-center align-top"
                                                    >
                                                        {site.id && (
                                                            <button type="button" aria-label={`${site.name} 상세 보기`} aria-expanded={expandedSiteId === site.id} onClick={() => site.id && toggleExpand(site.id)}>
                                                            <FontAwesomeIcon
                                                                icon={expandedSiteId === site.id ? faChevronDown : faChevronRight}
                                                                className="text-slate-400 hover:text-indigo-600 transition-colors"
                                                            />
                                                            </button>
                                                        )}
                                                    </td>
                                                    {listLayout.columns.map(col => (
                                                        <DatabaseListCell key={`${site.id || site.name}-${col.key}`} column={col} layout={listLayout} className="px-6 py-4 align-top border border-slate-200">
                                                            {isEditMode && site.id ? (
                                                                col.key === 'status' ? (
                                                                    <select
                                                                        value={site.status}
                                                                        onChange={(e) => handleSiteSelectChange(site.id!, { status: e.target.value as Site['status'] })}
                                                                        className="border rounded px-2 py-1 w-full text-sm"
                                                                    >
                                                                        <option value="planned">예정</option>
                                                                        <option value="active">진행중</option>
                                                                        <option value="completed">종료</option>
                                                                    </select>
                                                                ) : col.key === 'responsibleTeamName' ? (
                                                                    <SingleSelectPopover
                                                                        options={getFilteredTeamsForSite(site).map(t => ({
                                                                            id: t.id || '',
                                                                            name: t.name,
                                                                            icon: (
                                                                                <span
                                                                                    className="inline-flex items-center justify-center w-4 h-4 rounded-full border border-slate-200 flex-shrink-0"
                                                                                    style={{ backgroundColor: t.color || DEFAULT_TEAM_COLOR }}
                                                                                >
                                                                                    <FontAwesomeIcon icon={faUsers} className="text-white text-[8px]" />
                                                                                </span>
                                                                            )
                                                                        }))}
                                                                        selectedId={site.responsibleTeamId || null}
                                                                        onSelect={(id) => {
                                                                            const team = teams.find(t => t.id === id);
                                                                            handleSiteSelectChange(site.id!, {
                                                                                responsibleTeamId: id,
                                                                                responsibleTeamName: team?.name || '',
                                                                                siteManagerId: '',
                                                                                siteManagerName: '',
                                                                                color: team?.color || ''
                                                                            });
                                                                        }}
                                                                        placeholder="담당팀 선택"
                                                                    />
                                                                ) : col.key === 'siteManagerName' ? (
                                                                    <div className="min-w-[104px]">
                                                                        <SingleSelectPopover
                                                                            options={getSiteManagerOptions(site)}
                                                                            selectedId={site.siteManagerId || null}
                                                                            onSelect={(id) => {
                                                                                handleSiteSelectChange(site.id!, resolveSiteManagerSelection(site, id));
                                                                            }}
                                                                            placeholder={site.responsibleTeamId ? '책임자 선택' : '담당팀 먼저 선택'}
                                                                            disabled={!site.responsibleTeamId && !site.siteManagerId}
                                                                        />
                                                                    </div>
                                                                ) : col.key === 'clientCompanyName' ? (
                                                                    <select
                                                                        value={site.clientCompanyId || ''}
                                                                        onChange={(e) => {
                                                                            const companyId = e.target.value;
                                                                            const company = companies.find(c => c.id === companyId);
                                                                            handleSiteSelectChange(site.id!, {
                                                                                clientCompanyId: companyId || '',
                                                                                clientCompanyName: company?.name || ''
                                                                            });
                                                                        }}
                                                                        className="border rounded px-2 py-1 w-full text-sm"
                                                                    >
                                                                        <option value="">발주사 선택</option>
                                                                        {companiesSortedByName
                                                                            .filter(c => {
                                                                                const type = String(c.type ?? '').trim();
                                                                                const selectedId = String(site.clientCompanyId ?? '').trim();
                                                                                if (selectedId && String(c.id ?? '').trim() === selectedId) return true;
                                                                                return type === '건설사' || type === '미지정';
                                                                            })
                                                                            .map(company => (
                                                                                <option key={company.id} value={company.id}>{company.name}</option>
                                                                            ))}
                                                                    </select>
                                                                ) : col.key === 'companyName' ? (
                                                                    <select
                                                                        value={site.companyId || ''}
                                                                        onChange={(e) => {
                                                                            const companyId = e.target.value;
                                                                            const company = companies.find(c => c.id === companyId);
                                                                            const companyType = String(company?.type ?? '').trim();
                                                                            handleSiteSelectChange(site.id!, {
                                                                                companyId: companyId || '',
                                                                                companyName: company?.name || '',
                                                                                ...(companyType === '미지정'
                                                                                    ? {
                                                                                        clientCompanyId: companyId || '',
                                                                                        clientCompanyName: company?.name || ''
                                                                                    }
                                                                                    : {})
                                                                            });
                                                                        }}
                                                                        className="border rounded px-2 py-1 w-full text-sm"
                                                                    >
                                                                        <option value="">시공사 선택</option>
                                                                        {companiesSortedByName
                                                                            .filter(c => {
                                                                                const type = String(c.type ?? '').trim();
                                                                                return type === '시공사' || type === '미지정';
                                                                            })
                                                                            .map(company => (
                                                                                <option key={company.id} value={company.id}>{company.name}</option>
                                                                            ))}
                                                                    </select>
                                                                ) : col.key === 'partnerName' ? (
                                                                    <select
                                                                        value={site.partnerId || ''}
                                                                        onChange={(e) => {
                                                                            const companyId = e.target.value;
                                                                            const company = companies.find(c => c.id === companyId);
                                                                            handleSiteSelectChange(site.id!, {
                                                                                partnerId: companyId || '',
                                                                                partnerName: company?.name || ''
                                                                            });
                                                                        }}
                                                                        className="border rounded px-2 py-1 w-full text-sm"
                                                                    >
                                                                        <option value="">협력사 선택</option>
                                                                        {companiesSortedByName
                                                                            .filter(c => c.type === '협력사')
                                                                            .map(company => (
                                                                                <option key={company.id} value={company.id}>{company.name}</option>
                                                                            ))}
                                                                    </select>
                                                                ) : col.key === 'name' ? (
                                                                    <div className="flex items-center gap-2">
                                                                        <span
                                                                            className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded border border-slate-300"
                                                                            style={{ backgroundColor: responsibleTeamColor }}
                                                                            title="현장담당팀 색상"
                                                                        >
                                                                            <FontAwesomeIcon icon={faUsers} className="text-white text-xs" />
                                                                        </span>
                                                                        <input
                                                                            type="text"
                                                                            key={site.name}
                                                                            defaultValue={site.name}
                                                                            onBlur={(e) => handleSiteBlur(site.id!, 'name', e.target.value, e.currentTarget)}
                                                                            className="border rounded px-2 py-1 w-full text-sm font-medium"
                                                                        />
                                                                    </div>
                                                                ) : col.key === 'totalGongsu' ? (
                                                                    <span className="font-bold text-blue-600">
                                                                        {(siteStats[site.id!] || siteStats[site.name] || 0).toFixed(1)}공수
                                                                    </span>
                                                                ) : (
                                                                    <input
                                                                        type="text"
                                                                        key={String(site[col.key as keyof Site] || '')}
                                                                        defaultValue={String(site[col.key as keyof Site] || '')}
                                                                        onBlur={(e) => handleSiteBlur(site.id!, col.key as keyof Site, e.target.value, e.currentTarget)}
                                                                        className="border rounded px-2 py-1 w-full text-sm"
                                                                    />
                                                                )
                                                            ) : (
                                                                col.key === 'status' ? (
                                                                    <div className="flex items-center gap-2">
                                                                        <button
                                                                            onClick={() => handleSiteSelectChange(site.id!, { status: site.status === 'active' ? 'completed' : 'active' })}
                                                                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${site.status === 'active' ? 'bg-green-500' : 'bg-slate-300'
                                                                                }`}
                                                                        >
                                                                            <span
                                                                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${site.status === 'active' ? 'translate-x-6' : 'translate-x-1'
                                                                                    }`}
                                                                            />
                                                                        </button>
                                                                        <span className={`text-xs font-bold ${site.status === 'active' ? 'text-green-600' : 'text-slate-500'}`}>
                                                                            {site.status === 'active' ? '진행중' : '종료'}
                                                                        </span>
                                                                    </div>
                                                                ) : col.key === 'name' ? (
                                                                    <div className="flex items-center gap-2">
                                                                        <span
                                                                            className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-slate-200 flex-shrink-0"
                                                                            style={{ backgroundColor: responsibleTeamColor || siteCompanyColor || '#F3F4F6' }}
                                                                        >
                                                                            <FontAwesomeIcon icon={faHardHat} className={`text-xs ${responsibleTeamColor || siteCompanyColor ? 'text-white' : 'text-slate-400'}`} />
                                                                        </span>
                                                                        <span className="font-bold text-slate-800">{site.name}</span>
                                                                    </div>
                                                                ) : col.key === 'responsibleTeamName' ? (
                                                                    <SingleSelectPopover
                                                                        options={getFilteredTeamsForSite(site).map(t => ({
                                                                            id: t.id || '',
                                                                            name: t.name,
                                                                            icon: (
                                                                                <span
                                                                                    className="inline-flex items-center justify-center w-4 h-4 rounded-full border border-slate-200 flex-shrink-0"
                                                                                    style={{ backgroundColor: t.color || DEFAULT_TEAM_COLOR }}
                                                                                >
                                                                                    <FontAwesomeIcon icon={faUsers} className="text-white text-[8px]" />
                                                                                </span>
                                                                            )
                                                                        }))}
                                                                        selectedId={site.responsibleTeamId || null}
                                                                        onSelect={(id) => {
                                                                            const team = teams.find(t => t.id === id);
                                                                            handleSiteSelectChange(site.id!, {
                                                                                responsibleTeamId: id,
                                                                                responsibleTeamName: team?.name || '',
                                                                                siteManagerId: '',
                                                                                siteManagerName: '',
                                                                                color: team?.color || ''
                                                                            });
                                                                        }}
                                                                        placeholder="-"
                                                                        minimal={true}
                                                                        renderSelected={(opt) => {
                                                                            const team = teams.find(t => t.id === opt.id) || resolveResponsibleTeam(site);
                                                                            const color = team?.color || DEFAULT_TEAM_COLOR;
                                                                            return (
                                                                                <div className="flex items-center gap-2">
                                                                                    <span
                                                                                        className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-slate-200 flex-shrink-0"
                                                                                        style={{ backgroundColor: color }}
                                                                                    >
                                                                                        <FontAwesomeIcon icon={faUsers} className="text-white text-xs" />
                                                                                    </span>
                                                                                    <span className="font-semibold text-slate-800">
                                                                                        {opt.name}
                                                                                    </span>
                                                                                </div>
                                                                            );
                                                                        }}
                                                                    />
                                                                ) : col.key === 'siteManagerName' ? (
                                                                    <div className="min-w-[104px]">
                                                                        <SingleSelectPopover
                                                                            options={getSiteManagerOptions(site)}
                                                                            selectedId={site.siteManagerId || null}
                                                                            onSelect={(id) => {
                                                                                handleSiteSelectChange(site.id!, resolveSiteManagerSelection(site, id));
                                                                            }}
                                                                            placeholder={site.responsibleTeamId ? '-' : '담당팀 먼저 선택'}
                                                                            minimal={true}
                                                                            disabled={!site.responsibleTeamId && !site.siteManagerId}
                                                                            renderSelected={(opt) => (
                                                                                <div className="flex items-center gap-2 min-w-0">
                                                                                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-slate-200 bg-slate-50 flex-shrink-0">
                                                                                        <FontAwesomeIcon icon={faUserTie} className="text-slate-500 text-xs" />
                                                                                    </span>
                                                                                    <span className="font-semibold text-slate-800 truncate">
                                                                                        {opt.name.replace(/\s*\([^)]*\)\s*$/, '')}
                                                                                    </span>
                                                                                </div>
                                                                            )}
                                                                        />
                                                                    </div>
                                                                ) : col.key === 'clientCompanyName' ? (
                                                                    <SingleSelectPopover
                                                                        options={companiesSortedByName
                                                                            .filter((company) => {
                                                                                const type = String(company.type ?? '').trim();
                                                                                const selectedId = String(site.clientCompanyId ?? '').trim();
                                                                                if (selectedId && String(company.id ?? '').trim() === selectedId) return true;
                                                                                return type === '건설사' || type === '미지정';
                                                                            })
                                                                            .map((company) => ({
                                                                                id: String(company.id ?? ''),
                                                                                name: company.name,
                                                                                icon: <FontAwesomeIcon icon={faBuilding} className="text-slate-400" />
                                                                            }))}
                                                                        selectedId={site.clientCompanyId || null}
                                                                        onSelect={(id) => {
                                                                            const company = companies.find((c) => c.id === id);
                                                                            handleSiteSelectChange(site.id!, {
                                                                                clientCompanyId: id,
                                                                                clientCompanyName: company?.name || ''
                                                                            });
                                                                        }}
                                                                        placeholder="-"
                                                                        minimal={true}
                                                                    />
                                                                ) : col.key === 'companyName' ? (
                                                                    <SingleSelectPopover
                                                                        options={companiesSortedByName
                                                                            .filter((company) => {
                                                                                const type = String(company.type ?? '').trim();
                                                                                const selectedId = String(site.companyId ?? '').trim();
                                                                                if (selectedId && String(company.id ?? '').trim() === selectedId) return true;
                                                                                return type === '시공사' || type === '미지정';
                                                                            })
                                                                            .map((company) => ({
                                                                                id: String(company.id ?? ''),
                                                                                name: company.name,
                                                                                icon: <FontAwesomeIcon icon={faBuilding} className="text-slate-400" />
                                                                            }))}
                                                                        selectedId={site.companyId || null}
                                                                        onSelect={(id) => {
                                                                            const company = companies.find((c) => c.id === id);
                                                                            const companyType = String(company?.type ?? '').trim();
                                                                            handleSiteSelectChange(site.id!, {
                                                                                companyId: id,
                                                                                companyName: company?.name || '',
                                                                                ...(companyType === '미지정'
                                                                                    ? {
                                                                                        clientCompanyId: id,
                                                                                        clientCompanyName: company?.name || ''
                                                                                    }
                                                                                    : {})
                                                                            });
                                                                        }}
                                                                        placeholder="-"
                                                                        minimal={true}
                                                                    />
                                                                ) : col.key === 'partnerName' ? (
                                                                    <SingleSelectPopover
                                                                        options={companiesSortedByName
                                                                            .filter((company) => {
                                                                                const type = String(company.type ?? '').trim();
                                                                                const selectedId = String(site.partnerId ?? '').trim();
                                                                                if (selectedId && String(company.id ?? '').trim() === selectedId) return true;
                                                                                return type === '협력사';
                                                                            })
                                                                            .map((company) => ({
                                                                                id: String(company.id ?? ''),
                                                                                name: company.name,
                                                                                icon: <FontAwesomeIcon icon={faHandshake} className="text-slate-400" />
                                                                            }))}
                                                                        selectedId={site.partnerId || null}
                                                                        onSelect={(id) => {
                                                                            const company = companies.find((c) => c.id === id);
                                                                            handleSiteSelectChange(site.id!, {
                                                                                partnerId: id,
                                                                                partnerName: company?.name || ''
                                                                            });
                                                                        }}
                                                                        placeholder="-"
                                                                        minimal={true}
                                                                    />
                                                                ) : col.key === 'siteType' ? (
                                                                    <SingleSelectPopover
                                                                        options={[
                                                                            { id: '도급', name: '도급', icon: <FontAwesomeIcon icon={faBriefcase} className="text-slate-400" /> },
                                                                            { id: '직영', name: '직영', icon: <FontAwesomeIcon icon={faBuilding} className="text-slate-400" /> },
                                                                            { id: '지원', name: '지원', icon: <FontAwesomeIcon icon={faHandshake} className="text-slate-400" /> }
                                                                        ]}
                                                                        selectedId={site.siteType || null}
                                                                        onSelect={(id) => handleSiteSelectChange(site.id!, { siteType: id as any })}
                                                                        placeholder="-"
                                                                        minimal={true}
                                                                    />
                                                                ) : col.key === 'paymentMethod' ? (
                                                                    <SingleSelectPopover
                                                                        options={[
                                                                            { id: '계산서', name: '계산서', icon: <FontAwesomeIcon icon={faFileInvoiceDollar} className="text-slate-400" /> },
                                                                            { id: '노무', name: '노무', icon: <FontAwesomeIcon icon={faUserTie} className="text-slate-400" /> }
                                                                        ]}
                                                                        selectedId={site.paymentMethod || null}
                                                                        onSelect={(id) => handleSiteSelectChange(site.id!, { paymentMethod: id as any })}
                                                                        placeholder="-"
                                                                        minimal={true}
                                                                    />
                                                                ) : col.key === 'address' ? (
                                                                    <InputPopover
                                                                        value={site.address || ''}
                                                                        onChange={(val) => handleSiteBlur(site.id!, 'address', val)}
                                                                        placeholder="주소 입력"
                                                                        minimal={true}
                                                                    />
                                                                ) : (
                                                                    renderCellValue(site, col)
                                                                )
                                                            )}
                                                        </DatabaseListCell>
                                                    ))}
                                                </tr>
                                                {/* Accordion Row */}
                                                {expandedSiteId === site.id && (
                                                    <tr className="bg-slate-50 border-b border-slate-200">
                                                        <td colSpan={visibleColumns.length + 2} className="p-4 px-8">
                                                            {historyLoading ? (
                                                                <div className="text-center py-4 text-slate-500">
                                                                    <div className="animate-spin inline-block w-6 h-6 border-[3px] border-current border-t-transparent text-indigo-600 rounded-full" role="status" aria-label="loading"></div>
                                                                    <span className="ml-2">데이터 불러오는 중...</span>
                                                                </div>
                                                            ) : siteHistory ? (
                                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                                                    {/* Entered Teams */}
                                                                    <div className="bg-white rounded-lg border border-slate-200 p-4">
                                                                        <h4 className="text-sm font-bold text-slate-700 mb-3 flex items-center gap-2">
                                                                            <FontAwesomeIcon icon={faUsers} className="text-indigo-500" />
                                                                            <span>들어왔던 팀목록 ({siteHistory.teams.length})</span>
                                                                        </h4>
                                                                        <div className="overflow-x-auto max-h-60 overflow-y-auto">
                                                                            <table className="w-full text-xs text-left">
                                                                                <thead className="bg-slate-100 text-slate-600 sticky top-0">
                                                                                    <tr>
                                                                                        <th className="px-3 py-2 rounded-tl-md">팀명</th>
                                                                                        <th className="px-3 py-2">최근 진입</th>
                                                                                        <th className="px-3 py-2 rounded-tr-md text-right">총 공수</th>
                                                                                    </tr>
                                                                                </thead>
                                                                                <tbody className="divide-y divide-slate-100">
                                                                                    {siteHistory.teams.length > 0 ? (
                                                                                        siteHistory.teams.map(team => (
                                                                                            <tr key={team.id} className="hover:bg-slate-50">
                                                                                                <td className="px-3 py-2 font-medium text-slate-800">{team.name}</td>
                                                                                                <td className="px-3 py-2 text-slate-500">{team.lastDate}</td>
                                                                                                <td className="px-3 py-2 text-right font-medium text-indigo-600">{team.totalManDay.toFixed(1)}</td>
                                                                                            </tr>
                                                                                        ))
                                                                                    ) : (
                                                                                        <tr><td colSpan={3} className="px-3 py-4 text-center text-slate-400">데이터 없음</td></tr>
                                                                                    )}
                                                                                </tbody>
                                                                            </table>
                                                                        </div>
                                                                    </div>

                                                                    {/* Entered Workers */}
                                                                    <div className="bg-white rounded-lg border border-slate-200 p-4">
                                                                        <h4 className="text-sm font-bold text-slate-700 mb-3 flex items-center gap-2">
                                                                            <FontAwesomeIcon icon={faUsers} className="text-emerald-500" />
                                                                            <span>들어왔던 인원들 ({siteHistory.workers.length})</span>
                                                                        </h4>
                                                                        <div className="overflow-x-auto max-h-60 overflow-y-auto">
                                                                            <table className="w-full text-xs text-left">
                                                                                <thead className="bg-slate-100 text-slate-600 sticky top-0">
                                                                                    <tr>
                                                                                        <th className="px-3 py-2 rounded-tl-md">이름</th>
                                                                                        <th className="px-3 py-2">직종</th>
                                                                                        <th className="px-3 py-2">최근 진입</th>
                                                                                        <th className="px-3 py-2 rounded-tr-md text-right">총 공수</th>
                                                                                    </tr>
                                                                                </thead>
                                                                                <tbody className="divide-y divide-slate-100">
                                                                                    {siteHistory.workers.length > 0 ? (
                                                                                        siteHistory.workers.map(worker => (
                                                                                            <tr key={worker.id} className="hover:bg-slate-50">
                                                                                                <td className="px-3 py-2 font-medium text-slate-800">{worker.name}</td>
                                                                                                <td className="px-3 py-2 text-slate-500">{worker.role}</td>
                                                                                                <td className="px-3 py-2 text-slate-500">{worker.lastDate}</td>
                                                                                                <td className="px-3 py-2 text-right font-medium text-emerald-600">{worker.totalManDay.toFixed(1)}</td>
                                                                                            </tr>
                                                                                        ))
                                                                                    ) : (
                                                                                        <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">데이터 없음</td></tr>
                                                                                    )}
                                                                                </tbody>
                                                                            </table>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <div className="text-center text-slate-400 py-4">데이터를 불러올 수 없습니다.</div>
                                                            )}
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        );
                                    })
                                ) : (
                                    <tr>
                                        <td colSpan={visibleColumns.length + 2} className="px-6 py-12 text-center text-slate-500">
                                            <div className="flex flex-col items-center gap-2">
                                                <FontAwesomeIcon icon={faBuilding} className="text-4xl text-slate-300 mb-2" />
                                                <p>{searchTerm ? '검색 결과가 없습니다.' : '등록된 현장이 없습니다.'}</p>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* Modals */}
            {showSiteModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm">
                    <div className="bg-white p-6 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
                        <div className="flex justify-between items-center mb-6">
                            <h2 className="text-xl font-bold text-slate-800">현장 등록</h2>
                            <button onClick={() => setShowSiteModal(false)} className="text-slate-400 hover:text-slate-600 transition-colors">
                                <FontAwesomeIcon icon={faTimes} className="text-lg" />
                            </button>
                        </div>
                        <SiteForm
                            initialData={editingSite || undefined}
                            teams={teams}
                            companies={companies}
                            onSave={handleSiteSave}
                            onCancel={() => setShowSiteModal(false)}
                        />
                    </div>
                </div>
            )}
        </div>
    );
};

export default SiteDatabase;
