import React, { useEffect, useRef, useState } from 'react';
import { Expand, X } from 'lucide-react';
import type { Site } from '../../services/siteService';
import type { SiteAerial } from './siteAerials';

type Props = {
    site: Pick<Site, 'name' | 'address' | 'imageUrl' | 'photos'>;
    aerial?: SiteAerial;
    priority: boolean;
};

function AerialViewer({ aerial, onClose }: { aerial: SiteAerial; onClose: () => void }) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = ref.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    return (
        <dialog ref={ref} aria-label={aerial.title + ' AI 조감도'} onCancel={onClose}
            onClick={event => {
                event.stopPropagation();
                if (event.target === event.currentTarget) onClose();
            }}
            className="m-auto w-[94vw] max-w-5xl max-h-[94dvh] rounded-2xl bg-slate-900 text-white backdrop:bg-slate-950/80">
            <div className="flex items-center justify-between gap-3 p-3 pl-5">
                <div>
                    <h2 className="text-lg font-bold">{aerial.title}</h2>
                    <p className="text-xs text-slate-300">{aerial.address}</p>
                </div>
                <button type="button" className="p-3 rounded-full hover:bg-slate-700" aria-label="조감도 닫기" onClick={onClose}><X size={22} /></button>
            </div>
            <img className="w-full object-contain bg-slate-950 max-h-[65dvh]" src={aerial.image} alt={aerial.title + ' AI 조감도 확대'} />
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 text-sm text-slate-200">
                <span>건물 자료로 재구성한 AI 조감도입니다. 실제 모습과 다를 수 있습니다.</span>
                <a className="text-sky-300 underline underline-offset-4" href={aerial.reference} target="_blank" rel="noopener noreferrer">
                    참고 자료 보기 ↗
                </a>
            </div>
        </dialog>
    );
}

export default function SiteProjectImage({ site, aerial, priority }: Props) {
    const [failed, setFailed] = useState<string[]>([]);
    const [expanded, setExpanded] = useState(false);
    const photo = [site.imageUrl, ...(site.photos || [])]
        .map(src => src?.trim()).find(src => src && !failed.includes(src));
    const showAerial = aerial && !failed.includes(aerial.image);
    const src = showAerial ? aerial.image : photo;
    if (!src) {
        return (
            <div className="bg-gradient-to-r from-slate-900 to-slate-800 min-h-12 pl-3.5 flex items-center text-xs text-slate-400">
                {site.address?.trim() ? '조감도 미등록' : '주소 미등록'}
            </div>
        );
    }
    return (
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900">
            <img src={src} alt={showAerial ? aerial.title + ' AI 조감도' : site.name + ' 등록 사진'}
                width={480} height={360} loading={priority ? 'eager' : 'lazy'} decoding="async"
                className="w-full h-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.03]"
                onError={() => setFailed(items => [...items, src])} />
            {showAerial && <>
                <button type="button" className="absolute inset-0 flex flex-col items-start justify-between p-3 bg-gradient-to-t from-slate-950/90 via-transparent to-transparent text-white focus-visible:outline-offset-[-4px]"
                    aria-label={aerial.title + ' AI 조감도 크게 보기'} aria-haspopup="dialog"
                    onClick={event => { event.stopPropagation(); setExpanded(true); }}>
                    <span className="rounded bg-slate-950/80 px-2 py-1 text-xs font-semibold text-sky-200">AI 조감도</span>
                    <span className="flex w-full items-center justify-between gap-2 text-left font-bold text-sm">
                        {aerial.title}<Expand className="shrink-0" size={16} />
                    </span>
                </button>
                {expanded && <AerialViewer aerial={aerial} onClose={() => setExpanded(false)} />}
            </>}
        </div>
    );
}
