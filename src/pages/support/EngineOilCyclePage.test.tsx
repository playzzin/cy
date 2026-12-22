import ToastViewport from '../../components/common/ToastViewport';
import { toastStore } from '../../utils/toast';
import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import EngineOilCyclePage from './EngineOilCyclePage';
import { useRestrictedTeamWorkflow } from '../../routes/TeamWorkflowGate';
import { getTeamScopedRows } from '../../services/teamScopedReadService';
import { vehicleService } from '../../services/vehicleService';
import { supportSharedDataService } from '../../services/supportSharedDataService';
import { saveTeamVehicleOil } from '../../services/teamVehicleOilService';

jest.mock('../../routes/TeamWorkflowGate', () => ({ useRestrictedTeamWorkflow: jest.fn() }));
jest.mock('../../services/teamScopedReadService', () => ({ getTeamScopedRows: jest.fn() }));
jest.mock('../../services/vehicleService', () => ({ vehicleService: { getVehicles: jest.fn() } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: async () => [] } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: async () => [] } }));
jest.mock('../../services/supportSharedDataService', () => ({ supportSharedDataService: { load: jest.fn(), save: jest.fn() } }));
jest.mock('../../services/teamVehicleOilService', () => ({ saveTeamVehicleOil: jest.fn() }));

const record = { id: 'own', plate: '가상 11가1111', team: '가상 A팀', teamColor: '#123456', currentKm: 19000, lastOilKm: 10000, cycleKm: 10000 };
const openPage = () => render(<MemoryRouter><EngineOilCyclePage /></MemoryRouter>);
beforeEach(() => {
    toastStore.reset();
    jest.clearAllMocks();
    localStorage.clear();
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(true);
    (getTeamScopedRows as jest.Mock).mockResolvedValue([record]);
    (saveTeamVehicleOil as jest.Mock).mockResolvedValue(undefined);
});

test('팀장은 서버의 현재 팀 차량만 집계하고 공용 DB와 브라우저 사본을 읽거나 저장하지 않는다', async () => {
    localStorage.setItem('engine_oil_vehicle_metrics_v2', JSON.stringify({ other: { currentKm: 999 } }));
    openPage();
    await screen.findByText('조회 1 / 1대');
    expect(getTeamScopedRows).toHaveBeenCalledWith('vehicle_oil_summary');
    expect(vehicleService.getVehicles).not.toHaveBeenCalled();
    expect(supportSharedDataService.load).not.toHaveBeenCalled();
    expect(supportSharedDataService.save).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: `${record.plate} 현재거리` })).toBeInTheDocument();
    for (const name of ['전체 적용', '오일기록 초기화', '차량 관리']) {
        expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    fireEvent.change(screen.getByPlaceholderText('차량번호 또는 팀 검색'), { target: { value: '다른 팀' } });
    expect(screen.getByText('조회 0 / 1대')).toBeInTheDocument();
    expect(localStorage.getItem('engine_oil_vehicle_metrics_v2')).toContain('other');
});

test('팀장 개별 저장은 수정한 차량만 전송하며 공용 데이터 직접 저장은 하지 않는다', async () => {
    (getTeamScopedRows as jest.Mock).mockResolvedValue([record, { ...record, id: 'second', plate: '가상 22가2222' }]);
    openPage();
    await screen.findByText('조회 2 / 2대');
    const current = screen.getByRole('textbox', { name: `${record.plate} 현재거리` });
    expect(current).toHaveValue('19,000');
    expect(screen.getByRole('textbox', { name: `${record.plate} 최근교체거리` })).toHaveValue('10,000');
    fireEvent.change(current, { target: { value: '19,500' } });
    expect(current).toHaveValue('19,500');
    fireEvent.keyDown(screen.getByRole('textbox', { name: `${record.plate} 현재거리` }), { key: 'Enter' });
    await waitFor(() => expect(saveTeamVehicleOil).toHaveBeenCalledWith([{ id: 'own', currentKm: 19500, lastOilKm: 10000, cycleKm: 10000 }]));
    expect(supportSharedDataService.save).not.toHaveBeenCalled();
    expect(localStorage.getItem('engine_oil_vehicle_metrics_v2')).toBeNull();
});

test('거리 입력은 빈 값과 붙여넣기를 지원하고 일괄 저장에는 쉼표 없는 숫자를 전달한다', async () => {
    openPage();
    await screen.findByText('조회 1 / 1대');
    const current = screen.getByRole('textbox', { name: `${record.plate} 현재거리` });
    const last = screen.getByRole('textbox', { name: `${record.plate} 최근교체거리` });
    fireEvent.change(current, { target: { value: '' } });
    expect(current).toHaveValue('');
    fireEvent.change(current, { target: { value: '123456' } });
    expect(current).toHaveValue('123,456');
    fireEvent.change(last, { target: { value: '120,000' } });
    expect(last).toHaveValue('120,000');
    fireEvent.change(last, { target: { value: '120,00x' } });
    expect(last).toHaveValue('120,000');
    fireEvent.click(screen.getByRole('button', { name: '변경 1건 저장' }));
    await waitFor(() => expect(saveTeamVehicleOil).toHaveBeenCalledWith([
        { id: 'own', currentKm: 123456, lastOilKm: 120000, cycleKm: 10000 }
    ]));
    expect(current).toHaveValue('123,456');
    expect(last).toHaveValue('120,000');
    expect(await screen.findByText('130,000km')).toBeInTheDocument();
    expect(screen.getByText('6,544km')).toBeInTheDocument();
});

test('쉼표로 표시한 최근교체거리가 현재거리보다 크면 저장을 막는다', async () => {
    render(<ToastViewport />);
    openPage();
    await screen.findByText('조회 1 / 1대');
    fireEvent.change(screen.getByRole('textbox', { name: `${record.plate} 최근교체거리` }), { target: { value: '20,000' } });
    fireEvent.click(screen.getByRole('button', { name: '변경 1건 저장' }));
    expect(screen.getByText(/최근교체거리가 현재거리보다 큰 항목/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: `${record.plate} 최근교체거리` })).toHaveAccessibleDescription('현재거리 이하로 입력하세요.');
    expect(saveTeamVehicleOil).not.toHaveBeenCalled();
});

test('팀장 비고는 미선택으로 시작하고 개별·일괄 저장 및 재조회 후 유지하거나 지울 수 있다', async () => {
    let saved = { ...record, remark: undefined as string | undefined };
    (getTeamScopedRows as jest.Mock).mockImplementation(async () => [saved]);
    (saveTeamVehicleOil as jest.Mock).mockImplementation(async ([metric]) => { saved = { ...saved, ...metric }; });
    openPage();
    await screen.findByText('조회 1 / 1대');
    const remark = () => screen.getByRole('combobox', { name: `${record.plate} 비고` });
    expect(remark()).toHaveValue('');
    for (const [value, button] of [['할부형', '저장'], ['반납형', '변경 1건 저장'], ['', '변경 1건 저장']]) {
        fireEvent.change(remark(), { target: { value } });
        fireEvent.click(screen.getByRole('button', { name: button }));
        await waitFor(() => expect(saveTeamVehicleOil).toHaveBeenLastCalledWith([
            { id: 'own', currentKm: 19000, lastOilKm: 10000, cycleKm: 10000, remark: value }
        ]));
        await waitFor(() => expect(screen.queryByRole('button', { name: '변경 1건 저장' })).not.toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: '차량정보 새로고침' }));
        await screen.findByText('조회 1 / 1대');
        expect(remark()).toHaveValue(value);
    }
    expect(supportSharedDataService.save).not.toHaveBeenCalled();
});

test('관리자 비고는 저장·재조회·주기 변경·거리 초기화에서 유지되고 미저장 비고는 변경 표시를 유지한다', async () => {
    render(<ToastViewport />);
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(false);
    (vehicleService.getVehicles as jest.Mock).mockResolvedValue([{ id: 'own', licensePlate: record.plate }]);
    let saved = { own: { ...record, remark: '' } };
    (supportSharedDataService.load as jest.Mock).mockImplementation(async () => saved);
    (supportSharedDataService.save as jest.Mock).mockImplementation(async (_key, payload) => { saved = payload; });
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    openPage();
    await screen.findByText('조회 1 / 1대');
    fireEvent.change(screen.getByRole('combobox', { name: `${record.plate} 비고` }), { target: { value: '반납형' } });
    fireEvent.click(screen.getByRole('button', { name: '전체 적용' }));
    await screen.findByText(/전체교체주기를 8,000km로 적용/);
    fireEvent.click(screen.getByRole('button', { name: '변경 1건 저장' }));
    await screen.findByText('1건 저장되었습니다.');
    expect(saved.own.remark).toBe('반납형');
    fireEvent.click(screen.getByRole('button', { name: '차량정보 새로고침' }));
    await screen.findByText('조회 1 / 1대');
    expect(screen.getByRole('combobox', { name: `${record.plate} 비고` })).toHaveValue('반납형');
    fireEvent.click(screen.getByRole('button', { name: '오일기록 초기화' }));
    await screen.findByText('엔진오일 기록을 초기화했습니다.');
    expect(saved.own).toEqual({ id: 'own', currentKm: 0, lastOilKm: 0, cycleKm: 8000, remark: '반납형' });
    expect(JSON.parse(localStorage.getItem('engine_oil_vehicle_metrics_v2')!).own.remark).toBe('반납형');
    confirm.mockRestore();
});

test('차량 저장 권한이 거절되면 성공으로 표시하지 않고 전체 저장으로 대체하지 않는다', async () => {
    render(<ToastViewport />);
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (saveTeamVehicleOil as jest.Mock).mockRejectedValueOnce(new Error('permission-denied'));
    openPage();
    await screen.findByText('조회 1 / 1대');
    fireEvent.change(screen.getByRole('textbox', { name: `${record.plate} 현재거리` }), { target: { value: '20000' } });
    fireEvent.click(screen.getByRole('button', { name: '변경 1건 저장' }));
    await screen.findByText(/저장하지 못했습니다/);
    expect(screen.queryByText('1건 저장되었습니다.')).not.toBeInTheDocument();
    expect(supportSharedDataService.save).not.toHaveBeenCalled();
    log.mockRestore();
});

test('팀 조회 실패 후 이전 차량과 로컬 사본을 표시하지 않는다', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    openPage();
    await screen.findByText('조회 1 / 1대');
    (getTeamScopedRows as jest.Mock).mockRejectedValueOnce(new Error('팀 연결이 해제되었습니다.'));
    fireEvent.click(screen.getByRole('button', { name: '차량정보 새로고침' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('팀 연결이 해제');
    expect(screen.getByText('조회 0 / 0대')).toBeInTheDocument();
    expect(screen.queryByText(record.plate)).not.toBeInTheDocument();
    expect(supportSharedDataService.load).not.toHaveBeenCalled();
    log.mockRestore();
});

test('사무실 계정의 공용 DB 조회와 기존 저장 동작을 유지한다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(false);
    (vehicleService.getVehicles as jest.Mock).mockResolvedValue([{ id: 'own', licensePlate: record.plate }]);
    (supportSharedDataService.load as jest.Mock).mockResolvedValue({ own: record });
    openPage();
    await screen.findByText('조회 1 / 1대');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(supportSharedDataService.save).toHaveBeenCalledWith('engine_oil_cycle', {
        own: { id: 'own', currentKm: 19000, lastOilKm: 10000, cycleKm: 10000 },
    }));
    expect(getTeamScopedRows).not.toHaveBeenCalled();
});

test('전체교체주기 기본값과 신규 차량은 8000km이며 기존 저장 주기는 유지한다', async () => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(false);
    (vehicleService.getVehicles as jest.Mock).mockResolvedValue([{ id: 'own', licensePlate: record.plate }]);
    (supportSharedDataService.load as jest.Mock).mockResolvedValue({ own: record });
    openPage();
    await screen.findByText('조회 1 / 1대');
    expect(screen.getByRole('combobox', { name: '전체교체주기' })).toHaveValue('8000');
    // Choosing a bulk action without applying it must not change a new vehicle's default.
    fireEvent.change(screen.getByRole('combobox', { name: '전체교체주기' }), { target: { value: '15000' } });
    (vehicleService.getVehicles as jest.Mock).mockResolvedValue([{ id: 'own', licensePlate: record.plate }, { id: 'new', licensePlate: '가상 신규차량' }]);
    fireEvent.click(screen.getByRole('button', { name: '차량정보 새로고침' }));
    await screen.findByText('조회 2 / 2대');
    const metrics = JSON.parse(localStorage.getItem('engine_oil_vehicle_metrics_v2')!);
    expect(metrics.new.cycleKm).toBe(8000);
    expect(metrics.own.cycleKm).toBe(10000);
    fireEvent.change(screen.getByRole('combobox', { name: '전체교체주기' }), { target: { value: '8000' } });
    fireEvent.click(screen.getByRole('button', { name: '전체 적용' }));
    await waitFor(() => expect(supportSharedDataService.save).toHaveBeenCalledWith('engine_oil_cycle', expect.objectContaining({ own: expect.objectContaining({ cycleKm: 8000 }), new: expect.objectContaining({ cycleKm: 8000 }) })));
});

test.each([8000, 10000, undefined])('브라우저 기록 이전 시 저장된 주기 %s를 기본값으로 오인해 덮어쓰지 않는다', async cycleKm => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(false);
    (vehicleService.getVehicles as jest.Mock).mockResolvedValue([{ id: 'own', licensePlate: record.plate }]);
    (supportSharedDataService.load as jest.Mock).mockResolvedValue({ own: { ...record, cycleKm } });
    localStorage.setItem('engine_oil_vehicle_metrics_v2', JSON.stringify({ own: { ...record, cycleKm: 7000 } }));
    openPage();
    await screen.findByText('조회 1 / 1대');
    expect(supportSharedDataService.save).toHaveBeenCalledWith('engine_oil_cycle', { own: expect.objectContaining({ cycleKm: cycleKm ?? 7000 }) });
});

test.each(['할부형', '', undefined])('브라우저 기록 이전 시 서버 비고 %s를 우선하고 없는 필드만 로컬에서 복구한다', async remark => {
    (useRestrictedTeamWorkflow as jest.Mock).mockReturnValue(false);
    (vehicleService.getVehicles as jest.Mock).mockResolvedValue([{ id: 'own', licensePlate: record.plate }]);
    (supportSharedDataService.load as jest.Mock).mockResolvedValue({ own: { ...record, remark } });
    localStorage.setItem('engine_oil_vehicle_metrics_v2', JSON.stringify({ own: { ...record, remark: '반납형' } }));
    openPage();
    await screen.findByText('조회 1 / 1대');
    expect(screen.getByRole('combobox', { name: `${record.plate} 비고` })).toHaveValue(remark ?? '반납형');
});
