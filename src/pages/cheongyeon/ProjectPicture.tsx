import React, { useState } from 'react';
import './ProjectPicture.css';

// A neutral detail from the supplied catalog, never an image of a different project.
export function ProjectPlaceholder() {
    return <>
        <img className="cy-project-placeholder" src="/company-materials/1-0.webp" alt="가설자재 연결부 예시" loading="lazy" />
        <span className="cy-placeholder-label">기본 대체 이미지</span>
    </>;
}

export function ProjectPicture({ src, onMissing, ...props }: React.ImgHTMLAttributes<HTMLImageElement> & { onMissing?: () => void }) {
    const [failed, setFailed] = useState<string>();
    const [loaded, setLoaded] = useState<string>();
    if (!src || failed === src) return <ProjectPlaceholder />;
    return <>{loaded !== src && <span className="cy-wait" aria-hidden="true" />}<img {...props} onLoad={e => { setLoaded(src); props.onLoad?.(e); }} alt={props.alt || ''} src={src} onError={() => { setFailed(src); onMissing?.(); }} /></>;
}
