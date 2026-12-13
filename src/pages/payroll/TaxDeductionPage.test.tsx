import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
    };
});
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
    fireEvent.click(screen.getByRole('button', { name: '설명' }));
    expect(screen.getByRole('dialog', { name: '공제 산정 기준' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '설명 닫기' }));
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

it('설명은 현재 필터의 근무 내역과 여섯 공제 항목을 그대로 보여주고 재조회하지 않는다', async () => {
    mount('&teamId=t');
    const toggle = await screen.findByRole('button', { name: /조회 조건/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '설명' }));
    const guide = within(screen.getByRole('dialog'));
    expect(guide.getByText('167,248원')).toBeTruthy();
    fireEvent.click(guide.getByRole('button', { name: '계산 과정' }));
    expect(guide.getAllByRole('option')).toHaveLength(1);
    expect(guide.getByText('근무 내역 8건')).toBeTruthy();
    for (const value of ['76,000', '57,520', '7,448', '14,400', '400,000', '24,000', '10,800', '1,080']) {
        expect(guide.getByText(value + '원', { selector: 'dd' })).toBeTruthy();
    }
    expect(guide.getByText('167,248원')).toBeTruthy();
    fireEvent.click(guide.getByRole('button', { name: '공식 근거' }));
    expect(guide.getByText(/12.95%.*13.14%/)).toBeTruthy();
    expect(guide.getByRole('link', { name: /국민연금공단/ }).getAttribute('href')).toMatch(/^https:\/\/www\.nps\.or\.kr\//);
    fireEvent.click(guide.getByRole('button', { name: '설명 닫기' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((screen.getByRole('combobox', { name: '팀' }) as HTMLSelectElement).value).toBe('t');
    expect(daily).toHaveBeenCalledTimes(1);
});

it('근로자를 바꾸면 해당 행의 금액으로 설명하고 빈 달의 예시는 실제 합계와 분리한다', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: '설명' }));
    fireEvent.click(screen.getByRole('button', { name: '계산 과정' }));
    const picker = screen.getByRole('combobox', { name: '근로자별 계산 내역' });
    fireEvent.change(picker, { target: { value: '1' } });
    expect(screen.getByText('2,400,000원', { selector: '.tdg-days b' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '설명 닫기' }));
    fireEvent.click(screen.getByLabelText('이전 달'));
    await screen.findByText(/이 달에는 8일/);
    fireEvent.click(screen.getByRole('button', { name: '설명' }));
    fireEvent.click(screen.getByRole('button', { name: '계산 과정' }));
    expect(screen.getByText(/예시를 보여 드립니다/)).toBeTruthy();
    expect(screen.getByText('0', { selector: '.tdm-main strong' })).toBeTruthy();
    expect((screen.getByRole('button', { name: '엑셀 저장' }) as HTMLButtonElement).disabled).toBe(true);
});

it('조회 조건으로 한 팀만 남겨도 자격을 판단한 현장 전체 날짜와 그 팀의 노무비를 구분한다', async () => {
    const entries = records('2026-12').filter(row => row.siteId === 's')
        .map((row, index) => ({ ...row, teamId: index < 5 ? 't' : 'u' }));
    daily.mockResolvedValueOnce(entries);
    mount('&teamId=u');
    fireEvent.click(await screen.findByRole('button', { name: '설명' }));
    fireEvent.click(screen.getByRole('button', { name: '계산 과정' }));
    const guide = within(screen.getByRole('dialog'));
    expect(guide.getByText(/현장 8일 · 이 팀 3일/)).toBeTruthy();
    expect(guide.getByText(/1, 2, 3, 4, 5, 6, 7, 8일입니다/)).toBeTruthy();
    expect(guide.getByText('600,000원', { selector: '.tdg-days b' })).toBeTruthy();
    expect(guide.getByText('150,000원', { selector: 'dd' })).toBeTruthy();
    expect(guide.getAllByRole('option')).toHaveLength(1);
});
