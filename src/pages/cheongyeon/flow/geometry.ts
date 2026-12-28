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
    hasFleet = false,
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
    const occupied = (x: number, y: number) => avoid.some(r =>
        x < r.x + r.width + 3 && x + w + 3 > r.x && y < r.y + r.height + 3 && y + h + 3 > r.y);
    for (const extra of [0, 15, 33, 53, 80]) {
        for (const [dx, dy] of choices) {
            const x = node.x - w / 2 + dx * (gap + extra + w / 2);
            const y = node.y - h / 2 + dy * (gap + extra + h / 2);
            if (x < 4 || y < 5 || x + w > width - 4 || y + h > height - 5) continue;
            if (occupied(x, y)) continue;
            const rect = { x, y, width: w, height: h, name };
            avoid.push(rect);
            return rect;
        }
    }
    // The departure fan can occupy all eight usual directions. Find the
    // nearest open space rather than putting a required label under a truck.
    if (force && hasFleet) {
        let nearest: Caption | undefined;
        let distance = Infinity;
        for (let y = 5; y + h <= height-5; y += 10) {
            for (let x = 4; x + w <= width-4; x += 10) {
                const d = (x + w/2 - node.x) ** 2 + (y + h/2 - node.y) ** 2;
                if (d >= distance || occupied(x,y)) continue;
                nearest = { x, y, width: w, height: h, name };
                distance = d;
            }
        }
        if (nearest) {
            avoid.push(nearest);
            return nearest;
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

// A leader connects each enlarged vehicle to its exact position on the route.
// Try offsets once per wave, checking the curved paths together, not per frame.
function placeFleet(hub: XY, nodes: MapNode[], areas: string[], width: number, height: number, avoid: Rect[]) {
    const size = width < 320 ? 1.2 : 1.36;
    const w = 28 * size, h = 16 * size;
    // The load extends 24 units from the origin and moves another 9 off
    // the bed, lifting by 6. Include a margin for outlines at either edge.
    const edgeX = 35 * size, edgeY = 20 * size;
    const routes = areas.flatMap((area, index) => {
        const stop = nodes.find(n => n.area === area);
        if (!stop && area !== HUB) return [];
        const end = stop || hub;
        const samples = Array.from({ length: 13 }, (_, i) => {
            const t = i / 12;
            const axis = (key: keyof XY) => hub[key] * (1 - t) + end[key] * t
                + 4 * t * (1 - t) * ((stop?.tip || hub)[key] - (hub[key] + end[key]) / 2);
            return { x: axis('x'), y: axis('y') };
        });
        const options = [[0,-41],[0,41],[-56,0],[56,0],[-48,-38],[48,-38],[-48,38],[48,38],
            [-72,-23],[72,-23],[-72,23],[72,23],[0,68],[0,-68],[-40,60],[40,60],[-40,-60],[40,-60]];
        const choices = options.map(([x,y]) => {
            const trail = samples.map(p => ({ x: p.x + x, y: p.y + y }));
            let penalty = Math.hypot(x, y);
            trail.forEach(p => {
                if (p.x < edgeX || p.x > width-edgeX || p.y < edgeY || p.y > height-edgeY) penalty += 10000;
                if (Math.abs(hub.x - p.x) < w+10 && Math.abs(hub.y - p.y) < h+10) penalty += 70;
                if (avoid.some(r => p.x+w > r.x && p.x-w < r.x+r.width && p.y+h > r.y && p.y-h < r.y+r.height)) penalty += 15;
            });
            return { offset: { x, y }, penalty, trail };
        });
        return [{ area, stop, index, choices: choices.sort((a,b) => a.penalty-b.penalty) }];
    });
    // At most three vehicles. Choose the combination together so the first
    // vehicle cannot block the only clear lane for the last one.
    type Lane = typeof routes[number]['choices'][number];
    let best: Lane[] = [];
    let bestCost = Infinity;
    const fit = (lanes: Lane[], cost: number) => {
        if (cost >= bestCost) return;
        if (lanes.length === routes.length) {
            best = [...lanes];
            bestCost = cost;
            return;
        }
        for (const choice of routes[lanes.length].choices) {
            if (cost + choice.penalty >= bestCost) break;
            const overlap = lanes.some(lane => choice.trail.some((p,i) =>
                Math.abs(lane.trail[i].x - p.x) < 2*w+5 && Math.abs(lane.trail[i].y - p.y) < 2*h+5));
            fit([...lanes, choice], cost + choice.penalty + (overlap ? 5000 : 0));
        }
    };
    fit([], 0);
    return routes.map(({ area, stop, index }, i) => {
        for (const p of best[i].trail) avoid.push({ x:p.x-w, y:p.y-h, width:2*w, height:2*h });
        return { area, stop, index, offset: best[i].offset, size };
    });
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
    deliveries: string[] = [],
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
    const fleet = placeFleet(hub, nodes, deliveries, width, height, avoid);
    const hubLabel = labelFor(hub, '안산', width, height, distribution ? [] : avoid, true, 13, true, !!fleet.length)!;
    if (!distribution) avoid.push({ x: hub.x - 15, y: hub.y - 15, width: 30, height: 30 });
    const highlighted = (area: string) => area === selected || deliveries.includes(area);
    const priority = [...nodes].sort(
        (a, b) => Number(highlighted(b.area)) - Number(highlighted(a.area)) || b.count - a.count || b.length - a.length,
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
        const chosen = highlighted(node.area);
        if (!chosen && ((!distribution && node.length < (metro ? 14 : 26)) || labeled >= limit)) continue;
        const label = labelFor(node, node.name, width, height, [...avoid, ...dots], chosen, node.radius, false, !!fleet.length);
        if (label) {
            node.label = label;
            avoid.push(label);
            labeled++;
        }
    }
    return { hub, hubLabel, nodes, transform, inset, max, fleet };
}
