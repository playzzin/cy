import React, { useEffect, useState } from 'react';
import {
  DAILY_ADVANCE_STATEMENT_MEMO_LIMIT,
  dailyAdvanceStatementMemoService,
} from '../../services/dailyAdvanceStatementMemoService';
import { isDevPreviewFrame } from '../../utils/devPreviewRuntime';

type MemoStatus = 'loading' | 'load-error' | 'ready' | 'saving' | 'saved' | 'save-error' | 'conflict';

const memoErrors: Partial<Record<MemoStatus, string>> = {
  'load-error': '청구메모를 불러오지 못했습니다.',
  'save-error': '청구메모를 저장하지 못했습니다. 다시 시도해 주세요.',
  conflict: '다른 사용자가 청구메모를 수정했습니다. 저장된 메모를 다시 불러올 수 있습니다.',
};

export default function DailyAdvanceStatementMemo({ month, teamKey }: { month: string; teamKey: string }) {
  const [savedMemo, setSavedMemo] = useState('');
  const [memo, setMemo] = useState('');
  const [status, setStatus] = useState<MemoStatus>('loading');
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    dailyAdvanceStatementMemoService.load(month, teamKey).then(value => {
      if (!active) return;
      setSavedMemo(value);
      setMemo(value);
      setStatus('ready');
    }).catch(() => {
      if (active) setStatus('load-error');
    });
    return () => { active = false; };
  }, [month, teamKey, loadAttempt]);

  const reloadMemo = () => {
    setStatus('loading');
    setLoadAttempt(attempt => attempt + 1);
  };

  const readOnly = isDevPreviewFrame || status === 'loading' || status === 'load-error' || status === 'saving';
  const canSave = !readOnly && status !== 'conflict' && memo !== savedMemo;

  const save = async () => {
    if (!canSave) return;
    setStatus('saving');
    try {
      if (await dailyAdvanceStatementMemoService.save(month, teamKey, memo, savedMemo)) {
        setSavedMemo(memo);
        setStatus('saved');
      } else {
        setStatus('conflict');
      }
    } catch {
      setStatus('save-error');
    }
  };

  const errorMessage = memoErrors[status];

  return (
    <section className="mt-4 overflow-hidden rounded-xl border border-amber-200 bg-amber-50/50 shadow-sm" aria-label="팀·월별 청구메모">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 px-4 py-3">
        <label htmlFor="daily-advance-statement-memo" className="text-sm font-bold text-slate-800">청구메모</label>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-600" role="status">
            {status === 'loading' ? '청구메모 불러오는 중' : status === 'saved' ? '청구메모를 저장했습니다.' : '팀·월별로 저장'}
          </span>
          {!isDevPreviewFrame && <button type="button" onClick={save} disabled={!canSave}
            className="min-h-[44px] rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-slate-300 sm:min-h-0">
            {status === 'saving' ? '저장 중…' : '청구메모 저장'}
          </button>}
        </div>
      </div>
      <textarea id="daily-advance-statement-memo" value={memo} readOnly={readOnly}
        onChange={event => {
          setMemo(event.target.value);
          if (status === 'saved' || status === 'save-error') setStatus('ready');
        }}
        maxLength={DAILY_ADVANCE_STATEMENT_MEMO_LIMIT} rows={6}
        placeholder="청구하면서 확인할 내용이나 전달사항을 적어 주세요."
        className="block w-full resize-y border-0 bg-transparent px-4 py-3 text-sm text-slate-700 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-amber-400" />
      {errorMessage && <div className="flex flex-wrap items-center gap-2 border-t border-amber-200 px-4 py-2 text-sm text-red-700">
        <p role="alert">{errorMessage}</p>
        {(status === 'load-error' || status === 'conflict') && <button type="button" onClick={reloadMemo}
          className="rounded px-2 py-1 font-bold underline underline-offset-2">저장된 메모 불러오기</button>}
      </div>}
    </section>
  );
}
