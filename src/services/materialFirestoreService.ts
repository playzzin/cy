import { saveScopedMaterialTransactions } from './teamMaterialTransactionService';
import { getTeamScopedRows, invalidateTeamScopedCache } from './teamScopedReadService';
import { db } from '../config/firebase';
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
    Timestamp,
    getCountFromServer
} from 'firebase/firestore';
import { createConverter } from '../utils/firestoreConverter';
import {
    MaterialSchema,
    MaterialZod,
    MaterialInboundSchema,
    MaterialInboundZod,
    MaterialOutboundSchema,
    MaterialOutboundZod,
    MaterialPhotoBatchSchema,
    MaterialPhotoBatchZod
} from '../types/zod/materialSchema';

const MASTER_COLLECTION = 'materials';
const INBOUND_COLLECTION = 'materialInbounds';
const OUTBOUND_COLLECTION = 'materialOutbounds';
const PHOTO_BATCH_COLLECTION = 'materialPhotoBatches';
const MAX_BATCH_WRITES = 450;

/**
 * MaterialFirestoreService
 * Handles normalized storage for materials and transactions.
 */
export const materialFirestoreService = {
    // --- Material Master ---
    getMaterial: async (id: string) => {
        const ref = doc(db, MASTER_COLLECTION, id).withConverter(createConverter(MaterialSchema));
        const snap = await getDoc(ref);
        return snap.exists() ? snap.data() : null;
    },

    getAllMaterials: async (options?: { includeInactive?: boolean }) => {
        const scoped = await getTeamScopedRows<MaterialZod>('materials');
        if (scoped !== null) return scoped.filter(row => options?.includeInactive || row.isActive !== false);
        const ref = collection(db, MASTER_COLLECTION).withConverter(createConverter(MaterialSchema));
        // Note: Firestore does not support 'field does not exist' query combined with '== true'.
        // Fetch all and filter in memory to ensure data with missing 'isActive' field is included.
        const snap = await getDocs(ref);
        const rows = snap.docs.map(d => d.data());
        if (options?.includeInactive) return rows;
        return rows.filter(m => m.isActive !== false); // Only exclude if explicitly false
    },

    saveMaterial: async (id: string, data: MaterialZod) => {
        const ref = doc(db, MASTER_COLLECTION, id).withConverter(createConverter(MaterialSchema));
        await setDoc(ref, data, { merge: true });
        invalidateTeamScopedCache();
    },

    saveMaterialsBatch: async (materials: MaterialZod[], originals?: ReadonlyArray<Partial<MaterialZod> & { id: string }>) => {
        if (materials.length === 0) return;
        // Do not split a logical edit/delete into partially successful commits.
        if (materials.length > MAX_BATCH_WRITES) {
            throw new Error('동일 자재의 중복 데이터가 너무 많아 한 번에 처리할 수 없습니다.');
        }
        if (originals) {
            const original = new Map(originals.map(row => [row.id, row]));
            const refs = materials.map(row => doc(db, MASTER_COLLECTION, row.id).withConverter(createConverter(MaterialSchema)));
            await runTransaction(db, async tx => {
                const latest = await Promise.all(refs.map(ref => tx.get(ref)));
                if (latest.some((snapshot, i) => JSON.stringify(snapshot.data()) !== JSON.stringify(original.get(materials[i].id)))) {
                    throw new Error('저장 직전 자재가 변경됐습니다. 새로 불러와 다시 확인해 주세요.');
                }
                refs.forEach((ref, i) => tx.set(ref, materials[i], { merge: true }));
            });
            invalidateTeamScopedCache();
            return;
        }
        const batch = writeBatch(db);
        materials.forEach(material => {
            const ref = doc(db, MASTER_COLLECTION, material.id).withConverter(createConverter(MaterialSchema));
            batch.set(ref, material, { merge: true });
        });
        await batch.commit();
        invalidateTeamScopedCache();
    },

    // --- Inbound Transactions ---
    getInbound: async (id: string) => {
        const scoped = await getTeamScopedRows<MaterialInboundZod>('materialInbounds');
        if (scoped !== null) return scoped.find(row => row.id === id) || null;
        const ref = doc(db, INBOUND_COLLECTION, id).withConverter(createConverter(MaterialInboundSchema));
        const snap = await getDoc(ref);
        return snap.exists() ? snap.data() : null;
    },

    saveInbound: async (id: string, data: MaterialInboundZod) => {
        if (await saveScopedMaterialTransactions('inbound', [{ ...data, id }])) return;
        const ref = doc(db, INBOUND_COLLECTION, id).withConverter(createConverter(MaterialInboundSchema));
        await setDoc(ref, data, { merge: true });
    },

    saveInboundsBatch: async (transactions: MaterialInboundZod[], photoBatch?: MaterialPhotoBatchZod) => {
        if (transactions.length === 0) return;
        if (await saveScopedMaterialTransactions('inbound', transactions, photoBatch)) return;
        let batch = writeBatch(db);
        let writeCount = 0;
        const commits: Array<Promise<void>> = [];

        const commitCurrentBatch = () => {
            if (writeCount === 0) return;
            commits.push(batch.commit());
            batch = writeBatch(db);
            writeCount = 0;
        };

        if (photoBatch) {
            const photoRef = doc(db, PHOTO_BATCH_COLLECTION, photoBatch.id).withConverter(createConverter(MaterialPhotoBatchSchema));
            batch.set(photoRef, photoBatch, { merge: true });
            writeCount += 1;
        }
        transactions.forEach(t => {
            if (writeCount >= MAX_BATCH_WRITES) {
                commitCurrentBatch();
            }
            const ref = doc(db, INBOUND_COLLECTION, t.id).withConverter(createConverter(MaterialInboundSchema));
            batch.set(ref, t, { merge: true });
            writeCount += 1;
        });
        commitCurrentBatch();
        await Promise.all(commits);
    },

    getInboundsByRange: async (startDate: string, endDate: string, siteId?: string, rentalCompanyId?: string) => {
        const scoped = await getTeamScopedRows<MaterialInboundZod>('materialInbounds');
        if (scoped !== null) return scoped.filter(row => row.transactionDate >= startDate && row.transactionDate <= endDate && (!siteId || row.siteId === siteId) && (!rentalCompanyId || row.rentalCompanyId === rentalCompanyId));
        const ref = collection(db, INBOUND_COLLECTION).withConverter(createConverter(MaterialInboundSchema));
        if (rentalCompanyId) {
            const rentalQuery = query(ref, where('rentalCompanyId', '==', rentalCompanyId));
            const snap = await getDocs(rentalQuery);
            return snap.docs
                .map(d => d.data())
                .filter(row => (
                    row.transactionDate >= startDate &&
                    row.transactionDate <= endDate &&
                    (!siteId || row.siteId === siteId)
                ))
                .sort((left, right) => String(right.transactionDate || '').localeCompare(String(left.transactionDate || '')));
        }
        if (siteId) {
            const siteQuery = query(ref, where('siteId', '==', siteId));
            const snap = await getDocs(siteQuery);
            return snap.docs
                .map(d => d.data())
                .filter(row => row.transactionDate >= startDate && row.transactionDate <= endDate)
                .sort((left, right) => String(right.transactionDate || '').localeCompare(String(left.transactionDate || '')));
        }

        const q = query(ref, where('transactionDate', '>=', startDate), where('transactionDate', '<=', endDate), orderBy('transactionDate', 'desc'));
        const snap = await getDocs(q);
        return snap.docs.map(d => d.data());
    },

    deleteInbound: async (id: string) => {
        await deleteDoc(doc(db, INBOUND_COLLECTION, id));
    },

    // --- Outbound Transactions ---
    getOutbound: async (id: string) => {
        const scoped = await getTeamScopedRows<MaterialOutboundZod>('materialOutbounds');
        if (scoped !== null) return scoped.find(row => row.id === id) || null;
        const ref = doc(db, OUTBOUND_COLLECTION, id).withConverter(createConverter(MaterialOutboundSchema));
        const snap = await getDoc(ref);
        return snap.exists() ? snap.data() : null;
    },

    saveOutbound: async (id: string, data: MaterialOutboundZod) => {
        if (await saveScopedMaterialTransactions('outbound', [{ ...data, id }])) return;
        const ref = doc(db, OUTBOUND_COLLECTION, id).withConverter(createConverter(MaterialOutboundSchema));
        await setDoc(ref, data, { merge: true });
    },

    saveOutboundsBatch: async (transactions: MaterialOutboundZod[], photoBatch?: MaterialPhotoBatchZod) => {
        if (transactions.length === 0) return;
        if (await saveScopedMaterialTransactions('outbound', transactions, photoBatch)) return;
        let batch = writeBatch(db);
        let writeCount = 0;
        const commits: Array<Promise<void>> = [];

        const commitCurrentBatch = () => {
            if (writeCount === 0) return;
            commits.push(batch.commit());
            batch = writeBatch(db);
            writeCount = 0;
        };

        if (photoBatch) {
            const photoRef = doc(db, PHOTO_BATCH_COLLECTION, photoBatch.id).withConverter(createConverter(MaterialPhotoBatchSchema));
            batch.set(photoRef, photoBatch, { merge: true });
            writeCount += 1;
        }
        transactions.forEach(t => {
            if (writeCount >= MAX_BATCH_WRITES) {
                commitCurrentBatch();
            }
            const ref = doc(db, OUTBOUND_COLLECTION, t.id).withConverter(createConverter(MaterialOutboundSchema));
            batch.set(ref, t, { merge: true });
            writeCount += 1;
        });
        commitCurrentBatch();
        await Promise.all(commits);
    },

    getOutboundsByRange: async (startDate: string, endDate: string, siteId?: string, rentalCompanyId?: string) => {
        const scoped = await getTeamScopedRows<MaterialOutboundZod>('materialOutbounds');
        if (scoped !== null) return scoped.filter(row => row.transactionDate >= startDate && row.transactionDate <= endDate && (!siteId || row.siteId === siteId) && (!rentalCompanyId || row.rentalCompanyId === rentalCompanyId));
        const ref = collection(db, OUTBOUND_COLLECTION).withConverter(createConverter(MaterialOutboundSchema));
        if (rentalCompanyId) {
            const rentalQuery = query(ref, where('rentalCompanyId', '==', rentalCompanyId));
            const snap = await getDocs(rentalQuery);
            return snap.docs
                .map(d => d.data())
                .filter(row => (
                    row.transactionDate >= startDate &&
                    row.transactionDate <= endDate &&
                    (!siteId || row.siteId === siteId)
                ))
                .sort((left, right) => String(right.transactionDate || '').localeCompare(String(left.transactionDate || '')));
        }
        if (siteId) {
            const siteQuery = query(ref, where('siteId', '==', siteId));
            const snap = await getDocs(siteQuery);
            return snap.docs
                .map(d => d.data())
                .filter(row => row.transactionDate >= startDate && row.transactionDate <= endDate)
                .sort((left, right) => String(right.transactionDate || '').localeCompare(String(left.transactionDate || '')));
        }

        const q = query(ref, where('transactionDate', '>=', startDate), where('transactionDate', '<=', endDate), orderBy('transactionDate', 'desc'));
        const snap = await getDocs(q);
        return snap.docs.map(d => d.data());
    },

    deleteOutbound: async (id: string) => {
        await deleteDoc(doc(db, OUTBOUND_COLLECTION, id));
    },

    getPhotoBatch: async (id: string) => {
        const scoped = await getTeamScopedRows<MaterialPhotoBatchZod>('materialPhotoBatches');
        if (scoped !== null) return scoped.find(row => row.id === id) || null;
        const ref = doc(db, PHOTO_BATCH_COLLECTION, id).withConverter(createConverter(MaterialPhotoBatchSchema));
        const snap = await getDoc(ref);
        return snap.exists() ? snap.data() : null;
    },

    deletePhotoBatch: async (id: string) => {
        await deleteDoc(doc(db, PHOTO_BATCH_COLLECTION, id));
    },

    countPhotoBatchReferences: async (photoBatchId: string): Promise<number> => {
        const inboundRef = collection(db, INBOUND_COLLECTION);
        const outboundRef = collection(db, OUTBOUND_COLLECTION);
        const [inboundCount, outboundCount] = await Promise.all([
            getCountFromServer(query(inboundRef, where('photoBatchId', '==', photoBatchId))),
            getCountFromServer(query(outboundRef, where('photoBatchId', '==', photoBatchId))),
        ]);

        return inboundCount.data().count + outboundCount.data().count;
    }
};

