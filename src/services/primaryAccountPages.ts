const laborStatement = { id: 'labor-cost-statement-generator', label: '노무비 지급명세서 생성기', path: '/payroll/labor-cost-statement-generator', useCommon: true } as const;

export const PRIMARY_ACCOUNT_PAGES = [
    laborStatement,
    { id: 'monthly-wage', label: '월급제 · 국민은행 이체', path: '/payroll/monthly-wage', useCommon: true },
    { id: 'client-site-labor', label: '건설사별 발주사/현장 노임명세서', path: '/payroll/client-site-labor', useCommon: true },
    { id: 'support-team', label: '외부지원간곳', path: '/payroll/support-team', linkedTo: laborStatement },
    { id: 'support-team-incoming', label: '외부지원온곳', path: '/payroll/support-team-incoming', useCommon: false },
    { id: 'support-team-internal', label: '내부지원간곳', path: '/payroll/support-team-internal', useCommon: false },
    { id: 'support-team-internal-incoming', label: '내부지원온곳', path: '/payroll/support-team-internal-incoming', useCommon: false },
    { id: 'support-client-site', label: '지원 발주팀별 현장별', path: '/payroll/support-client-site', useCommon: false },
    { id: 'progress-claims', label: '기성관리 · 노임명세서', path: '/payroll/progress-claims', useCommon: false },
] as const;
export type PrimaryAccountPage = typeof PRIMARY_ACCOUNT_PAGES[number]['id'];
export type PrimaryAccountScope = PrimaryAccountPage | 'common';

// 외부지원간곳은 예전에 복사해 둔 전용 계좌 대신 노무내역서와 같은 설정을 구독한다.
export function primaryAccountSource(scope: PrimaryAccountScope) {
    const page = PRIMARY_ACCOUNT_PAGES.find(item => item.id === scope);
    return page && 'linkedTo' in page ? page.linkedTo : page;
}
