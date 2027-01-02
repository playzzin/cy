import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Swal from 'sweetalert2';
import {useDeskRange} from '../../features/ai-workspace/LiveDeskLauncher';
import { useTeamSettlementAccordion } from '../../hooks/useTeamSettlementAccordion';
import { TeamMobileDisclosure, TeamMobileSummary, useTeamMobile } from '../../components/team-mobile/TeamMobileUI';
import { TeamSettlementDisclosure } from '../../components/payroll/TeamSettlementDisclosure';
import './TeamSettlementPage.css';
import { useTeamSettlementAccess } from '../../hooks/useTeamSettlementAccess';
import { useUnsavedRequestGuard } from '../../hooks/useUnsavedRequestGuard';
import CompanyTeamSelector from '../../components/common/CompanyTeamSelector';
import { loadSettlementTeams } from './loadSettlementTeams';
import { calculateTeamSettlementOfficeExpense, LEGACY_TEAM_SETTLEMENT_OFFICE_RATES } from '../../utils/teamSettlementOfficeExpense';
import { TeamSettlementOfficeExpenseDetail } from '../../components/payroll/TeamSettlementOfficeExpenseDetail';
import { TeamSettlementInvoiceDetail } from '../../components/payroll/TeamSettlementInvoiceDetail';
import TeamWorkbookStatementDialog from '../../components/payroll/TeamWorkbookStatementDialog';
import { CurrencyInput } from '../../components/common/CurrencyInput';
import {
  TeamSettlementWorkspaceHeader,
  type TeamSettlementSaveState
} from '../../components/payroll/TeamSettlementWorkspaceHeader';
import { TeamSettlementAccommodationDetail } from '../../components/payroll/TeamSettlementAccommodationDetail';
import { buildTeamSettlementAccommodationDetail, type AccommodationAddressReference } from '../../utils/teamSettlementAccommodationDetail';
import { accommodationService } from '../../services/accommodationService';
import { getTeamSettlementAccommodationBillings } from '../../services/teamSettlementAccommodationService';
import { cardBillingService } from '../../services/cardBillingService';
import { useLocation, useSearchParams } from 'react-router-dom';
import { TableProperties } from 'lucide-react';
import { dailyReportService, type DailyReportWorkerRow } from '../../services/dailyReportService';
import { laborExchangeService, type LaborExchangeItem, type TeamExchangeSummary } from '../../services/laborExchangeService';
import { teamExpenseLedgerService } from '../../services/teamExpenseLedgerService';
import { teamExpenseCategoryService } from '../../services/teamExpenseCategoryService';
import type { Team } from '../../services/teamService';
import { teamSettlementService, type TeamSettlementSupportDetailRow } from '../../services/teamSettlementService';
import { TeamSettlementConflictError } from '../../types/teamSettlement';
import { vehicleBillingService } from '../../services/vehicleBillingService';
import { reviewTeamSettlementChanges } from '../../utils/reviewTeamSettlementChanges';
import { supportRateService, type SupportRate } from '../../services/supportRateService';
import { toast } from '../../utils/swal';
import {
  createTeamSettlementDraftFingerprint,
  getTeamSettlementConfirmationIssues,
  stripSupportOriginalLines,
  TeamSettlementReviewCancelledError
} from '../../utils/teamSettlementDraft';
import {
  getTeamSettlementSupportDetailConsistency,
  resolveTeamSettlementSupportDetails
} from '../../utils/teamSettlementSupportDetails';
import {
  buildTeamSettlementTransactionSummary,
  formatTeamSettlementSummaryManDay
} from '../../utils/teamSettlementTransactionSummary';
import { DEFAULT_SUPPORT_UNIT_PRICE } from '../../utils/teamSettlementSupportRateOverrides';
import { formatTeamSettlementMemo } from '../../utils/teamSettlementMemo';
import { groupTeamSettlementAdditions } from '../../utils/teamSettlementAdditionGroups';
import { formatTeamSettlementCategory } from '../../utils/teamSettlementLabels';
import { buildTeamSettlementExpenseEntries, compareTeamSettlementExpenses, getTeamSettlementExpenseDetail } from '../../utils/teamSettlementExpenses';
import type { AccommodationBillingDocument } from '../../types/accommodationBilling';
import type { CardBillingDocument } from '../../types/cardBilling';
import type {
  TeamSettlementAdditionItem,
  TeamSettlementDeductionItem,
  TeamSettlementDocument,
  TeamSettlementPurchaseItem,
  TeamSettlementSalesItem,
  TeamSettlementWorkKind
} from '../../types/teamSettlement';
import type { VehicleBillingDocument } from '../../types/vehicleBilling';
import type { TeamExpenseClaim } from '../../types/teamExpenseLedger';

type LoadState =
  | { status: 'idle' }
  | { status: 'loading'; scope: string }
  | { status: 'error'; scope: string; message: string };

const EMPTY_DAILY_DETAIL_ROWS: DailyReportWorkerRow[] = [];
const EMPTY_SUPPORT_DETAIL_ROWS: TeamSettlementSupportDetailRow[] = [];

const buildDefaultYearMonth = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
};

const parseYearMonthValue = (value: string): { year: number; month: number } => {
  const now = new Date();
  const fallback = { year: now.getFullYear(), month: now.getMonth() + 1 };
  const matched = /^(\d{4})-(\d{2})$/.exec(String(value ?? '').trim());
  if (!matched) return fallback;

  const year = Number(matched[1]);
  const month = Number(matched[2]);
  return {
    year: Number.isFinite(year) ? year : fallback.year,
    month: Number.isFinite(month) && month >= 1 && month <= 12 ? month : fallback.month
  };
};

const DEFAULT_TEAM_BUTTON_COLOR = '#a62332';

const normalizeHexColor = (value?: string | null): string | null => {
  const trimmed = String(value ?? '').trim();
  const withoutHash = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;

  if (/^[0-9a-fA-F]{6}$/.test(withoutHash)) return `#${withoutHash.toLowerCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(withoutHash)) {
    return `#${withoutHash
      .split('')
      .map((char) => `${char}${char}`)
      .join('')
      .toLowerCase()}`;
  }

  return null;
};

const hexToRgb = (hex: string): { r: number; g: number; b: number } | null => {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;

  const value = normalized.slice(1);
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16)
  };
};

const getReadableTextColor = (hex: string): string => {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#ffffff';
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.55 ? '#0f172a' : '#ffffff';
};

type TeamSettlementAccentStyle = React.CSSProperties & {
  '--team-settlement-accent': string;
  '--team-settlement-accent-contrast': string;
  '--team-settlement-accent-soft': string;
  '--team-settlement-accent-soft-strong': string;
  '--team-settlement-accent-border': string;
};

const getTeamSettlementAccentStyle = (color: string | null | undefined): TeamSettlementAccentStyle => {
  const accent = normalizeHexColor(color) ?? DEFAULT_TEAM_BUTTON_COLOR;
  const rgb = hexToRgb(accent) ?? { r: 79, g: 70, b: 229 };

  return {
    '--team-settlement-accent': accent,
    '--team-settlement-accent-contrast': getReadableTextColor(accent),
    '--team-settlement-accent-soft': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.07)`,
    '--team-settlement-accent-soft-strong': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.14)`,
    '--team-settlement-accent-border': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.38)`,
  };
};

const buildLocalId = (prefix: string): string => {
  const rand = Math.random().toString(16).slice(2);
  return `${prefix}_${Date.now()}_${rand}`;
};

const formatCurrency = (value: number): string => {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('ko-KR').format(safe);
};

const formatManDay1 = (value: number): string => {
  const safe = Number.isFinite(value) ? value : 0;
  return (Math.round(safe * 10) / 10).toFixed(1);
};

const safeAverage = (numerator: number, denominator: number): number | null => {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) return null;
  if (denominator <= 0) return null;
  return numerator / denominator;
};

const formatAverageCurrency = (value: number | null): string => {
  if (value === null) return '-';
  return `${formatCurrency(Math.round(value))}원`;
};


const safeNumber = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const cleaned = value.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
};

const normalizeRateLookupKey = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toLowerCase();

const isEditable = (doc: TeamSettlementDocument | null): boolean => {
  return Boolean(doc && !doc.confirmedAt);
};

const getKindBadgeClassName = (kind: TeamSettlementWorkKind): string => {
  if (kind === '도급') return 'bg-indigo-50 border-indigo-200';
  if (kind === '직영') return 'bg-emerald-50 border-emerald-200';
  return 'bg-amber-50 border-amber-200';
};

const EmptySettlementTableRow: React.FC<{ colSpan: number; message?: string }> = ({
  colSpan,
  message = '내역이 없습니다.'
}) => (
  <tr>
    <td className="border border-slate-200 bg-slate-50/60 px-3 py-6 text-center text-sm text-slate-500" colSpan={colSpan}>
      {message}
    </td>
  </tr>
);

const SUPPORT_SALES_ORIGINS = ['support_outgoing', 'support_fee_outgoing', '내부지원간곳', '외부지원간곳'];
const SUPPORT_PURCHASE_ORIGINS = ['support_incoming', 'support_fee_incoming', '내부지원온곳', '외부지원온곳'];
const SUPPORT_SETTLEMENT_ORIGINS = ['support_fee_outgoing', 'support_fee_incoming', '내부지원간곳', '외부지원간곳', '내부지원온곳', '외부지원온곳'];
const SUPPORT_RATE_OVERRIDE_STORAGE_PREFIX = 'support-team-payment-rate-overrides-v1';
const MERGED_SUPPORT_AGGREGATE_PREFIX = 'merged::';

const isSupportSalesOrigin = (origin: unknown): boolean => SUPPORT_SALES_ORIGINS.includes(String(origin));
const isSupportPurchaseOrigin = (origin: unknown): boolean => SUPPORT_PURCHASE_ORIGINS.includes(String(origin));
const isSupportOrigin = (origin: unknown): boolean => isSupportSalesOrigin(origin) || isSupportPurchaseOrigin(origin);
const isSupportSettlementOrigin = (origin: unknown): boolean => SUPPORT_SETTLEMENT_ORIGINS.includes(String(origin));

type SupportMonthlyRateOverrides = {
  bulkSupportRate?: number;
  bulkRate?: number;
  supportTeamRates: Record<string, number>;
  supportAggregateRates: Record<string, number>;
  supportSiteRates: Record<string, number>;
  teamRates: Record<string, number>;
  aggregateRates: Record<string, number>;
  siteRates: Record<string, number>;
};

type SupportRateOverrideContext = {
  direction: TeamSettlementSupportDetailRow['direction'];
  viewTeamId?: string;
  viewTeamName?: string;
  settlementTeamId?: string;
  settlementTeamName?: string;
  siteId?: string;
};

const normalizeSupportIdentity = (value: unknown): string =>
  String(value ?? '').replace(/\(.*?\)/g, '').replace(/\s+/g, '').trim();

const getRateOverrideStorageKey = (yearMonth: string): string =>
  `${SUPPORT_RATE_OVERRIDE_STORAGE_PREFIX}:${yearMonth}`;

const toPositiveRate = (value: unknown): number | null => {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string'
      ? Number(value.replace(/,/g, ''))
      : NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed);
};

const normalizeRateOverrides = (value: Partial<SupportMonthlyRateOverrides> | undefined): SupportMonthlyRateOverrides => {
  const normalizeRateMap = (raw: unknown): Record<string, number> => {
    if (!raw || typeof raw !== 'object') return {};
    return Object.entries(raw as Record<string, unknown>).reduce<Record<string, number>>((acc, [key, rate]) => {
      const parsed = toPositiveRate(rate);
      if (parsed) acc[key] = parsed;
      return acc;
    }, {});
  };

  return {
    bulkSupportRate: toPositiveRate(value?.bulkSupportRate) ?? undefined,
    bulkRate: toPositiveRate(value?.bulkRate) ?? undefined,
    supportTeamRates: normalizeRateMap(value?.supportTeamRates),
    supportAggregateRates: normalizeRateMap(value?.supportAggregateRates),
    supportSiteRates: normalizeRateMap(value?.supportSiteRates),
    teamRates: normalizeRateMap(value?.teamRates),
    aggregateRates: normalizeRateMap(value?.aggregateRates),
    siteRates: normalizeRateMap(value?.siteRates)
  };
};

const loadRateOverrides = (yearMonth: string): SupportMonthlyRateOverrides => {
  if (typeof window === 'undefined' || !yearMonth) return normalizeRateOverrides(undefined);
  try {
    const raw = window.localStorage.getItem(getRateOverrideStorageKey(yearMonth));
    if (!raw) return normalizeRateOverrides(undefined);
    return normalizeRateOverrides(JSON.parse(raw) as Partial<SupportMonthlyRateOverrides>);
  } catch (error) {
    console.warn('[TeamSettlementPage] support rate override load failed:', error);
    return normalizeRateOverrides(undefined);
  }
};

const saveRateOverrides = (yearMonth: string, overrides: SupportMonthlyRateOverrides): void => {
  if (typeof window === 'undefined' || !yearMonth) return;
  try {
    window.localStorage.setItem(getRateOverrideStorageKey(yearMonth), JSON.stringify(normalizeRateOverrides(overrides)));
  } catch (error) {
    console.warn('[TeamSettlementPage] support rate override save failed:', error);
  }
};

const parseMoneyInput = (value: string): number => {
  const parsed = Number(String(value ?? '').replace(/[^0-9.-]/g, ''));
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.round(parsed));
};

const getSupportSettlementMergeKey = (
  direction: string,
  settlementTeamId?: string,
  settlementTeamName?: string
): string => [
  direction,
  normalizeSupportIdentity(settlementTeamId) || normalizeSupportIdentity(settlementTeamName) || 'unknown-settlement'
].join('::');

const getSupportAggregateId = (
  direction: string,
  viewTeamId?: string,
  viewTeamName?: string,
  settlementTeamId?: string,
  settlementTeamName?: string
): string => [
  direction,
  normalizeSupportIdentity(viewTeamId) || normalizeSupportIdentity(viewTeamName) || 'unknown-view',
  normalizeSupportIdentity(settlementTeamId) || normalizeSupportIdentity(settlementTeamName) || 'unknown'
].join('::');

const getSupportMonthlySiteRateKey = (aggregateId: string, siteId: string): string =>
  `${aggregateId}::${siteId}`;

const formatSalesOrigin = (origin: TeamSettlementSalesItem['origin']): string => {
  if (origin === 'daily_report') return '출력';
  if (origin === 'support_client_site') return '지원정산';
  if (origin === 'tax_invoice') return '계산서';
  if (origin === '내부지원간곳') return '내부간곳';
  if (origin === '외부지원간곳') return '외부간곳';
  if (origin === 'support_fee_outgoing') return '지원매출';
  return '수기';
};

const formatPurchaseOrigin = (origin: TeamSettlementPurchaseItem['origin']): string => {
  if (origin === 'daily_report') return '출력';
  if (origin === '내부지원온곳') return '내부온곳';
  if (origin === '외부지원온곳') return '외부온곳';
  if (origin === 'support_fee_incoming') return '지원매입';
  return '수기';
};

const formatAdditionOrigin = (origin: TeamSettlementAdditionItem['origin']): string => {
  if (origin === 'team_expense_claim') return '경비';
  if (origin === 'daily_advance_recruiter_fee') return '청구서';
  if (origin === 'manual') return '수기';
  return '수기';
};

const formatDeductionOrigin = (origin: TeamSettlementDeductionItem['origin']): string => {
  if (origin === 'team_expense_claim') return '경비';
  if (origin === 'office_expense') return '사무실비';
  if (origin === 'daily_wage_payroll' || origin === 'monthly_wage_payroll' || origin === 'service_team_payroll' || origin === 'daily_advance_recruiter_fee') return '급여';
  if (origin === 'daily_advance_invoice') return '대납청구';
  if (origin === 'accommodation_billing') return '숙소';
  if (origin === 'vehicle_billing') return '차량';
  if (origin === 'card_billing') return '카드';
  return '수기';
};

type DeductionGroupDefinition = {
  key: string;
  title: string;
  description: string;
  origins: TeamSettlementDeductionItem['origin'][];
  showWhenEmpty?: boolean;
};

type DeductionGroup = DeductionGroupDefinition & {
  items: TeamSettlementDeductionItem[];
  displayItems: DeductionDisplayItem[];
  totalAmount: number;
};

type DeductionDisplayItem = TeamSettlementDeductionItem & {
  isAggregate?: boolean;
  itemCount?: number;
  officeExpenseKind?: '직영' | '도급';
  isOfficeExpenseAdjustment?: boolean;
};

const PAYROLL_DEDUCTION_ORIGIN_ORDER: Partial<Record<TeamSettlementDeductionItem['origin'], number>> = {
  monthly_wage_payroll: 1,
  daily_wage_payroll: 2,
  service_team_payroll: 3,
  daily_advance_recruiter_fee: 4,
  daily_advance_invoice: 0
};

const EXPENSE_DEDUCTION_ORIGIN_ORDER: Partial<Record<TeamSettlementDeductionItem['origin'], number>> = {
  accommodation_billing: 1,
  vehicle_billing: 2,
  card_billing: 3,
  team_expense_claim: 4
};

const EXPENSE_DEDUCTION_ORIGINS: TeamSettlementDeductionItem['origin'][] = [
  'accommodation_billing',
  'vehicle_billing',
  'card_billing',
  'team_expense_claim'
];
const EXPENSE_GROUP_AGGREGATE_PREFIX = 'deduction-aggregate:expense:';
const EXPENSE_GROUP_AGGREGATE_ALL_ID = `${EXPENSE_GROUP_AGGREGATE_PREFIX}all`;

const getDeductionSourceSummaryLabel = (origin: TeamSettlementDeductionItem['origin']): string => {
  if (origin === 'vehicle_billing') return '차량경비';
  if (origin === 'accommodation_billing') return '숙소비';
  if (origin === 'card_billing') return '카드비';
  if (origin === 'team_expense_claim') return '경비';
  if (origin === 'office_expense') return '사무실비';
  if (origin === 'daily_wage_payroll') return '일급제';
  if (origin === 'monthly_wage_payroll') return '월급제';
  if (origin === 'service_team_payroll') return '용역팀';
  return formatDeductionOrigin(origin);
};

const buildDeductionDisplayItems = (
  groupKey: string,
  items: TeamSettlementDeductionItem[],
  sales: TeamSettlementSalesItem[] = []
): DeductionDisplayItem[] => {
  if (groupKey === 'office_expense') {
    return items.flatMap((item): DeductionDisplayItem[] => {
      if (item.source !== 'auto') return [item];
      const rates = item.officeExpenseRates ?? LEGACY_TEAM_SETTLEMENT_OFFICE_RATES;
      const rows: DeductionDisplayItem[] = (['직영', '도급'] as const).map((kind) => {
        const detail = calculateTeamSettlementOfficeExpense(sales.filter(sale => sale.kind === kind), rates);
        const rate = kind === '직영' ? rates.direct : rates.contract;
        return {
          ...item,
          id: `${item.id}:${kind}`,
          category: `${kind} 사무실비`,
          amount: detail.totalAmount,
          memo: `${detail.totalManDay}공수 × ${formatCurrency(rate)}원`,
          officeExpenseKind: kind
        };
      });
      // Display-only rows must reconcile to the saved deduction without changing it.
      const difference = safeNumber(item.amount) - rows.reduce((sum, row) => sum + row.amount, 0);
      if (difference !== 0) {
        rows.push({
          ...item,
          id: `${item.id}:saved-difference`,
          category: '저장 금액 차이',
          amount: difference,
          memo: '저장된 사무실비와 공수별 계산 합계의 차액',
          isOfficeExpenseAdjustment: true
        });
      }
      return rows;
    });
  }
  if (groupKey !== 'expense') return items;
  if (items.length === 0) return [];

  return EXPENSE_DEDUCTION_ORIGINS.flatMap((origin): DeductionDisplayItem[] => {
    const originItems = items.filter((item) => item.origin === origin);
    if (originItems.length === 0) return [];

    const amount = originItems.reduce((sum, x) => sum + safeNumber(x.amount), 0);
    const originLabel = formatDeductionOrigin(origin);
    return [{
      ...originItems[0],
      id: `${EXPENSE_GROUP_AGGREGATE_PREFIX}${origin}`,
      source: 'auto',
      origin,
      category: `${originLabel} 전체`,
      amount,
      memo: `${originItems.length}건`,
      isAggregate: true,
      itemCount: originItems.length
    }];
  });
};

const getDeductionDisplayOriginLabel = (item: DeductionDisplayItem): string => {
  if (item.officeExpenseKind) return item.officeExpenseKind;
  if (item.isOfficeExpenseAdjustment) return '차액';
  if (item.id.startsWith(EXPENSE_GROUP_AGGREGATE_PREFIX)) return formatDeductionOrigin(item.origin);
  return item.isAggregate ? getDeductionSourceSummaryLabel(item.origin) : formatDeductionOrigin(item.origin);
};

const DEDUCTION_GROUP_DEFINITIONS: DeductionGroupDefinition[] = [
  {
    key: 'office_expense',
    title: '사무실비',
    description: '도급·직영 공수 기준 사무실비',
    origins: ['office_expense'],
    showWhenEmpty: true
  },
  {
    key: 'payroll',
    title: '대납청구비',
    description: '대납청구서 인원별 청구금액 공제',
    origins: ['daily_advance_invoice', 'monthly_wage_payroll', 'daily_wage_payroll', 'service_team_payroll', 'daily_advance_recruiter_fee'],
    showWhenEmpty: true
  },
  {
    key: 'expense',
    title: '경비',
    description: '차량·숙소·카드·경비 청구 공제',
    origins: EXPENSE_DEDUCTION_ORIGINS,
    showWhenEmpty: true
  },
  {
    key: 'manual',
    title: '기타공제',
    description: '항목·금액·비고를 직접 입력하는 공제',
    origins: ['manual'],
    showWhenEmpty: true
  }
];

const KINDS: TeamSettlementWorkKind[] = ['도급', '직영', '지원'];

type SettlementDirection = 'sales' | 'purchase';

type SettlementUnifiedOrigin = TeamSettlementSalesItem['origin'] | TeamSettlementPurchaseItem['origin'];

type SettlementUnifiedLine = {
  id: string;
  direction: SettlementDirection;
  source: 'auto' | 'manual';
  origin: SettlementUnifiedOrigin;
  originLabel: string;
  kind: TeamSettlementWorkKind;
  siteId?: string;
  siteName: string;
  counterTeamId?: string;
  counterTeamName?: string;
  manDay: number;
  quantity?: number;
  amount: number;
  memo?: string;
};

type SiteSkkumiRow = {
  siteName: string;
  quantity: number;
  manDay: number;
  amount: number;
};

type LineDetailRow = {
  id: string;
  date: string;
  siteId?: string;
  siteName: string;
  workerName: string;
  workerTeamName: string;
  manDay: number;
  unitPrice: number;
  amount: number;
  supportDirection?: TeamSettlementSupportDetailRow['direction'];
  counterTeamId?: string;
  counterTeamName?: string;
};

type ExpenseAggregateDetailChildRow = {
  date?: string;
  subject?: string;
  label: string;
  category?: string;
  amount: number;
  note?: string;
  allocation?: string;
};

type ExpenseAggregateDetailRow = {
  key: string;
  origin: TeamSettlementDeductionItem['origin'];
  originLabel: string;
  subject: string;
  category: string;
  amount: number;
  memo?: string;
  details: ExpenseAggregateDetailChildRow[];
};

type SupportRateMissingRow = {
  key: string;
  directionLabel: string;
  siteName: string;
  counterTeamName: string;
  manDay: number;
  currentRate: number;
  reason: string;
};

type SettlementAmountMissingRow = {
  key: string;
  kind: TeamSettlementWorkKind;
  originLabel: string;
  siteName: string;
  manDay: number;
  amount: number;
  reason: string;
};

type SourceDataValidationIssue = {
  code: string;
  message: string;
  severity: 'error' | 'warning';
  targetId: string;
};

type DeductionSourceData = {
  accommodationDocs: AccommodationBillingDocument[];
  vehicleDocs: VehicleBillingDocument[];
  cardDocs: CardBillingDocument[];
  teamExpenseClaims: TeamExpenseClaim[];
};
const createEmptyDeductionSourceData = (): DeductionSourceData => ({
  accommodationDocs: [], vehicleDocs: [], cardDocs: [], teamExpenseClaims: []
});

const buildMonthRange = (yearMonth: string): { startDate: string; endDate: string } => {
  const [y, m] = String(yearMonth).split('-');
  const year = Number(y);
  const month = Number(m);
  const safeYear = Number.isFinite(year) ? year : new Date().getFullYear();
  const safeMonth = Number.isFinite(month) ? month : new Date().getMonth() + 1;

  const start = new Date(safeYear, safeMonth - 1, 1);
  const end = new Date(safeYear, safeMonth, 0);

  const toIsoDate = (d: Date) => {
    const yy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };

  return { startDate: toIsoDate(start), endDate: toIsoDate(end) };
};

export const TeamSettlementPage: React.FC<{
  initialMonth?: string;
  initialTeamId?: string;
  onOpenOfficeFees?: (month: string, teamId: string) => void;
}> = ({ initialMonth, initialTeamId, onOpenOfficeFees }) => {
  const isTeamMobile = useTeamMobile();
  const { canWrite, loading: accessLoading } = useTeamSettlementAccess();
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamListState, setTeamListState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [teamListRetry, setTeamListRetry] = useState(0);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [yearMonth, setYearMonth] = useState<string>(initialMonth ?? buildDefaultYearMonth());
  useDeskRange(yearMonth,selectedTeamId);
  const scopeKey = `${selectedTeamId}:${yearMonth}`;
  const settlementScope = useRef(scopeKey);
  settlementScope.current = scopeKey;
  const [loadedDoc, setDoc] = useState<TeamSettlementDocument | null>(null);
  const [requestState, setLoadState] = useState<LoadState>({ status: 'idle' });
  const loadState = requestState.status === 'idle' || requestState.scope === scopeKey
    ? requestState : { status: 'idle' as const };
  const doc = !accessLoading && loadState.status === 'idle' && loadedDoc?.teamId === selectedTeamId && loadedDoc.yearMonth === yearMonth
    ? loadedDoc : null;
  const [invoiceOpen, setInvoiceOpen] = useState<'daily' | 'service' | null>(null);
  const [expenseCategoryLabels, setExpenseCategoryLabels] = useState<ReadonlyMap<string, string>>(() => new Map());
  useEffect(() => {
    let cancelled = false;
    teamExpenseCategoryService.getCategories({ includeInactive: true })
      .then(rows => { if (!cancelled) setExpenseCategoryLabels(new Map(rows.map(row => [row.id, row.label]))); })
      .catch(() => { /* Known internal codes fall back to 기타 without changing saved data. */ });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => { setInvoiceOpen(null); }, [selectedTeamId, yearMonth]);
  const transactionMemoRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const textarea = transactionMemoRef.current;
    if (!textarea) return;
    const resize = () => {
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
    };
    resize();
    let previousWidth = textarea.clientWidth;
    let resizeFrame = 0;
    const observer = new ResizeObserver(() => {
      if (textarea.clientWidth === previousWidth) return;
      previousWidth = textarea.clientWidth;
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(resize);
    });
    observer.observe(textarea);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(resizeFrame);
    };
  }, [doc?.transactionMemo, doc?.teamId, doc?.yearMonth]);
  const [savedDocumentFingerprint, setSavedDocumentFingerprint] = useState<string>('');
  const [saveState, setSaveState] = useState<TeamSettlementSaveState>('idle');
  const saveStateRef = useRef<TeamSettlementSaveState>(saveState);
  saveStateRef.current = saveState;
  const [detailSourceRevision, setDetailSourceRevision] = useState(0);
  const [settlementDetails, setSettlementDetails] = useState<{
    scope: string;
    revision: number;
    dailyRows: DailyReportWorkerRow[];
    supportRows: TeamSettlementSupportDetailRow[];
    supportError: boolean;
  } | null>(null);
  const currentDetails = settlementDetails?.scope === scopeKey && settlementDetails.revision === detailSourceRevision ? settlementDetails : null;
  const detailRows = currentDetails?.dailyRows ?? EMPTY_DAILY_DETAIL_ROWS;
  const supportDetailRows = currentDetails?.supportRows ?? EMPTY_SUPPORT_DETAIL_ROWS;
  const supportDetailError = currentDetails?.supportError ?? false;
  const [supportDetailRetry, setSupportDetailRetry] = useState(0);
  const hasSettlement = Boolean(doc);
  const snapshotSupportRows = doc?.sourceSnapshot?.supportDetails;
  const supportDetailData = useMemo(
    () => resolveTeamSettlementSupportDetails(doc?.sourceSnapshot, supportDetailRows),
    [doc?.sourceSnapshot, supportDetailRows]
  );
  const [laborExchangeResult, setLaborExchangeResult] = useState<{ scope: string; summary: TeamExchangeSummary | null } | null>(null);
  const laborExchangeSummary = laborExchangeResult?.scope === scopeKey ? laborExchangeResult.summary : null;
  const accordion = useTeamSettlementAccordion(scopeKey);
  const [deductionSourceData, setDeductionSourceData] = useState<DeductionSourceData>(() => createEmptyDeductionSourceData());
  const [expenseSourceLoad, setExpenseSourceLoad] = useState<{ scope: string; status: 'loading' | 'ready' | 'error' }>({ scope: '', status: 'loading' });
  const [expenseSourceRevision, setExpenseSourceRevision] = useState(0);
  const [accommodationAddresses, setAccommodationAddresses] = useState<AccommodationAddressReference[]>([]);
  const [accommodationAddressStatus, setAccommodationAddressStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [supportRates, setSupportRates] = useState<SupportRate[]>([]);
  const [supportRatesLoaded, setSupportRatesLoaded] = useState<boolean>(false);
  const [bulkSupportRateInput, setBulkSupportRateInput] = useState<string>(() => formatCurrency(DEFAULT_SUPPORT_UNIT_PRICE));
  const currentDocumentFingerprint = useMemo(
    () => createTeamSettlementDraftFingerprint(doc),
    [doc]
  );
  const isDirty = Boolean(
    doc &&
    savedDocumentFingerprint &&
    currentDocumentFingerprint !== savedDocumentFingerprint
  );
  const documentConfirmationIssues = useMemo(
    () => getTeamSettlementConfirmationIssues(doc),
    [doc]
  );

  useEffect(() => {
    if (!isDirty) return undefined;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    let cancelled = false;
    const loadTeams = async () => {
      try {
        const rows = await loadSettlementTeams();
        if (cancelled) return;
        setTeams(rows);
        setTeamListState('ready');
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        toast.error('팀 목록 로드 실패');
        setTeamListState('error');
      }
    };
    void loadTeams();
    return () => {
      cancelled = true;
    };
  }, [teamListRetry]);

  useEffect(() => {
    let cancelled = false;

    const loadSupportRates = async () => {
      try {
        const rows = await supportRateService.getAllSiteRates();
        if (!cancelled) setSupportRates(rows);
      } catch (error) {
        console.error(error);
        if (!cancelled) setSupportRates([]);
      } finally {
        if (!cancelled) setSupportRatesLoaded(true);
      }
    };

    void loadSupportRates();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const localOverrides = loadRateOverrides(yearMonth);
    setBulkSupportRateInput(formatCurrency(localOverrides.bulkSupportRate ?? DEFAULT_SUPPORT_UNIT_PRICE));

    const loadServerOverrides = async () => {
      try {
        const serverOverrides = await teamSettlementService.getSupportRateOverrides(yearMonth);
        if (cancelled) return;
        saveRateOverrides(yearMonth, serverOverrides);
        setBulkSupportRateInput(formatCurrency(serverOverrides.bulkSupportRate ?? DEFAULT_SUPPORT_UNIT_PRICE));
      } catch (error) {
        console.warn('[TeamSettlementPage] support rate server load failed:', error);
      }
    };

    void loadServerOverrides();
    return () => {
      cancelled = true;
    };
  }, [yearMonth]);

  // Set default selected team when teams are loaded
  useEffect(() => {
    if (teams.length > 0) {
      const currentExists = teams.some((t) => String(t.id ?? '') === String(selectedTeamId));
      if (!currentExists) {
        const initial = teams.find(team => team.id && team.id === initialTeamId);
        setSelectedTeamId(String(initial?.id ?? teams[0].id ?? ''));
      }
    }
  }, [teams, selectedTeamId, initialTeamId]);

  useEffect(() => {
    let cancelled = false;
    setSettlementDetails(null);
    const loadDetails = async () => {
      if (!hasSettlement) return;
      try {
        const range = buildMonthRange(yearMonth);
        const [rows, supportRows] = await Promise.allSettled([
          dailyReportService.getReportWorkerRowsByRange({
            startDate: range.startDate,
            endDate: range.endDate
          }),
          snapshotSupportRows?.length
            ? Promise.resolve(snapshotSupportRows)
            : selectedTeamId
            ? teamSettlementService.getSupportSettlementDetailRows({ yearMonth, teamId: selectedTeamId })
            : Promise.resolve([] as TeamSettlementSupportDetailRow[])
        ]);
        if (cancelled) return;
        setSettlementDetails({
          scope: scopeKey,
          revision: detailSourceRevision,
          dailyRows: rows.status === 'fulfilled' ? rows.value : EMPTY_DAILY_DETAIL_ROWS,
          supportRows: supportRows.status === 'fulfilled' ? supportRows.value : EMPTY_SUPPORT_DETAIL_ROWS,
          supportError: supportRows.status === 'rejected'
        });
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        setSettlementDetails({ scope: scopeKey, revision: detailSourceRevision, dailyRows: EMPTY_DAILY_DETAIL_ROWS, supportRows: EMPTY_SUPPORT_DETAIL_ROWS, supportError: true });
      }
    };

    void loadDetails();
    return () => {
      cancelled = true;
    };
  }, [hasSettlement, scopeKey, selectedTeamId, yearMonth, snapshotSupportRows, detailSourceRevision, supportDetailRetry]);

  useEffect(() => {
    let cancelled = false;

    const parseYearMonth = (value: string): { year: number; month: number } => {
      const [y, m] = String(value).split('-');
      const year = Number(y);
      const month = Number(m);
      return {
        year: Number.isFinite(year) ? year : new Date().getFullYear(),
        month: Number.isFinite(month) ? month : new Date().getMonth() + 1
      };
    };

    const loadLaborExchange = async () => {
      if (!selectedTeamId) {
        setLaborExchangeResult(null);
        return;
      }

      try {
        const { year, month } = parseYearMonth(yearMonth);
        const snapshotInfo = await laborExchangeService.getMonthSnapshotInfo(year, month);
        const reports = await laborExchangeService.getExchangeReport(year, month, selectedTeamId, {
          preferSnapshot: Boolean(snapshotInfo?.confirmedAt)
        });
        if (cancelled) return;
        setLaborExchangeResult({ scope: scopeKey, summary: reports[0] ?? null });
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        setLaborExchangeResult(null);
      }
    };

    void loadLaborExchange();
    return () => {
      cancelled = true;
    };
  }, [scopeKey, selectedTeamId, yearMonth]);

  // Viewers can read the saved statement before loading its source documents.
  // Editors need those independent reads even when a draft is still being rebuilt.
  const loadExpenseSources = !accessLoading && (canWrite || hasSettlement);
  const settlementUpdatedAt = loadedDoc?.teamId === selectedTeamId && loadedDoc.yearMonth === yearMonth ? loadedDoc.updatedAt : undefined;
  useEffect(() => {
    let cancelled = false;

    const scope = selectedTeamId + ':' + yearMonth;
    const loadDeductionSources = async () => {
      setExpenseSourceLoad({ scope, status: 'loading' });
      if (!selectedTeamId || !yearMonth || !loadExpenseSources) return;
      try {
        const [accommodationDocs, vehicleDocs, cardDocs, teamExpenseClaims] = await Promise.all([
          getTeamSettlementAccommodationBillings(yearMonth),
          vehicleBillingService.getBillingsByMonth(yearMonth, { throwOnError: true }),
          cardBillingService.getBillingsByMonth(yearMonth),
          teamExpenseLedgerService.getClaimsByMonth(yearMonth)
        ]);
        if (cancelled) return;
        setDeductionSourceData({ accommodationDocs, vehicleDocs, cardDocs, teamExpenseClaims });
        setExpenseSourceLoad({ scope, status: 'ready' });
      } catch {
        if (cancelled) return;
        setDeductionSourceData(createEmptyDeductionSourceData());
        setExpenseSourceLoad({ scope, status: 'error' });
      }
    };
    void loadDeductionSources();
    return () => { cancelled = true; };
  }, [selectedTeamId, yearMonth, settlementUpdatedAt, loadExpenseSources, expenseSourceRevision]);

  useEffect(() => {
    let cancelled = false;
    setAccommodationAddressStatus('loading');
    void accommodationService.getAccommodations().then(rooms => {
      if (cancelled) return;
      setAccommodationAddresses(rooms.map(({ id, name, address }) => ({ id, name, address })));
      setAccommodationAddressStatus('ready');
    }).catch(() => {
      if (cancelled) return;
      setAccommodationAddresses([]);
      setAccommodationAddressStatus('error');
    });
    return () => { cancelled = true; };
  }, [expenseSourceRevision]);

  const selectedTeam = useMemo(
    () => teams.find((team) => String(team.id ?? '') === String(selectedTeamId)),
    [selectedTeamId, teams]
  );

  const settlementLoadGeneration = useRef(0);
  const loadSettlement = useCallback(async () => {
    if (accessLoading || !selectedTeamId || !yearMonth || settlementScope.current !== scopeKey) return;
    const sequence = ++settlementLoadGeneration.current;
    const isCurrentRequest = () => sequence === settlementLoadGeneration.current && settlementScope.current === scopeKey;

    setLoadState({ status: 'loading', scope: scopeKey });
    try {
      const loaded = await teamSettlementService.getTeamSettlement({ yearMonth, teamId: selectedTeamId, selectedTeam, persistSnapshot: canWrite, refreshDraft: canWrite });
      if (!isCurrentRequest()) return;
      if (loaded.teamId !== selectedTeamId || loaded.yearMonth !== yearMonth) {
        setLoadState({ status: 'error', scope: scopeKey, message: '선택한 팀과 월에 해당하는 정산을 받지 못했습니다.' });
        return;
      }
      const nextDoc = stripSupportOriginalLines(loaded);
      setDoc(nextDoc);
      setSavedDocumentFingerprint(createTeamSettlementDraftFingerprint(nextDoc));
      setDetailSourceRevision(value => value + 1);
      setSaveState('idle');
      setLoadState({ status: 'idle' });
    } catch (error) {
      if (!isCurrentRequest()) return;
      console.error(error);
      setLoadState({ status: 'error', scope: scopeKey, message: '팀정산 데이터를 불러오지 못했습니다.' });
    }
  }, [accessLoading, canWrite, scopeKey, selectedTeam, selectedTeamId, yearMonth]);

  useEffect(() => {
    void loadSettlement();
    return () => { settlementLoadGeneration.current++; };
  }, [loadSettlement]);

  const selectedTeamName = selectedTeam?.name ?? '';
  const confirmationState = teamListState === 'error' || loadState.status === 'error' ? 'error'
    : accessLoading || teamListState === 'loading' || (!doc && Boolean(selectedTeamId)) ? 'loading'
    : !doc ? 'unavailable' : undefined;
  const canPreviewInvoice = hasSettlement;
  const teamSettlementAccentStyle = useMemo(
    () => getTeamSettlementAccentStyle(selectedTeam?.color),
    [selectedTeam?.color]
  );

  const teamIdVariants = useMemo(() => {
    const variants = new Set<string>();
    if (selectedTeamId) variants.add(String(selectedTeamId));
    const matched = teams.find((x) => String(x.id ?? '') === String(selectedTeamId));
    if (matched?.id) variants.add(String(matched.id));
    if (matched?.legacyId) variants.add(String(matched.legacyId));
    return variants;
  }, [selectedTeamId, teams]);

  const matchesTeam = useCallback(
    (value: unknown): boolean => {
      if (typeof value !== 'string') return false;
      const trimmed = value.trim();
      if (!trimmed) return false;
      return teamIdVariants.has(trimmed);
    },
    [teamIdVariants]
  );

  const teamNameVariants = useMemo(() => {
    const variants = new Set<string>();
    const matched = teams.find((x) => String(x.id ?? '') === String(selectedTeamId));
    if (matched?.name) variants.add(String(matched.name).trim());
    if (selectedTeamName) variants.add(String(selectedTeamName).trim());
    return variants;
  }, [selectedTeamId, selectedTeamName, teams]);

  const matchesTeamByIdOrName = useCallback(
    (id: unknown, name: unknown): boolean => {
      const idText = typeof id === 'string' ? id.trim() : '';
      const normalize = (value: string) => value.replace(/\(.*?\)/g, '').replace(/\s+/g, '').trim();
      // An explicit ID takes precedence over a stale or duplicate display name.
      if (idText) return [...teamIdVariants, ...teamNameVariants].some(value => normalize(value) === normalize(idText));

      const nameText = typeof name === 'string' ? name.trim() : '';
      if (nameText && [...teamNameVariants].some(value => normalize(value) === normalize(nameText))) return true;

      return false;
    },
    [teamIdVariants, teamNameVariants]
  );

  const expenseSourceResult = useMemo(() => {
    if (expenseSourceLoad.scope !== selectedTeamId + ':' + yearMonth || expenseSourceLoad.status !== 'ready') {
      return { entries: [], status: expenseSourceLoad.scope === selectedTeamId + ':' + yearMonth ? expenseSourceLoad.status : 'loading' };
    }
    try {
      return { entries: buildTeamSettlementExpenseEntries({ yearMonth, matchesTeam: matchesTeamByIdOrName, ...deductionSourceData }), status: 'ready' };
    } catch {
      return { entries: [], status: 'error' };
    }
  }, [deductionSourceData, expenseSourceLoad, matchesTeamByIdOrName, selectedTeamId, yearMonth]);
  const expenseValidationMessages = useMemo(() => {
    if (expenseSourceResult.status === 'loading') return ['경비 원본을 확인하고 있습니다.'];
    if (expenseSourceResult.status === 'error') return ['경비 원본 조회 또는 금액 검증에 실패했습니다. 다시 조회해 주세요.'];
    if (!doc) return [];
    const result = compareTeamSettlementExpenses(doc, expenseSourceResult.entries);
    const messages: string[] = [];
    const labels = { accommodation_billing: '숙소비', vehicle_billing: '차량비', card_billing: '카드비', team_expense_claim: '경비' };
    for (const direction of ['deduction', 'addition'] as const) {
      for (const [origin, label] of Object.entries(labels)) {
        const count = result.missing.filter(entry => entry.direction === direction && entry.item.origin === origin).length;
        if (count) messages.push(label + ' ' + (direction === 'deduction' ? '낼 금액' : '받을 금액') + ' ' + count + '건이 저장 정산에 없습니다.');
      }
    }
    if (result.changed.length) messages.push('원본과 금액이 다른 경비 ' + result.changed.length + '건');
    if (result.unexpected.length) messages.push('현재 유효한 원본을 찾을 수 없는 경비 ' + result.unexpected.length + '건');
    if (result.duplicate.length) messages.push('중복 반영된 경비 ' + result.duplicate.length + '건');
    return messages;
  }, [doc, expenseSourceResult]);

  const transactionSectionTotals = useMemo(() => {
    const summarize = (lines: Array<{ amount: number; manDay: number }>) => lines.reduce(
      (sum, line) => ({
        amount: sum.amount + safeNumber(line.amount),
        manDay: sum.manDay + safeNumber(line.manDay)
      }),
      { amount: 0, manDay: 0 }
    );

    const sales = doc?.sales ?? [];
    const purchases = doc?.purchases ?? [];

    const salesSupport = summarize(sales.filter((line) => line.kind === '지원'));
    const salesContract = summarize(sales.filter((line) => line.kind === '도급'));
    const salesDirect = summarize(sales.filter((line) => line.kind === '직영'));
    const purchaseSupport = summarize(purchases.filter((line) => line.kind === '지원'));

    return {
      salesSupport,
      salesContract,
      salesDirect,
      purchaseSupport,
      salesTotal: summarize(sales),
      purchasesTotal: summarize(purchases)
    };
  }, [doc]);

  const totals = useMemo(() => {
    const salesTotal = transactionSectionTotals.salesTotal.amount;
    const purchasesTotal = transactionSectionTotals.purchasesTotal.amount;
    const deductionsTotal = (doc?.deductions ?? [])
      .reduce((sum, x) => sum + safeNumber(x.amount), 0);
    const additionsTotal = (doc?.additions ?? []).reduce((sum, x) => sum + safeNumber(x.amount), 0);
    const prevCarryover = safeNumber(doc?.summary?.prevCarryover ?? 0);
    const deposit = safeNumber(doc?.summary?.deposit ?? 0);

    const net = salesTotal - purchasesTotal - deductionsTotal + additionsTotal + prevCarryover + deposit;

    return { salesTotal, purchasesTotal, deductionsTotal, additionsTotal, prevCarryover, deposit, net };
  }, [doc, transactionSectionTotals]);

  const siteSkkumiTotals = useMemo<SiteSkkumiRow[]>(() => {
    if (!doc) return [];

    const bySite = new Map<string, SiteSkkumiRow>();
    doc.sales
      .filter((s) => s.source === 'auto' && (s.origin === 'daily_report' || s.origin === 'support_client_site') && (s.kind === '도급' || s.kind === '직영'))
      .forEach((s) => {
        const siteName = String(s.siteName ?? '').trim() || '현장 미지정';
        const prev = bySite.get(siteName) ?? { siteName, quantity: 0, manDay: 0, amount: 0 };
        const nextQuantity = s.kind === '도급' ? safeNumber(s.quantity ?? 0) : 0;
        bySite.set(siteName, {
          siteName,
          quantity: prev.quantity + nextQuantity,
          manDay: prev.manDay + safeNumber(s.manDay),
          amount: prev.amount + safeNumber(s.amount)
        });
      });

    return Array.from(bySite.values());
  }, [doc]);

  const avgUnitPrice = useMemo(() => {
    const payrollAmountTotal = (doc?.deductions ?? [])
      .filter((d) => (
        d.origin === 'daily_wage_payroll' ||
        d.origin === 'monthly_wage_payroll' ||
        d.origin === 'service_team_payroll'
      ))
      .reduce((sum, d) => sum + safeNumber(d.amount), 0)
      + (doc?.deductions ?? []).filter(d => d.origin === 'daily_advance_invoice')
        .flatMap(d => d.invoiceDetails ?? []).reduce((sum, row) => sum + row.claimAmount, 0);

    const getWorkerTeamId = (r: DailyReportWorkerRow): string => {
      const v = r.workerTeamId ?? r.teamId ?? '';
      return String(v ?? '').trim();
    };

    const getResponsibleTeamId = (r: DailyReportWorkerRow): string => {
      const v = r.responsibleTeamId ?? r.teamId ?? '';
      return String(v ?? '').trim();
    };

    const isDirectWorkKind = (r: DailyReportWorkerRow): boolean => {
      const raw = String(r.siteType ?? '').trim();
      const kind = raw === '도급' || raw === '직영' || raw === '지원' ? raw : '직영';
      return kind === '도급' || kind === '직영';
    };

    const normalizeSalaryModel = (r: DailyReportWorkerRow): string => {
      const raw = typeof r.salaryModel === 'string' ? r.salaryModel : (typeof r.payType === 'string' ? r.payType : '');
      const trimmed = String(raw ?? '').trim();
      if (!trimmed) return '일급제';
      if (trimmed.includes('용역')) return '용역팀';
      if (trimmed.includes('월급')) return '월급제';
      if (trimmed.includes('일급') || trimmed.includes('일당')) return '일급제';
      return trimmed;
    };

    const payrollManDayTotal = detailRows
      .filter((r) => {
        const model = normalizeSalaryModel(r);
        if (model === '용역팀') {
          const responsibleTeamId = getResponsibleTeamId(r);
          return Boolean(responsibleTeamId && matchesTeam(responsibleTeamId) && isDirectWorkKind(r));
        }
        const workerTeamId = getWorkerTeamId(r);
        return Boolean(workerTeamId && matchesTeam(workerTeamId) && (model === '일급제' || model === '월급제'));
      })
      .reduce((sum, r) => sum + safeNumber(r.manDay), 0);

    const siteTotalAmount = siteSkkumiTotals.reduce((sum, r) => sum + safeNumber(r.amount), 0);
    const siteTotalManDay = siteSkkumiTotals.reduce((sum, r) => sum + safeNumber(r.manDay), 0);

    const invoiceItems = (doc?.deductions ?? []).filter(item => item.origin === 'daily_advance_invoice');
    const teamAvgPerManDay = safeAverage(payrollAmountTotal, invoiceItems.length
      ? invoiceItems.flatMap(item => item.invoiceDetails ?? []).reduce((sum, row) => sum + row.manDay, 0)
      : payrollManDayTotal);
    const siteAvgPerManDay = safeAverage(siteTotalAmount, siteTotalManDay);

    return { teamAvgPerManDay, siteAvgPerManDay };
  }, [detailRows, doc, matchesTeam, siteSkkumiTotals]);

  const supportRateMissingRows = useMemo<SupportRateMissingRow[]>(() => {
    if (!supportRatesLoaded) return [];
    if (!laborExchangeSummary) return [];

    const rateBySiteId = new Map<string, number>();
    const rateBySiteName = new Map<string, number>();
    supportRates.forEach((rate) => {
      const parsedRate = safeNumber(rate.defaultRate);
      const siteId = String(rate.siteId ?? rate.id ?? '').trim();
      const siteName = String(rate.siteName ?? '').trim();
      if (siteId) rateBySiteId.set(siteId, parsedRate);
      if (siteName) rateBySiteName.set(normalizeRateLookupKey(siteName), parsedRate);
    });

    type MissingAgg = SupportRateMissingRow & { rateAmount: number };
    const grouped = new Map<string, MissingAgg>();

    const getConfiguredRate = (item: LaborExchangeItem): number => {
      const siteId = String(item.siteId ?? '').trim();
      if (siteId && rateBySiteId.has(siteId)) return safeNumber(rateBySiteId.get(siteId));
      const siteNameKey = normalizeRateLookupKey(item.siteName);
      if (siteNameKey && rateBySiteName.has(siteNameKey)) return safeNumber(rateBySiteName.get(siteNameKey));
      return 0;
    };

    const matchesSite = (lineSiteId: unknown, lineSiteName: unknown, item: LaborExchangeItem): boolean => {
      const lineId = String(lineSiteId ?? '').trim();
      const itemId = String(item.siteId ?? '').trim();
      if (lineId && itemId && lineId === itemId) return true;
      const lineName = normalizeRateLookupKey(lineSiteName);
      const itemName = normalizeRateLookupKey(item.siteName);
      return Boolean(lineName && itemName && lineName === itemName);
    };

    const matchesCounterTeam = (lineTeamId: unknown, lineTeamName: unknown, itemTeamId: unknown, itemTeamName: unknown): boolean => {
      const lineId = String(lineTeamId ?? '').trim();
      const itemId = String(itemTeamId ?? '').trim();
      if (lineId && itemId && lineId === itemId) return true;
      const lineName = normalizeRateLookupKey(lineTeamName);
      const itemName = normalizeRateLookupKey(itemTeamName);
      return Boolean(lineName && itemName && lineName === itemName);
    };

    const getAppliedSupportRate = (item: LaborExchangeItem, direction: 'outgoing' | 'incoming'): number => {
      const supportLines = direction === 'outgoing'
        ? (doc?.sales ?? []).filter((line) => line.source === 'auto' && isSupportSettlementOrigin(line.origin))
        : (doc?.purchases ?? []).filter((line) => line.source === 'auto' && isSupportSettlementOrigin(line.origin));
      const matched = supportLines.find((line) => {
        if (!matchesSite(line.siteId, line.siteName, item)) return false;
        return direction === 'outgoing'
          ? matchesCounterTeam(line.counterTeamId, line.counterTeamName, item.reportTeamId, item.reportTeamName)
          : matchesCounterTeam(line.counterTeamId, line.counterTeamName, item.workerTeamId, item.workerTeamName);
      });
      return matched ? (safeAverage(safeNumber(matched.amount), safeNumber(matched.manDay)) ?? 0) : 0;
    };

    const addMissing = (params: {
      item: LaborExchangeItem;
      directionLabel: string;
      counterTeamName: string;
      reason: string;
    }) => {
      const siteName = String(params.item.siteName ?? '').trim() || '현장 미지정';
      const counterTeamName = String(params.counterTeamName ?? '').trim() || '-';
      const key = `${params.directionLabel}__${siteName}__${counterTeamName}__${params.reason}`;
      const currentRate = safeNumber(params.item.supportRate);
      const manDay = safeNumber(params.item.manDay);
      const prev = grouped.get(key) ?? {
        key,
        directionLabel: params.directionLabel,
        siteName,
        counterTeamName,
        manDay: 0,
        currentRate: 0,
        reason: params.reason,
        rateAmount: 0
      };
      grouped.set(key, {
        ...prev,
        manDay: prev.manDay + manDay,
        rateAmount: prev.rateAmount + currentRate * manDay,
        currentRate: safeAverage(prev.rateAmount + currentRate * manDay, prev.manDay + manDay) ?? currentRate
      });
    };

    (laborExchangeSummary.outgoing.items ?? []).forEach((item) => {
      const configuredRate = getConfiguredRate(item);
      const appliedRate = getAppliedSupportRate(item, 'outgoing');
      const currentRate = appliedRate > 0 ? appliedRate : safeNumber(item.supportRate);
      if ((configuredRate > 0 || appliedRate > 0) && currentRate > 0) return;

      addMissing({
        item,
        directionLabel: '지원 매출',
        counterTeamName: item.reportTeamName || item.reportTeamId,
        reason: configuredRate <= 0 && appliedRate <= 0 ? '현장 지원단가 미등록' : '지원단가 0원'
      });
    });

    (laborExchangeSummary.incoming.items ?? []).forEach((item) => {
      const configuredRate = getConfiguredRate(item);
      const appliedRate = getAppliedSupportRate(item, 'incoming');
      const currentRate = appliedRate > 0 ? appliedRate : safeNumber(item.supportRate);
      if ((configuredRate > 0 || appliedRate > 0) && currentRate > 0) return;

      addMissing({
        item,
        directionLabel: '지원 매입',
        counterTeamName: item.workerTeamName || item.workerTeamId,
        reason: configuredRate <= 0 && appliedRate <= 0 ? '현장 지원단가 미등록' : '지원단가 0원'
      });
    });

    return Array.from(grouped.values())
      .map(({ rateAmount, ...row }) => row)
      .sort((a, b) => {
        const directionSort = a.directionLabel.localeCompare(b.directionLabel, 'ko');
        if (directionSort !== 0) return directionSort;
        const siteSort = a.siteName.localeCompare(b.siteName, 'ko');
        if (siteSort !== 0) return siteSort;
        return a.counterTeamName.localeCompare(b.counterTeamName, 'ko');
      });
  }, [doc, laborExchangeSummary, supportRates, supportRatesLoaded]);

  const sourceDataValidationIssues = useMemo<SourceDataValidationIssue[]>(() => {
    if (!doc) return [];

    const issues: SourceDataValidationIssue[] = [];
    const seen = new Set<string>();
    const addIssue = (issue: SourceDataValidationIssue) => {
      if (seen.has(issue.code)) return;
      seen.add(issue.code);
      issues.push(issue);
    };

    if (doc.sourceSnapshot) {
      doc.sourceSnapshot.dailyReports.forEach((report) => {
        const reportLabel = `${report.date} ${report.siteName || '현장 미지정'}`.trim();
        if (!String(report.siteId ?? '').trim() || !String(report.siteName ?? '').trim()) {
          addIssue({
            code: `source-site:${report.reportId}`,
            message: `${reportLabel} 출력일보의 현장 연결 정보가 없습니다.`,
            severity: 'error',
            targetId: 'settlement-source-validation'
          });
        }
        if (
          report.teamAssignmentMissing || (
            !String(report.responsibleTeamId ?? '').trim() &&
            !String(report.responsibleTeamName ?? '').trim() &&
            !String(report.reportTeamId ?? '').trim() &&
            !String(report.reportTeamName ?? '').trim()
          )
        ) {
          addIssue({
            code: `source-team:${report.reportId}`,
            message: `${reportLabel} 출력일보에 담당팀이 지정되지 않았습니다.`,
            severity: 'error',
            targetId: 'settlement-source-validation'
          });
        }
      });
    } else {
      const rowsByReportId = new Map<string, DailyReportWorkerRow>();
      detailRows.forEach((row) => {
        const reportId = String(row.reportId ?? '').trim() || `${row.date}:${row.siteId}:${row.teamId}`;
        if (!rowsByReportId.has(reportId)) rowsByReportId.set(reportId, row);
      });
      rowsByReportId.forEach((row, reportId) => {
        const reportLabel = `${row.date} ${row.siteName || '현장 미지정'}`.trim();
        if (!String(row.siteId ?? '').trim() || !String(row.siteName ?? '').trim()) {
          addIssue({
            code: `source-site:${reportId}`,
            message: `${reportLabel} 출력일보의 현장 연결 정보가 없습니다.`,
            severity: 'error',
            targetId: 'settlement-source-validation'
          });
        }
        if (
          !String(row.responsibleTeamId ?? '').trim() &&
          !String(row.responsibleTeamName ?? '').trim() &&
          !String(row.teamId ?? '').trim() &&
          !String(row.teamName ?? '').trim()
        ) {
          addIssue({
            code: `source-team:${reportId}`,
            message: `${reportLabel} 출력일보에 담당팀이 지정되지 않았습니다.`,
            severity: 'error',
            targetId: 'settlement-source-validation'
          });
        }
      });
    }

    return issues;
  }, [detailRows, doc]);

  const confirmationIssues = useMemo(() => {
    const supportIssues: SourceDataValidationIssue[] = supportRateMissingRows.map((row) => ({
      code: `support-rate:${row.key}`,
      message: `${row.siteName} ${row.directionLabel} 지원단가가 등록되지 않았습니다.`,
      severity: 'error',
      targetId: 'settlement-rate-validation'
    }));
    const byCode = new Map<string, SourceDataValidationIssue>();
    [...documentConfirmationIssues, ...sourceDataValidationIssues, ...supportIssues, ...expenseValidationMessages.map((message, index) => ({ code: 'expense-source:' + index, message, severity: 'error' as const, targetId: 'settlement-deductions' }))].forEach((issue) => {
      byCode.set(issue.code, {
        ...issue,
        severity: issue.severity ?? 'error',
        targetId: issue.targetId ?? 'settlement-validation'
      });
    });
    return Array.from(byCode.values());
  }, [documentConfirmationIssues, sourceDataValidationIssues, supportRateMissingRows, expenseValidationMessages]);

  const handleValidationIssueClick = useCallback((targetId?: string, code?: string) => {
    if (!targetId) return;
    if (code?.startsWith('expense-source:')) {
      accordion.open(['validation']);
      targetId = 'settlement-validation';
    } else if (targetId === 'settlement-rate-validation' || targetId === 'settlement-amount-validation' || targetId === 'settlement-extra-missing') {
      accordion.open(['missing']);
    } else if (/^(sales-amount:|purchase-amount:|support-rate:)/.test(code || '')) {
      accordion.open(['missing']);
      targetId = 'settlement-missing';
    } else if (code?.startsWith('manual-addition:')) {
      const itemId = code.slice('manual-addition:'.length);
      const group = groupTeamSettlementAdditions(doc?.additions ?? [], expenseCategoryLabels).find(row => row.items.some(item => item.id === itemId));
      if (group) accordion.open(['addition', group.key]);
    } else if (targetId === 'settlement-source-validation') {
      accordion.open(['validation', 'reports']);
    } else if (targetId === 'settlement-validation') {
      accordion.open(['validation']);
    }
    const destination = targetId;
    window.requestAnimationFrame(() => {
      const target = document.getElementById(destination);
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (target.hasAttribute('tabindex')) target.focus({ preventScroll: true });
      target.classList.add('ring-2', 'ring-rose-400', 'ring-offset-2');
      window.setTimeout(() => target.classList.remove('ring-2', 'ring-rose-400', 'ring-offset-2'), 1800);
    });
  }, [accordion.open, doc?.additions, expenseCategoryLabels]);

  const accommodationDetail = useMemo(() => buildTeamSettlementAccommodationDetail(
    (doc?.deductions ?? []).filter(item => item.origin === 'accommodation_billing'),
    expenseSourceResult.entries, accommodationAddresses
  ), [doc?.deductions, expenseSourceResult.entries, accommodationAddresses]);
  const accommodationCountMemo = accommodationAddressStatus === 'loading' || expenseSourceResult.status === 'loading'
    ? '숙소 수 확인 중'
    : accommodationAddressStatus === 'error' || expenseSourceResult.status === 'error'
      ? '숙소 수 확인 필요'
      : [accommodationDetail.roomCount ? `숙소 ${accommodationDetail.roomCount}개` : '',
        accommodationDetail.unknownCount ? `미확인 ${accommodationDetail.unknownCount}건` : ''].filter(Boolean).join(' · ') || '숙소 0개';

  const deductionGroups = useMemo<DeductionGroup[]>(() => {
    const deductionItems = doc?.deductions ?? [];
    const assignedIds = new Set<string>();
    const groups = DEDUCTION_GROUP_DEFINITIONS.map((definition): DeductionGroup => {
      const items = deductionItems
        .filter((item) => definition.origins.includes(item.origin))
        .sort((a, b) => {
          if (definition.key === 'payroll') {
            return (PAYROLL_DEDUCTION_ORIGIN_ORDER[a.origin] ?? 99) - (PAYROLL_DEDUCTION_ORIGIN_ORDER[b.origin] ?? 99);
          }
          if (definition.key === 'expense') {
            return (EXPENSE_DEDUCTION_ORIGIN_ORDER[a.origin] ?? 99) - (EXPENSE_DEDUCTION_ORIGIN_ORDER[b.origin] ?? 99);
          }
          return 0;
        });
      items.forEach((item) => assignedIds.add(item.id));
      return {
        ...definition,
        items,
        displayItems: buildDeductionDisplayItems(definition.key, items, doc?.sales).map(item => item.origin === 'accommodation_billing' ? { ...item, memo: accommodationCountMemo } : item),
        totalAmount: items.reduce((sum, item) => sum + safeNumber(item.amount), 0)
      };
    });

    const otherItems = deductionItems.filter((item) => !assignedIds.has(item.id));
    if (otherItems.length > 0) {
      groups.push({
        key: 'other',
        title: '기타 공제',
        description: '분류되지 않은 공제',
        origins: [],
        items: otherItems,
        displayItems: buildDeductionDisplayItems('other', otherItems),
        totalAmount: otherItems.reduce((sum, item) => sum + safeNumber(item.amount), 0)
      });
    }

    return groups.filter((group) => group.showWhenEmpty || group.items.length > 0);
  }, [doc, accommodationCountMemo]);

  const additionGroups = useMemo(() => groupTeamSettlementAdditions(doc?.additions ?? [], expenseCategoryLabels), [doc?.additions, expenseCategoryLabels]);

  const updateDoc = useCallback((updater: (prev: TeamSettlementDocument) => TeamSettlementDocument) => {
    if (!canWrite || saveStateRef.current === 'saving') return;
    setDoc((prev) => {
      if (!prev || prev.confirmedAt) return prev;
      return updater(prev);
    });
  }, [canWrite]);

  const handleAddManualSale = useCallback((kind: TeamSettlementWorkKind = '직영') => {
    updateDoc((prev) => {
      const item: TeamSettlementSalesItem = {
        id: buildLocalId('sale_manual'),
        source: 'manual',
        origin: 'manual',
        kind,
        siteName: '수기',
        manDay: 0,
        amount: 0
      };
      return { ...prev, sales: [...prev.sales, item] };
    });
  }, [updateDoc]);

  const handleAddManualPurchase = useCallback(() => {
    updateDoc((prev) => {
      const item: TeamSettlementPurchaseItem = {
        id: buildLocalId('purchase_manual'),
        source: 'manual',
        origin: 'manual',
        kind: '지원',
        siteName: '수기',
        manDay: 0,
        amount: 0
      };
      return { ...prev, purchases: [...prev.purchases, item] };
    });
  }, [updateDoc]);

  const handleAddManualDeduction = useCallback(() => {
    updateDoc((prev) => {
      const item: TeamSettlementDeductionItem = {
        id: buildLocalId('deduction_manual'),
        source: 'manual',
        origin: 'manual',
        category: '기타공제',
        amount: 0
      };
      return { ...prev, deductions: [...prev.deductions, item] };
    });
  }, [updateDoc]);

  const handleAddManualAddition = useCallback(() => {
    const item: TeamSettlementAdditionItem = { id: buildLocalId('addition_manual'), source: 'manual', origin: 'manual', category: '수기', amount: 0 };
    updateDoc(prev => ({ ...prev, additions: [...(prev.additions ?? []), item] }));
    const existing = additionGroups.find(group => group.category === '수기');
    accordion.open(['addition', existing?.key ?? item.id]);
  }, [updateDoc, additionGroups, accordion.open]);

  const persistCurrentDocument = useCallback(async (showSuccessToast = true): Promise<TeamSettlementDocument | null> => {
    if (!canWrite || !doc || doc.confirmedAt || saveStateRef.current === 'saving') return null;

    const scopeAtSave = settlementScope.current;
    const nextDoc: TeamSettlementDocument = {
      ...doc,
      teamName: doc.teamName || selectedTeamName,
      updatedAt: new Date().toISOString()
    };

    saveStateRef.current = 'saving';
    setSaveState('saving');
    try {
      const saved = await teamSettlementService.saveTeamSettlement(nextDoc);
      if (settlementScope.current !== scopeAtSave) return saved;
      setDoc(current => current === doc ? saved : current);
      setSavedDocumentFingerprint(createTeamSettlementDraftFingerprint(saved));
      saveStateRef.current = 'idle';
      setSaveState('idle');
      if (showSuccessToast) toast.success('변경사항을 저장했습니다.');
      return saved;
    } catch (error) {
      console.error(error);
      saveStateRef.current = 'error';
      setSaveState('error');
      toast.error(error instanceof TeamSettlementConflictError ? error.message : '저장하지 못했습니다. 네트워크 상태를 확인해 주세요.');
      return null;
    }
  }, [canWrite, doc, selectedTeamName]);

  const confirmBeforeDiscard = useCallback(async (
    nextAction: string,
    onSaved?: (saved: TeamSettlementDocument) => void
  ): Promise<boolean> => {
    if (saveStateRef.current === 'saving') return false;
    if (!isDirty) return true;

    const result = await Swal.fire({
      title: '저장하지 않은 변경사항',
      text: `${nextAction} 전에 변경사항을 저장할까요?`,
      icon: 'warning',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: '저장 후 계속',
      denyButtonText: '저장 안 함',
      cancelButtonText: '취소'
    });

    if (result.isConfirmed) {
      const saved = await persistCurrentDocument(false);
      if (saved) onSaved?.(saved);
      return Boolean(saved);
    }
    return result.isDenied;
  }, [isDirty, persistCurrentDocument]);

  useUnsavedRequestGuard(isDirty || saveState === 'saving', () => confirmBeforeDiscard('다른 화면으로 이동하기'));

  const handleSave = useCallback(async () => {
    await persistCurrentDocument(true);
  }, [persistCurrentDocument]);

  const handleRefresh = useCallback(async () => {
    if (!(await confirmBeforeDiscard('새로고침'))) return;
    if (teamListState === 'error') {
      setTeamListState('loading');
      setTeamListRetry(value => value + 1);
      return;
    }
    setExpenseSourceRevision(value => value + 1);
    await loadSettlement();
  }, [confirmBeforeDiscard, loadSettlement, teamListState]);

  const handleRecalculate = useCallback(async () => {
    if (!canWrite || !selectedTeamId || !yearMonth || !doc) return;
    const scope = settlementScope.current;
    const request = settlementLoadGeneration.current;
    const isCurrent = () => scope === settlementScope.current && request === settlementLoadGeneration.current;
    let expectedRevision = doc.revision;
    if (!(await confirmBeforeDiscard('재집계', saved => { expectedRevision = saved.revision; })) || !isCurrent()) return;

    let keepConfirmed = false;
    let allowUnconfirm = false;

    if (doc.confirmedAt) {
      const result = await Swal.fire({
        title: '강제 재집계',
        text: '확정된 팀정산입니다. 최신 자동집계(지원비 포함)로 다시 계산하여 저장할까요?',
        icon: 'warning',
        showCancelButton: true,
        showDenyButton: true,
        confirmButtonText: '확정 유지하고 재집계',
        denyButtonText: '확정 해제하고 재집계',
        cancelButtonText: '취소'
      });

      if (!result.isConfirmed && !result.isDenied) return;
      keepConfirmed = result.isConfirmed;
      allowUnconfirm = result.isDenied;
    }

    if (!isCurrent() || saveStateRef.current === 'saving') return;
    saveStateRef.current = 'saving';
    setSaveState('saving');
    try {
      await teamSettlementService.recalculateAndSaveTeamSettlement({
        yearMonth, teamId: selectedTeamId, keepConfirmed, allowUnconfirm, expectedRevision
      }, changes => reviewTeamSettlementChanges(changes, isCurrent));
      if (!isCurrent()) return;
      toast.success(keepConfirmed ? '재집계 완료 (확정 유지)' : allowUnconfirm ? '재집계 완료 (확정 해제)' : '재집계 완료');
      await loadSettlement();
    } catch (error) {
      if (!isCurrent() || error instanceof TeamSettlementReviewCancelledError) return;
      console.error(error);
      toast.error(error instanceof TeamSettlementConflictError ? error.message : '재집계 실패');
    } finally {
      saveStateRef.current = 'idle';
      setSaveState('idle');
    }
  }, [canWrite, confirmBeforeDiscard, doc, loadSettlement, selectedTeamId, yearMonth]);

  const handleConfirm = useCallback(async () => {
    const isSaving = () => saveStateRef.current === 'saving';
    if (!canWrite || !doc || doc.confirmedAt || isSaving()) return;
    const scope = settlementScope.current;
    const request = settlementLoadGeneration.current;
    const isCurrent = () => scope === settlementScope.current && request === settlementLoadGeneration.current;

    if (confirmationIssues.length > 0) {
      await Swal.fire({
        title: '확정 전 검토가 필요합니다',
        text: `${confirmationIssues
          .slice(0, 6)
          .map((issue) => `• ${issue.message}`)
          .join('\n')}${confirmationIssues.length > 6 ? `\n외 ${confirmationIssues.length - 6}건` : ''}`,
        icon: 'error',
        confirmButtonText: '첫 오류로 이동'
      });
      handleValidationIssueClick(confirmationIssues[0]?.targetId, confirmationIssues[0]?.code);
      return;
    }

    const result = await Swal.fire({
      title: '팀정산 확정',
      text: isDirty
        ? '저장하지 않은 변경사항을 함께 저장한 뒤 확정합니다. 계속하시겠습니까?'
        : '확정 후에는 자동집계와 수기 수정이 잠깁니다. 계속하시겠습니까?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: '저장 후 확정',
      cancelButtonText: '취소'
    });

    if (!result.isConfirmed || !isCurrent() || isSaving()) return;

    saveStateRef.current = 'saving';
    setSaveState('saving');
    try {
      const confirmedDoc = await teamSettlementService.saveAndConfirmTeamSettlement({
        ...doc,
        teamName: doc.teamName || selectedTeamName
      }, changes => reviewTeamSettlementChanges(changes, isCurrent));
      if (!isCurrent()) return;
      setDoc(confirmedDoc);
      setSavedDocumentFingerprint(createTeamSettlementDraftFingerprint(confirmedDoc));
      setSaveState('idle');
      toast.success('확정 완료');
      await loadSettlement();
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof TeamSettlementReviewCancelledError) {
        setSaveState('idle');
        return;
      }
      console.error(error);
      setSaveState('error');
      toast.error(error instanceof TeamSettlementConflictError ? error.message : '확정 실패');
    }
  }, [canWrite, confirmationIssues, doc, handleValidationIssueClick, isDirty, loadSettlement, selectedTeamName]);

  const handleUnconfirm = useCallback(async () => {
    const isSaving = () => saveStateRef.current === 'saving';
    if (!canWrite || !doc?.confirmedAt || isSaving()) return;
    const scope = settlementScope.current;

    const result = await Swal.fire({
      title: '확정 취소',
      text: '확정된 팀정산을 취소하시겠습니까? 취소 후에는 다시 편집하거나 재집계할 수 있습니다.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: '확정 취소',
      cancelButtonText: '닫기'
    });

    if (!result.isConfirmed || scope !== settlementScope.current || isSaving()) return;

    saveStateRef.current = 'saving';
    setSaveState('saving');
    try {
      const unconfirmedDoc = await teamSettlementService.unconfirmTeamSettlement({ yearMonth: doc.yearMonth, teamId: doc.teamId, expectedRevision: doc.revision });
      if (scope === settlementScope.current) {
        setDoc(unconfirmedDoc);
        setSavedDocumentFingerprint(createTeamSettlementDraftFingerprint(unconfirmedDoc));
      }

      toast.success('확정 취소 완료');
    } catch (error) {
      console.error(error);
      toast.error(error instanceof TeamSettlementConflictError ? error.message : '확정 취소 실패');
    } finally {
      if (scope === settlementScope.current) {
        saveStateRef.current = 'idle';
        setSaveState('idle');
      }
    }
  }, [canWrite, doc]);

  const canEdit = canWrite && isEditable(doc) && saveState !== 'saving';

  const primaryButtonClassName =
    'inline-flex items-center justify-center px-4 py-2 rounded-lg text-sm font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed';
  const secondaryButtonClassName =
    'inline-flex items-center justify-center px-4 py-2 rounded-lg text-sm font-semibold border bg-white text-slate-700 hover:bg-slate-50 transition disabled:opacity-50 disabled:cursor-not-allowed';
  const ghostButtonClassName =
    'inline-flex items-center justify-center px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-100 transition disabled:opacity-50 disabled:cursor-not-allowed';
  const addButtonClassName =
    'team-settlement-page__add-button inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold border bg-slate-900 text-white hover:bg-slate-800 transition disabled:opacity-50 disabled:cursor-not-allowed';
  const selectedYearMonth = useMemo(() => parseYearMonthValue(yearMonth), [yearMonth]);

  const handleTeamSelect = useCallback((teamId: string) => {
    void (async () => {
      if (String(selectedTeamId) === String(teamId)) return;
      if (!(await confirmBeforeDiscard('팀 변경'))) return;
      setSelectedTeamId(teamId);
    })();
  }, [confirmBeforeDiscard, selectedTeamId]);

  const getSupportDirectionsForLine = useCallback((line: SettlementUnifiedLine): TeamSettlementSupportDetailRow['direction'][] => {
    if (line.origin === '내부지원간곳' || line.origin === '외부지원간곳' || line.origin === '내부지원온곳' || line.origin === '외부지원온곳') {
      return [line.origin];
    }
    if (isSupportSalesOrigin(line.origin)) return ['내부지원간곳', '외부지원간곳'];
    if (isSupportPurchaseOrigin(line.origin)) return ['내부지원온곳', '외부지원온곳'];
    return [];
  }, []);

  const getSupportDetailRowsForLine = useCallback((line: SettlementUnifiedLine): TeamSettlementSupportDetailRow[] => {
    if (line.source !== 'auto' || !isSupportOrigin(line.origin)) return [];

    const lineCounterId = String(line.counterTeamId ?? '').trim();
    const lineCounterName = String(line.counterTeamName ?? '').trim();
    const lineSiteId = String(line.siteId ?? '').trim();
    const lineSiteName = String(line.siteName ?? '').trim();
    const supportDirections = getSupportDirectionsForLine(line);

    const matchesSiteByIdOrName = (row: TeamSettlementSupportDetailRow): boolean => {
      if (!lineSiteId && !lineSiteName) return true;
      const rowSiteId = String(row.siteId ?? '').trim();
      if (lineSiteId && rowSiteId) return lineSiteId === rowSiteId;
      const rowSiteName = String(row.siteName ?? '').trim();
      return Boolean(lineSiteName && rowSiteName && normalizeRateLookupKey(lineSiteName) === normalizeRateLookupKey(rowSiteName));
    };

    const matchesCounterByIdOrName = (row: TeamSettlementSupportDetailRow): boolean => {
      if (!lineCounterId && !lineCounterName) return true;
      const rowCounterId = String(row.counterTeamId ?? '').trim();
      if (lineCounterId && rowCounterId) return lineCounterId === rowCounterId;
      const rowCounterName = String(row.counterTeamName ?? '').trim();
      return Boolean(lineCounterName && rowCounterName && normalizeRateLookupKey(lineCounterName) === normalizeRateLookupKey(rowCounterName));
    };

    return supportDetailData.rows.filter((row) => {
      if (!supportDirections.includes(row.direction)) return false;
      return matchesSiteByIdOrName(row) && matchesCounterByIdOrName(row);
    });
  }, [getSupportDirectionsForLine, supportDetailData.rows]);

  const unifiedLines = useMemo<SettlementUnifiedLine[]>(() => {
    if (!doc) return [];

    const shouldHideSupportOriginal = (origin: SettlementUnifiedOrigin): boolean => {
      return origin === 'support_outgoing' || origin === 'support_incoming';
    };

    const sales: SettlementUnifiedLine[] = doc.sales
      .filter((s) => !shouldHideSupportOriginal(s.origin))
      .map((s) => ({
        id: s.id,
        direction: 'sales',
        source: s.source,
        origin: s.origin,
        originLabel: formatSalesOrigin(s.origin),
        kind: s.kind,
        siteId: s.siteId,
        siteName: s.siteName,
        counterTeamId: s.counterTeamId,
        counterTeamName: s.counterTeamName,
        manDay: safeNumber(s.manDay),
        quantity: typeof s.quantity === 'number' ? s.quantity : undefined,
        amount: safeNumber(s.amount),
        memo: formatTeamSettlementMemo(s)
      }));

    const purchases: SettlementUnifiedLine[] = doc.purchases
      .filter((p) => !shouldHideSupportOriginal(p.origin))
      .map((p) => ({
        id: p.id,
        direction: 'purchase',
        source: p.source,
        origin: p.origin,
        originLabel: formatPurchaseOrigin(p.origin),
        kind: p.kind,
        siteId: p.siteId,
        siteName: p.siteName,
        counterTeamId: p.counterTeamId,
        counterTeamName: p.counterTeamName,
        manDay: safeNumber(p.manDay),
        amount: safeNumber(p.amount),
        memo: formatTeamSettlementMemo(p)
      }));

    const lines = [...sales, ...purchases];
    lines.sort((a, b) => {
      const s = a.siteName.localeCompare(b.siteName, 'ko');
      if (s !== 0) return s;
      if (a.direction !== b.direction) return a.direction === 'sales' ? -1 : 1;
      return a.kind.localeCompare(b.kind, 'ko');
    });
    return lines;
  }, [doc]);

  const getDeductionDetail = useCallback(
    (item: DeductionDisplayItem):
      | ({ kind: 'office_expense'; savedAmount: number } & ReturnType<typeof calculateTeamSettlementOfficeExpense>)
      | { kind: 'payroll'; rows: Array<{ workerId: string; workerName: string; manDay: number; amount: number }>; totalManDay: number; totalAmount: number }
      | { kind: 'recruiter_fee'; rows: NonNullable<TeamSettlementDeductionItem['recruiterFeeDetails']>; totalAmount: number }
      | ({ kind: 'accommodation_billing' } & ReturnType<typeof buildTeamSettlementAccommodationDetail>)
      | {
        kind: 'vehicle_billing';
        mode: 'document' | 'ledger';
        rows: Array<{ subject: string; label: string; amount: number; date?: string; note?: string }>;
        totalAmount: number;
      }
      | {
        kind: 'card_billing';
        mode: 'document' | 'ledger';
        rows: Array<{ subject: string; label: string; amount: number; date?: string; note?: string }>;
        totalAmount: number;
      }
      | {
        kind: 'team_expense_claim';
        rows: Array<{ date: string; subject: string; label: string; amount: number; note?: string }>;
        totalAmount: number;
      }
      | {
        kind: 'expense_aggregate';
        rows: ExpenseAggregateDetailRow[];
        totalAmount: number;
      }
      | null => {
      if (!doc) return null;

      const isAggregateDetailItem = String(item.id).startsWith('deduction-aggregate:');
      if (item.origin === 'accommodation_billing') {
        return { kind: 'accommodation_billing', ...(isAggregateDetailItem ? accommodationDetail : buildTeamSettlementAccommodationDetail([item], expenseSourceResult.entries, accommodationAddresses)) };
      }

      if (String(item.id).startsWith(EXPENSE_GROUP_AGGREGATE_PREFIX)) {
        const rows: ExpenseAggregateDetailRow[] = doc.deductions
          .filter(deduction => EXPENSE_DEDUCTION_ORIGINS.includes(deduction.origin) && (item.id === EXPENSE_GROUP_AGGREGATE_ALL_ID || deduction.origin === item.origin))
          .map(deduction => {
            const detail = getTeamSettlementExpenseDetail(deduction, expenseSourceResult.entries);
            return {
              key: 'expense-detail:' + deduction.id,
              origin: deduction.origin,
              originLabel: getDeductionSourceSummaryLabel(deduction.origin),
              subject: detail.rows[0]?.subject || '-',
              category: deduction.category,
              amount: detail.amount,
              memo: detail.memo,
              details: detail.rows.map(row => ({ ...row, category: row.label }))
            };
          });
        const grouped = new Map<string, ExpenseAggregateDetailRow>();
        rows.forEach(row => {
          const key = row.origin + ':' + row.subject + ':' + row.category;
          const prior = grouped.get(key);
          if (prior) grouped.set(key, { ...prior, amount: prior.amount + row.amount,
            memo: [prior.memo, row.memo].filter(Boolean).join(' / '), details: [...prior.details, ...row.details] });
          else grouped.set(key, { ...row, key });
        });
        return { kind: 'expense_aggregate', rows: [...grouped.values()], totalAmount: rows.reduce((sum, row) => sum + row.amount, 0) };
      }

      if (item.origin === 'office_expense') {
        const sales = item.officeExpenseKind ? doc.sales.filter(sale => sale.kind === item.officeExpenseKind) : doc.sales;
        const detail = calculateTeamSettlementOfficeExpense(sales, item.officeExpenseRates ?? LEGACY_TEAM_SETTLEMENT_OFFICE_RATES);
        return {
          kind: 'office_expense',
          ...detail,
          memo: item.officeExpenseKind ? `${item.officeExpenseKind} ${item.memo}` : detail.memo,
          savedAmount: item.amount
        };
      }

      if (item.origin === 'daily_advance_recruiter_fee') {
        return { kind: 'recruiter_fee', rows: item.recruiterFeeDetails ?? [], totalAmount: item.amount };
      }

      if (
        item.origin === 'daily_wage_payroll' ||
        item.origin === 'monthly_wage_payroll' ||
        item.origin === 'service_team_payroll'
      ) {
        const salaryModel =
          item.origin === 'daily_wage_payroll' ? '일급제' :
            item.origin === 'monthly_wage_payroll' ? '월급제' : '용역팀';

        const getWorkerTeamId = (r: DailyReportWorkerRow): string => {
          const v = r.workerTeamId ?? r.teamId ?? '';
          return String(v ?? '').trim();
        };

        const getResponsibleTeamId = (r: DailyReportWorkerRow): string => {
          const v = r.responsibleTeamId ?? r.teamId ?? '';
          return String(v ?? '').trim();
        };

        const isDirectWorkKind = (r: DailyReportWorkerRow): boolean => {
          const raw = String(r.siteType ?? '').trim();
          const kind = raw === '도급' || raw === '직영' || raw === '지원' ? raw : '직영';
          return kind === '도급' || kind === '직영';
        };

        const normalizeSalaryModel = (r: DailyReportWorkerRow): string => {
          const raw = typeof r.salaryModel === 'string' ? r.salaryModel : (typeof r.payType === 'string' ? r.payType : '');
          const trimmed = String(raw ?? '').trim();
          if (!trimmed) return '일급제';
          if (trimmed.includes('용역')) return '용역팀';
          if (trimmed.includes('월급')) return '월급제';
          if (trimmed.includes('일급') || trimmed.includes('일당')) return '일급제';
          return trimmed;
        };

        const grouped = new Map<string, { workerId: string; workerName: string; manDay: number; amount: number }>();

        detailRows
          .filter((r) => {
            if (normalizeSalaryModel(r) !== salaryModel) return false;
            if (salaryModel === '용역팀') {
              const responsibleTeamId = getResponsibleTeamId(r);
              return Boolean(responsibleTeamId && matchesTeam(responsibleTeamId) && isDirectWorkKind(r));
            }
            const workerTeamId = getWorkerTeamId(r);
            return Boolean(workerTeamId && matchesTeam(workerTeamId));
          })
          .forEach((r) => {
            const workerId = String(r.workerId ?? '').trim();
            if (!workerId) return;
            const prev = grouped.get(workerId) ?? { workerId, workerName: r.workerName, manDay: 0, amount: 0 };
            grouped.set(workerId, {
              workerId,
              workerName: prev.workerName || r.workerName,
              manDay: prev.manDay + safeNumber(r.manDay),
              amount: prev.amount + safeNumber(r.amount)
            });
          });

        const rows = Array.from(grouped.values()).sort((a, b) => b.amount - a.amount);
        const totalManDay = rows.reduce((sum, x) => sum + x.manDay, 0);
        const totalAmount = rows.reduce((sum, x) => sum + x.amount, 0);
        return { kind: 'payroll', rows, totalManDay, totalAmount };
      }

      if (item.origin === 'vehicle_billing' || item.origin === 'card_billing' || item.origin === 'team_expense_claim') {
        const saved = isAggregateDetailItem ? doc.deductions.filter(row => row.origin === item.origin) : [item];
        const rows = saved.flatMap(row => getTeamSettlementExpenseDetail(row, expenseSourceResult.entries).rows);
        const totalAmount = saved.reduce((sum, row) => sum + row.amount, 0);
        if (item.origin === 'team_expense_claim') return { kind: item.origin, rows: rows.map(row => ({ ...row, date: row.date || '' })), totalAmount };
        return { kind: item.origin, mode: 'document', rows, totalAmount };
      }

      return null;
    },
    [expenseSourceResult.entries, detailRows, doc, matchesTeam, accommodationAddresses, accommodationDetail]
  );

  const getLineDetailRows = useCallback(
    (line: SettlementUnifiedLine): LineDetailRow[] => {
      if (line.source !== 'auto') return [];

      const supportOrigin = isSupportOrigin(line.origin);

      const matchesSiteByIdOrName = (args: { lineSiteId?: string; lineSiteName: string; rowSiteId?: string; rowSiteName?: string }): boolean => {
        const lineSiteId = args.lineSiteId ? String(args.lineSiteId).trim() : '';
        const rowSiteId = args.rowSiteId ? String(args.rowSiteId).trim() : '';
        const lineSiteName = String(args.lineSiteName ?? '').trim();
        if (!lineSiteId && !lineSiteName) return true;
        if (lineSiteId && rowSiteId && lineSiteId === rowSiteId) return true;
        const rowSiteName = String(args.rowSiteName ?? '').trim();
        if (lineSiteName && rowSiteName && lineSiteName === rowSiteName) return true;
        return false;
      };

      if (supportOrigin) {
        const rows = getSupportDetailRowsForLine(line)
          .map((row) => {
            return {
              id: `${row.id}__${line.id}`,
              date: row.date,
              siteId: row.siteId,
              siteName: String(row.siteName ?? '').trim() || '현장 미지정',
              workerName: row.workerName,
              workerTeamName: String(row.workerTeamName ?? '').trim() || '-',
              manDay: safeNumber(row.manDay),
              unitPrice: safeNumber(row.unitPrice),
              amount: safeNumber(row.amount),
              supportDirection: row.direction,
              counterTeamId: row.counterTeamId,
              counterTeamName: row.counterTeamName
            };
          });

        const consistency = getTeamSettlementSupportDetailConsistency(safeNumber(line.manDay), rows);
        if (consistency.matches) {
          const targetAmount = Math.round(safeNumber(line.amount));
          const recordedRate = safeAverage(targetAmount, safeNumber(line.manDay));
          const rates = new Set(rows.map(row => row.unitPrice));
          if (recordedRate !== null && rates.size <= 1) rows.forEach(row => {
            row.unitPrice = recordedRate;
            row.amount = Math.round(row.manDay * recordedRate);
          });
          const currentAmount = rows.reduce((sum, row) => sum + safeNumber(row.amount), 0);
          const diff = Math.round(targetAmount - currentAmount);
          if (rows.length > 0 && diff !== 0) {
            rows[rows.length - 1].amount = safeNumber(rows[rows.length - 1].amount) + diff;
          }
        }

        return rows;
      }

      if (line.origin !== 'daily_report' && line.origin !== 'support_client_site') return [];

      const matchesSite = (r: DailyReportWorkerRow): boolean => {
        return matchesSiteByIdOrName({
          lineSiteId: line.siteId,
          lineSiteName: line.siteName,
          rowSiteId: r.siteId,
          rowSiteName: r.siteName
        });
      };

      const getWorkerTeamId = (r: DailyReportWorkerRow): string => {
        const v = r.workerTeamId ?? r.teamId ?? '';
        return String(v ?? '').trim();
      };

      const getResponsibleTeamId = (r: DailyReportWorkerRow): string => {
        const v = r.responsibleTeamId ?? r.teamId ?? '';
        return String(v ?? '').trim();
      };

      return detailRows
        .filter((r) => {
          if (!matchesSite(r)) return false;

          const workerTeamId = getWorkerTeamId(r);
          const responsibleTeamId = getResponsibleTeamId(r);

          if (line.direction === 'sales') {
            if (!matchesTeam(responsibleTeamId)) return false;
            if (line.counterTeamId || line.counterTeamName) return false;
            return true;
          }

          if (!matchesTeam(responsibleTeamId)) return false;
          if (line.counterTeamId || line.counterTeamName) return false;
          if (matchesTeam(workerTeamId)) return false;
          return true;
        })
        .map((r) => {
          const manDay = safeNumber(r.manDay);
          const settlementUnitPrice = line.origin === 'support_client_site' ? (safeAverage(line.amount, line.manDay) ?? 0) : 0;
          const unitPrice = settlementUnitPrice > 0 ? settlementUnitPrice : safeNumber(r.unitPrice);
          const amount = settlementUnitPrice > 0 ? Math.round(manDay * settlementUnitPrice) : safeNumber(r.amount);
          const siteName = String(r.siteName ?? '').trim() || '현장 미지정';
          const workerTeamName = String(r.workerTeamName ?? r.teamName ?? '').trim() || '-';
          return {
            id: `${r.reportId}:${r.workerId}`,
            date: r.date,
            siteId: r.siteId,
            siteName,
            workerName: r.workerName,
            workerTeamName,
            manDay,
            unitPrice,
            amount
          };
        });
    },
    [detailRows, getSupportDetailRowsForLine, matchesTeam]
  );

  const salesLines = useMemo(() => unifiedLines.filter((x) => x.direction === 'sales'), [unifiedLines]);
  const purchaseLines = useMemo(() => unifiedLines.filter((x) => x.direction === 'purchase'), [unifiedLines]);

  const mergeSupportLines = useCallback((lines: SettlementUnifiedLine[]): SettlementUnifiedLine[] => {
    const autoLines = lines.filter((x) => x.source === 'auto');
    const manualLines = lines.filter((x) => x.source === 'manual');

    const grouped = new Map<string, SettlementUnifiedLine>();
    const passthrough: SettlementUnifiedLine[] = [];

    autoLines.forEach((line) => {
      const counterKey = String(line.counterTeamId ?? '').trim() || String(line.counterTeamName ?? '').trim() || '-';
      if (counterKey === '-') {
        passthrough.push(line);
        return;
      }

      const key = `${line.direction}__${line.origin}__${counterKey}`;
      const prev = grouped.get(key);

      if (!prev) {
        grouped.set(key, {
          ...line,
          id: `merged_support:${line.direction}:${line.origin}:${encodeURIComponent(counterKey)}`,
          siteId: undefined,
          siteName: '',
          counterTeamName: line.counterTeamName ?? counterKey,
          quantity: undefined,
          manDay: safeNumber(line.manDay),
          amount: safeNumber(line.amount)
        });
        return;
      }

      grouped.set(key, {
        ...prev,
        manDay: safeNumber(prev.manDay) + safeNumber(line.manDay),
        amount: safeNumber(prev.amount) + safeNumber(line.amount)
      });
    });

    const merged = Array.from(grouped.values()).sort((a, b) => {
      const aName = String(a.counterTeamName ?? '').trim();
      const bName = String(b.counterTeamName ?? '').trim();
      const nameSort = aName.localeCompare(bName, 'ko');
      if (nameSort !== 0) return nameSort;
      return b.amount - a.amount;
    });

    const passSorted = [...passthrough].sort((a, b) => {
      const originSort = a.originLabel.localeCompare(b.originLabel, 'ko');
      if (originSort !== 0) return originSort;
      const manDaySort = safeNumber(b.manDay) - safeNumber(a.manDay);
      if (manDaySort !== 0) return manDaySort;
      return safeNumber(b.amount) - safeNumber(a.amount);
    });

    return [...merged, ...passSorted, ...manualLines];
  }, []);

  const salesSupportLinesMerged = useMemo(() => {
    return mergeSupportLines(salesLines.filter((x) => x.kind === '지원'));
  }, [mergeSupportLines, salesLines]);

  const salesContractDirectLines = useMemo(() => {
    const lines = salesLines.filter((x) => x.kind === '도급' || x.kind === '직영');
    return [...lines].sort((a, b) => a.kind.localeCompare(b.kind, 'ko'));
  }, [salesLines]);

  const siteSkkumiRows = useMemo(() => {
    // Follow the visible sales rows; a site spanning both work kinds appears once,
    // at its first sales occurrence. Keep the existing aggregation unchanged.
    const siteOrder = new Map<string, number>();
    salesContractDirectLines.forEach((line, index) => {
      const siteName = String(line.siteName ?? '').trim() || '현장 미지정';
      if (!siteOrder.has(siteName)) siteOrder.set(siteName, index);
    });
    return [...siteSkkumiTotals].sort((a, b) =>
      (siteOrder.get(a.siteName) ?? Number.MAX_SAFE_INTEGER) -
      (siteOrder.get(b.siteName) ?? Number.MAX_SAFE_INTEGER)
    );
  }, [salesContractDirectLines, siteSkkumiTotals]);

  const settlementAmountMissingRows = useMemo<SettlementAmountMissingRow[]>(() => {
    return salesLines
      .filter((line) => {
        if (line.source !== 'auto') return false;
        if (line.kind !== '도급' && line.kind !== '직영') return false;
        if (safeNumber(line.amount) > 0) return false;
        return safeNumber(line.manDay) > 0 || safeNumber(line.quantity) > 0;
      })
      .map((line) => ({
        key: line.id,
        kind: line.kind,
        originLabel: line.originLabel,
        siteName: String(line.siteName ?? '').trim() || '현장 미지정',
        manDay: safeNumber(line.manDay),
        amount: safeNumber(line.amount),
        reason: '정산금액 미입력'
      }))
      .sort((a, b) => {
        const kindSort = a.kind.localeCompare(b.kind, 'ko');
        if (kindSort !== 0) return kindSort;
        return a.siteName.localeCompare(b.siteName, 'ko');
      });
  }, [salesLines]);

  const validationDisplay = useMemo(() => {
    const unique = (issues: SourceDataValidationIssue[]) => [...new Map(issues.map(issue => [JSON.stringify([issue.targetId, issue.message]), issue])).values()];
    const covered = new Set(settlementAmountMissingRows.map(row => `sales-amount:${row.key}`));
    const normalize = (value: unknown) => String(value ?? '').replace(/\s+/g, '').trim();
    confirmationIssues.forEach(issue => {
      if (issue.code.startsWith('support-rate:')) covered.add(issue.code);
      const direction = issue.code.startsWith('sales-amount:') ? '지원 매출' : issue.code.startsWith('purchase-amount:') ? '지원 매입' : '';
      if (!direction) return;
      const prefix = direction === '지원 매출' ? 'sales-amount:' : 'purchase-amount:';
      const line = (direction === '지원 매출' ? doc?.sales : doc?.purchases)?.find(row => row.id === issue.code.slice(prefix.length));
      if (line?.kind === '지원' && supportRateMissingRows.some(row => row.directionLabel === direction
        && normalize(row.siteName) === normalize(line.siteName || '현장 미지정')
        && normalize(row.counterTeamName) === normalize(line.counterTeamName || '-'))) covered.add(issue.code);
    });
    const missing = confirmationIssues.filter(issue => /^(sales-amount:|purchase-amount:|support-rate:)/.test(issue.code));
    const missingCodes = new Set(missing.map(issue => issue.code));
    const extraMissing = unique(missing.filter(issue => !covered.has(issue.code)));
    const other = unique(confirmationIssues.filter(issue => !missingCodes.has(issue.code) && !issue.code.startsWith('expense-source:')));
    const expense = expenseSourceResult.status === 'loading' ? [] : [...new Set(expenseValidationMessages)];
    const amountMissingCount = settlementAmountMissingRows.length + extraMissing.length;
    const missingCount = supportRateMissingRows.length + amountMissingCount;
    return { extraMissing, other, expense, amountMissingCount, missingCount, validationCount: other.length + expense.length,
      totalCount: missingCount + other.length + expense.length };
  }, [confirmationIssues, doc, expenseSourceResult.status, expenseValidationMessages, settlementAmountMissingRows, supportRateMissingRows]);

  const purchaseSupportLinesMerged = useMemo(() => {
    return mergeSupportLines(purchaseLines.filter((x) => x.kind === '지원'));
  }, [mergeSupportLines, purchaseLines]);

  const buildSupportRateOverrideContext = useCallback((
    line: SettlementUnifiedLine,
    direction: TeamSettlementSupportDetailRow['direction'],
    row?: { counterTeamId?: string; counterTeamName?: string; siteId?: string; siteName?: string }
  ): SupportRateOverrideContext => {
    const isExternalSettlement = direction === '외부지원간곳' || direction === '외부지원온곳';
    const settlementTeamId = isExternalSettlement
      ? String(row?.counterTeamId ?? line.counterTeamId ?? '').trim()
      : selectedTeamId;
    const settlementTeamName = isExternalSettlement
      ? String(row?.counterTeamName ?? line.counterTeamName ?? '').trim()
      : selectedTeamName;

    return {
      direction,
      viewTeamId: selectedTeamId,
      viewTeamName: selectedTeamName,
      settlementTeamId,
      settlementTeamName,
      siteId: String(row?.siteId ?? line.siteId ?? row?.siteName ?? line.siteName ?? '').trim()
    };
  }, [selectedTeamId, selectedTeamName]);

  const buildSupportRateOverrideContextsForLine = useCallback((line: SettlementUnifiedLine): SupportRateOverrideContext[] => {
    const rows = getSupportDetailRowsForLine(line);

    if (rows.length > 0) {
      return rows.map((row) => buildSupportRateOverrideContext(line, row.direction, row));
    }

    return getSupportDirectionsForLine(line).map((direction) => buildSupportRateOverrideContext(line, direction));
  }, [buildSupportRateOverrideContext, getSupportDetailRowsForLine, getSupportDirectionsForLine]);

  const buildSupportRateOverrideContextsForDetailRows = useCallback((
    line: SettlementUnifiedLine,
    rows: LineDetailRow[]
  ): SupportRateOverrideContext[] => {
    return rows
      .filter((row) => Boolean(row.supportDirection))
      .map((row) => buildSupportRateOverrideContext(line, row.supportDirection as TeamSettlementSupportDetailRow['direction'], row));
  }, [buildSupportRateOverrideContext]);

  const getSupportRateOverrideKeysForContexts = useCallback((contexts: SupportRateOverrideContext[]) => {
    const teamRateKeys = new Set<string>();
    const aggregateRateKeys = new Set<string>();
    const siteRateKeys = new Set<string>();

    contexts.forEach((context) => {
      const teamRateKey = getSupportSettlementMergeKey(context.direction, context.settlementTeamId, context.settlementTeamName);
      const aggregateId = getSupportAggregateId(
        context.direction,
        context.viewTeamId,
        context.viewTeamName,
        context.settlementTeamId,
        context.settlementTeamName
      );
      const mergedAggregateId = `${MERGED_SUPPORT_AGGREGATE_PREFIX}${teamRateKey}`;

      teamRateKeys.add(teamRateKey);
      aggregateRateKeys.add(aggregateId);
      aggregateRateKeys.add(mergedAggregateId);

      const siteId = normalizeSupportIdentity(context.siteId);
      if (siteId) {
        siteRateKeys.add(getSupportMonthlySiteRateKey(teamRateKey, siteId));
        siteRateKeys.add(getSupportMonthlySiteRateKey(aggregateId, siteId));
        siteRateKeys.add(getSupportMonthlySiteRateKey(mergedAggregateId, siteId));
      }
    });

    return {
      teamRateKeys: Array.from(teamRateKeys),
      aggregateRateKeys: Array.from(aggregateRateKeys),
      siteRateKeys: Array.from(siteRateKeys)
    };
  }, []);

  const getSupportRateOverrideKeysForLine = useCallback((line: SettlementUnifiedLine) => {
    return getSupportRateOverrideKeysForContexts(buildSupportRateOverrideContextsForLine(line));
  }, [buildSupportRateOverrideContextsForLine, getSupportRateOverrideKeysForContexts]);

  const saveSupportRateOverridesForLines = useCallback(async (
    lines: SettlementUnifiedLine[],
    unitPrice: number
  ): Promise<boolean> => {
    const normalizedRate = toPositiveRate(unitPrice);
    if (!normalizedRate) return false;

    const targetKeys = lines.reduce(
      (acc, line) => {
        const keys = getSupportRateOverrideKeysForLine(line);
        keys.teamRateKeys.forEach((key) => acc.teamRateKeys.add(key));
        keys.aggregateRateKeys.forEach((key) => acc.aggregateRateKeys.add(key));
        keys.siteRateKeys.forEach((key) => acc.siteRateKeys.add(key));
        return acc;
      },
      {
        teamRateKeys: new Set<string>(),
        aggregateRateKeys: new Set<string>(),
        siteRateKeys: new Set<string>()
      }
    );

    if (targetKeys.teamRateKeys.size === 0 && targetKeys.aggregateRateKeys.size === 0 && targetKeys.siteRateKeys.size === 0) {
      return false;
    }

    const supportTeamRates: Record<string, number> = {};
    const supportAggregateRates: Record<string, number> = {};
    const supportSiteRates: Record<string, number> = {};

    targetKeys.teamRateKeys.forEach((key) => {
      supportTeamRates[key] = normalizedRate;
    });
    targetKeys.aggregateRateKeys.forEach((key) => {
      supportAggregateRates[key] = normalizedRate;
    });
    targetKeys.siteRateKeys.forEach((key) => {
      supportSiteRates[key] = normalizedRate;
    });

    const savedOverrides = await teamSettlementService.saveSupportRateOverridePatch(yearMonth, {
      supportTeamRates,
      supportAggregateRates,
      supportSiteRates
    });
    saveRateOverrides(yearMonth, savedOverrides);
    return true;
  }, [getSupportRateOverrideKeysForLine, yearMonth]);

  const saveSupportSiteRateOverridesForContexts = useCallback(async (
    contexts: SupportRateOverrideContext[],
    unitPrice: number
  ): Promise<boolean> => {
    const normalizedRate = toPositiveRate(unitPrice);
    if (!normalizedRate) return false;

    const { siteRateKeys } = getSupportRateOverrideKeysForContexts(contexts);
    if (siteRateKeys.length === 0) return false;

    const supportSiteRates: Record<string, number> = {};
    siteRateKeys.forEach((key) => {
      supportSiteRates[key] = normalizedRate;
    });

    const savedOverrides = await teamSettlementService.saveSupportRateOverridePatch(yearMonth, {
      supportSiteRates
    });
    saveRateOverrides(yearMonth, savedOverrides);
    return true;
  }, [getSupportRateOverrideKeysForContexts, yearMonth]);

  const reloadSettlementAfterSupportRateChange = useCallback(async (successMessage: string) => {
    if (!selectedTeamId || !yearMonth) return;
    try {
      await teamSettlementService.recalculateAndSaveTeamSettlement({
        yearMonth,
        teamId: selectedTeamId,
        keepConfirmed: false,
        expectedRevision: doc?.revision
      });
      toast.success(successMessage);
      await loadSettlement();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof TeamSettlementConflictError ? error.message : '지원단가 변경 실패');
    }
  }, [doc?.revision, loadSettlement, selectedTeamId, yearMonth]);

  const handleApplySupportLineRate = useCallback(async (line: SettlementUnifiedLine, rawValue: string) => {
    if (!canEdit) return;
    const unitPrice = parseMoneyInput(rawValue);
    if (unitPrice <= 0) {
      toast.error('적용할 지원단가를 입력해주세요.');
      return;
    }

    if (line.source === 'manual') {
      updateDoc((prev) => {
        const amount = Math.round(safeNumber(line.manDay) * unitPrice);
        if (line.direction === 'sales') {
          return {
            ...prev,
            sales: prev.sales.map((x) => (x.id === line.id ? { ...x, amount } : x))
          };
        }
        return {
          ...prev,
          purchases: prev.purchases.map((x) => (x.id === line.id ? { ...x, amount } : x))
        };
      });
      return;
    }

    let saved = false;
    try {
      saved = await saveSupportRateOverridesForLines([line], unitPrice);
    } catch (error) {
      console.error(error);
      toast.error('지원단가를 서버에 저장하지 못했습니다.');
      return;
    }
    if (!saved) {
      toast.error('지원단가 적용 대상이 없습니다.');
      return;
    }

    await reloadSettlementAfterSupportRateChange('지원단가 변경 완료');
  }, [canEdit, reloadSettlementAfterSupportRateChange, saveSupportRateOverridesForLines, updateDoc]);

  const handleApplySupportSiteRate = useCallback(async (line: SettlementUnifiedLine, siteRows: LineDetailRow[], rawValue: string) => {
    if (!canEdit) return;
    const unitPrice = parseMoneyInput(rawValue);
    if (unitPrice <= 0) {
      toast.error('적용할 지원단가를 입력해주세요.');
      return;
    }

    const contexts = buildSupportRateOverrideContextsForDetailRows(line, siteRows);
    if (contexts.length === 0) {
      toast.error('현장별 지원단가 적용 대상이 없습니다.');
      return;
    }

    let saved = false;
    try {
      saved = await saveSupportSiteRateOverridesForContexts(contexts, unitPrice);
    } catch (error) {
      console.error(error);
      toast.error('현장별 지원단가를 서버에 저장하지 못했습니다.');
      return;
    }
    if (!saved) {
      toast.error('현장별 지원단가 적용 대상이 없습니다.');
      return;
    }

    await reloadSettlementAfterSupportRateChange('현장별 지원단가 변경 완료');
  }, [
    buildSupportRateOverrideContextsForDetailRows,
    canEdit,
    reloadSettlementAfterSupportRateChange,
    saveSupportSiteRateOverridesForContexts
  ]);

  const handleApplyBulkSupportRate = useCallback(async () => {
    if (!canEdit) return;
    const unitPrice = parseMoneyInput(bulkSupportRateInput);
    if (unitPrice <= 0) {
      toast.error('적용할 지원단가를 입력해주세요.');
      return;
    }

    const autoSupportLines = [...salesSupportLinesMerged, ...purchaseSupportLinesMerged]
      .filter((line) => line.source === 'auto' && isSupportOrigin(line.origin));
    if (autoSupportLines.length === 0) {
      toast.error('일괄변경할 지원 내역이 없습니다.');
      return;
    }

    let saved = false;
    try {
      saved = await saveSupportRateOverridesForLines(autoSupportLines, unitPrice);
    } catch (error) {
      console.error(error);
      toast.error('일괄 지원단가를 서버에 저장하지 못했습니다.');
      return;
    }
    if (!saved) {
      toast.error('지원단가 적용 대상이 없습니다.');
      return;
    }

    setBulkSupportRateInput(formatCurrency(unitPrice));
    await reloadSettlementAfterSupportRateChange('지원단가 일괄변경 완료');
  }, [
    bulkSupportRateInput,
    canEdit,
    purchaseSupportLinesMerged,
    reloadSettlementAfterSupportRateChange,
    salesSupportLinesMerged,
    saveSupportRateOverridesForLines
  ]);



  const renderTransactionLineRows = (
    lines: SettlementUnifiedLine[],
    options?: { showKindColumn?: boolean; showSupportRateColumn?: boolean }
  ) => {
    const showKindColumn = options?.showKindColumn ?? true;
    const showSupportRateColumn = options?.showSupportRateColumn ?? false;
    const detailColSpan = (showKindColumn ? 6 : 5) + (showSupportRateColumn ? 1 : 0);

    return lines.map((line) => {
      const linePath = ['transaction', `${line.direction}:${line.id}`];
      const isExpanded = accordion.isOpen(linePath);
      const editableManual = canEdit && line.source === 'manual';
      const isMergedSupportLine = line.source === 'auto' && line.id.startsWith('merged_support:');
      const showSiteInsteadOfCounterTeam = line.kind === '도급' || line.kind === '직영';
      const editableAmount =
        canEdit && (line.source === 'manual' || (line.direction === 'sales' && (line.kind === '도급' || line.kind === '직영')));

      const isSupportSales = line.direction === 'sales' && line.kind === '지원';
      const isSupportPurchase = line.direction === 'purchase' && line.kind === '지원';

      const summaryRowClassName =
        isSupportSales
          ? 'bg-purple-50'
          : isSupportPurchase
            ? 'bg-orange-50'
            : line.source === 'manual'
              ? 'bg-amber-50'
              : 'bg-white';

      const detail = isExpanded ? getLineDetailRows(line) : [];
      const isSupportFeeLine = isSupportSettlementOrigin(line.origin);
      const lineIsSupportOrigin = isSupportOrigin(line.origin);
      const supportUnitPrice = line.kind === '지원' ? safeAverage(safeNumber(line.amount), safeNumber(line.manDay)) : null;
      const supportRateAvg = isSupportFeeLine ? supportUnitPrice : null;
      const showSiteRateColumn = lineIsSupportOrigin && line.kind === '지원';
      const siteDetailColSpan = showSiteRateColumn ? 6 : 5;
      const supportDetailConsistency = getTeamSettlementSupportDetailConsistency(safeNumber(line.manDay), detail);
      const hasSupportDetailMismatch = lineIsSupportOrigin && detail.length > 0 && !supportDetailConsistency.matches;

      const siteSummaries = (() => {
        if (detail.length === 0) return [] as Array<{ key: string; siteId?: string; siteName: string; manDay: number; amount: number; rows: LineDetailRow[] }>;
        const grouped = new Map<string, { key: string; siteId?: string; siteName: string; manDay: number; amount: number; rows: LineDetailRow[] }>();
        detail.forEach((r) => {
          const siteId = String(r.siteId ?? '').trim();
          const siteName = String(r.siteName ?? '').trim() || '현장 미지정';
          const key = siteId || normalizeRateLookupKey(siteName) || siteName;
          const prev = grouped.get(key) ?? { key, siteId: siteId || undefined, siteName, manDay: 0, amount: 0, rows: [] as LineDetailRow[] };
          grouped.set(key, {
            key,
            siteId: prev.siteId || siteId || undefined,
            siteName,
            manDay: prev.manDay + safeNumber(r.manDay),
            amount: prev.amount + safeNumber(r.amount),
            rows: [...prev.rows, r]
          });
        });
        return Array.from(grouped.values()).sort((a, b) => b.manDay - a.manDay);
      })();

      return (
        <React.Fragment key={line.id}>
          <tr className={summaryRowClassName}>
            {showKindColumn && (
              <td data-label="구분" className="px-2 py-2 border text-center align-middle whitespace-nowrap">
                <span
                  className={`inline-flex items-center px-2 py-1 rounded-full border text-xs font-semibold ${getKindBadgeClassName(
                    line.kind
                  )}`}
                >
                  {line.kind}
                </span>
              </td>
            )}
            <td data-label={showSiteInsteadOfCounterTeam ? '현장' : '상대팀'} className="px-2 py-2 border text-center align-middle whitespace-nowrap">
              {showSiteInsteadOfCounterTeam ? (
                editableManual ? (
                  <input aria-label={showSiteInsteadOfCounterTeam ? '현장' : '상대팀'}
                    className="mx-auto block w-full border rounded px-2 py-1 text-center"
                    value={line.siteName}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (line.direction === 'sales') {
                        updateDoc((prev) => ({
                          ...prev,
                          sales: prev.sales.map((x) => (x.id === line.id ? { ...x, siteName: next } : x))
                        }));
                      } else {
                        updateDoc((prev) => ({
                          ...prev,
                          purchases: prev.purchases.map((x) => (x.id === line.id ? { ...x, siteName: next } : x))
                        }));
                      }
                    }}
                  />
                ) : (
                  <div className="text-center text-slate-800 font-medium">{String(line.siteName ?? '').trim() || '-'}</div>
                )
              ) : editableManual ? (
                <input aria-label={showSiteInsteadOfCounterTeam ? '현장' : '상대팀'}
                  className="mx-auto block w-full border rounded px-2 py-1 text-center"
                  value={line.counterTeamName ?? ''}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (line.direction === 'sales') {
                      updateDoc((prev) => ({
                        ...prev,
                        sales: prev.sales.map((x) => (x.id === line.id ? { ...x, counterTeamName: next } : x))
                      }));
                    } else {
                      updateDoc((prev) => ({
                        ...prev,
                        purchases: prev.purchases.map((x) => (x.id === line.id ? { ...x, counterTeamName: next } : x))
                      }));
                    }
                  }}
                />
              ) : (
                <div className="text-center font-bold text-slate-900">{line.counterTeamName ?? '-'}</div>
              )}
            </td>
            <td data-label="공수" className="px-1 py-2 border text-center align-middle whitespace-nowrap">
              <input aria-label="공수"
                className="mx-auto block w-20 border rounded px-2 py-1 text-center"
                value={formatManDay1(line.manDay)}
                disabled={!editableManual}
                onChange={(e) => {
                  const n = safeNumber(e.target.value);
                  if (line.direction === 'sales') {
                    updateDoc((prev) => ({
                      ...prev,
                      sales: prev.sales.map((x) => (x.id === line.id ? { ...x, manDay: n } : x))
                    }));
                  } else {
                    updateDoc((prev) => ({
                      ...prev,
                      purchases: prev.purchases.map((x) => (x.id === line.id ? { ...x, manDay: n } : x))
                    }));
                  }
                }}
              />
            </td>
            {showSupportRateColumn && (
              <td data-label="지원단가" className="px-1 py-2 border text-center align-middle whitespace-nowrap">
                <input aria-label="지원단가"
                  key={`support-rate:${line.id}:${Math.round(supportUnitPrice ?? 0)}`}
                  type="text"
                  inputMode="numeric"
                  className="mx-auto block w-24 border rounded px-2 py-1 text-center font-medium text-sky-700 disabled:bg-slate-50 disabled:text-slate-500"
                  defaultValue={supportUnitPrice ? formatCurrency(Math.round(supportUnitPrice)) : ''}
                  disabled={!canEdit || line.kind !== '지원'}
                  placeholder="0"
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => {
                    const current = Math.round(supportUnitPrice ?? 0);
                    const next = parseMoneyInput(e.currentTarget.value);
                    if (next !== current) {
                      void handleApplySupportLineRate(line, e.currentTarget.value);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                />
              </td>
            )}
            <td data-label={line.kind === '지원' ? '노임총액' : '금액'} className="px-1 py-2 border text-center align-middle whitespace-nowrap">
              <CurrencyInput aria-label={line.kind === '지원' ? '노임총액' : '금액'}
                className="mx-auto block w-28 border rounded px-2 py-1 text-center"
                value={line.amount}
                disabled={!editableAmount}
                emptyWhenZero={line.direction === 'sales' && showSiteInsteadOfCounterTeam}
                placeholder={line.direction === 'sales' && showSiteInsteadOfCounterTeam ? '금액 입력' : undefined}
                onChange={(n) => {
                  if (line.direction === 'sales') {
                    updateDoc((prev) => ({
                      ...prev,
                      sales: prev.sales.map((x) => (
                        x.id === line.id
                          ? { ...x, amount: n, amountOverridden: line.source === 'auto' ? true : x.amountOverridden }
                          : x
                      ))
                    }));
                  } else {
                    updateDoc((prev) => ({
                      ...prev,
                      purchases: prev.purchases.map((x) => (x.id === line.id ? { ...x, amount: n } : x))
                    }));
                  }
                }}
              />
            </td>
            <td data-label="비고" className="px-2 py-2 border text-center align-middle">
              <div className="flex min-w-0 items-center gap-2 md:min-w-[220px]">
                <input aria-label="비고"
                  className="team-settlement-page__readonly-input min-w-0 flex-1 border rounded px-2 py-1 text-center"
                  value={line.memo ?? ''}
                  disabled={!canEdit || isMergedSupportLine}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (line.direction === 'sales') {
                      updateDoc((prev) => ({
                        ...prev,
                        sales: prev.sales.map((x) => (x.id === line.id ? { ...x, memo: next } : x))
                      }));
                    } else {
                      updateDoc((prev) => ({
                        ...prev,
                        purchases: prev.purchases.map((x) => (x.id === line.id ? { ...x, memo: next } : x))
                      }));
                    }
                  }}
                />
                {(!canEdit || isMergedSupportLine) && <span className="team-settlement-page__readonly-value">{(line.memo ?? '') || '—'}</span>}
              </div>
            </td>
            <td data-label="상세" className="px-2 py-2 border text-center">
              <div className="flex items-center justify-center gap-1">
                <button
                  type="button"
                  className={ghostButtonClassName}
                  aria-expanded={isExpanded}
                  onClick={() => accordion.toggle(linePath)}
                >
                  {isExpanded ? '닫기' : '상세'}
                </button>
              </div>
            </td>
          </tr>

          {isExpanded && (
            <tr className={summaryRowClassName}>
              <td className="px-3 py-3 border" colSpan={detailColSpan}>
                <div className="rounded-lg border bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-800">{lineIsSupportOrigin ? '인력교류 상세' : '출력 상세'}</div>
                    {line.direction === 'sales' && line.source === 'manual' && (
                      <button
                        type="button"
                        aria-label="수기 매출 삭제"
                        className="rounded-md border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={!editableManual}
                        onClick={() => updateDoc(prev => ({
                          ...prev,
                          sales: prev.sales.filter(item => item.id !== line.id || item.source !== 'manual')
                        }))}
                      >
                        삭제
                      </button>
                    )}
                  </div>
                  <div className="text-sm text-slate-500 mt-1">
                    {detail.length > 0
                      ? `총 ${detail.length}건 / ${siteSummaries.length}개 현장`
                      : '상세 데이터 없음 (수기 항목이거나 필터 조건에 해당 없음)'}
                  </div>

                  {lineIsSupportOrigin && supportDetailError && <div role="alert" className="mt-3 text-sm text-amber-800">
                    인력교류 상세를 불러오지 못했습니다.
                    <button type="button" className="ml-2 underline" onClick={() => setSupportDetailRetry(value => value + 1)}>다시 조회</button>
                  </div>}

                  {hasSupportDetailMismatch && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
                      <div>
                        <div className="text-sm font-black text-rose-900">지원 공수 요약과 상세가 일치하지 않습니다.</div>
                        <div className="mt-0.5 text-xs font-semibold text-rose-700">
                          요약 {formatManDay1(supportDetailConsistency.expectedManDay)}공수 · 상세 {formatManDay1(supportDetailConsistency.detailManDay)}공수
                          {supportDetailData.source === 'live'
                            ? ' · 저장 후 일보가 변경된 구 스냅샷입니다.'
                            : ' · 저장된 상세 스냅샷을 다시 생성해야 합니다.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-black text-rose-800 hover:bg-rose-100"
                        onClick={() => void handleRecalculate()}
                        disabled={!canWrite || saveState === 'saving'}
                      >
                        재집계해서 맞추기
                      </button>
                    </div>
                  )}

                  {editableManual && (
                    <div className="mt-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <div>
                          <div className="text-xs text-slate-500 mb-1">현장</div>
                          <input
                            className="w-full border rounded px-2 py-1"
                            value={line.siteName}
                            onChange={(e) => {
                              const next = e.target.value;
                              if (line.direction === 'sales') {
                                updateDoc((prev) => ({
                                  ...prev,
                                  sales: prev.sales.map((x) => (x.id === line.id ? { ...x, siteName: next } : x))
                                }));
                              } else {
                                updateDoc((prev) => ({
                                  ...prev,
                                  purchases: prev.purchases.map((x) => (x.id === line.id ? { ...x, siteName: next } : x))
                                }));
                              }
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {isSupportFeeLine && (
                    <div className="text-sm text-slate-500 mt-1">평균 지원단가: {formatAverageCurrency(supportRateAvg)}</div>
                  )}

                  {detail.length > 0 && (
                    <div className="mt-3 space-y-3">
                      <div className="overflow-auto">
                        <table role="table" aria-label="현장별 정산 상세" className="team-settlement-page__site-detail w-full text-sm border-collapse">
                          <thead>
                            <tr className="bg-slate-50 text-slate-600">
                              <th scope="col" className="text-left px-2 py-2 border">현장</th>
                              <th scope="col" className="text-right px-2 py-2 border">작업자수</th>
                              <th scope="col" className="text-right px-2 py-2 border">공수 합계</th>
                              {showSiteRateColumn && <th scope="col" className="text-right px-2 py-2 border">지원단가</th>}
                              <th scope="col" className="text-right px-2 py-2 border">{lineIsSupportOrigin ? '노임총액 합계' : '금액 합계'}</th>
                              <th scope="col" className="text-center px-2 py-2 border">상세</th>
                            </tr>
                          </thead>
                          <tbody>
                            {siteSummaries.map((site) => {
                              const siteKey = `${line.id}__${site.key}`;
                              const isSiteExpanded = accordion.isOpen([...linePath, siteKey]);
                              const workerKeySet = new Set(site.rows.map((r) => `${r.workerName}__${r.workerTeamName || ''}`));
                              const workerCount = workerKeySet.size;
                              const siteSupportUnitPrice = safeAverage(site.amount, site.manDay);

                              const workerSummaries = (() => {
                                const grouped = new Map<
                                  string,
                                  { date: string; workerName: string; workerTeamName: string; manDay: number; amount: number }
                                >();

                                site.rows.forEach((r) => {
                                  const date = String(r.date ?? '').trim();
                                  const workerName = String(r.workerName ?? '').trim() || '-';
                                  const workerTeamName = String(r.workerTeamName ?? '').trim() || '-';
                                  const key = JSON.stringify([date, workerName, workerTeamName]);
                                  const prev = grouped.get(key) ?? { date, workerName, workerTeamName, manDay: 0, amount: 0 };
                                  grouped.set(key, {
                                    date,
                                    workerName,
                                    workerTeamName,
                                    manDay: prev.manDay + safeNumber(r.manDay),
                                    amount: prev.amount + safeNumber(r.amount)
                                  });
                                });

                                return Array.from(grouped.values()).sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
                              })();

                              return (
                                <React.Fragment key={siteKey}>
                                  <tr role="row" className="bg-white">
                                    <td data-label="현장" className="px-2 py-2 border">{site.siteName}</td>
                                    <td data-label="작업자수" className="px-2 py-2 border text-right">{workerCount}</td>
                                    <td data-label="공수 합계" className="px-2 py-2 border text-right">{formatManDay1(site.manDay)}</td>
                                    {showSiteRateColumn && (
                                      <td data-label="지원단가" className="px-2 py-2 border text-right">
                                        <input aria-label="지원단가"
                                          key={`support-site-rate:${line.id}:${site.key}:${Math.round(siteSupportUnitPrice ?? 0)}`}
                                          type="text"
                                          inputMode="numeric"
                                          className="w-24 border rounded px-2 py-1 text-right font-medium text-sky-700 disabled:bg-slate-50 disabled:text-slate-500"
                                          defaultValue={siteSupportUnitPrice ? formatCurrency(Math.round(siteSupportUnitPrice)) : ''}
                                          disabled={!canEdit}
                                          placeholder="0"
                                          onFocus={(e) => e.currentTarget.select()}
                                          onBlur={(e) => {
                                            const current = Math.round(siteSupportUnitPrice ?? 0);
                                            const next = parseMoneyInput(e.currentTarget.value);
                                            if (next !== current) {
                                              void handleApplySupportSiteRate(line, site.rows, e.currentTarget.value);
                                            }
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.currentTarget.blur();
                                            }
                                          }}
                                        />
                                      </td>
                                    )}
                                    <td data-label={lineIsSupportOrigin ? '노임총액 합계' : '금액 합계'} className="px-2 py-2 border text-right">{formatCurrency(site.amount)}</td>
                                    <td data-label="상세" className="px-2 py-2 border text-center">
                                      <button
                                        type="button"
                                        className={ghostButtonClassName}
                                        aria-expanded={isSiteExpanded}
                                        onClick={() => accordion.toggle([...linePath, siteKey])}
                                      >
                                        {isSiteExpanded ? '닫기' : '상세'}
                                      </button>
                                    </td>
                                  </tr>

                                  {isSiteExpanded && (
                                    <tr role="row" className="bg-white">
                                      <td className="px-3 py-3 border" colSpan={siteDetailColSpan}>
                                        <div className="rounded-lg border bg-slate-50 p-3">
                                          <div className="text-sm font-semibold text-slate-700">작업자 상세 ({site.siteName})</div>
                                          <div className="mt-2 overflow-auto">
                                            <table role="table" className="team-settlement-page__worker-detail w-full text-sm border-collapse" aria-label={`작업자 상세 (${site.siteName})`}>
                                              <thead>
                                                <tr className="bg-white text-slate-600">
                                                  <th scope="col" className="text-left px-2 py-2 border">날짜</th>
                                                  <th scope="col" className="text-left px-2 py-2 border">작업자</th>
                                                  <th scope="col" className="text-left px-2 py-2 border">소속팀</th>
                                                  <th scope="col" className="text-right px-2 py-2 border">공수</th>
                                                  <th scope="col" className="text-right px-2 py-2 border">평균단가</th>
                                                  <th scope="col" className="text-right px-2 py-2 border">{lineIsSupportOrigin ? '노임총액' : '금액'}</th>
                                                </tr>
                                              </thead>
                                              <tbody>
                                                {workerSummaries.map((w) => {
                                                  const avgUnit = safeAverage(w.amount, w.manDay);
                                                  return (
                                                    <tr role="row" key={JSON.stringify([siteKey, w.date, w.workerName, w.workerTeamName])} className="bg-white">
                                                      <td data-label="날짜" className="px-2 py-2 border">{w.date.replace(/^\d{2}(\d{2}-\d{2}-\d{2})$/, '$1') || '-'}</td>
                                                      <td data-label="작업자" className="px-2 py-2 border">{w.workerName}</td>
                                                      <td data-label="소속팀" className="px-2 py-2 border">{w.workerTeamName}</td>
                                                      <td data-label="공수" className="px-2 py-2 border text-right">{formatManDay1(w.manDay)}</td>
                                                      <td data-label="평균단가" className="px-2 py-2 border text-right">{formatAverageCurrency(avgUnit)}</td>
                                                      <td data-label={lineIsSupportOrigin ? '노임총액' : '금액'} className="px-2 py-2 border text-right">{formatCurrency(w.amount)}</td>
                                                    </tr>
                                                  );
                                                })}
                                              </tbody>
                                            </table>
                                          </div>
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </td>
            </tr>
          )}
        </React.Fragment>
      );
    });
  };

  const officeFeesButton = (label: string) => canWrite && onOpenOfficeFees && (
    <button type="button" className="team-settlement-page__office-fees" disabled={saveState === 'saving'}
      onClick={async () => {
        if (await confirmBeforeDiscard('사무실비 통합조회')) onOpenOfficeFees(yearMonth, selectedTeamId);
      }}>
      <TableProperties size={15} aria-hidden />{label}
    </button>
  );

  const renderAdjustmentGroup = (group: DeductionGroup) => (
    <div key={group.key} role={group.key === 'manual' ? 'region' : undefined} aria-label={group.key === 'manual' ? '기타공제' : undefined}
      id={group.key === 'payroll' ? 'settlement-invoice-deduction' : group.key === 'manual' ? 'settlement-other-deductions' : undefined} className="team-settlement-page__adjustment-group border-t border-slate-200 pt-4 first:border-t-0 first:pt-0">
      <div role="group" aria-label={`${group.title} 합계`} className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-800">{group.title}</h3>
          {group.key !== 'payroll' && group.key !== 'expense' && (
            <div className="text-xs text-slate-500 mt-0.5">{group.description}</div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 text-right">
          {group.key === 'office_expense' && officeFeesButton('전체 팀 보기')}
          {canWrite && group.key === 'manual' && <button type="button" aria-label="기타공제 수기 추가" className={addButtonClassName}
            onClick={handleAddManualDeduction} disabled={!canEdit}>+ 수기 추가</button>}
          {group.key === 'payroll' && (<>
            <button
              type="button"
              onClick={() => setInvoiceOpen('daily')}
              disabled={!canPreviewInvoice}
              className={`team-settlement-page__statement-button ${primaryButtonClassName}`}
              title="대납출력부에서 현재 팀과 월의 청구서를 만듭니다"
            >
              대납청구서 보기
            </button>
            <button type="button" onClick={() => setInvoiceOpen('service')} disabled={!canPreviewInvoice}
              className={`team-settlement-page__statement-button ${primaryButtonClassName}`}
              title="대납출력부에서 현재 팀과 월의 용역비 청구서를 만듭니다">용역비청구 보기</button>
          </>)}
          <div>
            <div className="text-sm font-extrabold text-slate-900">{formatCurrency(group.totalAmount)}원</div>
            {group.key === 'payroll' && <div className="text-[11px] text-slate-500">인력소개비 포함</div>}
          </div>
        </div>
      </div>

      {group.items.some(item => item.origin === 'office_expense' && !item.officeExpenseRates) && (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          사무실비 새 기준은 도급 공수×10,000원 + 직영 공수×5,000원입니다.
          {' '}{doc?.confirmedAt ? '확정취소 후 재집계하면' : '상단의 재집계를 누르면'} 이 정산에도 새 기준이 적용됩니다.
        </p>
      )}

      {group.key === 'payroll' && group.items.every(item => item.origin === 'daily_advance_invoice') ? (
        <TeamSettlementInvoiceDetail key={`${doc?.teamId}:${doc?.yearMonth}`} expandedKey={accordion.child(['invoice'])} onToggle={key => accordion.toggle(['invoice', key])} items={group.items.filter(item => item.origin === 'daily_advance_invoice')} />
      ) : <div className="mt-2 overflow-auto">
        <table aria-label={group.key === 'manual' ? '기타공제 내역' : undefined} data-compact="adjustment" className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-slate-50 text-slate-600">
              <th scope="col" className="text-left px-2 py-2 border">구분</th>
              <th scope="col" className="text-left px-2 py-2 border">항목</th>
              <th scope="col" className="text-right px-2 py-2 border">금액</th>
              <th scope="col" data-label="비고" className="text-left px-2 py-2 border">비고</th>
              <th scope="col" className="text-center px-2 py-2 border whitespace-nowrap">상세</th>
            </tr>
          </thead>
          <tbody>
            {group.displayItems.length === 0 ? (
              <tr className="bg-white">
                <td className="px-2 py-3 border text-center text-slate-400" colSpan={5}>
                  내역 없음
                </td>
              </tr>
            ) : group.displayItems.map((item) => {
        const editableRow = canEdit && item.source === 'manual';
        const canExpand =
          item.source === 'auto' && !item.isOfficeExpenseAdjustment &&
          (
            item.origin === 'office_expense' ||
            item.origin === 'daily_wage_payroll' ||
            item.origin === 'monthly_wage_payroll' ||
            item.origin === 'service_team_payroll' ||
            item.origin === 'daily_advance_recruiter_fee' ||
            item.origin === 'team_expense_claim' ||
            item.origin === 'accommodation_billing' ||
            item.origin === 'vehicle_billing' ||
            item.origin === 'card_billing'
          );
        const isExpanded = canExpand && accordion.isOpen(['deduction', item.id]);
        const detail = isExpanded ? getDeductionDetail(item) : null;
        return (
          <React.Fragment key={item.id}>
            <tr className={item.source === 'auto' ? 'bg-white' : 'bg-amber-50'}>
              <td data-label="구분" className="px-2 py-2 border text-slate-700">
                {getDeductionDisplayOriginLabel(item)}
              </td>
              <td data-label="항목" className="px-2 py-2 border">
                <input aria-label="항목"
                  className="team-settlement-page__readonly-input w-full border rounded px-2 py-1"
                  value={formatTeamSettlementCategory(item, expenseCategoryLabels)}
                  disabled={!editableRow}
                  onChange={(e) => {
                    const next = e.target.value;
                    updateDoc((prev) => ({
                      ...prev,
                      deductions: prev.deductions.map((x) => (x.id === item.id ? { ...x, category: next } : x))
                    }));
                  }}
                />
                {(!editableRow) && <span className="team-settlement-page__readonly-value">{formatTeamSettlementCategory(item, expenseCategoryLabels) || '—'}</span>}
              </td>
              <td data-label="금액" className="px-2 py-2 border text-right">
                <CurrencyInput aria-label="금액"
                  className="w-full border rounded px-2 py-1 text-right"
                  value={item.amount}
                  disabled={!editableRow}
                  onChange={(n) => {
                    updateDoc((prev) => ({
                      ...prev,
                      deductions: prev.deductions.map((x) => (x.id === item.id ? { ...x, amount: n } : x))
                    }));
                  }}
                />
              </td>
              <td data-label="비고" className="px-2 py-2 border">
                <div className="flex min-w-0 items-center gap-2 md:min-w-[220px]">
                  <input aria-label="비고"
                    className="team-settlement-page__readonly-input min-w-0 flex-1 border rounded px-2 py-1"
                    value={formatTeamSettlementMemo(item)}
                    disabled={!editableRow}
                    onChange={(e) => {
                      const next = e.target.value;
                      updateDoc((prev) => ({
                        ...prev,
                        deductions: prev.deductions.map((x) => (x.id === item.id ? { ...x, memo: next } : x))
                      }));
                    }}
                  />
                  {(!editableRow) && <span className="team-settlement-page__readonly-value">{formatTeamSettlementMemo(item) || '—'}</span>}
                </div>
              </td>
              <td data-label="상세" className="px-2 py-2 border text-center">
                <div className="flex items-center justify-center gap-1">
                  {canExpand && (
                    <button
                      type="button"
                      className={ghostButtonClassName}
                      aria-expanded={isExpanded}
                      onClick={() => accordion.toggle(['deduction', item.id])}
                    >
                      {isExpanded ? '닫기' : '상세'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="px-2 py-1 rounded border bg-white text-slate-700 disabled:opacity-50"
                    disabled={!editableRow}
                    onClick={() => {
                      updateDoc((prev) => ({
                        ...prev,
                        deductions: prev.deductions.filter((x) => x.id !== item.id)
                      }));
                    }}
                  >
                    삭제
                  </button>
                </div>
              </td>
            </tr>

            {isExpanded && detail && (
              <tr className={item.source === 'auto' ? 'bg-white' : 'bg-amber-50'}>
                <td className="px-3 py-3 border" colSpan={5}>
                  <div className={`rounded-lg border bg-white p-3 ${group.key === 'expense' ? 'team-settlement-page__expense-expanded-detail' : ''}`}>
                    {detail.kind === 'office_expense' && (
                      <TeamSettlementOfficeExpenseDetail detail={detail} />
                    )}

                    {detail.kind === 'recruiter_fee' && (
                      <div>
                        <div className="text-sm font-semibold text-slate-800">인력소개비 상세</div>
                        <p className="mt-1 text-xs text-slate-500">청구서에 저장한 작업자별 소개비입니다. 청구금액에 포함되어 공제됩니다.</p>
                        <table aria-label="인력소개비 상세 내역" className="mt-3 w-full text-xs border-collapse">
                          <thead><tr className="bg-slate-50 text-slate-600">
                            <th scope="col" className="border px-2 py-2 text-left">작업자</th>
                            <th scope="col" className="border px-2 py-2 text-right">인력소개비</th>
                          </tr></thead>
                          <tbody>{detail.rows.length ? detail.rows.map(row => <tr key={row.workerId}>
                            <td data-label="작업자" className="border px-2 py-2">{row.workerName}</td>
                            <td data-label="인력소개비" className="border px-2 py-2 text-right">{formatCurrency(row.amount)}원</td>
                          </tr>) : <tr><td colSpan={2} className="border px-2 py-3 text-slate-500">저장된 상세내역이 없습니다. 재집계하면 작업자별 소개비가 반영됩니다.</td></tr>}</tbody>
                          <tfoot><tr className="font-bold"><th scope="row" className="border px-2 py-2 text-left">소개비 합계</th><td className="border px-2 py-2 text-right">{formatCurrency(detail.totalAmount)}원</td></tr></tfoot>
                        </table>
                      </div>
                    )}

                    {detail.kind === 'payroll' && (
                      <div>
                        <div className="text-sm font-semibold text-slate-800">급여 상세</div>
                        <div className="text-xs text-slate-500 mt-1">
                          작업자별 공수·급여 내역
                        </div>

                        <div className="mt-3 overflow-auto">
                          <table aria-label="급여 상세 내역" className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-50 text-slate-600">
                                <th scope="col" className="text-left px-2 py-2 border">작업자</th>
                                <th scope="col" className="text-right px-2 py-2 border">공수</th>
                                <th scope="col" className="text-right px-2 py-2 border">급여</th>
                                <th scope="col" className="text-right px-2 py-2 border">총급여</th>
                              </tr>
                            </thead>
                            <tbody>
                              {detail.rows.length === 0 ? (
                                <tr>
                                  <td className="px-2 py-2 border text-slate-500" colSpan={4}>
                                    데이터 없음
                                  </td>
                                </tr>
                              ) : (
                                detail.rows.map((r) => (
                                  <tr key={r.workerId} className="bg-white">
                                    <td data-label="작업자" className="px-2 py-2 border text-slate-800 font-medium">{r.workerName}</td>
                                    <td data-label="공수" className="px-2 py-2 border text-right">{formatManDay1(r.manDay)}</td>
                                    <td data-label="급여" className="px-2 py-2 border text-right">
                                      {formatAverageCurrency(safeAverage(r.amount, r.manDay))}
                                    </td>
                                    <td data-label="총급여" className="px-2 py-2 border text-right">{formatCurrency(r.amount)}</td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>

                        <div className="mt-3 text-sm">
                          <div className="flex items-center justify-between">
                            <div className="text-slate-600">총공수</div>
                            <div className="font-bold text-slate-900">{formatManDay1(detail.totalManDay)}</div>
                          </div>
                          <div className="flex items-center justify-between mt-1">
                            <div className="text-slate-600">총급여</div>
                            <div className="font-bold text-slate-900">{formatCurrency(detail.totalAmount)}원</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {detail.kind === 'accommodation_billing' && (
                      <TeamSettlementAccommodationDetail key={`${doc?.teamId}:${doc?.yearMonth}`} detail={detail} addressStatus={accommodationAddressStatus} expandedKey={accordion.child(['deduction', item.id])} onToggle={key => accordion.toggle(['deduction', item.id, key])} />
                    )}

                    {detail.kind === 'vehicle_billing' && (
                      <div>
                        <div className="text-sm font-semibold text-slate-800">차량 공제 상세</div>
                        <div className="text-xs text-slate-500 mt-1">
                          정산에 반영된 차량 금액 기준
                        </div>

                        <div className="mt-3 overflow-auto">
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-50 text-slate-600">
                                <th scope="col" className="text-left px-2 py-2 border">차량</th>
                                <th scope="col" className="text-left px-2 py-2 border">항목</th>
                                <th scope="col" className="text-left px-2 py-2 border">구분</th>
                                <th scope="col" className="text-left px-2 py-2 border">일자</th>
                                <th scope="col" className="text-right px-2 py-2 border">금액</th>
                              </tr>
                            </thead>
                            <tbody>
                              {detail.rows.length === 0 ? (
                                <tr>
                                  <td className="px-2 py-2 border text-slate-500" colSpan={5}>
                                    데이터 없음
                                  </td>
                                </tr>
                              ) : (
                                detail.rows.map((row, idx) => (
                                  <tr key={`vehicle-row-${idx}`} className="bg-white">
                                    <td data-label="차량" className="px-2 py-2 border text-slate-800 font-medium">{row.subject}</td>
                                    <td data-label="항목" className="px-2 py-2 border">{row.label}</td>
                                    <td data-label="구분" className="px-2 py-2 border">{row.note ?? '-'}</td>
                                    <td data-label="일자" className="px-2 py-2 border">{row.date ?? '-'}</td>
                                    <td data-label="금액" className="px-2 py-2 border text-right">{formatCurrency(row.amount)}</td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>

                        <div className="mt-3 text-sm">
                          <div className="flex items-center justify-between mt-1">
                            <div className="text-slate-600">총금액</div>
                            <div className="font-bold text-slate-900">{formatCurrency(detail.totalAmount)}원</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {detail.kind === 'card_billing' && (
                      <div>
                        <div className="text-sm font-semibold text-slate-800">카드 공제 상세</div>
                        <div className="text-xs text-slate-500 mt-1">
                          {detail.mode === 'document' ? '카드 청구서 기준' : '월별 카드 대장 자동집계 기준'}
                        </div>

                        <div className="mt-3 overflow-auto">
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-50 text-slate-600">
                                <th scope="col" className="text-left px-2 py-2 border">카드</th>
                                <th scope="col" className="text-left px-2 py-2 border">사용처</th>
                                <th scope="col" className="text-left px-2 py-2 border">구분</th>
                                <th scope="col" className="text-left px-2 py-2 border">일자</th>
                                <th scope="col" className="text-right px-2 py-2 border">금액</th>
                              </tr>
                            </thead>
                            <tbody>
                              {detail.rows.length === 0 ? (
                                <tr>
                                  <td className="px-2 py-2 border text-slate-500" colSpan={5}>
                                    데이터 없음
                                  </td>
                                </tr>
                              ) : (
                                detail.rows.map((row, idx) => (
                                  <tr key={`card-row-${idx}`} className="bg-white">
                                    <td data-label="카드" className="px-2 py-2 border text-slate-800 font-medium">{row.subject}</td>
                                    <td data-label="사용처" className="px-2 py-2 border">{row.label}</td>
                                    <td data-label="구분" className="px-2 py-2 border">{row.note ?? '-'}</td>
                                    <td data-label="일자" className="px-2 py-2 border">{row.date ?? '-'}</td>
                                    <td data-label="금액" className="px-2 py-2 border text-right">{formatCurrency(row.amount)}</td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>

                        <div className="mt-3 text-sm">
                          <div className="flex items-center justify-between mt-1">
                            <div className="text-slate-600">총금액</div>
                            <div className="font-bold text-slate-900">{formatCurrency(detail.totalAmount)}원</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {detail.kind === 'expense_aggregate' && (
                      <div role="region" aria-label="경비 상세">
                        <div className="text-sm font-semibold text-slate-800">경비 상세</div>
                        <div className="text-xs text-slate-500 mt-1">
                          차량·숙소·카드·경비 청구 공제 항목 합계 기준
                        </div>

                        <div className="mt-3 overflow-auto">
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-50 text-slate-600">
                                <th scope="col" className="text-left px-2 py-2 border">구분</th>
                                <th scope="col" className="text-left px-2 py-2 border">대상</th>
                                <th scope="col" className="text-left px-2 py-2 border">항목</th>
                                <th scope="col" className="text-left px-2 py-2 border">비고</th>
                                <th scope="col" className="text-right px-2 py-2 border">금액</th>
                                <th scope="col" className="text-center px-2 py-2 border whitespace-nowrap">더상세</th>
                              </tr>
                            </thead>
                            <tbody>
                              {detail.rows.length === 0 ? (
                                <tr>
                                  <td className="px-2 py-2 border text-slate-500" colSpan={6}>
                                    데이터 없음
                                  </td>
                                </tr>
                              ) : (
                                detail.rows.map((row, idx) => {
                                  const hasMoreDetail = row.details.length > 0;
                                  const isMoreDetailExpanded = accordion.isOpen(['deduction', item.id, row.key]);
                                  return (
                                    <React.Fragment key={`expense-aggregate-row-${row.key}-${idx}`}>
                                      <tr className="bg-white">
                                        <td data-label="구분" className="px-2 py-2 border text-slate-800 font-medium">{row.originLabel}</td>
                                        <td data-label="대상" className="px-2 py-2 border">{row.subject}</td>
                                        <td data-label="항목" className="px-2 py-2 border">{row.category}</td>
                                        <td data-label="비고" className="px-2 py-2 border">{row.memo || '-'}</td>
                                        <td data-label="금액" className="px-2 py-2 border text-right">{formatCurrency(row.amount)}</td>
                                        <td data-label="더상세" className="px-2 py-2 border text-center">
                                          {hasMoreDetail ? (
                                            <button
                                              type="button"
                                              className={ghostButtonClassName}
                                              aria-expanded={isMoreDetailExpanded}
                                              onClick={() => accordion.toggle(['deduction', item.id, row.key])}
                                            >
                                              {isMoreDetailExpanded ? '닫기' : '더상세'}
                                            </button>
                                          ) : (
                                            <span className="text-slate-400">-</span>
                                          )}
                                        </td>
                                      </tr>

                                      {hasMoreDetail && isMoreDetailExpanded && (
                                        <tr className="bg-slate-50">
                                          <td className="px-3 py-3 border" colSpan={6}>
                                            <div className="rounded-md border bg-white p-3">
                                              <div className="text-xs font-semibold text-slate-700">
                                                {row.originLabel}별 경비
                                              </div>
                                              <div className="mt-2 overflow-auto">
                                                <table className="w-full text-xs border-collapse">
                                                  <thead>
                                                    <tr className="bg-slate-50 text-slate-600">
                                                      <th scope="col" className="text-left px-2 py-2 border">대상</th>
                                                      <th scope="col" className="text-left px-2 py-2 border">항목</th>
                                                      <th scope="col" className="text-left px-2 py-2 border">비고</th>
                                                      <th scope="col" className="text-right px-2 py-2 border">세부</th>
                                                      <th scope="col" className="text-right px-2 py-2 border">금액</th>
                                                    </tr>
                                                  </thead>
                                                  <tbody>
                                                    {row.details.map((child, childIdx) => (
                                                      <tr key={`expense-aggregate-child-${row.key}-${childIdx}`} className="bg-white">
                                                        <td data-label="대상" className="px-2 py-2 border">{child.subject || child.label}</td>
                                                        <td data-label="항목" className="px-2 py-2 border">{child.category || '-'}</td>
                                                        <td data-label="비고" className="px-2 py-2 border">{child.note || '-'}</td>
                                                        <td data-label="세부" className="px-2 py-2 border text-right">{child.allocation || '-'}</td>
                                                        <td data-label="금액" className="px-2 py-2 border text-right">{formatCurrency(child.amount)}</td>
                                                      </tr>
                                                    ))}
                                                  </tbody>
                                                </table>
                                              </div>
                                            </div>
                                          </td>
                                        </tr>
                                      )}
                                    </React.Fragment>
                                  );
                                })
                              )}
                            </tbody>
                          </table>
                        </div>

                        <div className="mt-3 text-sm">
                          <div className="flex items-center justify-between mt-1">
                            <div className="text-slate-600">총금액</div>
                            <div className="font-bold text-slate-900">{formatCurrency(detail.totalAmount)}원</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {detail.kind === 'team_expense_claim' && (
                      <div>
                        <div className="text-sm font-semibold text-slate-800">경비 차감 상세</div>
                        <div className="text-xs text-slate-500 mt-1">
                          청구완료/정산완료 경비내역 기준
                        </div>

                        <div className="mt-3 overflow-auto">
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-50 text-slate-600">
                                <th scope="col" className="text-left px-2 py-2 border">일자</th>
                                <th scope="col" className="text-left px-2 py-2 border">상대/대상</th>
                                <th scope="col" className="text-left px-2 py-2 border">항목</th>
                                <th scope="col" className="text-left px-2 py-2 border">비고</th>
                                <th scope="col" className="text-right px-2 py-2 border">금액</th>
                              </tr>
                            </thead>
                            <tbody>
                              {detail.rows.length === 0 ? (
                                <tr>
                                  <td className="px-2 py-2 border text-slate-500" colSpan={5}>
                                    데이터 없음
                                  </td>
                                </tr>
                              ) : (
                                detail.rows.map((row, idx) => (
                                  <tr key={`team-expense-row-${idx}`} className="bg-white">
                                    <td data-label="일자" className="px-2 py-2 border">{row.date || '-'}</td>
                                    <td data-label="상대/대상" className="px-2 py-2 border text-slate-800 font-medium">{row.subject}</td>
                                    <td data-label="항목" className="px-2 py-2 border">{row.label}</td>
                                    <td data-label="비고" className="px-2 py-2 border">{row.note || '-'}</td>
                                    <td data-label="금액" className="px-2 py-2 border text-right">{formatCurrency(row.amount)}</td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>

                        <div className="mt-3 text-sm">
                          <div className="flex items-center justify-between mt-1">
                            <div className="text-slate-600">총금액</div>
                            <div className="font-bold text-slate-900">{formatCurrency(detail.totalAmount)}원</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </React.Fragment>
        );
            })}
          </tbody>
        </table>
      </div>}
    </div>
  );

  return (
    <div className="team-settlement-page min-w-0 w-full" style={teamSettlementAccentStyle}>
      <TeamSettlementWorkspaceHeader
        teamName={selectedTeamName || doc?.teamName || '팀 선택'}
        year={selectedYearMonth.year}
        month={selectedYearMonth.month}
        confirmedAt={doc?.confirmedAt ?? null}
        confirmationState={confirmationState}
        updatedAt={doc?.updatedAt ?? null}
        isDirty={isDirty}
        issueCount={doc ? validationDisplay.totalCount : 0}
        saveState={saveState}
        loading={confirmationState === 'loading'}
        canWrite={canWrite}
        canEdit={canEdit}
        canRecalculate={Boolean(canWrite && doc)}
        onRefresh={handleRefresh}
        onRecalculate={handleRecalculate}
        onSave={handleSave}
        onConfirm={handleConfirm}
        onUnconfirm={handleUnconfirm}
        onMonthChange={nextMonth => {
          void (async () => {
            if (nextMonth === yearMonth || !(await confirmBeforeDiscard('정산월 이동'))) return;
            setYearMonth(nextMonth);
          })();
        }}
      />

      <div className="team-settlement-page__selectors">
        <CompanyTeamSelector
          internalTeams={teams.filter((team) => team.id).map((team) => ({
            id: String(team.id),
            name: team.name,
            color: team.color
          }))}
          selectedTeamId={selectedTeamId}
          onChange={handleTeamSelect}
          allowAllTeams={false}
          allowOrderEditing={canWrite}
          ariaLabel="정산 팀 선택"
          appearance="advance"
          compact
        />
      </div>

      {(doc || (canWrite && onOpenOfficeFees)) && <nav aria-label="정산 항목 바로가기" className="team-settlement-page__section-links">
        {doc && <>
          <a href="#settlement-transactions">매출·매입</a>
          <a href="#settlement-deductions">공제·추가</a>
          <a href="#settlement-memo">정산 메모</a>
        </>}
        {officeFeesButton('사무실비 통합조회')}
      </nav>}

      {confirmationState === 'unavailable' && teams.length === 0 && <p role="status" className="mt-3 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-600">
        조회할 정산 팀이 없습니다.{!canWrite && ' 사무실에 계정의 소속팀 연결과 정산 대상 팀 등록 여부를 확인해 주세요.'}
      </p>}
      {confirmationState === 'loading' && (
        <div role="status" className="mt-3 rounded-xl border bg-white p-4 text-slate-600">
          {selectedTeamId ? '선택한 정산을 불러오는 중입니다.' : '정산 팀을 불러오는 중입니다.'}
        </div>
      )}
      {confirmationState === 'error' && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
          <span>{teamListState === 'error' ? '정산 팀 목록을 불러오지 못했습니다.' : loadState.status === 'error' ? loadState.message : ''}</span>
          <button type="button" className="min-h-10 rounded-lg border border-rose-200 bg-white px-3 font-bold" onClick={handleRefresh}>다시 조회</button>
        </div>
      )}

      {doc && (
        <div className="team-settlement-page__overview mt-4 space-y-4">
          {isTeamMobile && <TeamMobileSummary label="최종 정산" value={`${formatCurrency(totals.net)}원`}>
            <span>{doc.confirmedAt ? '확정' : '미확정'} · {yearMonth}</span>
            <span>{validationDisplay.totalCount ? `확인 필요 ${validationDisplay.totalCount}건`
              : expenseSourceResult.status === 'loading' ? '경비 원본 확인 중' : '확인 필요 0건'}</span>
          </TeamMobileSummary>}
          <TeamMobileDisclosure title="정산 계산 내역">
          <section aria-label="정산 요약">
            <p className="sr-only">매출 − 매입 − 공제 + 추가{totals.prevCarryover !== 0 || totals.deposit !== 0 ? ' + 이월·입금' : ''} = 최종 정산</p>
            <div className="team-settlement-page__summary-equation">
              {[
                { key: 'sales', label: '매출 합계', amount: totals.salesTotal, operator: '' },
                { key: 'purchases', label: '매입 합계', amount: totals.purchasesTotal, operator: '−' },
                { key: 'deductions', label: '공제 합계', amount: totals.deductionsTotal, operator: '−' },
                { key: 'additions', label: '추가 합계', amount: totals.additionsTotal, operator: '+' },
                ...(totals.prevCarryover !== 0 || totals.deposit !== 0 ? [{ key: 'adjustments', label: '이월·입금', amount: totals.prevCarryover + totals.deposit, operator: '+' }] : [])
              ].map(term => (
                <div key={term.key} className={`team-settlement-page__summary-term ${term.key === 'adjustments' ? 'team-settlement-page__summary-term--adjustments' : ''}`}>
                  {term.operator && <span aria-hidden="true" className="team-settlement-page__summary-operator">{term.operator}</span>}
                  <div className="team-settlement-page__summary-card flex min-w-0 flex-1 flex-col justify-between rounded-xl border px-3 py-2.5">
                    <div className="text-xs font-bold text-slate-600">{term.label}</div>
                    <div className="team-settlement-page__summary-amount mt-1 font-black text-slate-950">{formatCurrency(term.amount)}원</div>
                    {term.key === 'adjustments' && <div className="mt-1 text-[11px] text-slate-500">이월 {formatCurrency(totals.prevCarryover)}원 · 입금 {formatCurrency(totals.deposit)}원</div>}
                  </div>
                </div>
              ))}
              <div className="team-settlement-page__summary-term team-settlement-page__summary-term--final">
                <span aria-hidden="true" className="team-settlement-page__summary-operator">=</span>
                <div className="team-settlement-page__final-card flex min-w-0 flex-1 flex-col justify-between rounded-xl border px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-black">최종 정산</div>
                    <div className="rounded-full border border-current/30 bg-white/15 px-2 py-0.5 text-[11px] font-black">
                      {doc.confirmedAt ? '확정' : '미확정'}
                    </div>
                  </div>
                  <div className="team-settlement-page__summary-amount mt-1 font-black">{formatCurrency(totals.net)}원</div>
                </div>
              </div>
            </div>
          </section>

          </TeamMobileDisclosure>
          {validationDisplay.totalCount > 0 && (
            <section aria-label="정산 확인 항목" className="team-settlement-page__review-links">
              <h2>{doc.confirmedAt ? '정산 확인 항목' : '확정 전 확인'}</h2>
              {supportRateMissingRows.length > 0 && <button type="button" onClick={() => handleValidationIssueClick('settlement-rate-validation')}>
                지원단가 미등록 {supportRateMissingRows.length}건 <span aria-hidden="true">›</span>
              </button>}
              {validationDisplay.amountMissingCount > 0 && <button type="button"
                onClick={() => handleValidationIssueClick(settlementAmountMissingRows.length > 0 ? 'settlement-amount-validation' : 'settlement-extra-missing')}>
                정산금액 누락 {validationDisplay.amountMissingCount}건 <span aria-hidden="true">›</span>
              </button>}
              {validationDisplay.validationCount > 0 && <button type="button" onClick={() => handleValidationIssueClick('settlement-validation')}>
                원본·입력 확인 {validationDisplay.validationCount}건 <span aria-hidden="true">›</span>
              </button>}
            </section>
          )}
          <TeamSettlementDisclosure id="settlement-validation" title="정산 검증" count={validationDisplay.validationCount}
            checking={expenseSourceResult.status === 'loading'}
            open={accordion.isOpen(['validation'])} onToggle={() => accordion.toggle(['validation'])}>
                <div id="settlement-source-validation" className={`mt-1 text-xs font-semibold ${validationDisplay.validationCount > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {doc.sourceSnapshot
                    ? `원천 기준 ${new Date(doc.sourceSnapshot.capturedAt).toLocaleString('ko-KR')} · 출력일보 ${doc.sourceSnapshot.dailyReports.length}건`
                    : '출력일보를 기준으로 정산합니다.'}
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {doc.confirmedAt
                    ? '확정 당시 일보 기준입니다. 일보 수정사항은 재집계 후 반영됩니다.'
                    : canWrite
                      ? '도급·직영 구분과 공수는 최신 일보 기준입니다. 일보 수정 후 새로고침하면 반영됩니다.'
                      : '저장된 정산 기준입니다. 일보 수정사항은 정산 담당자가 반영한 후 확인할 수 있습니다.'}
                </div>

            {validationDisplay.other.length > 0 && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {validationDisplay.other.map((issue, index) => (
                  <button
                    key={issue.code}
                    type="button"
                    className="flex items-start gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-left text-xs font-semibold text-rose-900 transition hover:border-rose-400 hover:bg-rose-100"
                    onClick={() => handleValidationIssueClick(issue.targetId, issue.code)}
                  >
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white">
                      {index + 1}
                    </span>
                    <span>{issue.message}</span>
                  </button>
                ))}
              </div>
            )}

            {doc.sourceSnapshot && doc.sourceSnapshot.dailyReports.length > 0 && (
              <div className="mt-3 rounded-xl border border-slate-200 bg-white/80">
                <button type="button" aria-expanded={accordion.isOpen(['validation', 'reports'])}
                  onClick={() => accordion.toggle(['validation', 'reports'])} className="w-full cursor-pointer select-none px-3 py-2 text-left text-xs font-black text-slate-800">
                  정산 기준 출력일보 팀·현장 보기 ({doc.sourceSnapshot.dailyReports.length}건)
                </button>
                {accordion.isOpen(['validation', 'reports']) && <div className="max-h-64 overflow-auto border-t border-slate-200">
                  <table className="w-full min-w-[680px] border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-100 text-slate-700">
                      <tr>
                        <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left">출력일</th>
                        <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left">현장</th>
                        <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left">당시 담당팀</th>
                        <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left">출력일보 작성팀</th>
                        <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left">작업팀</th>
                      </tr>
                    </thead>
                    <tbody>
                      {doc.sourceSnapshot.dailyReports.map((report) => (
                        <tr key={report.reportId} className="text-slate-800 odd:bg-white even:bg-slate-50/70">
                          <td data-label="출력일" className="border-b border-slate-100 px-3 py-2 whitespace-nowrap">{report.date}</td>
                          <td data-label="현장" className="border-b border-slate-100 px-3 py-2 font-bold">{report.siteName || '현장 미연결'}</td>
                          <td data-label="당시 담당팀" className="border-b border-slate-100 px-3 py-2 font-bold">{report.responsibleTeamName || '담당팀 없음'}</td>
                          <td data-label="출력일보 작성팀" className="border-b border-slate-100 px-3 py-2">{report.reportTeamName || '작성팀 없음'}</td>
                          <td data-label="작업팀" className="border-b border-slate-100 px-3 py-2">
                            {report.workerTeamNames.length > 0 ? report.workerTeamNames.join(', ') : '작업팀 없음'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>}
              </div>
            )}
            <div role="status" aria-label="경비 원본 검증" className="team-settlement-page__expense-status mt-4 rounded-lg border p-3 text-xs">
              {expenseSourceResult.status === 'loading' ? '경비 원본을 확인하고 있습니다.' : validationDisplay.expense.length ? (
                <>
                  <div className="font-bold text-rose-700">경비 확인 필요</div>
                  <ul className="mt-1 list-inside list-disc">{validationDisplay.expense.map(message => <li key={message}>{message}</li>)}</ul>
                  {expenseSourceResult.status === 'ready' && <p className="mt-2">저장 금액을 유지하고 있습니다. 원본과 수기 항목을 확인한 뒤 재집계해 주세요.</p>}
                </>
              ) : <span className="text-emerald-700">경비 원본과 저장 내역이 일치합니다.</span>}
              <button type="button" className="mt-2 font-bold text-blue-700" onClick={() => setExpenseSourceRevision(value => value + 1)}>경비 원본 다시 조회</button>
            </div>
          </TeamSettlementDisclosure>

          <TeamSettlementDisclosure id="settlement-missing" title="정산 누락" count={validationDisplay.missingCount}
            open={accordion.isOpen(['missing'])} onToggle={() => accordion.toggle(['missing'])}>
            {validationDisplay.missingCount === 0 && <p className="text-sm text-emerald-800">누락된 정산 항목이 없습니다.</p>}
          {supportRateMissingRows.length > 0 && (
            <div id="settlement-rate-validation" tabIndex={-1} className="scroll-mt-36 rounded-2xl border border-amber-200 bg-amber-50 p-4 transition">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-sm font-bold text-amber-900">지원단가 누락</div>
                  <div className="text-xs text-amber-800 mt-0.5">
                    지원 매입/매출에 적용할 지원단가가 없거나 0원인 내역입니다. 정산 확정 전에 단가를 확인하세요.
                  </div>
                </div>
                <div className="text-xs font-semibold text-amber-900">{supportRateMissingRows.length}건</div>
              </div>

              <div className="mt-3 overflow-auto">
                <table className="w-full text-xs border-collapse bg-white">
                  <thead>
                    <tr className="bg-amber-100 text-amber-900">
                      <th scope="col" className="text-left px-2 py-2 border border-amber-200 whitespace-nowrap">구분</th>
                      <th scope="col" className="text-left px-2 py-2 border border-amber-200 whitespace-nowrap">현장</th>
                      <th scope="col" className="text-left px-2 py-2 border border-amber-200 whitespace-nowrap">상대팀</th>
                      <th scope="col" className="text-right px-2 py-2 border border-amber-200 whitespace-nowrap">공수</th>
                      <th scope="col" className="text-right px-2 py-2 border border-amber-200 whitespace-nowrap">현재단가</th>
                      <th scope="col" className="text-left px-2 py-2 border border-amber-200 whitespace-nowrap">사유</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supportRateMissingRows.map((row) => (
                      <tr key={row.key} className="text-slate-800">
                        <td data-label="구분" className="px-2 py-2 border border-amber-100 whitespace-nowrap">{row.directionLabel}</td>
                        <td data-label="현장" className="px-2 py-2 border border-amber-100 font-medium">{row.siteName}</td>
                        <td data-label="상대팀" className="px-2 py-2 border border-amber-100">{row.counterTeamName}</td>
                        <td data-label="공수" className="px-2 py-2 border border-amber-100 text-right">{formatManDay1(row.manDay)}</td>
                        <td data-label="현재단가" className="px-2 py-2 border border-amber-100 text-right">{formatCurrency(Math.round(row.currentRate))}</td>
                        <td data-label="사유" className="px-2 py-2 border border-amber-100 text-amber-800">{row.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {settlementAmountMissingRows.length > 0 && (
            <div id="settlement-amount-validation" tabIndex={-1} className="scroll-mt-36 rounded-2xl border border-rose-200 bg-rose-50 p-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-sm font-bold text-rose-900">정산금액 누락</div>
                  <div className="text-xs text-rose-800 mt-0.5">
                    도급/직영 공수는 있으나 매출 정산금액이 0원인 현장입니다. 정산 확정 전에 금액을 확인하세요.
                  </div>
                </div>
                <div className="text-xs font-semibold text-rose-900">{settlementAmountMissingRows.length}건</div>
              </div>

              <div className="mt-3 overflow-auto">
                <table className="w-full text-xs border-collapse bg-white">
                  <thead>
                    <tr className="bg-rose-100 text-rose-900">
                      <th scope="col" className="text-left px-2 py-2 border border-rose-200 whitespace-nowrap">구분</th>
                      <th scope="col" className="text-left px-2 py-2 border border-rose-200 whitespace-nowrap">원천</th>
                      <th scope="col" className="text-left px-2 py-2 border border-rose-200 whitespace-nowrap">현장</th>
                      <th scope="col" className="text-right px-2 py-2 border border-rose-200 whitespace-nowrap">공수</th>
                      <th scope="col" className="text-right px-2 py-2 border border-rose-200 whitespace-nowrap">현재금액</th>
                      <th scope="col" className="text-left px-2 py-2 border border-rose-200 whitespace-nowrap">사유</th>
                    </tr>
                  </thead>
                  <tbody>
                    {settlementAmountMissingRows.map((row) => (
                      <tr key={row.key} className="text-slate-800">
                        <td data-label="구분" className="px-2 py-2 border border-rose-100 whitespace-nowrap">{row.kind}</td>
                        <td data-label="원천" className="px-2 py-2 border border-rose-100 whitespace-nowrap">{row.originLabel}</td>
                        <td data-label="현장" className="px-2 py-2 border border-rose-100 font-medium">{row.siteName}</td>
                        <td data-label="공수" className="px-2 py-2 border border-rose-100 text-right">{formatManDay1(row.manDay)}</td>
                        <td data-label="현재금액" className="px-2 py-2 border border-rose-100 text-right">{formatCurrency(row.amount)}</td>
                        <td data-label="사유" className="px-2 py-2 border border-rose-100 text-rose-800">{row.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
            {validationDisplay.extraMissing.length > 0 && <ul id="settlement-extra-missing" tabIndex={-1} className="mt-3 scroll-mt-36 space-y-2 text-sm text-rose-900">
              {validationDisplay.extraMissing.map(issue => <li key={issue.code}>{issue.message}</li>)}
            </ul>}
          </TeamSettlementDisclosure>


        </div>
      )}

      {doc && (
        <div className="team-settlement-page__ledger-grid">
          <section id="settlement-transactions" tabIndex={-1} className="team-settlement-page__transaction-card scroll-mt-36 min-w-0 rounded-2xl border bg-white p-3 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="team-settlement-page__transaction-title font-bold text-slate-900">
                  <span className="mr-2 text-blue-600">01</span>{canWrite ? '매출·매입 조정' : '매출·매입 내역'}
                </h2>
                <div className="team-settlement-page__transaction-subtitle text-xs text-slate-500 mt-0.5">
                  {canWrite ? '도급·직영 공수 자동집계 · 매출금액 직접 입력 · 지원단가 자동집계' : '도급·직영 공수와 지원 매출·매입 내역을 확인합니다.'}
                </div>
              </div>
              {canWrite && <div className="flex items-center gap-2 flex-wrap">
                <span className="team-settlement-page__transaction-bulk-label text-xs font-semibold text-slate-600">지원단가 일괄변경</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={bulkSupportRateInput}
                  onChange={(e) => setBulkSupportRateInput(e.target.value)}
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      void handleApplyBulkSupportRate();
                    }
                  }}
                  disabled={!canEdit}
                  placeholder="단가"
                  className="w-28 border rounded-lg px-3 py-2 text-right text-sm font-medium text-sky-700 disabled:bg-slate-50 disabled:text-slate-400"
                  aria-label="지원단가 일괄변경 금액"
                />
                <button type="button" className={secondaryButtonClassName} onClick={handleApplyBulkSupportRate} disabled={!canEdit}>
                  일괄적용
                </button>
              </div>}
            </div>

            <div className="team-settlement-page__transaction-columns">
              <div>
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="team-settlement-page__transaction-section-title font-semibold text-slate-800">매출</div>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="team-settlement-page__transaction-section-title text-sm font-semibold text-slate-700">지원</div>
                    {canWrite && <button type="button" className={addButtonClassName} onClick={() => handleAddManualSale('지원')} disabled={!canEdit}>
                      + 수기 지원 매출
                    </button>}
                  </div>
                  <div className="mt-2 overflow-auto">
                    <table data-compact="support" className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600">
                          <th scope="col" className="px-2 py-2 border text-center align-middle whitespace-nowrap">상대팀</th>
                          <th scope="col" className="px-1 py-2 border text-center align-middle whitespace-nowrap">공수</th>
                          <th scope="col" className="px-1 py-2 border text-center align-middle whitespace-nowrap">지원단가</th>
                          <th scope="col" className="px-1 py-2 border text-center align-middle whitespace-nowrap">노임총액</th>
                          <th scope="col" data-label="비고" className="px-2 py-2 border text-center align-middle">비고</th>
                          <th scope="col" className="px-2 py-2 border text-center align-middle"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesSupportLinesMerged.length === 0
                          ? <EmptySettlementTableRow colSpan={6} message={canWrite ? '지원 매출 내역이 없습니다. 재집계하거나 수기로 추가해 주세요.' : '지원 매출 내역이 없습니다.'} />
                          : renderTransactionLineRows(salesSupportLinesMerged, { showKindColumn: false, showSupportRateColumn: true })}
                      </tbody>
                    </table>
                  </div>
                  <div className="team-settlement-page__subtotal mt-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 rounded-lg bg-purple-50 px-3 py-2 text-sm">
                    <span className="font-semibold text-purple-700">총금액</span>
                    <span className="font-extrabold text-purple-900">{formatCurrency(transactionSectionTotals.salesSupport.amount)}원</span>
                    <span className="font-semibold text-purple-700">공수</span>
                    <span className="font-extrabold text-purple-900">{formatManDay1(transactionSectionTotals.salesSupport.manDay)}공</span>
                  </div>
                </div>

                <div className="mt-6">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="team-settlement-page__transaction-section-title text-sm font-semibold text-slate-700">도급/직영</div>
                    {canWrite && <button type="button" className={addButtonClassName} onClick={() => handleAddManualSale('직영')} disabled={!canEdit}>
                      + 수기 도급/직영 매출
                    </button>}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{canWrite ? '공수만 자동집계하며, 금액은 직접 입력합니다.' : '도급·직영 매출의 공수와 금액을 확인합니다.'}</p>
                  <div className="mt-2 overflow-auto">
                    <table aria-label="도급/직영 매출" data-compact="transaction" className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600">
                          <th scope="col" className="px-2 py-2 border text-center align-middle whitespace-nowrap">구분</th>
                          <th scope="col" className="px-2 py-2 border text-center align-middle whitespace-nowrap">현장</th>
                          <th scope="col" className="px-1 py-2 border text-center align-middle whitespace-nowrap">공수</th>
                          <th scope="col" className="px-1 py-2 border text-center align-middle whitespace-nowrap">금액</th>
                          <th scope="col" data-label="비고" className="px-2 py-2 border text-center align-middle">비고</th>
                          <th scope="col" className="px-2 py-2 border text-center align-middle"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesContractDirectLines.length === 0
                          ? <EmptySettlementTableRow colSpan={6} message={canWrite ? '도급·직영 매출 내역이 없습니다. 재집계하거나 수기로 추가해 주세요.' : '도급·직영 매출 내역이 없습니다.'} />
                          : renderTransactionLineRows(salesContractDirectLines)}
                      </tbody>
                    </table>
                  </div>
                  <div className="team-settlement-page__subtotal mt-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span className="team-settlement-page__subtotal-group">
                      <span className="font-bold">도급</span>
                      <span className="font-semibold">총금액</span>
                      <span className="font-extrabold">{formatCurrency(transactionSectionTotals.salesContract.amount)}원</span>
                      <span className="font-semibold">공수</span>
                      <span className="font-extrabold">{formatManDay1(transactionSectionTotals.salesContract.manDay)}공</span>
                    </span>
                    <span className="team-settlement-page__subtotal-group">
                      <span className="font-bold">직영</span>
                      <span className="font-semibold">총금액</span>
                      <span className="font-extrabold">{formatCurrency(transactionSectionTotals.salesDirect.amount)}원</span>
                      <span className="font-semibold">공수</span>
                      <span className="font-extrabold">{formatManDay1(transactionSectionTotals.salesDirect.manDay)}공</span>
                    </span>
                  </div>
                  <div className="team-settlement-page__subtotal mt-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 rounded-lg bg-blue-50 px-3 py-2 text-sm" role="group" aria-label="도급 + 직영 총금액">
                    <span className="font-semibold text-blue-700">도급 + 직영 총금액</span>
                    <span className="whitespace-nowrap font-extrabold text-blue-900">
                      {formatCurrency(transactionSectionTotals.salesContract.amount + transactionSectionTotals.salesDirect.amount)}원
                    </span>
                  </div>
                </div>
              </div>

              <div role="region" aria-label="매입 내역">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="team-settlement-page__transaction-section-title font-semibold text-slate-800">매입</div>
                </div>


                <div className="mt-3">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="team-settlement-page__transaction-section-title text-sm font-semibold text-slate-700">지원</div>
                    {canWrite && <button type="button" className={addButtonClassName} onClick={handleAddManualPurchase} disabled={!canEdit}>
                      + 수기 지원 매입
                    </button>}
                  </div>

                  <div className="mt-2 overflow-auto">
                    <table data-compact="support" className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600">
                          <th scope="col" className="px-2 py-2 border text-center align-middle whitespace-nowrap">상대팀</th>
                          <th scope="col" className="px-1 py-2 border text-center align-middle whitespace-nowrap">공수</th>
                          <th scope="col" className="px-1 py-2 border text-center align-middle whitespace-nowrap">지원단가</th>
                          <th scope="col" className="px-1 py-2 border text-center align-middle whitespace-nowrap">노임총액</th>
                          <th scope="col" data-label="비고" className="px-2 py-2 border text-center align-middle">비고</th>
                          <th scope="col" className="px-2 py-2 border text-center align-middle"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {purchaseSupportLinesMerged.length === 0
                          ? <EmptySettlementTableRow colSpan={6} message={canWrite ? '지원 매입 내역이 없습니다. 재집계하거나 수기로 추가해 주세요.' : '지원 매입 내역이 없습니다.'} />
                          : renderTransactionLineRows(purchaseSupportLinesMerged, { showKindColumn: false, showSupportRateColumn: true })}
                      </tbody>
                    </table>
                  </div>
                  <div className="team-settlement-page__subtotal mt-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 rounded-lg bg-orange-50 px-3 py-2 text-sm">
                    <span className="font-semibold text-orange-700">총금액</span>
                    <span className="font-extrabold text-orange-900">{formatCurrency(transactionSectionTotals.purchaseSupport.amount)}원</span>
                    <span className="font-semibold text-orange-700">공수</span>
                    <span className="font-extrabold text-orange-900">{formatManDay1(transactionSectionTotals.purchaseSupport.manDay)}공</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4">
              <div className="team-settlement-page__transaction-total-label mb-2 text-xs font-black tracking-wide text-slate-600">
                거래내역 합계
              </div>
              <div className="team-settlement-page__transaction-totals grid gap-3" aria-label="매출·매입 거래내역 합계">
                <div
                  className="flex min-h-[68px] flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-blue-300 bg-gradient-to-r from-blue-50 to-indigo-50 px-4 py-3 shadow-sm"
                  aria-label={buildTeamSettlementTransactionSummary(
                    '매출',
                    transactionSectionTotals.salesTotal.amount,
                    transactionSectionTotals.salesTotal.manDay
                  )}
                >
                  <span className="rounded-md bg-blue-600 px-2.5 py-1 text-sm font-black text-white shadow-sm">매출</span>

                  <span className="text-lg font-black tracking-tight text-blue-950 sm:text-xl">
                    {formatCurrency(transactionSectionTotals.salesTotal.amount)}원
                  </span>
                  <span className="text-sm font-black text-blue-700">
                    ({formatTeamSettlementSummaryManDay(transactionSectionTotals.salesTotal.manDay)}공수)
                  </span>
                </div>

                <span className="team-settlement-page__transaction-operator" aria-hidden="true">−</span>
                <div
                  className="flex min-h-[68px] flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-orange-300 bg-gradient-to-r from-orange-50 to-amber-50 px-4 py-3 shadow-sm"
                  aria-label={buildTeamSettlementTransactionSummary(
                    '매입',
                    transactionSectionTotals.purchasesTotal.amount,
                    transactionSectionTotals.purchasesTotal.manDay
                  )}
                >
                  <span className="rounded-md bg-orange-600 px-2.5 py-1 text-sm font-black text-white shadow-sm">매입</span>

                  <span className="text-lg font-black tracking-tight text-orange-950 sm:text-xl">
                    {formatCurrency(transactionSectionTotals.purchasesTotal.amount)}원
                  </span>
                  <span className="text-sm font-black text-orange-700">
                    ({formatTeamSettlementSummaryManDay(transactionSectionTotals.purchasesTotal.manDay)}공수)
                  </span>
                </div>
                <span className="team-settlement-page__transaction-operator" aria-hidden="true">=</span>
                <div role="group" aria-label="거래내역 합계 금액" className="flex flex-wrap items-center gap-2">
                  <span>거래내역 합계</span>
                  <strong className="text-lg font-black">{formatCurrency(transactionSectionTotals.salesTotal.amount - transactionSectionTotals.purchasesTotal.amount)}원</strong>
                </div>
              </div>
              <div className="mt-2 text-right text-xs font-medium text-slate-500">
                전체 변경사항은 상단 작업 표시줄에서 한 번에 저장됩니다.
              </div>
              <div id="settlement-memo" tabIndex={-1} className="team-settlement-page__memo mt-4 scroll-mt-36 overflow-hidden rounded-xl border border-amber-200 bg-amber-50/50 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 px-4 py-3">
                  <label htmlFor="team-settlement-transaction-memo" className="text-sm font-bold text-slate-800">
                    정산 메모
                  </label>
                  <span id="team-settlement-transaction-memo-help" className="text-xs text-slate-500">
                    {doc?.confirmedAt
                      ? '확정된 정산입니다. 확정 해제 후 수정할 수 있습니다.'
                      : saveState === 'saving'
                      ? '저장 중입니다...'
                      : '팀·월별 메모 · 상단 저장 버튼으로 저장'}
                  </span>
                </div>
                <textarea
                  ref={transactionMemoRef}
                  id="team-settlement-transaction-memo"
                  aria-describedby="team-settlement-transaction-memo-help"
                  value={doc?.transactionMemo ?? ''}
                  readOnly={!canEdit}
                  onChange={(event) => {
                    const transactionMemo = event.target.value;
                    updateDoc((prev) => ({ ...prev, transactionMemo }));
                  }}
                  placeholder="정산하면서 확인할 내용이나 전달사항을 자유롭게 적어 주세요."
                  rows={6}
                  className="block w-full resize-none overflow-hidden border-0 bg-transparent px-6 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-amber-400 read-only:cursor-default"
                />
              </div>
            </div>
          </section>

          <section id="settlement-deductions" tabIndex={-1} aria-label="공제 내역" className="min-w-0 scroll-mt-36 rounded-2xl border bg-white p-3 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900"><span className="mr-2 text-blue-600">02</span>공제</h2>
                <div className="text-xs text-slate-500 mt-0.5">사무실비·대납청구비·경비·기타공제 구분</div>
              </div>
            </div>



            <div className="mt-4 space-y-5">
              {deductionGroups.map(renderAdjustmentGroup)}
            </div>

            <div id="settlement-additions" role="region" aria-label="추가 내역" className="mt-6 scroll-mt-36">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-900"><span className="mr-2 text-blue-600">03</span>추가</h2>
                  <div className="text-xs text-slate-500 mt-0.5">공제와 반대로 (+) 더해지는 항목</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div role="group" aria-label="추가 총금액" className="text-right">
                    <div className="text-xs text-slate-500">총금액</div>
                    <div className="text-sm font-extrabold text-slate-900">{formatCurrency(totals.additionsTotal)}원</div>
                  </div>
                  {canWrite && <button type="button" className={addButtonClassName} onClick={handleAddManualAddition} disabled={!canEdit}>
                    + 수기 추가
                  </button>}
                </div>
              </div>

              <div className="mt-3 overflow-auto">
                <table aria-label="추가 항목별 합계" className="w-full border-collapse text-sm">
                  <thead><tr className="bg-slate-50 text-slate-600">
                    <th scope="col" className="border px-2 py-2 text-left">항목</th>
                    <th scope="col" className="border px-2 py-2 text-right">건수</th>
                    <th scope="col" className="border px-2 py-2 text-right">금액</th>
                    <th scope="col" className="border px-2 py-2">상세</th>
                  </tr></thead>
                  <tbody>{additionGroups.length === 0 ? <EmptySettlementTableRow colSpan={4} message="추가 항목이 없습니다." /> : additionGroups.map(additionGroup => {
                    const expanded = accordion.isOpen(['addition', additionGroup.key]);
                    return <React.Fragment key={additionGroup.key}>
                      <tr>
                        <th scope="row" className="border px-2 py-2 text-left font-medium">{additionGroup.category}</th>
                        <td data-label="건수" className="border px-2 py-2 text-right">{additionGroup.items.length}건</td>
                        <td data-label="금액" className="border px-2 py-2 text-right font-bold">{formatCurrency(additionGroup.amount)}원</td>
                        <td data-label="상세" className="border px-2 py-2 text-center"><button type="button" className={ghostButtonClassName}
                          aria-label={`${additionGroup.category} 상세`} aria-expanded={expanded}
                          onClick={() => accordion.toggle(['addition', additionGroup.key])}>{expanded ? '닫기' : '상세'}</button></td>
                      </tr>
                      {expanded && <tr><td colSpan={4} className="border bg-slate-50 p-2">
              <div className="mt-3 overflow-auto">
                <table aria-label={`${additionGroup.category} 개별 내역`} data-compact="adjustment" className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600">
                      <th scope="col" className="text-left px-2 py-2 border">구분</th>
                      <th scope="col" className="text-left px-2 py-2 border">항목</th>
                      <th scope="col" className="text-right px-2 py-2 border">금액</th>
                      <th scope="col" data-label="비고" className="text-left px-2 py-2 border">비고</th>
                      <th scope="col" className="text-center px-2 py-2 border whitespace-nowrap">상세</th>
                    </tr>
                  </thead>
                  <tbody>
                    {additionGroup.items.length === 0 ? (
                      <EmptySettlementTableRow colSpan={5} message={canWrite ? '추가 항목이 없습니다. 필요한 경우 수기 추가를 사용해 주세요.' : '추가 항목이 없습니다.'} />
                    ) : additionGroup.items.map((item) => {
                      const editableRow = canEdit && item.source === 'manual';
                      return (
                        <tr key={item.id} className={item.source === 'auto' ? 'bg-white' : 'bg-emerald-50'}>
                          <td data-label="구분" className="px-2 py-2 border text-slate-700">{formatAdditionOrigin(item.origin)}</td>
                          <td data-label="항목" className="px-2 py-2 border">
                            <input aria-label="항목"
                              className="team-settlement-page__readonly-input w-full border rounded px-2 py-1"
                              value={formatTeamSettlementCategory(item, expenseCategoryLabels)}
                              disabled={!editableRow}
                              onChange={(e) => {
                                const next = e.target.value;
                                updateDoc((prev) => ({
                                  ...prev,
                                  additions: (prev.additions ?? []).map((x) => (x.id === item.id ? { ...x, category: next } : x))
                                }));
                              }}
                            />
                            {(!editableRow) && <span className="team-settlement-page__readonly-value">{formatTeamSettlementCategory(item, expenseCategoryLabels) || '—'}</span>}
                          </td>
                          <td data-label="금액" className="px-2 py-2 border text-right">
                            <CurrencyInput aria-label="금액"
                              className="w-full border rounded px-2 py-1 text-right"
                              value={item.amount}
                              disabled={!editableRow}
                              onChange={(n) => {
                                updateDoc((prev) => ({
                                  ...prev,
                                  additions: (prev.additions ?? []).map((x) => (x.id === item.id ? { ...x, amount: n } : x))
                                }));
                              }}
                            />
                          </td>
                          <td data-label="비고" className="px-2 py-2 border">
                            <div className="flex min-w-0 items-center gap-2 md:min-w-[220px]">
                              <input aria-label="비고"
                                className="team-settlement-page__readonly-input min-w-0 flex-1 border rounded px-2 py-1"
                                value={formatTeamSettlementMemo(item)}
                                disabled={!editableRow}
                                onChange={(e) => {
                                  const next = e.target.value;
                                  updateDoc((prev) => ({
                                    ...prev,
                                    additions: (prev.additions ?? []).map((x) => (x.id === item.id ? { ...x, memo: next } : x))
                                  }));
                                }}
                              />
                              {(!editableRow) && <span className="team-settlement-page__readonly-value">{formatTeamSettlementMemo(item) || '—'}</span>}
                            </div>
                          </td>
                          <td data-label="상세" className="px-2 py-2 border text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                className="px-2 py-1 rounded border bg-white text-slate-700 disabled:opacity-50"
                                disabled={!editableRow}
                                onClick={() => {
                                  updateDoc((prev) => ({
                                    ...prev,
                                    additions: (prev.additions ?? []).filter((x) => x.id !== item.id)
                                  }));
                                }}
                              >
                                삭제
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
                      </td></tr>}
                    </React.Fragment>;
                  })}</tbody>
                </table>
              </div>
            </div>

            <div id="settlement-finalize" className="mt-5 scroll-mt-36 space-y-3 border-t border-slate-200 pt-5">
              <div>
                <h2 className="font-bold text-slate-900"><span className="mr-2 text-blue-600">04</span>최종 조정</h2>
                <p className="mt-0.5 text-xs text-slate-500">평균 단가와 이월·입금 조정을 확인한 뒤 상단에서 확정합니다.</p>
              </div>
              <div className="flex items-center justify-between text-sm">
                <div className="text-slate-600">공제 합계</div>
                <div className="font-bold text-slate-800">{formatCurrency(totals.deductionsTotal)}원</div>
              </div>

              <div className="flex items-center justify-between text-sm">
                <div className="text-slate-600">추가 합계</div>
                <div className="font-bold text-slate-800">{formatCurrency(totals.additionsTotal)}원</div>
              </div>

              <div className="rounded-lg border bg-slate-50 px-3 py-3">
                <div className="text-sm font-semibold text-slate-800">평균 단가</div>
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                  <div className="flex items-center justify-between">
                    <div className="text-slate-600">팀 평균단가 (원/공수)</div>
                    <div className="font-bold text-slate-900">{formatAverageCurrency(avgUnitPrice.teamAvgPerManDay)}</div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="text-slate-600">현장 평균단가 (원/공수)</div>
                    <div className="font-bold text-slate-900">{formatAverageCurrency(avgUnitPrice.siteAvgPerManDay)}</div>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border bg-white px-3 py-3">
                <div className="text-sm font-semibold text-slate-800">현장별 쓰꾸미</div>
                <div className="mt-2 overflow-auto">
                  <table aria-label="현장별 쓰꾸미" className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600">
                        <th scope="col" className="text-left px-2 py-2 border">현장</th>
                        <th scope="col" className="text-right px-2 py-2 border">공수</th>
                        <th scope="col" className="text-right px-2 py-2 border">금액</th>
                        <th scope="col" className="text-right px-2 py-2 border">쓰꾸미(원/공수)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {siteSkkumiRows.length === 0 ? (
                        <tr>
                          <td className="px-2 py-2 border text-slate-500" colSpan={4}>
                            데이터 없음
                          </td>
                        </tr>
                      ) : (
                        siteSkkumiRows.map((r) => {
                          const skkumi = safeAverage(r.amount, r.manDay);

                          return (
                            <tr key={r.siteName} className="bg-white">
                              <td data-label="현장" className="px-2 py-2 border text-slate-800 font-medium">{r.siteName}</td>
                              <td data-label="공수" className="px-2 py-2 border text-right">{formatManDay1(r.manDay)}</td>
                              <td data-label="금액" className="px-2 py-2 border text-right">{formatCurrency(r.amount)}</td>
                              <td data-label="쓰꾸미(원/공수)" className="px-2 py-2 border text-right">{formatAverageCurrency(skkumi)}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-slate-600" htmlFor="team-settlement-prev-carryover">전월 이월</label>
                  <CurrencyInput
                    id="team-settlement-prev-carryover"
                    inputMode="numeric"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-right focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    value={totals.prevCarryover}
                    disabled={!canEdit}
                    onChange={(n) => {
                      updateDoc((prev) => ({
                        ...prev,
                        summary: { ...prev.summary, prevCarryover: n }
                      }));
                    }}
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-600" htmlFor="team-settlement-deposit-adjustment">입금/정산조정</label>
                  <CurrencyInput
                    id="team-settlement-deposit-adjustment"
                    inputMode="numeric"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-right focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    value={totals.deposit}
                    disabled={!canEdit}
                    onChange={(n) => {
                      updateDoc((prev) => ({
                        ...prev,
                        summary: { ...prev.summary, deposit: n }
                      }));
                    }}
                  />
                </div>
              </div>

              <div className="rounded-lg bg-slate-900 text-white px-3 py-3 flex flex-wrap gap-2 items-center justify-between">
                <div className="font-semibold">정산 잔액</div>
                <div className="text-xl font-bold">{formatCurrency(totals.net)}원</div>
              </div>
            </div>
          </section>
        </div>
      )}
      {invoiceOpen && canPreviewInvoice && doc && <TeamWorkbookStatementDialog
        context={{ kind: invoiceOpen, month: yearMonth, teamId: selectedTeamId, teamName: selectedTeamName || doc.teamName, companyName: selectedTeam?.companyName }}
        onClose={() => setInvoiceOpen(null)}
      />}
    </div>
  );
};

const TeamOfficeFeesPage = React.lazy(() => import('./TeamOfficeFeesPage'));

export default function TeamSettlementRoute() {
  const [params, setParams] = useSearchParams();
  const { key } = useLocation();
  // The team selector lives in the statement, so remember its last selection for browser Back.
  const previous = useRef<{ key: string; month: string; teamId: string } | null>(null);
  const month = params.get('month') ?? '';
  const yearMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : buildDefaultYearMonth();
  const teamId = params.get('teamId') ?? '';
  if (params.get('view') === 'office-fees') {
    return <TeamOfficeFeesPage yearMonth={yearMonth}
      onMonthChange={value => setParams({ view: 'office-fees', month: value, teamId }, { replace: true })}
      onReturn={id => setParams({ month: yearMonth, teamId: id ?? teamId }, { replace: true })} />;
  }
  const restored = previous.current?.key === key ? previous.current : null;
  return <TeamSettlementPage initialMonth={restored?.month ?? yearMonth} initialTeamId={restored?.teamId ?? teamId}
    onOpenOfficeFees={(value, id) => {
      previous.current = { key, month: value, teamId: id };
      setParams({ view: 'office-fees', month: value, teamId: id });
    }} />;
}
