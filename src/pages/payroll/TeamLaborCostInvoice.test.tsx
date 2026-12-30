import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { payrollService } from '../../services/payrollService';
import TeamLaborCostInvoice from './TeamLaborCostInvoice';

jest.mock('sweetalert2', () => ({ fire: jest.fn() }));
jest.mock('../../services/teamService', () => ({
    teamService: { getTeams: async () => [{ id: 't', companyId: 'c', name: '가상 시공팀' }] }
}));
jest.mock('../../services/companyService', () => ({
    companyService: { getCompaniesByType: async () => [{ id: 'c', name: '가상 시공사' }] }
}));
jest.mock('../../services/payrollConfigService', () => ({
    payrollConfigService: {
        getConfig: async () => ({
            taxRate: 0.033,
            insuranceConfig: { thresholdDays: 8, pensionRate: 0.045, healthRate: 0.03545, careRateOfHealth: 0.1295, employmentRate: 0.009 },
            deductionItems: [
                { id: 'accommodation', label: '숙소비', order: 0, isActive: true },
                { id: 'demo', label: '장비 구입비', order: 1, isActive: true }
            ]
        })
    }
}));
jest.mock('../../services/payrollService', () => ({
    payrollService: {
        getPayrollData: async () => [
            { id: 'first', name: '가상 작업자', gongsu: { total: 25.5 }, grossPay: 5737500, unitPrice: 225000 },
            { id: 'other', workerId: 'other', name: '가상 동료', gongsu: { total: 3 }, grossPay: 600000, unitPrice: 200000 }
        ]
    }
}));
jest.mock('../../services/advancePaymentService', () => ({
    advancePaymentService: {
        getAdvancePayments: async () => [{ workerId: 'first', accommodation: 100000, items: { demo: 12345 } }]
    }
}));

test('급여 상세와 합계를 개별로 열고 닫아도 재조회 없이 변경된 공제와 실지급액을 유지한다', async () => {
    const load = jest.spyOn(payrollService, 'getPayrollData');
    render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><TeamLaborCostInvoice /></MemoryRouter>);
    await screen.findByRole('option', { name: '가상 시공팀' });
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    const ledger = within(await screen.findByRole('table', { name: '팀별 급여 내역' }));
    const first = await ledger.findByRole('button', { name: '가상 작업자 공수·공제 상세 보기' });
    const total = ledger.getByRole('button', { name: '합계 공수·공제 상세 보기' });
    expect(ledger.getByText('5,548,163')).toHaveAttribute('data-summary', 'net');
    fireEvent.click(first);
    expect(first).toHaveAttribute('aria-expanded', 'true');
    expect(total).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: '4대보험' }));
    fireEvent.click(screen.getByRole('button', { name: '분리신고' }));
    fireEvent.click(screen.getByRole('button', { name: '가불 적용' }));
    expect(await ledger.findByText('5,325,946')).toHaveAttribute('data-summary', 'net');
    // 분리신고로 작업자 순서가 달라져도 선택한 작업자의 상세가 열려 있어야 한다.
    expect(ledger.getByRole('button', { name: '가상 작업자 공수·공제 상세 접기' })).toBe(first);
    fireEvent.click(first);
    fireEvent.click(total);
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(total).toHaveAttribute('aria-expanded', 'true');
    expect(ledger.getByText('5,925,946')).toHaveAttribute('data-summary', 'net');
    expect(ledger.getAllByText('12,345')).toHaveLength(2);
    expect(load).toHaveBeenCalledTimes(1);
    load.mockRestore();
});
