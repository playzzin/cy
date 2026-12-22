export const TEAM_SETTLEMENT_CONFIG_PREFIX = 'team_settlement_';
export const RESERVE_POLICY_CONFIG_PREFIX = 'office_team_settlement_reserve_';

export class OfficeSettlementError extends Error {}

// 기존 유보금 문서 키 형식을 유지한다. 정규화로 서로 다른 팀의 키가 같아질 수 있어 저장 시 팀도 비교한다.
export const buildReservePolicyId = ({ yearMonth, teamId }: { yearMonth: string; teamId: string }): string =>
  `${RESERVE_POLICY_CONFIG_PREFIX}${yearMonth}__${teamId.trim().replace(/[^a-zA-Z0-9_-]/g, '_')}`;

export const parseSettlementInput = (value?: string): number | null => {
  const text = value?.trim();
  if (!text || !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null;
  const amount = Number(text.replace(/,/g, ''));
  return Number.isFinite(amount) ? amount : null;
};
