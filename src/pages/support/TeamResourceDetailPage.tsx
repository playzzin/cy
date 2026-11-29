import { TeamPageActions, TeamMobileDisclosure, TeamMobileSummary, useTeamMobile } from '../../components/team-mobile/TeamMobileUI';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Banknote,
    BedDouble,
    Building2,
    CalendarDays,
    CarFront,
    ChevronDown,
    CreditCard,
    Download,
    FileText,
    ListFilter,
    Printer,
    ReceiptText,
    RefreshCw,
    Search,
    WalletCards,
} from 'lucide-react';

import { accommodationService } from '../../services/accommodationService';
import { getVehicleMonthlyFee } from '../../utils/vehicleMonthlyFee';
import MonthNavigator from '../../components/common/MonthNavigator';
import CardStatementFilesDialog from '../../components/card/CardStatementFilesDialog';
import TeamCardStatementDetails, { type CardUsageDateRange } from '../../components/card/TeamCardStatementDetails';
import { CardStatementThumbnail } from '../../components/common/OriginalDocumentThumbnail';
import { getCardStatementFileName } from '../../services/cardStatementAttachmentService';
import VehicleFinePhotos from '../../components/vehicle/VehicleFinePhotos';
import { useMobileDetailNavigation } from '../../hooks/useMobileScroll';
import { cardService } from '../../services/cardService';
import { vehicleService } from '../../services/vehicleService';
import type { Accommodation } from '../../types/accommodation';
import type { AccommodationAssignment } from '../../types/accommodationAssignment';
import type { AccommodationBillingDocument } from '../../types/accommodationBilling';
import { getAccommodationExpenseBucket } from '../../utils/accommodationExpenseClassification';
import type { Card, CardAssignmentRecord, CardTransaction } from '../../types/card';
import { dedupeStatementPaths } from '../../utils/cardStatementDeduplication';
import type { CardBillingDocument } from '../../types/cardBilling';
import type { TeamExpenseClaim } from '../../types/teamExpenseLedger';
import type { Vehicle, VehicleAssignmentRecord, VehicleExpenseRecord } from '../../types/vehicle';
import type { VehicleBillingDocument } from '../../types/vehicleBilling';
import { getVehicleBillingFineExpenses } from '../../utils/vehicleBillingFineAttachments';
import { manpowerService, type Worker } from '../../services/manpowerService';
import type { Team } from '../../services/teamService';
import {
    useWorkerAccessScope,
    workerAccessCanViewWholeTeam,
    workerAccessMatchesTeam,
    workerAccessMatchesWorkerRef,
} from '../../hooks/useWorkerAccessScope';
import { toast } from '../../utils/swal';
import {
    type BillingScope,
    type LedgerSummary,
    getBillingStatusLabel,
    getCategoryLabel,
    getEffectiveClaimType,
    getStatusLabel,
    getSummaryTotal,
    summarizeVehicleBillingCosts,
    useExpenseLedgerData,
} from './hooks/useExpenseLedgerData';
import '../manpower/TeamWorkerDetailPage.css';
import './TeamResourceDetailPage.css';

type DetailView = 'summary' | 'accommodation' | 'vehicle' | 'card' | 'expense';
type MobileView = 'list' | 'detail';
type ResourceStatusFilter = 'all' | 'assigned' | 'billed';

interface TeamResourceRow {
    team: Team;
    teamId: string;
    teamName: string;
    color: string;
    summary: LedgerSummary;
    accommodationCount: number;
    vehicleCount: number;
    cardCount: number;
    expenseCount: number;
    totalAmount: number;
}

interface ResourceCostLine {
    id: string;
    source: '숙소' | '차량' | '카드' | '경비';
    date?: string;
    resourceName: string;
    detail: string;
    status: string;
    amount: number;
    memo?: string;
}

interface CardResource {
    key: string;
    cardId: string;
    cardLabel: string;
    card: Card | null;
    assignments: CardAssignmentRecord[];
    monthlyBilling: number;
    statementPaths: string[];
    transactions: CardTransaction[];
    dateRanges: CardUsageDateRange[];
}

const EMPTY_TEXT = '-';
const DEFAULT_COLOR = '#2563eb';
const CARD_STATUS_LABELS: Record<Card['status'], string> = {
    ASSIGNED: '배정됨',
    AVAILABLE: '보관중',
    SUSPENDED: '분실/정지',
    CLOSED: '해지됨',
};

const getCardStatusLabel = (status?: Card['status']) =>
    status ? CARD_STATUS_LABELS[status] || '상태 미확인' : EMPTY_TEXT;

const getCurrentMonth = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const getMonthRange = (month: string) => {
    const [yearText, monthText] = month.split('-');
    const year = Number(yearText);
    const monthNumber = Number(monthText);
    if (!year || !monthNumber) return getMonthRange(getCurrentMonth());

    const lastDay = new Date(year, monthNumber, 0).getDate();
    return {
        startDate: `${yearText}-${monthText}-01`,
        endDate: `${yearText}-${monthText}-${String(lastDay).padStart(2, '0')}`,
    };
};

const normalizeText = (value?: unknown) =>
    String(value ?? '').replace(/\s+/g, '').trim().toLowerCase();

const asText = (value?: string | number | null) => {
    const text = String(value ?? '').trim();
    return text.length > 0 ? text : EMPTY_TEXT;
};

const asNumber = (value?: number | string | null) => {
    if (typeof value === 'string') {
        const parsed = Number(value.replace(/,/g, '').trim());
        return Number.isFinite(parsed) ? parsed : 0;
    }
    const numeric = Number(value ?? 0);
    return Number.isFinite(numeric) ? numeric : 0;
};

const formatCurrency = (value?: number | string | null) =>
    `${Math.round(asNumber(value)).toLocaleString('ko-KR')}원`;

const getTeamStableId = (team?: Team | null) =>
    String(team?.id ?? (team as any)?.legacyId ?? team?.name ?? '').trim();

const getTeamColor = (team?: Team | null) => {
    const color = String((team as any)?.color ?? '').trim();
    return /^#[0-9a-f]{6}$/i.test(color) ? color : DEFAULT_COLOR;
};

const getTeamExactTokens = (team?: Team | null) =>
    [team?.id, (team as any)?.legacyId, team?.name]
        .map(value => String(value ?? '').trim())
        .filter(Boolean);

const valueMatchesTeam = (team: Team | null, ...values: unknown[]) => {
    if (!team) return false;
    const exactTokens = new Set(getTeamExactTokens(team));
    const normalizedTokens = new Set(getTeamExactTokens(team).map(normalizeText));

    return values.some(value => {
        const text = String(value ?? '').trim();
        if (!text) return false;
        return exactTokens.has(text) || normalizedTokens.has(normalizeText(text));
    });
};

const overlapsMonth = (startDate: string | undefined, endDate: string | undefined, monthStart: string, monthEnd: string) => {
    const start = String(startDate ?? '').trim();
    const end = String(endDate ?? '').trim();
    if (start && start > monthEnd) return false;
    if (end && end < monthStart) return false;
    return true;
};

const buildEmptySummary = (team: Team | null): LedgerSummary => ({
    teamId: getTeamStableId(team) || 'unknown',
    teamName: String(team?.name ?? '팀 미지정'),
    color: getTeamColor(team),
    accommodation: 0,
    privateRoom: 0,
    electricity: 0,
    gas: 0,
    water: 0,
    internet: 0,
    accommodationOther: 0,
    vehicleRent: 0,
    vehicleLease: 0,
    vehicleFuel: 0,
    vehicleFine: 0,
    vehicleRepair: 0,
    vehicleToll: 0,
    vehicleOther: 0,
    card: 0,
    otherClaim: 0,
    officeExpense: 0,
    receivable: 0,
    payable: 0,
});

const getAccommodationTotal = (summary: LedgerSummary) =>
    summary.accommodation +
    summary.privateRoom +
    summary.electricity +
    summary.gas +
    summary.water +
    summary.internet +
    summary.accommodationOther;

const getVehicleTotal = (summary: LedgerSummary) =>
    summary.vehicleRent + summary.vehicleLease + summary.vehicleFuel + summary.vehicleFine + summary.vehicleRepair + summary.vehicleToll + summary.vehicleOther;

const getExpenseDirection = (claim: TeamExpenseClaim, selectedTeam: Team | null) => {
    const claimType = getEffectiveClaimType(claim);
    if (claimType === 'officeExpense') return '사무실경비';
    if (claimType === 'otherExpense') return '기타경비';
    if (valueMatchesTeam(selectedTeam, claim.chargeToTeamId, claim.chargeToTeamName)) return '내야 할 후청구';
    return '받을 후청구';
};

const isPersonalBillingTarget = (issuedToType?: unknown) =>
    String(issuedToType ?? '').trim().toLowerCase() === 'worker';

const buildSummaryFromDocs = (
    team: Team | null,
    docs: {
        accommodationDocs: AccommodationBillingDocument[];
        vehicleDocs: VehicleBillingDocument[];
        cardDocs: CardBillingDocument[];
        claims: TeamExpenseClaim[];
    }
): LedgerSummary => {
    const summary = buildEmptySummary(team);

    docs.accommodationDocs.forEach(doc => {
        (doc.lineItems ?? []).forEach(item => {
            const amount = asNumber(item.amount);
            const expenseBucket = getAccommodationExpenseBucket(item);
            if (expenseBucket === 'accommodation') summary.accommodation += amount;
            else if (expenseBucket === 'privateRoom') summary.privateRoom += amount;
            else if (expenseBucket === 'electricity') summary.electricity += amount;
            else if (expenseBucket === 'gas') summary.gas += amount;
            else if (expenseBucket === 'water') summary.water += amount;
            else if (expenseBucket === 'internet') summary.internet += amount;
            else summary.accommodationOther += amount;
        });
    });

    docs.vehicleDocs.forEach(doc => {
        const breakdown = summarizeVehicleBillingCosts(doc);
        summary.vehicleRent += breakdown.rent;
        summary.vehicleLease += breakdown.lease;
        summary.vehicleFuel += breakdown.fuel;
        summary.vehicleFine += breakdown.fine;
        summary.vehicleRepair += breakdown.repair;
        summary.vehicleToll += breakdown.toll;
        summary.vehicleOther += breakdown.other;
    });

    docs.cardDocs.forEach(doc => {
        const lineTotal = (doc.lineItems ?? []).reduce((sum, item) => sum + asNumber(item.amount), 0);
        summary.card += lineTotal > 0 ? lineTotal : asNumber(doc.totalAmount);
    });

    docs.claims.forEach(claim => {
        const amount = asNumber(claim.amount);
        const claimType = getEffectiveClaimType(claim);

        if (claimType === 'officeExpense') {
            summary.officeExpense += amount;
            return;
        }

        if (claimType === 'otherExpense') {
            summary.otherClaim += amount;
            return;
        }

        if (valueMatchesTeam(team, claim.payerTeamId, claim.payerTeamName)) summary.receivable += amount;
        if (valueMatchesTeam(team, claim.chargeToTeamId, claim.chargeToTeamName)) summary.payable += amount;
    });

    return summary;
};

const downloadCsv = (filename: string, rows: Array<Record<string, string | number>>) => {
    if (rows.length === 0) {
        toast.warning('내보낼 월별 경비 데이터가 없습니다.');
        return;
    }

    const headers = Object.keys(rows[0]);
    const escape = (value: string | number) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const csv = [
        headers.map(escape).join(','),
        ...rows.map(row => headers.map(header => escape(row[header])).join(',')),
    ].join('\n');

    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

const DetailField: React.FC<{ label: string; value?: React.ReactNode; wide?: boolean }> = ({ label, value, wide }) => (
    <div className={wide ? 'tw-detail-field tw-detail-field--wide' : 'tw-detail-field'}>
        <span>{label}</span>
        <strong>{value ?? EMPTY_TEXT}</strong>
    </div>
);

const TeamResourceDetailPage: React.FC = () => {
    const isTeamMobile = useTeamMobile();
    const [selectedMonth, setSelectedMonth] = useState(getCurrentMonth());
    const isCurrentSelectedMonth = selectedMonth === getCurrentMonth();
    const [selectedTeamId, setSelectedTeamId] = useState<string>('all');
    const [mobileView, setMobileView, workspaceRef] = useMobileDetailNavigation<MobileView>('list', true);
    const [isTeamPickerOpen, setIsTeamPickerOpen] = useState(false);
    const [isMobileTeamPickerOpen, setIsMobileTeamPickerOpen] = useState(false);
    const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [detailView, setDetailView] = useState<DetailView>('summary');
    const [billingScope, setBillingScope] = useState<BillingScope>('all');
    const [statusFilter, setStatusFilter] = useState<ResourceStatusFilter>('all');
    const [loadingResources, setLoadingResources] = useState(true);
    const [accommodations, setAccommodations] = useState<Accommodation[]>([]);
    const [accommodationAssignments, setAccommodationAssignments] = useState<AccommodationAssignment[]>([]);
    const [vehicles, setVehicles] = useState<Vehicle[]>([]);
    const [vehicleAssignments, setVehicleAssignments] = useState<VehicleAssignmentRecord[]>([]);
    const [cards, setCards] = useState<Card[]>([]);
    const [cardAssignments, setCardAssignments] = useState<CardAssignmentRecord[]>([]);
    const [cardTransactions, setCardTransactions] = useState<{ month: string; rows: CardTransaction[]; failed?: boolean }>({ month: '', rows: [] });
    const [statementRevision, setStatementRevision] = useState(0);
    const [statementSelection, setStatementSelection] = useState<{ scope: string; key: string; path?: string; view?: 'original' | 'details' } | null>(null);
    const [vehicleExpenses, setVehicleExpenses] = useState<{ month: string; rows: VehicleExpenseRecord[]; loading: boolean; error: boolean }>({ month: '', rows: [], loading: false, error: false });
    const [workers, setWorkers] = useState<Worker[]>([]);

    const { startDate, endDate } = useMemo(() => getMonthRange(selectedMonth), [selectedMonth]);

    const pendingRooms = useRef<Promise<Accommodation[]> | null>(null);
    const loadRooms = useCallback(() => {
        if (pendingRooms.current) return pendingRooms.current;
        const request = accommodationService.getAccommodations();
        pendingRooms.current = request;
        const clear = () => { pendingRooms.current = null; };
        void request.then(clear, clear);
        return request;
    }, []);

    const {
        loading,
        teamOptions,
        summaries,
        rawDocs,
        resolveTeam,
        allCategoryOptions,
        loadData,
    } = useExpenseLedgerData(selectedMonth, 'all', billingScope, { loadRooms });
    const accessScope = useWorkerAccessScope(workers, teamOptions);
    const canViewWholeTeam = workerAccessCanViewWholeTeam(accessScope);
    const statementScope = JSON.stringify([selectedMonth, selectedTeamId, billingScope, detailView, accessScope.mode, accessScope.loading, accessScope.workerIds, accessScope.teamIds]);

    useEffect(() => {
        setStatementSelection(null);
    }, [statementScope]);

    useEffect(() => {
        if (detailView !== 'card') return;
        let active = true;
        setCardTransactions({ month: '', rows: [] });
        cardService.getTransactionsByMonth(selectedMonth).then(rows => {
            if (active) setCardTransactions({ month: selectedMonth, rows });
        }).catch(() => {
            if (active) setCardTransactions({ month: selectedMonth, rows: [], failed: true });
        });
        return () => { active = false; };
    }, [detailView, selectedMonth, statementRevision]);

    useEffect(() => {
        if (detailView !== 'vehicle') return;
        let active = true;
        setVehicleExpenses({ month: selectedMonth, rows: [], loading: true, error: false });
        vehicleService.listAllVehicleExpenses(undefined, selectedMonth).then(rows => {
            if (active) setVehicleExpenses({ month: selectedMonth, rows, loading: false, error: false });
        }).catch(() => {
            if (active) setVehicleExpenses({ month: selectedMonth, rows: [], loading: false, error: true });
        });
        return () => { active = false; };
    }, [detailView, selectedMonth, statementRevision]);

    const loadResourceData = useCallback(async () => {
        setLoadingResources(true);
        try {
            const [
                nextAccommodations,
                nextAccommodationAssignments,
                nextVehicles,
                nextVehicleAssignments,
                nextCards,
                nextCardAssignments,
                nextWorkers,
            ] = await Promise.all([
                loadRooms(),
                accommodationService.getAssignments(),
                vehicleService.getVehicles(),
                vehicleService.listAllVehicleAssignments(),
                cardService.getCards(),
                cardService.listAllCardAssignments(),
                manpowerService.getWorkers(),
            ]);

            setAccommodations(nextAccommodations);
            setAccommodationAssignments(nextAccommodationAssignments);
            setVehicles(nextVehicles);
            setVehicleAssignments(nextVehicleAssignments);
            setCards(nextCards);
            setCardAssignments(nextCardAssignments);
            setWorkers(nextWorkers);
        } catch (error) {
            console.error(error);
            toast.error('팀별 지원 배정 데이터를 불러오지 못했습니다.');
        } finally {
            setLoadingResources(false);
        }
    }, [loadRooms]);

    useEffect(() => {
        void loadResourceData();
    }, [loadResourceData]);

    const visibleTeamOptions = useMemo(
        () => accessScope.loading ? [] : teamOptions.filter(team => workerAccessMatchesTeam(accessScope, team)),
        [accessScope, teamOptions]
    );

    useEffect(() => {
        if (accessScope.loading) return;

        if (visibleTeamOptions.length === 0) {
            setSelectedTeamId('');
            setMobileView('list');
            return;
        }

        setSelectedTeamId(current =>
            visibleTeamOptions.some(team => getTeamStableId(team) === current)
                ? current
                : getTeamStableId(visibleTeamOptions[0])
        );
    }, [accessScope.loading, visibleTeamOptions]);

    const selectedTeam = useMemo(
        () => visibleTeamOptions.find(team => getTeamStableId(team) === selectedTeamId) ?? null,
        [selectedTeamId, visibleTeamOptions]
    );

    const accommodationByKey = useMemo(() => {
        const map = new Map<string, Accommodation>();
        accommodations.forEach(accommodation => {
            [accommodation.id, accommodation.name].forEach(value => {
                const key = String(value ?? '').trim();
                if (key) map.set(key, accommodation);
            });
        });
        return map;
    }, [accommodations]);

    const vehicleByKey = useMemo(() => {
        const map = new Map<string, Vehicle>();
        vehicles.forEach(vehicle => {
            [vehicle.id, vehicle.licensePlate].forEach(value => {
                const key = String(value ?? '').trim();
                if (key) map.set(key, vehicle);
            });
        });
        return map;
    }, [vehicles]);

    const cardByKey = useMemo(() => {
        const map = new Map<string, Card>();
        cards.forEach(card => {
            [card.id, card.name, card.maskedNumber, card.last4].forEach(value => {
                const key = String(value ?? '').trim();
                if (key) map.set(key, card);
            });
        });
        return map;
    }, [cards]);

    const getResolvedTeamStableId = useCallback(
        (id?: unknown, name?: unknown) => {
            const team = resolveTeam(id, name);
            return getTeamStableId(team) || String(id ?? name ?? '').trim();
        },
        [resolveTeam]
    );

    const matchesSelectedTeam = useCallback(
        (id?: unknown, name?: unknown) => {
            const resolved = resolveTeam(id, name);
            if (resolved && getTeamStableId(resolved) === selectedTeamId) return true;
            return valueMatchesTeam(selectedTeam, id, name);
        },
        [resolveTeam, selectedTeam, selectedTeamId]
    );

    const summaryByTeamId = useMemo(() => {
        const map = new Map<string, LedgerSummary>();
        summaries.forEach(summary => {
            const teamId = getResolvedTeamStableId(summary.teamId, summary.teamName);
            if (teamId) map.set(teamId, summary);
        });
        return map;
    }, [getResolvedTeamStableId, summaries]);

    const matchesCurrentWorker = useCallback(
        (workerId?: unknown, workerName?: unknown) =>
            workerAccessMatchesWorkerRef(accessScope, workerId, workerName),
        [accessScope]
    );

    const matchesBillingTarget = useCallback(
        (issuedToType?: unknown, workerId?: unknown, workerName?: unknown) => {
            if (canViewWholeTeam) return !isPersonalBillingTarget(issuedToType);
            const targetType = String(issuedToType ?? '').trim().toLowerCase();
            if (targetType && targetType !== 'worker') return false;
            return matchesCurrentWorker(workerId, workerName);
        },
        [canViewWholeTeam, matchesCurrentWorker]
    );

    const matchesResourceAssignee = useCallback(
        (assigneeType?: unknown, assigneeId?: unknown, assigneeName?: unknown) => {
            const type = String(assigneeType ?? '').trim().toUpperCase();
            if (canViewWholeTeam) return type === 'TEAM' && matchesSelectedTeam(assigneeId, assigneeName);
            return type === 'WORKER' && matchesCurrentWorker(assigneeId, assigneeName);
        },
        [canViewWholeTeam, matchesCurrentWorker, matchesSelectedTeam]
    );

    const selectedAccommodationDocs = useMemo(
        () => rawDocs.accommodationDocs.filter(doc =>
            matchesSelectedTeam(doc.teamId, doc.teamName) &&
            matchesBillingTarget(doc.issuedToType, doc.issuedToWorkerId, doc.issuedToWorkerName)
        ),
        [matchesBillingTarget, matchesSelectedTeam, rawDocs.accommodationDocs]
    );

    const selectedVehicleDocs = useMemo(
        () => rawDocs.vehicleDocs.filter(doc =>
            doc.yearMonth === selectedMonth &&
            matchesSelectedTeam(doc.teamId ?? doc.assignedTeamId, doc.teamName ?? doc.assignedTeamName) &&
            matchesBillingTarget(doc.issuedToType, doc.issuedToWorkerId, doc.issuedToWorkerName)
        ),
        [matchesBillingTarget, matchesSelectedTeam, rawDocs.vehicleDocs, selectedMonth]
    );

    const selectedCardDocs = useMemo(
        () => rawDocs.cardDocs.filter(doc =>
            doc.yearMonth === selectedMonth &&
            matchesSelectedTeam(doc.teamId ?? doc.assignedTeamId, doc.teamName ?? doc.assignedTeamName) &&
            matchesBillingTarget(doc.issuedToType, doc.issuedToWorkerId, doc.issuedToWorkerName)
        ),
        [matchesBillingTarget, matchesSelectedTeam, rawDocs.cardDocs, selectedMonth]
    );

    const selectedClaims = useMemo(
        () => canViewWholeTeam
            ? rawDocs.claims.filter(claim => (
                matchesSelectedTeam(claim.payerTeamId, claim.payerTeamName) ||
                matchesSelectedTeam(claim.chargeToTeamId, claim.chargeToTeamName)
            ))
            : [],
        [canViewWholeTeam, matchesSelectedTeam, rawDocs.claims]
    );

    const selectedSummary = useMemo(
        () => canViewWholeTeam
            ? summaryByTeamId.get(selectedTeamId) ?? buildEmptySummary(selectedTeam)
            : buildSummaryFromDocs(selectedTeam, {
                accommodationDocs: selectedAccommodationDocs,
                vehicleDocs: selectedVehicleDocs,
                cardDocs: selectedCardDocs,
                claims: selectedClaims,
            }),
        [
            canViewWholeTeam,
            selectedAccommodationDocs,
            selectedCardDocs,
            selectedClaims,
            selectedTeam,
            selectedTeamId,
            selectedVehicleDocs,
            summaryByTeamId,
        ]
    );

    const selectedAccommodationAssignments = useMemo(() => {
        if (!selectedTeam) return [];
        return accommodationAssignments
            .filter(assignment => {
                if (assignment.status === 'ended' && !assignment.endDate) return false;
                return overlapsMonth(assignment.startDate, assignment.endDate, startDate, endDate);
            })
            .filter(assignment => canViewWholeTeam
                ? matchesSelectedTeam(assignment.teamId, assignment.teamName)
                : matchesCurrentWorker(assignment.workerId, assignment.workerName)
            )
            .sort((left, right) => String(left.accommodationName ?? '').localeCompare(String(right.accommodationName ?? ''), 'ko-KR'));
    }, [accommodationAssignments, canViewWholeTeam, endDate, matchesCurrentWorker, matchesSelectedTeam, selectedTeam, startDate]);

    const selectedAccommodationResources = useMemo(() => {
        const map = new Map<string, {
            accommodation: Accommodation | null;
            assignments: AccommodationAssignment[];
            monthlyRent: number;
        }>();

        selectedAccommodationAssignments.forEach(assignment => {
            const key = String(assignment.accommodationId || assignment.accommodationName || assignment.id || '').trim();
            if (!key) return;
            const accommodation = accommodationByKey.get(String(assignment.accommodationId ?? '').trim())
                ?? accommodationByKey.get(String(assignment.accommodationName ?? '').trim())
                ?? null;
            const current = map.get(key) ?? {
                accommodation,
                assignments: [],
                monthlyRent: asNumber(accommodation?.contract?.monthlyRent),
            };
            if (!current.accommodation && accommodation) {
                current.accommodation = accommodation;
                current.monthlyRent = asNumber(accommodation.contract?.monthlyRent);
            }
            current.assignments.push(assignment);
            map.set(key, current);
        });

        return Array.from(map.values());
    }, [accommodationByKey, selectedAccommodationAssignments]);

    const selectedVehicleResources = useMemo(() => {
        const map = new Map<string, {
            vehicle: Vehicle | null;
            assignments: VehicleAssignmentRecord[];
            monthlyBilling: number;
        }>();

        if (isCurrentSelectedMonth) {
            vehicles
                .filter(vehicle => matchesResourceAssignee(vehicle.currentAssigneeType, vehicle.currentAssigneeId, vehicle.currentAssigneeName))
                .forEach(vehicle => {
                    map.set(vehicle.id, {
                        vehicle,
                        assignments: [],
                        monthlyBilling: 0,
                    });
                });
        }

        vehicleAssignments
            .filter(assignment => overlapsMonth(assignment.startDate, assignment.endDate, startDate, endDate))
            .filter(assignment => matchesResourceAssignee(assignment.assigneeType, assignment.assigneeId, assignment.assigneeName))
            .forEach(assignment => {
                const key = String(assignment.vehicleId || assignment.vehiclePlate || assignment.id).trim();
                const vehicle = vehicleByKey.get(String(assignment.vehicleId ?? '').trim())
                    ?? vehicleByKey.get(String(assignment.vehiclePlate ?? '').trim())
                    ?? null;
                const current = map.get(key) ?? { vehicle, assignments: [], monthlyBilling: 0 };
                if (!current.vehicle && vehicle) current.vehicle = vehicle;
                current.assignments.push(assignment);
                map.set(key, current);
            });

        selectedVehicleDocs.forEach(doc => {
            const key = String(doc.vehicleId || doc.vehiclePlate || doc.id).trim();
            const vehicle = vehicleByKey.get(String(doc.vehicleId ?? '').trim())
                ?? vehicleByKey.get(String(doc.vehiclePlate ?? '').trim())
                ?? null;
            const current = map.get(key) ?? { vehicle, assignments: [], monthlyBilling: 0 };
            if (!current.vehicle && vehicle) current.vehicle = vehicle;
            current.monthlyBilling += asNumber(doc.totalAmount);
            map.set(key, current);
        });

        return Array.from(map.entries()).map(([key, resource]) => ({ ...resource, key }))
            .sort((left, right) => String(left.vehicle?.licensePlate ?? '').localeCompare(String(right.vehicle?.licensePlate ?? ''), 'ko-KR'));
    }, [endDate, isCurrentSelectedMonth, matchesResourceAssignee, selectedVehicleDocs, startDate, vehicleAssignments, vehicleByKey, vehicles]);

    const selectedCardResources = useMemo(() => {
        const map = new Map<string, CardResource>();
        const createResource = (key: string, cardId: string, cardLabel: string, card: Card | null): CardResource => ({
            key, cardId, cardLabel, card, assignments: [], monthlyBilling: 0, statementPaths: [], transactions: [], dateRanges: [],
        });

        if (isCurrentSelectedMonth) {
            cards
                .filter(card => matchesResourceAssignee(card.currentAssigneeType, card.currentAssigneeId, card.currentAssigneeName))
                .forEach(card => {
                    map.set(card.id, createResource(card.id, card.id, card.name, card));
                });
        }

        cardAssignments
            .filter(assignment => overlapsMonth(assignment.startDate, assignment.endDate, startDate, endDate))
            .filter(assignment => matchesResourceAssignee(assignment.assigneeType, assignment.assigneeId, assignment.assigneeName))
            .forEach(assignment => {
                const key = String(assignment.cardId || assignment.cardLabel || assignment.id).trim();
                const card = cardByKey.get(String(assignment.cardId ?? '').trim())
                    ?? cardByKey.get(String(assignment.cardLabel ?? '').trim())
                    ?? null;
                const current = map.get(key) ?? createResource(key, assignment.cardId, assignment.cardLabel, card);
                if (!current.card && card) current.card = card;
                current.assignments.push(assignment);
                current.dateRanges.push({ startDate: assignment.startDate > startDate ? assignment.startDate : startDate, endDate: assignment.endDate && assignment.endDate < endDate ? assignment.endDate : endDate });
                map.set(key, current);
            });

        selectedCardDocs.forEach(doc => {
            const key = String(doc.cardId || doc.cardLabel || doc.id).trim();
            const card = cardByKey.get(String(doc.cardId ?? '').trim())
                ?? cardByKey.get(String(doc.cardLabel ?? '').trim())
                ?? null;
            const current = map.get(key) ?? createResource(key, doc.cardId, doc.cardLabel, card);
            if (!current.card && card) current.card = card;
            current.monthlyBilling += asNumber(doc.totalAmount);
            current.statementPaths.push(...(doc.statementAttachmentPaths ?? []));
            const segments = (doc.lineItems || []).filter(line => line.sourceStartDate && line.sourceEndDate);
            segments.forEach(line => current.dateRanges.push({ startDate: line.sourceStartDate! > startDate ? line.sourceStartDate! : startDate, endDate: line.sourceEndDate! < endDate ? line.sourceEndDate! : endDate }));
            if (!segments.length && !cardAssignments.some(assignment => assignment.cardId === doc.cardId)) current.dateRanges.push({ startDate, endDate });
            map.set(key, current);
        });

        if (cardTransactions.month === selectedMonth) {
            cardTransactions.rows.forEach(transaction => {
                if (transaction.yearMonth !== selectedMonth || transaction.status === 'CANCELLED' || transaction.cancelledAt) return;
                const resource = map.get(transaction.cardId);
                if (!resource) return;
                // Only use transaction attachments from this team's/person's assignment period.
                const assignedOnDate = resource.assignments.some(assignment =>
                    overlapsMonth(assignment.startDate, assignment.endDate, transaction.date, transaction.date)
                );
                const hasAssignmentHistory = cardAssignments.some(assignment => assignment.cardId === transaction.cardId);
                const currentAssigneeMatches = !hasAssignmentHistory && isCurrentSelectedMonth && resource.card &&
                    matchesResourceAssignee(resource.card.currentAssigneeType, resource.card.currentAssigneeId, resource.card.currentAssigneeName);
                const linkedToBill = selectedCardDocs.some(doc => doc.cardId === transaction.cardId && (doc.lineItems ?? []).some(line => line.sourceLedgerRowId === transaction.id || line.id === transaction.id));
                if (assignedOnDate || currentAssigneeMatches || linkedToBill) {
                    resource.transactions.push(transaction);
                    if (currentAssigneeMatches) resource.dateRanges.push({ startDate, endDate });
                    else if (linkedToBill) resource.dateRanges.push({ startDate: transaction.date, endDate: transaction.date });
                    resource.statementPaths.push(...dedupeStatementPaths([transaction.evidenceUrl, ...(transaction.statementAttachmentPaths ?? [])]));
                }
            });
        }

        return Array.from(map.values())
            .map(resource => ({ ...resource, statementPaths: dedupeStatementPaths(resource.statementPaths) }))
            .sort((left, right) => String(left.card?.name ?? '').localeCompare(String(right.card?.name ?? ''), 'ko-KR'));
    }, [cardAssignments, cardByKey, cards, cardTransactions, endDate, isCurrentSelectedMonth, matchesResourceAssignee, selectedCardDocs, selectedMonth, startDate]);

    const statementResource = statementSelection?.scope === statementScope && !loading && !accessScope.loading
        ? selectedCardResources.find(resource => resource.key === statementSelection.key && (resource.statementPaths.length > 0 || (statementSelection.view === 'details' && resource.transactions.length > 0)))
        : undefined;

    const selectedCostLines = useMemo<ResourceCostLine[]>(() => {
        const accommodationLines: ResourceCostLine[] = selectedAccommodationDocs.flatMap(doc =>
            (doc.lineItems ?? []).map(item => ({
                id: `${doc.id}-${item.id}`,
                source: '숙소' as const,
                resourceName: doc.issuedToWorkerName || doc.teamName || '숙소 청구',
                detail: item.label || item.targetField,
                status: getBillingStatusLabel(doc.status),
                amount: asNumber(item.amount),
                memo: doc.memo,
            }))
        );

        const vehicleLines: ResourceCostLine[] = selectedVehicleDocs.flatMap(doc =>
            (doc.lineItems ?? []).map((item, index) => ({
                id: `${doc.id}-${item.id || index}`,
                source: '차량' as const,
                resourceName: doc.vehiclePlate || '차량 청구',
                detail: item.label || item.category || '차량 비용',
                status: getBillingStatusLabel(doc.status),
                amount: asNumber(item.amount),
                memo: doc.memo,
            }))
        );

        const cardLines: ResourceCostLine[] = selectedCardDocs.flatMap(doc =>
            (doc.lineItems ?? []).map((item, index) => ({
                id: `${doc.id}-${item.id || index}`,
                source: '카드' as const,
                resourceName: doc.cardLabel || '카드 청구',
                detail: item.label || item.category || '카드 사용',
                status: getBillingStatusLabel(doc.status),
                amount: asNumber(item.amount),
                memo: doc.memo,
            }))
        );

        const claimLines: ResourceCostLine[] = selectedClaims.map(claim => ({
            id: claim.id,
            source: '경비' as const,
            date: claim.date,
            resourceName: claim.cardLabel || '현찰',
            detail: claim.description || getCategoryLabel(claim.category, allCategoryOptions),
            status: getStatusLabel(claim.status),
            amount: asNumber(claim.amount),
            memo: getExpenseDirection(claim, selectedTeam),
        }));

        return [...accommodationLines, ...vehicleLines, ...cardLines, ...claimLines]
            .sort((left, right) => String(left.source).localeCompare(String(right.source), 'ko-KR') || String(left.date ?? '').localeCompare(String(right.date ?? ''), 'ko-KR'));
    }, [allCategoryOptions, selectedAccommodationDocs, selectedCardDocs, selectedClaims, selectedTeam, selectedVehicleDocs]);

    const teamRows = useMemo<TeamResourceRow[]>(() => {
        return visibleTeamOptions.map(team => {
            const teamId = getTeamStableId(team);
            const teamAccommodationDocs = rawDocs.accommodationDocs.filter(doc =>
                valueMatchesTeam(team, doc.teamId, doc.teamName) &&
                matchesBillingTarget(doc.issuedToType, doc.issuedToWorkerId, doc.issuedToWorkerName)
            );
            const teamVehicleDocs = rawDocs.vehicleDocs.filter(doc =>
                valueMatchesTeam(team, doc.teamId ?? doc.assignedTeamId, doc.teamName ?? doc.assignedTeamName) &&
                matchesBillingTarget(doc.issuedToType, doc.issuedToWorkerId, doc.issuedToWorkerName)
            );
            const teamCardDocs = rawDocs.cardDocs.filter(doc =>
                valueMatchesTeam(team, doc.teamId ?? doc.assignedTeamId, doc.teamName ?? doc.assignedTeamName) &&
                matchesBillingTarget(doc.issuedToType, doc.issuedToWorkerId, doc.issuedToWorkerName)
            );
            const teamClaims = canViewWholeTeam
                ? rawDocs.claims.filter(claim => (
                    valueMatchesTeam(team, claim.payerTeamId, claim.payerTeamName) ||
                    valueMatchesTeam(team, claim.chargeToTeamId, claim.chargeToTeamName)
                ))
                : [];
            const summary = canViewWholeTeam
                ? summaryByTeamId.get(teamId) ?? buildEmptySummary(team)
                : buildSummaryFromDocs(team, {
                    accommodationDocs: teamAccommodationDocs,
                    vehicleDocs: teamVehicleDocs,
                    cardDocs: teamCardDocs,
                    claims: teamClaims,
                });

            const accommodationCount = accommodationAssignments
                .filter(assignment => {
                    if (assignment.status === 'ended' && !assignment.endDate) return false;
                    return overlapsMonth(assignment.startDate, assignment.endDate, startDate, endDate);
                })
                .filter(assignment => canViewWholeTeam
                    ? valueMatchesTeam(team, assignment.teamId, assignment.teamName)
                    : matchesCurrentWorker(assignment.workerId, assignment.workerName)
                )
                .reduce((set, assignment) => set.add(String(assignment.accommodationId || assignment.accommodationName || assignment.id)), new Set<string>())
                .size;

            const vehicleKeys = new Set<string>();
            if (isCurrentSelectedMonth) {
                vehicles
                    .filter(vehicle => canViewWholeTeam
                        ? vehicle.currentAssigneeType === 'TEAM' && valueMatchesTeam(team, vehicle.currentAssigneeId, vehicle.currentAssigneeName)
                        : vehicle.currentAssigneeType === 'WORKER' && matchesCurrentWorker(vehicle.currentAssigneeId, vehicle.currentAssigneeName)
                    )
                    .forEach(vehicle => vehicleKeys.add(vehicle.id));
            }
            vehicleAssignments
                .filter(assignment => overlapsMonth(assignment.startDate, assignment.endDate, startDate, endDate))
                .filter(assignment => canViewWholeTeam
                    ? assignment.assigneeType === 'TEAM' && valueMatchesTeam(team, assignment.assigneeId, assignment.assigneeName)
                    : assignment.assigneeType === 'WORKER' && matchesCurrentWorker(assignment.assigneeId, assignment.assigneeName)
                )
                .forEach(assignment => vehicleKeys.add(String(assignment.vehicleId || assignment.vehiclePlate || assignment.id)));

            const cardKeys = new Set<string>();
            if (isCurrentSelectedMonth) {
                cards
                    .filter(card => canViewWholeTeam
                        ? card.currentAssigneeType === 'TEAM' && valueMatchesTeam(team, card.currentAssigneeId, card.currentAssigneeName)
                        : card.currentAssigneeType === 'WORKER' && matchesCurrentWorker(card.currentAssigneeId, card.currentAssigneeName)
                    )
                    .forEach(card => cardKeys.add(card.id));
            }
            cardAssignments
                .filter(assignment => overlapsMonth(assignment.startDate, assignment.endDate, startDate, endDate))
                .filter(assignment => canViewWholeTeam
                    ? assignment.assigneeType === 'TEAM' && valueMatchesTeam(team, assignment.assigneeId, assignment.assigneeName)
                    : assignment.assigneeType === 'WORKER' && matchesCurrentWorker(assignment.assigneeId, assignment.assigneeName)
                )
                .forEach(assignment => cardKeys.add(String(assignment.cardId || assignment.cardLabel || assignment.id)));

            const expenseCount = canViewWholeTeam ? rawDocs.claims.filter(claim => (
                valueMatchesTeam(team, claim.payerTeamId, claim.payerTeamName) ||
                valueMatchesTeam(team, claim.chargeToTeamId, claim.chargeToTeamName)
            )).length : 0;

            return {
                team,
                teamId,
                teamName: String(team.name ?? '팀 미지정'),
                color: getTeamColor(team),
                summary,
                accommodationCount,
                vehicleCount: vehicleKeys.size,
                cardCount: cardKeys.size,
                expenseCount,
                totalAmount: getSummaryTotal(summary),
            };
        });
    }, [
        accommodationAssignments,
        cardAssignments,
        cards,
        canViewWholeTeam,
        endDate,
        matchesBillingTarget,
        matchesCurrentWorker,
        rawDocs.claims,
        rawDocs.accommodationDocs,
        isCurrentSelectedMonth,
        rawDocs.cardDocs,
        rawDocs.vehicleDocs,
        startDate,
        summaryByTeamId,
        vehicleAssignments,
        vehicles,
        visibleTeamOptions,
    ]);

    const filteredTeamRows = useMemo(() => {
        const query = normalizeText(searchQuery);
        return teamRows
            .filter(row => {
                if (statusFilter === 'assigned' && row.accommodationCount + row.vehicleCount + row.cardCount === 0) return false;
                if (statusFilter === 'billed' && row.totalAmount === 0) return false;
                if (!query) return true;
                return normalizeText([
                    row.teamName,
                    row.accommodationCount,
                    row.vehicleCount,
                    row.cardCount,
                    row.totalAmount,
                ].join(' ')).includes(query);
            })
            .sort((left, right) => left.teamName.localeCompare(right.teamName, 'ko-KR'));
    }, [searchQuery, statusFilter, teamRows]);

    const selectedTeamRow = useMemo(
        () => teamRows.find(row => row.teamId === selectedTeamId) ?? null,
        [selectedTeamId, teamRows]
    );

    const selectedStats = useMemo(() => {
        const accommodationTotal = getAccommodationTotal(selectedSummary);
        const vehicleTotal = getVehicleTotal(selectedSummary);
        const cardTotal = selectedSummary.card;
        const total = getSummaryTotal(selectedSummary);
        const accommodationRentTotal = selectedAccommodationResources.reduce(
            (sum, resource) => sum + asNumber(resource.monthlyRent),
            0
        );
        const vehicleFixedTotal = selectedVehicleResources.reduce(
            (sum, resource) => sum + getVehicleMonthlyFee(resource.vehicle, selectedMonth),
            0
        );
        const assignedBillingTotal = accommodationRentTotal + vehicleFixedTotal;
        return {
            accommodationTotal,
            vehicleTotal,
            cardTotal,
            expenseTotal: selectedSummary.otherClaim + selectedSummary.officeExpense + selectedSummary.payable - selectedSummary.receivable,
            total,
            accommodationRentTotal,
            vehicleFixedTotal,
            assignedBillingTotal,
            accommodationCount: selectedAccommodationResources.length,
            vehicleCount: selectedVehicleResources.length,
            cardCount: selectedCardResources.length,
            expenseCount: selectedClaims.length,
        };
    }, [selectedAccommodationResources, selectedCardResources.length, selectedClaims.length, selectedMonth, selectedSummary, selectedVehicleResources]);

    const handleTeamSelect = (teamId: string) => {
        setSelectedTeamId(teamId);
        setIsTeamPickerOpen(false);
        setIsMobileTeamPickerOpen(false);
        setMobileView('detail');
    };

    const handleRefresh = async () => {
        setStatementRevision(value => value + 1);
        await Promise.all([loadData(), loadResourceData()]);
        toast.success('팀별 지원/경비 데이터를 새로고침했습니다.');
    };

    const handleCsvDownload = () => {
        if (loading || loadingResources) return;
        const teamName = selectedTeam?.name || '팀';
        const assignmentRows = [
            ...selectedAccommodationResources.map(resource => {
                const firstAssignment = resource.assignments[0];
                const accommodation = resource.accommodation;
                return {
                    구분: '배정 숙소',
                    일자: `${firstAssignment?.startDate || ''} ~ ${firstAssignment?.endDate || '현재'}`,
                    팀: teamName,
                    자원: accommodation?.name || firstAssignment?.accommodationName || '',
                    항목: accommodation?.address || '',
                    상태: firstAssignment?.status === 'ended' ? '종료' : '배정중',
                    금액: resource.monthlyRent,
                    메모: resource.assignments.map(item => item.workerName || item.workerId).filter(Boolean).join(', '),
                };
            }),
            ...selectedVehicleResources.map(resource => {
                const firstAssignment = resource.assignments[0];
                const vehicle = resource.vehicle;
                return {
                    구분: '배정 차량',
                    일자: `${firstAssignment?.startDate || ''} ~ ${firstAssignment?.endDate || '현재'}`,
                    팀: teamName,
                    자원: vehicle?.licensePlate || firstAssignment?.vehiclePlate || '',
                    항목: [vehicle?.model, vehicle?.type].filter(Boolean).join(' / '),
                    상태: firstAssignment ? '배정중' : '현재 배정',
                    금액: getVehicleMonthlyFee(vehicle, selectedMonth),
                    메모: '',
                };
            }),
            ...selectedCardResources.map(resource => {
                const firstAssignment = resource.assignments[0];
                const card = resource.card;
                return {
                    구분: '배정 카드',
                    일자: `${firstAssignment?.startDate || ''} ~ ${firstAssignment?.endDate || '현재'}`,
                    팀: teamName,
                    자원: card?.name || firstAssignment?.cardLabel || '',
                    항목: card?.maskedNumber || (card?.last4 ? `**** ${card.last4}` : ''),
                    상태: getCardStatusLabel(card?.status),
                    금액: resource.monthlyBilling,
                    메모: card?.issuer || '',
                };
            }),
        ];
        const costRows = selectedCostLines.map(line => ({
            구분: line.source,
            일자: line.date || '',
            팀: teamName,
            자원: line.resourceName,
            항목: line.detail,
            상태: line.status,
            금액: line.amount,
            메모: line.memo || '',
        }));
        downloadCsv(`팀별_지원경비_${teamName}_${selectedMonth}.csv`, [...assignmentRows, ...costRows]);
    };

    const renderTeamItem = (row: TeamResourceRow) => (
        <button
            key={row.teamId}
            type="button"
            className={row.teamId === selectedTeamId ? 'tw-team-item tw-team-item--active' : 'tw-team-item'}
            onClick={() => handleTeamSelect(row.teamId)}
        >
            <span className="tw-team-item__color" style={{ background: row.color }} />
            <span className="tw-team-item__body">
                <strong>{row.teamName}</strong>
                <small>숙소 {row.accommodationCount} · 차량 {row.vehicleCount} · 카드 {row.cardCount}</small>
            </span>
            <span className="tw-team-item__meta">
                <strong>{formatCurrency(row.totalAmount)}</strong>
                <small>경비 {row.expenseCount}건</small>
            </span>
        </button>
    );

    const renderCostLineTable = (lines: ResourceCostLine[], emptyText: string) => (
        <div className="tw-output-table-wrap tw-output-table-wrap--v2">
            <table className="tw-output-table trd-ledger-table">
                <thead>
                    <tr>
                        <th>구분</th>
                        <th>일자</th>
                        <th>자원/결제</th>
                        <th>항목</th>
                        <th>상태</th>
                        <th className="tw-number">금액</th>
                        <th>메모</th>
                    </tr>
                </thead>
                <tbody>
                    {lines.length === 0 ? (
                        <tr>
                            <td colSpan={7} className="tw-table-empty">{emptyText}</td>
                        </tr>
                    ) : (
                        lines.map(line => (
                            <tr key={line.id}>
                                <td data-label="구분"><span className={`trd-source-badge trd-source-badge--${line.source}`}>{line.source}</span></td>
                                <td data-label="일자">{line.date || EMPTY_TEXT}</td>
                                <td data-label="자원/결제"><strong>{line.resourceName}</strong></td>
                                <td data-label="항목">{line.detail}</td>
                                <td data-label="상태">{line.status}</td>
                                <td data-label="금액" className="tw-number">{formatCurrency(line.amount)}</td>
                                <td data-label="메모" className="tw-truncate" title={line.memo || ''}>{line.memo || EMPTY_TEXT}</td>
                            </tr>
                        ))
                    )}
                </tbody>
            </table>
        </div>
    );

    const teamColor = selectedTeamRow?.color || getTeamColor(selectedTeam);
    const isBusy = loading || loadingResources || accessScope.loading;
    const cardStatus = isBusy || cardTransactions.month !== selectedMonth ? '카드 원본을 불러오는 중…'
        : cardTransactions.failed ? '카드 사용내역서 조회 실패 · 새로고침해 주세요' : '';
    const fineResources = selectedVehicleDocs.map(doc => ({
        doc,
        amount: summarizeVehicleBillingCosts(doc).fine,
        expenses: vehicleExpenses.month === selectedMonth && !vehicleExpenses.loading && !isBusy
            ? getVehicleBillingFineExpenses(doc, vehicleExpenses.rows) : [],
    })).filter(resource => resource.amount > 0 || resource.expenses.length > 0);
    const detailMenuItems: Array<{
        id: DetailView;
        label: string;
        icon: React.ReactNode;
        primary: string;
        secondary: string;
    }> = [
        {
            id: 'summary',
            label: '종합',
            icon: <WalletCards size={18} />,
            primary: formatCurrency(selectedStats.total),
            secondary: '전체 지원/경비',
        },
        {
            id: 'accommodation',
            label: '숙소',
            icon: <BedDouble size={18} />,
            primary: `${selectedStats.accommodationCount.toLocaleString('ko-KR')}건`,
            secondary: formatCurrency(selectedStats.accommodationTotal),
        },
        {
            id: 'vehicle',
            label: '차량',
            icon: <CarFront size={18} />,
            primary: `${selectedStats.vehicleCount.toLocaleString('ko-KR')}대`,
            secondary: formatCurrency(selectedStats.vehicleTotal),
        },
        {
            id: 'card',
            label: '카드',
            icon: <CreditCard size={18} />,
            primary: `${selectedStats.cardCount.toLocaleString('ko-KR')}장`,
            secondary: formatCurrency(selectedStats.cardTotal),
        },
        {
            id: 'expense',
            label: '경비',
            icon: <ReceiptText size={18} />,
            primary: `${selectedStats.expenseCount.toLocaleString('ko-KR')}건`,
            secondary: formatCurrency(selectedStats.expenseTotal),
        },
    ];

    return (
        <div className="tw-page trd-page">
            <header className="tw-page__header">
                <div>
                    <div className="tw-page__eyebrow">
                        <WalletCards size={16} />
                        팀별 지원 배정 월별 조회
                    </div>
                    <h1>{isTeamMobile ? '팀 지원·경비' : '팀별 숙소 · 차량 · 카드 · 경비 상세'}</h1>
                </div>

                <TeamPageActions><div className="tw-header-actions">
                    <button type="button" className="tw-icon-button" onClick={handleCsvDownload} disabled={isBusy} title="CSV 내보내기">
                        <Download size={18} />
                        <span>CSV</span>
                    </button>
                    <button type="button" className="tw-icon-button" onClick={() => window.print()} title="인쇄">
                        <Printer size={18} />
                        <span>인쇄</span>
                    </button>
                    <button type="button" className="tw-primary-button" onClick={handleRefresh} disabled={isBusy}>
                        <RefreshCw size={18} className={isBusy ? 'tw-spin' : ''} />
                        새로고침
                    </button>
                </div></TeamPageActions>
            </header>

            <section className="tw-toolbar trd-toolbar">
                <div className="tw-control tw-control--month">
                    <span>조회월</span>
                    <MonthNavigator
                        value={selectedMonth}
                        onChange={setSelectedMonth}
                    />
                </div>

                <label className="tw-control tw-control--search">
                    <span>팀 검색</span>
                    <div className="tw-search">
                        <Search size={18} />
                        <input
                            value={searchQuery}
                            onChange={(event) => setSearchQuery(event.target.value)}
                            placeholder="팀명, 배정/청구 금액"
                        />
                    </div>
                </label>

                <button
                    type="button"
                    className={isMobileFilterOpen ? 'trd-mobile-filter-toggle trd-mobile-filter-toggle--open' : 'trd-mobile-filter-toggle'}
                    onClick={() => setIsMobileFilterOpen(prev => !prev)}
                    aria-expanded={isMobileFilterOpen}
                    aria-controls="team-resource-mobile-filters"
                >
                    <span><ListFilter size={17} /> 세부 필터</span>
                    <small>{statusFilter === 'all' ? '전체' : statusFilter === 'assigned' ? '배정 있음' : '금액 있음'} · {billingScope === 'all' ? '작성중 포함' : '확정/정산만'}</small>
                    <ChevronDown size={16} />
                </button>

                <div
                    id="team-resource-mobile-filters"
                    className={isMobileFilterOpen ? 'trd-optional-filters trd-optional-filters--open' : 'trd-optional-filters'}
                >
                    <label className="tw-control">
                        <span>표시 조건</span>
                        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as ResourceStatusFilter)}>
                            <option value="all">전체</option>
                            <option value="assigned">배정 있음</option>
                            <option value="billed">금액 있음</option>
                        </select>
                    </label>

                    <label className="tw-control">
                        <span>정산 범위</span>
                        <select value={billingScope} onChange={(event) => setBillingScope(event.target.value as BillingScope)}>
                            <option value="all">작성중 포함</option>
                            <option value="posted">확정/정산만</option>
                        </select>
                    </label>
                </div>
            </section>

            <section className={isMobileTeamPickerOpen ? 'trd-mobile-team-navigator trd-mobile-team-navigator--open' : 'trd-mobile-team-navigator'} aria-label="빠른 팀 선택">
                <button
                    type="button"
                    className="trd-mobile-team-navigator__button"
                    onClick={() => setIsMobileTeamPickerOpen(prev => !prev)}
                    aria-expanded={isMobileTeamPickerOpen}
                    disabled={isBusy || filteredTeamRows.length === 0}
                >
                    <span className="tw-team-item__color" style={{ background: teamColor }} />
                    <span className="trd-mobile-team-navigator__body">
                        <small>선택 팀 · {filteredTeamRows.length.toLocaleString('ko-KR')}팀</small>
                        <strong>{selectedTeam?.name || '팀을 선택하세요'}</strong>
                    </span>
                    <span className="trd-mobile-team-navigator__total">{formatCurrency(selectedStats.total)}</span>
                    <ChevronDown size={18} />
                </button>
                {isBusy ? (
                    <div className="trd-mobile-team-navigator__notice">팀별 지원 데이터를 불러오는 중입니다.</div>
                ) : filteredTeamRows.length === 0 ? (
                    <div className="trd-mobile-team-navigator__notice">조건에 맞는 팀이 없습니다.</div>
                ) : isMobileTeamPickerOpen && (
                    <div className="trd-mobile-team-navigator__menu">
                        {filteredTeamRows.map(renderTeamItem)}
                    </div>
                )}
            </section>

            {isTeamMobile && <TeamMobileSummary label="정산 반영 합계" value={loading || loadingResources ? '조회 중' : formatCurrency(selectedStats.total)}>
                <span>{selectedTeam?.name || '팀 선택'} · {selectedMonth}</span>
                <span>숙소 {selectedStats.accommodationCount} · 차량 {selectedStats.vehicleCount} · 카드 {selectedStats.cardCount}</span>
            </TeamMobileSummary>}
            <TeamMobileDisclosure title="항목별 금액·배정 요약">
            <section className="tw-kpi-grid" aria-label="선택 팀 지원 요약">
                <div className="tw-kpi">
                    <BedDouble size={20} />
                    <span>숙소 청구액</span>
                    <strong>{formatCurrency(selectedStats.accommodationTotal)}</strong>
                    <small>배정 월세 {formatCurrency(selectedStats.accommodationRentTotal)}</small>
                </div>
                <div className="tw-kpi">
                    <CarFront size={20} />
                    <span>차량 청구액</span>
                    <strong>{formatCurrency(selectedStats.vehicleTotal)}</strong>
                    <small>배정 고정비 {formatCurrency(selectedStats.vehicleFixedTotal)}</small>
                </div>
                <div className="tw-kpi">
                    <CreditCard size={20} />
                    <span>카드 사용액</span>
                    <strong>{formatCurrency(selectedStats.cardTotal)}</strong>
                    <small>배정 카드 {selectedStats.cardCount.toLocaleString('ko-KR')}장</small>
                </div>
                <div className="tw-kpi">
                    <Banknote size={20} />
                    <span>정산 반영 합계</span>
                    <strong>{formatCurrency(selectedStats.total)}</strong>
                    <small>배정 고정비 {formatCurrency(selectedStats.assignedBillingTotal)}</small>
                </div>
            </section>

            </TeamMobileDisclosure>
            <div className="tw-mobile-switch" role="tablist" aria-label="모바일 보기 전환">
                <button
                    type="button"
                    className={mobileView === 'list' ? 'tw-mobile-switch__button tw-mobile-switch__button--active' : 'tw-mobile-switch__button'}
                    onClick={() => setMobileView('list')}
                >
                    팀 선택
                </button>
                <button
                    type="button"
                    className={mobileView === 'detail' ? 'tw-mobile-switch__button tw-mobile-switch__button--active' : 'tw-mobile-switch__button'}
                    onClick={() => setMobileView('detail')}
                    disabled={!selectedTeam}
                >
                    상세
                </button>
            </div>

            <main ref={workspaceRef} className={`tw-workspace tw-workspace--${mobileView}`}>
                <section className="tw-worker-panel">
                    <div className="tw-panel-heading">
                        <div>
                            <span>팀 / 상세 목록</span>
                            <strong>{filteredTeamRows.length.toLocaleString('ko-KR')}팀</strong>
                        </div>
                        <small>상세 {detailMenuItems.length.toLocaleString('ko-KR')}개</small>
                    </div>

                    <div className="tw-worker-list">
                        <div className={isTeamPickerOpen ? 'tw-merged-team-list tw-merged-team-list--open' : 'tw-merged-team-list'} aria-label="팀 선택">
                            <button
                                type="button"
                                className="tw-team-picker-button"
                                onClick={() => setIsTeamPickerOpen(prev => !prev)}
                                aria-expanded={isTeamPickerOpen}
                                disabled={isBusy || filteredTeamRows.length === 0}
                            >
                                <span className="tw-team-item__color" style={{ background: teamColor }} />
                                <span className="tw-team-picker-button__body">
                                    <small>팀 선택</small>
                                    <strong>{selectedTeam?.name || '팀 선택'}</strong>
                                </span>
                                <span className="tw-team-picker-button__meta">
                                    {formatCurrency(selectedStats.total)}
                                </span>
                                <ChevronDown size={18} className={isTeamPickerOpen ? 'tw-team-picker-button__chevron tw-team-picker-button__chevron--open' : 'tw-team-picker-button__chevron'} />
                            </button>
                            {isBusy ? (
                                <div className="tw-empty-state">팀별 지원 데이터를 불러오는 중입니다.</div>
                            ) : filteredTeamRows.length === 0 ? (
                                <div className="tw-empty-state">조건에 맞는 팀이 없습니다.</div>
                            ) : isTeamPickerOpen && (
                                <div className="tw-team-picker-menu">
                                    {filteredTeamRows.map(renderTeamItem)}
                                </div>
                            )}
                        </div>

                        <div className="tw-list-block-title tw-list-block-title--workers">상세 목록</div>
                        <div className="trd-detail-menu" role="tablist" aria-label="지원 상세 선택">
                            {detailMenuItems.map(item => (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={detailView === item.id}
                                    className={detailView === item.id ? 'trd-detail-menu__item trd-detail-menu__item--active' : 'trd-detail-menu__item'}
                                    style={{ '--team-color': teamColor } as React.CSSProperties}
                                    onClick={() => {
                                        setDetailView(item.id);
                                        setMobileView('detail');
                                    }}
                                    disabled={!selectedTeam}
                                >
                                    <span className="trd-detail-menu__icon">{item.icon}</span>
                                    <span className="trd-detail-menu__body">
                                        <strong>{item.label}</strong>
                                        <small>{item.secondary}</small>
                                    </span>
                                    <span className="trd-detail-menu__meta">{item.primary}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </section>

                <section className="tw-detail-panel">
                    <button
                        type="button"
                        className="tw-mobile-back"
                        onClick={() => setMobileView('list')}
                    >
                        팀 선택
                    </button>
                    {selectedTeam && (
                        <div className="trd-mobile-detail-tabs" role="tablist" aria-label="팀 지원 상세 선택">
                            {detailMenuItems.map(item => (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={detailView === item.id}
                                    className={detailView === item.id ? 'trd-mobile-detail-tabs__item trd-mobile-detail-tabs__item--active' : 'trd-mobile-detail-tabs__item'}
                                    style={{ '--team-color': teamColor } as React.CSSProperties}
                                    onClick={() => setDetailView(item.id)}
                                >
                                    {item.icon}
                                    <span>{item.label}</span>
                                </button>
                            ))}
                        </div>
                    )}
                    {!selectedTeam ? (
                        <div className="tw-empty-detail">
                            <Building2 size={44} />
                            <strong>팀을 선택하세요.</strong>
                        </div>
                    ) : (
                        <>
                            <div className="tw-worker-hero">
                                <div className="tw-worker-hero__avatar" style={{ background: teamColor }}>{String(selectedTeam.name ?? '?').slice(0, 1)}</div>
                                <div className="tw-worker-hero__content">
                                    <div className="tw-worker-hero__title">
                                        <h2>{selectedTeam.name}</h2>
                                        <span className="tw-status">{billingScope === 'posted' ? '확정 기준' : '작성중 포함'}</span>
                                    </div>
                                    <div className="tw-worker-hero__meta">
                                        <span><CalendarDays size={15} />{startDate} ~ {endDate}</span>
                                        <span><BedDouble size={15} />숙소 {selectedStats.accommodationCount}</span>
                                        <span><CarFront size={15} />차량 {selectedStats.vehicleCount}</span>
                                        <span><CreditCard size={15} />카드 {selectedStats.cardCount}</span>
                                    </div>
                                </div>
                            </div>

                            <div className="tw-worker-stat-grid trd-stat-grid">
                                <div>
                                    <span>배정 숙소</span>
                                    <strong>{selectedStats.accommodationCount.toLocaleString('ko-KR')}</strong>
                                </div>
                                <div>
                                    <span>배정 차량</span>
                                    <strong>{selectedStats.vehicleCount.toLocaleString('ko-KR')}</strong>
                                </div>
                                <div>
                                    <span>배정 카드</span>
                                    <strong>{selectedStats.cardCount.toLocaleString('ko-KR')}</strong>
                                </div>
                                <div>
                                    <span>경비 건수</span>
                                    <strong>{selectedStats.expenseCount.toLocaleString('ko-KR')}</strong>
                                </div>
                            </div>

                            {detailView === 'summary' && (
                                <div
                                    className="tw-section-grid tw-section-grid--team-accent trd-summary-grid"
                                    style={{ '--team-color': teamColor } as React.CSSProperties}
                                >
                                    <section className="tw-detail-section">
                                        <h3><ReceiptText size={18} />월별 금액 요약</h3>
                                        <div className="trd-summary-list">
                                            <div><span>숙소비</span><strong>{formatCurrency(selectedSummary.accommodation)}</strong></div>
                                            <div><span>배정 숙소 월세</span><strong>{formatCurrency(selectedStats.accommodationRentTotal)}</strong></div>
                                            <div><span>개인숙소</span><strong>{formatCurrency(selectedSummary.privateRoom)}</strong></div>
                                            <div><span>전기/가스/수도/유선</span><strong>{formatCurrency(selectedSummary.electricity + selectedSummary.gas + selectedSummary.water + selectedSummary.internet)}</strong></div>
                                            <div><span>차량 렌트/리스/유지비</span><strong>{formatCurrency(getVehicleTotal(selectedSummary))}</strong></div>
                                            <div><span>배정 차량 고정비</span><strong>{formatCurrency(selectedStats.vehicleFixedTotal)}</strong></div>
                                            <div><span>카드 사용액</span><strong>{formatCurrency(selectedSummary.card)}</strong></div>
                                            <div><span>기타경비/후청구</span><strong>{formatCurrency(selectedStats.expenseTotal)}</strong></div>
                                            <div className="trd-summary-list__total"><span>정산 반영 합계</span><strong>{formatCurrency(selectedStats.total)}</strong></div>
                                        </div>
                                    </section>

                                    <section className="tw-detail-section">
                                        <h3><WalletCards size={18} />배정 현황</h3>
                                        <div className="tw-detail-grid">
                                            <DetailField label="팀명" value={asText(selectedTeam.name)} />
                                            <DetailField label="소속회사" value={asText((selectedTeam as any).companyName)} />
                                            <DetailField label="배정 숙소" value={`${selectedStats.accommodationCount.toLocaleString('ko-KR')}건`} />
                                            <DetailField label="배정 차량" value={`${selectedStats.vehicleCount.toLocaleString('ko-KR')}건`} />
                                            <DetailField label="배정 카드" value={`${selectedStats.cardCount.toLocaleString('ko-KR')}건`} />
                                            <DetailField label="경비내역" value={`${selectedStats.expenseCount.toLocaleString('ko-KR')}건`} />
                                        </div>
                                    </section>

                                    <section className="tw-output-section trd-wide-section">
                                        <div className="tw-output-section__header">
                                            <h3><FileText size={18} />월별 상세 금액</h3>
                                            <span>{selectedMonth}</span>
                                        </div>
                                        {renderCostLineTable(selectedCostLines, '선택한 팀의 월별 지원/경비 금액이 없습니다.')}
                                    </section>
                                </div>
                            )}

                            {detailView === 'accommodation' && (
                                <div className="trd-tab-stack">
                                    <section className="tw-output-section">
                                        <div className="tw-output-section__header">
                                            <h3><BedDouble size={18} />배정 숙소</h3>
                                            <span>{selectedAccommodationResources.length.toLocaleString('ko-KR')}건</span>
                                        </div>
                                        <div className="tw-output-table-wrap tw-output-table-wrap--v2">
                                            <table className="tw-output-table trd-ledger-table">
                                                <thead>
                                                    <tr>
                                                        <th>숙소명</th>
                                                        <th>주소</th>
                                                        <th>작업자</th>
                                                        <th>배정기간</th>
                                                        <th>상태</th>
                                                        <th className="tw-number">월 임대료</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {selectedAccommodationResources.length === 0 ? (
                                                        <tr>
                                                            <td colSpan={6} className="tw-table-empty">배정된 숙소가 없습니다.</td>
                                                        </tr>
                                                    ) : (
                                                        selectedAccommodationResources.map(resource => {
                                                            const firstAssignment = resource.assignments[0];
                                                            const accommodation = resource.accommodation;
                                                            return (
                                                                <tr key={firstAssignment?.accommodationId || accommodation?.id || firstAssignment?.id}>
                                                                    <td data-label="숙소명"><strong>{accommodation?.name || firstAssignment?.accommodationName || EMPTY_TEXT}</strong></td>
                                                                    <td data-label="주소" className="tw-truncate" title={accommodation?.address || ''}>{accommodation?.address || EMPTY_TEXT}</td>
                                                                    <td data-label="작업자">{resource.assignments.map(item => item.workerName || item.workerId || EMPTY_TEXT).join(', ')}</td>
                                                                    <td data-label="배정기간">{firstAssignment?.startDate || EMPTY_TEXT} ~ {firstAssignment?.endDate || '현재'}</td>
                                                                    <td data-label="상태">{firstAssignment?.status === 'ended' ? '종료' : '배정중'}</td>
                                                                    <td data-label="월 임대료" className="tw-number">{formatCurrency(resource.monthlyRent)}</td>
                                                                </tr>
                                                            );
                                                        })
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </section>

                                    <section className="tw-output-section">
                                        <div className="tw-output-section__header">
                                            <h3><ReceiptText size={18} />숙소 월 청구내역</h3>
                                            <span>{formatCurrency(selectedStats.accommodationTotal)}</span>
                                        </div>
                                        {renderCostLineTable(selectedCostLines.filter(line => line.source === '숙소'), '선택한 월의 숙소 청구내역이 없습니다.')}
                                    </section>
                                </div>
                            )}

                            {detailView === 'vehicle' && (
                                <div className="trd-tab-stack">
                                    <section className="trd-originals" aria-label="과태료 원본 빠른보기">
                                        <div className="tw-output-section__header"><h3><FileText size={18} />과태료 고지서</h3><span>{selectedMonth}</span></div>
                                        <div className="trd-originals__grid">
                                            {fineResources.map(({ doc, amount, expenses: fineExpenses }) => {
                                                return <div className="trd-originals__item trd-originals__fine" key={doc.id}>
                                                    <div><strong>{doc.vehiclePlate || '차량'}</strong><small>월 청구액 {formatCurrency(amount)}</small></div>
                                                    {fineExpenses.length > 0 ? <VehicleFinePhotos key={`${statementScope}:${doc.id}`} expenses={fineExpenses} vehiclePlate={doc.vehiclePlate || '차량'} triggerLabel="원본 보기" gallery onRemoved={() => setStatementRevision(value => value + 1)} />
                                                        : <span role="status">{isBusy || vehicleExpenses.month !== selectedMonth || vehicleExpenses.loading ? '불러오는 중…' : vehicleExpenses.error ? '조회 실패 · 새로고침해 주세요' : '연결된 고지서 없음'}</span>}
                                                </div>;
                                            })}
                                            {!fineResources.length && <p>{isBusy ? '과태료 정보를 불러오는 중…' : '선택한 달의 과태료가 없습니다.'}</p>}
                                        </div>
                                    </section>
                                    <section className="tw-output-section">
                                        <div className="tw-output-section__header">
                                            <h3><CarFront size={18} />배정 차량</h3>
                                            <span>{selectedVehicleResources.length.toLocaleString('ko-KR')}대</span>
                                        </div>
                                        <div className="tw-output-table-wrap tw-output-table-wrap--v2">
                                            <table className="tw-output-table trd-ledger-table">
                                                <thead>
                                                    <tr>
                                                        <th>차량번호</th>
                                                        <th>모델</th>
                                                        <th>계약구분</th>
                                                        <th>배정기간</th>
                                                        <th className="tw-number">월 고정비</th>
                                                        <th className="tw-number">월 청구액</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {selectedVehicleResources.length === 0 ? (
                                                        <tr>
                                                            <td colSpan={6} className="tw-table-empty">배정된 차량이 없습니다.</td>
                                                        </tr>
                                                    ) : (
                                                        selectedVehicleResources.map(resource => {
                                                            const vehicle = resource.vehicle;
                                                            const firstAssignment = resource.assignments[0];
                                                            return (
                                                                <tr key={resource.key}>
                                                                    <td data-label="차량번호"><strong>{vehicle?.licensePlate || firstAssignment?.vehiclePlate || EMPTY_TEXT}</strong></td>
                                                                    <td data-label="모델">{vehicle?.model || EMPTY_TEXT}</td>
                                                                    <td data-label="계약구분">{vehicle?.type || EMPTY_TEXT}</td>
                                                                    <td data-label="배정기간">{firstAssignment?.startDate || EMPTY_TEXT} ~ {firstAssignment?.endDate || '현재'}</td>
                                                                    <td data-label="월 고정비" className="tw-number">{formatCurrency(getVehicleMonthlyFee(vehicle, selectedMonth))}</td>
                                                                    <td data-label="월 청구액" className="tw-number">{formatCurrency(resource.monthlyBilling)}</td>
                                                                </tr>
                                                            );
                                                        })
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </section>

                                    <section className="tw-output-section">
                                        <div className="tw-output-section__header">
                                            <h3><ReceiptText size={18} />차량 월 청구내역</h3>
                                            <span>{formatCurrency(selectedStats.vehicleTotal)}</span>
                                        </div>
                                        <div className="tw-output-table-wrap tw-output-table-wrap--v2">
                                            <table className="tw-output-table trd-ledger-table">
                                                <thead>
                                                    <tr>
                                                        <th>차량</th>
                                                        <th>상태</th>
                                                        <th className="tw-number">렌트비</th>
                                                        <th className="tw-number">리스비</th>
                                                        <th className="tw-number">주유비</th>
                                                        <th className="tw-number">수리비</th>
                                                        <th className="tw-number">통행료</th>
                                                        <th className="tw-number">과태료</th>
                                                        <th className="tw-number">기타</th>
                                                        <th className="tw-number">합계</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {selectedVehicleDocs.length === 0 ? (
                                                        <tr>
                                                            <td colSpan={10} className="tw-table-empty">선택한 월의 차량 청구내역이 없습니다.</td>
                                                        </tr>
                                                    ) : (
                                                        selectedVehicleDocs.map(doc => {
                                                            const breakdown = summarizeVehicleBillingCosts(doc);
                                                            return (
                                                                <tr key={doc.id}>
                                                                    <td data-label="차량"><strong>{doc.vehiclePlate || EMPTY_TEXT}</strong></td>
                                                                    <td data-label="상태">{getBillingStatusLabel(doc.status)}</td>
                                                                    <td data-label="렌트비" className="tw-number">{formatCurrency(breakdown.rent)}</td>
                                                                    <td data-label="리스비" className="tw-number">{formatCurrency(breakdown.lease)}</td>
                                                                    <td data-label="주유비" className="tw-number">{formatCurrency(breakdown.fuel)}</td>
                                                                    <td data-label="수리비" className="tw-number">{formatCurrency(breakdown.repair)}</td>
                                                                    <td data-label="통행료" className="tw-number">{formatCurrency(breakdown.toll)}</td>
                                                                    <td data-label="과태료" className="tw-number">
                                                                        <div>{formatCurrency(breakdown.fine)}</div>
                                                                    </td>
                                                                    <td data-label="기타" className="tw-number">{formatCurrency(breakdown.other)}</td>
                                                                    <td data-label="합계" className="tw-number"><strong>{formatCurrency(breakdown.total)}</strong></td>
                                                                </tr>
                                                            );
                                                        })
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </section>
                                </div>
                            )}

                            {detailView === 'card' && (
                                <div className="trd-tab-stack">
                                    <section className="trd-originals" aria-label="카드 원본 빠른보기">
                                        <div className="tw-output-section__header"><h3><FileText size={18} />카드 사용내역서 원본</h3><span>{selectedMonth}</span></div>
                                        <div className="trd-originals__grid trd-originals__grid--cards">
                                            {selectedCardResources.filter(resource => resource.statementPaths.length > 0 || resource.transactions.length > 0).map(resource => <article
                                                key={`${statementScope}:${resource.key}`} className="trd-card-original">
                                                <header><CreditCard size={22} /><div><strong>{resource.card?.name || resource.cardLabel}</strong>
                                                    <small>{resource.card?.last4 ? `끝번호 ${resource.card.last4} · ` : ''}월 청구액 {formatCurrency(resource.monthlyBilling)}</small></div></header>
                                                <div className="trd-card-original__photos">
                                                    {resource.statementPaths.slice(0, 3).map(path => <button type="button" key={path} disabled={isBusy}
                                                        aria-label={`${resource.card?.name || resource.cardLabel} ${getCardStatementFileName(path)} 원본 보기`}
                                                        onClick={() => setStatementSelection({ scope: statementScope, key: resource.key, path })}>
                                                        <CardStatementThumbnail path={path} label={getCardStatementFileName(path)} />
                                                        <span>{getCardStatementFileName(path)}</span>
                                                    </button>)}
                                                </div>
                                                <div className="trd-card-original__actions">
                                                    <button type="button" disabled={isBusy || !resource.statementPaths.length}
                                                        aria-label={`${resource.card?.name || resource.cardLabel} 카드 원본 보기`}
                                                        onClick={() => setStatementSelection({ scope: statementScope, key: resource.key })}>
                                                        원본 {resource.statementPaths.length}개 보기</button>

                                                </div>
                                                <TeamCardStatementDetails inline yearMonth={selectedMonth} cardId={resource.cardId}
                                                    cardLast4={resource.card?.last4 || ''} cardName={resource.card?.name || resource.cardLabel}
                                                    paths={resource.statementPaths} transactions={resource.transactions} dateRanges={resource.dateRanges} />
                                            </article>)}
                                            {cardStatus ? <p role="status">{cardStatus}</p> : !selectedCardResources.some(resource => resource.statementPaths.length > 0) && <p>선택한 달에 연결된 카드 원본이 없습니다.</p>}
                                        </div>
                                    </section>
                                    <section className="tw-output-section">
                                        <div className="tw-output-section__header">
                                            <h3><CreditCard size={18} />배정 카드</h3>
                                            <span>{selectedCardResources.length.toLocaleString('ko-KR')}장</span>
                                        </div>
                                        <div className="tw-output-table-wrap tw-output-table-wrap--v2">
                                            <table className="tw-output-table trd-ledger-table">
                                                <thead>
                                                    <tr>
                                                        <th>카드명</th>
                                                        <th>카드번호</th>
                                                        <th>발급사</th>
                                                        <th>배정기간</th>
                                                        <th>상태</th>
                                                        <th className="tw-number">월 사용액</th>
                                                        <th>사용내역서</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {selectedCardResources.length === 0 ? (
                                                        <tr>
                                                            <td colSpan={7} className="tw-table-empty">배정된 카드가 없습니다.</td>
                                                        </tr>
                                                    ) : (
                                                        selectedCardResources.map(resource => {
                                                            const card = resource.card;
                                                            const firstAssignment = resource.assignments[0];
                                                            return (
                                                                <tr key={resource.key}>
                                                                    <td data-label="카드명"><strong>{card?.name || resource.cardLabel || EMPTY_TEXT}</strong></td>
                                                                    <td data-label="카드번호">{card?.maskedNumber || (card?.last4 ? `**** ${card.last4}` : EMPTY_TEXT)}</td>
                                                                    <td data-label="발급사">{card?.issuer || EMPTY_TEXT}</td>
                                                                    <td data-label="배정기간">{firstAssignment?.startDate || EMPTY_TEXT} ~ {firstAssignment?.endDate || '현재'}</td>
                                                                    <td data-label="상태">{getCardStatusLabel(card?.status)}</td>
                                                                    <td data-label="월 사용액" className="tw-number">{formatCurrency(resource.monthlyBilling)}</td>
                                                                    <td data-label="사용내역서" className="trd-statement-cell">
                                                                        <div className="trd-statement-actions">
                                                                            <div className="trd-statement-actions__buttons">
                                                                                <button type="button" disabled={!resource.statementPaths.length || isBusy}
                                                                                    onClick={() => setStatementSelection({ scope: statementScope, key: resource.key })}>
                                                                                    원본 보기
                                                                                </button>
                                                                                <button type="button" disabled={isBusy || (!resource.statementPaths.length && !resource.transactions.length)}
                                                                                    onClick={() => setStatementSelection({ scope: statementScope, key: resource.key, view: 'details' })}>사용 상세 보기</button>
                                                                            </div>
                                                                            <small>{resource.statementPaths.length ? `${resource.statementPaths.length}개 파일` : cardStatus || '등록된 파일 없음'}</small>
                                                                        </div>
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </section>

                                    <section className="tw-output-section">
                                        <div className="tw-output-section__header">
                                            <h3><ReceiptText size={18} />카드 월 청구내역</h3>
                                            <span>{formatCurrency(selectedStats.cardTotal)}</span>
                                        </div>
                                        {renderCostLineTable(selectedCostLines.filter(line => line.source === '카드'), '선택한 월의 카드 사용내역이 없습니다.')}
                                    </section>
                                </div>
                            )}

                            {detailView === 'expense' && (
                                <section className="tw-output-section">
                                    <div className="tw-output-section__header">
                                        <h3><ReceiptText size={18} />경비 / 후청구 내역</h3>
                                        <span>{selectedClaims.length.toLocaleString('ko-KR')}건</span>
                                    </div>
                                    <div className="tw-output-table-wrap tw-output-table-wrap--v2">
                                        <table className="tw-output-table trd-ledger-table">
                                            <thead>
                                                <tr>
                                                    <th>날짜</th>
                                                    <th>구분</th>
                                                    <th>상대팀</th>
                                                    <th>현장</th>
                                                    <th>결제</th>
                                                    <th>항목</th>
                                                    <th>내용</th>
                                                    <th>상태</th>
                                                    <th className="tw-number">금액</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {selectedClaims.length === 0 ? (
                                                    <tr>
                                                        <td colSpan={9} className="tw-table-empty">선택한 월의 경비/후청구 내역이 없습니다.</td>
                                                    </tr>
                                                ) : (
                                                    selectedClaims.map(claim => {
                                                        const direction = getExpenseDirection(claim, selectedTeam);
                                                        const counterparty = direction === '내야 할 후청구'
                                                            ? claim.payerTeamName
                                                            : direction === '받을 후청구'
                                                                ? claim.chargeToTeamName
                                                                : direction === '사무실경비'
                                                                    ? '사무실'
                                                                    : '청구대상 없음';
                                                        return (
                                                            <tr key={claim.id}>
                                                                <td data-label="날짜">{claim.date}</td>
                                                                <td data-label="구분"><span className="trd-expense-direction">{direction}</span></td>
                                                                <td data-label="상대팀">{counterparty || EMPTY_TEXT}</td>
                                                                <td data-label="현장" className="tw-truncate" title={claim.siteName || ''}>{claim.siteName || EMPTY_TEXT}</td>
                                                                <td data-label="결제">{claim.cardLabel || '현찰'}</td>
                                                                <td data-label="항목">{getCategoryLabel(claim.category, allCategoryOptions)}</td>
                                                                <td data-label="내용" className="tw-truncate" title={claim.description}>{claim.description}</td>
                                                                <td data-label="상태">{getStatusLabel(claim.status)}</td>
                                                                <td data-label="금액" className="tw-number">{formatCurrency(claim.amount)}</td>
                                                            </tr>
                                                        );
                                                    })
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </section>
                            )}
                        </>
                    )}
                </section>
            </main>
            {statementResource && (statementSelection?.view === 'details' ? <TeamCardStatementDetails
                key={`${statementScope}:${statementResource.key}:details`} yearMonth={selectedMonth} cardId={statementResource.cardId}
                cardLast4={statementResource.card?.last4 || ''} cardName={statementResource.card?.name || statementResource.cardLabel}
                paths={statementResource.statementPaths} transactions={statementResource.transactions} dateRanges={statementResource.dateRanges}
                onClose={() => setStatementSelection(null)} /> : (
                <CardStatementFilesDialog
                    key={`${statementScope}:${statementResource.key}:original`}
                    paths={statementResource.statementPaths}
                    initialPath={statementSelection?.path}
                    title={`${statementResource.card?.name || statementResource.cardLabel} 사용내역서 원본`}
                    onRemoved={() => { setStatementRevision(value => value + 1); void loadResourceData(); }}
                    showDetailsLink={false}
                    onClose={() => setStatementSelection(null)}
                />
            ))}
        </div>
    );
};

export default TeamResourceDetailPage;
