import React from 'react';
import { applyMemoRule } from './transferModel';
import type { TransferDraft, TransferRow } from './types';

type PresetProps = { rule: string; onChange: (rule: string) => void; disabled?: boolean };

const monthRules = Array.from({ length: 12 }, (_, i) => `{이름} ${i + 1}월`);

export function MemoPresets({ rule, onChange, disabled }: PresetProps) {
    return <div className="bt-memo-presets" role="group" aria-label="보내는 통장 메모 예시">
        <button type="button" disabled={disabled} aria-pressed={rule === '{이름}'} onClick={() => onChange('{이름}')}>이름만</button>
        <button type="button" disabled={disabled} aria-pressed={rule === '{이름} 가불'} onClick={() => onChange('{이름} 가불')}>이름 + 가불</button>
        <select aria-label="이름 뒤에 붙일 월" disabled={disabled} value={monthRules.includes(rule) ? rule : ''}
            onChange={event => onChange(event.target.value)}>
            <option value="" disabled>이름 + 월 선택</option>
            {monthRules.map((value, index) => <option key={value} value={value}>이름 + {index + 1}월</option>)}
        </select>
    </div>;
}

interface Props {
    draft: Pick<TransferDraft, 'receiverDisplay' | 'memoRule'>;
    exampleName: string;
    selected: TransferRow[];
    onChange: (change: Partial<Pick<TransferDraft, 'receiverDisplay' | 'memoRule'>>) => void;
    onApply: (memoOnly: boolean) => void;
}

export default function TransferMemoSettings({ draft, exampleName, selected, onChange, onApply }: Props) {
    const name = selected[0]?.name || exampleName || '김청연';
    return <section className="bt-bank-memos" aria-label="통장 표시·메모 일괄 설정">
        <div className="bt-memo-fields">
            <label><span>받는 통장 표시 <small>D열</small></span>
                <input aria-label="받는분통장표시 일괄 설정" value={draft.receiverDisplay}
                    onChange={event => onChange({ receiverDisplay: event.target.value })} />
            </label>
            <label><span>보내는 통장 메모 <small>E열</small></span>
                <input aria-label="내통장메모 규칙" placeholder="{이름} 가불" value={draft.memoRule}
                    onChange={event => onChange({ memoRule: event.target.value })} />
            </label>
        </div>
        <div className="bt-memo-line">
            <MemoPresets rule={draft.memoRule} onChange={memoRule => onChange({ memoRule })} />
            <span className="bt-memo-example" aria-live="polite">예시 <strong>{applyMemoRule(draft.memoRule, name)}</strong></span>
        </div>
        <div className="bt-memo-line">
            <small>이미 담은 건은 체크 후 적용하세요. {'{이름}'}은 송금 대상 이름입니다.</small>
            <div className="bt-memo-actions">
                <span>선택 {selected.length}건</span>
                <button type="button" disabled={!selected.length} onClick={() => onApply(true)}>메모만 적용</button>
                <button type="button" disabled={!selected.length} onClick={() => onApply(false)}>표시·메모 함께 적용</button>
            </div>
        </div>
    </section>;
}
