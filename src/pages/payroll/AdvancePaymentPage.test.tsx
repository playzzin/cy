import ToastViewport from '../../components/common/ToastViewport';
import { toastStore } from '../../utils/toast';
import { dailyReportService } from '../../services/dailyReportService';
import { advancePaymentService } from '../../services/advancePaymentService';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
        saveAdvancePayment: jest.fn(),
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

it('가불 일부 저장 실패 시 실패 행과 사유를 남기고 재저장 후 해제한다', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 384 });
    toastStore.reset();
    const loadConfig = jest.spyOn(payrollConfigService, 'getConfigFromServer').mockResolvedValue(payrollConfigService.getConfig());
    const workers = ['a', 'b'].map(id => ({ id: 'worker-' + id, name: '검증' + id, teamId: 'team-a', salaryModel: '일급제' }));
    jest.mocked(manpowerService.getWorkers).mockResolvedValue(workers);
    const getReports = jest.spyOn(dailyReportService, 'getReportsByRange');
    getReports.mockResolvedValue([{
        date: '2026-12-01', teamId: 'team-a', siteId: 'site-a', totalManDay: 2,
        workers: workers.map(worker => ({
            workerId: worker.id, name: worker.name, status: 'attendance' as const,
            salaryModel: '일급제', manDay: 1, unitPrice: 200000, amount: 200000
        }))
    }]);
    const save = advancePaymentService.saveAdvancePayment as jest.Mock;
    save.mockImplementation(async (row) => {
        if (row.workerId === 'worker-b') throw new Error('가상 실패 사유');
    });
    try {
        render(<MemoryRouter initialEntries={['/payroll/advance-payment?teamId=team-a&yearMonth=2026-12']}
            future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <AdvancePaymentPage /><ToastViewport />
        </MemoryRouter>);
        for (const worker of workers) {
            fireEvent.change(await screen.findByLabelText(worker.name + ' 메모'), { target: { value: '검증 메모' } });
        }
        fireEvent.click(screen.getByRole('button', { name: '변경사항 저장' }));
        const toast = await screen.findByRole('alert');
        expect(toast).toHaveTextContent('저장 1건 · 실패 1건');
        expect(toast).not.toHaveTextContent('검증b');
        expect(screen.getByText(/가상 실패 사유/)).toBeVisible();
        expect(screen.getByLabelText('검증b 메모')).toHaveValue('검증 메모');
        save.mockResolvedValue(undefined);
        fireEvent.click(screen.getByRole('button', { name: '변경사항 저장' }));
        expect(await screen.findByText('가불·공제 내역 2건을 저장했습니다.')).toBeVisible();
        expect(screen.queryByText(/가상 실패 사유/)).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
    } finally {
        getReports.mockRestore();
        loadConfig.mockRestore();
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    }
});
