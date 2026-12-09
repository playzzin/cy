import React from 'react';
import { useDocumentStamp } from '../../hooks/useDocumentStamp';
import { 
    EXCEL_FONT, BORDER_THIN, BORDER_THICK, BG_LABEL, 
    cellStyle, labelCellStyle, tableWrapperStyle,
    numberToKorean, formatCurrency, splitEstimateBankAccount, EstimateDraft
} from '../../utils/estimateUtils';

export const EstimateViewButtons = ({ showDocument, onChange }: { showDocument: boolean; onChange: (showDocument: boolean) => void }) => (
    <div role="group" aria-label="견적서 화면 선택" className="grid shrink-0 grid-cols-2 gap-1 border-b bg-white p-2 xl:hidden print:hidden">
        <button type="button" aria-pressed={!showDocument} onClick={() => onChange(false)} className="min-h-10 rounded-lg text-sm font-bold text-slate-600 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700">
            견적서 목록
        </button>
        <button type="button" aria-pressed={showDocument} onClick={() => onChange(true)} className="min-h-10 rounded-lg text-sm font-bold text-slate-600 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700">
            문서 보기
        </button>
    </div>
);

export const TitleComponent = React.memo(({ text, logoUrl }: { text: string; logoUrl?: string }) => (
    <div className="flex w-full items-center gap-2 xl:gap-0 print:gap-0" style={{ marginBottom: '6px', marginTop: '4px', borderBottom: '2.5px solid #000' }}>
        <div className="flex shrink-0 items-center xl:basis-[250px] print:basis-[250px]">
            {logoUrl && (
                <img
                    src={logoUrl}
                    alt="Logo"
                    className="h-12 w-auto max-w-[100px] object-contain xl:h-[115px] xl:max-w-none print:h-[115px] print:max-w-none"
                />
            )}
        </div>
        <div className="flex min-w-0 flex-1 items-end justify-center pb-1 xl:pb-2.5 print:pb-2.5">
            <span className="break-words text-center text-[18pt] font-black tracking-[0.2em] text-black xl:text-[length:calc(28pt+var(--estimate-font-size-offset,0pt))] xl:tracking-[0.5em] print:text-[length:calc(28pt+var(--estimate-font-size-offset,0pt))] print:tracking-[0.5em]" style={{ fontFamily: EXCEL_FONT }}>
                {text}
            </span>
        </div>
        <div className="hidden shrink-0 basis-[200px] xl:block print:block" />
    </div>
));

export const InfoTableComponent = React.memo(({ draft, isEdit, updateDraft }: any) => {
    const stampUrl = useDocumentStamp(draft.documentType === 'transaction' ? 'transaction' : 'estimate', draft.supplierCompany);
    const inputStyle: React.CSSProperties = { width: '100%', border: 'none', outline: 'none', background: 'transparent', fontFamily: EXCEL_FONT, fontSize: 'calc(10pt + var(--estimate-font-size-offset, 0pt))', padding: '0 2px' };
    const wrapInput = (field: keyof EstimateDraft, placeholder = '') =>
        isEdit ? <input value={(draft[field] as string) || ''} onChange={e => updateDraft(field, e.target.value)} style={inputStyle} placeholder={placeholder} />
            : <span>{(draft[field] as string) || placeholder || ''}</span>;

    const isTransaction = draft.documentType === 'transaction';
    const { bank, account } = splitEstimateBankAccount(draft.supplierAccount || '');
    const rowHeight = '16.6%';

    return (
        <div className="mb-[5px] flex flex-col items-stretch gap-2 lg:flex-row lg:gap-5 print:flex-row print:gap-5">
            <div className="min-w-0" style={{ ...tableWrapperStyle, flex: 1, marginBottom: 0 }}>
                <table style={{ width: '100%', height: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                    <colgroup><col style={{ width: '105px' }} /><col style={{ width: 'auto' }} /></colgroup>
                    <tbody>
                        <tr>
                            <td colSpan={2} style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, height: 'calc(28px + var(--estimate-table-row-offset, 0px))', fontSize: 'calc(10pt + var(--estimate-font-size-offset, 0pt))', fontWeight: 900 }}>공 급 받 는 자</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, height: rowHeight }}>업 체 명</td>
                            <td style={{ ...cellStyle(), borderBottom: BORDER_THIN, fontWeight: 700 }}>
                                {isEdit ? (
                                    <input value={draft.clientCompany} onChange={e => updateDraft('clientCompany', e.target.value)} style={{ ...inputStyle, fontWeight: 700 }} />
                                ) : (draft.clientCompany || '')}
                            </td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, height: rowHeight }}>현 장 명</td>
                            <td style={{ ...cellStyle(), borderBottom: BORDER_THIN }}>{wrapInput('projectName')}</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, height: rowHeight }}>결제조건</td>
                            <td style={{ ...cellStyle(), borderBottom: BORDER_THIN }}>{wrapInput('paymentTerms')}</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, height: rowHeight }}>비&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;고</td>
                            <td style={{ ...cellStyle(), borderBottom: BORDER_THIN }}>{wrapInput('notes')}</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), border: isTransaction ? BORDER_THIN : 'none', borderRight: BORDER_THIN, height: rowHeight }}>{isTransaction ? '작성일자' : '견적일자'}</td>
                            <td style={{ ...cellStyle(), border: isTransaction ? BORDER_THIN : 'none' }}>{wrapInput('issueDate')}</td>
                        </tr>
                        {isTransaction && (
                            <tr>
                                <td style={{ ...labelCellStyle(), borderRight: BORDER_THIN, height: rowHeight }}>담 당 자</td>
                                <td style={{ ...cellStyle() }}>{wrapInput('clientName')}</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <div className="min-w-0" style={{ ...tableWrapperStyle, flex: 1.3, marginBottom: 0 }}>
                <table style={{ width: '100%', height: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                    <colgroup>
                        <col className={isTransaction ? 'w-[105px]' : 'w-[22%]'} />
                        <col className={isTransaction ? undefined : 'w-[15%] lg:w-[18%] print:w-[18%]'} />
                        <col className={isTransaction ? 'w-[100px]' : 'w-[16%] lg:w-[18%] print:w-[18%]'} />
                        <col className={isTransaction ? undefined : 'w-[47%] lg:w-[42%] print:w-[42%]'} />
                    </colgroup>
                    <tbody>
                        <tr>
                            <td colSpan={4} style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, height: 'calc(28px + var(--estimate-table-row-offset, 0px))', fontSize: 'calc(10pt + var(--estimate-font-size-offset, 0pt))', fontWeight: 900 }}>공 급 자</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, height: rowHeight }}>상&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;호</td>
                            <td colSpan={3} style={{ ...cellStyle(), borderBottom: BORDER_THIN, fontWeight: 700, position: 'relative' }}>
                                {wrapInput('supplierCompany')}
                                {stampUrl && <img src={stampUrl} alt="도장" style={{ position: 'absolute', top: '15px', right: '10px', width: '48px', height: '48px', mixBlendMode: 'multiply', opacity: 0.9, pointerEvents: 'none', zIndex: 10 }} />}
                            </td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, height: rowHeight }}>등록번호</td>
                            <td style={{ ...cellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, fontWeight: 700 }}>{wrapInput('supplierBizNo')}</td>
                            <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN }}>대 표</td>
                            <td style={{ ...cellStyle(), borderBottom: BORDER_THIN }}>{wrapInput('supplierName')}</td>
                        </tr>
                        <tr>
                            <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, height: rowHeight }}>주&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;소</td>
                            <td colSpan={3} style={{ ...cellStyle(), borderBottom: BORDER_THIN }}>{wrapInput('supplierAddress')}</td>
                        </tr>
                        {isTransaction ? (
                            <>
                                <tr>
                                    <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, height: rowHeight }}>전&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;화</td>
                                    <td style={{ ...cellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN }}>{wrapInput('supplierContact')}</td>
                                    <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN }}>팩 스</td>
                                    <td style={{ ...cellStyle(), borderBottom: BORDER_THIN }}>{wrapInput('supplierFax')}</td>
                                </tr>
                                <tr>
                                    <td style={{ ...labelCellStyle(), borderRight: rowHeight, height: rowHeight }}>계&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;좌</td>
                                    <td colSpan={3} style={{ ...cellStyle() }}>{wrapInput('supplierAccount')}</td>
                                </tr>
                            </>
                        ) : (
                            <>
                                <tr>
                                    <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, height: rowHeight }}>은&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;행</td>
                                    <td style={{ ...cellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, paddingInline: '4px' }}>{bank}</td>
                                    <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, fontSize: 'calc(9pt + var(--estimate-font-size-offset, 0pt))', padding: '0 2px' }}>계좌번호</td>
                                    <td style={{ ...cellStyle(), borderBottom: BORDER_THIN, paddingInline: '4px', overflowWrap: 'anywhere' }}>
                                        {isEdit && (
                                            <input
                                                aria-label="공급자 계좌번호"
                                                className="min-h-11 print:hidden focus-visible:ring-1 focus-visible:ring-blue-500 lg:min-h-0"
                                                value={account}
                                                onChange={e => updateDraft('supplierAccount', [bank, e.target.value].filter(Boolean).join(' '))}
                                                style={inputStyle}
                                            />
                                        )}
                                        <span className={isEdit ? 'hidden print:inline' : undefined} style={{ whiteSpace: 'pre-wrap' }}>{account}</span>
                                    </td>
                                </tr>
                                <tr>
                                    <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN, height: rowHeight }}>전&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;화</td>
                                    <td style={{ ...cellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN }}>{wrapInput('supplierContact')}</td>
                                    <td style={{ ...labelCellStyle(), borderBottom: BORDER_THIN, borderRight: BORDER_THIN }}>팩 스</td>
                                    <td style={{ ...cellStyle(), borderBottom: BORDER_THIN }}>{wrapInput('supplierFax')}</td>
                                </tr>
                                <tr>
                                    <td style={{ ...labelCellStyle(), borderRight: BORDER_THIN, height: rowHeight }}>담 당 자</td>
                                    <td style={{ ...cellStyle(), borderRight: BORDER_THIN }}>{wrapInput('supplierManager')}</td>
                                    <td style={{ ...labelCellStyle(), borderRight: BORDER_THIN }}>연 락 처</td>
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
    const currentTaxAmt = taxAmt || (subtotal ? Math.round(subtotal * (vatRate / 100)) : 0);

    return (
        <div style={{ ...tableWrapperStyle, marginBottom: '8px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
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
                        <td style={{ ...labelCellStyle(), borderRight: BORDER_THIN }}>{label || (isTransaction ? '합계금액' : '금      액')}</td>
                        <td style={{ ...labelCellStyle(), borderRight: BORDER_THIN }}>일 금</td>
                        <td style={{ ...cellStyle(), fontWeight: 700, fontSize: 'calc(9.5pt + var(--estimate-font-size-offset, 0pt))', textAlign: 'center', borderRight: BORDER_THIN }}>일금 {numberToKorean(totalAmt)}원 정</td>
                        <td style={{ ...cellStyle(), fontSize: 'calc(9pt + var(--estimate-font-size-offset, 0pt))', textAlign: 'right', paddingRight: '8px', borderRight: BORDER_THIN }}>공급가액: {formatCurrency(subtotal)}</td>
                        <td style={{ ...cellStyle(), fontSize: 'calc(9pt + var(--estimate-font-size-offset, 0pt))', textAlign: 'right', paddingRight: '8px', borderRight: BORDER_THIN }}>부가세: {formatCurrency(currentTaxAmt)}</td>
                        <td style={{ ...labelCellStyle(), borderRight: BORDER_THIN }}>총액</td>
                        <td style={{ ...cellStyle(), fontWeight: 900, fontSize: 'calc(9.5pt + var(--estimate-font-size-offset, 0pt))', textAlign: 'right', paddingRight: '12px', color: '#0056b3' }}>{formatCurrency(totalAmt)} 원</td>
                    </tr>
                </tbody>
            </table>
        </div>
    );
});
