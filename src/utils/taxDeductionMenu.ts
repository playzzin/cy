import { MENU_PATHS } from '../constants/menuPaths';
import type { MenuItem, SiteData, SiteDataType } from '../types/menu';

const label = '세금공제관리';
const path = MENU_PATHS[label];
const TAX_DEDUCTION_VERSION = 4;
const compact = (s: string) => s.replace(/\s/g, '');
const pathOf = (item: MenuItem) => (item.path || MENU_PATHS[item.text])?.split(/[?#]/)[0].replace(/\/+$/, '');

type Items = (MenuItem | string)[];
function find(items: Items, matches: (item: MenuItem) => boolean): { item: MenuItem; items: Items; index: number } | undefined {
    for (const [index, value] of items.entries()) {
        const item = typeof value === 'string' ? { text: value } : value;
        if (matches(item)) return { item, items, index };
        const child = item.sub && find(item.sub, matches);
        if (child) return child;
    }
}

function targetFolder(site: SiteData) {
    if ((site.menuRegistrationVersion ?? 0) >= TAX_DEDUCTION_VERSION || !Array.isArray(site.menu)) return;
    return find(site.menu, item => compact(item.text) === '세무관리' && Array.isArray(item.sub))?.item;
}

export const needsTaxDeductionMenu = (config: SiteDataType) => Object.values(config).some(site => targetFolder(site));

/** Register once in existing tax folders, including nested position menus. Later edits belong to the menu manager. */
export function ensureTaxDeductionMenu(config: SiteDataType): void {
    Object.entries(config).forEach(([key, site]) => {
        const folder = targetFolder(site);
        if (!folder?.sub) return;
        site.menuRegistrationVersion = TAX_DEDUCTION_VERSION;
        const id = key + '-tax-deductions';
        const isDeduction = (item: MenuItem) => pathOf(item) === path || compact(item.text) === label || item.id === id;
        const existing = find(site.menu, isDeduction);
        if (existing) {
            // Only relocate the default link previously inserted alongside monthly payroll.
            if (existing.items !== folder.sub && existing.item.id === id && pathOf(existing.item) === path &&
                existing.items.some(item => typeof item !== 'string' && pathOf(item) === '/payroll/monthly-wage')) {
                folder.sub.push(...existing.items.splice(existing.index, 1));
            }
            return;
        }
        if (find(site.trash ?? [], isDeduction) ||
            site.deletedItems?.some(value => compact(value) === label || value === path || value === id)) return;

        const scope = find(site.menu, item => pathOf(item) === '/payroll/monthly-wage')?.item ?? folder;
        folder.sub.push({
            id, text: label, path, icon: 'faCalculator',
            ...(scope.roles ? { roles: [...scope.roles] } : {}),
            ...(scope.hide !== undefined ? { hide: scope.hide } : {}),
        });
    });
}
