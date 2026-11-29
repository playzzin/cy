import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { vehicleService } from '../../services/vehicleService';
import type { Vehicle } from '../../types/vehicle';
import { VehicleForm } from './VehicleForm';

jest.mock('../../services/vehicleService', () => ({ vehicleService: { updateVehicle: jest.fn() } }));
jest.mock('sweetalert2', () => ({ fire: jest.fn() }));

const lease: Vehicle = {
    id: 'test-lease',
    licensePlate: 'TEST-LEASE',
    model: '가상 리스 차량',
    status: 'AVAILABLE',
    type: 'LEASE',
    contract: {
        type: 'LEASE', startDate: '2026-09-01', endDate: '2027-08-31',
        deposit: 0, monthlyFee: 586344, paymentDay: 1, financeCompany: { name: '', contact: '' },
        leaseFeeByStartMonth: { '2026-12': 505000 }
    }
};

it('기본 월 이용료를 유지하고 선택한 월의 리스료만 저장한다', async () => {
    const onSuccess = jest.fn();
    render(<VehicleForm initialData={lease} onClose={jest.fn()} onSuccess={onSuccess} />);

    expect(screen.getByLabelText('기본 월 이용료')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('기본 월 이용료')).toHaveValue(586344);
    fireEvent.change(screen.getByLabelText('적용 시작 월'), { target: { value: '2026-10' } });
    fireEvent.change(screen.getByLabelText('변경할 월 리스료 (원)'), { target: { value: '520100' } });
    fireEvent.click(screen.getByRole('button', { name: /저장/ }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(vehicleService.updateVehicle).toHaveBeenCalledWith('test-lease', expect.objectContaining({
        contract: expect.objectContaining({ monthlyFee: 586344, leaseFeeByStartMonth: { '2026-10': 520100 } })
    }));
});
