import React from 'react';
import { DocumentInput } from './DocumentInput';
import './EstimateDocument.css';
import { calculateRentalLineTax } from '../../utils/rentalTransactionGenerator';
import {
    EXCEL_FONT,
    cellStyle, labelCellStyle,
    formatCurrency, formatDecimal, createItem
} from '../../utils/estimateUtils';

const RENTAL_UNITS = ['EA', 'SET', '㎡', '㎥', 'M', 'DAY'];

const parseFormattedNumber = (value: string): number => {
    const parsed = Number(value.replace(/,/g, '').trim());
    return Number.isFinite(parsed) ? parsed : 0;
};

const formatEditableDecimal = (value: number | null | undefined): string => (
    value ? formatDecimal(value) : ''
);

const formatEditableCurrency = (value: number | null | undefined): string => (
    value ? formatCurrency(value) : ''
);

export const RentalTransactionTable = React.memo(({ draft, itemsWithCalc, isEdit, updateItem, setDraft, showSpec = false }: any) => {
    const inputStyle: React.CSSProperties = {
        width: '100%',
        border: 'none',
        outline: 'none',
        background: 'transparent',
        fontFamily: EXCEL_FONT,
        fontSize: 'calc(9pt + var(--estimate-font-size-offset, 0pt))',
        textAlign: 'center'
    };
    const vatRate = draft.includeVat === false ? 0 : (draft.vatRate ?? 10);
    let previousSupply = 0;
    const noteColumnStyle: React.CSSProperties = {
        position: 'sticky',
        right: isEdit ? '55px' : 0,
        zIndex: 2,
        textAlign: 'center',
        boxShadow: '-2px 0 4px rgba(15, 23, 42, 0.08)'
    };
    const deleteColumnStyle: React.CSSProperties = {
        position: 'sticky',
        right: 0,
        zIndex: 3
    };

    return (
        <div className="estimate-form-frame estimate-items w-full">
            <table className={isEdit ? 'estimate-edit-table' : undefined} style={{ width: '100%', minWidth: isEdit ? '1320px' : '1265px', margin: '0 auto', tableLayout: 'fixed', whiteSpace: 'nowrap' }}>
                <colgroup>
                    <col style={{ width: '110px' }} />
                    <col style={{ width: showSpec ? '125px' : '230px' }} />
                    {showSpec && <col style={{ width: '105px' }} />}
                    <col style={{ width: '65px' }} />
                    <col style={{ width: '75px' }} />
                    <col style={{ width: '100px' }} />
                    <col style={{ width: '88px' }} />
                    <col style={{ width: '100px' }} />
                    <col style={{ width: '118px' }} />
                    <col style={{ width: '105px' }} />
                    <col style={{ width: '120px' }} />
                    <col style={{ width: '155px' }} />
                    {isEdit && <col style={{ width: '55px' }} />}
                </colgroup>
                <thead>
                    <tr style={{ height: 'calc(34px + var(--estimate-table-row-offset, 0px))' }}>
                        <th style={labelCellStyle()}>날짜</th>
                        <th style={labelCellStyle()}>품목</th>
                        {showSpec && <th style={labelCellStyle()}>규격</th>}
                        <th style={labelCellStyle()}>단위</th>
                        <th style={labelCellStyle()}>수량</th>
                        <th style={labelCellStyle()}>기본료</th>
                        <th style={labelCellStyle()}>사용일수</th>
                        <th style={labelCellStyle()}>일단가</th>
                        <th style={labelCellStyle()}>공급가</th>
                        <th style={labelCellStyle()}>부가세</th>
                        <th style={labelCellStyle()}>합계</th>
                        <th style={labelCellStyle({ ...noteColumnStyle, zIndex: 4 })}>비고</th>
                        {isEdit && <th style={labelCellStyle({ ...deleteColumnStyle, zIndex: 5 })}>삭제</th>}
                    </tr>
                </thead>
                <tbody>
                    {itemsWithCalc.map((item: any) => {
                        const supplyAmt = item.amount || 0;
                        const vatAmt = calculateRentalLineTax(previousSupply, supplyAmt, vatRate);
                        previousSupply += supplyAmt;
                        const lineTotal = supplyAmt + vatAmt;

                        return (
                            <tr key={item.id} style={{ height: 'calc(28px + var(--estimate-table-row-offset, 0px))' }}>
                                <td className="estimate-item-date" style={cellStyle({ textAlign: 'center', padding: '4px' })}>
                                    {isEdit ? (
                                        <DocumentInput value={item.itemDate || ''} onChange={e => updateItem(item.id, 'itemDate', e.target.value)} style={inputStyle} placeholder="날짜" />
                                    ) : (item.itemDate || '')}
                                </td>
                                <td style={cellStyle({ textAlign: 'left', padding: '4px 6px' })}>
                                    {isEdit ? (
                                        <DocumentInput value={item.section || item.label || ''} onChange={e => updateItem(item.id, 'section', e.target.value)} style={{ ...inputStyle, textAlign: 'left' }} placeholder={showSpec ? '품목' : '품목/규격'} />
                                    ) : [item.section || item.label, !showSpec && item.rentalSpec].filter(Boolean).join(' ')}
                                </td>
                                {showSpec && (
                                    <td style={cellStyle({ padding: '4px' })}>
                                        {isEdit ? <DocumentInput value={item.rentalSpec || ''} onChange={e => updateItem(item.id, 'rentalSpec', e.target.value)} style={inputStyle} placeholder="규격" /> : item.rentalSpec}
                                    </td>
                                )}
                                <td style={cellStyle({ padding: '4px' })}>
                                    {isEdit ? (
                                        <>
                                            <DocumentInput value={item.unit || ''} list="rental-units-list" onChange={e => updateItem(item.id, 'unit', e.target.value)} style={inputStyle} />
                                            <datalist id="rental-units-list">{RENTAL_UNITS.map(u => <option key={u} value={u} />)}</datalist>
                                        </>
                                    ) : item.unit}
                                </td>
                                <td style={cellStyle({ textAlign: 'right', padding: '4px 6px' })}>
                                    {isEdit ? (
                                        <DocumentInput
                                            type="text"
                                            inputMode="decimal"
                                            value={formatEditableDecimal(item.quantity)}
                                            onChange={e => updateItem(item.id, 'quantity', parseFormattedNumber(e.target.value))}
                                            style={{ ...inputStyle, textAlign: 'right' }}
                                        />
                                    ) : (item.quantity ? formatDecimal(item.quantity) : '')}
                                </td>
                                <td style={cellStyle({ textAlign: 'right', padding: '4px 6px' })}>
                                    {isEdit ? (
                                        <DocumentInput
                                            type="text"
                                            inputMode="numeric"
                                            value={formatEditableCurrency(item.finalUnitPrice)}
                                            onChange={e => updateItem(item.id, 'finalUnitPrice', parseFormattedNumber(e.target.value))}
                                            style={{ ...inputStyle, textAlign: 'right' }}
                                        />
                                    ) : (item.finalUnitPrice ? formatCurrency(item.finalUnitPrice) : '')}
                                </td>
                                <td style={cellStyle({ textAlign: 'right', padding: '4px 6px' })}>
                                    {isEdit ? (
                                        <DocumentInput
                                            type="text"
                                            inputMode="decimal"
                                            value={formatEditableDecimal(item.period)}
                                            onChange={e => updateItem(item.id, 'period', parseFormattedNumber(e.target.value))}
                                            style={{ ...inputStyle, textAlign: 'right' }}
                                        />
                                    ) : (item.period ? formatDecimal(item.period) : '')}
                                </td>
                                <td style={cellStyle({ textAlign: 'right', padding: '4px 6px' })}>
                                    {isEdit ? (
                                        <DocumentInput
                                            type="text"
                                            inputMode="numeric"
                                            value={formatEditableCurrency(item.rentalUnitPrice)}
                                            onChange={e => updateItem(item.id, 'rentalUnitPrice', parseFormattedNumber(e.target.value))}
                                            style={{ ...inputStyle, textAlign: 'right' }}
                                        />
                                    ) : (item.rentalUnitPrice ? formatCurrency(item.rentalUnitPrice) : '')}
                                </td>
                                <td style={cellStyle({ textAlign: 'right', padding: '4px 6px', fontWeight: 700 })}>{supplyAmt ? formatCurrency(supplyAmt) : ''}</td>
                                <td style={cellStyle({ textAlign: 'right', padding: '4px 6px' })}>{vatAmt ? formatCurrency(vatAmt) : ''}</td>
                                <td style={cellStyle({ textAlign: 'right', padding: '4px 6px', fontWeight: 900 })}>{lineTotal ? formatCurrency(lineTotal) : ''}</td>
                                <td style={cellStyle({ padding: '4px 6px', overflow: 'hidden', ...noteColumnStyle })}>
                                    {isEdit ? <DocumentInput value={item.note || ''} onChange={e => updateItem(item.id, 'note', e.target.value)} style={{ ...inputStyle, textAlign: 'center' }} /> : item.note}
                                </td>
                                {isEdit && (
                                    <td style={cellStyle({ padding: '0', ...deleteColumnStyle })}>
                                        <button onClick={() => setDraft((d: any) => ({ ...d, items: d.items.filter((it: any) => it.id !== item.id) }))} style={{ width: '100%', height: '100%', background: '#ef5350', color: '#fff', border: 'none', cursor: 'pointer' }}>×</button>
                                    </td>
                                )}
                            </tr>
                        );
                    })}
                    {!isEdit && Array.from({ length: Math.max(0, 15 - itemsWithCalc.length) }).map((_, i) => (
                        <tr key={`rental-empty-${i}`} style={{ height: 'calc(28px + var(--estimate-table-row-offset, 0px))' }}>
                            {Array.from({ length: showSpec ? 12 : 11 }).map((__, col) => (
                                <td key={col} style={cellStyle({ ...(col === (showSpec ? 11 : 10) ? noteColumnStyle : {}) })}></td>
                            ))}
                        </tr>
                    ))}
                    {isEdit && (
                        <tr className="print:hidden" style={{ height: 'calc(34px + var(--estimate-table-row-offset, 0px))', backgroundColor: '#f8fafc' }}>
                            <td colSpan={showSpec ? 12 : 11} style={cellStyle({ padding: '0' })}>
                                <button
                                    onClick={() => setDraft((d: any) => ({ ...d, items: [...d.items, createItem({ category: '임대자재', section: '', unit: 'EA', period: draft.items?.[0]?.period || 26 })] }))}
                                    style={{ width: '100%', height: '100%', background: 'transparent', color: '#6366f1', border: 'none', cursor: 'pointer', fontWeight: 900, fontSize: 'calc(11pt + var(--estimate-font-size-offset, 0pt))' }}
                                >
                                    + 임대 항목 추가
                                </button>
                            </td>
                            <td style={cellStyle({ ...deleteColumnStyle })}></td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );
});
