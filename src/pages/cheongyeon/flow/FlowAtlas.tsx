import React, { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import korea from './korea.json';
import { FlowRow, HUB, areaLabel, inCapital } from './flowModel';
import { arrangeMap, cap, Caption, MapNode } from './geometry';
import MapDelivery, { DeliveryPath, routeColors, type Trip } from './MapDelivery';

type Props = {
    rows: FlowRow[];
    inbound: boolean;
    metro: boolean;
    playing: boolean;
    selected: string;
    spotlight?: string;
    delivery?: Trip;
    metricUnit?: string;
    scaleMax?: number;
    onSelect: (area: string) => void;
};

function useFrameSize(frame: React.RefObject<HTMLDivElement | null>) {
    const [size, set] = useState({ width: 0, height: 0 });
    useLayoutEffect(() => {
        const el = frame.current;
        if (!el) return;
        const update = () => set({ width: el.clientWidth, height: el.clientHeight });
        update();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(update);
        observer.observe(el);
        return () => observer.disconnect();
    }, [frame]);
    return size;
}

function MarkerLabel({
    box,
    point,
    hub,
    active,
    tone,
}: {
    box: Caption;
    point: { x: number; y: number };
    hub?: boolean;
    active: boolean;
    tone?: string;
}) {
    const x = cap(box.x + 2, point.x, box.x + box.width - 2);
    const y = cap(box.y + 2, point.y, box.y + box.height - 2);
    return (
        <g className={'af-label' + (hub ? ' hub' : '') + (active ? ' selected' : '')}>
            <path
                d={'M' + point.x + ',' + point.y + 'L' + x + ',' + y}
                fill="none"
                stroke={hub ? '#ffce76' : '#83b4c8'}
                strokeWidth={1}
                opacity={0.76}
            />
            <rect x={box.x} y={box.y} width={box.width} height={box.height} rx={hub ? 7 : 5}
                style={tone ? { fill: tone, stroke: tone } : undefined} />
            <text
                x={box.x + box.width / 2}
                y={box.y + box.height / 2 + 0.5}
                dominantBaseline="middle"
                textAnchor="middle"
            >
                {box.name}
            </text>
        </g>
    );
}

const Geography = memo(function Geography({ id, transform, metro }: { id: string; transform: string; metro: boolean }) {
    return (
        <g transform={transform} fillRule="evenodd" strokeLinejoin="round">
            {korea.map.map((r) => (
                <path
                    key={r.name}
                    d={r.d}
                    fill={'url(#' + id + (r.name === '경기' ? 'gg' : 'land') + ')'}
                    stroke={metro ? '#4c7d96' : '#417796'}
                    strokeWidth={metro ? 1.1 : 0.86}
                    vectorEffect="non-scaling-stroke"
                />
            ))}
            {metro && (
                <path
                    d={korea.districts}
                    fill="none"
                    stroke="#6795ac"
                    strokeOpacity={0.49}
                    strokeWidth={0.74}
                    vectorEffect="non-scaling-stroke"
                />
            )}
        </g>
    );
});

const OUTPUT_COLORS = ['#60dceb', '#79edc8', '#ffe390', '#ffad60', '#ff7068'];
function outputTone(value: number, max: number) {
    const ratio = value / max;
    return OUTPUT_COLORS[ratio >= 0.8 ? 4 : ratio >= 0.55 ? 3 : ratio >= 0.32 ? 2 : ratio >= 0.14 ? 1 : 0];
}
function OutputPoint({ node, max, selected, index }: { node: MapNode; max: number; selected: string; index: number }) {
    const { radius: r, area, x, y, count } = node;
    const color = outputTone(count, max);
    const active = selected === area;
    const ping = active || (!selected && index < 5);
    return (
        <g className="af-data-mark" transform={'translate(' + x + ' ' + y + ')'} opacity={selected && !active ? 0.35 : 1}>
            {ping && (
                <circle r={r + 4} stroke={color} strokeWidth={1.2} fill="none">
                    <animate
                        attributeName="r"
                        values={[r + 1, r + 17].join(';')}
                        begin={-index * 0.43 + 's'}
                        dur="2.6s"
                        repeatCount="indefinite"
                    />
                    <animate
                        attributeName="opacity"
                        values=".92;0"
                        begin={-index * 0.43 + 's'}
                        dur="2.6s"
                        repeatCount="indefinite"
                    />
                </circle>
            )}
            <circle r={r + 1} fill="#051827" stroke={active ? 'white' : color} strokeWidth={active ? 2 : 1} />
            <circle r={Math.max(1.6, r - 0.7)} fill={color} />
            <circle r={r * 0.4} fill="#fff" opacity={0.87} />
        </g>
    );
}
function Route({
    node,
    index,
    max,
    id,
    active,
    dimmed,
    intro,
}: {
    node: MapNode;
    index: number;
    max: number;
    id: string;
    active: boolean;
    dimmed: boolean;
    intro: boolean;
}) {
    const weight = Math.sqrt(node.count / max);
    const opacity = dimmed ? 0.15 : 1;
    const width = (active ? 2.6 : 0.8) + weight * 2.2;
    // Long hauls set off first, so the first wave converges on the hub together.
    const distance = Math.min(1, node.length / 350);
    const seconds = 2.1 + 1.5 * distance;
    const delay = (1 - distance) * .8 + ((index * .618) % 1) * .56;
    const reveal = .8 + distance * .8;
    const size = cap(0.38, node.length / 98, 1);
    return (
        <g opacity={opacity} className="af-line">
            <path
                d={node.route}
                fill="none"
                stroke="var(--signal)"
                strokeOpacity={active ? 0.34 : 0.095}
                strokeWidth={width + 3}
            />
            <path
                d={node.route}
                fill="none"
                stroke={active ? '#fff' : 'var(--signal)'}
                strokeOpacity={active ? 1 : 0.48 + weight * 0.34}
                strokeWidth={width}
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={intro ? 1 : 0}
            >
                {intro && (
                    <animate attributeName="stroke-dashoffset" from="1" to="0" begin={delay * .6 + 's'}
                        calcMode="spline" keySplines=".25 .07 .22 1" dur={reveal + 's'} fill="freeze" />
                )}
            </path>
            {node.length > 44 && (
                <path
                    transform={'translate(' + node.tip.x + ' ' + node.tip.y + ') rotate(' + node.angle + ')'}
                    fill="var(--signal-light)"
                    d="M-4 -3.1 3.8 0 -4 3.1 -2.4 0Z"
                />
            )}
            {node.length > 10 && (
                <g opacity="0">
                    <animateMotion
                        path={node.route}
                        begin={delay + 's'}
                        dur={seconds + 's'}
                        rotate="auto"
                        calcMode="spline"
                        keyTimes="0;1"
                        keyPoints="0;1"
                        keySplines=".28 .12 .67 .94"
                        repeatCount="indefinite"
                    />
                    <animate
                        attributeName="opacity"
                        values="0;1;1;0"
                        keyTimes="0;.11;.89;1"
                        begin={delay + 's'}
                        dur={seconds + 's'}
                        repeatCount="indefinite"
                    />
                    <g transform={'scale(' + size + ')'}>
                        <path d="M-30 0Q-15 -.6 0 -2V2Q-15 .6 -30 0" fill={'url(#' + id + 'trail)'} />
                        <circle r={active ? 13 : 10} fill={'url(#' + id + 'flare)'} />
                        <circle r={1.9 + weight * 0.7} fill="#fff" />
                    </g>
                </g>
            )}
        </g>
    );
}

export default function FlowAtlas({ rows, inbound, metro, playing, selected, spotlight, delivery, onSelect, metricUnit, scaleMax }: Props) {
    const distribution = !!metricUnit;
    const frame = useRef<HTMLDivElement>(null);
    const svg = useRef<SVGSVGElement>(null);
    const [intro] = useState(playing);
    const id = 'af' + useId().replace(/[^a-z0-9]/gi, '');
    const { width, height } = useFrameSize(frame);
    const ready = width > 100 && height > 100;
    // Automatic emphasis is visual only. Pins and the detail panel keep their actual selection.
    const focus = spotlight && (!metro || inCapital(spotlight)) ? spotlight : '';
    const emphasis = selected || focus;
    const { hub, hubLabel, nodes, transform, inset, max, fleet } = useMemo(
        () =>
            arrangeMap(
                rows,
                Math.max(width, 150),
                Math.max(height, 180),
                metro,
                inbound,
                emphasis,
                distribution,
                scaleMax,
                delivery?.areas,
            ),
        [width, height, metro, inbound, rows, emphasis, distribution, scaleMax, delivery],
    );
    const featured = focus && !selected ? nodes.find(node => node.area === focus) : undefined;
    const highlighted = (area: string) => area === emphasis || !!delivery?.areas.includes(area);
    const dim = (area: string) => !!(emphasis || fleet.length) && !highlighted(area);
    useLayoutEffect(() => {
        const root = svg.current;
        if (!root) return;
        if (playing) root.unpauseAnimations?.();
        else root.pauseAnimations?.();
    }, [playing, ready]);
    const unit = metricUnit || (inbound ? '명' : '곳');
    const pin = (area: string, count: number, x: number, y: number, caption?: Caption) => {
        const name = (area === HUB && !distribution ? '안산 내' : areaLabel(area)) + ' ' + count + unit;
        return (
            <button
                key={area + (caption ? 'name' : 'pin')}
                type="button"
                className="af-hit"
                aria-label={name + ' 지도에서 강조'}
                title={name}
                aria-pressed={selected === area}
                tabIndex={-1}
                onClick={() => onSelect(area)}
                style={
                    caption
                        ? { left: caption.x, top: caption.y, width: caption.width, height: caption.height }
                        : { left: x - 10, top: y - 10, width: 20, height: 20 }
                }
            />
        );
    };
    const local = !distribution && rows.find((row) => row.area === HUB);
    return (
        <div ref={frame} className={'af-atlas' + (metro ? ' metro' : ' national')}>
            {ready && (
                <>
                    <svg
                        ref={svg}
                        aria-hidden="true"
                        viewBox={'0 0 ' + width + ' ' + height}
                        width={width}
                        height={height}
                    >
                        <defs>
                            <linearGradient id={id + 'land'} x1="0" y1="0" x2=".7" y2="1">
                                <stop stopColor="#224865" />
                                <stop offset="1" stopColor="#142e48" />
                            </linearGradient>
                            <linearGradient id={id + 'gg'} x1="0" y1="0" x2=".8" y2="1">
                                <stop stopColor="#255470" />
                                <stop offset="1" stopColor="#1c425f" />
                            </linearGradient>
                            {distribution &&
                                OUTPUT_COLORS.map((tone) => (
                                    <radialGradient key={tone} id={id + 'heat-' + tone.slice(1)}>
                                        <stop stopColor={tone} stopOpacity=".86" />
                                        <stop offset=".42" stopColor={tone} stopOpacity=".34" />
                                        <stop offset="1" stopColor={tone} stopOpacity="0" />
                                    </radialGradient>
                                ))}
                            <linearGradient id={id + 'trail'}>
                                <stop stopColor="var(--signal)" stopOpacity="0" />
                                <stop offset=".57" stopColor="var(--signal)" stopOpacity=".64" />
                                <stop offset="1" stopColor="#f6ffff" />
                            </linearGradient>
                            <radialGradient id={id + 'flare'}>
                                <stop stopColor="var(--signal-light)" />
                                <stop offset="1" stopColor="var(--signal)" stopOpacity="0" />
                            </radialGradient>
                            <radialGradient id={id + 'gold'}>
                                <stop stopColor="#ffd16a" stopOpacity=".8" />
                                <stop offset="1" stopColor="#ff9a35" stopOpacity="0" />
                            </radialGradient>
                        </defs>
                        <Geography id={id} transform={transform} metro={metro} />
                        {!metro && (
                            <>
                                <g transform={'translate(' + inset.x + ' ' + inset.y + ')'} className="af-isles">
                                    <rect
                                        width="87"
                                        height="42"
                                        x="-43"
                                        y="-21"
                                        rx="6"
                                        fill="#0b1c31"
                                        stroke="#35536e"
                                        strokeDasharray="3 3"
                                    />
                                    <path
                                        transform="translate(-198 94) scale(.58)"
                                        d={korea.islands}
                                        fill="#5681a0"
                                        stroke="#8caec4"
                                        strokeWidth="1"
                                    />
                                    <text x="-22" y="13">
                                        울릉도
                                    </text>
                                    <text x="24" y="13">
                                        독도
                                    </text>
                                </g>
                                <g transform={'translate(' + (width - 26) + ' 24)'} className="af-north">
                                    <text y="-8">N</text>
                                    <path d="M0 0 7 20 0 16 -7 20Z" fill="#d4f2ff" />
                                    <path d="M0 0 7 20 0 16Z" fill="#5281a6" />
                                </g>
                            </>
                        )}
                        {distribution &&
                            nodes.map(({ area, x, y, radius, count }) => {
                                const tone = outputTone(count, max);
                                return (
                                    <circle
                                        key={area}
                                        cx={x}
                                        cy={y}
                                        className="af-data-mark"
                                        r={radius * 4.5}
                                        color={tone}
                                        fill={'url(#' + id + 'heat-' + tone.slice(1) + ')'}
                                        opacity={emphasis && emphasis !== area ? 0.06 : 0.78}
                                    />
                                );
                            })}
                        {!distribution && (
                            <g className="af-route-layer">
                                {nodes.map((node, index) => (
                                    <Route
                                        key={node.area}
                                        node={node}
                                        index={index}
                                        max={max}
                                        active={highlighted(node.area)}
                                        dimmed={dim(node.area)}
                                        id={id}
                                        intro={intro}
                                    />
                                ))}
                                {featured && (
                                    <g className="af-feature" key={'route-' + featured.area} fill="none" strokeLinecap="round">
                                        <path d={featured.route} stroke="var(--signal)" strokeOpacity=".27" strokeWidth="10" />
                                        <path d={featured.route} className="af-trace" pathLength="100" strokeWidth="4"
                                            strokeDasharray="16 84" stroke="var(--signal)" />
                                        <circle cx={featured.x} cy={featured.y} r={featured.radius + 3}
                                            className="af-ring" stroke="var(--signal-light)" strokeWidth="1.6" />
                                    </g>
                                )}
                            </g>
                        )}
                        {delivery && fleet.map(({ area, index, stop }) => <DeliveryPath key={delivery.id + '/path/' + area}
                            hub={hub} stop={stop} tone={routeColors[index]} />)}
                        {nodes.map(
                            (node) =>
                                node.label && (
                                    <g key={node.area} className="af-data-mark" opacity={dim(node.area) ? 0.52 : 1}>
                                        <MarkerLabel box={node.label} point={node} active={highlighted(node.area)}
                                            tone={delivery && routeColors[delivery.areas.indexOf(node.area)]} />
                                    </g>
                                ),
                        )}
                        {distribution
                            ? nodes.map((node, index) => (
                                  <OutputPoint
                                      key={node.area}
                                      node={node}
                                      max={max}
                                      selected={emphasis}
                                      index={index}
                                  />
                              ))
                            : nodes.map(({ x, y, radius, area }) => (
                                  <g
                                      key={area}
                                      transform={'translate(' + x + ' ' + y + ')'}
                                      className="af-data-mark"
                                      opacity={dim(area) ? 0.34 : 1}
                                  >
                                      <circle r={radius + 4} fill="var(--signal)" opacity=".17" />
                                      <circle r={radius} fill="#0a2339" stroke="var(--signal)" strokeWidth={1.5} />
                                      <circle r={radius * 0.53} fill="#fff" />
                                      {highlighted(area) && (
                                          <circle r={radius + 5} stroke="#fff" fill="none" strokeWidth={1.6} />
                                      )}
                                  </g>
                              ))}
                        {!distribution && (
                            <>
                                <MarkerLabel point={hub} box={hubLabel} active={selected === HUB} hub />
                                <g transform={'translate(' + hub.x + ' ' + hub.y + ')'}>
                                    <circle r="29" fill={'url(#' + id + 'gold)'} />
                                    <circle className="af-handoff-ring" r="12" stroke="#ffdb92" strokeWidth="1.4" fill="none" />
                                    {intro && (
                                        <circle r="10" fill="none" stroke="var(--signal-light)" opacity="0">
                                            <animate attributeName="r" values={inbound ? '74;10' : '10;74'}
                                                dur="1.35s" begin={inbound ? '2.2s' : '0s'} />
                                            <animate attributeName="opacity" values="0;.66;0"
                                                dur="1.35s" begin={inbound ? '2.2s' : '0s'} />
                                        </circle>
                                    )}
                                    {[0, 1.45].map((start) => (
                                        <circle key={start} r="11" fill="none" stroke="#ffcc6c" strokeWidth="1.3">
                                            <animate
                                                attributeName="r"
                                                values="9;30"
                                                begin={-start + 's'}
                                                dur="2.9s"
                                                repeatCount="indefinite"
                                            />
                                            <animate
                                                attributeName="opacity"
                                                values=".85;0"
                                                begin={-start + 's'}
                                                dur="2.9s"
                                                repeatCount="indefinite"
                                            />
                                        </circle>
                                    ))}
                                    <circle r="9" fill="#382e21" stroke="#ffc563" strokeWidth="2" />
                                    <circle r="5.3" fill="#ffca69" />
                                    <circle r="2.2" fill="#fffdf4" />
                                </g>
                            </>
                        )}
                        {delivery && fleet.map(({ area, index, stop, size, offset }) => <MapDelivery
                            key={delivery.id + '/' + area} hub={hub} stop={stop} size={size}
                            offset={offset} tone={routeColors[index]} cargo={delivery.cargo} />)}
                    </svg>
                    {nodes.map((n) => pin(n.area, n.count, n.x, n.y))}
                    {nodes.map((n) => n.label && pin(n.area, n.count, n.x, n.y, n.label))}
                    {local && pin(HUB, local.count, hub.x, hub.y, hubLabel)}
                </>
            )}
        </div>
    );
}
