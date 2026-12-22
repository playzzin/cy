import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SystemManagementPage from './SystemManagementPage';
import DataManagementSection from '../settings/DataManagementSection';
import { dailyReportService } from '../../services/dailyReportService';
import { manpowerService } from '../../services/manpowerService';
import { teamService } from '../../services/teamService';
import { siteService } from '../../services/siteService';
import { companyService } from '../../services/companyService';
import { dispatchService } from '../../services/dispatchService';

jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn() }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: {
    updateReport: jest.fn(), addReport: jest.fn(), getAllReports: jest.fn(), deleteReports: jest.fn(),
} }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: {
    getWorkers: jest.fn(), deleteWorker: jest.fn(), deleteWorkers: jest.fn(),
} }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: jest.fn(), deleteTeam: jest.fn() } }));
jest.mock('../../services/siteService', () => ({ siteService: { getSites: jest.fn() } }));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: jest.fn() } }));
jest.mock('../../services/dispatchService', () => ({ dispatchService: { getAllDispatches: jest.fn() } }));
jest.mock('../../services/coreMigrationService', () => ({ coreMigrationService: {} }));
jest.mock('../../services/backupService', () => ({ fetchCollectionData: jest.fn() }));

const report = {
    id: 'report', teamId: 'team', siteId: 'site', date: '2026-01-27', totalManDay: 1,
    workers: [{ workerId: 'worker', name: '검증작업자', manDay: 1 }],
};
const originalLocation = Object.getOwnPropertyDescriptor(window, 'location')!;
const getReports = dailyReportService.getAllReports as jest.Mock;
const updateReport = dailyReportService.updateReport as jest.Mock;
const deleteReports = dailyReportService.deleteReports as jest.Mock;

beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(window, 'location', { configurable: true, value: { reload: jest.fn() } });
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    jest.spyOn(window, 'alert').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([{ id: 'worker' }]);
    (teamService.getTeams as jest.Mock).mockResolvedValue([{ id: 'team' }]);
    (siteService.getSites as jest.Mock).mockResolvedValue([]);
    (companyService.getCompanies as jest.Mock).mockResolvedValue([]);
    (dispatchService.getAllDispatches as jest.Mock).mockResolvedValue([]);
});

afterEach(() => {
    Object.defineProperty(window, 'location', originalLocation);
    jest.restoreAllMocks();
});

describe.each([
    { page: '시스템 관리', Component: SystemManagementPage, key: 'dailyReports' },
    { page: '설정 데이터 관리', Component: DataManagementSection, key: 'daily_reports' },
])('$page', ({ Component, key }) => {
    function upload() {
        const backup = {
            exportedAt: '2026-01-28', workers: [], teams: [], sites: [],
            [key]: [report], metadata: { collections: [key] },
        };
        const file = new File([JSON.stringify(backup)], 'fixture.json', { type: 'application/json' });
        render(<Component />);
        fireEvent.change(screen.getByLabelText('백업 파일 업로드'), { target: { files: [file] } });
    }

    function initialize() {
        render(<Component />);
        fireEvent.click(screen.getByRole('button', { name: /^시스템 초기화/ }));
    }

    test.each(['functions/aborted', 'functions/permission-denied', 'functions/unavailable', 'not-found', undefined])(
        '일보 복구 실패(%s) 시 추가 문서를 만들지 않는다', async code => {
            const error = Object.assign(new Error('가상 수정 실패'), { code });
            updateReport.mockRejectedValueOnce(error);
            upload();
            await waitFor(() => expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('가상 수정 실패')));
            expect(updateReport).toHaveBeenCalledTimes(1);
            expect(dailyReportService.addReport).not.toHaveBeenCalled();
            expect(window.location.reload).not.toHaveBeenCalled();
        }
    );

    test('서버에서 원본 부재를 확인한 경우에만 기존 복구 경로로 한 번 추가한다', async () => {
        updateReport.mockRejectedValueOnce({ code: 'functions/not-found' });
        upload();
        await waitFor(() => expect(window.location.reload).toHaveBeenCalledTimes(1));
        expect(updateReport).toHaveBeenCalledWith(report.id, expect.objectContaining({ workers: report.workers }));
        expect(dailyReportService.addReport).toHaveBeenCalledTimes(1);
        expect(dailyReportService.addReport).toHaveBeenCalledWith({ ...report, legacyId: report.id, id: undefined });
    });

    test('일보 삭제는 각 묶음의 ID와 원본을 함께 보내고 한 묶음이라도 실패하면 기준 정보를 보존한다', async () => {
        const originals = Array.from({ length: 101 }, (_, i) => ({ ...report, id: `report-${i}` }));
        getReports.mockResolvedValueOnce(originals);
        deleteReports.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('가상 삭제 충돌'));
        initialize();
        await waitFor(() => expect(window.alert).toHaveBeenCalledWith(expect.stringMatching(/초기화 중 오류/)));
        expect(deleteReports).toHaveBeenCalledTimes(2);
        expect(deleteReports).toHaveBeenNthCalledWith(1, originals.slice(0, 100).map(r => r.id), originals.slice(0, 100));
        expect(deleteReports).toHaveBeenNthCalledWith(2, [originals[100].id], [originals[100]]);
        expect(dispatchService.getAllDispatches).not.toHaveBeenCalled();
        expect(manpowerService.getWorkers).not.toHaveBeenCalled();
        expect(teamService.getTeams).not.toHaveBeenCalled();
        expect(siteService.getSites).not.toHaveBeenCalled();
        expect(companyService.getCompanies).not.toHaveBeenCalled();
        expect(window.location.reload).not.toHaveBeenCalled();
    });

    test.each([undefined, ' ', report.id])('원본 ID 누락 또는 중복(%s)은 삭제 전에 감지한다', async id => {
        getReports.mockResolvedValueOnce([report, { ...report, id }]);
        initialize();
        await waitFor(() => expect(window.alert).toHaveBeenCalledWith(expect.stringMatching(/초기화 중 오류/)));
        expect(deleteReports).not.toHaveBeenCalled();
        expect(manpowerService.getWorkers).not.toHaveBeenCalled();
        expect(teamService.getTeams).not.toHaveBeenCalled();
    });

    test('일보 삭제가 성공하면 작업자와 팀 초기화를 계속한다', async () => {
        getReports.mockResolvedValueOnce([report]);
        initialize();
        await waitFor(() => expect(window.location.reload).toHaveBeenCalledTimes(1));
        expect(deleteReports).toHaveBeenCalledWith([report.id], [report]);
        expect(deleteReports.mock.invocationCallOrder[0]).toBeLessThan((manpowerService.getWorkers as jest.Mock).mock.invocationCallOrder[0]);
        expect(teamService.deleteTeam).toHaveBeenCalledWith('team');
    });
});
