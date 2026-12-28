import { SITE_MANAGEMENT_PATH } from './siteModes';

// CRA and its public counterpart share the order and labels, never the ERP menu subscription.
export const publicCompanyPages = [
    { label: '회사소개', path: '/', sitePath: '/cheongyeon/home', icon: 'fa-building' },
    { label: '시공실적', path: '/company/history', sitePath: '/cheongyeon/history', icon: 'fa-history' },
    { label: '대표인사말', path: '/company/greeting', sitePath: '/cheongyeon/greeting', icon: 'fa-user-tie' },
    { label: '네트워크', path: '/company/organization', sitePath: '/cheongyeon/organization', icon: 'fa-sitemap' },
    { label: '사업영역', path: '/company/business', sitePath: '/design/management', icon: 'fa-layer-group' },
    { label: '프로젝트', path: '/company/projects', sitePath: SITE_MANAGEMENT_PATH, icon: 'fa-images' },
] as const;

// Registration options, not the display order. Only these destinations can be published.
export const availableCompanyPages = [
    ...publicCompanyPages,
    { label: '자재소개', path: '/company/materials', sitePath: '/cheongyeon/materials', icon: 'fa-cubes' },
] as const;
export type CompanyPage = typeof availableCompanyPages[number];

export const toCompanySiteMenu = (pages: readonly CompanyPage[]) => pages.map(({ label, sitePath, icon }) => ({
    text: label, path: sitePath === '/cheongyeon/home' ? '/dashboard2' : sitePath, icon,
}));

export const companySiteMenu = toCompanySiteMenu(publicCompanyPages);

export function companyMapMode(hash: string) {
    switch (hash) {
        case '#flow-map': return 'workers';
        case '#flow-sites': return 'sites';
        case '#org-delivery':
        case '#flow-delivery': return 'delivery';
        case '#flow-output': return 'output';
        default: return undefined;
    }
}

export function publicCompanyPath(pathname: string) {
    const path = pathname.toLowerCase().replace(/\/+$/, '');
    // The public portfolio is independent of the protected ERP management page.
    if (path === SITE_MANAGEMENT_PATH) return undefined;
    if (path === '/cheongyeon/philosophy') return '/company/greeting#ceo-values';
    if (path === '/cheongyeon/tech-vision') return '/company/greeting#ceo-vision';
    if (path === '/cheongyeon/directions') return '/company/directions';
    return availableCompanyPages.find(page => page.sitePath === path)?.path;
}
