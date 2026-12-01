import { collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp, type DocumentSnapshot, type Firestore } from 'firebase/firestore';

export const DAILY_ADVANCE_STATEMENT_MEMO_LIMIT = 3000;

const teamMemoRef = (db: Firestore, month: string, teamKey: string) =>
  doc(db, 'daily_advance_statement_memos', month, 'teams', encodeURIComponent(teamKey));

const workerMemoRefs = (db: Firestore, month: string, teamKey: string) =>
  collection(teamMemoRef(db, month, teamKey), 'workers');

const workerMemoRef = (db: Firestore, month: string, teamKey: string, workerId: string) =>
  doc(workerMemoRefs(db, month, teamKey), encodeURIComponent(workerId));

const readMemo = (snapshot: DocumentSnapshot): string => {
  const memo = snapshot.data()?.memo;
  return typeof memo === 'string' ? memo : '';
};

export const dailyAdvanceStatementMemoService = {
  async loadTeamMemo(month: string, teamKey: string): Promise<string> {
    const { db } = await import('../config/firebase');
    return readMemo(await getDocFromServer(teamMemoRef(db, month, teamKey)));
  },

  async loadWorkerMemos(month: string, teamKey: string): Promise<Map<string, string>> {
    const { db } = await import('../config/firebase');
    const snapshot = await getDocsFromServer(workerMemoRefs(db, month, teamKey));
    const memos = new Map<string, string>();
    snapshot.docs.forEach(entry => {
      try {
        memos.set(decodeURIComponent(entry.id), readMemo(entry));
      } catch (error) {
        if (!(error instanceof URIError)) throw error;
      }
    });
    return memos;
  },

  async loadWorkerMemo(month: string, teamKey: string, workerId: string): Promise<string> {
    const { db } = await import('../config/firebase');
    return readMemo(await getDocFromServer(workerMemoRef(db, month, teamKey, workerId)));
  },

  async saveWorkerMemo(month: string, teamKey: string, workerId: string, memo: string, expectedMemo: string): Promise<boolean> {
    const { db } = await import('../config/firebase');
    const ref = workerMemoRef(db, month, teamKey, workerId);
    return runTransaction(db, async transaction => {
      const currentMemo = readMemo(await transaction.get(ref));
      if (currentMemo === memo) return true;
      if (currentMemo !== expectedMemo) return false;

      transaction.set(ref, { memo, updatedAt: serverTimestamp() });
      return true;
    });
  },
};
