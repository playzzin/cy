import { act, renderHook } from '@testing-library/react';
import { SIDEBAR_THEMES, sidebarTheme } from '../../constants/sidebarThemes';
import { SiteDataSchema } from '../../types/menuSchema';
import { useSidebarPresentation } from './useSidebarPresentation';

const base = { name: '직책', icon: '', menu: [{ text: '업무', path: '/work' }] };

it.each(SIDEBAR_THEMES)('메뉴 설정을 검증한 뒤에도 %s 테마가 유지된다', theme => {
    expect(SiteDataSchema.parse({ ...base, sidebarTheme: theme })).toEqual({ ...base, sidebarTheme: theme });
});

it('기존 설정은 그대로 유지하고 지원하지 않는 값도 기존 메뉴로 연다', () => {
    expect(SiteDataSchema.parse(base)).toEqual(base);
    const future = SiteDataSchema.parse({ ...base, sidebarTheme: 'other' });
    expect(sidebarTheme(future.sidebarTheme)).toBe('default');
    expect(future.menu).toEqual(base.menu);
});

it.each(['overlay', 'push', 'reveal'])('%s 드로어는 처음에는 닫히고 모바일은 기존 탐색 상태를 따른다', theme => {
    const { result, rerender } = renderHook(({ mobile, open }) => useSidebarPresentation('pos_leader', theme, mobile, open),
        { initialProps: { mobile: false, open: false } });
    const opened = () => result.current.attributes['data-drawer-open'];
    expect(opened()).toBe(false);
    act(() => result.current.toggleDesktop());
    expect(opened()).toBe(true);
    act(() => result.current.dismiss());
    expect(opened()).toBe(false);
    rerender({ mobile: true, open: true });
    expect(opened()).toBe(true);
    rerender({ mobile: true, open: false });
    expect(opened()).toBe(false);
});

it('확장 레일에서 마우스와 키보드 포커스가 모두 나가야 접히며 직책을 바꾸면 기본 설정을 따른다', () => {
    const { result, rerender } = renderHook(({ theme, site }) => useSidebarPresentation(site, theme, false, false),
        { initialProps: { theme: 'expanding-rail', site: 'pos_a' } });
    expect(result.current.collapsed).toBe(true);
    act(() => result.current.railEvents?.onMouseEnter());
    expect(result.current.collapsed).toBe(false);
    act(() => { result.current.railEvents?.onFocus(); result.current.railEvents?.onMouseLeave(); });
    expect(result.current.collapsed).toBe(false);
    act(() => result.current.railEvents?.onBlur());
    expect(result.current.collapsed).toBe(true);
    act(() => result.current.toggleDesktop());
    expect(result.current.railEvents).toBeUndefined();
    rerender({ theme: 'icon-rail', site: 'pos_b' });
    expect(result.current.collapsed).toBe(true);
    rerender({ theme: 'default', site: 'admin' });
    expect(result.current.collapsed).toBe(false);
    expect(result.current.attributes['data-sidebar-theme']).toBeUndefined();
});
