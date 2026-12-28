import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import PublicOrganization from './PublicOrganization';
import { organizationPreview } from './organizationPreview';
import { dailyReportService } from '../../services/dailyReportService';

jest.mock('../../config/deploymentEnvironment', () => ({ isStaging: false }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { getReportsByRange: jest.fn() } }));
const originalFetch = global.fetch;
afterEach(() => {
    global.fetch = originalFetch;
    window.history.replaceState({}, '', '/');
});

it('공개본이 없거나 잘못되어도 ERP 조회로 전환하지 않고 다시 불러올 수 있다', async () => {
    const source = organizationPreview();
    const invalid = { ...source, groups: source.groups.map(group => ({ ...group, published: undefined })) };
    const get = jest.fn()
        .mockResolvedValueOnce({ ok: true, json: async () => invalid })
        .mockResolvedValueOnce({ ok: true, json: async () => source })
        .mockResolvedValueOnce({ ok: false });
    global.fetch = get;
    window.history.replaceState({}, '', '/company/organization#flow-output');
    render(<PublicOrganization />);
    expect(screen.getByRole('status', { name: '청연ENG ERP 로딩 중' })).toHaveTextContent('네트워크를 불러오고 있습니다');
    expect(await screen.findByRole('alert')).toHaveTextContent('연결 상태');
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByRole('heading', { name: '네트워크' })).toBeVisible();
    expect(screen.queryByText('네트워크를 불러오고 있습니다')).toBeNull();
    expect(await screen.findByLabelText('출력일보 조회 월')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '조직 정보 새로고침' }));
    expect(await screen.findByText(/이전 자료를 표시합니다/)).toBeVisible();
    expect(screen.getByRole('button', { name: '오르빗' })).toBeVisible();
    expect(get).toHaveBeenCalledTimes(3);
    for (const [url, options] of get.mock.calls) {
        expect(url).toContain('/o/public%2Fcompany%2Forganization-v1.json?alt=media');
        expect(options.credentials).toBe('omit');
    }
    expect(dailyReportService.getReportsByRange).not.toHaveBeenCalled();
});
