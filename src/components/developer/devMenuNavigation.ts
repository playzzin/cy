import { DEV_MENU_KEYS, devMenuTabs, type DevMenuTab } from '../../constants/devMenu';
import type { DevMenuLayout } from '../../types/menuSchema';

export type { DevMenuTab };

export function resolveDevTabs(layout?: DevMenuLayout) {
    const remaining = new Set(DEV_MENU_KEYS);
    const tabs: { key: DevMenuTab; label: string }[] = [];
    for (const { key, label } of layout?.tabs ?? []) {
        if (remaining.delete(key)) tabs.push({ key, label: label.trim() || devMenuTabs[key] });
    }
    for (const key of remaining) tabs.push({ key, label: devMenuTabs[key] });
    return tabs;
}

export const devMenuUrl = (tab: DevMenuTab) => `/dashboard?devMenu=${tab}`;

export function readDevMenuTab(pathname: string, search: string): DevMenuTab | null {
    if (pathname !== '/dashboard') return null;
    const tab = new URLSearchParams(search).get('devMenu');
    return tab && Object.prototype.hasOwnProperty.call(devMenuTabs, tab) ? tab as DevMenuTab : null;
}

export interface DevWorkspace {
    tab: DevMenuTab | null;
    host: HTMLDivElement | null;
    onPreview?: (siteKey: string, path: string) => void;
}
