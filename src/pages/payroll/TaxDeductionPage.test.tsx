import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TaxDeductionPage from './TaxDeductionPage';
import { monthlyPayrollSettlementService } from '../../services/monthlyPayrollSettlementService';
import { dailyReportService } from '../../services/dailyReportService';

jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'qa' } }) }));
jest.mock('../../services/monthlyPayrollSettlementService', () => ({ monthlyPayrollSettlementService: { getSettlementsByMonth: jest.fn() } }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { getReportsByRange: jest.fn() } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: async () => [
    { id: 'w', name: '가상근로자', salaryModel: '일급제' }, { id: 'v', name: '추가근로자', salaryModel: '월급제' },
] } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: async () => [{ id: 't', name: '시공팀' }, { id: 'u', name: '지원팀' }] } }));
jest.mock('../../services/siteService', () => ({ siteService: { getSites: async () => [
    { id: 's', name: '가현장', paymentMethod: '노무', clientCompanyId: 'a', constructorCompanyId: 'builder' },
    { id: 'b', name: '나현장', paymentMethod: '노무', clientCompanyId: 'z', constructorCompanyId: 'builder' },
] } }));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: async () => [{ id: 'a', name: '가건설' }, { id: 'z', name: '나건설' }, { id: 'builder', name: '별도시공사' }] } }));
jest.mock('../../services/payrollConfigService', () => ({ payrollConfigService: { getConfigReadOnly: async () => ({
    insuranceConfig: { pensionRate: .0475, healthRate: .03595, careRateOfHealth: .1295, employmentRate: .009 },
}) } }));
const settlements = monthlyPayrollSettlementService.getSettlementsByMonth as jest.Mock;
const daily = dailyReportService.getReportsByRange as jest.Mock;
const records = (month: string) => ['s', 'b'].flatMap((siteId, i) => Array.from({ length: 8 }, (_, j) => ({
    date: month + '-0' + (j + 1), siteId, teamId: i ? 'u' : 't', workers: [
        { workerId: i ? 'v' : 'w', unitPrice: i ? 300000 : 200000, manDay: 1 },
    ],
})));
function mount(extra = '') {
    return render(<MemoryRouter initialEntries={['/payroll/tax-deductions?yearMonth=2026-12' + extra]}><TaxDeductionPage /></MemoryRouter>);
}
beforeEach(() => {
    jest.clearAllMocks();
    settlements.mockResolvedValue([]);
    daily.mockResolvedValue(records('2026-12'));
});

it('통합급여의 월과 팀을 이어받고 그룹과 필터 변경에는 일보를 재조회하지 않는다', async () => {
    mount('&teamId=t');
    await screen.findByText('가건설', { selector: 'b' });
    expect(daily).toHaveBeenCalledWith('2026-12-01', '2026-12-31');
    expect(screen.queryByText('나건설', { selector: 'b' })).toBeNull();
    fireEvent.click(screen.getByText('가건설', { selector: 'b' }));
    fireEvent.click(screen.getByText('가상근로자'));
    expect(screen.getByText(/근무일 1, 2, 3, 4, 5, 6, 7, 8일/)).toBeTruthy();
    expect(screen.getByText('공제 167,248원')).toBeTruthy();
    fireEvent.click(screen.getByText('공제 산정 기준'));
    expect(screen.queryByText(/회사 별도 부담|회사 고용안정|산재보험|회사 요율/)).toBeNull();
    expect(screen.getByText('155,368', { selector: '.tdm-totals strong' })).toBeTruthy();
    expect(screen.getByText('11,880', { selector: '.tdm-totals strong' })).toBeTruthy();
    fireEvent.click(screen.getByText('조건 초기화'));
    fireEvent.click(screen.getByText('현장별'));
    expect(screen.getByText('나현장', { selector: 'b' })).toBeTruthy();
    fireEvent.click(screen.getByText('팀별'));
    expect(screen.getByText('시공팀', { selector: 'b' })).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('이름 검색'), { target: { value: '추가' } });
    expect(screen.getByText('지원팀', { selector: 'b' })).toBeTruthy();
    expect(screen.queryByText('시공팀', { selector: 'b' })).toBeNull();
    expect(daily).toHaveBeenCalledTimes(1);
});

it('건설사별 탭은 현장의 발주사로 구분하고 발주사 선택을 현장별 조회에 유지한다', async () => {
    mount();
    await screen.findByText('건설사별');
    const client = screen.getByRole('combobox', { name: '건설사(발주사)' });
    expect(screen.queryByText('별도시공사')).toBeNull();
    expect(screen.getByText('가건설', { selector: 'b' })).toBeTruthy();
    expect(screen.getByText('나건설', { selector: 'b' })).toBeTruthy();
    fireEvent.change(client, { target: { value: 'a' } });
    expect(screen.queryByText('나건설', { selector: 'b' })).toBeNull();
    fireEvent.click(screen.getByText('현장별'));
    expect(screen.getByText('가현장', { selector: 'b' })).toBeTruthy();
    expect(screen.queryByText('나현장', { selector: 'b' })).toBeNull();
    expect(daily).toHaveBeenCalledTimes(1);
});

it('월 이동 시에도 비교 중인 팀과 현장별 집계 기준을 유지한다', async () => {
    daily.mockResolvedValueOnce(records('2026-12')).mockResolvedValueOnce(records('2026-11'));
    mount();
    fireEvent.click(await screen.findByText('현장별'));
    fireEvent.change(screen.getByRole('combobox', { name: '팀' }), { target: { value: 'u' } });
    fireEvent.click(screen.getByLabelText('이전 달'));
    await screen.findByText('나현장', { selector: 'b' });
    expect(screen.queryByText('가현장', { selector: 'b' })).toBeNull();
    expect(daily).toHaveBeenCalledTimes(2);
});

it('권한 거부 시 일보 조회를 시작하지 않는다', async () => {
    settlements.mockRejectedValueOnce({ code: 'permission-denied' });
    mount();
    expect((await screen.findByRole('alert')).textContent).toContain('조회 권한');
    expect(daily).not.toHaveBeenCalled();
});

it('월을 바꾸면 전월 금액과 늦은 응답이 다음 월을 덮지 않는다', async () => {
    let finish!: (data: unknown) => void;
    daily.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce([]);
    mount();
    await waitFor(() => expect(daily).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByLabelText('이전 달'));
    await screen.findByText(/이 달에는 8일/);
    await act(async () => { finish(records('2026-12')); });
    expect(daily).toHaveBeenLastCalledWith('2026-11-01', '2026-11-30');
    expect(screen.queryByText('가건설', { selector: 'b' })).toBeNull();
    expect(screen.getByText(/이 달에는 8일/)).toBeTruthy();
});
