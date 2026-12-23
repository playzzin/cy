import React, { useEffect, useRef, useState } from 'react';
import type { WorkbookLedgerEntry } from '../../../services/workbookLedgerService';
import { BulkField, bulkFields, getBulkChanges, validateBulkPatch, WorkbookBulkPatch } from '../../../utils/workbookBulkEdit';
import { formatNumber } from '../WorkbookLedgerModel';
import './WorkbookBulkEditDialog.css';

interface Props {
    selected: WorkbookLedgerEntry[];
    visibleIds: string[];
    onCheck: (rows: WorkbookLedgerEntry[], patch: WorkbookBulkPatch) => Promise<WorkbookLedgerEntry[]>;
    onSave: (rows: WorkbookLedgerEntry[], patch: WorkbookBulkPatch, related: WorkbookLedgerEntry[]) => Promise<void>;
    onClose: () => void;
}

type Input = { text: string; clear?: boolean };
type Draft = Partial<Record<BulkField, Input>>;

const WorkbookBulkEditDialog = ({ selected, visibleIds, onCheck, onSave, onClose }: Props) => {
    const dialog = useRef<HTMLDialogElement>(null);
    const busy = useRef(false);
    const [draft, setDraft] = useState<Draft>({});
    const [includeHidden, setIncludeHidden] = useState(false);
    const [review, setReview] = useState<{
        rows: WorkbookLedgerEntry[];
        patch: WorkbookBulkPatch;
        changes: ReturnType<typeof getBulkChanges>;
        related: WorkbookLedgerEntry[];
    }>();
    const [progress, setProgress] = useState('');
    const [error, setError] = useState('');
    const visible = selected.filter(row => row.id && visibleIds.includes(row.id));
    const hidden = selected.length - visible.length;
    const rows = includeHidden ? selected : visible;
    const update = (key: BulkField, value?: Input) => {
        setDraft(prev => ({ ...prev, [key]: value }));
        setError('');
    };

    useEffect(() => {
        const el = dialog.current;
        el?.showModal?.();
        return () => el?.close?.();
    }, []);

    const submit = async () => {
        if (busy.current || !rows.length) return;
        busy.current = true;
        setError('');
        try {
            if (review) {
                setProgress('저장 중…');
                await onSave(review.rows, review.patch, review.related);
                return;
            }
            const input: WorkbookBulkPatch = {};
            for (const { key, label } of bulkFields) {
                const value = draft[key];
                if (!value) continue;
                const text = value.text.trim();
                if (!text && !value.clear) throw new Error(label + ' 값을 입력해 주세요.');
                if (key === 'appliedYear' || key === 'appliedMonth') input[key] = Number(text);
                else input[key] = value.clear ? '' : text;
            }
            const patch = validateBulkPatch(input);
            const changes = getBulkChanges(rows, patch);
            if (!changes.length) throw new Error('선택한 행이 이미 같은 값입니다. 다른 값을 입력해 주세요.');
            setProgress('연결 및 잔액 확인 중…');
            const related = await onCheck(rows, patch);
            setReview({ rows, patch, changes, related });
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '일괄수정에 실패했습니다. 다시 확인해 주세요.');
            setReview(undefined);
        } finally {
            setProgress('');
            busy.current = false;
        }
    };

    return (
        <dialog className="workbook-bulk" ref={dialog} aria-labelledby="wb-bulk-title"
            onCancel={event => { event.preventDefault(); if (!busy.current) onClose(); }}>
            <header>
                <div>
                    <h2 id="wb-bulk-title">{review ? '변경 내용 확인' : 'DB 일괄수정'}</h2>
                    <p>{review
                        ? `변경 ${review.changes.length}건 · 기존 값 유지 ${rows.length - review.changes.length}건`
                        : '체크한 항목만 바뀝니다. 금액과 입금·지급 연결은 유지됩니다.'}</p>
                </div>
                <button type="button" aria-label="일괄수정 닫기" disabled={!!progress} onClick={onClose}>✕</button>
            </header>
            <div className="wb-bulk-body" key={review ? 'preview' : 'draft'}>
                {review ? (
                    <ol className="wb-bulk-review">
                        {review.changes.map(({ id, before, changes, fields }) => (
                            <li key={id}>
                                <strong>{before.date} · {before.partnerName} · {before.siteName || '현장 미입력'}</strong>
                                <small>{before.transactionType} · {before.totalAmount ? '합계' : '입금·지급'} {formatNumber(before.totalAmount || before.paymentAmount)}원</small>
                                {fields.map(({ key, label }) => (
                                    <div className="wb-bulk-diff" key={key}>
                                        <b>{label}</b><span>{before[key] || '미입력'}</span>
                                        <span aria-hidden="true">→</span><strong>{changes[key] || '비우기'}</strong>
                                    </div>
                                ))}
                            </li>
                        ))}
                    </ol>
                ) : (
                    <fieldset disabled={!!progress}>
                        {hidden > 0 && (
                            <label className="wb-bulk-hidden">
                                <input type="checkbox" checked={includeHidden} onChange={e => setIncludeHidden(e.target.checked)} />
                                현재 화면 밖에서 선택한 {hidden}건도 포함
                            </label>
                        )}
                        <div className="wb-bulk-fields">
                            {bulkFields.map(field => {
                                const { key, label } = field;
                                const current = draft[key];
                                return (
                                    <div key={key} className={current ? 'is-editing' : ''}>
                                        <label>
                                            <input type="checkbox" checked={!!current} aria-label={label + ' 변경'}
                                                onChange={e => update(key, e.target.checked ? { text: '' } : undefined)} />
                                            {label}
                                        </label>
                                        {current && 'clearable' in field && (
                                            <label className="wb-bulk-clear">
                                                <input type="checkbox" checked={!!current.clear} aria-label={label + ' 비우기'}
                                                    onChange={e => update(key, { ...current, clear: e.target.checked })} />비우기
                                            </label>
                                        )}
                                        <input type={'type' in field ? field.type : 'text'}
                                            aria-label={'새 ' + label} placeholder={current?.clear ? '비우기' : '새 ' + label}
                                            list={'list' in field ? field.list : undefined} disabled={!!current?.clear}
                                            value={current?.clear ? '' : current?.text ?? ''}
                                            onChange={e => update(key, { text: e.target.value })} />
                                    </div>
                                );
                            })}
                        </div>
                    </fieldset>
                )}
            </div>
            {error && <p role="alert">{error}</p>}
            <footer>
                <strong>대상 {rows.length}건</strong>
                <button type="button" disabled={!!progress} onClick={() => review ? setReview(undefined) : onClose()}>
                    {review ? '이전' : '취소'}
                </button>
                <button type="button" className="wb-bulk-submit" onClick={submit}
                    disabled={!!progress || !rows.length || !Object.values(draft).some(Boolean)}>
                    {progress || (review ? `${review.changes.length}건 저장` : '변경 내용 확인')}
                </button>
            </footer>
        </dialog>
    );
};

export default WorkbookBulkEditDialog;
