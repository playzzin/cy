import { arrayMove } from '@dnd-kit/sortable';
import { maxQuickLinks, type DevMenuTab } from '../../../../constants/devMenu';
import { MENU_PATHS } from '../../../../constants/menuPaths';
import { arrangeDevMenu, buildDevMenuCatalog, devMenuTitle, resolveDevGroups } from '../../../../components/developer/devMenuCatalog';
import { devMenuUrl, resolveDevTabs } from '../../../../components/developer/devMenuNavigation';
import type { MenuItem, SiteDataType } from '../../../../types/menu';
import type { DevMenuLayout } from '../../../../types/menuSchema';
import { getPositionMenuView } from '../../../../utils/linkedPositionMenus';

export type DevNode = Omit<MenuItem, 'sub' | 'id'> & { id: string; sub?: DevNode[] };
const valueOf = (id: string) => id.slice(id.indexOf(':') + 1);
const styleId = (id: string) => id.replace(/^pin:/, 'screen:');

// Project the actual DEV navigation onto the standard editor, never onto a role's menu array.
export function buildDevTree(data: SiteDataType, siteKey: string) {
    const site = data[siteKey];
    const layout = site.devMenuLayout ?? {};
    const entries = buildDevMenuCatalog(getPositionMenuView(data, siteKey), site.menuRegistrationVersion ? {} : MENU_PATHS).entries;
    const { screens, quick } = arrangeDevMenu(entries, layout, true);
    const tabs = resolveDevTabs(layout);
    const groups = resolveDevGroups(layout);
    const styles = new Map(layout.styles?.map(style => [style.id, style]));
    const nodes = new Map<string, DevNode>();
    const node = (id: string, text: string, sub?: DevNode[], path?: string): DevNode => {
        const item = { ...styles.get(styleId(id)), id, text, sub, path };
        nodes.set(id, item);
        return item;
    };
    const screenNodes = screens.map(e => node('screen:' + e.path, devMenuTitle(e, ''), undefined, e.path));
    const items = tabs.map(tab => node('tab:' + tab.key, tab.label,
        groups.filter(g => g.tab === tab.key).map(g => node('group:' + g.key, g.title,
            screenNodes.filter((_, i) => screens[i].group === g.key))), devMenuUrl(tab.key)));
    items.push(node('quick', layout.quickLabel || '빠른 실행',
        quick.map(e => node('pin:' + e.path, devMenuTitle(e, ''), undefined, e.path))));
    const parent = new Map<string, DevNode>();
    for (const item of nodes.values()) item.sub?.forEach(child => parent.set(child.id, item));
    return { items, nodes, parent, layout, tabs, groups, screens, quick };
}

export type DevTree = ReturnType<typeof buildDevTree>;

export function filterDevTree(items: DevNode[], search: string): DevNode[] {
    const term = search.toLowerCase().replace(/\s/g, '');
    if (!term) return items;
    const filter = (nodes: DevNode[]): DevNode[] => nodes.flatMap(item => {
        if ([item.text, item.path].some(s => s?.toLowerCase().replace(/\s/g, '').includes(term))) return [item];
        const sub = item.sub && filter(item.sub);
        return sub?.length ? [{ ...item, sub }] : [];
    });
    return filter(items);
}

function updateScreen(layout: DevMenuLayout, path: string, change: { title?: string; group?: string }): DevMenuLayout {
    const screens = new Map(layout.screens?.map(s => [s.path, s]));
    screens.set(path, { ...screens.get(path), path, ...change });
    return { ...layout, screens: Array.from(screens.values()) };
}

const styleFields = ['hide', 'icon', 'iconColor', 'activeColor', 'backgroundColor', 'selectedBackgroundColor', 'fontPreset'] as const;

export function editDevNodes(tree: DevTree, changes: MenuItem[]): DevMenuLayout {
    let layout = tree.layout;
    const styles = new Map(layout.styles?.map(s => [s.id, s]));
    for (const change of changes) {
        const node = tree.nodes.get(change.id ?? '');
        if (!node) continue;
        const id = styleId(node.id);
        const title = change.text;
        if (title !== node.text && title.trim() && title.trim() !== '-') {
            if (id.startsWith('tab:')) {
                layout = { ...layout, tabs: tree.tabs.map(t => t.key === valueOf(id) ? { ...t, label: title } : t) };
            } else if (id.startsWith('group:')) {
                layout = { ...layout, groups: tree.groups.map(g => g.key === valueOf(id) ? { ...g, title } : g) };
            } else if (id === 'quick') layout = { ...layout, quickLabel: title };
            else layout = updateScreen(layout, valueOf(id), { title });
        }
        if (styleFields.some(field => node[field] !== change[field])) {
            const style = { ...styles.get(id), id };
            for (const field of styleFields) {
                if (node[field] === change[field]) continue;
                if (!change[field]) delete style[field];
                else Object.assign(style, { [field]: change[field] });
            }
            if (Object.keys(style).length === 1) styles.delete(id);
            else styles.set(id, style);
            layout = { ...layout, styles: Array.from(styles.values()) };
        }
    }
    return layout;
}

export function pinDevScreen(tree: DevTree, path: string, pin: boolean) {
    const paths = tree.quick.map(e => e.path);
    if (!tree.nodes.has('screen:' + path) || paths.includes(path) === pin || (pin && paths.length >= maxQuickLinks)) return tree.layout;
    return { ...tree.layout, quickPaths: pin ? [...paths, path] : paths.filter(p => p !== path) };
}

export function moveDevNode(tree: DevTree, id: string, target: string): DevMenuLayout {
    const { nodes, parent, layout, tabs, groups, screens, quick } = tree;
    if (!nodes.has(id) || !nodes.has(target) || id === target || id === 'quick') return layout;
    const toGroup = target.startsWith('screen:') ? parent.get(target)?.id : target;
    const toTab = toGroup?.startsWith('group:') ? parent.get(toGroup)?.id : toGroup;
    const from = valueOf(id);
    if (id.startsWith('tab:') && toTab?.startsWith('tab:')) {
        const index = (key: string) => tabs.findIndex(t => t.key === key);
        return { ...layout, tabs: arrayMove(tabs, index(from), index(valueOf(toTab))) };
    }
    if (id.startsWith('group:') && toTab?.startsWith('tab:') && toGroup !== id) {
        const tab = valueOf(toTab) as DevMenuTab;
        const next = groups.map(g => g.key === from ? { ...g, tab } : g);
        const index = (key: string) => next.findIndex(g => g.key === key);
        return { ...layout, groups: arrayMove(next, index(from), toGroup?.startsWith('group:') ? index(valueOf(toGroup)) : next.length - 1) };
    }
    if (id.startsWith('pin:') && target.startsWith('pin:')) {
        const paths = quick.map(e => e.path);
        return { ...layout, quickPaths: arrayMove(paths, paths.indexOf(from), paths.indexOf(valueOf(target))) };
    }
    if (!id.startsWith('screen:')) return layout;
    if (target === 'quick' || target.startsWith('pin:')) return pinDevScreen(tree, from, true);
    if (!toGroup?.startsWith('group:')) return layout;
    const next = parent.get(id)?.id === toGroup ? layout : updateScreen(layout, from, { group: valueOf(toGroup) });
    const paths = screens.map(e => e.path);
    return { ...next, order: arrayMove(paths, paths.indexOf(from), target.startsWith('screen:') ? paths.indexOf(valueOf(target)) : paths.length - 1) };
}
