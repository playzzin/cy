import { ensureTaxDeductionMenu, needsTaxDeductionMenu } from './taxDeductionMenu';
import type { MenuItem, SiteData, SiteDataType } from '../types/menu';

const payroll = { text: '통합급여관리', path: '/payroll/monthly-wage', roles: ['급여담당'], hide: true };
const path = '/payroll/tax-deductions';
const entry = { id: 'admin-tax-deductions', text: '세금공제관리', path };
const site = (menu: MenuItem[]): SiteData => ({ name: '검증', icon: '', menu, menuRegistrationVersion: 1 });

test('등록된 세무 관리 하위에만 추가하고 급여 메뉴의 권한과 숨김을 유지한다', () => {
    const tax = { text: '세무 관리', sub: ['프리랜서 관리'] };
    const nested = { text: '세무관리', sub: [] };
    const config = {
        admin: site([{ text: '급여관리', sub: [payroll] }, tax]),
        dev: site([{ text: '공통메뉴', sub: [nested] }]),
        team: site([payroll]),
    };
    expect(needsTaxDeductionMenu(config)).toBe(true);
    ensureTaxDeductionMenu(config);
    ensureTaxDeductionMenu(config);
    expect(needsTaxDeductionMenu(config)).toBe(false);
    expect(tax.sub).toEqual(['프리랜서 관리', expect.objectContaining({ ...entry, roles: ['급여담당'], hide: true })]);
    expect(nested.sub).toEqual([expect.objectContaining({ text: entry.text, path })]);
    expect(config.admin.menu[0].sub).toEqual([payroll]);
    expect(config.team).toEqual(site([payroll]));
});

test('이전 자동 등록 항목만 이동하고 수동 변경한 속성, 다른 메뉴와 삭제 이력을 보존한다', () => {
    const saved = { ...entry, text: '내 공제 목록', hide: true, iconColor: '#789' };
    const folder = () => ({ text: '세무 관리', sub: [] });
    const config: SiteDataType = {
        admin: site([{ text: '급여 관리', sub: [payroll, saved] }, folder()]),
        custom: site([{ text: '내 메뉴', path: path + '?groupBy=team' }, folder()]),
        removed: { ...site([folder()]), deletedItems: [entry.text] },
        hidden: { ...site([folder()]), trash: [{ text: '세금 공제 관리' }] },
    };
    ensureTaxDeductionMenu(config);
    expect(config.admin.menu[0].sub).toEqual([payroll]);
    expect(config.admin.menu[1].sub).toEqual([saved]);
    expect(config.custom.menu[1].sub).toEqual([]);
    expect(config.removed.menu[0].sub).toEqual([]);
    expect(config.hidden.menu[0].sub).toEqual([]);
    config.admin.menu[1].sub = [];
    ensureTaxDeductionMenu(config);
    expect(config.admin.menu[1].sub).toEqual([]);
});
