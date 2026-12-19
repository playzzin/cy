import type { SiteDataType } from '../../types/menu';
import { getPositionMenuView } from '../../utils/linkedPositionMenus';
import { buildDevMenuCatalog, devMenuTitle, matchesDevMenu } from './devMenuCatalog';
import { devMenuUrl, readDevMenuTab } from './devMenuNavigation';

const createConfig = (): SiteDataType => ({
    admin: {
        name: '검증', icon: '', menu: [], menuRegistrationVersion: 1,
        positionConfig: ['DEV', '팀장', '사무실', '미연결'].map((name, i) => ({ id: 'p' + i, name, icon: '', color: '' })),
    },
    pos_p0: {
        name: '개발자', icon: '', menu: [{ text: '경비입력', path: '/support/expense-claims' }],
        linkedPositionGroups: [{ sourceSite: 'pos_p1' }, { sourceSite: 'pos_p2' }],
    },
    pos_p1: { name: '팀장', icon: '', menu: [{ text: '경비관리', sub: [
        { text: '경비입력', path: '/support/team-expense-requests' },
        { text: '숨긴 항목', hide: true, path: '/hidden' },
    ] }] },
    pos_p2: { name: '사무실', icon: '', menu: [{ text: '경비 승인', path: '/support/team-expense-requests' }] },
    pos_p3: { name: '미연결', icon: '', menu: [{ text: '미연결 업무', path: '/not-linked' }] },
});

it('등록된 직책만 사용하며 동일 주소는 원래 메뉴 위치를 유지한 채 한 번만 표시한다', () => {
    const config = createConfig();
    const original = createConfig();
    const { roles, entries } = buildDevMenuCatalog(getPositionMenuView(config, 'pos_p0'), {});
    expect(Array.from(roles.values())).toEqual(['DEV', '팀장', '사무실']);
    expect(entries.map(e => e.path)).toEqual(['/support/expense-claims', '/support/team-expense-requests']);
    expect(entries.filter(e => matchesDevMenu(e, '', '경비 입력'))).toHaveLength(2);
    expect(entries.filter(e => matchesDevMenu(e, 'pos_p1', '경비입력'))).toEqual([entries[1]]);
    expect(entries[1].sources.map(s => s.trail)).toEqual(['경비관리 › 경비입력', '경비 승인']);
    expect(devMenuTitle(entries[1], '')).toBe('경비 신청·승인');
    expect(devMenuTitle(entries[1], 'pos_p2')).toBe('경비 승인');
    expect(matchesDevMenu(entries[1], 'pos_p1', '경비 승인')).toBe(false);
    expect(config).toEqual(original);
    config.pos_p0.linkedPositionMenusEnabled = false;
    expect(buildDevMenuCatalog(getPositionMenuView(config, 'pos_p0'), {}).entries).toEqual([entries[0]]);
});

it('같은 화면의 다른 탭, 구형 메뉴와 새 경로를 보존하고 미등록·외부 주소는 추가하지 않는다', () => {
    const { entries } = buildDevMenuCatalog([
        { text: '현장 관리', sub: ['일보 작성', { text: '목록', path: '/reports/daily?tab=list-v2' }] },
        { text: '신규', path: '/new#v2' }, { text: '신규', path: '/new#v2' },
        { text: '미연결' }, { text: '외부', path: '//outside.invalid' }, { text: '-' },
        { text: '매입매출', path: '/payroll/workbook-ledger' },
    ], { '일보 작성': '/reports/daily?tab=input' });
    expect(entries.map(e => e.path)).toEqual(['/reports/daily?tab=input', '/reports/daily?tab=list-v2', '/new#v2', '/payroll/workbook-ledger']);
    expect(entries[2].group).toBe('기타 업무');
    expect(entries[2].sources).toHaveLength(1);
    expect(matchesDevMenu(entries[1], '', '/reports/daily?tab=list-v2')).toBe(true);
    expect(matchesDevMenu(entries[3], '', '미수금')).toBe(true);
    expect(entries.some(entry => matchesDevMenu(entry, '', '사용자 관리'))).toBe(false);
});

it('DEV 탐색용 주소에서만 다섯 분류를 선택한다', () => {
    expect(devMenuUrl('logs')).toBe('/dashboard?devMenu=logs');
    expect(readDevMenuTab('/dashboard', '?devMenu=logs')).toBe('logs');
    expect(readDevMenuTab('/dashboard', '')).toBeNull();
    expect(readDevMenuTab('/dashboard', '?devMenu=constructor')).toBeNull();
    expect(readDevMenuTab('/other', '?devMenu=logs')).toBeNull();
});
