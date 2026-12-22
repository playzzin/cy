// In the payroll breakdown the sign represents the change to net pay.
export function formatPayrollDeduction(amount: number): string {
    const sign = amount > 0 ? '-' : amount < 0 ? '+' : '';
    return sign + Math.abs(amount).toLocaleString('ko-KR');
}
