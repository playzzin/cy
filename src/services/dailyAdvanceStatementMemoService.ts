import { doc, getDocFromServer, runTransaction, serverTimestamp, type DocumentSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';

export const DAILY_ADVANCE_STATEMENT_MEMO_LIMIT = 3000;

const memoRef = (month: string, teamKey: string) =>
  doc(db, 'daily_advance_statement_memos', month, 'teams', encodeURIComponent(teamKey));

const readMemo = (snapshot: DocumentSnapshot): string => {
  const memo = snapshot.data()?.memo;
  return typeof memo === 'string' ? memo : '';
};

export const dailyAdvanceStatementMemoService = {
  async load(month: string, teamKey: string): Promise<string> {
    return readMemo(await getDocFromServer(memoRef(month, teamKey)));
  },

  async save(month: string, teamKey: string, memo: string, expectedMemo: string): Promise<boolean> {
    const ref = memoRef(month, teamKey);
    return runTransaction(db, async transaction => {
      const currentMemo = readMemo(await transaction.get(ref));
      if (currentMemo === memo) return true;
      if (currentMemo !== expectedMemo) return false;

      transaction.set(ref, { memo, updatedAt: serverTimestamp() });
      return true;
    });
  },
};
