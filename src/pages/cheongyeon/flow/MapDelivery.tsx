import React, { useLayoutEffect, useRef } from 'react';
import type { MapNode } from './geometry';

export const materials = [
    { label: '수직재 P-17', page: 6 },
    { label: '수평재 H-18', page: 6 },
    { label: '안전발판 500', page: 12 },
];
export const tripTime = 5000;
export type Trip = { area: string; cargo: number; id: string };

type Point = { x: number; y: number };
type Props = { hub: Point; stop?: MapNode; cargo: number; width: number; height: number };

function Cargo({ kind }: { kind: number }) {
    if (kind === 2) return <g stroke="#12415b" strokeWidth=".8">
        {[-21,-17,-13].map(y => <g key={y} transform={`translate(-23 ${y})`}>
            <rect width="30" height="4" rx="1" fill="#e5f3f6" />
            <path d="M3 2h24" strokeDasharray="2 1.5" />
        </g>)}
    </g>;
    return <g>
        {[-20,-16,-12].map(y => <g key={y} transform={`translate(-23 ${y})`}>
            <rect width="30" height="3.5" rx="1.7" fill="#d2e7f5" stroke="#335266" strokeWidth=".6" />
            <path d="M1 1H29" stroke="white" strokeWidth=".7" />
            {kind === 0 ? <path d="M5 -1V4 M15 -1V4 M25 -1V4" stroke="#7099b5" strokeWidth="2" />
                : <path d="M1 0V5 M29 0V5" stroke="#ffc368" strokeWidth="3" />}
        </g>)}
        <path d="M-14 -21V-8 M-2 -21V-8" stroke="#ef9e4d" strokeWidth="2" />
    </g>;
}

export default function MapDelivery({ hub, stop, cargo, width, height }: Props) {
    const group = useRef<SVGGElement>(null);
    // Use the atlas path verbatim. A local delivery unloads at the hub without drawing an invented route.
    const route = stop?.route || '';
    const destination = stop || hub;
    const flip = destination.x < hub.x ? -1 : 1;
    const size = width < 300 ? .72 : width < 450 ? .86 : 1;
    const offset = Math.min(hub.y, destination.y) < 44 && Math.max(hub.y, destination.y) < height - 46 ? 40 : -11;

    // Inserted routes share the atlas's SVG time, including pause/resume and
    // reduced motion. Start this trip now, not at the document's time zero.
    useLayoutEffect(() => {
        group.current?.querySelectorAll<SVGAnimationElement>('[begin="indefinite"]').forEach(a => a.beginElement?.());
    }, [route]);

    const timing = { begin: 'indefinite', dur: tripTime + 'ms', fill: 'freeze' } as const;
    return <g ref={group} className="af-delivery" pointerEvents="none" aria-hidden="true">
        {route && <>
            <path d={route} fill="none" stroke="#071a2d" strokeOpacity=".85" strokeWidth="5" />
            <path d={route} fill="none" pathLength="1" stroke="#ffd078" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1" strokeDashoffset="1">
                <animate {...timing} attributeName="stroke-dashoffset" values="1;1;0;0" keyTimes="0;.15;.73;1" />
            </path>
        </>}
        <g transform={`translate(${destination.x} ${destination.y})`}>
            <circle r="11" fill="none" stroke="#ffcd71" strokeWidth="1.5">
                <animate {...timing} attributeName="r" values="11;11;26;12" keyTimes="0;.73;.89;1" />
                <animate {...timing} attributeName="opacity" values=".7;.7;0;1" keyTimes="0;.73;.89;1" />
            </circle>
            <g opacity="0">
                <animate {...timing} attributeName="opacity" values="0;0;1;1" keyTimes="0;.83;.92;1" />
                <circle r="8" fill="#2ad6ac" stroke="#d0fff6" />
                <path d="M-4 0l3 3 5-6" fill="none" stroke="#052537" strokeWidth="2.5" />
            </g>
        </g>
        <g transform={route ? undefined : `translate(${hub.x} ${hub.y})`}>
            {route && <animateMotion {...timing} path={route} keyPoints="0;0;1;1" keyTimes="0;.15;.73;1" calcMode="linear" />}
            <g className="af-truck" transform={`translate(0 ${offset}) scale(${size * flip} ${size})`} strokeLinejoin="round">
                <ellipse rx="24" ry="3.5" fill="#010b16" opacity=".65" />
                <path d="M-24 -9H9V-20H19L25 -12V-4H-24Z" stroke="#09253b" strokeWidth="3" />
                <path d="M-24 -9H9V-20H19L25 -12V-4H-24Z" fill="#25cdb9" stroke="#cdfffc" strokeWidth="1.3" />
                <path d="M13 -17H18L22 -12H13Z" fill="#0b344b" />
                <path d="M-23 -7H8" stroke="#fbd187" strokeWidth="3" />
                <path d="M22 -8H25" stroke="#fff3aa" strokeWidth="2.5" />
                {[-18,-9,17].map(x => <g key={x} transform={`translate(${x} -4)`}>
                    <circle r="4" fill="#071c34" stroke="#9db9ca" />
                    <circle r="1.65" fill="#e0eef7" />
                </g>)}
                <g>
                    <animateTransform {...timing} attributeName="transform" type="translate"
                        values="0 -6;0 0;0 0;0 -9;-14 -9;-14 8;-14 8" keyTimes="0;.13;.73;.8;.85;.93;1" />
                    <Cargo kind={cargo} />
                </g>
            </g>
        </g>
    </g>;
}
