import React, { useLayoutEffect, useRef } from 'react';
import type { MapNode } from './geometry';

export const materials = [
    { label: '수직재 P-17', page: 6 },
    { label: '수평재 H-18', page: 6 },
    { label: '안전발판 500', page: 12 },
];
export const tripTime = 5000;
export const routeColors = ['#62f1d5', '#ffbe72', '#93ccff'];
export type Trip = { areas: string[]; cargo: number; id: string };

type Point = { x: number; y: number };
type Props = { hub: Point; stop?: MapNode; cargo: number; size: number; offset: Point; tone: string };

function Cargo({ kind }: { kind: number }) {
    if (kind === 2) return <g stroke="#12415b" strokeWidth=".8">
        {[-24,-19,-14].map(y => <g key={y} transform={`translate(-24 ${y})`}>
            <rect width="31" height="5" rx="1" fill="#f2faff" />
            <path d="M3 2h25" strokeDasharray="2 1.5" strokeWidth="1.5" />
            <path d="M1 0V5M30 0V5" stroke="#f8a854" strokeWidth="2" />
        </g>)}
    </g>;
    return <g>
        {[-23,-18,-13].map(y => <g key={y} transform={`translate(-23 ${y})`}>
            <rect width="30" height="4" rx="1.7" fill="#c2d7e4" stroke="#1b364b" strokeWidth=".8" />
            <path d="M1 1H29" stroke="white" strokeWidth=".7" />
            {kind === 0 ? <path d="M5 -1V5 M15 -1V5 M25 -1V5" stroke="#6386a2" strokeWidth="2.5" />
                : <path d="M1 0V5 M29 0V5" stroke="#ffc368" strokeWidth="3" />}
        </g>)}
        <path d="M-14 -24V-8 M-2 -24V-8" stroke="#ff9842" strokeWidth="2" />
    </g>;
}

const timing = { begin: 'indefinite', dur: tripTime + 'ms', fill: 'freeze' } as const;

function useTripStart(route: string) {
    const group = useRef<SVGGElement>(null);
    // Inserted routes share the atlas's SVG time, including pause/resume and
    // reduced motion. Start this trip now, not at the document's time zero.
    useLayoutEffect(() => {
        group.current?.querySelectorAll<SVGAnimationElement>('[begin="indefinite"]').forEach(a => a.beginElement?.());
    }, [route]);
    return group;
}

export function DeliveryPath({ hub, stop, tone }: Pick<Props, 'hub' | 'stop' | 'tone'>) {
    const route = stop?.route || '';
    const destination = stop || hub;
    const group = useTripStart(route);
    return <g ref={group} className="af-delivery-path" pointerEvents="none" aria-hidden="true">
        {route && <>
            <path d={route} fill="none" stroke="#071a2d" strokeOpacity=".85" strokeWidth="5" />
            <path d={route} fill="none" pathLength="1" stroke={tone} strokeWidth="3" strokeLinecap="round" strokeDasharray="1" strokeDashoffset="1">
                <animate {...timing} attributeName="stroke-dashoffset" values="1;1;0;0" keyTimes="0;.15;.73;1" />
            </path>
        </>}
        <g transform={`translate(${destination.x} ${destination.y})`}>
            <circle r="11" fill="none" stroke={tone} strokeWidth="2">
                <animate {...timing} attributeName="r" values="11;11;26;12" keyTimes="0;.73;.89;1" />
                <animate {...timing} attributeName="opacity" values=".7;.7;0;1" keyTimes="0;.73;.89;1" />
            </circle>
            <g opacity="0">
                <animate {...timing} attributeName="opacity" values="0;0;1;1" keyTimes="0;.83;.92;1" />
                <circle r="8" fill={tone} stroke="#d0fff6" />
                <path d="M-4 0l3 3 5-6" fill="none" stroke="#052537" strokeWidth="2.5" />
            </g>
        </g>
    </g>;
}

export default function MapDelivery({ hub, stop, cargo, size, offset, tone }: Props) {
    // Use the atlas path verbatim. A local delivery unloads at the hub without drawing an invented route.
    const route = stop?.route || '';
    const destination = stop || hub;
    const flip = destination.x < hub.x ? -1 : 1;

    const group = useTripStart(route);
    return <g ref={group} className="af-delivery" pointerEvents="none" aria-hidden="true">
        <g transform={route ? undefined : `translate(${hub.x} ${hub.y})`}>
            {route && <animateMotion {...timing} path={route} keyPoints="0;0;1;1" keyTimes="0;.15;.73;1" calcMode="linear" />}
            <line x2={offset.x} y2={offset.y} stroke="#061727" strokeWidth="3" />
            <line x2={offset.x} y2={offset.y} stroke={tone} strokeWidth="1.5" strokeDasharray="3 2" />
            <circle r="4" fill={tone} stroke="#e6ffff" strokeWidth="1.5" />
            <g className="af-truck" transform={`translate(${offset.x} ${offset.y}) scale(${size * flip} ${size}) translate(0 12)`} strokeLinejoin="round">
                <ellipse rx="24" ry="3.5" fill="#010b16" opacity=".65" />
                <path d="M-24 -9H9V-20H19L25 -12V-4H-24Z" stroke="#09253b" strokeWidth="3" />
                <path d="M-24 -9H9V-21H19L25 -12V-4H-24Z" fill={tone} stroke="#e9ffff" strokeWidth="1.1" />
                <path d="M12 -19H18L23 -12H12Z" fill="#0b344b" />
                <path d="M13 -18H17L14 -13H13Z" fill="#74b6d2" />
                <path d="M11 -10H14M19 -11V-9" stroke="#133859" strokeWidth=".9" />
                <path d="M-23 -7H8" stroke="#fbd187" strokeWidth="3" />
                <path d="M22 -8H25" stroke="#fff3aa" strokeWidth="2.5" />
                {[-18,-9,17].map(x => <g key={x} transform={`translate(${x} -4)`}>
                    <circle r="4" fill="#071c34" stroke="#9db9ca" />
                    <circle r="2" fill="#e0eef7" />
                    <path d="M-1.7 0H1.7M0 -1.7V1.7" stroke="#546f82" strokeWidth="1">
                        {route && <animateTransform {...timing} attributeName="transform" type="rotate"
                            values="0;0;900;900" keyTimes="0;.15;.73;1" />}
                    </path>
                </g>)}
                <g className="af-load">
                    <animateTransform {...timing} attributeName="transform" type="translate"
                        values="0 -5;0 0;0 0;0 -6;-9 -6;-9 9;-9 9" keyTimes="0;.13;.73;.8;.85;.93;1" />
                    <animate {...timing} attributeName="opacity" values="1;1;0" keyTimes="0;.92;1" />
                    <Cargo kind={cargo} />
                </g>
            </g>
        </g>
    </g>;
}
