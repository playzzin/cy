import React, { useCallback, useEffect, useState, useMemo } from 'react';
import styled from 'styled-components';
import { manpowerService, Worker } from '../../services/manpowerService';
import { teamService, Team } from '../../services/teamService';
import { companyService } from '../../services/companyService';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCopy, faSearch, faFilter, faPaperPlane, faXmark, faArrowRight, faUsers } from '@fortawesome/free-solid-svg-icons';
import { toast } from '../../utils/swal';
import { saveAs } from 'file-saver';
import { maskedContact, maskedResidentNumber, useWorkerReportPrivacy } from './workerReportPrivacy';
import { WorkerPrivacyControl, useWorkerIdentifierView } from './WorkerPrivacyControl';
import { getTeamScopedRows } from '../../services/teamScopedReadService';
import WorkerSummaryPreview from './WorkerSummaryPreview';
import WorkerIdImageShare from './WorkerIdImageShare';
import WorkerBankPhotoRegistration from './WorkerBankPhotoRegistration';
import { supportTeamDocumentService, type SupportDocumentPerson } from '../../services/supportTeamDocumentService';
import { isDevPreviewFrame } from '../../utils/devPreviewRuntime';
import { getWorkerStatusGroup } from '../../utils/workerStatus';
import './WorkerSummaryPage.css';


const PageContainer = styled.div`
    display: flex;
    height: 100vh;
    background-color: #f8f9fa;
    overflow: hidden;
`;

const Sidebar = styled.div`
    width: 350px;
    background: white;
    border-right: 1px solid #e9ecef;
    display: flex;
    flex-direction: column;
    height: 100%;
    z-index: 10;
    box-shadow: 2px 0 5px rgba(0,0,0,0.05);
`;

const SidebarHeader = styled.div`
    padding: 20px;
    border-bottom: 1px solid #e9ecef;
    background: #fff;
`;

const Title = styled.h2`
    font-size: 18px;
    font-weight: 700;
    color: #343a40;
    margin-bottom: 15px;
    display: flex;
    align-items: center;
    gap: 10px;
`;

const SearchBox = styled.div`
    position: relative;
    margin-bottom: 15px;
    
    input {
        width: 100%;
        padding: 10px 15px 10px 40px;
        border: 1px solid #dee2e6;
        border-radius: 8px;
        font-size: 14px;
        transition: all 0.2s;

        &:focus {
            outline: none;
            border-color: #4dabf7;
            box-shadow: 0 0 0 3px rgba(77, 171, 247, 0.1);
        }
    }

    svg {
        position: absolute;
        left: 14px;
        top: 50%;
        transform: translateY(-50%);
        color: #adb5bd;
    }
`;

const TeamFilterWrapper = styled.div<{ $color: string }>`
    position: relative;

    &::before {
        content: '';
        position: absolute;
        left: 12px;
        top: 50%;
        width: 12px;
        height: 12px;
        border-radius: 999px;
        background: ${props => props.$color};
        border: 1px solid rgba(15, 23, 42, 0.12);
        transform: translateY(-50%);
        z-index: 1;
        pointer-events: none;
    }
`;

const TeamFilter = styled.select`
    width: 100%;
    padding: 10px 10px 10px 34px;
    border: 1px solid #dee2e6;
    border-radius: 8px;
    font-size: 14px;
    color: #495057;
    background-color: white;
    cursor: pointer;

    &:focus {
        outline: none;
        border-color: #4dabf7;
    }
`;

const WorkerList = styled.div`
    flex: 1;
    overflow-y: auto;
    padding: 10px;

    &::-webkit-scrollbar {
        width: 6px;
    }
    &::-webkit-scrollbar-thumb {
        background-color: #dee2e6;
        border-radius: 3px;
    }
`;

const WorkerItem = styled.label<{ $selected: boolean; $teamColor: string; $teamTint: string }>`
    display: flex;
    align-items: center;
    padding: 12px 15px;
    margin-bottom: 8px;
    background: ${props => props.$selected ? props.$teamTint : 'white'};
    border: 1px solid ${props => props.$selected ? props.$teamColor : '#e9ecef'};
    border-left: 5px solid ${props => props.$teamColor};
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.2s;

    &:hover {
        background: ${props => props.$selected ? props.$teamTint : '#f8f9fa'};
        transform: translateY(-1px);
        box-shadow: 0 2px 4px rgba(0,0,0,0.05);
    }
`;

const Checkbox = styled.input.attrs({ type: 'checkbox' })`
    width: 20px;
    height: 20px;
    flex: 0 0 20px;
    margin-right: 12px;
    accent-color: #228be6;
    cursor: pointer;
`;

const WorkerInfo = styled.div`
    display: flex;
    flex-direction: column;
    gap: 2px;
`;

const WorkerName = styled.span`
    font-weight: 600;
    color: #343a40;
    font-size: 15px;
`;

const WorkerDetail = styled.span`
    font-size: 12px;
    color: #868e96;
    display: flex;
    align-items: center;
    gap: 6px;
`;

const TeamColorDot = styled.span<{ $color: string }>`
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: ${props => props.$color};
    border: 1px solid rgba(15, 23, 42, 0.12);
    flex: 0 0 auto;
`;

const MainContent = styled.div`
    flex: 1;
    display: flex;
    flex-direction: column;
    padding: 30px;
    overflow-y: auto;
`;

const SummaryCard = styled.div`
    background: white;
    border-radius: 12px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.05);
    display: flex;
    flex-direction: column;
    height: 100%;
    max-height: 1120px;
    border: 1px solid #e9ecef;
`;

const CardHeader = styled.div`
    padding: 20px 25px;
    border-bottom: 1px solid #e9ecef;
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #fff;
    border-radius: 12px 12px 0 0;
`;

const HeaderTitle = styled.h3`
    font-size: 18px;
    font-weight: 700;
    color: #343a40;
    margin: 0;
    display: flex;
    align-items: center;
    gap: 10px;

    span {
        background: #e7f5ff;
        color: #1c7ed6;
        padding: 4px 10px;
        border-radius: 20px;
        font-size: 13px;
    }
`;

const ActionButtons = styled.div`
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    justify-content: flex-end;
`;

const ActionButton = styled.button`
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    background: #339af0;
    color: white;
    border: none;
    border-radius: 8px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s;
    font-size: 14px;

    &:hover:not(:disabled) {
        background: #228be6;
        transform: translateY(-1px);
        box-shadow: 0 4px 6px rgba(51, 154, 240, 0.2);
    }

    &:active {
        transform: translateY(0);
    }

    &:disabled {
        opacity: 0.65;
        cursor: not-allowed;
        transform: none;
        box-shadow: none;
    }
    
    &.secondary {
        background: #fff;
        color: #339af0;
        border: 1px solid #339af0;
        
        &:hover:not(:disabled) {
            background: #e7f5ff;
        }
    }

    &.kakao {
        background: #fee500;
        color: #191919;

        &:hover:not(:disabled) {
            background: #f7d900;
            box-shadow: 0 4px 6px rgba(254, 229, 0, 0.25);
        }
    }
`;

const LoadingOverlay = styled.div`
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
    font-size: 16px;
    color: #868e96;
    gap: 10px;
`;

const SelectAllBar = styled.div`
    padding: 10px 15px;
    background: #f1f3f5;
    border-bottom: 1px solid #e9ecef;
    display: flex;
    align-items: center;
    font-size: 13px;
    color: #495057;
    cursor: pointer;
    user-select: none;

    &:hover {
        background: #e9ecef;
    }
`;

// Helper to copy HTML to clipboard

const normalizeText = (value?: string | null) => String(value ?? '').trim().toLowerCase();
const DEFAULT_TEAM_COLOR = '#94a3b8';

const normalizeHexColor = (value?: string | null, fallback = DEFAULT_TEAM_COLOR) => {
    const raw = String(value ?? '').trim();
    return /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback;
};

const hexToRgba = (hex: string, alpha: number) => {
    const normalized = normalizeHexColor(hex).replace('#', '');
    const numeric = parseInt(normalized, 16);
    return `rgba(${(numeric >> 16) & 255}, ${(numeric >> 8) & 255}, ${numeric & 255}, ${alpha})`;
};

const isCheongyeonCompanyName = (value?: string | null) => {
    const normalized = normalizeText(value).replace(/\s+/g, '');
    return normalized.includes('청연');
};

const getTeamKey = (team: Team) => String(team.id ?? team.legacyId ?? team.name ?? '').trim();

const workerMatchesTeam = (worker: Worker, team?: Team | null, fallbackTeamId = '') => {
    const workerTeamId = String(worker.teamId ?? '').trim();
    const workerId = String(worker.id ?? '').trim();
    const teamIds = new Set(
        [fallbackTeamId, team?.id, team?.legacyId]
            .map((value) => String(value ?? '').trim())
            .filter((value) => value.length > 0)
    );
    const memberIds = new Set(
        (team?.memberIds ?? [])
            .map((value) => String(value ?? '').trim())
            .filter((value) => value.length > 0)
    );
    const teamName = normalizeText(team?.name);

    return (
        (workerTeamId.length > 0 && teamIds.has(workerTeamId)) ||
        (workerId.length > 0 && memberIds.has(workerId)) ||
        (teamName.length > 0 && normalizeText(worker.teamName) === teamName)
    );
};

const isActiveWorker = (worker: Worker) => {
    return getWorkerStatusGroup(worker) === 'active' && !['deleted', '해체'].includes(normalizeText(worker.status));
};
const isRetiredWorker = (worker: Worker) => getWorkerStatusGroup(worker) === 'retired'
    && !['deleted', '해체'].includes(normalizeText(worker.status));

const DocumentStatus: React.FC<{ document: string; registered: boolean; canView: boolean; unavailableLabel?: string }> = ({ document, registered, canView, unavailableLabel = '조회 대상 아님' }) => {
    const status = !canView ? 'unavailable' : registered ? 'registered' : 'missing';
    const label = !canView ? unavailableLabel : registered ? '등록' : '미등록';
    return (
        <span className={`ws-document-status ws-document-status--${status}`} aria-label={`${document} ${label}`}
            title={`${document} ${label}`}>
            <span className="ws-document-symbol" aria-hidden="true">{!canView ? '−' : registered ? '○' : '×'}</span>
            {label}
        </span>
    );
};

const WorkerSummaryPage: React.FC = () => {
    const privacy = useWorkerReportPrivacy();
    const { restrictedTeam: restricted, showIdentifiers } = privacy;
    const summaryRef = React.useRef<HTMLTableElement>(null);
    const [baseWorkers, setWorkers] = useState<Worker[]>([]);
    const [baseTeams, setTeams] = useState<Team[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);

    const [selectedTeam, setSelectedTeam] = useState<string>('');
    const [searchQuery, setSearchQuery] = useState('');
    const [mobileView, setMobileView] = useState<'select' | 'summary'>('select');
    const [selectedOnly, setSelectedOnly] = useState(false);
    const [includeRetired, setIncludeRetired] = useState(false);
    const [selectedWorkerIds, setSelectedWorkerIds] = useState<Set<string>>(new Set());
    const [isSendingImage, setIsSendingImage] = useState(false);
    const selectionHeadingRef = React.useRef<HTMLHeadingElement>(null);
    const summaryHeadingRef = React.useRef<HTMLHeadingElement>(null);
    const selectAllRef = React.useRef<HTMLInputElement>(null);

    const [documentWorkerIds, setDocumentWorkerIds] = useState<Set<string>>(new Set());
    const [supportDocuments, setSupportDocuments] = useState<SupportDocumentPerson[] | null>(null);
    const [documentLoading, setDocumentLoading] = useState(false);
    const [documentError, setDocumentError] = useState(false);
    const [documentRevision, setDocumentRevision] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        setSupportDocuments(null); setDocumentError(false); setDocumentLoading(restricted);
        if (restricted) void supportTeamDocumentService.list(controller.signal, true).then(people => {
            if (!controller.signal.aborted) setSupportDocuments(people);
        }).catch(() => {
            if (!controller.signal.aborted) setDocumentError(true);
        }).finally(() => { if (!controller.signal.aborted) setDocumentLoading(false); });
        return () => controller.abort();
    }, [restricted, documentRevision]);
    const supportPeople = useMemo(() => restricted ? supportDocuments ?? [] : [], [restricted, supportDocuments]);
    const supportDocumentById = useMemo(() => new Map(supportPeople.map(person => [person.id, person])), [supportPeople]);
    const workers = useMemo(() => {
        if (loadError) return [];
        const merged = new Map(baseWorkers.map(worker => [worker.id, worker]));
        supportPeople.forEach(person => {
            if (!merged.has(person.id)) merged.set(person.id, { id: person.id, name: person.name, teamId: person.teamId,
                teamName: person.teamName, role: person.role, status: person.status, isActive: person.isActive });
        });
        const visible = Array.from(merged.values()).filter(worker => isActiveWorker(worker) || (includeRetired && isRetiredWorker(worker)));
        // Keep the roster and search masked even while selected rows are revealed.
        return showIdentifiers ? visible : visible.map(worker => ({
            ...worker, idNumber: maskedResidentNumber(worker.idNumber), contact: maskedContact(worker.contact),
            address: worker.address ? '숨김' : '', bloodType: undefined,
        }));
    }, [baseWorkers, supportPeople, loadError, includeRetired, showIdentifiers]);
    const teams = useMemo(() => {
        const merged = new Map(baseTeams.map(team => [team.id, team]));
        supportPeople.forEach(person => {
            if (person.teamId && !merged.has(person.teamId)) merged.set(person.teamId, { id: person.teamId, name: person.teamName, type: '미지정' });
        });
        return Array.from(merged.values());
    }, [baseTeams, supportPeople]);
    const readSupportIdentity = useCallback((worker: { id?: string }, name: string, signal: AbortSignal) =>
        supportTeamDocumentService.read(worker.id!, 'identity', name, signal, includeRetired), [includeRetired]);
    const readSupportBank = useCallback((worker: { id?: string }, name: string, signal: AbortSignal) =>
        supportTeamDocumentService.read(worker.id!, 'directPayBank', name, signal, includeRetired), [includeRetired]);
    const unavailableDocumentLabel = documentLoading || (!documentError && supportDocuments === null)
        ? '확인 중' : documentError ? '조회 실패' : '조회 대상 아님';

    useEffect(() => {
        let cancelled = false;
        const loadData = async () => {
            try {
                setLoading(true);
                setLoadError(false);
                setWorkers([]);
                setTeams([]);
                setSelectedWorkerIds(new Set());
                setDocumentWorkerIds(new Set());
                const directory = restricted
                    ? (await getTeamScopedRows<{ workers: Worker[]; teams: Team[]; documentWorkerIds: string[] }>('worker_summary_directory', { includeRetired: true }))?.[0]
                    : null;
                if (restricted && (!directory || !Array.isArray(directory.workers) || !Array.isArray(directory.teams)
                    || !Array.isArray(directory.documentWorkerIds))) throw new Error('작업자 명단 조회 권한을 확인하지 못했습니다.');
                const [allWorkers, allTeams, allCompanies] = await Promise.all([
                    directory ? Promise.resolve(directory.workers) : manpowerService.getWorkers(),
                    directory ? Promise.resolve(directory.teams) : teamService.getTeams(),
                    restricted ? Promise.resolve([]) : companyService.getCompanies()
                ]);
                if (cancelled) return;
                if (!allWorkers || !allTeams) throw new Error('소속 팀 조회 권한을 확인하지 못했습니다.');

                // Keep authorized former workers available for the optional document filter.
                const teamIds = new Set(allTeams.flatMap(team => [team.id, team.legacyId]).filter(Boolean));
                const availableWorkers = allWorkers.filter(worker => (isActiveWorker(worker) || isRetiredWorker(worker))
                    && (!restricted || teamIds.has(worker.teamId)));

                const cheongyeonCompanies = allCompanies.filter((company) => isCheongyeonCompanyName(company.name));
                const cheongyeonCompanyIds = new Set(
                    cheongyeonCompanies
                        .map((company) => String(company.id ?? '').trim())
                        .filter((id) => id.length > 0)
                );
                const cheongyeonCompanyNames = new Set(
                    cheongyeonCompanies
                        .map((company) => normalizeText(company.name))
                        .filter((name) => name.length > 0)
                );
                const allowedTeams = allTeams
                    .filter((team) => {
                        if (restricted) return true;
                        const teamCompanyId = String(team.companyId ?? '').trim();
                        const teamCompanyName = normalizeText(team.companyName);

                        if (teamCompanyId && cheongyeonCompanyIds.has(teamCompanyId)) return true;
                        if (teamCompanyName && cheongyeonCompanyNames.has(teamCompanyName)) return true;
                        return isCheongyeonCompanyName(team.companyName);
                    })
                    .sort((left, right) => String(left.name ?? '').localeCompare(String(right.name ?? ''), 'ko-KR'));

                setWorkers(availableWorkers);
                setDocumentWorkerIds(new Set(directory?.documentWorkerIds ?? availableWorkers.map(worker => worker.id!)));
                setTeams(allowedTeams);
                setSelectedTeam((prev) => {
                    if (!prev) return '';
                    return allowedTeams.some((team) => getTeamKey(team) === prev) ? prev : '';
                });

            } catch (error) {
                if (cancelled) return;
                setLoadError(true);
                console.error("Failed to load data:", error);
                toast.error("데이터를 불러오는데 실패했습니다.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        loadData();
        return () => { cancelled = true; };
    }, [restricted]);

    const teamMemberCounts = useMemo(() => {
        const counts = new Map<string, number>();

        teams.forEach((team) => {
            const key = getTeamKey(team);
            if (!key) return;
            counts.set(key, workers.filter((worker) => workerMatchesTeam(worker, team, key)).length);
        });

        return counts;
    }, [teams, workers]);

    const workerTeamMetaById = useMemo(() => {
        const meta = new Map<string, { name: string; color: string; tint: string }>();

        workers.forEach((worker) => {
            if (!worker.id) return;
            const matchedTeam = teams.find((team) => workerMatchesTeam(worker, team, getTeamKey(team)));
            const color = normalizeHexColor(matchedTeam?.color || worker.color);
            meta.set(worker.id, {
                name: matchedTeam?.name || worker.teamName || '미배정',
                color,
                tint: hexToRgba(color, 0.1)
            });
        });

        return meta;
    }, [teams, workers]);

    const selectedTeamRecord = useMemo(
        () => teams.find((team) => getTeamKey(team) === selectedTeam),
        [teams, selectedTeam]
    );
    const selectedTeamColor = normalizeHexColor(selectedTeamRecord?.color, DEFAULT_TEAM_COLOR);

    // Filter Logic
    const filteredWorkers = useMemo(() => {
        let result = workers;

        if (selectedTeam) {
            result = result.filter(w => workerMatchesTeam(w, selectedTeamRecord, selectedTeam));
        }

        const trimmedQuery = searchQuery.trim();
        if (trimmedQuery) {
            const lowerQuery = trimmedQuery.toLowerCase();
            result = result.filter(w =>
                w.name.toLowerCase().includes(lowerQuery) ||
                (w.idNumber && w.idNumber.includes(trimmedQuery))
            );
        }

        if (selectedOnly) result = result.filter(w => selectedWorkerIds.has(w.id!));
        return result;
    }, [workers, selectedTeam, selectedTeamRecord, searchQuery, selectedOnly, selectedWorkerIds]);

    const selectedWorkers = useMemo(
        () => workers.filter(w => selectedWorkerIds.has(w.id!)),
        [workers, selectedWorkerIds]
    );
    const selection = useMemo(() => new Map(baseWorkers
        .filter(worker => worker.id && selectedWorkerIds.has(worker.id))
        .map(worker => [worker.id!, worker])), [baseWorkers, selectedWorkerIds]);
    const identifiers = useWorkerIdentifierView(privacy, 'summary',
        loading || loadError ? [] : Array.from(selection.keys()),
        JSON.stringify([mobileView, selectedTeam, selectedWorkers.map(worker => worker.id)]), includeRetired);
    const allVerified = selectedWorkers.length === selection.size;
    const includeOriginal = allVerified && identifiers.shareOriginal;
    const displayRows = identifiers.visible ? selectedWorkers.map(worker => {
        const source = selection.get(worker.id!);
        if (!source) return worker;
        const original = identifiers.rows?.get(worker.id!) ?? source;
        return { ...worker, address: source.address, bloodType: source.bloodType,
            idNumber: original.idNumber, contact: original.contact };
    }) : selectedWorkers;
    const selectedDocumentWorkers = useMemo(
        () => selectedWorkers.filter(worker => documentWorkerIds.has(worker.id!) || supportDocumentById.has(worker.id!)),
        [selectedWorkers, documentWorkerIds, supportDocumentById]
    );
    const selectedOwnDocumentWorkers = useMemo(() => selectedWorkers.filter(worker => isActiveWorker(worker) && documentWorkerIds.has(worker.id!)), [selectedWorkers, documentWorkerIds]);
    const needsSupportRead = (restricted && isDevPreviewFrame) || selectedDocumentWorkers.some(worker => isRetiredWorker(worker) || !documentWorkerIds.has(worker.id!));
    const changeIncludeRetired = (checked: boolean) => {
        setIncludeRetired(checked);
        if (!checked) setSelectedWorkerIds(previous => new Set(workers
            .filter(worker => isActiveWorker(worker) && previous.has(worker.id!)).map(worker => worker.id!)));
    };
    const visibleSelectedCount = filteredWorkers.filter(w => selectedWorkerIds.has(w.id!)).length;
    const allVisibleSelected = filteredWorkers.length > 0 && visibleSelectedCount === filteredWorkers.length;

    useEffect(() => {
        if (selectAllRef.current) {
            selectAllRef.current.indeterminate = visibleSelectedCount > 0 && !allVisibleSelected;
        }
    }, [visibleSelectedCount, allVisibleSelected, loading]);

    const changeMobileView = (view: 'select' | 'summary') => {
        setMobileView(view);
        requestAnimationFrame(() => {
            (view === 'select' ? selectionHeadingRef : summaryHeadingRef).current?.focus({ preventScroll: true });
        });
    };

    // Handle Selection
    const toggleSelection = (id: string) => {
        setSelectedWorkerIds(previous => {
            const next = new Set(previous);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const toggleSelectAll = () => {
        const currentIds = filteredWorkers.map(w => w.id!);
        setSelectedWorkerIds(previous => {
            const allSelected = currentIds.every(id => previous.has(id));
            const next = new Set(previous);
            currentIds.forEach(id => allSelected ? next.delete(id) : next.add(id));
            return next;
        });
    };

    const [preview, setPreview] = useState<File | null>(null);
    const capture = React.useRef(0);
    // A selection, account or visibility change invalidates both pending captures and ready files.
    React.useLayoutEffect(() => {
        setPreview(null);
        setIsSendingImage(false);
        return () => { capture.current++; };
    }, [privacy.uid, selectedWorkers, identifiers.rows, includeOriginal, mobileView]);

    const captureSummaryImageBlob = async (request: number): Promise<Blob> => {
        const table = summaryRef.current;
        if (!table) {
            throw new Error('요약 테이블을 찾을 수 없습니다.');
        }

        const captureOptions = {
            useCORS: true,
            backgroundColor: '#ffffff',
            scale: 2,
            windowWidth: 1280,
            onclone: (_document: Document, table: HTMLElement) => {
                // Keep the exported image tabular even when the screen uses mobile cards.
                table.setAttribute('data-export', 'true');
                const shareVisible = includeOriginal && request === capture.current;
                table.querySelectorAll<HTMLElement>('[data-share-value]').forEach(field => {
                    const cell = field.closest('td');
                    // Flatten screen-only badges so html2canvas doesn't clip their text.
                    if (cell) cell.textContent = (shareVisible ? field.textContent : field.dataset.shareValue) || '-';
                });
                table.style.width = '1080px';
                table.style.minWidth = '1080px';
            }
        };
        const { default: html2canvas } = await import('html2canvas');
        if (request !== capture.current) throw new DOMException('Selection changed', 'AbortError');
        const canvas = await html2canvas(table, captureOptions);

        return await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((blob) => {
                if (blob) {
                    resolve(blob);
                    return;
                }
                reject(new Error('이미지 변환 실패'));
            }, 'image/png');
        });
    };

    const writeImageBlobToClipboard = async (blob: Blob) => {
        const item = new ClipboardItem({ 'image/png': blob });
        await navigator.clipboard.write([item]);
    };

    const buildSummaryImageFileName = () => {
        const today = new Date().toISOString().slice(0, 10);
        return `작업자요약_${today}_${selectedWorkerIds.size}명.png`;
    };

    const deliverSummary = async (mobile: boolean) => {
        if (!selectedWorkers.length || isSendingImage || identifiers.loading) return;
        const request = ++capture.current;
        const current = () => request === capture.current;
        setIsSendingImage(true);
        try {
            const blob = await captureSummaryImageBlob(request);
            if (!current()) return;
            if (!mobile) {
                await writeImageBlobToClipboard(blob);
                if (current()) toast.success('이미지가 클립보드에 복사되었습니다.');
                return;
            }
            const file = new File([blob], buildSummaryImageFileName(), { type: 'image/png' });
            if (includeOriginal) {
                // A fresh tap in the preview opens native sharing. Never silently save or copy a private file.
                setPreview(file);
                return;
            }
            if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
                try {
                    await navigator.share({ title: `작업자 요약 ${selectedWorkers.length}명`,
                        text: '작업자 요약 이미지입니다.', files: [file] });
                    if (current()) toast.success('공유창을 열었습니다. 카카오톡을 선택해서 보내세요.');
                    return;
                } catch (error) {
                    if (!current() || (error as DOMException)?.name === 'AbortError') return;
                    saveAs(blob, file.name);
                    toast.info('공유창을 열지 못해 PNG 파일로 저장했습니다. 카카오톡에서 파일을 첨부해 보내세요.');
                    return;
                }
            }
            try {
                await writeImageBlobToClipboard(blob);
                if (current()) toast.info('이미지를 복사했습니다. 카카오톡 채팅방에 붙여넣어 보내세요.');
            } catch {
                if (!current()) return;
                saveAs(blob, file.name);
                toast.info('PNG 파일로 저장했습니다. 카카오톡에서 파일을 첨부해 보내세요.');
            }
        } catch (error) {
            if (current() && (error as DOMException)?.name !== 'AbortError') {
                toast.error(mobile ? '공유 이미지를 만들지 못했습니다.' : '이미지를 복사하지 못했습니다. 모바일 공유를 이용해 주세요.');
            }
        } finally {
            if (current()) setIsSendingImage(false);
        }
    };

    if (loading) return <LoadingOverlay>데이터 로딩 중...</LoadingOverlay>;
    if (loadError) return <p role="alert" className="p-6">작업자 정보를 불러오지 못했습니다. 소속 팀 연결과 조회 권한을 확인한 뒤 새로고침해 주세요.</p>;

    return (
        <PageContainer className="tm-page worker-summary-page" data-mobile-view={mobileView}>
            <div className="ws-mobile-header">
                <span className="ws-eyebrow">인력 관리</span>
                <h1>작업자 요약</h1>
                <p>필요한 작업자를 골라 한 번에 확인하세요.</p>
                <nav className="ws-view-switch" aria-label="작업자 요약 화면">
                    <button type="button" aria-pressed={mobileView === 'select'} onClick={() => changeMobileView('select')}>
                        작업자 선택
                    </button>
                    <button type="button" aria-pressed={mobileView === 'summary'} onClick={() => changeMobileView('summary')}>
                        요약 확인 <span>{selectedWorkerIds.size}</span>
                    </button>
                </nav>
            </div>
            <Sidebar className="ws-sidebar" aria-label="작업자 선택">
                <SidebarHeader>
                    <Title ref={selectionHeadingRef} tabIndex={-1} className="ws-selection-heading">
                        <FontAwesomeIcon icon={faFilter} size="sm" />
                        작업자 선택
                    </Title>
                    <TeamFilterWrapper $color={selectedTeamColor}>
                        <TeamFilter
                            aria-label="소속 팀"
                            value={selectedTeam}
                            onChange={(e) => setSelectedTeam(e.target.value)}
                        >
                            <option value="">전체 팀 보기 ({workers.length}명)</option>
                            {teams.map(team => {
                                const teamKey = getTeamKey(team);
                                const teamColor = normalizeHexColor(team.color);
                                const memberCount = teamMemberCounts.get(teamKey) ?? 0;

                                return (
                                    <option key={teamKey} value={teamKey} style={{ color: teamColor }}>
                                        ● {team.name} ({memberCount}명)
                                    </option>
                                );
                            })}
                        </TeamFilter>
                    </TeamFilterWrapper>
                    <label className="ws-retired-toggle">
                        <input type="checkbox" checked={includeRetired} onChange={event => changeIncludeRetired(event.target.checked)} />
                        퇴사자 포함
                    </label>
                </SidebarHeader>

                <div className="ws-search-area">
                    <SearchBox className="ws-search">
                        <FontAwesomeIcon icon={faSearch} />
                        <input
                            type="search"
                            aria-label="작업자 검색"
                            placeholder={showIdentifiers ? '이름 또는 주민번호 검색' : '이름 또는 생년월일 검색'}
                            autoComplete="off"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                        {searchQuery && (
                            <button type="button" className="ws-search-clear" aria-label="검색어 지우기" onClick={() => setSearchQuery('')}>
                                <FontAwesomeIcon icon={faXmark} />
                            </button>
                        )}
                    </SearchBox>
                </div>

                <SelectAllBar className="ws-selection-tools">
                    <label>
                        <Checkbox ref={selectAllRef} checked={allVisibleSelected} onChange={toggleSelectAll} disabled={filteredWorkers.length === 0} />
                        <span>목록 전체 선택 <b>{filteredWorkers.length}</b></span>
                    </label>
                    <button type="button" aria-pressed={selectedOnly} onClick={() => setSelectedOnly(value => !value)}>
                        선택만 {selectedWorkerIds.size}
                    </button>
                </SelectAllBar>

                <WorkerList className="ws-worker-list">
                    {filteredWorkers.length === 0 ? (
                        <div className="ws-empty">
                            <FontAwesomeIcon icon={faSearch} />
                            <strong>{selectedOnly && selectedWorkerIds.size === 0 ? '선택한 작업자가 없습니다' : '조건에 맞는 작업자가 없습니다'}</strong>
                            <p>팀이나 검색어를 바꿔 다시 찾아보세요.</p>
                            {(searchQuery || selectedTeam || selectedOnly) && (
                                <button type="button" onClick={() => { setSearchQuery(''); setSelectedTeam(''); setSelectedOnly(false); }}>
                                    전체 작업자 보기
                                </button>
                            )}
                        </div>
                    ) : (
                        filteredWorkers.map(worker => {
                            const teamMeta = worker.id ? workerTeamMetaById.get(worker.id) : undefined;
                            const teamColor = teamMeta?.color ?? normalizeHexColor(worker.color);
                            const teamTint = teamMeta?.tint ?? hexToRgba(teamColor, 0.1);
                            const teamName = teamMeta?.name || worker.teamName || '미배정';

                            return (
                                <WorkerItem
                                    key={worker.id}
                                    $selected={selectedWorkerIds.has(worker.id!)}
                                    $teamColor={teamColor}
                                    $teamTint={teamTint}
                                    className="ws-worker-item"
                                >
                                    <Checkbox checked={selectedWorkerIds.has(worker.id!)} onChange={() => toggleSelection(worker.id!)} aria-label={`${worker.name} 선택`} />
                                    <WorkerInfo>
                                        <WorkerName>{worker.name}{isRetiredWorker(worker) && <span className="ws-retired-badge">퇴사</span>}</WorkerName>
                                        <WorkerDetail>
                                            <TeamColorDot $color={teamColor} />
                                            <span>{teamName} | {worker.idNumber ? worker.idNumber.substring(0, 6) : '------'}</span>
                                        </WorkerDetail>
                                    </WorkerInfo>
                                </WorkerItem>
                            );
                        })
                    )}
                </WorkerList>
            </Sidebar>

            <MainContent className="ws-main" aria-label="선택한 작업자 요약">
                <SummaryCard className="ws-summary-card">
                    <CardHeader className="ws-card-header">
                        <HeaderTitle ref={summaryHeadingRef} tabIndex={-1}>
                            작업자 요약
                            <span>{selectedWorkerIds.size}명 선택됨{includeOriginal && ' · 원문 포함'}</span>
                        </HeaderTitle>
                        <ActionButtons className="ws-actions">
                            <WorkerIdImageShare key={restricted ? 'team' : 'office'} workers={selectedDocumentWorkers} disabled={isSendingImage}
                                loadImage={needsSupportRead ? readSupportIdentity : undefined} />
                            <WorkerBankPhotoRegistration key={restricted ? 'team-bank-register' : 'office-bank-register'} workers={selectedOwnDocumentWorkers} disabled={isSendingImage || isDevPreviewFrame}
                                onAccountSaved={restricted ? undefined : (workerId, updates) => setWorkers(previous =>
                                    previous.map(worker => worker.id === workerId ? { ...worker, ...updates } : worker))}
                                onSaved={updates => setWorkers(previous => previous.map(worker => {
                                    const update = updates.find(item => item.workerId === worker.id);
                                    return update ? { ...worker, directPayBankPhotoId: update.directPayBankPhotoId } : worker;
                                }))} />
                            <WorkerIdImageShare key={restricted ? 'team-bank' : 'office-bank'} workers={selectedDocumentWorkers} disabled={isSendingImage} kind="bank"
                                loadImage={needsSupportRead ? readSupportBank : undefined} />
                            <ActionButton onClick={() => void deliverSummary(false)} title="서류 사진 없이 명단만 복사한 뒤 PC 카카오톡에 붙여넣기" className="ws-copy" disabled={!selectedWorkers.length || identifiers.loading || isSendingImage}>
                                <FontAwesomeIcon icon={faCopy} />
                                PC 공유
                            </ActionButton>
                            <ActionButton
                                onClick={() => void deliverSummary(true)}
                                className="kakao"
                                disabled={!selectedWorkers.length || identifiers.loading || isSendingImage}
                                title="모바일 공유창에서 카카오톡 등을 선택해 서류 사진 없이 명단만 보내기"
                            >
                                <FontAwesomeIcon icon={faPaperPlane} />
                                {isSendingImage ? '준비 중' : '모바일 공유'}
                            </ActionButton>
                        </ActionButtons>
                    </CardHeader>
                    <WorkerPrivacyControl state={identifiers} shareFields={allVerified ? '주민번호·연락처·주소·혈액형' : undefined} />
                    {identifiers.visible && (!identifiers.canShareOriginal || !allVerified) && <p className="ws-share-guide">
                        {allVerified ? '원문은 이 화면에서만 보입니다.' : '원문을 확인할 수 없는 인원이 선택돼 있어 명단 공유 시 개인정보를 가립니다.'}
                    </p>}
                    {preview && includeOriginal && <WorkerSummaryPreview file={preview} count={selectedWorkers.length} close={() => setPreview(null)} />}
                    <details className="ws-share-guide">
                        <summary className="cursor-pointer font-semibold">명단·서류 공유 안내</summary>
                        PC·모바일 공유는 명단만 보냅니다. 신분증·직불용 통장사본은 별도 공유 버튼을 이용해 주세요.
                        {restricted && <span> 팀장도 지원 이력과 관계없이 목록의 다른 팀 인원·팀장 서류를 확인하고 공유할 수 있습니다. 사진 등록은 내 팀만 가능합니다.</span>}
                        {restricted && selectedDocumentWorkers.length < selectedWorkers.length && <span> 선택 인원 중 {selectedWorkers.length - selectedDocumentWorkers.length}명은 서류 공유 대상에서 제외됩니다.</span>}
                    </details>
                    {restricted && (documentLoading || documentError) && <div className="ws-share-guide flex flex-wrap items-center gap-2">
                        {documentLoading && <span aria-live="polite">서류 상태 확인 중…</span>}
                        {documentError && <span role="alert">서류 상태를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.
                            <button type="button" onClick={() => setDocumentRevision(value => value + 1)} className="ml-2 underline">서류 다시 확인</button>
                        </span>}
                    </div>}
                    {selectedWorkerIds.size === 0 ? (
                        <div className="ws-empty ws-summary-empty">
                            <FontAwesomeIcon icon={faUsers} />
                            <strong>아직 선택한 작업자가 없습니다</strong>
                            <p>작업자를 선택하면 정보가 여기에 모입니다.</p>
                            <button type="button" className="ws-mobile-only" onClick={() => changeMobileView('select')}>작업자 선택하기</button>
                        </div>
                    ) : (
                        <div className="ws-summary-scroll">
                            <table ref={summaryRef} className="ws-summary-table w-full text-left text-sm border-collapse" aria-label="선택한 작업자 정보">
                                <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-200">
                                    <tr>
                                        <th className="px-4 py-3 font-semibold text-slate-600 w-16 text-center">No</th>
                                        <th className="px-4 py-3 font-semibold text-slate-600 w-24 text-center">이름</th>
                                        <th className="px-2 py-3 font-semibold text-slate-600 w-32 text-center">주민번호</th>
                                        <th className="px-2 py-3 font-semibold text-slate-600 w-32 text-center">연락처</th>
                                        {/* <th className="px-6 py-3 font-semibold text-slate-600">소속팀</th> */}
                                        <th className="px-6 py-3 font-semibold text-slate-600 text-center">주소</th>
                                        <th scope="col" className="ws-document-column px-4 py-3 font-semibold text-slate-600 text-center" data-html2canvas-ignore>신분증</th>
                                        <th scope="col" className="ws-document-column px-4 py-3 font-semibold text-slate-600 text-center" data-html2canvas-ignore>
                                            통장사본<span className="ws-document-subtitle">직불용</span>
                                        </th>
                                        <th className="px-4 py-3 font-semibold text-slate-600 w-20 text-center">혈액형</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 bg-white">
                                    {displayRows
                                        .map((w, index) => (
                                            <tr key={w.id} className="hover:bg-slate-50 transition-colors">
                                                <td className="ws-number px-4 py-3 text-slate-500 text-center align-middle">{index + 1}</td>
                                                <td className="ws-name px-4 py-3 font-medium text-slate-900 text-center align-middle">
                                                    <strong>{w.name.replace(/[0-9]/g, '')}</strong>
                                                    {isRetiredWorker(w) && <span className="ws-retired-badge">퇴사</span>}
                                                    <span className="ws-mobile-team" data-html2canvas-ignore>{workerTeamMetaById.get(w.id!)?.name || '미배정'}</span>
                                                </td>
                                                <td data-label="주민번호" className="px-2 py-3 text-slate-600 text-center text-sm align-middle">
                                                    <span className="ws-field-label" data-html2canvas-ignore>주민번호</span>
                                                    <span data-share-value={selectedWorkers[index].idNumber || '-'}>{w.idNumber || '-'}</span>
                                                </td>
                                                <td data-label="연락처" className="px-2 py-3 text-slate-600 text-center text-sm align-middle">
                                                    <span className="ws-field-label" data-html2canvas-ignore>연락처</span>
                                                    <span data-share-value={selectedWorkers[index].contact || '-'}>{w.contact || '-'}</span>
                                                </td>
                                                {/* <td className="px-6 py-3 text-slate-600 align-middle">
                                                    {w.teamName ? (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                                                            {w.teamName}
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-400">미배정</span>
                                                    )}
                                                </td> */}
                                                <td data-label="주소" className="px-6 py-3 text-slate-600 whitespace-pre-wrap break-words align-middle">
                                                    <span className="ws-field-label" data-html2canvas-ignore>주소</span>
                                                    <span data-share-value={selectedWorkers[index].address || '-'}>{w.address || '-'}</span>
                                                </td>
                                                <td data-label="신분증" className="ws-document-cell px-4 py-3 text-center align-middle" data-html2canvas-ignore>
                                                    <span className="ws-field-label">신분증</span>
                                                    <DocumentStatus document="신분증" registered={documentWorkerIds.has(w.id!) ? !!w.fileNameSaved?.trim() : !!supportDocumentById.get(w.id!)?.hasIdentity}
                                                        canView={documentWorkerIds.has(w.id!) || supportDocumentById.has(w.id!)} unavailableLabel={unavailableDocumentLabel} />
                                                </td>
                                                <td data-label="통장사본" className="ws-document-cell px-4 py-3 text-center align-middle" data-html2canvas-ignore>
                                                    <span className="ws-field-label">통장사본<span className="ws-document-subtitle">직불용</span></span>
                                                    <DocumentStatus document="직불용 통장사본" registered={documentWorkerIds.has(w.id!) ? !!w.directPayBankPhotoId?.trim() : !!supportDocumentById.get(w.id!)?.hasDirectPayBank}
                                                        canView={documentWorkerIds.has(w.id!) || supportDocumentById.has(w.id!)} unavailableLabel={unavailableDocumentLabel} />
                                                </td>
                                                <td data-label="혈액형" className="px-4 py-3 text-slate-600 text-center align-middle">
                                                    <span className="ws-field-label" data-html2canvas-ignore>혈액형</span>
                                                    {w.bloodType ? (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-50 text-red-700 border border-red-100">
                                                            <span data-share-value={selectedWorkers[index].bloodType ? `${selectedWorkers[index].bloodType}형` : '-'}>{w.bloodType}형</span>
                                                        </span>
                                                    ) : '-'}
                                                </td>
                                                <td className="ws-remove-cell" data-html2canvas-ignore>
                                                    <button type="button" aria-label={`${w.name} 선택 해제`} onClick={() => toggleSelection(w.id!)}>
                                                        <FontAwesomeIcon icon={faXmark} />
                                                    </button>
                                                </td>
                                            </tr>

                                        ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </SummaryCard>
            </MainContent>
            <div className="ws-selection-footer">
                <div className="ws-selection-count" role="status" aria-live="polite">
                    <strong>{selectedWorkerIds.size}<span>명 선택</span></strong>
                    <span>{selectedWorkerIds.size > visibleSelectedCount ? `현재 목록 밖 ${selectedWorkerIds.size - visibleSelectedCount}명 포함` : '선택한 작업자를 요약으로 확인'}</span>
                </div>
                {selectedWorkerIds.size > 0 && (
                    <button type="button" className="ws-reset-selection" onClick={() => setSelectedWorkerIds(new Set())}>선택 해제</button>
                )}
                <button type="button" className="ws-next" disabled={mobileView === 'select' && selectedWorkerIds.size === 0}
                    onClick={() => changeMobileView(mobileView === 'select' ? 'summary' : 'select')}>
                    {mobileView === 'select' ? '요약 보기' : '선택 수정'}
                    <FontAwesomeIcon icon={faArrowRight} />
                </button>
            </div>
        </PageContainer >
    );
};

export default WorkerSummaryPage;
