import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import type { FirestoreError } from 'firebase/firestore';
import { db } from '../config/firebase';
import { primaryAccountSource, PrimaryAccountScope } from './primaryAccountPages';

export { PRIMARY_ACCOUNT_PAGES } from './primaryAccountPages';
export type { PrimaryAccountPage, PrimaryAccountScope } from './primaryAccountPages';

const SETTINGS_COLLECTION = 'settings';
const PRIMARY_ACCOUNT_DOCUMENT_ID = 'primary_account';

const documentId = (scope: PrimaryAccountScope): string => {
    if (scope === 'common') return PRIMARY_ACCOUNT_DOCUMENT_ID;
    const page = primaryAccountSource(scope);
    if (!page) throw new Error('지원하지 않는 대표계좌 페이지입니다.');
    return `${PRIMARY_ACCOUNT_DOCUMENT_ID}_${page.id}`;
};

export type PrimaryAccountSourceType = 'worker' | 'team' | 'company' | 'custom';

export interface PrimaryAccountSetting {
    sourceType: PrimaryAccountSourceType;
    sourceId: string;
    sourceName: string;
    bankName: string;
    accountHolder: string;
    accountNumber: string;
}

const cleanText = (value: unknown): string => String(value ?? '').trim();

const normalizePrimaryAccount = (value: unknown): PrimaryAccountSetting | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

    const raw = value as Record<string, unknown>;
    const sourceType = cleanText(raw.sourceType);
    if (!['worker', 'team', 'company', 'custom'].includes(sourceType)) return null;

    const accountNumber = cleanText(raw.accountNumber);
    if (!accountNumber) return null;

    return {
        sourceType: sourceType as PrimaryAccountSourceType,
        sourceId: cleanText(raw.sourceId),
        sourceName: cleanText(raw.sourceName),
        bankName: cleanText(raw.bankName),
        accountHolder: cleanText(raw.accountHolder),
        accountNumber,
    };
};

export const primaryAccountService = {
    subscribe(onChange: (account: PrimaryAccountSetting | null) => void, onError: (error: FirestoreError) => void, scope: PrimaryAccountScope = 'common') {
        return onSnapshot(doc(db, SETTINGS_COLLECTION, documentId(scope)), snapshot => {
            onChange(snapshot.exists() ? normalizePrimaryAccount(snapshot.data()) : null);
        }, onError);
    },

    async getPrimaryAccount(scope: PrimaryAccountScope = 'common'): Promise<PrimaryAccountSetting | null> {
        const snapshot = await getDoc(doc(db, SETTINGS_COLLECTION, documentId(scope)));
        return snapshot.exists() ? normalizePrimaryAccount(snapshot.data()) : null;
    },

    async setPrimaryAccount(account: PrimaryAccountSetting, scope: PrimaryAccountScope = 'common'): Promise<void> {
        if (scope !== 'common' && primaryAccountSource(scope)?.id !== scope) {
            throw new Error('대표계좌는 연결된 원본 페이지에서 변경해 주세요.');
        }
        const normalized = normalizePrimaryAccount(account);
        if (!normalized) {
            throw new Error('대표계좌로 설정하려면 계좌번호가 필요합니다.');
        }

        if (scope !== 'common' && (!normalized.bankName || !normalized.accountHolder)) {
            throw new Error('은행과 예금주를 입력해 주세요.');
        }
        await setDoc(doc(db, SETTINGS_COLLECTION, documentId(scope)), {
            ...normalized,
            updatedAt: serverTimestamp(),
        });
    },
};
