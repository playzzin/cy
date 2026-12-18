import React, { useState } from 'react';
import type { BusinessModule } from './businessContent';
import chapters from '../../assets/business-motion/chapters.webp';
import site from '../../assets/business-motion/site-preparation.webp';
import crews from '../../assets/business-motion/field-teams.webp';
import records from '../../assets/business-motion/site-records.webp';
import support from '../../assets/business-motion/site-support.webp';

type Shot = readonly [string, number];

// Each sheet contains six wide stills. Reference one frame directly so the browser
// doesn't have to decode a separate image at every cut in a chapter.
export const skyline: Shot = [chapters, 0];
export const covers: Record<BusinessModule['id'], Shot> = {
    'system-dongbari-scaffolding': [chapters, 1],
    'material-rental': [chapters, 2],
    'manpower-supply': [chapters, 3],
    'erp-site-management': [chapters, 4],
    'partner-network': [chapters, 5],
};

export const shots: Record<BusinessModule['id'], Shot[]> = {
    'system-dongbari-scaffolding': [[site, 0], [site, 1], [chapters, 1], [site, 2], [site, 3]],
    'material-rental': [[site, 4], [site, 5], [chapters, 2], [crews, 0], [crews, 1]],
    'manpower-supply': [[crews, 2], [crews, 3], [chapters, 3], [crews, 4], [crews, 5]],
    'erp-site-management': [skyline, [chapters, 4], [records, 0], [records, 1], [records, 2],
        [records, 3], [records, 4], [records, 5], [support, 0], [support, 1]],
    'partner-network': [[support, 2], [support, 3], [support, 4], [support, 5], [chapters, 5]],
};

type Props = {
    shot: Shot;
    alt?: string;
    className?: string;
};

export function FieldStill({ shot: [src, tile], alt, className = '' }: Props) {
    const [failed, setFailed] = useState<string>();
    if (src === failed) return alt
        ? <div className="cy-story-image-fallback" role="img" aria-label={alt}>{alt}</div>
        : null;

    // An inset avoids sampling the neighbouring frame at fractional scale.
    const x = (tile % 2) * 320 + 3;
    const y = Math.floor(tile / 2) * 180 + 3;
    const onError = () => setFailed(src);
    // The gallery uses a real HTML image so a failed fetch has an accessible fallback.
    if (alt) return <img src={src} loading="lazy" decoding="async" alt={alt} onError={onError} style={{
        left: `${-100 * x / 314}%`, top: `${-100 * y / 174}%`,
        width: `${64000 / 314}%`, height: `${54000 / 174}%`,
    }} />;
    return (
        <svg className={`cy-field-still ${className}`}
            aria-hidden="true" viewBox={`${x} ${y} 314 174`} preserveAspectRatio="xMidYMid slice"
            overflow="hidden" focusable="false">
            <image href={src} width="640" height="540" preserveAspectRatio="none" onError={onError} />
        </svg>
    );
}
