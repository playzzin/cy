import {
    collection,
    doc,
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    orderBy,
    writeBatch,
    runTransaction,
    type DocumentReference,
    serverTimestamp,
    Timestamp as FirestoreTimestamp
} from 'firebase/firestore';
import { db } from '../config/firebase';
import {
    FREELANCER_PAYMENT_MONTHS, FREELANCER_PAYMENT_SUMMARY_FIELDS, FreelancerPaymentConflictError,
    type Freelancer, type FreelancerPayment, type FreelancerPaymentEdit,
} from '../types/freelancer';
import { FreelancerSchema, FreelancerPaymentSchema } from '../types/zod/freelancerSchema';
import {
    listFreelancers,
    listFreelancerPayments
} from './firestoreCrudCompat';
const FREELANCERS_COLLECTION = 'freelancers';
const PAYMENTS_COLLECTION = 'freelancerPayments';

const reportingPaymentRef = (workerId: string, teamId: string, year: number, month: number) =>
    doc(db, PAYMENTS_COLLECTION, ['report', year, month, teamId, workerId].map(part => encodeURIComponent(part)).join(':'));

const numericValue = (value: unknown) => {
    const numeric = Number(String(value ?? 0).replace(/,/g, ''));
    return Number.isFinite(numeric) ? numeric : 0;
};
const paymentSummaryValue = (field: keyof typeof FREELANCER_PAYMENT_SUMMARY_FIELDS, value: unknown) => {
    if (field === 'paymentMemo') return String(value ?? '');
    if (field === 'depositDate') return value ? String(value) : null;
    return numericValue(value);
};

export const freelancerFirestoreService = {
    // --- Freelancers ---

    async getFreelancers(): Promise<Freelancer[]> {
        const q = query(collection(db, FREELANCERS_COLLECTION), orderBy('name', 'asc'));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Freelancer));
    },

    async getFreelancer(id: string): Promise<Freelancer | null> {
        const docRef = doc(db, FREELANCERS_COLLECTION, id);
        const docSnap = await getDoc(docRef);
        return docSnap.exists() ? ({ id: docSnap.id, ...docSnap.data() } as Freelancer) : null;
    },

    async createFreelancer(data: Omit<Freelancer, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
        const validatedData = FreelancerSchema.parse(data);
        const docRef = doc(collection(db, FREELANCERS_COLLECTION));
        await setDoc(docRef, {
            ...validatedData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
        return docRef.id;
    },

    async updateFreelancer(id: string, data: Partial<Freelancer>): Promise<void> {
        const docRef = doc(db, FREELANCERS_COLLECTION, id);
        await updateDoc(docRef, {
            ...data,
            updatedAt: serverTimestamp(),
        });
    },

    async deleteFreelancer(id: string): Promise<void> {
        // ?꾨━?쒖꽌 ??젣 ??愿???댁뿭????젣?좎? ?щ????뺤콉???곕씪 寃곗젙 (?ш린???꾨━?쒖꽌留??곗꽑 ??젣)
        await deleteDoc(doc(db, FREELANCERS_COLLECTION, id));
    },

    // --- Payments ---

    async getPayments(freelancerId?: string, year?: number, month?: number): Promise<FreelancerPayment[]> {
        let q = query(collection(db, PAYMENTS_COLLECTION));

        if (freelancerId) {
            q = query(q, where('freelancerId', '==', freelancerId));
        }
        if (year) {
            q = query(q, where('year', '==', year));
        }
        if (month) {
            q = query(q, where('month', '==', month));
        }

        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as FreelancerPayment));
    },

    async createPayment(data: Omit<FreelancerPayment, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
        const validatedData = FreelancerPaymentSchema.parse(data);
        const docRef = doc(collection(db, PAYMENTS_COLLECTION));
        await setDoc(docRef, {
            ...validatedData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
        return docRef.id;
    },

    async updatePayment(id: string, data: Partial<FreelancerPayment>): Promise<void> {
        const docRef = doc(db, PAYMENTS_COLLECTION, id);
        await updateDoc(docRef, {
            ...data,
            updatedAt: serverTimestamp(),
        });
    },

    async deletePayment(id: string): Promise<void> {
        await deleteDoc(doc(db, PAYMENTS_COLLECTION, id));
    },

    // --- Batch Operations (Highly important for cost optimization) ---

    async saveYearlyPaymentsBatch(year: number, edits: FreelancerPaymentEdit[]) {
        const changes = edits.map(({ row, originalValues }) => {
            const teamId = row.teamId || '';
            if (row.isNewFreelancer && !teamId) throw new Error('신규 프리랜서의 소속 팀을 선택해 주세요.');
            const registration = row.isNewFreelancer ? FreelancerSchema.parse({
                name: row.name.trim(), teamId, teamName: row.teamName || '', gridNo: row.gridNo,
            }) : undefined;
            const registrationRef = registration && doc(db, FREELANCERS_COLLECTION, row.id);
            const months = FREELANCER_PAYMENT_MONTHS.flatMap(key => {
                const amount = numericValue(row[key]);
                const original = numericValue(originalValues.get(key));
                if (!originalValues.has(key) || original === amount) return [];
                const month = Number(key.slice(1));
                const ref = reportingPaymentRef(row.id, teamId, year, month);
                const paymentId = row[`${key}_id`];
                const legacy = paymentId && paymentId !== ref.id ? doc(db, PAYMENTS_COLLECTION, paymentId) : undefined;
                return [{ month, ref, legacy, amount, original, sourceAmount: numericValue(row[`${key}_sourceAmount`]) }];
            });
            const summary = (Object.keys(FREELANCER_PAYMENT_SUMMARY_FIELDS) as Array<keyof typeof FREELANCER_PAYMENT_SUMMARY_FIELDS>)
                .flatMap(field => {
                    const value = paymentSummaryValue(field, row[field]);
                    const original = paymentSummaryValue(field, originalValues.get(field));
                    return originalValues.has(field) && value !== original ? [{ field, value, original }] : [];
                });
            const summaryPaymentId = row.summaryPaymentId || row.m12_id;
            const summaryRef = summary.length ? (summaryPaymentId
                ? doc(db, PAYMENTS_COLLECTION, summaryPaymentId)
                : reportingPaymentRef(row.id, teamId, year, 12)) : undefined;
            return { row, teamId, months, summary, summaryRef, registration, registrationRef };
        });

        const refs = new Map<string, DocumentReference>();
        for (const { months, summaryRef, registrationRef } of changes) {
            for (const { ref, legacy } of months) {
                refs.set(ref.path, ref);
                if (legacy) refs.set(legacy.path, legacy);
            }
            if (summaryRef) refs.set(summaryRef.path, summaryRef);
            if (registrationRef) refs.set(registrationRef.path, registrationRef);
        }
        if (!refs.size) return;

        await runTransaction(db, async transaction => {
            const snapshots = new Map(await Promise.all(Array.from(refs, async ([path, ref]) =>
                [path, await transaction.get(ref)] as const)));
            const updates = new Map<string, { ref: DocumentReference; data: Record<string, unknown> }>();
            for (const { row, teamId, months, summary, summaryRef, registration, registrationRef } of changes) {
                if (registration && registrationRef) {
                    const existing = snapshots.get(registrationRef.path)?.data();
                    if (existing && (existing.name !== registration.name || existing.teamId !== teamId)) {
                        throw new FreelancerPaymentConflictError(row.name, '신규 등록');
                    }
                    if (!existing) {
                        const { gridNo, ...profile } = registration;
                        updates.set(registrationRef.path, { ref: registrationRef, data: {
                            ...profile, ...(gridNo !== undefined && { gridNo }),
                            createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
                        } });
                    }
                }
                const write = (ref: DocumentReference, month: number, patch: Record<string, unknown>) => {
                    const previous = updates.get(ref.path)?.data;
                    const isNew = !snapshots.get(ref.path)?.exists();
                    updates.set(ref.path, { ref, data: {
                        ...(!previous && isNew && {
                            freelancerId: row.id, year, month, amount: 0, isManualTaxOverride: false, createdAt: serverTimestamp()
                        }),
                        ...previous, teamId, teamName: row.teamName || '', ...patch, updatedAt: serverTimestamp(),
                    } });
                };

                for (const { month, ref, legacy, amount, original, sourceAmount } of months) {
                    const legacySnapshot = legacy && snapshots.get(legacy.path);
                    const overrides = [snapshots.get(ref.path), legacySnapshot]
                        .filter(snapshot => snapshot?.data()?.isManualTaxOverride === true);
                    const override = overrides[0];
                    const current = override ? numericValue(override.data()?.amount) : sourceAmount;
                    if (overrides.length > 1 || (current !== original && current !== amount)) {
                        throw new FreelancerPaymentConflictError(row.name, `${month}월 신고 금액`);
                    }
                    if (current === amount) continue;
                    const paymentRef = override?.ref ?? (legacySnapshot?.exists() ? legacySnapshot.ref : ref);
                    write(paymentRef, month, { amount, isManualTaxOverride: amount !== sourceAmount, hasManualTaxOverrideHistory: true });
                }

                if (summaryRef) {
                    const stored = snapshots.get(summaryRef.path)?.data();
                    const patch: Record<string, unknown> = {};
                    for (const { field, value, original } of summary) {
                        const key = FREELANCER_PAYMENT_SUMMARY_FIELDS[field];
                        const current = paymentSummaryValue(field, stored?.[key]);
                        if (current !== original && current !== value) {
                            throw new FreelancerPaymentConflictError(row.name, '연간 신고');
                        }
                        if (current !== value) patch[key] = value;
                    }
                    if (Object.keys(patch).length) write(summaryRef, 12, patch);
                }
            }
            for (const { ref, data } of updates.values()) transaction.set(ref, data, { merge: true });
        });
    },

    // --- Migration Logic ---

    async migrateLegacyData() {
        console.log('Starting Freelancer migration from legacy dataset...');

        // 1. Fetch from legacy dataset
        const freelancersRes = await listFreelancers();
        const dcFreelancers = (freelancersRes as any).data?.freelancers ?? [];

        const paymentsRes = await listFreelancerPayments();
        const dcPayments = (paymentsRes as any).data?.freelancerPayments ?? [];

        console.log(`Found ${dcFreelancers.length} freelancers and ${dcPayments.length} payments in legacy dataset.`);

        const batch = writeBatch(db);
        const uuidToFsIdMap = new Map<string, string>();

        // 2. Migrate Freelancers
        for (const df of dcFreelancers) {
            const fsRef = doc(collection(db, FREELANCERS_COLLECTION));
            const data = {
                name: df.name,
                teamId: df.team?.id || df.teamId || null,
                teamName: df.team?.name || df.teamName || null,
                residentNumber: df.residentNumber || null,
                phone: df.phone || null,
                bankName: df.bankName || null,
                accountNumber: df.accountNumber || null,
                status: df.status || 'active',
                memo: df.memo || null,
                unitPrice: Number(df.unitPrice || 0),
                legacyId: df.id, // Store original UUID
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
            };
            batch.set(fsRef, data);
            uuidToFsIdMap.set(df.id, fsRef.id);
        }

        // 3. Migrate Payments
        for (const dp of dcPayments) {
            const fsFreelancerId = uuidToFsIdMap.get(dp.freelancerId);
            if (!fsFreelancerId) {
                console.warn(`Skipping payment ${dp.id}: Freelancer ${dp.freelancerId} not found.`);
                continue;
            }

            const fsRef = doc(collection(db, PAYMENTS_COLLECTION));
            const data = {
                freelancerId: fsFreelancerId,
                year: dp.year,
                month: dp.month,
                dailyRate: dp.dailyRate || null,
                manDays: dp.manDays || null,
                amount: dp.amount || null,
                performanceBonus: dp.performanceBonus || null,
                reportingBalance: dp.reportingBalance || null,
                reportableAmount: dp.reportableAmount || null,
                depositDate: dp.depositDate || null,
                memo: dp.memo || null,
                legacyId: dp.id,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
            };
            batch.set(fsRef, data);
        }

        await batch.commit();
        console.log('Freelancer migration completed successfully.');
        return { freelancerCount: dcFreelancers.length, paymentCount: dcPayments.length };
    }
};


