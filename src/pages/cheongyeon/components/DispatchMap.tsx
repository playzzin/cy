import React, { useId } from 'react';

export const assignments = [
    { site: 'A 현장', people: 6, color: '#5aeac7', x: 380, y: 63, path: 'M95 148 H155 Q174 148 174 129 V82 Q174 63 193 63 H380' },
    { site: 'B 현장', people: 5, color: '#ffcf60', x: 502, y: 178, path: 'M95 178 H271 Q289 178 289 196 V209 Q289 225 305 225 H379 Q398 225 398 206 V197 Q398 178 417 178 H502' },
    { site: 'C 현장', people: 4, color: '#88baff', x: 340, y: 291, path: 'M95 208 H155 Q174 208 174 227 V272 Q174 291 193 291 H340' },
];

const streets = [
    'M26 -5 V97 L80 151 V312 L109 365 M-5 116 H139 V-5 M-5 260 H210 V-5',
    'M88 1 V60 H331 V0 M145 365 V232 H278 V360 M188 365 V308 L368 128 V-5',
    'M-5 331 H620 M-5 24 H625 M470 -5 V365 M577 -5 V365 M240 -5 V365',
    'M312 100 H630 M315 145 H620 M336 269 H625 M440 0 V325 M538 -5 V365 M394 365 L625 225',
];

function Van() {
    return <>
        <rect x="-16" y="-7" width="34" height="19" rx="5" fill="#020911" opacity=".64" />
        <rect x="-17" y="-9" width="34" height="18" rx="5" stroke="#061220" strokeWidth="1.3" />
        <path d="M-8 -7H5V7H-8Z" fill="#f8fcff" />
        <path d="M6 -7 L12 -6 V6 L6 7Z M-14 -6 H-11 V6 H-14Z" fill="#19344e" />
        <path d="M14 -5 h2 M14 5 h2" stroke="white" strokeWidth="3" />
        <path d="M-16 -5 h2 M-16 5 h2" stroke="#ed5454" strokeWidth="2" />
    </>;
}

export default function DispatchMap({ stage }: { stage: number }) {
    const id = useId().replace(/:/g, 'map');
    return (
        <svg className="cy-dispatch-map" viewBox="0 0 620 356" role="img" data-stage={stage}
            aria-label="배차지에서 A 현장에 6명, B 현장에 5명, C 현장에 4명이 이동하는 예시">
            <defs>
                <pattern id={id} width="78" height="54" patternUnits="userSpaceOnUse">
                    <rect width="78" height="54" fill="#142539" />
                    <path d="M4 4H27V25H4Z M4 30H27V50H4Z M32 4H74V19H32Z M32 24H52V50H32Z M57 24H74V50H57Z" fill="#1e354d" />
                    <path d="M8 9H23 M36 10H66 M36 14H52 M9 34V45 M63 31V44" stroke="#2c465e" strokeWidth="3" />
                </pattern>
            </defs>
            <rect width="620" height="356" fill={`url(#${id})`} />
            <path fill="#163f40" d="M0 26h84v79H22L0 82ZM485 281l83-51H620v97H485ZM194 187h38v46h-38Z" />
            {streets.map(street => <path key={street} d={street} fill="none" stroke="#38516b" strokeWidth={4} opacity=".6" />)}
            <path d="M263 -35C259 89 353 90 339 165S217 285 255 391" stroke="#183953" strokeWidth="61" fill="none" />
            <path d="M263 -35C259 89 353 90 339 165S217 285 255 391" stroke="#0b2947" strokeWidth="45" fill="none" />
            {assignments.map(({ path, color, site, x, y }) => (
                <g key={site}>
                    <path d={path} fill="none" stroke="#07182a" strokeWidth="17" />
                    <path d={path} fill="none" stroke={color} strokeWidth="10" opacity=".16" />
                    <path className="cy-dispatch-line" pathLength="1" d={path} fill="none" stroke={color}
                        strokeWidth="3.25" strokeLinecap="round" />
                    <g transform={`translate(${x+22} ${y})`}>
                        <g fill={color}>
                            <path d="M3 5 V-22 L15 -28 L28 -22 V4 L15 11Z" />
                            <path d="M15 -16L28 -22V4L15 11Z" fill="#152438" opacity=".54" />
                            <path d="M3 -22L15 -28L28 -22L15 -16Z" fill="#f2fcff" />
                            <path d="M7 -14l5 2m-5 4l5 2m-5 4l5 2m6-11l7-3m-7 9l7-3m-7 9l7-3" stroke="#0c253e" strokeWidth="2.5" />
                            <path d="M3 -32V-48H-7M3 -48H30V-38M3 -41H-1" stroke={color} strokeWidth="2" fill="none" />
                        </g>
                        <rect x="-23" y="15" width="80" height="31" rx="7" fill="#07192a" stroke={color} />
                        <text x="17" y="37" fontSize="19" fontWeight="750" fill={color} textAnchor="middle">{site}</text>
                        {stage === 3 && <g className="cy-map-arrival" transform="translate(39 -23)">
                            <circle r="13" fill={color} /><path d="M-6 0L-1 5L7 -5" fill="none" stroke="#061b2c" strokeWidth="3.4" />
                        </g>}
                    </g>
                </g>
            ))}
            <rect x="44" y="127" width="79" height="103" rx="12" fill="#0d1c32" stroke="#5b7796" />
            <path d="M52 138h25v20H52Z M52 168h25v20H52Z M52 198h25v20H52Z" fill="#304862" />
            <text x="83" y="113" textAnchor="middle" fill="#fff" fontSize="20" fontWeight="700">집결지</text>
            {assignments.map(({ path, color, site }) => (
                <g key={site} className="cy-map-car" fill={color} style={{ offsetPath: `path("${path}")` }}><Van /></g>
            ))}
        </svg>
    );
}
