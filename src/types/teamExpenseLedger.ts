export type TeamExpenseClaimCategory = string;
export type TeamExpenseClaimStatus = 'draft' | 'charged' | 'settled';
export type TeamExpenseClaimType = 'teamCharge' | 'otherExpense' | 'officeExpense';
export type TeamExpenseCategoryScope = TeamExpenseClaimType | 'both';

export interface TeamExpenseClaimAttachment {
  id: string;
  name: string;
  fullPath: string;
  url?: string;
  size?: number;
  contentType?: string;
  uploadedAt?: unknown;
}

export interface TeamExpenseCategory {
  id: string;
  label: string;
  scope: TeamExpenseCategoryScope;
  order: number;
  isActive: boolean;
  isDefault?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamExpenseClaim {
  id: string;
  yearMonth: string;
  date: string;
  claimType: TeamExpenseClaimType;
  payerTeamId: string;
  payerTeamName: string;
  chargeToTeamId?: string;
  chargeToTeamName?: string;
  siteId?: string;
  siteName?: string;
  cardLabel?: string;
  category: TeamExpenseClaimCategory;
  description: string;
  amount: number;
  status: TeamExpenseClaimStatus;
  memo?: string;
  attachments?: TeamExpenseClaimAttachment[];
  sourceType?: 'manual' | 'office_fixed_expense' | 'team_request' | 'agent_intake';
  sourceRequestId?: string;
  sourceFixedExpenseId?: string;
  sourceFixedExpenseName?: string;
  generatedForYearMonth?: string;
  operationId?: string;
  lastOperationId?: string;
  lastOperationAt?: unknown;
  handledById?: string;
  handledByName?: string;
  handleMemo?: string;
  handledAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamExpenseClaimInput {
  yearMonth: string;
  date: string;
  claimType?: TeamExpenseClaimType;
  payerTeamId: string;
  payerTeamName: string;
  chargeToTeamId?: string;
  chargeToTeamName?: string;
  siteId?: string;
  siteName?: string;
  cardLabel?: string;
  category: TeamExpenseClaimCategory;
  description: string;
  amount: number;
  status?: TeamExpenseClaimStatus;
  memo?: string;
  attachments?: TeamExpenseClaimAttachment[];
  sourceType?: 'manual' | 'office_fixed_expense' | 'team_request' | 'agent_intake';
  sourceFixedExpenseId?: string;
  sourceFixedExpenseName?: string;
  generatedForYearMonth?: string;
  operationId?: string;
}
