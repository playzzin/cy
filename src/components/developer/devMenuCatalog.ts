import type { MenuItem } from '../../types/menu';
import type { DevMenuLayout } from '../../types/menuSchema';
import { defaultQuickPaths, DEV_MENU_KEYS, devMenuGroups, maxQuickLinks } from '../../constants/devMenu';
import { getLinkedMenuRef } from '../../utils/linkedPositionMenus';
import { isMenuDivider } from '../../utils/menuDivider';
import type { DevMenuTab } from './devMenuNavigation';

interface MenuSource {
    itemId?: string;
    site: string;
    role: string;
    title: string;
    trail: string;
}

export interface DevMenuEntry {
    path: string;
    tab: DevMenuTab;
    group: string;
    customTitle?: string;
    sources: MenuSource[];
}

// These rules only classify existing sidebar links. They never add a destination.
const categories: Array<[DevMenuTab, string, RegExp]> = [
    ['home', '개인·협업', /^\/(dashboard|notices|memos|todo|profile|messages)$/],
    ['logs', '이상 내역 확인', /^\/(settlement\/alerts|support\/card-audit|office\/audit-log|activity|admin\/system-status|system\/sync-status)$/],
    ['logs', '접속과 권한', /^\/(admin\/(login|permission-change)-logs|database\/identity-logs)$/],
    ['logs', '파일과 서비스', /\/(excel-transfer|pdf-transfer|automation|gemini-usage)-logs$/],
    ['logs', '업무별 기록', /[/-]logs$/],
    ['access', '메뉴와 사용자', /^\/admin\/(user-management|menu|menu-manager|menu-sync-tool|role-menu)(\/|$)/],
    ['tools', 'AI 도구', /^\/(settings\/ai|gallery\/ai-images|admin\/agent-.+)$/],
    ['tools', '자료 관리', /^\/(mass-upload\/|storage|settings\/stamps|tools\/|admin\/(console|integrity|data-|project-|relationship-))/],
    ['tools', '개발 도구', /^\/(developer\/|design\/|design-system|structure\/|system-management|admin\/(component-management|library-guide|excel-guide))/],
    ['work', '현장·일보', /^\/(reports\/|jeonkuk\/|construction-plan|assignment\/(field-|schedule-)|office\/daily-review|manpower\/(site-|team-worker-history)|payroll\/client-site-labor)/],
    ['work', '거래·세무', /^\/(estimate\/|transaction\/|manpower\/freelancer|payroll\/(support-client-site|workbook-ledger|taxinvoice|tax-deductions|corporate-tax|field-buyback|buyback-ledger|progress-claims))/],
    ['work', '인원·서류', /^\/(database\/|hr\/|worker\/|manpower\/(?!team-(resource|worker-payslip))|admin\/welfare-assets|office\/worker-documents|assignment\/off-duty-request|payroll\/(signature-generator|delegation-))/],
    ['work', '급여·정산', /^\/(payroll\/|manpower\/team-worker-payslip|office\/(team-settlement|payroll-))/],
    ['work', '경비·자재', /^\/(support\/|materials|assignment\/team-accommodation)/],
    ['work', '사무실 운영', /^\/office\//],
];

// Only the combined view uses task names. Selecting a role always shows its own labels.
const taskNames: Record<string, string> = {
    '/reports/daily?tab=input': '일보 작성',
    '/reports/daily?tab=list-v2': '일보 목록',
    '/payroll/team-settlement': '팀 정산',
    '/payroll/monthly-wage': '통합 급여',
    '/payroll/corporate-tax': '법인세 관리',
    '/support/vehicles': '숙소·차량·카드 관리',
    '/support/expense-ledger': '경비 내역',
    '/support/expense-claims': '경비 입력 · 사무실 전표',
    '/admin/menu-manager': '통합 메뉴 관리',
    '/admin/user-management': '사용자 관리',
    '/payroll/signature-generator': '서명 생성',
    '/payroll/delegation-letter-v2': '위임장 작성',
    '/messages': '메시지함',
    '/settlement/alerts': '정산 경고센터',
    '/payroll/team-settlement-statistics': '팀 정산 통계',
    '/payroll/team-settlement-annual-statistics': '팀 정산 연간 통계',
    '/assignment/team-accommodation': '팀 숙소 배정',
    '/office/team-settlement-management': '팀 정산 지급',
};

const aliases: Record<string, string> = {
    '/payroll/workbook-ledger': '미수금 미지급금 마이너스 계산서 거래장 입금내역',
    '/payroll/team-settlement': '팀 정산 정산 메모 미저장',
    '/reports/daily': '현장 일보',
    '/payroll/tax-deductions': '4대보험 8일 공제',
    '/support/vehicles': '과태료 숙소 청구 차량 관리 카드 관리',
    '/support/team-expense-requests': '경비 입력 경비 신청 영수증 청구팀',
    '/support/accommodation/logs': '숙소 로그',
    '/manpower/team-worker-requests': '신규 작업자 등록',
    '/support/expense-claims': '경비 입력 사무실 전표',
    '/admin/menu-manager': '통합 메뉴 관리 메뉴 설정 직책별 메뉴',
    '/admin/user-management': '사용자 관리',
    '/admin/agent-playground': 'AI 에이전트 대화 에이전트 실험실',
    '/admin/agent-dashboard': 'AI 에이전트 대시보드 에이전트 관리',
};

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s·/›-]/g, '');

// The caller supplies only the filtered tree, including the registered linked
// roots. In particular, never build a catalog from the raw site configuration.
export function buildDevMenuCatalog(items: MenuItem[], legacyPaths: Record<string, string>, displayText = (text: string) => text) {
    const roles = new Map([['dev', 'DEV']]);
    const byPath = new Map<string, DevMenuEntry>();
    const visit = (nodes: (MenuItem | string)[], site: string, parents: string[]) => {
        for (const node of nodes) {
            const item: MenuItem = typeof node === 'string' ? { text: node } : node;
            if (item.hide || isMenuDivider(item)) continue;
            const link = getLinkedMenuRef(item.id);
            if (link && !link.itemId) {
                roles.set(link.siteKey, item.text);
                visit(item.sub || [], link.siteKey, []);
                continue;
            }
            const title = displayText(item.text);
            const trail = [...parents, title];
            if (item.sub?.length) {
                visit(item.sub, site, trail);
                continue;
            }
            const path = item.path || legacyPaths[item.text];
            if (!path || !/^\/(?![/\\])/.test(path) || /[\t\r\n]/.test(path)) continue;
            // Keep query and hash in the key (e.g. daily report entry vs list).
            if (!byPath.has(path)) {
                const base = path.split(/[?#]/)[0];
                const category = categories.find(([, , pattern]) => pattern.test(base));
                byPath.set(path, { path, tab: category?.[0] ?? 'work', group: category?.[1] ?? '기타 업무', sources: [] });
            }
            const entry = byPath.get(path)!;
            const label = trail.join(' › ');
            if (!entry.sources.some(s => s.site === site && s.trail === label)) {
                entry.sources.push({ itemId: item.id, site, role: roles.get(site)!, title, trail: label });
            }
        }
    };
    visit(items, 'dev', []);
    return { roles, entries: Array.from(byPath.values()) };
}

// A group's original key survives renames and moves, including for future links.
export function resolveDevGroups(layout?: DevMenuLayout) {
    const defaults = DEV_MENU_KEYS.flatMap(tab => devMenuGroups[tab].map(key => ({ key, tab, title: key })));
    const remaining = new Map(defaults.map(g => [g.key, g]));
    const seen = new Set<string>();
    const groups = (layout?.groups ?? []).filter(g => {
        if (seen.has(g.key)) return false;
        seen.add(g.key);
        return remaining.delete(g.key) || g.key.startsWith('custom:');
    });
    return [...groups, ...Array.from(remaining.values())];
}

// Stored paths are references only. Always start with the current, permission-filtered catalog.
export function arrangeDevMenu(entries: DevMenuEntry[], layout?: DevMenuLayout, editing = false) {
    const groups = new Map(resolveDevGroups(layout).map(g => [g.key, g]));
    const hidden = new Set(editing ? [] : layout?.styles?.filter(s => s.hide).map(s => s.id));
    const overrides = new Map(layout?.screens?.map(screen => [screen.path, screen]));
    const screens = entries.map(entry => {
        const override = overrides.get(entry.path);
        const group = groups.get(override?.group ?? '') ?? groups.get(entry.group);
        if (!group && !override) return entry;
        return { ...entry, ...(override?.title ? { customTitle: override.title } : {}),
            ...(group ? { tab: group.tab, group: group.key } : {}) };
    }).filter(e => !hidden.has('tab:' + e.tab) && !hidden.has('group:' + e.group) && !hidden.has('screen:' + e.path));
    if (layout?.order?.length) {
        const order = new Map(layout.order.map((path, index) => [path, index]));
        screens.sort((a, b) => (order.get(a.path) ?? Infinity) - (order.get(b.path) ?? Infinity));
    }
    const available = new Map(screens.map(entry => [entry.path, entry]));
    const quick = hidden.has('quick') ? [] : Array.from(new Set(layout?.quickPaths ?? defaultQuickPaths))
        .map(path => available.get(path)).filter((entry): entry is DevMenuEntry => Boolean(entry)).slice(0, maxQuickLinks);
    return { screens, quick };
}

export function devMenuTitle(entry: DevMenuEntry, site: string) {
    if (site) return entry.sources.find(s => s.site === site)?.title || '';
    if (entry.customTitle) return entry.customTitle;
    if (entry.path === '/support/team-expense-requests' && entry.sources.length > 1) return '경비 신청·승인';
    if (entry.path === '/manpower/team-worker-requests' && entry.sources.length > 1) return '작업자 등록·승인';
    return taskNames[entry.path] || entry.sources[0].title;
}

export function matchesDevMenu(entry: DevMenuEntry, site: string, query: string) {
    const sources = entry.sources.filter(s => !site || s.site === site);
    if (!sources.length) return false;
    const term = normalize(query);
    if (!term) return true;
    return [entry.path, entry.group, devMenuTitle(entry, site), entry.customTitle || '', taskNames[entry.path] || '',
        aliases[entry.path.split(/[?#]/)[0]] || '',
        ...sources.map(s => s.role + ' ' + s.trail)].some(text => normalize(text).includes(term));
}

// Keep the configured order within each tier. Enter should open a direct title
// or path match before a longer menu name that only contains the same words.
export function searchDevMenu(entries: DevMenuEntry[], site: string, query: string) {
    const term = normalize(query);
    const direct: DevMenuEntry[] = [];
    const related: DevMenuEntry[] = [];
    for (const entry of entries) {
        if (!matchesDevMenu(entry, site, query)) continue;
        const exact = normalize(devMenuTitle(entry, site)) === term || entry.path === query;
        (exact ? direct : related).push(entry);
    }
    return direct.concat(related);
}
