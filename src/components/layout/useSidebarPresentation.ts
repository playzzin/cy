import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { isSidebarDrawer, sidebarTheme } from '../../constants/sidebarThemes';

// Only the layout choice is shared. Open, pinned and hover states belong to this viewport.
export function useSidebarPresentation(site: string, value: unknown, mobile: boolean, mobileOpen: boolean) {
    const theme = sidebarTheme(value);
    const drawer = isSidebarDrawer(theme);
    const rail = theme === 'expanding-rail' || theme === 'icon-rail';
    const [toggled, setToggled] = useState(false);
    const [hover, setHover] = useState(false);
    const [focus, setFocus] = useState(false);
    const pinned = rail ? toggled : !toggled;
    const expanding = theme === 'expanding-rail' && !mobile && !pinned;
    const desktopOpen = !mobile && drawer && toggled;
    const collapsed = !mobile && !drawer && !pinned && !(expanding && (hover || focus));
    const open = mobile ? mobileOpen : drawer ? desktopOpen : !collapsed;
    const focusMenu = desktopOpen || (theme !== 'default' && mobileOpen);
    const modal = mobile || theme === 'overlay' || theme === 'reveal';

    useLayoutEffect(() => {
        setToggled(false);
        setHover(false);
        setFocus(false);
    }, [site, theme, mobile]);

    const dismiss = useCallback(() => {
        if (drawer) setToggled(false);
    }, [drawer]);

    useEffect(() => {
        if (!focusMenu) return;
        const trigger = document.getElementById('sidebar-toggle');
        const nav = document.getElementById('sidebar');
        nav?.focus({ preventScroll: true });
        const keepFocus = (event: KeyboardEvent) => {
            if (!nav || event.key !== 'Tab') return;
            const controls = Array.from(nav.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled)'))
                .filter(el => el.getClientRects().length > 0);
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === nav)) {
                event.preventDefault();
                last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
            }
        };
        if (modal) nav?.addEventListener('keydown', keepFocus);
        return () => {
            nav?.removeEventListener('keydown', keepFocus);
            if (nav?.contains(document.activeElement)) trigger?.focus({ preventScroll: true });
        };
    }, [focusMenu, modal]);

    return {
        collapsed,
        open,
        toggleDesktop: () => setToggled(previous => !previous),
        dismiss,
        attributes: {
            'data-sidebar-theme': theme === 'default' ? undefined : theme,
            'data-drawer-open': drawer ? mobile ? mobileOpen : desktopOpen : undefined,
            'data-auto-rail': expanding || undefined,
        },
        railEvents: expanding ? {
            onMouseEnter: () => setHover(true),
            onMouseLeave: () => setHover(false),
            onFocus: () => setFocus(true),
            onBlur: () => setFocus(false),
        } : undefined,
    };
}
