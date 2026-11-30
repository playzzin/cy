import { doc, getDocFromServer, runTransaction, serverTimestamp, type DocumentSnapshot, type Firestore } from 'firebase/firestore';

export const DAILY_ADVANCE_STATEMENT_MEMO_LIMIT = 3000;

const memoRef = (db: Firestore, month: string, teamKey: string) =>
  doc(db, 'daily_advance_statement_memos', month, 'teams', encodeURIComponent(teamKey));

const readMemo = (snapshot: DocumentSnapshot): string => {
  const memo = snapshot.data()?.memo;
  return typeof memo === 'string' ? memo : '';
};

export const dailyAdvanceStatementMemoService = {
  async load(month: string, teamKey: string): Promise<string> {
    const { db } = await import('../config/firebase');
    return readMemo(await getDocFromServer(memoRef(db, month, teamKey)));
  },

  async save(month: string, teamKey: string, memo: string, expectedMemo: string): Promise<boolean> {
    const { db } = await import('../config/firebase');
    const ref = memoRef(db, month, teamKey);
    return runTransaction(db, async transaction => {
      const currentMemo = readMemo(await transaction.get(ref));
      if (currentMemo === memo) return true;
      if (currentMemo !== expectedMemo) return false;

      transaction.set(ref, { memo, updatedAt: serverTimestamp() });
      return true;
    });
  },
};
