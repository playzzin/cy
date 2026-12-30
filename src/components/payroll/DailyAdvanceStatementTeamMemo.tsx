import React, { useEffect, useRef, useState } from 'react';
import type { StatementTeamMemoState } from '../../hooks/useDailyAdvanceStatementMemos';
import { DAILY_ADVANCE_STATEMENT_MEMO_LIMIT, dailyAdvanceStatementMemoService } from '../../services/dailyAdvanceStatementMemoService';
import { isDevPreviewFrame } from '../../utils/devPreviewRuntime';
import { toast } from '../../utils/swal';
import ResponsiveDetailDialog from '../common/ResponsiveDetailDialog';

type Props = {
  month: string;
  teamKey: string;
  teamName: string;
  linked: boolean;
  result: StatementTeamMemoState;
  onReload: () => void;
};

const messages = {
  loading: '팀 메모를 불러오는 중입니다.',
  missing: '이달 청구서의 팀 정보로는 팀 메모 문서를 찾지 못했습니다.',
  empty: '팀 메모 문서는 있지만 내용이 비어 있습니다.',
  invalid: '저장된 팀 메모의 형식을 확인할 수 없습니다.',
  error: '팀 메모를 불러오지 못했습니다. 다시 불러와 주세요.',
};

const button = 'min-h-[44px] rounded-lg px-3 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50';
const primary = `${button} bg-amber-700 text-white hover:bg-amber-800`;
type Action = 'write' | 'delete';
type SaveStatus = 'ready' | 'saving' | 'conflict' | 'error' | 'denied';

export default function DailyAdvanceStatementTeamMemo({ month, teamKey, teamName, linked, result, onReload }: Props) {
  const [action, setAction] = useState<Action | null>(null);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<SaveStatus>('ready');
  const [expanded, setExpanded] = useState(false);
  const [review, setReview] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const warning = result.status === 'error' || result.status === 'invalid';
  const present = result.status === 'present';
  const canEdit = linked && !isDevPreviewFrame && !warning && result.status !== 'loading';
  const saving = status === 'saving';
  const deleting = action === 'delete';
  const verb = deleting ? '삭제' : present ? '수정' : '등록';
  const canSubmit = canEdit && !saving && status !== 'conflict' && status !== 'denied' && (deleting
    ? present
    : Boolean(draft.trim()) && draft.length <= DAILY_ADVANCE_STATEMENT_MEMO_LIMIT && (!present || result.memo !== draft));

  const open = (next: Action) => {
    setDraft(present ? result.memo : '');
    setStatus('ready');
    setReview(false);
    setAction(next);
  };

  const reloadAfterConflict = () => {
    // Deleting a changed memo requires a new confirmation of the latest text.
    if (deleting) setAction(null);
    else setReview(true);
    setStatus('ready');
    onReload();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!action || !canSubmit) return;
    setStatus('saving');
    try {
      const saved = deleting
        ? await dailyAdvanceStatementMemoService.deleteTeamMemo(month, teamKey, result)
        : await dailyAdvanceStatementMemoService.saveTeamMemo(month, teamKey, draft, result);
      if (!mounted.current) return;
      if (!saved) {
        setStatus('conflict');
        return;
      }
    } catch (error) {
      if (mounted.current) setStatus((error as { code?: string })?.code === 'permission-denied' ? 'denied' : 'error');
      return;
    }
    setStatus('ready');
    setAction(null);
    setExpanded(!deleting);
    onReload();
    toast.success(`팀 청구메모를 ${verb}했습니다.`);
  };

  return (
    <section
      aria-label="기존 팀 청구메모"
      data-team-memo-status={result.status}
      data-html2canvas-ignore="true"
      className="flex flex-wrap items-start gap-x-4 gap-y-2 rounded-lg border border-[#d7cfb5] bg-white px-4 py-3 text-sm text-slate-700 print:hidden"
    >
      <div className="min-w-0 flex-1 basis-64">
        <div className="mb-1 text-xs text-slate-600 [overflow-wrap:anywhere]">{month} · {teamName}</div>
        {present ? (
          <details open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
            <summary className="cursor-pointer font-bold">기존 팀 청구메모</summary>
            <p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{result.memo}</p>
          </details>
        ) : (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <strong>기존 팀 청구메모</strong>
            <span role={warning ? 'alert' : 'status'} className={warning ? 'text-red-700' : ''}>
              {messages[result.status]}
            </span>
          </div>
        )}
        {!linked && <p className="mt-1 text-xs text-amber-800">등록된 팀과 연결되지 않아 현재 청구서의 팀 정보로만 조회했습니다. 팀 연결을 확인한 후 편집해 주세요.</p>}
        {linked && !warning && result.status !== 'loading' && (
          <p className="mt-1 text-xs text-slate-600">팀 메모는 선택한 월에만 저장되며 작업자별 메모와 별도로 관리됩니다.</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="min-h-[44px] px-1 text-xs font-bold underline disabled:text-slate-400"
          disabled={result.status === 'loading' || !!action} onClick={onReload}>팀 메모 다시 불러오기</button>
        {canEdit && <button type="button" className={primary} onClick={() => open('write')}>
          {present ? '팀 메모 수정' : '팀 메모 등록'}
        </button>}
        {canEdit && present && <button type="button" className={`${button} border border-red-200 text-red-700 hover:bg-red-50`}
          onClick={() => open('delete')}>팀 메모 삭제</button>}
      </div>

      <ResponsiveDetailDialog
        open={!!action}
        title={`팀 메모 ${verb}`}
        description={`${month} · ${teamName} 청구서`}
        onOpenChange={value => { if (!value && !saving) setAction(null); }}
      >
        <form className="space-y-3" onSubmit={submit}>
          {deleting ? (
            <>
              <p className="text-sm font-bold text-slate-800">아래 팀 메모를 삭제하시겠습니까? 작업자별 메모와 다른 달의 메모는 유지됩니다.</p>
              <p className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm [overflow-wrap:anywhere]">{draft}</p>
            </>
          ) : (
            <>
              {review && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <strong>최신 저장 내용</strong>
                <p className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{present ? result.memo : messages[result.status]}</p>
                {canEdit && <p className="mt-2">아래에 작성 중인 내용을 유지했습니다. 비교한 뒤 저장해 주세요.</p>}
              </div>}
              <div className="flex items-center justify-between">
                <label htmlFor="statement-team-memo" className="text-sm font-bold text-slate-800">팀 청구메모</label>
                <span className="text-xs tabular-nums text-slate-500">{draft.length} / {DAILY_ADVANCE_STATEMENT_MEMO_LIMIT}</span>
              </div>
              <textarea
                id="statement-team-memo"
                rows={6}
                maxLength={DAILY_ADVANCE_STATEMENT_MEMO_LIMIT}
                readOnly={saving}
                value={draft}
                onChange={event => setDraft(event.target.value)}
                placeholder="이달의 팀 청구 내용을 입력하세요."
                className="block min-h-[120px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-800 focus:border-amber-600 focus:outline-none sm:text-sm"
              />
              {present && !draft.trim() && <p className="text-sm text-slate-600">메모를 지우려면 취소 후 ‘팀 메모 삭제’를 선택해 주세요.</p>}
            </>
          )}
          {status === 'conflict' && <p role="alert" className="text-sm text-red-700">다른 사용자가 팀 메모를 변경했습니다. 최신 내용을 확인해 주세요.</p>}
          {status === 'denied' && <p role="alert" className="text-sm text-red-700">팀 메모를 변경할 권한이 없습니다.</p>}
          {status === 'error' && <p role="alert" className="text-sm text-red-700">팀 메모를 {verb}하지 못했습니다. 다시 시도해 주세요.</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {(status === 'conflict' || (review && warning)) && <button type="button" className={`${button} underline`}
              onClick={reloadAfterConflict}>최신 팀 메모 불러오기</button>}
            <button type="button" disabled={saving} className={`${button} border border-slate-300`} onClick={() => setAction(null)}>취소</button>
            <button type="submit" disabled={!canSubmit} className={deleting ? `${button} bg-red-700 text-white hover:bg-red-800` : primary}>
              {saving ? '처리 중…' : deleting ? '삭제 확인' : '팀 메모 저장'}
            </button>
          </div>
        </form>
      </ResponsiveDetailDialog>
    </section>
  );
}
