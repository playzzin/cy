import { useEffect, useState } from 'react';
import { dailyAdvanceStatementMemoService, type StatementTeamMemo } from '../services/dailyAdvanceStatementMemoService';

const EMPTY_MEMOS: ReadonlyMap<string, string> = new Map();

type Loaded<T> = { month: string; teamKey: string } & (
  | { status: 'ready'; data: T }
  | { status: 'error' }
);

function useMemoSource<T>(month: string, teamKey: string, load: (month: string, teamKey: string) => Promise<T>) {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setLoaded(null);
    if (!teamKey) return;
    let active = true;
    load(month, teamKey).then(data => {
      if (active) setLoaded({ month, teamKey, status: 'ready', data });
    }).catch(() => {
      if (active) setLoaded({ month, teamKey, status: 'error' });
    });
    return () => { active = false; };
  }, [month, teamKey, load, attempt]);

  return {
    current: loaded?.month === month && loaded.teamKey === teamKey ? loaded : null,
    reload: () => {
      setLoaded(null);
      setAttempt(value => value + 1);
    },
    update: (change: (data: T) => T) => setLoaded(previous => {
      if (previous?.month !== month || previous.teamKey !== teamKey || previous.status !== 'ready') return previous;
      return { ...previous, data: change(previous.data) };
    }),
  };
}

export type StatementTeamMemoState = StatementTeamMemo | { status: 'loading' } | { status: 'error' };

export function useDailyAdvanceStatementMemos(month: string, teamKey: string) {
  // Team memos are managed separately. Only worker memos are included in exports.
  const workers = useMemoSource(month, teamKey, dailyAdvanceStatementMemoService.loadWorkerMemos);
  const team = useMemoSource(month, teamKey, dailyAdvanceStatementMemoService.loadTeamMemo);
  const teamMemo: StatementTeamMemoState = team.current?.status === 'ready'
    ? team.current.data
    : { status: team.current?.status ?? 'loading' };

  return {
    teamMemo,
    reloadTeamMemo: team.reload,
    workerStatus: workers.current?.status ?? 'loading',
    workerMemos: workers.current?.status === 'ready' ? workers.current.data : EMPTY_MEMOS,
    reloadWorkerMemos: workers.reload,
    updateWorkerMemo: (workerId: string, memo: string) => workers.update(data => new Map(data).set(workerId, memo)),
  };
}
