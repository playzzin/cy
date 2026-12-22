import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
  WalletCards
} from 'lucide-react';
import Swal from 'sweetalert2';
import { YearMonthPicker } from '../../components/common/YearMonthPicker';
import { companyService } from '../../services/companyService';
import { officeService, type OfficeTransaction, type TeamSettlementConfigCheck } from '../../services/officeService';
import { teamService, type Team } from '../../services/teamService';
import { teamSettlementService } from '../../services/teamSettlementService';
import { buildCheongyeonEngTeams } from '../../utils/cheongyeonTeams';
import { toast } from '../../utils/swal';
import {
  buildReservePolicyId,
  OfficeSettlementError,
  parseSettlementInput,
  RESERVE_POLICY_CONFIG_PREFIX,
  TEAM_SETTLEMENT_CONFIG_PREFIX
} from '../../utils/officeTeamSettlement';
import { TeamSettlementConflictError, TeamSettlementDocumentSchema, type TeamSettlementDocument } from '../../types/teamSettlement';
import { getTeamSettlementAmountChanges, stripSupportOriginalLines, TeamSettlementReviewCancelledError } from '../../utils/teamSettlementDraft';
import { prepareTeamSettlementManualSales } from '../../utils/teamSettlementManualSales';
import { reviewTeamSettlementChanges } from '../../utils/reviewTeamSettlementChanges';

type TeamSettlementRow = {
  teamId: string;
  teamName: string;
  doc: TeamSettlementDocument | null;
  confirmedAt: string | null;
  salesTotal: number;
  purchasesTotal: number;
  deductionsTotal: number;
  additionsTotal: number;
  officeFee: number;
  net: number;
  priorDebtCarryover: number;
  priorReserveCarryover: number;
  reserveTarget: number;
  reserveDrawdown: number;
  debtApplied: number;
  reserveApplied: number;
  reserveRequired: number;
  reserveBalance: number;
  reserveOutstanding: number;
  payoutDue: number;
  debtDue: number;
  payoutRecorded: number;
  debtCollected: number;
  totalDebtCollected: number;
  payoutOutstanding: number;
  debtOutstanding: number;
  configChecks: TeamSettlementConfigCheck[];
};

type TeamReservePolicy = {
  id: string;
  yearMonth: string;
  teamId: string;
  reserveTarget: number;
  updatedAt?: string;
};

type TeamSettlementLedgerState = {
  priorDebtCarryover: number;
  priorReserveCarryover: number;
  reserveTarget: number;
  reserveDrawdown: number;
  debtDue: number;
  debtApplied: number;
  reserveRequired: number;
  reserveApplied: number;
  reserveBalance: number;
  payoutDue: number;
  payoutRecorded: number;
  debtCollected: number;
  payoutOutstanding: number;
  debtOutstanding: number;
  reserveOutstanding: number;
};

const currencyFormatter = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 20 });

const formatCurrency = (value: number): string =>
  currencyFormatter.format(Number.isFinite(value) ? value : 0);

const formatSignedCurrency = (value: number): string => {
  const abs = formatCurrency(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
};

const toFiniteNumber = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/,/g, '').trim());
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const toText = (value: unknown): string => String(value ?? '').trim();

const getCurrentYearMonth = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const getMonthPeriod = (yearMonth: string) => {
  const [yearRaw, monthRaw] = yearMonth.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const safeYear = Number.isFinite(year) ? year : new Date().getFullYear();
  const safeMonth = Number.isFinite(month) ? month : new Date().getMonth() + 1;
  const lastDay = new Date(safeYear, safeMonth, 0).getDate();
  return {
    endDate: `${safeYear}-${String(safeMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  };
};

const formatLocalDate = (date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getDefaultTransactionDate = (yearMonth: string): string => {
  const today = formatLocalDate();
  if (today.startsWith(`${yearMonth}-`)) return today;
  return getMonthPeriod(yearMonth).endDate;
};

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

const safeJsonParse = <T,>(value: string): T | null => {
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
};

const isYearMonth = (value: unknown): value is string => {
  const matched = /^(\d{4})-(\d{2})$/.exec(String(value ?? '').trim());
  if (!matched) return false;
  const month = Number(matched[2]);
  return Number.isFinite(month) && month >= 1 && month <= 12;
};

const getYearMonthFromSearchParams = (params: URLSearchParams): string | null => {
  const value = (params.get('yearMonth') || params.get('month'))?.trim();
  return isYearMonth(value) ? value : null;
};

const compareYearMonth = (left: string, right: string): number => left.localeCompare(right);

const getPriorMonthsInSelectedYear = (yearMonth: string): string[] => {
  const [yearRaw, monthRaw] = yearMonth.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month <= 1) return [];

  return Array.from({ length: month - 1 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`);
};

const getTransactionYearMonth = (transaction: OfficeTransaction): string => {
  const relatedYearMonth = toText(transaction.relatedYearMonth);
  if (isYearMonth(relatedYearMonth)) return relatedYearMonth;
  const dateMonth = toText(transaction.date).slice(0, 7);
  return isYearMonth(dateMonth) ? dateMonth : '';
};

const parseSavedSettlementDocs = (rows: TeamSettlementConfigCheck[]): TeamSettlementDocument[] =>
  rows.flatMap(({ id, data }) => {
    if (!id.startsWith(TEAM_SETTLEMENT_CONFIG_PREFIX)) return [];
    const result = TeamSettlementDocumentSchema.safeParse(typeof data === 'string' ? safeJsonParse(data) : null);
    if (!result.success || !isYearMonth(result.data.yearMonth)
      || id !== `${TEAM_SETTLEMENT_CONFIG_PREFIX}${result.data.yearMonth}__${result.data.teamId}`) {
      throw new OfficeSettlementError('저장된 팀정산을 읽지 못했습니다. 이월 내역을 확인해 주세요.');
    }
    return [prepareTeamSettlementManualSales(stripSupportOriginalLines(result.data))];
  });

const parseReservePolicies = (rows: TeamSettlementConfigCheck[]): TeamReservePolicy[] =>
  rows.flatMap(({ id, data }) => {
    if (!id.startsWith(RESERVE_POLICY_CONFIG_PREFIX)) return [];
    const parsed = typeof data === 'string' ? safeJsonParse<Record<string, unknown>>(data) : null;
    const yearMonth = toText(parsed?.yearMonth);
    const teamId = toText(parsed?.teamId);
    const reserveTarget = parsed?.reserveTarget;
    if (!isYearMonth(yearMonth) || !teamId || id !== buildReservePolicyId({ yearMonth, teamId })
      || typeof reserveTarget !== 'number' || !Number.isFinite(reserveTarget) || reserveTarget < 0) {
      throw new OfficeSettlementError('저장된 유보금을 읽지 못했습니다. 유보금 설정을 확인해 주세요.');
    }
    return [{ id, yearMonth, teamId, reserveTarget, updatedAt: toText(parsed?.updatedAt) || undefined }];
  });

const getSettlementDocKey = (doc: TeamSettlementDocument): string => `${doc.yearMonth}__${toText(doc.teamId)}`;

const mergeSettlementDocs = (docs: TeamSettlementDocument[]): TeamSettlementDocument[] => {
  const byKey = new Map<string, TeamSettlementDocument>();
  docs.forEach((doc) => {
    const key = getSettlementDocKey(doc);
    if (!key.endsWith('__')) byKey.set(key, doc);
  });
  return Array.from(byKey.values());
};

const getTeamId = (team: Team): string => String(team.id ?? team.legacyId ?? team.name ?? '').trim();

type LedgerTeam = Team & { ledgerKeys: string[]; ambiguousKeys: string[] };

// Resolve aliases before filtering to one team for the confirmation recheck.
// An ID takes precedence over a name. Shared names alone cannot establish ownership.
const resolveLedgerTeams = (directory: Team[], teams: Team[]): LedgerTeam[] => {
  const counts = new Map<string, number>();
  const ids = (team: Team) => [...new Set([team.id, team.legacyId].map(toText).filter(Boolean))];
  for (const team of directory) {
    for (const key of ids(team)) counts.set(key, (counts.get(key) || 0) + 1);
  }
  const explicitIds = new Set(counts.keys());
  for (const team of directory) {
    const name = toText(team.name);
    if (name && !explicitIds.has(name)) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return teams.map(team => {
    const keys = ids(team);
    const name = toText(team.name);
    if (name && !explicitIds.has(name)) keys.push(name);
    return { ...team,
      ledgerKeys: keys.filter(key => counts.get(key) === 1),
      ambiguousKeys: keys.filter(key => counts.get(key) !== 1)
    };
  });
};

const transactionMatchesTeam = (transaction: OfficeTransaction, team: LedgerTeam): boolean => {
  const relatedTeamId = String(transaction.relatedTeamId ?? '').trim();
  if (!relatedTeamId) return false;
  return team.ledgerKeys.includes(relatedTeamId);
};

const sumTransactions = (rows: OfficeTransaction[], predicate: (row: OfficeTransaction) => boolean): number =>
  rows.filter(predicate).reduce((sum, row) => {
    const amount = typeof row.amount === 'number' ? row.amount : parseSettlementInput(row.amount);
    if (amount === null || !Number.isFinite(amount)) {
      throw new OfficeSettlementError('팀정산 거래 금액을 확인하지 못했습니다. 입금·지급 내역을 확인해 주세요.');
    }
    return sum + amount;
  }, 0);

const calculateSettlementParts = (doc: TeamSettlementDocument | null) => {
  const salesTotal = (doc?.sales ?? []).reduce((sum, item) => sum + toFiniteNumber(item.amount), 0);
  const purchasesTotal = (doc?.purchases ?? []).reduce((sum, item) => sum + toFiniteNumber(item.amount), 0);
  const deductionsTotal = (doc?.deductions ?? []).reduce((sum, item) => sum + toFiniteNumber(item.amount), 0);
  const additionsTotal = (doc?.additions ?? []).reduce((sum, item) => sum + toFiniteNumber(item.amount), 0);
  const prevCarryover = toFiniteNumber(doc?.summary?.prevCarryover);
  const deposit = toFiniteNumber(doc?.summary?.deposit);
  const net = salesTotal - purchasesTotal - deductionsTotal + additionsTotal + prevCarryover + deposit;
  const officeFee = (doc?.deductions ?? [])
    .filter((item) => item.origin === 'office_expense')
    .reduce((sum, item) => sum + toFiniteNumber(item.amount), 0);

  return { salesTotal, purchasesTotal, deductionsTotal, additionsTotal, net, officeFee };
};

const teamMatchesSettlementDoc = (doc: TeamSettlementDocument, team: LedgerTeam): boolean =>
  team.ledgerKeys.includes(toText(doc.teamId));

const getSavedSettlementDoc = (
  docs: TeamSettlementDocument[],
  team: LedgerTeam,
  yearMonth: string
): TeamSettlementDocument | null =>
  docs.find(doc => doc.yearMonth === yearMonth && doc.teamId === getTeamId(team))
  ?? docs.find(doc => doc.yearMonth === yearMonth && teamMatchesSettlementDoc(doc, team))
  ?? null;

const getReserveTarget = (policies: TeamReservePolicy[], team: LedgerTeam, yearMonth: string): number => {
  const candidates = team.ledgerKeys;
  const policy = policies.find((item) => item.yearMonth === yearMonth && candidates.includes(item.teamId));
  return Math.max(0, toFiniteNumber(policy?.reserveTarget));
};

const collectLedgerMonths = (params: {
  team: LedgerTeam;
  selectedYearMonth: string;
  throughMonth: string;
  savedDocs: TeamSettlementDocument[];
  transactions: OfficeTransaction[];
  reservePolicies: TeamReservePolicy[];
}): string[] => {
  const months = new Set<string>([params.selectedYearMonth]);
  const teamCandidates = params.team.ledgerKeys;

  params.savedDocs.forEach((doc) => {
    if (doc.yearMonth <= params.throughMonth && teamMatchesSettlementDoc(doc, params.team)) {
      months.add(doc.yearMonth);
    }
  });

  params.reservePolicies.forEach((policy) => {
    if (policy.yearMonth <= params.throughMonth && teamCandidates.includes(policy.teamId)) {
      months.add(policy.yearMonth);
    }
  });

  params.transactions.forEach((transaction) => {
    if (transaction.category !== 'TEAM_DEBT_COLLECTION' && transaction.category !== 'TEAM_SETTLEMENT_PAYOUT') return;
    if (!transactionMatchesTeam(transaction, params.team)) return;
    const transactionYearMonth = getTransactionYearMonth(transaction);
    if (!transactionYearMonth) throw new OfficeSettlementError('팀정산 거래의 월을 확인할 수 없습니다.');
    if (transactionYearMonth <= params.throughMonth) {
      months.add(transactionYearMonth);
    }
  });

  return Array.from(months).sort(compareYearMonth);
};

const buildLedgerState = (params: {
  team: LedgerTeam;
  selectedYearMonth: string;
  currentDoc: TeamSettlementDocument | null;
  savedDocs: TeamSettlementDocument[];
  transactions: OfficeTransaction[];
  reservePolicies: TeamReservePolicy[];
  months: string[];
  pendingCollection?: number;
}): TeamSettlementLedgerState => {
  let debtCarryover = 0;
  let reserveBalance = 0;
  let selectedState: TeamSettlementLedgerState | null = null;
  params.months.forEach((month) => {
    const isSelectedMonth = month === params.selectedYearMonth;
    const savedDoc = getSavedSettlementDoc(params.savedDocs, params.team, month);
    const doc = isSelectedMonth ? params.currentDoc : savedDoc;
    const net = calculateSettlementParts(doc).net;
    const reserveTarget = getReserveTarget(params.reservePolicies, params.team, month);
    const monthTransactions = params.transactions.filter(
      (transaction) => transactionMatchesTeam(transaction, params.team) && getTransactionYearMonth(transaction) === month
    );
    const debtCollected = sumTransactions(monthTransactions, (row) => row.category === 'TEAM_DEBT_COLLECTION');
    const payoutRecorded = sumTransactions(monthTransactions, (row) => row.category === 'TEAM_SETTLEMENT_PAYOUT');

    const positiveNet = Math.max(0, net);
    const negativeNet = Math.max(0, -net);
    const priorDebtCarryover = debtCarryover;
    const priorReserveCarryover = reserveBalance;
    const reserveDrawdown = Math.min(priorReserveCarryover, negativeNet);
    const reserveAfterDrawdown = Math.max(0, priorReserveCarryover - reserveDrawdown);
    const debtBeforeCollection = priorDebtCarryover + Math.max(0, negativeNet - reserveDrawdown);
    if (month > params.selectedYearMonth && debtCollected > debtBeforeCollection) {
      throw new OfficeSettlementError(`${month}에 이미 입금한 미수금과 중복됩니다. 입금 금액을 다시 확인하세요.`);
    }
    const debtCollectionApplied = Math.min(debtBeforeCollection, Math.max(0, debtCollected));
    const debtAfterCollection = Math.max(0, debtBeforeCollection - debtCollectionApplied);
    const debtApplied = Math.min(positiveNet, debtAfterCollection);
    const debtOutstanding = Math.max(0, debtAfterCollection - debtApplied);
    const afterDebt = Math.max(0, positiveNet - debtApplied);
    const reserveRequired = Math.max(0, reserveTarget - reserveAfterDrawdown);
    const reserveApplied = Math.min(afterDebt, reserveRequired);
    const closingReserveBalance = reserveAfterDrawdown + reserveApplied;
    const reserveOutstanding = Math.max(0, reserveTarget - closingReserveBalance);
    const payoutDue = Math.max(0, afterDebt - reserveApplied);
    const payoutOutstanding = Math.max(0, payoutDue - payoutRecorded);

    const state: TeamSettlementLedgerState = {
      priorDebtCarryover,
      priorReserveCarryover,
      reserveTarget,
      reserveDrawdown,
      debtDue: debtBeforeCollection,
      debtApplied,
      reserveRequired,
      reserveApplied,
      reserveBalance: closingReserveBalance,
      payoutDue,
      payoutRecorded,
      debtCollected,
      payoutOutstanding,
      debtOutstanding,
      reserveOutstanding
    };

    if (isSelectedMonth) selectedState = state;
    // 과거 월의 입금 등록 전에는 해당 금액을 뺀 잔액으로 후속 월 입금까지 검증한다.
    debtCarryover = isSelectedMonth ? Math.max(0, debtOutstanding - (params.pendingCollection ?? 0)) : debtOutstanding;
    reserveBalance = closingReserveBalance;
  });

  return (
    selectedState ?? {
      priorDebtCarryover: 0,
      priorReserveCarryover: 0,
      reserveTarget: 0,
      reserveDrawdown: 0,
      debtDue: 0,
      debtApplied: 0,
      reserveRequired: 0,
      reserveApplied: 0,
      reserveBalance: 0,
      payoutDue: 0,
      payoutRecorded: 0,
      debtCollected: 0,
      payoutOutstanding: 0,
      debtOutstanding: 0,
      reserveOutstanding: 0
    }
  );
};

const buildTeamSettlementRows = (
  teams: LedgerTeam[],
  docs: Array<TeamSettlementDocument | null>,
  transactions: OfficeTransaction[],
  yearMonth: string,
  savedDocs: TeamSettlementDocument[],
  reservePolicies: TeamReservePolicy[],
  stored: Map<string, string | undefined>,
  throughMonth: string,
  pendingCollection?: number
): TeamSettlementRow[] =>
  teams.map((team, index) => {
    const teamId = getTeamId(team);
    const teamName = toText(team.name) || teamId || '팀 미지정';
    const doc = docs[index];
    const { salesTotal, purchasesTotal, deductionsTotal, additionsTotal, net, officeFee } = calculateSettlementParts(doc);
    const months = collectLedgerMonths({ team, selectedYearMonth: yearMonth, throughMonth, savedDocs, transactions, reservePolicies });
    const ledger = buildLedgerState({
      team,
      selectedYearMonth: yearMonth,
      currentDoc: doc,
      savedDocs,
      transactions,
      reservePolicies,
      months,
      pendingCollection
    });

    const configIds = new Set(months.flatMap(month => [
      `${TEAM_SETTLEMENT_CONFIG_PREFIX}${month}__${teamId}`,
      buildReservePolicyId({ yearMonth: month, teamId })
    ]));
    const candidates = team.ledgerKeys;
    reservePolicies.filter(item => candidates.includes(item.teamId)).forEach(item => configIds.add(item.id));
    savedDocs.filter(item => teamMatchesSettlementDoc(item, team)).forEach(item =>
      configIds.add(`${TEAM_SETTLEMENT_CONFIG_PREFIX}${item.yearMonth}__${item.teamId}`)
    );
    return {
      teamId,
      teamName,
      doc,
      confirmedAt: doc?.confirmedAt ?? null,
      salesTotal,
      purchasesTotal,
      deductionsTotal,
      additionsTotal,
      officeFee,
      net,
      priorDebtCarryover: ledger.priorDebtCarryover,
      priorReserveCarryover: ledger.priorReserveCarryover,
      reserveTarget: ledger.reserveTarget,
      reserveDrawdown: ledger.reserveDrawdown,
      debtApplied: ledger.debtApplied,
      reserveApplied: ledger.reserveApplied,
      reserveRequired: ledger.reserveRequired,
      reserveBalance: ledger.reserveBalance,
      reserveOutstanding: ledger.reserveOutstanding,
      payoutDue: ledger.payoutDue,
      debtDue: ledger.debtDue,
      payoutRecorded: ledger.payoutRecorded,
      debtCollected: ledger.debtCollected,
      totalDebtCollected: sumTransactions(transactions, row =>
        row.category === 'TEAM_DEBT_COLLECTION' && transactionMatchesTeam(row, team)
      ),
      payoutOutstanding: ledger.payoutOutstanding,
      debtOutstanding: ledger.debtOutstanding,
      configChecks: Array.from(configIds, id => ({ id, data: stored.get(id) }))
    };
  });

const getStatusBadge = (row: TeamSettlementRow) => {
  const excess = row.payoutRecorded - row.payoutDue;
  const overpaid = row.debtCollected - row.debtDue;
  if (excess > 0 || overpaid > 0) return {
    label: [excess > 0 && `지급 초과 ${formatCurrency(excess)}원`, overpaid > 0 && `입금 초과 ${formatCurrency(overpaid)}원`]
      .filter(Boolean).join(' / '),
    className: 'border-rose-200 bg-rose-50 text-rose-700'
  };
  if (row.debtOutstanding > 0) return { label: '마이너스 이월', className: 'border-rose-200 bg-rose-50 text-rose-700' };
  if (row.reserveOutstanding > 0) return { label: '유보금 미충당', className: 'border-sky-200 bg-sky-50 text-sky-700' };
  if (row.reserveDrawdown > 0) return { label: '유보금 차감', className: 'border-violet-200 bg-violet-50 text-violet-700' };
  if (row.payoutOutstanding > 0) return { label: '지급대기', className: 'border-amber-200 bg-amber-50 text-amber-700' };
  if (row.payoutDue === 0 && row.net === 0) return { label: '정산없음', className: 'border-slate-200 bg-slate-50 text-slate-600' };
  return { label: '처리완료', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
};

const loadSettlementRows = async (yearMonth: string, onlyTeamId?: string, pendingCollection?: number) => {
  const [teamRows, companyRows, transactions, initialConfigs] = await Promise.all([
    teamService.getTeams(),
    companyService.getCompanies(),
    officeService.getAllTransactions(),
    pendingCollection ? null : officeService.getTeamSettlementConfigs(yearMonth)
  ]);
  const selected = resolveLedgerTeams(teamRows, buildCheongyeonEngTeams(teamRows, companyRows))
    .filter(team => !onlyTeamId || getTeamId(team) === onlyTeamId);
  const laterReceipts = pendingCollection && selected.length === 1
    ? transactions.filter(row => row.category === 'TEAM_DEBT_COLLECTION' && transactionMatchesTeam(row, selected[0]))
      .map(getTransactionYearMonth).filter(month => month > yearMonth).sort(compareYearMonth)
    : [];
  const throughMonth = laterReceipts[laterReceipts.length - 1] ?? yearMonth;
  const configRows = initialConfigs ?? await officeService.getTeamSettlementConfigs(throughMonth);
  const savedDocs = parseSavedSettlementDocs(configRows);
  const policies = parseReservePolicies(configRows);
  const usedKeys = new Set([
    ...savedDocs.map(doc => toText(doc.teamId)),
    ...policies.map(policy => policy.teamId),
    ...transactions.filter(row => row.category === 'TEAM_DEBT_COLLECTION' || row.category === 'TEAM_SETTLEMENT_PAYOUT')
      .map(row => toText(row.relatedTeamId))
  ]);
  const withheld: string[] = [];
  const teams = selected.filter(team => {
    if (team.ledgerKeys.includes(getTeamId(team)) && !team.ambiguousKeys.some(key => usedKeys.has(key))) return true;
    withheld.push(`${team.name || '팀 미지정'} (${getTeamId(team)})`);
    return false;
  });
  const warning = withheld.length
    ? `팀명이나 이전 ID가 중복되어 ${withheld.join(', ')}의 거래를 보류하고 합계에서 제외했습니다. 정산·유보금·입출금 기록의 팀 ID를 확인해 주세요.`
    : undefined;
  if (warning && onlyTeamId) throw new OfficeSettlementError(warning);

  const loadMonth = async (team: Team, month: string) => {
    const teamId = getTeamId(team);
    try {
      const doc = await teamSettlementService.getTeamSettlement({
        yearMonth: month, teamId, selectedTeam: team, refreshDraft: true
      });
      if (!teamId || doc.teamId !== teamId || doc.yearMonth !== month) throw new Error('settlement-scope-mismatch');
      return doc;
    } catch {
      throw new OfficeSettlementError(`${month} ${team.name || teamId} 정산을 확인하지 못했습니다. 새로고침해 주세요.`);
    }
  };
  const docs = await Promise.all(teams.map(team => loadMonth(team, yearMonth)));
  const months = new Set(getPriorMonthsInSelectedYear(yearMonth));
  laterReceipts.forEach(month => {
    getPriorMonthsInSelectedYear(month).forEach(previous => months.add(previous));
    months.add(month);
  });
  months.delete(yearMonth);
  // 확정본과 구형 팀 키의 자료는 유지한다. 미확정 월은 해당 월을 열 때와 같은 자동집계를 쓴다.
  const history = await Promise.all(Array.from(months).flatMap(month =>
    teams.filter(team => {
      const stored = getSavedSettlementDoc(savedDocs, team, month);
      return !stored || (!stored.confirmedAt && stored.teamId === getTeamId(team));
    }).map(team => loadMonth(team, month))
  ));
  const stored = new Map(configRows.map(item => [item.id, item.data]));
  const rows = buildTeamSettlementRows(teams, docs, transactions, yearMonth, mergeSettlementDocs([...savedDocs, ...history]),
    policies, stored, throughMonth, pendingCollection);
  return { rows, warning };
};

type SettlementView = { yearMonth: string; request: number; rows: TeamSettlementRow[]; warning?: string; error?: string };

const OfficeTeamSettlementManagementPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const yearMonth = getYearMonthFromSearchParams(searchParams) ?? getCurrentYearMonth();
  const setYearMonth = (value: string) => {
    const next = new URLSearchParams(searchParams);
    next.delete('month');
    next.set('yearMonth', value);
    setSearchParams(next, { replace: true });
  };
  const currentMonth = useRef(yearMonth);
  currentMonth.current = yearMonth;
  const generation = useRef(0);
  const pendingAction = useRef(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<SettlementView | null>(null);
  const view = loaded?.yearMonth === yearMonth ? loaded : null;
  const loading = !view || busy;
  const teamRows = useMemo(() => view?.rows ?? [], [view]);

  const loadData = useCallback(async () => {
    const request = ++generation.current;
    setLoaded(null);
    try {
      const result = await loadSettlementRows(yearMonth);
      if (request === generation.current) setLoaded({ yearMonth, request, ...result });
    } catch (error) {
      if (request !== generation.current) return;
      console.error('[OfficeTeamSettlementManagementPage] load failed:', error);
      setLoaded({
        yearMonth, request, rows: [],
        error: error instanceof OfficeSettlementError ? error.message : '팀정산과 유보금을 확인하지 못했습니다. 새로고침해 주세요.'
      });
    }
  }, [yearMonth]);

  useEffect(() => {
    void loadData();
    return () => { generation.current++; };
  }, [loadData]);

  const isCurrent = () => currentMonth.current === yearMonth && view?.request === generation.current && !view.error;
  const runAction = async (action: () => Promise<string | null>) => {
    if (!isCurrent() || pendingAction.current) return;
    pendingAction.current = true;
    setBusy(true);
    try {
      const message = await action();
      if (!message || !isCurrent()) return;
      toast.success(message);
      await loadData();
    } catch (error) {
      if (!isCurrent() || error instanceof TeamSettlementReviewCancelledError) return;
      console.error('[OfficeTeamSettlementManagementPage] action failed:', error);
      toast.error(error instanceof OfficeSettlementError || error instanceof TeamSettlementConflictError
        ? error.message : '등록 결과를 확인하지 못했습니다. 최신 정산과 거래 내역을 다시 확인해 주세요.');
      await loadData();
    } finally {
      pendingAction.current = false;
      setBusy(false);
    }
  };

  const summary = useMemo(
    () => ({
      officeFee: teamRows.reduce((sum, row) => sum + row.officeFee, 0),
      debtCarryover: teamRows.reduce((sum, row) => sum + row.debtOutstanding, 0),
      reserveOutstanding: teamRows.reduce((sum, row) => sum + row.reserveOutstanding, 0),
      reserveApplied: teamRows.reduce((sum, row) => sum + row.reserveApplied, 0),
      reserveDrawdown: teamRows.reduce((sum, row) => sum + row.reserveDrawdown, 0),
      reserveBalance: teamRows.reduce((sum, row) => sum + row.reserveBalance, 0),
      payoutDue: teamRows.reduce((sum, row) => sum + row.payoutDue, 0),
      payoutRecorded: teamRows.reduce((sum, row) => sum + row.payoutRecorded, 0),
      debtCollected: teamRows.reduce((sum, row) => sum + row.debtCollected, 0),
      payoutOutstanding: teamRows.reduce((sum, row) => sum + row.payoutOutstanding, 0),
      debtOutstanding: teamRows.reduce((sum, row) => sum + row.debtOutstanding, 0),
      confirmedCount: teamRows.filter((row) => row.confirmedAt).length
    }),
    [teamRows]
  );

  const handleConfirmSettlement = async (row: TeamSettlementRow) => {
    if (!row.doc || !row.teamId) return null;
    const result = await Swal.fire({
      title: '팀정산 확정',
      text: `${row.teamName} ${yearMonth} 정산을 확정하고 사무실비를 반영합니다.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: '확정',
      cancelButtonText: '취소'
    });
    if (!result.isConfirmed || !isCurrent()) return null;

    await teamSettlementService.saveAndConfirmTeamSettlement(
      row.doc, changes => reviewTeamSettlementChanges(changes, isCurrent)
    );
    return '팀정산을 확정했습니다.';
  };

  const handleReservePolicy = async (row: TeamSettlementRow) => {
    if (!row.teamId) return null;

    const result = await Swal.fire({
      title: '유보금 설정',
      html: `
        <div class="space-y-3 text-left">
          <div class="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
            ${escapeHtml(row.teamName)} / ${escapeHtml(yearMonth)}
          </div>
          <label class="block text-sm font-semibold text-slate-700">목표 유보금</label>
          <input id="office-team-reserve-target" type="text" inputmode="numeric" value="${formatCurrency(row.reserveTarget)}" class="w-full rounded border border-slate-300 px-3 py-2 text-right text-sm" />
          <div class="text-xs font-semibold text-slate-500">
            현재 유보 ${formatCurrency(row.priorReserveCarryover)}원을 기준으로 부족분만 지급 전에 충당합니다. 마이너스가 발생하면 유보 잔액에서 먼저 차감됩니다.
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: '저장',
      cancelButtonText: '취소',
      preConfirm: () => {
        const reserveTarget = parseSettlementInput((document.getElementById('office-team-reserve-target') as HTMLInputElement | null)?.value);
        if (reserveTarget === null) {
          Swal.showValidationMessage('유보금은 0원 이상으로 입력하세요.');
          return false;
        }
        return { reserveTarget };
      }
    });

    if (!result.isConfirmed || !result.value || !isCurrent()) return null;

    const id = buildReservePolicyId({ yearMonth, teamId: row.teamId });
    await officeService.saveTeamReservePolicy({
      yearMonth,
      teamId: row.teamId,
      reserveTarget: result.value.reserveTarget,
      expected: row.configChecks.find(check => check.id === id)?.data
    });
    return '유보금 설정을 저장했습니다.';
  };

  const recordTeamTransaction = async (row: TeamSettlementRow, mode: 'payout' | 'collection') => {
    const isPayout = mode === 'payout';
    const outstanding = isPayout ? row.payoutOutstanding : row.debtOutstanding;
    if (outstanding <= 0) return null;

    const defaultDate = getDefaultTransactionDate(yearMonth);
    const title = isPayout ? '팀 정산 지급 등록' : '팀 미수 입금 등록';
    const result = await Swal.fire({
      title,
      html: `
        <div class="space-y-3 text-left">
          <div class="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
            ${escapeHtml(row.teamName)} / ${isPayout ? '지급 가능 잔액' : '마이너스 이월'} ${formatCurrency(outstanding)}원
          </div>
          <label class="block text-sm font-semibold text-slate-700">${isPayout ? '지급일' : '입금일'}</label>
          <input id="office-team-date" type="date" value="${defaultDate}" class="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          <label class="block text-sm font-semibold text-slate-700">금액</label>
          <input id="office-team-amount" type="text" inputmode="numeric" value="${formatCurrency(outstanding)}" class="w-full rounded border border-slate-300 px-3 py-2 text-right text-sm" />
          <label class="block text-sm font-semibold text-slate-700">메모</label>
          <input id="office-team-desc" type="text" class="w-full rounded border border-slate-300 px-3 py-2 text-sm" value="${escapeHtml(row.teamName)} ${isPayout ? '팀정산 지급' : '미수 입금'}" />
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: '등록',
      cancelButtonText: '취소',
      preConfirm: () => {
        const date = (document.getElementById('office-team-date') as HTMLInputElement | null)?.value;
        const amount = parseSettlementInput((document.getElementById('office-team-amount') as HTMLInputElement | null)?.value);
        const description = toText((document.getElementById('office-team-desc') as HTMLInputElement | null)?.value);
        if (!date || amount === null || amount <= 0) {
          Swal.showValidationMessage('날짜와 금액을 확인하세요.');
          return false;
        }
        if (amount > outstanding) {
          Swal.showValidationMessage('남은 금액을 초과할 수 없습니다.');
          return false;
        }
        return { date, amount, description };
      }
    });

    if (!result.isConfirmed || !result.value || !isCurrent()) return null;

    const { rows: [fresh] } = await loadSettlementRows(yearMonth, row.teamId, isPayout ? undefined : result.value.amount);
    if (!isCurrent()) return null;
    if (!fresh || !row.doc || !fresh.doc || fresh.teamName !== row.teamName
      || fresh.net !== row.net || fresh.reserveTarget !== row.reserveTarget
      || fresh.priorDebtCarryover !== row.priorDebtCarryover || fresh.priorReserveCarryover !== row.priorReserveCarryover
      || fresh.payoutRecorded !== row.payoutRecorded || fresh.debtCollected !== row.debtCollected
      || (!isPayout && fresh.totalDebtCollected !== row.totalDebtCollected)
      || fresh.payoutOutstanding !== row.payoutOutstanding || fresh.debtOutstanding !== row.debtOutstanding
      || fresh.doc.revision !== row.doc.revision || fresh.confirmedAt !== row.confirmedAt
      || getTeamSettlementAmountChanges(row.doc, fresh.doc).length > 0) {
      throw new OfficeSettlementError('정산이나 거래 잔액이 변경됐습니다. 다시 확인해 주세요.');
    }
    await officeService.recordTeamTransaction({
      mode, yearMonth, teamId: fresh.teamId,
      recorded: isPayout ? fresh.payoutRecorded : fresh.totalDebtCollected,
      outstanding: isPayout ? fresh.payoutOutstanding : fresh.debtOutstanding,
      configChecks: fresh.configChecks,
      date: result.value.date,
      amount: result.value.amount,
      description: result.value.description || `${fresh.teamName} ${isPayout ? '팀정산 지급' : '미수 입금'}`
    });
    return isPayout ? '팀 정산 지급을 등록했습니다.' : '팀 미수 입금을 등록했습니다.';
  };

  const summaryCards = [
    { label: '사무실비 공제', value: summary.officeFee, className: 'text-emerald-700', icon: Users },
    { label: '누적 마이너스', value: summary.debtCarryover, className: 'text-rose-700', icon: WalletCards },
    { label: '현재 유보', value: summary.reserveBalance, className: 'text-sky-700', icon: ShieldCheck },
    { label: '유보 차감', value: summary.reserveDrawdown, className: 'text-violet-700', icon: ShieldCheck },
    { label: '지급 가능', value: summary.payoutDue, className: 'text-amber-700', icon: Banknote },
    { label: '남은 지급', value: summary.payoutOutstanding, className: 'text-amber-700', icon: Banknote }
  ];

  return (
    <div className="min-h-screen bg-slate-100 p-4 xl:p-6">
      <div className="mx-auto max-w-[1900px] space-y-4">
        <header className="flex flex-col gap-3 border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="mb-2">
              <Link to="/office/management" className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-900">
                <ArrowLeft size={14} />
                사무실 정산
              </Link>
            </div>
            <h1 className="text-xl font-black text-slate-950">사무실 팀정산 관리</h1>
            <p className="mt-1 text-sm font-medium text-slate-500">
              팀정산 순액에서 마이너스는 유보 잔액으로 먼저 차감하고, 부족분과 목표 유보금을 정리한 뒤 남은 금액만 지급합니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <YearMonthPicker
              value={yearMonth}
              onChange={setYearMonth}
              inputClassName="h-10 w-36 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              새로고침
            </button>
            <Link
              to="/payroll/team-settlement"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-black text-white hover:bg-slate-800"
            >
              원본 팀정산
              <ExternalLink size={14} />
            </Link>
          </div>
        </header>

        {!view ? (
          <div role="status">팀정산과 이월 내역을 확인하고 있습니다.</div>
        ) : view.error ? (
          <div role="alert" className="border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{view.error}</div>
        ) : view.warning && !teamRows.length ? (
          <div role="alert" className="border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">{view.warning}</div>
        ) : (
          <>
            {view.warning && <div role="alert" className="border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">{view.warning}</div>}
            <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
              {summaryCards.map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.label} className="border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{card.label}</div>
                      <Icon size={18} className="text-slate-400" />
                    </div>
                    <div className={`mt-2 text-2xl font-black tabular-nums ${card.className}`}>{formatCurrency(card.value)}</div>
                    <div className="mt-1 text-xs font-semibold text-slate-400">원</div>
                  </div>
                );
              })}
            </section>

            <section className="border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-3 md:flex-row md:items-center md:justify-between">
                <h2 className="flex items-center gap-2 text-base font-black text-slate-950">
                  <Users size={18} className="text-slate-600" />
                  팀정산 관리
                </h2>
                <div className="text-xs font-bold text-slate-500">
                  확정 {summary.confirmedCount.toLocaleString('ko-KR')}팀 / 전체 {teamRows.length.toLocaleString('ko-KR')}팀
                </div>
              </div>
              <div className="overflow-auto">
                <table className="w-full min-w-[1700px] border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-xs text-slate-600">
                      <th className="border-b border-slate-200 px-3 py-2 text-left">팀</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">사무실비</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">팀정산 순액</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">유보 목표</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">유보 차감</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">마이너스 충당</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">유보 충당</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">현재 유보</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">지급가능</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">지급완료</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">남은 지급</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">누적 마이너스</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-center">상태</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-center">확정</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">관리</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teamRows.length > 0 ? (
                      teamRows.map((row) => {
                        const badge = getStatusBadge(row);
                        return (
                          <tr key={row.teamId || row.teamName} className="hover:bg-slate-50">
                            <td className="border-b border-slate-100 px-3 py-2">
                              <div className="font-black text-slate-900">{row.teamName}</div>
                              <div className="mt-1 text-[11px] font-semibold text-slate-400">
                                전월 누적 마이너스 {formatCurrency(row.priorDebtCarryover)} / 전월 유보 {formatCurrency(row.priorReserveCarryover)}
                              </div>
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-right font-bold text-emerald-700 tabular-nums">
                              {formatCurrency(row.officeFee)}
                            </td>
                            <td className={`border-b border-slate-100 px-3 py-2 text-right font-black tabular-nums ${row.net >= 0 ? 'text-amber-700' : 'text-rose-700'}`}>
                              {formatSignedCurrency(row.net)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => void runAction(() => handleReservePolicy(row))}
                                disabled={!row.teamId || loading}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 text-xs font-black text-sky-700 hover:bg-sky-100 disabled:opacity-40"
                              >
                                <Settings size={13} />
                                {formatCurrency(row.reserveTarget)}
                              </button>
                              <div className="mt-1 text-[11px] font-semibold text-slate-400">
                                부족 {formatCurrency(row.reserveOutstanding)}
                              </div>
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-right font-bold text-violet-700 tabular-nums">
                              {formatCurrency(row.reserveDrawdown)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-right tabular-nums">
                              <div className="font-bold text-rose-700">{formatCurrency(row.debtApplied)}</div>
                              <div className="mt-1 text-[11px] font-semibold text-slate-400">입금 {formatCurrency(row.debtCollected)}</div>
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-right font-bold text-sky-700 tabular-nums">
                              {formatCurrency(row.reserveApplied)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-right font-bold text-sky-700 tabular-nums">
                              {formatCurrency(row.reserveBalance)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-right font-black text-amber-700 tabular-nums">
                              {formatCurrency(row.payoutDue)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-right tabular-nums">{formatCurrency(row.payoutRecorded)}</td>
                            <td className="border-b border-slate-100 px-3 py-2 text-right font-bold text-amber-700 tabular-nums">
                              {formatCurrency(row.payoutOutstanding)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-right font-bold text-rose-700 tabular-nums">
                              {formatCurrency(row.debtOutstanding)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-center">
                              <span className={`inline-flex rounded-full border px-2 py-1 text-xs font-black ${badge.className}`}>
                                {badge.label}
                              </span>
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2 text-center">
                              {row.confirmedAt ? (
                                <span className="inline-flex items-center gap-1 text-xs font-black text-emerald-700">
                                  <CheckCircle2 size={14} />
                                  확정
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void runAction(() => handleConfirmSettlement(row))}
                                  disabled={!row.doc || loading}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                                >
                                  <CheckCircle2 size={14} />
                                  확정
                                </button>
                              )}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2">
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => void runAction(() => recordTeamTransaction(row, 'payout'))}
                                  disabled={row.payoutOutstanding <= 0 || loading}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-600 px-2 text-xs font-bold text-white hover:bg-amber-700 disabled:bg-slate-200 disabled:text-slate-400"
                                >
                                  <Banknote size={14} />
                                  지급
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void runAction(() => recordTeamTransaction(row, 'collection'))}
                                  disabled={row.debtOutstanding <= 0 || loading}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-rose-600 px-2 text-xs font-bold text-white hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400"
                                >
                                  <WalletCards size={14} />
                                  입금
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={15} className="px-4 py-8 text-center text-sm font-bold text-slate-400">
                          팀정산 데이터가 없습니다.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};

export { OfficeTeamSettlementManagementPage };
export default OfficeTeamSettlementManagementPage;
