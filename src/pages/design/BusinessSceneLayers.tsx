import React, { useId } from 'react';
import { FieldStill, skyline } from './BusinessPhotography';
import equipment from '../../assets/business-motion/operations.webp';

// Trim to the footprint of each independent object in the transparent atlas.
const regions = {
    survey: [144, 40, 347, 568],
    shuttle: [635, 166, 609, 300],
    briefing: [90, 643, 451, 599],
    control: [634, 684, 583, 520],
};

type ObjectProps = {
    name: keyof typeof regions;
    x: number;
    y: number;
    width: number;
    height: number;
};

export const SiteObject = ({ name, x, y, width, height }: ObjectProps) => {
    const [left, top, w, h] = regions[name];
    const clipId = useId().replace(/:/g, '');
    const scale = Math.min(width / w, height / h);
    return (
        <svg data-motion-object={name} x={x + (width - w * scale) / 2} y={y + (height - h * scale) / 2}
            width={w * scale} height={h * scale} overflow="hidden" viewBox={regions[name].join(' ')} aria-hidden="true">
            <clipPath id={clipId}><rect x={left} y={top} width={w} height={h} /></clipPath>
            <image href={equipment} width="1254" height="1254" clipPath={`url(#${clipId})`} />
        </svg>
    );
};

type RouteProps = { d: string; color?: string; delay?: number };

// One light traverses the actual centreline, even along bends. SVG pathLength
// keeps its position independent of zoom instead of moving a dot in screen pixels.
export const Signal = ({ d, color = '#85e8ff', delay = 0 }: RouteProps) => (
    <g aria-hidden="true" stroke={color} strokeLinecap="round"
        style={{ '--signal-delay': `${delay}ms` } as React.CSSProperties}>
        <path className="cy-path-signal" d={d} pathLength="1" strokeWidth="9" strokeOpacity=".2" />
        <path className="cy-path-signal" d={d} pathLength="1" strokeWidth="3" />
    </g>
);

export const Locator = ({ x, y, color = '#99f6ff' }: { x: number; y: number; color?: string }) => (
    <g transform={`translate(${x} ${y})`} stroke={color} aria-hidden="true">
        <circle className="cy-location-pulse" r="14" />
        <circle r="9" fill={color} fillOpacity=".18" />
        <circle r="3.5" fill={color} stroke="white" />
    </g>
);

// Keep the skyline and the floor in different planes from the moving subject.
export const StageBackdrop = ({ id, field }: { id: string; field: boolean }) => (
    <g aria-hidden="true" className="cy-stage-world" clipPath={`url(#${id}-limits)`}>
        <defs>
            <clipPath id={id + '-limits'}><rect width="960" height="540" /></clipPath>
            <linearGradient id={id + '-sides'}>
                <stop stopColor="#071724" /><stop offset=".1" stopColor="#071724" stopOpacity="0" />
                <stop offset=".9" stopColor="#071724" stopOpacity="0" /><stop offset="1" stopColor="#071724" />
            </linearGradient>
            <linearGradient id={id + '-dusk'} x2="0" y2="1">
                <stop stopColor="#061627" stopOpacity=".67" />
                <stop offset=".39" stopColor="#0e263f" stopOpacity=".17" />
                <stop offset=".63" stopColor="#102e45" />
                <stop offset="1" stopColor="#061223" />
            </linearGradient>
            <radialGradient id={id + '-atmosphere'}>
                <stop stopColor="var(--story-accent)" stopOpacity=".14" />
                <stop offset="1" stopColor="var(--story-accent)" stopOpacity="0" />
            </radialGradient>
            <pattern id={id + '-blueprint'} width="110" height="52" patternUnits="userSpaceOnUse">
                <path d="M0 0 110 52M110 0 0 52" stroke="#8bdcff" strokeOpacity=".1" />
                <circle cx="55" cy="26" r="1.5" fill="#a1e3ff" opacity=".34" />
            </pattern>
        </defs>
        <rect width="960" height="540" fill="#061424" />
        <g className="cy-stage-skyline" opacity={field ? .46 : .14}>
            <svg x="-23" y="-48" width="1006" height="430" overflow="hidden"><FieldStill shot={skyline} /></svg>
        </g>
        <rect width="960" height="540" fill={`url(#${id}-dusk)`} />
        <ellipse cx="472" cy="282" rx="494" ry="268" fill={`url(#${id}-atmosphere)`} />
        <path d="M0 303 480 182 960 303V540H0Z" fill={`url(#${id}-blueprint)`} />
        <rect width="960" height="540" fill={`url(#${id}-sides)`} />
        <g stroke="#7fe7ff" strokeOpacity=".43" strokeWidth="1.5">
            <path d="M20 48V20h24M916 20h24v28M20 492v28h24M916 520h24v-28" />
        </g>
    </g>
);
