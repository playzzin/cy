// The public site is an explicit allowlist. Never hydrate navigation from private ERP menus.
export const publicCompanyPages = [
    { label: '회사소개', path: '/', sitePath: '/cheongyeon/home' },
    { label: '대표 인사말', path: '/company/greeting', sitePath: '/cheongyeon/greeting' },
    { label: '조직도', path: '/company/organization', sitePath: '/cheongyeon/organization' },
    { label: '사업영역', path: '/company/business', sitePath: '/design/management' },
    { label: '프로젝트', path: '/company/projects', sitePath: '/gallery/projects' },
    { label: '연혁·공사실적', path: '/company/history', sitePath: '/cheongyeon/history' },
    { label: '경영철학', path: '/company/philosophy', sitePath: '/cheongyeon/philosophy' },
    { label: '기술 비전', path: '/company/tech-vision', sitePath: '/cheongyeon/tech-vision' },
    { label: '오시는 길', path: '/company/directions', sitePath: '/cheongyeon/directions' },
] as const;

export function publicCompanyPath(pathname: string) {
    const path = pathname.toLowerCase().replace(/\/+$/, '');
    return publicCompanyPages.find(page => page.sitePath === path)?.path;
}
