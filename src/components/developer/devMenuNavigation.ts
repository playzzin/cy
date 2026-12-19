export const devMenuTabs = {
    home: 'DEV 홈',
    work: '업무 화면',
    access: '메뉴·권한',
    tools: '데이터·도구',
    logs: '로그·진단',
} as const;

export type DevMenuTab = keyof typeof devMenuTabs;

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
