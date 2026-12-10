import '@testing-library/jest-dom';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdvancePaymentPage from './AdvancePaymentPage';
import { manpowerService } from '../../services/manpowerService';
import { payrollConfigService } from '../../services/payrollConfigService';

jest.mock('../../contexts/AuthContext', () => {
    const currentUser = { uid: 'admin' };
    return { useAuth: () => ({ currentUser }) };
});
jest.mock('../../services/userService', () => ({ userService: { getUser: async () => ({ role: 'admin' }) } }));
jest.mock('../../services/teamService', () => ({
    teamService: { getTeams: async () => [{ id: 'team-a', name: '가상 A팀', companyId: 'company-a' }] }
}));
jest.mock('../../services/companyService', () => ({
    companyService: { getCompaniesByType: async () => [{ id: 'company-a', name: '가상 시공사' }] }
}));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: jest.fn() } }));
jest.mock('../../services/dailyReportService', () => ({
    dailyReportService: {
        getReportsByRange: async () => [{
            date: '2026-12-01', teamId: 'team-a', siteId: 'site-a',
            workers: [{ workerId: 'worker-a', salaryModel: '일급제', manDay: 1, unitPrice: 200000, amount: 200000 }]
        }]
    }
}));
jest.mock('../../services/siteService', () => ({ siteService: { getSites: async () => [] } }));
jest.mock('../../services/accommodationBillingService', () => ({
    accommodationBillingService: { getBillingDocuments: async () => [] }
}));
jest.mock('../../services/accommodationService', () => ({
    accommodationService: {
        listAllAccommodations: async () => [],
        getAssignments: async () => [],
        getMonthlyLedger: async () => []
    }
}));
jest.mock('../../services/accommodationBillingTargetService', () => ({
    accommodationBillingTargetService: { listTargets: async () => [] }
}));
jest.mock('../../services/vehicleBillingService', () => ({
    vehicleBillingService: {
        getBillingsByMonth: async () => [{
            issuedToType: 'worker',
            issuedToWorkerId: 'worker-a',
            status: 'CONFIRMED',
            lineItems: [{ category: 'FINE', amount: 25000 }]
        }]
    }
}));
jest.mock('../../services/advancePaymentService', () => ({
    advancePaymentService: {
        getAdvancePayments: async () => [{
            workerId: 'worker-a', workerName: '가상 작업자', teamId: 'team-a',
            yearMonth: '2026-12', salaryModel: '일급제', fines: 25000, totalDeduction: 25000
        }]
    }
}));
jest.mock('../../services/firestoreCrudCompat', () => ({
    listAllSettings: async () => ({ data: { settings: [] } }),
    createSetting: async () => undefined
}));

it('공제 설정이 늦게 도착해도 자동 조회에서 읽기 전용 과태료와 합계를 함께 표시한다', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 384 });
    let finishConfig!: () => void;
    const pendingConfig = new Promise<void>((resolve) => { finishConfig = resolve; });
    const loadConfig = jest.spyOn(payrollConfigService, 'getConfigFromServer').mockImplementation(async () => {
        await pendingConfig;
        return payrollConfigService.getConfig();
    });

    let finishWorkers!: () => void;
    const pendingWorkers = new Promise<void>((resolve) => { finishWorkers = resolve; });
    const getWorkers = jest.mocked(manpowerService.getWorkers).mockImplementation(async () => {
        await pendingWorkers;
        return [{ id: 'worker-a', name: '가상 작업자', teamId: 'team-a', salaryModel: '일급제' }];
    });

    try {
        render(
            <MemoryRouter initialEntries={['/payroll/advance-payment?teamId=team-a&yearMonth=2026-12']}
                future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                <AdvancePaymentPage />
            </MemoryRouter>
        );
        await waitFor(() => expect(screen.getByRole('button', { name: '가상 A팀' })).toHaveAttribute('aria-pressed', 'true'));
        const searchesBeforeConfig = getWorkers.mock.calls.length;

        await act(async () => { finishConfig(); });
        await act(async () => { finishWorkers(); });

        const fine = await screen.findByRole('textbox', { name: 'fines 자동 반영 금액' });
        expect(fine).toHaveValue('25,000');
        expect(fine).toHaveAttribute('readonly');
        expect(within(screen.getByLabelText('조회 목록 합계')).getByText('25,000')).toBeInTheDocument();
        const table = within(screen.getByRole('table'));
        expect(table.getByText('25,000', { selector: '.advance-row-total' })).toBeInTheDocument();
        expect(table.getByText('25,000', { selector: '.advance-grand-total' })).toBeInTheDocument();
        expect(searchesBeforeConfig).toBe(0);
        expect(getWorkers).toHaveBeenCalledTimes(1);
    } finally {
        loadConfig.mockRestore();
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    }
});
