import type { TeamSettlementDocument, TeamSettlementSalesItem } from '../types/teamSettlement';

export const TEAM_SETTLEMENT_OFFICE_RATES = { contract: 10000, direct: 5000 };
export const LEGACY_TEAM_SETTLEMENT_OFFICE_RATES = { contract: 10000, direct: 10000 };

export const calculateTeamSettlementOfficeExpense = (
  sales: TeamSettlementSalesItem[],
  rates = TEAM_SETTLEMENT_OFFICE_RATES
) => {
  const sites = sales
    .filter((sale) => sale.source === 'auto'
      && (sale.origin === 'daily_report' || sale.origin === 'support_client_site')
      && (sale.kind === '도급' || sale.kind === '직영'))
    .map((sale) => {
      const manDay = Number.isFinite(sale.manDay) ? Math.max(0, Math.round(sale.manDay * 10) / 10) : 0;
      const rate = sale.kind === '도급' ? rates.contract : rates.direct;
      return { id: sale.id, siteName: sale.siteName, kind: sale.kind, manDay, rate, amount: Math.round(manDay * rate) };
    });
  const sumManDay = (kind?: string) => Math.round(sites
    .filter((site) => !kind || site.kind === kind)
    .reduce((sum, site) => sum + site.manDay, 0) * 10) / 10;
  const contractManDay = sumManDay('도급');
  const directManDay = sumManDay('직영');
  return {
    sites,
    contractManDay,
    directManDay,
    totalManDay: sumManDay(),
    totalAmount: sites.reduce((sum, site) => sum + site.amount, 0),
    memo: `도급 ${contractManDay}공수×${rates.contract.toLocaleString('ko-KR')}원 + 직영 ${directManDay}공수×${rates.direct.toLocaleString('ko-KR')}원`
  };
};

export type TeamOfficeFeeRow = { teamId: string; teamName: string } & (
  | { status: 'error' }
  | {
      status: 'confirmed' | 'draft';
      directManDay: number;
      contractManDay: number;
      directAmount: number;
      contractAmount: number;
      directRate: number;
      contractRate: number;
      adjustment: number;
      total: number;
    }
);

// Confirmed amounts, including historical rate differences, must reconcile with the saved deduction.
export function summarizeTeamOfficeFee(
  teamId: string, teamName: string, saved: TeamSettlementDocument | null, currentSales: TeamSettlementSalesItem[]
): TeamOfficeFeeRow {
  const items = saved?.deductions.filter(item => item.origin === 'office_expense') ?? [];
  const confirmed = Boolean(saved?.confirmedAt);
  const auto = items.find(item => item.source === 'auto');
  const rates = confirmed ? auto?.officeExpenseRates ?? LEGACY_TEAM_SETTLEMENT_OFFICE_RATES : TEAM_SETTLEMENT_OFFICE_RATES;
  const sales = confirmed ? (auto && saved ? saved.sales : []) : currentSales;
  const detail = calculateTeamSettlementOfficeExpense(sales, rates);
  const directAmount = detail.sites.reduce((sum, row) => sum + (row.kind === '직영' ? row.amount : 0), 0);
  const total = confirmed
    ? items.reduce((sum, item) => sum + item.amount, 0)
    : detail.totalAmount + items.reduce((sum, item) => sum + (item.source === 'manual' ? item.amount : 0), 0);
  return {
    teamId, teamName, status: confirmed ? 'confirmed' : 'draft',
    directManDay: detail.directManDay, contractManDay: detail.contractManDay,
    directAmount, contractAmount: detail.totalAmount - directAmount,
    directRate: rates.direct, contractRate: rates.contract,
    adjustment: total - detail.totalAmount, total
  };
}
