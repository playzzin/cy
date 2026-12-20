export const DEV_MENU_KEYS = ['home', 'work', 'access', 'tools', 'logs'] as const;
export type DevMenuTab = typeof DEV_MENU_KEYS[number];

export const devMenuTabs: Record<DevMenuTab, string> = {
    home: 'DEV 홈',
    work: '업무 화면',
    access: '메뉴·권한',
    tools: '데이터·도구',
    logs: '로그·진단',
};

export const devMenuGroups: Record<DevMenuTab, string[]> = {
    home: ['개인·협업'],
    work: ['현장·일보', '인원·서류', '급여·정산', '거래·세무', '경비·자재', '사무실 운영', '기타 업무'],
    access: ['메뉴와 사용자'],
    tools: ['자료 관리', 'AI 도구', '개발 도구'],
    logs: ['이상 내역 확인', '접속과 권한', '업무별 기록', '파일과 서비스'],
};

export const defaultQuickPaths = [
    '/payroll/team-settlement', '/support/team-expense-requests', '/admin/menu-manager',
    '/admin/user-management', '/settlement/alerts', '/database/manpower-db',
];
export const maxQuickLinks = 8;
export const maxTabLabel = 12;
export const maxScreenLabel = 36;
