import { companyService } from '../../../services/companyService';
import { dailyReportService } from '../../../services/dailyReportService';
import { manpowerService } from '../../../services/manpowerService';
import { monthlyPayrollSettlementService } from '../../../services/monthlyPayrollSettlementService';
import { payrollConfigService } from '../../../services/payrollConfigService';
import { siteService } from '../../../services/siteService';
import { teamService } from '../../../services/teamService';
import { createPayrollDirectory } from './payrollAttendance';
import { buildDeductionReport, lastDayOfMonth } from './taxDeductionReport';

export async function loadTaxDeductions(month: string, signal: AbortSignal) {
    // Require the same finance read grant as payroll, even when there are no saved runs.
    const settlements = await monthlyPayrollSettlementService.getSettlementsByMonth(month);
    if (signal.aborted) return;
    const [reports, workers, sites, teams, companies, config] = await Promise.all([
        dailyReportService.getReportsByRange(month + '-01', month + '-' + lastDayOfMonth(month)),
        manpowerService.getWorkers(), siteService.getSites(), teamService.getTeams(),
        companyService.getCompanies(), payrollConfigService.getConfigReadOnly(),
    ]);
    if (signal.aborted) return;
    const directory = createPayrollDirectory(workers, sites, teams);
    return buildDeductionReport(month, directory, reports, companies, settlements, config);
}
