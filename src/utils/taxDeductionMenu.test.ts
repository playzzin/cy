import { ensureTaxDeductionMenu } from './taxDeductionMenu';
import type { SiteDataType } from '../types/menu';

test('통합급여와 같은 권한과 숨김을 유지하고 기존 메뉴 및 삭제 이력을 존중한다', () => {
    const payroll = { text: '통합급여', path: '/payroll/monthly-wage', roles: ['급여담당'], hide: true };
    const site = { name: '급여', icon: '', menu: [{ text: '급여 관리', sub: [payroll] }] };
    const config: SiteDataType = {
        admin: site,
        team: { name: '팀', icon: '', menu: [] },
        other: { name: '기타', icon: '', menu: [payroll], deletedItems: ['세금공제관리'] },
        hidden: { name: '숨김', icon: '', menu: [payroll], trash: [{ text: '세금공제관리' }] },
    };
    ensureTaxDeductionMenu(config);
    ensureTaxDeductionMenu(config);
    expect(site.menu[0].sub).toHaveLength(2);
    expect(site.menu[0].sub[1]).toMatchObject({ text: '세금공제관리', path: '/payroll/tax-deductions', roles: ['급여담당'], hide: true });
    expect(config.team.menu).toHaveLength(0);
    expect(config.other.menu).toHaveLength(1);
    expect(config.hidden.menu).toHaveLength(1);
});
