import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import MonthlyAdvanceLedger, { type MonthlyAdvanceLedgerRow } from './MonthlyAdvanceLedger';
import type { LedgerManualInput } from '../types/payroll';

jest.mock('../../../services/payrollConfigService', () => ({
    DEFAULT_ADVANCE_ITEM_LABELS: {
        corporateAdvance1: '법인 이월',
        corporateAdvance2: '법인 추가 이월',
        corporateAdvance3: '법인 당월 가불',
        corporateAdvance4: '법인 추가 가불',
        laborAdvance1: '노무 이월',
        laborAdvance2: '노무 추가 이월',
        laborAdvance3: '노무 당월 가불',
        laborAdvance4: '노무 추가 가불',
    },
}));

const rows: MonthlyAdvanceLedgerRow[] = [{
    rowKey: '2026-07__worker-1',
    month: '2026-07',
    teamId: 'team-1',
    teamName: '테스트팀',
    workerId: 'worker-1',
    workerName: '홍길동',
    salaryModel: '월급제',
    invoiceManDay: 2,
    laborManDay: 3,
    unitPrice: 100000,
    invoiceGrossAmount: 200000,
    laborGrossAmount: 300000,
    workEntries: [],
}];

const initialInput = (laborAdvance: number): Record<string, LedgerManualInput> => ({
    [rows[0].rowKey]: {
        invoice: {
            carry: 0, carrySecond: 0, currentAdvance: 0, currentAdvanceSecond: 0,
            lodging: 0, electricity: 0, gas: 0, water: 0,
            internet: 0, management: 0, fine: 0, other: 0,
        },
        labor: {
            carry: 0, carrySecond: 0, currentAdvance: laborAdvance, currentAdvanceSecond: 0,
            lodging: 0, electricity: 0, gas: 0, water: 0,
            internet: 0, management: 0, fine: 0, other: 0,
        },
        personalMemo: '',
        assignmentType: 'labor',
        itemAssignments: {},
    },
});

it('공수·단가·세전 금액이 길어지면 열 너비에 맞게 고정 위치를 조정하고 합계 전체를 유지한다', () => {
    const original = window.ResizeObserver;
    const observe = jest.fn();
    const disconnect = jest.fn();
    let resize!: (target: HTMLElement, inlineSize: number) => void;
    window.ResizeObserver = class {
        constructor(callback: ResizeObserverCallback) {
            resize = (target, inlineSize) => callback([{
                target, borderBoxSize: [{ inlineSize, blockSize: 24 }],
                contentRect: target.getBoundingClientRect(), contentBoxSize: [], devicePixelContentBoxSize: [],
            }], this);
        }
        observe = observe;
        unobserve = jest.fn();
        disconnect = disconnect;
    };
    try {
        const ledgerRows = [{
            ...rows[0], invoiceManDay: 0, laborManDay: 849.7, unitPrice: 204262,
            invoiceGrossAmount: 0, laborGrossAmount: 173561500,
        }];
        const props = { rows: ledgerRows, payrollConfig: null, withholdingThreshold: 7 };
        const { rerender } = render(<MonthlyAdvanceLedger {...props} />);
        const table = screen.getByRole('table');
        const days = screen.getByRole('columnheader', { name: '공수' });
        const price = screen.getByRole('columnheader', { name: '단가' });
        const gross = screen.getByRole('columnheader', { name: '세전 금액' });
        const total = screen.getByRole('row', { name: /합 계/ });
        expect(total).toHaveTextContent('173,561,500');
        expect(gross).toHaveClass('whitespace-nowrap');
        expect(gross).not.toHaveClass('max-w-[92px]');
        expect(observe).toHaveBeenCalledWith(days, { box: 'border-box' });
        expect(observe).toHaveBeenCalledWith(price, { box: 'border-box' });
        resize(days, 75.5);
        resize(price, 103);
        expect(table.style.getPropertyValue('--ledger-days')).toBe('75.5px');
        expect(table.style.getPropertyValue('--ledger-price')).toBe('103px');
        rerender(<MonthlyAdvanceLedger {...props} hideTable />);
        expect(disconnect).toHaveBeenCalled();
    } finally {
        window.ResizeObserver = original;
    }
});

describe('MonthlyAdvanceLedger 공제 분류', () => {
    it('확정한 행은 설정 변경과 일괄 분류 변경에도 저장된 세금과 실수령액을 유지한다', async () => {
        const onComputed = jest.fn();
        const frozen: MonthlyAdvanceLedgerRow = {
            ...rows[0], finalizedAmounts: { corporateNet: 180000, personalNet: 250000 },
            statementTaxAmounts: { pension: 0, health: 0, care: 0, employment: 0,
                incomeTax: 0, residentTax: 0, businessIncomeTax: 15000, businessResidentTax: 1500,
                dailyFee: 5000, isWithholdingTarget: false },
        };
        const input = initialInput(20000);
        const editable = { ...rows[0], rowKey: 'editable', workerId: 'worker-2', workerName: '수정가능' };
        const view = render(<MonthlyAdvanceLedger rows={[frozen, editable]} payrollConfig={null}
            withholdingThreshold={7} initialInputs={input} applyBusinessIncome={false} applyDailyFee={false}
            onComputedAmountsChange={onComputed} />);
        expect((screen.getByRole('button', { name: '홍길동 공제 분류' }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByDisplayValue('20,000') as HTMLInputElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: '전체 법인' }));
        expect(screen.getByRole('button', { name: '홍길동 공제 분류' }).textContent).toContain('분리');
        expect(screen.getByRole('button', { name: '수정가능 공제 분류' }).textContent).toContain('법인');
        await waitFor(() => expect(onComputed.mock.calls.at(-1)?.[0].find((row: any) => row.rowKey === frozen.rowKey)).toMatchObject({ corporateNet: 180000, personalNet: 250000 }));
        expect(screen.getAllByText('15,000').length).toBeGreaterThan(0);
        expect(screen.getAllByText('5,000').length).toBeGreaterThan(0);
        view.rerender(<MonthlyAdvanceLedger rows={[frozen]} payrollConfig={null}
            withholdingThreshold={7} initialInputs={input} applyBusinessIncome={false} applyDailyFee={false}
            applyUtilities={false} onComputedAmountsChange={onComputed} />);
        expect((screen.getByRole('button', { name: '전체 법인' }) as HTMLButtonElement).disabled).toBe(true);
    });
    it('공제분류 버튼 목록에서 법인·노무·분리를 선택하면 공수와 금액을 재분류한다', () => {
        const onComputed = jest.fn();
        render(
            <MonthlyAdvanceLedger
                rows={rows}
                payrollConfig={null}
                withholdingThreshold={7}
                visibleSections={{ utilities: false, advances: false, taxes: false }}
                onComputedAmountsChange={onComputed}
            />
        );

        const allocationButton = screen.getByRole('button', { name: '홍길동 공제 분류' });
        expect(allocationButton.textContent).toContain('분리');
        expect(screen.getByText('홍길동').getAttribute('title')).toBe('홍길동');
        expect(screen.getByText('월급제')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: '전체 법인' }));

        expect(allocationButton.textContent).toContain('법인');
        for (const [label, mode, corporate, personal] of [
            ['노무', 'labor', 0, 500000],
            ['분리', 'split', 200000, 300000],
            ['법인', 'corporate', 500000, 0],
        ] as const) {
            fireEvent.click(allocationButton);
            expect(screen.getAllByRole('menuitemradio').map(button => button.textContent?.replace('✓', ''))).toEqual(['법인', '노무', '분리']);
            fireEvent.click(screen.getByRole('menuitemradio', { name: label }));
            expect(allocationButton.textContent).toContain(label);
            expect(screen.queryByRole('menu')).toBeNull();
            expect(onComputed.mock.calls.at(-1)?.[0][0]).toMatchObject({
                allocationMode: mode, invoiceGrossAmount: corporate, laborGrossAmount: personal,
            });
        }
    });

    it('사용자가 건드리지 않은 행은 새로 조회된 가불 원본값으로 갱신한다', () => {
        const view = render(
            <MonthlyAdvanceLedger
                rows={rows}
                payrollConfig={null}
                withholdingThreshold={7}
                visibleSections={{ utilities: false, advances: true, taxes: false }}
                initialInputs={initialInput(500000)}
            />
        );

        expect(screen.getByDisplayValue('500,000')).toBeTruthy();

        view.rerender(
            <MonthlyAdvanceLedger
                rows={rows}
                payrollConfig={null}
                withholdingThreshold={7}
                visibleSections={{ utilities: false, advances: true, taxes: false }}
                initialInputs={initialInput(1000000)}
            />
        );

        expect(screen.getByDisplayValue('1,000,000')).toBeTruthy();
    });

    it('공과금의 백만원대 금액에 충분한 입력 너비를 유지한다', () => {
        const utilities = initialInput(0);
        utilities[rows[0].rowKey].labor.other = 1414100;

        render(
            <MonthlyAdvanceLedger
                rows={rows}
                payrollConfig={null}
                withholdingThreshold={7}
                applyUtilities
                visibleSections={{ utilities: true, advances: false, taxes: false }}
                initialInputs={utilities}
            />
        );

        const amountInput = screen.getByDisplayValue('1,414,100');
        expect(amountInput.className).toContain('min-w-0');
        // eslint-disable-next-line testing-library/no-node-access -- Verify the structural layout or hidden upload input directly.
        expect(amountInput.closest('td')?.className).toContain('min-w-[128px]');
    });

    it('음수 기타 조정액을 표시하고 과태료와 상계한다', async () => {
        const utilities = initialInput(0);
        utilities[rows[0].rowKey].labor.fine = 32000;
        utilities[rows[0].rowKey].labor.other = -32000;
        const onComputedAmountsChange = jest.fn();

        render(
            <MonthlyAdvanceLedger
                rows={rows}
                payrollConfig={null}
                withholdingThreshold={7}
                applyUtilities
                visibleSections={{ utilities: true, advances: false, taxes: false }}
                initialInputs={utilities}
                onComputedAmountsChange={onComputedAmountsChange}
            />
        );

        expect(screen.getByDisplayValue('32,000')).toBeTruthy();
        expect(screen.getByDisplayValue('-32,000')).toBeTruthy();
        await waitFor(() => {
            const calls = onComputedAmountsChange.mock.calls;
            const latestRows = calls[calls.length - 1]?.[0];
            expect(latestRows?.[0]?.personalNet).toBe(300000);
        });
    });
});

it('refreshes net pay when calculated tax arrives for the same row and unchanged options', () => {
    const row: MonthlyAdvanceLedgerRow = {
        rowKey: '2026-08__worker__team__일급제', month: '2026-08',
        teamId: 'team', teamName: '테스트팀', workerId: 'worker', workerName: '테스트 작업자',
        salaryModel: '일급제', invoiceManDay: 0, laborManDay: 6.5,
        unitPrice: 170000, invoiceGrossAmount: 0, laborGrossAmount: 1105000,
        statementTaxAmounts: {
            pension: 0, health: 0, care: 0, employment: 0, incomeTax: 0, residentTax: 0,
            businessIncomeTax: 0, businessResidentTax: 0, isWithholdingTarget: false,
        },
    };
    const onComputedAmountsChange = jest.fn();
    const props = { payrollConfig: null, withholdingThreshold: 7, applyBusinessIncome: true, onComputedAmountsChange };
    const { rerender } = render(<MonthlyAdvanceLedger {...props} rows={[row]} />);
    fireEvent.click(screen.getByRole('button', { name: '전체 노무' }));
    expect(onComputedAmountsChange.mock.calls.slice(-1)[0][0][0].personalNet).toBe(1105000);

    rerender(<MonthlyAdvanceLedger {...props} rows={[{
        ...row,
        statementTaxAmounts: { ...row.statementTaxAmounts!, businessIncomeTax: 33150, businessResidentTax: 3315 },
    }]} />);
    expect(onComputedAmountsChange.mock.calls.slice(-1)[0][0][0].personalNet).toBe(1068535);
    expect(screen.getAllByText('1,068,535').length).toBeGreaterThan(0);
});
