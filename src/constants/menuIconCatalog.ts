import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faChartPie, fas } from '@fortawesome/free-solid-svg-icons';
import { resolveIcon } from './iconMap';

// Keep the full picker catalog inside the lazy menu editor and DEV workspace.
// The ordinary sidebar continues to use the small, statically imported icon map.
const icons = new Map(Object.entries(fas));
export const menuIconNames = Array.from(icons.keys()).sort();

// The picker stores export names, while older settings also use CSS names.
for (const name of menuIconNames) {
    const icon = fas[name];
    icons.set('fa-' + icon.iconName, icon);
    for (const alias of icon.icon[2]) {
        if (typeof alias === 'string') icons.set('fa-' + alias, icon);
    }
}

export function resolveMenuIcon(name?: string, fallback: IconDefinition = faChartPie): IconDefinition {
    const key = typeof name === 'string' ? name.trim() : '';
    if (!key.startsWith('fa')) return fallback;
    return icons.get(key) ?? resolveIcon(key, fallback);
}
