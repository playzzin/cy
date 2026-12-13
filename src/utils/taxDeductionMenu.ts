import { MENU_PATHS } from '../constants/menuPaths';
import type { MenuItem, SiteDataType } from '../types/menu';

const label = '세금공제관리';
const path = MENU_PATHS[label];
const pathOf = (item: MenuItem | string) =>
    (typeof item === 'string' ? MENU_PATHS[item] : item.path || MENU_PATHS[item.text])?.split(/[?#]/)[0];
const contains = (items: (MenuItem | string)[]): boolean => items.some(item =>
    pathOf(item) === path || (typeof item !== 'string' && Boolean(item.sub && contains(item.sub))));

/** Inherit the monthly payroll menu scope without updating persisted menu settings. */
export function ensureTaxDeductionMenu(config: SiteDataType): void {
    Object.entries(config).forEach(([id, site]) => {
        if (!Array.isArray(site.menu) || contains(site.menu) || contains(site.trash ?? [])
            || site.deletedItems?.some(item => item === label || item === path || item === id + '-tax-deductions')) return;
        const insert = (items: (MenuItem | string)[]): boolean => {
            const index = items.findIndex(item => pathOf(item) === '/payroll/monthly-wage');
            if (index < 0) return items.some(item => typeof item !== 'string' && !!item.sub && insert(item.sub));
            const anchor = items[index];
            const scope = typeof anchor === 'string' ? undefined : anchor;
            items.splice(index + 1, 0, {
                id: id + '-tax-deductions', text: label, path, icon: 'fa-calculator',
                ...(scope?.roles ? { roles: [...scope.roles] } : {}),
                ...(scope?.hide !== undefined ? { hide: scope.hide } : {}),
            });
            return true;
        };
        insert(site.menu);
    });
}
