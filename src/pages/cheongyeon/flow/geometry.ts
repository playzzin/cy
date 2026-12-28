import { coordinates, FlowRow, HUB, inCapital, shortLabel } from './flowModel';

type XY = { x: number; y: number };
type Rect = XY & { width: number; height: number };
export type Caption = Rect & { name: string };
export type MapNode = XY &
    FlowRow & {
        radius: number;
        name: string;
        label?: Caption;
        route: string;
        length: number;
        angle: number;
        tip: XY;
    };

export const cap = (min: number, value: number, max: number) => Math.max(min, Math.min(value, max));

function labelFor(
    node: XY,
    name: string,
    width: number,
    height: number,
    avoid: Rect[],
    force: boolean,
    radius: number,
    isHub = false,
) {
    const w = isHub ? 52 : name.length * 11 + 14;
    const h = isHub ? 27 : 21;
    const gap = radius + 5;
    const choices = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
        [1, -1],
        [-1, -1],
        [1, 1],
        [-1, 1],
    ];
    if (!isHub && node.x > width / 2) choices.reverse();
    for (const extra of [0, 15, 33, 53, 80]) {
        for (const [dx, dy] of choices) {
            const x = node.x - w / 2 + dx * (gap + extra + w / 2);
            const y = node.y - h / 2 + dy * (gap + extra + h / 2);
            if (x < 4 || y < 5 || x + w > width - 4 || y + h > height - 5) continue;
            if (
                avoid.some((r) => x < r.x + r.width + 3 && x + w + 3 > r.x && y < r.y + r.height + 3 && y + h + 3 > r.y)
            )
                continue;
            const rect = { x, y, width: w, height: h, name };
            avoid.push(rect);
            return rect;
        }
    }
    if (force)
        return {
            x: cap(4, node.x - w / 2, width - w - 4),
            y: cap(4, node.y - h - 12, height - h - 4),
            width: w,
            height: h,
            name,
        };
    return undefined;
}

function routePath(from: XY, to: XY, inbound: boolean) {
    const dx = to.x - from.x,
        dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    const bend = cap(0.15, 33 / Math.max(length, 1), 0.42) * (inbound ? 1 : -1);
    const cx = (from.x + to.x) / 2 + dy * bend;
    const cy = (from.y + to.y) / 2 - dx * bend;
    const route = 'M' + from.x + ',' + from.y + 'Q' + cx + ',' + cy + ' ' + to.x + ',' + to.y;
    const tip = { x: (from.x + 2 * cx + to.x) / 4, y: (from.y + 2 * cy + to.y) / 4 };
    return { route, length, tip, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}

export function arrangeMap(
    rows: FlowRow[],
    width: number,
    height: number,
    metro: boolean,
    inbound: boolean,
    selected: string,
    distribution = false,
    scaleMax = 0,
) {
    const displayed = rows.filter((row) => (distribution || row.area !== HUB) && (!metro || inCapital(row.area)));
    const focusPoints = displayed.map((row) => coordinates[row.area]);
    const xs = focusPoints.map(([x]) => x),
        ys = focusPoints.map(([, y]) => y);
    const left = metro ? Math.min(-78, ...xs) : -254;
    const right = metro ? Math.max(-28, ...xs) : 188;
    const top = metro ? Math.min(-201, ...ys) : -306;
    const bottom = metro ? Math.max(-141, ...ys) : 306;
    const scale = Math.min((width - (metro ? 68 : 18)) / (right - left), (height - (metro ? 68 : 32)) / (bottom - top));
    const tx = (width - scale * (right + left)) / 2;
    const ty = (height - scale * (bottom + top)) / 2;
    const transform = 'translate(' + tx + ' ' + ty + ') scale(' + scale + ')';
    const inset = { x: width - 54, y: Math.max(70, height * 0.176) };
    function position(id: string) {
        if (id === '경북 울릉군') return { x: inset.x - 23, y: inset.y - 6 };
        const [x, y] = coordinates[id];
        return { x: tx + scale * x, y: ty + scale * y };
    }
    const hub = position(HUB);
    const max = Math.max(distribution ? Math.max(scaleMax, 0.001) : 1, ...displayed.map((row) => row.count));
    const nodes: MapNode[] = displayed.map((row) => {
        const point = position(row.area);
        const path = inbound ? routePath(point, hub, true) : routePath(hub, point, false);
        const size = Math.sqrt(row.count / max);
        const radius = distribution
            ? (metro ? 3.5 : 2.5) + size * (metro ? 10 : 7)
            : Math.min((metro ? 2.6 : 2.2) + size * 3.6, Math.max(1.6, path.length / 6));
        const name = shortLabel(row.area);
        return { ...row, ...point, ...path, radius, name };
    });
    const avoid: Rect[] = metro
        ? []
        : [
              { x: inset.x - 42, y: inset.y - 21, width: 86, height: 42 },
              { x: width - 47, y: 0, width: 47, height: 62 },
          ];
    // Leave space at both ends for the truck and the load moving off its bed.
    if (!distribution && !inbound && selected) {
        const stop = nodes.find(n => n.area === selected);
        for (const point of stop ? [hub, stop] : [hub]) {
            avoid.push({ x: point.x - 30, y: point.y - 44, width: 60, height: 50 });
        }
    }
    const hubLabel = labelFor(hub, '안산', width, height, distribution ? [] : avoid, true, 13, true)!;
    if (!distribution) avoid.push({ x: hub.x - 15, y: hub.y - 15, width: 30, height: 30 });
    const priority = [...nodes].sort(
        (a, b) => Number(b.area === selected) - Number(a.area === selected) || b.count - a.count || b.length - a.length,
    );
    const limit = Math.max(4, Math.min(metro ? 10 : 15, Math.floor((width * height) / 14500)));
    let labeled = 0;
    const dots = nodes.map((n) => ({
        x: n.x - n.radius,
        y: n.y - n.radius,
        width: n.radius * 2,
        height: n.radius * 2,
    }));
    for (const node of priority) {
        const chosen = node.area === selected;
        if (!chosen && ((!distribution && node.length < (metro ? 14 : 26)) || labeled >= limit)) continue;
        const label = labelFor(node, node.name, width, height, [...avoid, ...dots], chosen, node.radius);
        if (label) {
            node.label = label;
            avoid.push(label);
            labeled++;
        }
    }
    return { hub, hubLabel, nodes, transform, inset, max };
}
