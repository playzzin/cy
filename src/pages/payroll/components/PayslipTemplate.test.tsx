import React from 'react';
import { render, screen } from '@testing-library/react';
import { PayslipTemplate } from './PayslipTemplate';
import type { PaymentData } from '../types/payroll';

const paymentData: PaymentData = {
    id: '2026-07__worker-1__월급제',
    workerId: 'worker-1',
    workerName: '홍길동',
    idNumber: '',
    teamId: 'team-1',
    teamName: '테스트팀',
    companyId: 'company-1',
    companyName: '기존 시공사',
    month: '2026-07',
    unitPrice: 100000,
    totalManDay: 1,
    grossAmount: 100000,
    totalDeduction: 0,
    totalAmount: 100000,
    invoiceManDay: 1,
    invoiceGrossAmount: 100000,
    invoiceNetAmount: 100000,
    laborManDay: 0,
    laborGrossAmount: 0,
    laborNetAmount: 0,
    workEntries: [],
    deductionBreakdown: {
        standardLines: [],
        additionalLines: [],
        totalStandard: 0,
        totalAdditional: 0,
        total: 0,
        hasData: false,
    },
    taxBreakdown: {
        standardLines: [],
        additionalLines: [],
        totalStandard: 0,
        totalAdditional: 0,
        total: 0,
        hasData: false,
    },
    taxRateSnapshot: {
        pensionRate: 0,
        healthRate: 0,
        longtermRate: 0,
        employmentRate: 0,
        incomeTaxRate: 0,
        residentTaxRate: 0,
    },
    displayContent: '',
    bankCode: '',
    bankName: '',
    accountNumber: '',
    accountHolder: '',
    isValid: true,
    errors: {},
};

describe('PayslipTemplate', () => {
    it('음수 기타·세금 정정이 있어도 명세서에 상세와 환급 부호를 표시한다', () => {
        const detail = (label: string, amount: number) => ({
            standardLines: [{ label, amount }], additionalLines: [], total: amount, hasData: true,
        });
        render(<PayslipTemplate data={{
            ...paymentData, deductionBreakdown: detail('기타', -9000), taxBreakdown: detail('세금 정정', -1000),
            totalDeduction: -10000, totalAmount: 110000,
        }} month="2026-07" />);
        expect(screen.getByText('기타')).toBeTruthy();
        expect(screen.queryByText(/--1,000원/)).toBeNull();
        expect(screen.getAllByText('+1,000원')).toHaveLength(2);
        expect(screen.getByText('+10,000원')).toBeTruthy();
    });

    it('등록된 계좌번호는 그대로 표시하고 등록된 0% 세율을 누락으로 안내하지 않는다', () => {
        render(<PayslipTemplate data={{ ...paymentData, accountNumber: '012-345-678901' }} month="2026-07" />);
        expect(screen.getByText('012-345-678901')).toBeTruthy();
        expect(screen.queryByText('세율 정보가 없습니다.')).toBeNull();
    });

    it.each([undefined, {}])('계좌와 세율이 없으면 명세서에 누락 안내를 포함한다 (%p)', (snapshot) => {
        render(<PayslipTemplate data={{ ...paymentData, accountNumber: ' ', taxRateSnapshot: snapshot as PaymentData['taxRateSnapshot'] }} month="2026-07" />);
        expect(screen.getByText('계좌번호가 없습니다.')).toBeTruthy();
        expect(screen.getByText('세율 정보가 없습니다.')).toBeTruthy();
        expect(screen.getAllByText('100,000원').length).toBeGreaterThan(0);
    });

    it('선택한 시공사 상호를 기존 데이터보다 우선 표시한다', () => {
        render(
            <PayslipTemplate
                data={paymentData}
                month="2026-07"
                contractorName="새로운 사업자"
            />
        );

        expect(screen.getByText('새로운 사업자')).toBeTruthy();
        expect(screen.queryByText('기존 시공사')).toBeNull();
    });
});
