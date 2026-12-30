import React from 'react';
import { DocumentInput } from './DocumentInput';
import { useDocumentStamp } from '../../hooks/useDocumentStamp';
import './EstimateDocument.css';
import './EstimateMobile.css';
import { 
    EXCEL_FONT,
    cellStyle, labelCellStyle,
    numberToKorean, formatCurrency, splitEstimateBankAccount, EstimateDraft
} from '../../utils/estimateUtils';

export const EstimateViewButtons = ({ showDocument, onChange, documentLabel = '견적서', onSave, saving }: {
    showDocument: boolean;
    onChange: (showDocument: boolean) => void;
    documentLabel?: string;
    onSave?: () => void;
    saving?: boolean;
}) => {
    const tabs = React.useRef<HTMLDivElement>(null);
    const previousView = React.useRef(showDocument);
    React.useLayoutEffect(() => {
        // A document selected far down the list must open at the supplier, not halfway down the sheet.
        if (onSave && previousView.current !== showDocument && tabs.current?.offsetHeight) {
            tabs.current.parentElement?.scrollIntoView?.({ block: 'start' });
        }
        previousView.current = showDocument;
    }, [showDocument, onSave]);

    return (
        <div ref={tabs} role="group" aria-label={`${documentLabel} 화면 선택`}
            className={`estimate-view-tabs grid shrink-0 ${showDocument && onSave ? 'grid-cols-3' : 'grid-cols-2'} gap-1 border-b bg-white p-2 xl:hidden print:hidden`}>
            <button type="button" aria-pressed={!showDocument} onClick={() => onChange(false)} className="min-h-10 rounded-lg text-sm font-bold text-slate-600 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700">
                {documentLabel} 목록
            </button>
            <button type="button" aria-pressed={showDocument} onClick={() => onChange(true)} className="min-h-10 rounded-lg text-sm font-bold text-slate-600 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700">
                문서 보기
            </button>
            {showDocument && onSave && (
                <button type="button" onClick={onSave} disabled={saving}
                    className="min-h-11 rounded-lg bg-indigo-700 text-sm font-bold text-white disabled:opacity-50">
                    {saving ? '저장 중…' : '저장'}
                </button>
            )}
        </div>
    );
};

export const TitleComponent = React.memo(({ text, logoUrl }: { text: string; logoUrl?: string }) => (
    <div className="estimate-document-heading" style={{ fontFamily: EXCEL_FONT }}>
        {logoUrl && <img src={logoUrl} alt="Logo" />}
        <span>{text}</span>
    </div>
));

export const InfoTableComponent = React.memo(({ draft, isEdit, updateDraft }: any) => {
    const stampUrl = useDocumentStamp(draft.documentType === 'transaction' ? 'transaction' : 'estimate', draft.supplierCompany);
    const inputStyle: React.CSSProperties = { width: '100%', border: 'none', outline: 'none', background: 'transparent', fontFamily: EXCEL_FONT, fontSize: 'calc(10pt + var(--estimate-font-size-offset, 0pt))', padding: '0 2px' };
    const wrapInput = (field: keyof EstimateDraft, placeholder = '') =>
        isEdit ? <DocumentInput value={(draft[field] as string) || ''} onChange={e => updateDraft(field, e.target.value)} style={inputStyle} placeholder={placeholder} />
            : <span>{(draft[field] as string) || placeholder || ''}</span>;

    const isTransaction = draft.documentType === 'transaction';
    const { bank, account } = splitEstimateBankAccount(draft.supplierAccount || '');
    const rowHeight = '16.6%';

    return (
        <div className="estimate-parties mb-[5px] flex flex-col items-stretch gap-2 lg:flex-row lg:gap-5 print:flex-row print:gap-5">
            <div className="estimate-form-frame min-w-0" style={{ flex: 1 }}>
                <table style={{ width: '100%', height: '100%', tableLayout: 'fixed' }}>
                    <colgroup><col style={{ width: '105px' }} /><col style={{ width: 'auto' }} /></colgroup>
                    <tbody>
                        <tr>
                            <td colSpan={2} style={{ ...labelCellStyle(), height: 'calc(28px + var(--estimate-table-row-offset, 0px))', fontSize: 'calc(10pt + var(--estimate-font-size-offset, 0pt))', fontWeight: 900 }}>공 급 받 는 자</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), height: rowHeight }}>업 체 명</td>
                            <td style={{ ...cellStyle(), fontWeight: 700 }}>
                                {isEdit ? (
                                    <DocumentInput value={draft.clientCompany} onChange={e => updateDraft('clientCompany', e.target.value)} style={{ ...inputStyle, fontWeight: 700 }} />
                                ) : (draft.clientCompany || '')}
                            </td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), height: rowHeight }}>현 장 명</td>
                            <td style={cellStyle()}>{wrapInput('projectName')}</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), height: rowHeight }}>결제조건</td>
                            <td style={cellStyle()}>{wrapInput('paymentTerms')}</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), height: rowHeight }}>비&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;고</td>
                            <td style={cellStyle()}>{wrapInput('notes')}</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), height: rowHeight }}>{isTransaction ? '작성일자' : '견적일자'}</td>
                            <td style={cellStyle()}>{wrapInput('issueDate')}</td>
                        </tr>
                        {isTransaction && (
                            <tr>
                                <td style={{ ...labelCellStyle(), height: rowHeight }}>담 당 자</td>
                                <td style={{ ...cellStyle() }}>{wrapInput('clientName')}</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <div className="estimate-form-frame estimate-supplier min-w-0" style={{ flex: 1.3 }}>
                <table style={{ width: '100%', height: '100%', tableLayout: 'fixed' }}>
                    <colgroup>
                        <col style={{ width: '18%' }} />
                        <col style={{ width: '29%' }} />
                        <col style={{ width: '16%' }} />
                        <col style={{ width: '37%' }} />
                    </colgroup>
                    <tbody>
                        <tr>
                            <td colSpan={4} style={{ ...labelCellStyle(), height: 'calc(28px + var(--estimate-table-row-offset, 0px))', fontSize: 'calc(10pt + var(--estimate-font-size-offset, 0pt))', fontWeight: 900 }}>공 급 자</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), height: rowHeight }}>상&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;호</td>
                            <td colSpan={3} style={{ ...cellStyle(), fontWeight: 700 }}>
                                {wrapInput('supplierCompany')}
                            </td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), height: rowHeight }}>등록번호</td>
                            <td style={{ ...cellStyle(), fontWeight: 700 }}>{wrapInput('supplierBizNo')}</td>
                            <td style={labelCellStyle()}>대 표</td>
                            <td style={{ ...cellStyle(), paddingBlock: '2px' }}>
                                <div className="estimate-representative">
                                    {wrapInput('supplierName')}
                                    {stampUrl && <img src={stampUrl} alt="도장" />}
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), height: rowHeight }}>주&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;소</td>
                            <td colSpan={3} style={cellStyle()}>{wrapInput('supplierAddress')}</td>
                        </tr>
                        {isTransaction ? (
                            <>
                                <tr>
                                    <td style={{ ...labelCellStyle(), height: rowHeight }}>전&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;화</td>
                                    <td style={cellStyle()}>{wrapInput('supplierContact')}</td>
                                    <td style={labelCellStyle()}>팩 스</td>
                                    <td style={cellStyle()}>{wrapInput('supplierFax')}</td>
                                </tr>
                                <tr>
                                    <td style={{ ...labelCellStyle(), height: rowHeight }}>계&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;좌</td>
                                    <td colSpan={3} style={{ ...cellStyle() }}>{wrapInput('supplierAccount')}</td>
                                </tr>
                            </>
                        ) : (
                            <>
                                <tr>
                                    <td style={{ ...labelCellStyle(), height: rowHeight }}>은&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;행</td>
                                    <td style={{ ...cellStyle(), paddingInline: '4px' }}>{bank}</td>
                                    <td style={{ ...labelCellStyle(), fontSize: 'calc(9pt + var(--estimate-font-size-offset, 0pt))', padding: '0 2px' }}>계좌번호</td>
                                    <td style={{ ...cellStyle(), paddingInline: '4px', overflowWrap: 'anywhere' }}>
                                        {isEdit ? (
                                            <DocumentInput
                                                aria-label="공급자 계좌번호"
                                                className="min-h-11 focus-visible:ring-1 focus-visible:ring-blue-500 lg:min-h-0"
                                                value={account}
                                                onChange={e => updateDraft('supplierAccount', [bank, e.target.value].filter(Boolean).join(' '))}
                                                style={inputStyle}
                                            />
                                        ) : <span style={{ whiteSpace: 'pre-wrap' }}>{account}</span>}
                                    </td>
                                </tr>
                                <tr>
                                    <td style={{ ...labelCellStyle(), height: rowHeight }}>전&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;화</td>
                                    <td style={cellStyle()}>{wrapInput('supplierContact')}</td>
                                    <td style={labelCellStyle()}>팩 스</td>
                                    <td style={cellStyle()}>{wrapInput('supplierFax')}</td>
                                </tr>
                                <tr>
                                    <td style={{ ...labelCellStyle(), height: rowHeight }}>담 당 자</td>
                                    <td style={cellStyle()}>{wrapInput('supplierManager')}</td>
                                    <td style={labelCellStyle()}>연 락 처</td>
                                    <td style={{ ...cellStyle() }}>{wrapInput('supplierManagerContact')}</td>
                                </tr>
                            </>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
});

export const AmountBarComponent = React.memo(({ subtotal, totalAmt, taxAmt, label, isTransaction, draft }: any) => {
    const vatRate = draft.vatRate || 10;
    const currentTaxAmt = taxAmt ?? (subtotal ? Math.round(subtotal * (vatRate / 100)) : 0);

    return (
        <div className="estimate-form-frame estimate-amount-bar">
            <table style={{ width: '100%', tableLayout: 'fixed' }}>
                <colgroup>
                    <col style={{ width: '80px' }} />
                    <col style={{ width: '45px' }} />
                    <col style={{ width: 'auto' }} />
                    <col style={{ width: '165px' }} />
                    <col style={{ width: '155px' }} />
                    <col style={{ width: '60px' }} />
                    <col style={{ width: '180px' }} />
                </colgroup>
                <tbody>
                    <tr style={{ height: 'calc(36px + var(--estimate-table-row-offset, 0px))' }}>
                        <td style={labelCellStyle()}>{label || (isTransaction ? '합계금액' : '금      액')}</td>
                        <td style={{ ...labelCellStyle(), paddingInline: '2px', whiteSpace: 'nowrap' }}>일 금</td>
                        <td style={{ ...cellStyle(), fontWeight: 700, fontSize: 'calc(9.5pt + var(--estimate-font-size-offset, 0pt))', textAlign: 'center' }}><span className="print:hidden">일금 </span>{numberToKorean(totalAmt)}원 정</td>
                        <td style={{ ...cellStyle(), fontSize: 'calc(9pt + var(--estimate-font-size-offset, 0pt))', textAlign: 'right', paddingRight: '8px' }}>공급가액: {formatCurrency(subtotal)}</td>
                        <td style={{ ...cellStyle(), fontSize: 'calc(9pt + var(--estimate-font-size-offset, 0pt))', textAlign: 'right', paddingRight: '8px' }}>부가세: {formatCurrency(currentTaxAmt)}</td>
                        <td style={labelCellStyle()}>총액</td>
                        <td style={{ ...cellStyle(), fontWeight: 900, fontSize: 'calc(9.5pt + var(--estimate-font-size-offset, 0pt))', textAlign: 'right', paddingRight: '12px', color: '#0056b3' }}>{formatCurrency(totalAmt)} 원</td>
                    </tr>
                </tbody>
            </table>
        </div>
    );
});
