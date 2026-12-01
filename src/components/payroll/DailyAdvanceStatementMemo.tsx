import React, { useState } from 'react';
import ResponsiveDetailDialog from '../common/ResponsiveDetailDialog';
import {
  DAILY_ADVANCE_STATEMENT_MEMO_LIMIT,
  dailyAdvanceStatementMemoService,
} from '../../services/dailyAdvanceStatementMemoService';

type MemoStatus = 'ready' | 'saving' | 'reloading' | 'save-error' | 'reload-error' | 'conflict';

type WorkerMemoEditor = {
  month: string;
  teamKey: string;
  workerId: string;
  workerName: string;
  initialMemo: string;
};

type Props = {
  editor: WorkerMemoEditor | null;
  onClose: () => void;
  onMemoChange: (workerId: string, memo: string) => void;
  onSaved: () => void;
};

export default function DailyAdvanceStatementMemo({ editor, onClose, onMemoChange, onSaved }: Props) {
  const [busy, setBusy] = useState(false);

  // Keep the dialog mounted so mobile history changes only when it opens or closes.
  return (
    <ResponsiveDetailDialog
      open={editor !== null}
      title={editor ? `${editor.workerName} 청구메모` : '청구메모'}
      description="이 작업자의 선택한 월과 팀 청구서에 저장합니다."
      onOpenChange={open => { if (!open && !busy) onClose(); }}
    >
      {editor && <WorkerMemoForm
        key={JSON.stringify([editor.month, editor.teamKey, editor.workerId])}
        editor={editor}
        onClose={onClose}
        onMemoChange={onMemoChange}
        onSaved={onSaved}
        setBusy={setBusy}
      />}
    </ResponsiveDetailDialog>
  );
}

function WorkerMemoForm({ editor, onClose, onMemoChange, onSaved, setBusy }: Omit<Props, 'editor'> & {
  editor: WorkerMemoEditor;
  setBusy: (busy: boolean) => void;
}) {
  const { month, teamKey, workerId, initialMemo } = editor;
  const [savedMemo, setSavedMemo] = useState(initialMemo);
  const [memo, setMemo] = useState(initialMemo);
  const [status, setStatus] = useState<MemoStatus>('ready');
  const busy = status === 'saving' || status === 'reloading';
  const needsReload = status === 'conflict' || status === 'reload-error';
  const canSave = !busy && !needsReload && memo !== savedMemo;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setStatus('saving');
    try {
      const saved = await dailyAdvanceStatementMemoService.saveWorkerMemo(month, teamKey, workerId, memo, savedMemo);
      if (!saved) {
        setStatus('conflict');
        return;
      }
      onMemoChange(workerId, memo);
      onSaved();
      onClose();
    } catch {
      setStatus('save-error');
    } finally {
      setBusy(false);
    }
  };

  const reloadMemo = async () => {
    setBusy(true);
    setStatus('reloading');
    try {
      const value = await dailyAdvanceStatementMemoService.loadWorkerMemo(month, teamKey, workerId);
      setSavedMemo(value);
      setMemo(value);
      onMemoChange(workerId, value);
      setStatus('ready');
    } catch {
      setStatus('reload-error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-3">
      <label htmlFor="daily-advance-statement-memo" className="block text-sm font-bold text-slate-800">청구메모</label>
      <textarea
        id="daily-advance-statement-memo"
        value={memo}
        onChange={event => setMemo(event.target.value)}
        readOnly={busy}
        maxLength={DAILY_ADVANCE_STATEMENT_MEMO_LIMIT}
        rows={6}
        className="block min-h-[120px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-800 focus:border-amber-600 focus:outline-none sm:text-sm"
      />
      {needsReload && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-red-700">
          <p role="alert">{status === 'conflict' ? '다른 사용자가 청구메모를 수정했습니다.' : '저장된 청구메모를 불러오지 못했습니다.'}</p>
          <button type="button" onClick={() => void reloadMemo()} className="min-h-[44px] px-2 font-bold underline">
            저장된 메모 불러오기
          </button>
        </div>
      )}
      {status === 'reloading' && <p role="status" className="text-sm">저장된 청구메모를 불러오는 중입니다.</p>}
      {status === 'save-error' && <p role="alert" className="text-sm text-red-700">청구메모를 저장하지 못했습니다. 다시 시도해 주세요.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={busy} onClick={onClose} className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-bold">닫기</button>
        <button type="submit" disabled={!canSave}
          className="min-h-[44px] rounded-lg bg-amber-700 px-3 text-sm font-bold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-slate-400">
          {status === 'saving' ? '저장 중…' : '청구메모 저장'}
        </button>
      </div>
    </form>
  );
}
