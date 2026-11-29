import type { Vehicle } from '../types/vehicle';

export const VEHICLE_LEASE_MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const getVehicleMonthlyFee = (
    vehicle: Pick<Vehicle, 'type' | 'contract'> | null | undefined,
    yearMonth: string
): number => {
    if (!vehicle || vehicle.type === 'OWNED') return 0;

    const contract = vehicle.contract;
    let fee = contract?.monthlyFee ?? 0;
    let effectiveMonth = '';
    if (vehicle.type === 'LEASE') {
        for (const [month, amount] of Object.entries(contract?.leaseFeeByStartMonth ?? {})) {
            if (!VEHICLE_LEASE_MONTH_PATTERN.test(month) || month > yearMonth || month <= effectiveMonth) continue;
            if (!Number.isSafeInteger(amount) || amount < 0) continue;
            effectiveMonth = month;
            fee = amount;
        }
    }
    return fee;
};
