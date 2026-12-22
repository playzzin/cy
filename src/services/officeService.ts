import { getTeamScopedRows, usesTeamScopedReads } from './teamScopedReadService';
import {
    collection,
    deleteDoc,
    doc,
    documentId,
    type DocumentSnapshot,
    getDocs,
    getDocsFromServer,
    orderBy,
    query,
    runTransaction,
    setDoc,
    type Transaction,
    where
} from 'firebase/firestore';
import { db } from '../config/firebase';
import type { TeamSettlementDocument } from '../types/teamSettlement';
import {
    buildReservePolicyId,
    OfficeSettlementError,
    RESERVE_POLICY_CONFIG_PREFIX,
    TEAM_SETTLEMENT_CONFIG_PREFIX
} from '../utils/officeTeamSettlement';

export type OfficeTransactionCategory =
    // Income
    | 'TEAM_FEE'        // 팀 관리비 (Received from Teams)
    | 'DAILY_WAGE_MARGIN' // 일급제 청구금액과 실지급금 차액
    | 'MANUAL_DEPOSIT'  // 수기 입금
    | 'TEAM_DEBT_COLLECTION' // 팀 미수금 회수
    | 'SALES_GOODS'     // 물품 판매 (Gloves, etc.)
    | 'SITE_PAYBACK'    // 현장 바이백 (Kickback/Commission)
    | 'OTHER_INCOME'    // 기타 수입

    // Expense
    | 'SALARY_STAFF'    // 직원 급여
    | 'OFFICE_EXPENSE_LEDGER' // 사무실 경비내역
    | 'TEAM_SETTLEMENT_PAYOUT' // 팀정산 지급
    | 'OFFICE_RENT'     // 사무실 월세
    | 'UTILITIES'       // 공과금
    | 'RENTAL_FEE'      // 렌트비 (Vehicle/Equipment)
    | 'GENERAL_EXPENSE'; // 일반 지출 (Meals, Supplies)

export interface OfficeTransaction {
    id: string;
    date: string; // YYYY-MM-DD
    type: 'income' | 'expense';
    category: OfficeTransactionCategory;
    subCategory?: string;
    amount: number;
    description: string;

    // Relations
    relatedTeamId?: string;
    relatedSiteId?: string;
    relatedStaffId?: string;
    relatedYearMonth?: string;
    source?: 'manual' | 'team_settlement' | 'daily_advance_workbook' | 'expense_ledger' | 'office_staff_payroll' | 'support_client_site_allocation' | 'progress_claim_allocation';

    // Meta
    createdAt: string;
    updatedAt: string;
}

const COLLECTION_NAME = 'office_transactions';

export type TeamSettlementConfigCheck = { id: string; data: string | undefined };

const assertConfigUnchanged = (snapshot: DocumentSnapshot, expected?: string) => {
    if (snapshot.exists() ? expected === undefined || snapshot.data().data !== expected : expected !== undefined) {
        throw new OfficeSettlementError('정산이나 유보금이 변경됐습니다. 다시 조회해 주세요.');
    }
};

type TeamTransactionEntry = {
    mode: 'payout' | 'collection';
    yearMonth: string;
    teamId: string;
    recorded: number;
    outstanding: number;
    amount: number;
    date: string;
    description: string;
    configChecks: TeamSettlementConfigCheck[];
};

export const stageTeamFee = (transaction: Transaction, settlement: TeamSettlementDocument): void => {
    const amount = settlement.deductions
        .filter(item => item.origin === 'office_expense')
        .reduce((sum, item) => sum + item.amount, 0);
    const id = `SETTLEMENT_FEE_${settlement.teamId}_${settlement.yearMonth.replace('-', '')}`;
    const ref = doc(db, COLLECTION_NAME, id);
    if (!settlement.confirmedAt || amount <= 0) {
        transaction.delete(ref);
        return;
    }
    const fee: OfficeTransaction = {
        id,
        date: `${settlement.yearMonth}-25`,
        type: 'income',
        category: 'TEAM_FEE',
        amount,
        description: `${settlement.yearMonth} ${settlement.teamName || '팀'} 정산 관리비`,
        relatedTeamId: settlement.teamId,
        createdAt: settlement.updatedAt,
        updatedAt: settlement.updatedAt
    };
    transaction.set(ref, fee, { merge: true });
};

export const officeService = {
    /**
     * Add or Update a transaction
     */
    async setTransaction(transaction: OfficeTransaction): Promise<void> {
        const ref = doc(db, COLLECTION_NAME, transaction.id);
        await setDoc(ref, {
            ...transaction,
            updatedAt: new Date().toISOString()
        }, { merge: true });
    },

    /**
     * Delete a transaction
     */
    async deleteTransaction(id: string): Promise<void> {
        const ref = doc(db, COLLECTION_NAME, id);
        await deleteDoc(ref);
    },

    /**
     * Get transactions by month (YYYY-MM)
     */
    async getTransactionsByMonth(yearMonth: string): Promise<OfficeTransaction[]> {
        const start = `${yearMonth}-01`;
        const end = `${yearMonth}-31`;
        return this.getTransactionsByRange(start, end);
    },

    /**
     * Get transactions by date range
     */
    async getTransactionsByRange(startDate: string, endDate: string): Promise<OfficeTransaction[]> {
        const scoped = await getTeamScopedRows<OfficeTransaction>('office_transactions', { startDate, endDate });
        if (scoped !== null) return scoped;
        const q = query(
            collection(db, COLLECTION_NAME),
            where('date', '>=', startDate),
            where('date', '<=', endDate),
            orderBy('date', 'desc')
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => d.data() as OfficeTransaction);
    },

    /**
     * Get all transactions
     */
    async getAllTransactions(): Promise<OfficeTransaction[]> {
        const scoped = await getTeamScopedRows<OfficeTransaction>('office_transactions');
        if (scoped !== null) return scoped;
        const q = query(
            collection(db, COLLECTION_NAME),
            orderBy('date', 'desc')
        );
        const snap = await getDocsFromServer(q);
        return snap.docs.map((d) => d.data() as OfficeTransaction);
    },

    // 월별 문서만 직접 조회해 일반 설정 목록의 1,000건 제한과 무관하게 과거 이월도 포함한다.
    async getTeamSettlementConfigs(yearMonth: string): Promise<TeamSettlementConfigCheck[]> {
        if (await usesTeamScopedReads()) {
            throw new OfficeSettlementError('팀별 제한 조회에서는 전체 정산과 유보금을 검증할 수 없습니다.');
        }
        const read = async (prefix: string) => {
            const snap = await getDocsFromServer(query(
                collection(db, 'system_configs'),
                where(documentId(), '>=', prefix + '0000-'),
                where(documentId(), '<', prefix + yearMonth + '~')
            ));
            return snap.docs.map(row => ({ id: row.id, data: row.data().data as string | undefined }));
        };
        const [settlements, reserves] = await Promise.all([
            read(TEAM_SETTLEMENT_CONFIG_PREFIX), read(RESERVE_POLICY_CONFIG_PREFIX)
        ]);
        return [...settlements, ...reserves];
    },

    async saveTeamReservePolicy(entry: {
        yearMonth: string; teamId: string; reserveTarget: number; expected: string | undefined;
    }): Promise<void> {
        const { yearMonth, teamId, reserveTarget, expected } = entry;
        if (!teamId || !Number.isFinite(reserveTarget) || reserveTarget < 0) {
            throw new OfficeSettlementError('목표 유보금을 다시 확인해 주세요.');
        }
        const id = buildReservePolicyId(entry);
        const ref = doc(db, 'system_configs', id);
        await runTransaction(db, async transaction => {
            const snapshot = await transaction.get(ref);
            assertConfigUnchanged(snapshot, expected);
            if (expected !== undefined && JSON.parse(expected).teamId !== teamId) {
                throw new OfficeSettlementError('다른 팀의 유보금 설정과 키가 겹쳐 저장할 수 없습니다.');
            }
            const updatedAt = new Date().toISOString();
            transaction.set(ref, {
                data: JSON.stringify({ id, yearMonth, teamId, reserveTarget, updatedAt }),
                updatedAt,
                ...(!snapshot.exists() && { createdAt: updatedAt })
            }, { merge: true });
        });
    },

    async recordTeamTransaction(entry: TeamTransactionEntry): Promise<void> {
        const { mode, yearMonth, teamId, recorded, outstanding, amount, date, description } = entry;
        if (!teamId || !date || !Number.isFinite(recorded) || !Number.isFinite(outstanding)
            || !Number.isFinite(amount) || amount <= 0 || amount > outstanding) {
            throw new OfficeSettlementError('등록 금액과 잔액을 다시 확인하세요.');
        }
        const isPayout = mode === 'payout';
        // 지급은 월별로 독립적이다. 미수는 다음 달에도 같은 채권이므로 팀 전체 입금 누계로 선점한다.
        const id = isPayout
            ? `team_payout_${yearMonth}_${encodeURIComponent(teamId)}_${recorded}`
            : `team_debt_collection_${encodeURIComponent(teamId)}_${recorded}`;
        const ref = doc(db, COLLECTION_NAME, id);
        await runTransaction(db, async transaction => {
            const existing = await transaction.get(ref);
            if (existing.exists()) throw new OfficeSettlementError('같은 잔액에서 이미 등록했습니다. 다시 조회해 주세요.');
            const configs = await Promise.all(entry.configChecks.map(check =>
                transaction.get(doc(db, 'system_configs', check.id))
            ));
            configs.forEach((snapshot, index) => assertConfigUnchanged(snapshot, entry.configChecks[index].data));
            const now = new Date().toISOString();
            const row: OfficeTransaction = {
                id, date, description, amount,
                type: isPayout ? 'expense' : 'income',
                category: isPayout ? 'TEAM_SETTLEMENT_PAYOUT' : 'TEAM_DEBT_COLLECTION',
                relatedTeamId: teamId,
                relatedYearMonth: yearMonth,
                source: 'team_settlement',
                createdAt: now,
                updatedAt: now
            };
            transaction.set(ref, row);
        });
    }
};
