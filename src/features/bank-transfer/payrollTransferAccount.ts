import { getKBValidationErrorLabel, validateKBTransferRow } from '../../pages/payroll/utils/kbTransferExport';
import { resolvePayrollBankCode } from '../../pages/payroll/utils/payrollBankCode';
import type { TransferBankAccount, TransferCandidate, TransferRow } from './types';

export const isWorkerTransfer = (row: TransferCandidate) =>
    row.category === 'worker' && (row.source === 'payroll' || row.source === 'account');

export const sameTransferAccount = (row: TransferBankAccount, other: TransferBankAccount) =>
    row.bankCode.trim() === other.bankCode.trim()
    && row.accountNumber.replace(/[ -]/g, '') === other.accountNumber.replace(/[ -]/g, '')
    && row.accountHolder.trim() === other.accountHolder.trim();

export function toTransferBankAccount(account: Omit<TransferBankAccount, 'bankCode'> & { bankCode?: string }): TransferBankAccount {
    const { bankName, accountNumber, accountHolder } = account;
    return { bankName, bankCode: resolvePayrollBankCode(bankName, account.bankCode), accountNumber, accountHolder };
}

export function isTransferBankAccount(value: unknown): value is TransferBankAccount {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const fields = value as Record<string, unknown>;
    return ['bankName', 'bankCode', 'accountNumber', 'accountHolder'].every(key => typeof fields[key] === 'string' && fields[key].length <= 2000);
}

export function updatePayrollTransferAccount(row: TransferRow, account: Partial<TransferBankAccount>, usesPrimaryAccount = false): TransferRow {
    const validationLabels = validateKBTransferRow(row).filter(error => error !== 'amount').map(getKBValidationErrorLabel);
    const previousAccountWarning = validationLabels.length ? `${validationLabels.join(', ')} 확인 필요` : '';
    const warning = row.warning?.split(' · ').filter(item => item !== previousAccountWarning).join(' · ');
    return {
        ...row,
        ...account,
        usesPrimaryAccount,
        detail: row.detail.replace(/ · 대표계좌 적용$/, ''),
        warning: warning || undefined,
    };
}

/** A saved transfer may already have been edited. Never infer its personal account from the displayed payee. */
export function personalTransferAccount(row: TransferRow, directory: ReadonlyMap<string, TransferCandidate>) {
    if (!isWorkerTransfer(row)) return undefined;
    if (row.payrollPersonalAccount) return row.payrollPersonalAccount;
    const registered = row.source === 'account' && directory.get(row.id);
    if (registered && registered.sourceId === row.sourceId && registered.source === 'account' && registered.category === 'worker') {
        return toTransferBankAccount(registered);
    }
    return undefined;
}

export function switchWorkerAccount(row: TransferRow, personal: TransferBankAccount | undefined, primary?: TransferBankAccount): TransferRow {
    if (!isWorkerTransfer(row) || !personal) return row;
    return {
        ...updatePayrollTransferAccount(row, toTransferBankAccount(primary ?? personal), !!primary),
        payrollPersonalAccount: personal,
    };
}

export function workerAccountState(row: TransferRow, personal: TransferBankAccount | undefined, primary: TransferBankAccount | null) {
    if (row.usesPrimaryAccount) return primary && sameTransferAccount(row, primary) ? 'primary' : 'previous';
    return personal && sameTransferAccount(row, personal) ? 'personal' : 'custom';
}
