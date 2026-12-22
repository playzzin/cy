import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { buildOrganization } from '../organizationModel';
import { dailyReportService } from '../../../services/dailyReportService';
import OutputView from './OutputView';
import { monthWindow, shiftMonth, todayKorea } from './outputModel';

jest.mock('../../../services/dailyReportService', () => ({ dailyReportService: { getReportsByRange: jest.fn() } }));
const getReports = dailyReportService.getReportsByRange as jest.Mock;
const company = buildOrganization({
    companies: [{ id: 'co', code: 'cy', name: '가상회사', type: '시공사' }],
    teams: ['red', 'blue'].map((id) => ({ id, name: id, companyId: 'co', type: '시공팀', status: 'active' as const })),
    sites: [],
    workers: [],
})[0];
const props = {
    company,
    teamId: '',
    loadingSources: false,
    revision: 0,
    includeEstimates: true,
    setEstimates: jest.fn(),
    selection: '',
    select: jest.fn(),
    metro: false,
    zoom: jest.fn(),
    playing: true,
    onPlay: jest.fn(),
    replay: 0,
};
const month = todayKorea().slice(0, 7);
const report = (period: string, day: string, manDay: number) => ({
    id: day,
    date: period + '-' + day,
    siteId: 'id',
    siteAddress: '경기 안산시 비공개로 123',
    teamId: 'red',
    siteName: '가상 현장',
    workers: [{ workerId: 'x', manDay, name: '이름비공개', status: 'attendance' }],
});
beforeEach(() => {
    getReports.mockReset();
});
const total = () => screen.getByRole('group', { name: '선택 기간 출력 합계' });
it('reads only one month and switches day, metric and team without extra report reads or identity exposure', async () => {
    getReports.mockResolvedValue([report(month, '01', 2), report(month, '03', 3)]);
    const { container, rerender } = render(<OutputView {...props} />);
    await waitFor(() => expect(total()).toHaveTextContent(/^5공수/));
    expect(getReports).toHaveBeenCalledWith(month + '-01', monthWindow(month).endDate);
    expect(container).not.toHaveTextContent(/이름비공개|비공개로/);
    fireEvent.click(screen.getByRole('button', { name: /월 1일 · 2공수/ }));
    expect(total()).toHaveTextContent(/^2공수/);
    fireEvent.click(screen.getByRole('button', { name: '다음날' }));
    expect(total()).toHaveTextContent('0');
    expect(screen.getByText('이 기간에 출력 기록이 없습니다.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '월 전체' }));
    fireEvent.click(screen.getByRole('button', { name: '실인원' }));
    expect(total()).toHaveTextContent(/^1명/);
    rerender(<OutputView {...props} teamId="blue" />);
    expect(total()).toHaveTextContent('0');
    expect(getReports).toHaveBeenCalledTimes(1);
});
it('clears stale results and discards late responses when months change', async () => {
    let resolvePrevious!: (v: ReturnType<typeof report>[]) => void;
    getReports
        .mockResolvedValueOnce([report(month, '01', 5)])
        .mockReturnValueOnce(
            new Promise((resolve) => {
                resolvePrevious = resolve;
            }),
        )
        .mockResolvedValueOnce([report(month, '01', 7)]);
    render(<OutputView {...props} />);
    await waitFor(() => expect(total()).toHaveTextContent(/^5공수/));
    fireEvent.click(screen.getByLabelText('이전 달'));
    expect(screen.queryByRole('group', { name: '선택 기간 출력 합계' })).toBeNull();
    await waitFor(() => expect(getReports).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByLabelText('다음 달'));
    await waitFor(() => expect(total()).toHaveTextContent(/^7공수/));
    await act(async () => {
        resolvePrevious([report(shiftMonth(month, -1), '01', 99)]);
    });
    expect(total()).toHaveTextContent(/^7공수/);
});
it('waits for sources and allows retry on failure', async () => {
    getReports.mockRejectedValueOnce(new Error('denied')).mockResolvedValueOnce([]);
    const { rerender } = render(<OutputView {...props} loadingSources />);
    expect(getReports).not.toHaveBeenCalled();
    rerender(<OutputView {...props} />);
    const retry = await screen.findByRole('button', { name: '일보 다시 조회' });
    fireEvent.click(retry);
    expect(await screen.findByText('이 기간에 출력 기록이 없습니다.')).toBeVisible();
    expect(getReports).toHaveBeenCalledTimes(2);
});

it('previews ranked regions without changing the period, totals or report read count', async () => {
    jest.useFakeTimers('modern');
    try {
        getReports.mockResolvedValue([report(month, '01', 3), {
            ...report(month, '03', 2), siteId: 'other', siteAddress: '서울 마포구',
        }]);
        render(<OutputView {...props} />);
        await waitFor(() => expect(total()).toHaveTextContent(/^5공수/));
        const automatic = screen.getByRole('button', { name: '출력 지역 자동 강조' });
        expect(automatic).toHaveAttribute('aria-pressed', 'true');
        act(() => { jest.advanceTimersByTime(2300); });
        expect(screen.getByText('안산시', { selector: '.af-output-feature b' })).toBeVisible();
        act(() => { jest.advanceTimersByTime(3300); });
        expect(screen.getByText('서울 마포구', { selector: '.af-output-feature b' })).toBeVisible();
        expect(total()).toHaveTextContent(/^5공수/);
        fireEvent.click(automatic);
        expect(automatic).toHaveAttribute('aria-pressed', 'false');
        expect(screen.queryByText('서울 마포구', { selector: '.af-output-feature b' })).toBeNull();
        expect(getReports).toHaveBeenCalledTimes(1);
    } finally {
        jest.useRealTimers();
    }
});
