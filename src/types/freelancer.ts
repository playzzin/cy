import { Timestamp } from './timestamp';

export type FreelancerStatus = 'active' | 'inactive';

export interface Freelancer {
    id: string;
    name: string;
    teamId?: string;
    teamName?: string;
    residentNumber?: string;
    phone?: string;
    bankName?: string;
    accountNumber?: string;
    status: FreelancerStatus;
    memo?: string;
    createdAt?: Timestamp | null;
    updatedAt?: Timestamp | null;
    unitPrice?: number;
    gridNo?: number;
    legacyId?: string;
}

export interface FreelancerPayment {
    id: string;
    freelancerId: string;
    /** 신고 당시 귀속 팀. 기존 자료는 월 정산 저장본으로 보완한다. */
    teamId?: string;
    teamName?: string;
    year: number;
    month: number;
    dailyRate?: number;
    manDays?: number;
    amount?: number;
    isManualTaxOverride?: boolean;
    hasManualTaxOverrideHistory?: boolean;
    performanceBonus?: number;
    reportingBalance?: number;
    reportableAmount?: number;
    depositDate?: string;
    memo?: string;
    createdAt?: Timestamp | null;
    updatedAt?: Timestamp | null;
    legacyId?: string;
}

export const FREELANCER_PAYMENT_MONTHS = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10', 'm11', 'm12'] as const;
export type FreelancerPaymentMonth = typeof FREELANCER_PAYMENT_MONTHS[number];
export const FREELANCER_PAYMENT_SUMMARY_FIELDS = {
    performanceBonus: 'performanceBonus', reportableAmount: 'reportableAmount', depositDate: 'depositDate', paymentMemo: 'memo',
} as const;
type FreelancerPaymentSummaryField = keyof typeof FREELANCER_PAYMENT_SUMMARY_FIELDS;
export type FreelancerPaymentField = FreelancerPaymentMonth | FreelancerPaymentSummaryField;

export type FreelancerPaymentEdit = {
    row: { id: string; name: string; teamId?: string; teamName?: string; summaryPaymentId?: string | null; isNewFreelancer?: boolean; gridNo?: number }
        & Partial<Record<FreelancerPaymentField | `${FreelancerPaymentMonth}_sourceAmount`, number | string | null>>
        & Partial<Record<`${FreelancerPaymentMonth}_id`, string | null>>;
    originalValues: ReadonlyMap<FreelancerPaymentField, unknown>;
};

export const isFreelancerPaymentField = (field: unknown): field is FreelancerPaymentField => typeof field === 'string'
    && (/^m(0[1-9]|1[0-2])$/.test(field) || Object.prototype.hasOwnProperty.call(FREELANCER_PAYMENT_SUMMARY_FIELDS, field));

export class FreelancerPaymentConflictError extends Error {
    constructor(name: string, field: string) {
        super(`${name}의 ${field} 내역이 다른 화면에서 변경됐습니다. 최신 자료를 다시 조회해 주세요.`);
    }
}
