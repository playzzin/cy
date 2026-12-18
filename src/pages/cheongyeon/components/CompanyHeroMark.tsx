import React, { useId } from 'react';
import './CompanyHeroMark.css';

// The three faces of the CY emblem use the original 1254-unit artwork coordinates.
const curve = 'M734 278 H488 A309 309 0 0 0 488 896 H577 L631 775 H488 A188 188 0 0 1 488 399 H647 Z';
const stem = 'M516 437 H666 L852 705 L734 1015 H600 L704 714 Z';
const wing = 'M775 575 L932 356 H1104 L857 696 Z';

const CompanyHeroMark = React.memo(function CompanyHeroMark() {
    const id = useId();
    const paint = (name: string) => `url(#${id}-${name})`;

    return (
        <div className="company-hero-mark" role="img" aria-label="청연이엔지 CY 로고">
            <svg aria-hidden="true" viewBox="0 0 1254 1254" focusable="false">
                <defs>
                    <linearGradient id={`${id}-steel`} x2="0" y2="1">
                        <stop stopColor="#fff" />
                        <stop offset=".29" stopColor="#e1e9f2" />
                        <stop offset=".45" stopColor="#fff" />
                        <stop offset=".8" stopColor="#b1c1d4" />
                        <stop offset="1" stopColor="#778ca6" />
                    </linearGradient>
                    <linearGradient id={`${id}-blue`} x1=".2" y1="0" x2=".6" y2=".95">
                        <stop stopColor="#98faff" />
                        <stop offset=".2" stopColor="#12cfff" />
                        <stop offset=".65" stopColor="#0070ed" />
                        <stop offset="1" stopColor="#063692" />
                    </linearGradient>
                    <linearGradient id={`${id}-edge`} x1=".1" y1=".2" x2=".72" y2="1">
                        <stop stopColor="#fff" />
                        <stop offset=".5" stopColor="#7caad8" />
                        <stop offset=".82" stopColor="#fff" />
                        <stop offset="1" stopColor="#7796bc" />
                    </linearGradient>
                    <linearGradient id={`${id}-shine`}>
                        <stop stopColor="#fff" stopOpacity="0" />
                        <stop offset=".44" stopColor="#fff" stopOpacity=".88" />
                        <stop offset=".5" stopColor="#fff" stopOpacity=".3" />
                        <stop offset="1" stopColor="#fff" stopOpacity="0" />
                    </linearGradient>
                    <clipPath id={`${id}-faces`}>
                        <path d={curve} />
                        <path d={stem} />
                        <path d={wing} />
                    </clipPath>
                </defs>
                <g stroke={paint('edge')} strokeWidth="6" strokeLinejoin="round">
                    <path className="cy-face cy-curve" fill={paint('steel')} d={curve} />
                    <path className="cy-face cy-stem" fill={paint('steel')} d={stem} />
                    <path className="cy-face cy-wing" fill={paint('blue')} d={wing} />
                </g>
                <g clipPath={paint('faces')}>
                    <g transform="skewX(-21)">
                        <rect className="cy-glint" fill={paint('shine')} x="-400" width="340" height="1254" />
                    </g>
                </g>
                <path className="cy-spark" fill="white" d="M1104 280 Q1108 352 1200 356 Q1108 360 1104 432 Q1100 360 1008 356 Q1100 352 1104 280Z" />
            </svg>
            <span aria-hidden="true">CHEONGYEON <b>ENG</b></span>
        </div>
    );
});

export default CompanyHeroMark;
