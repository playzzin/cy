import React, { useEffect, useRef, useState } from 'react';
import { formatNumber } from '../WorkbookLedgerModel';
import type { buildSalesAdjustmentChoices, SalesAdjustmentMatch } from '../utils/workbookSalesAdjustments';
import './SalesAdjustmentDialog.css';

interface Props {
    choices: ReturnType<typeof buildSalesAdjustmentChoices>;
    onSave: (match: SalesAdjustmentMatch) => Promise<void>;
    onClose: () => void;
}

const SalesAdjustmentDialog: React.FC<Props> = ({ choices, onSave, onClose }) => {
    const dialog = useRef<HTMLDialogElement>(null);
    const [search, setSearch] = useState('');
    const [selected, setSelected] = useState<SalesAdjustmentMatch>();
    const [saving, setSaving] = useState(false);
    const { anchor, fromCredit, matches, previous } = choices;
    const candidateFor = (match: SalesAdjustmentMatch) => fromCredit ? match.invoice : match.adjustment;
    const keyword = search.trim().replace(/,/g, '').toLowerCase();
    const visible = matches.filter((match) => {
        const item = candidateFor(match);
        return [item.date, item.siteName, item.teamName, item.description, item.totalAmount, match.outstanding]
            .join(' ').toLowerCase().includes(keyword);
    });
    const best = matches[0];
    const recommended = best?.remaining === 0 && best.score !== matches[1]?.score
        && (!best.previous || best.previous.id === best.invoice.id || fromCredit) ? best : undefined;
    const moving = selected?.previous && selected.previous.id !== selected.invoice.id;
    useEffect(() => {
        const element = dialog.current;
        element?.showModal?.();
        return () => element?.close?.();
    }, []);

    return (
        <dialog className="workbook-credit-dialog" ref={dialog} aria-labelledby="credit-title"
            onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}>
            <header>
                <h2 id="credit-title">마이너스 계산서 연결</h2>
                <button type="button" className="workbook-modal-close" disabled={saving} onClick={onClose} aria-label="연결 창 닫기">✕</button>
            </header>
            <div className="credit-body">
                <div className="credit-source">
                    <strong>{anchor.partnerName} · {fromCredit ? '마이너스' : '원본 매출'} {formatNumber(anchor.totalAmount)}원</strong>
                    <span>{anchor.date} · {anchor.siteName || '현장 미입력'} {anchor.teamName} {anchor.description}</span>
                    {previous && <span>현재 {anchor.matchedEntryId ? '연결' : '자동 반영'} · {previous.issueDate} {previous.siteName} / {formatNumber(previous.totalAmount)}원</span>}
                </div>
                <p>같은 거래처의 {fromCredit ? '원본 매출을' : '마이너스 계산서를'} 선택하세요. 잔액을 초과하는 건은 제외됩니다.</p>
                {matches.length > 0 && (
                    <input type="search" aria-label="연결 후보 검색" placeholder="발행일, 현장, 팀, 내용, 금액 검색"
                        disabled={saving} value={search} onChange={(e) => { setSearch(e.target.value); setSelected(undefined); }} />
                )}
                <div className="credit-choices" role="radiogroup" aria-label="연결 후보">
                    {visible.length === 0 && <p>{search ? '검색 결과가 없습니다.' : '연결 가능한 건이 없습니다. 발행일과 잔액, 기존 연결을 확인해 주세요.'}</p>}
                    {visible.map((match) => {
                        const item = candidateFor(match);
                        return (
                            <label key={item.id}>
                                <input type="radio" name="sales-adjustment" checked={selected === match} disabled={saving}
                                    onChange={() => setSelected(match)} />
                                <span>
                                    <strong>{item.date} · {item.siteName || '현장 미입력'} {item.teamName}</strong>
                                    {item.description && <span>{item.description}</span>}
                                    <span className="credit-amounts">
                                        <span>{fromCredit ? '원본 매출' : '마이너스'} {formatNumber(item.totalAmount)}원</span>
                                        <span>입금 {formatNumber(match.received)}원</span>
                                    </span>
                                    <b className="credit-amounts">
                                        <span>미수금 {formatNumber(match.outstanding)}원</span>
                                        <span>→ {formatNumber(match.remaining)}원</span>
                                    </b>
                                    <small>{match === recommended && '자동추천 · '}{match.reasons.join(' · ')}
                                        {!fromCredit && match.previous && ' · 자동 반영 중'}</small>
                                </span>
                            </label>
                        );
                    })}
                </div>
            </div>
            <footer>
                {moving && selected?.previous && (
                    <p role="alert">{selected.previous.issueDate} {selected.previous.siteName} 매출에서 차감을 취소하고 선택한 매출로 옮깁니다.</p>
                )}
                {selected && <strong aria-live="polite">차감 {formatNumber(-selected.adjustment.totalAmount)}원 · 연결 후 미수금 {formatNumber(selected.remaining)}원</strong>}
                <div>
                    <button type="button" className="workbook-toolbar-button" disabled={saving} onClick={onClose}>취소</button>
                    <button type="button" className="workbook-toolbar-button workbook-map-button" disabled={saving || !selected}
                        onClick={() => { if (selected && !saving) { setSaving(true); void onSave(selected); } }}>
                        {saving ? '확인 중…' : moving ? '연결 변경' : '연결 저장'}
                    </button>
                </div>
            </footer>
        </dialog>
    );
};

export default SalesAdjustmentDialog;
