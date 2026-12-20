export const SIDEBAR_THEMES = [
    'default', 'overlay', 'push', 'reveal', 'icon-rail', 'expanding-rail', 'accordion', 'two-column', 'floating',
] as const;

export type SidebarTheme = typeof SIDEBAR_THEMES[number];

export const sidebarTheme = (value: unknown): SidebarTheme =>
    SIDEBAR_THEMES.find(theme => theme === value) ?? 'default';

export const isSidebarDrawer = (theme: SidebarTheme) =>
    theme === 'overlay' || theme === 'push' || theme === 'reveal';
