import { companyService } from '../../services/companyService';
import { teamService, type Team } from '../../services/teamService';
import { teamSettlementService } from '../../services/teamSettlementService';
import { readCompanyTeamOrder } from '../../components/common/CompanyTeamSelector';
import { applySupportTeamOrder } from '../../utils/supportTeamOrder';

export async function loadSettlementTeams(): Promise<Team[]> {
  const [teamList, constructionCompanies, serverTeamOrder] = await Promise.all([
    teamService.getTeams(),
    companyService.getCompaniesByType('시공사'),
    teamSettlementService.getTeamDisplayOrder().catch(() => [] as string[])
  ]);

  const constructionCompanyIdSet = new Set(
    constructionCompanies
      .map((c) => c.id)
      .filter((id): id is string => Boolean(id))
  );
  const constructionCompanyNameSet = new Set(constructionCompanies.map((c) => c.name));

  const constructionCompanyTeams = teamList.filter((team) => {
    if (team.companyId) return constructionCompanyIdSet.has(team.companyId);
    if (team.companyName) return constructionCompanyNameSet.has(team.companyName);
    return false;
  });

  const siteConstructionTeams = constructionCompanyTeams.filter((team) => {
    const raw = String(team.type ?? '').trim();
    return raw === '시공팀' || raw === '시공사팀';
  });

  const rows = siteConstructionTeams.length > 0 ? siteConstructionTeams : constructionCompanyTeams;
  const preferredOrder = serverTeamOrder.length > 0 ? serverTeamOrder : readCompanyTeamOrder();
  return applySupportTeamOrder(rows, preferredOrder);
}
