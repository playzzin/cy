import { collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp, type DocumentSnapshot, type Firestore } from 'firebase/firestore';

export const DAILY_ADVANCE_STATEMENT_MEMO_LIMIT = 3000;

export type StatementTeamMemo = { revision?: string } & (
  | { status: 'present'; memo: string }
  | { status: 'missing' | 'empty' | 'invalid' }
);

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

function readTeamMemo(snapshot: DocumentSnapshot): StatementTeamMemo {
  // Worker subcollections can exist without the parent team document.
  if (!snapshot.exists()) return { status: 'missing' };
  const { memo, updatedAt } = snapshot.data();
  if (typeof memo !== 'string') return { status: 'invalid' };
  // The server timestamp also detects a delete and re-entry of identical text.
  const revision = updatedAt?.seconds != null ? `${updatedAt.seconds}:${updatedAt.nanoseconds}` : undefined;
  return memo.trim() ? { status: 'present', memo, revision } : { status: 'empty', revision };
}

function validateTarget(month: string, teamKey: string, expected: StatementTeamMemo) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !teamKey.trim() || teamKey.startsWith('unresolved:')
    || encodeURIComponent(teamKey).length > 512 || expected.status === 'invalid') {
    throw new Error('팀 청구메모의 조회 기준을 확인해 주세요.');
  }
}

// Share the workbook validation and four-argument save contract. An agent approval
// supplies its own atomic writer, so it can never fall through to the live workbook.
export function createTeamMemoWriter<T>(
  write: (month: string, teamKey: string, memo: string, expected: StatementTeamMemo) => Promise<T>,
) {
  return {
    async saveTeamMemo(month: string, teamKey: string, memo: string, expected: StatementTeamMemo): Promise<T> {
      if (!memo.trim() || memo.length > DAILY_ADVANCE_STATEMENT_MEMO_LIMIT) {
        throw new Error('팀 청구메모 내용을 확인해 주세요.');
      }
      validateTarget(month, teamKey, expected);
      return write(month, teamKey, memo, expected);
    },
  };
}

async function writeTeamMemo(month: string, teamKey: string, memo: string, expected: StatementTeamMemo) {
  const { db } = await import('../config/firebase');
  const ref = teamMemoRef(db, month, teamKey);
  return runTransaction(db, async transaction => {
    const current = readTeamMemo(await transaction.get(ref));
    if (current.status !== expected.status || current.revision !== expected.revision) return false;
    if (current.status === 'present' && (expected.status !== 'present' || current.memo !== expected.memo)) return false;

    // Clearing follows the existing rules. Never delete the document or touch workers.
    transaction.set(ref, { memo, updatedAt: serverTimestamp() }, { merge: true });
    return true;
  });
}

export const dailyAdvanceStatementMemoService = {
  async loadTeamMemo(month: string, teamKey: string): Promise<StatementTeamMemo> {
    const { db } = await import('../config/firebase');
    return readTeamMemo(await getDocFromServer(teamMemoRef(db, month, teamKey)));
  },

  ...createTeamMemoWriter(writeTeamMemo),

  async deleteTeamMemo(month: string, teamKey: string, expected: StatementTeamMemo): Promise<boolean> {
    if (expected.status !== 'present') return false;
    validateTarget(month, teamKey, expected);
    return writeTeamMemo(month, teamKey, '', expected);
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
