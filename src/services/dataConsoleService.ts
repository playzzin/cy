import { collection, documentId, getCountFromServer, getDocsFromServer, limit, orderBy, query, startAfter } from 'firebase/firestore';
import { db } from '../config/firebase';
import { getTeamScopedRows } from './teamScopedReadService';

export type DataConsoleCollection = 'workers' | 'teams' | 'sites' | 'companies' | 'daily_reports' | 'daily_report_workers';
export type DataConsoleRow = Record<string, unknown> & { id: string };

const PAGE_SIZE = 200;

export async function getDataConsolePage(collectionId: DataConsoleCollection, cursor?: string) {
    const scopedRows = await getTeamScopedRows<DataConsoleRow>(collectionId);
    if (scopedRows !== null) {
        const rows = scopedRows.filter(row => typeof row.id === 'string' && (!cursor || row.id > cursor));
        rows.sort((left, right) => left.id === right.id ? 0 : left.id < right.id ? -1 : 1);
        const page = rows.slice(0, PAGE_SIZE);
        return { rows: page, nextCursor: rows.length > PAGE_SIZE ? page[PAGE_SIZE - 1].id : null, total: scopedRows.length };
    }

    const collectionRef = collection(db, collectionId);
    const pageQuery = query(collectionRef, orderBy(documentId()), ...(cursor ? [startAfter(cursor)] : []), limit(PAGE_SIZE + 1));
    const [snapshot, countSnapshot] = await Promise.all([
        getDocsFromServer(pageQuery),
        cursor ? undefined : getCountFromServer(collectionRef),
    ]);
    const rows: DataConsoleRow[] = snapshot.docs.slice(0, PAGE_SIZE).map(item => ({ ...item.data(), id: item.id }));
    return {
        rows,
        nextCursor: snapshot.size > PAGE_SIZE ? rows[PAGE_SIZE - 1].id : null,
        total: countSnapshot?.data().count,
    };
}
