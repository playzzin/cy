import { useEffect, useState } from 'react';
import { dailyAdvanceStatementMemoService } from '../services/dailyAdvanceStatementMemoService';

const EMPTY_MEMOS: ReadonlyMap<string, string> = new Map();

type LoadedMemos = {
  month: string;
  teamKey: string;
  status: 'ready' | 'error';
  workers: ReadonlyMap<string, string>;
  teamMemo: string;
};

export function useDailyAdvanceStatementMemos(month: string, teamKey: string) {
  const [loaded, setLoaded] = useState<LoadedMemos | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    setLoaded(null);
    if (!teamKey) return;
    let active = true;
    Promise.all([
      dailyAdvanceStatementMemoService.loadWorkerMemos(month, teamKey),
      dailyAdvanceStatementMemoService.loadTeamMemo(month, teamKey),
    ]).then(([workers, teamMemo]) => {
      if (active) setLoaded({ month, teamKey, status: 'ready', workers, teamMemo });
    }).catch(() => {
      if (active) setLoaded({ month, teamKey, status: 'error', workers: EMPTY_MEMOS, teamMemo: '' });
    });
    return () => { active = false; };
  }, [month, teamKey, loadAttempt]);

  const current = loaded?.month === month && loaded.teamKey === teamKey ? loaded : null;

  return {
    status: current?.status ?? 'loading',
    workerMemos: current?.workers ?? EMPTY_MEMOS,
    teamMemo: current?.teamMemo ?? '',
    reload: () => {
      setLoaded(null);
      setLoadAttempt(attempt => attempt + 1);
    },
    updateWorkerMemo: (workerId: string, memo: string) => setLoaded(previous => {
      if (previous?.month !== month || previous.teamKey !== teamKey || previous.status !== 'ready') return previous;
      const workers = new Map(previous.workers);
      workers.set(workerId, memo);
      return { ...previous, workers };
    }),
  };
}
