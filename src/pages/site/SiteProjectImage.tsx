import { ProjectPlaceholder } from '../cheongyeon/ProjectPicture';
import React, { useEffect, useRef, useState } from 'react';
import { Expand, X } from 'lucide-react';
import { aerialStatus, ProjectSite, SiteAerial } from './siteAerials';

type Props = {
    site: ProjectSite;
    aerial?: SiteAerial;
    priority: boolean;
    companyView?: boolean;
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
            {aerial.imageSources && (
                <div className="flex flex-wrap gap-3 px-5 pb-4 text-xs">
                    {aerial.imageSources.map((url, index) => (
                        <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="text-sky-200 underline">
                            건물 사진 출처 {index + 1} ↗
                        </a>
                    ))}
                </div>
            )}
            {aerial.searchSuggestions?.map((html, index) => (
                <iframe key={index} className="w-full h-20 bg-white" title={'Google 검색 제안 ' + (index + 1)}
                    sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer"
                    srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">${html}`} />
            ))}
        </dialog>
    );
}

export default function SiteProjectImage(props: Props) {
    if (!props.aerial?.eventId || !props.site.id) return <ProjectPhoto {...props} />;
    return <GeneratedPhoto key={props.aerial.eventId} {...props} id={props.site.id} aerial={props.aerial} />;
}

function GeneratedPhoto({ site, id, aerial, priority, companyView }: Props & { id: string; aerial: SiteAerial }) {
    const ref = useRef<HTMLDivElement>(null);
    const [picture, setPicture] = useState<SiteAerial>();
    const [unavailable, setUnavailable] = useState(false);
    useEffect(() => {
        let active = true;
        const fetchImage = () => {
            import('./generatedSiteAerial').then(service => service.loadAerial(id, aerial))
                .then(result => { if (active) setPicture(result); })
                .catch(() => { if (active) setUnavailable(true); });
        };
        if (priority || !ref.current || typeof IntersectionObserver === 'undefined') {
            fetchImage();
            return () => { active = false; };
        }
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            fetchImage();
        }, { rootMargin: '360px' });
        observer.observe(ref.current);
        return () => { active = false; observer.disconnect(); };
    }, [id, aerial, priority]);
    if (unavailable && companyView) return <ProjectPhoto site={site} priority={priority} companyView />;
    if (picture) return <ProjectPhoto companyView={companyView} site={site} aerial={picture} priority={priority} />;
    return <div ref={ref} className="aspect-[4/3] bg-slate-900 grid place-items-center text-sm text-slate-400">
        {unavailable ? '조감도를 불러올 수 없습니다' : '조감도 불러오는 중'}
    </div>;
}

function ProjectPhoto({ site, aerial, priority, companyView }: Props) {
    const [failed, setFailed] = useState<string[]>([]);
    const [expanded, setExpanded] = useState(false);
    const photo = [site.imageUrl, ...(site.photos || [])]
        .map(src => src?.trim()).find(src => src && !failed.includes(src));
    const showAerial = aerial && !failed.includes(aerial.image);
    const src = showAerial ? aerial.image : photo;
    if (!src && companyView) return <div className="relative aspect-[4/3] overflow-hidden"><ProjectPlaceholder /></div>;
    if (!src) {
        return (
            <div className="bg-gradient-to-r from-slate-900 to-slate-800 min-h-12 pl-3.5 flex items-center text-xs text-slate-400">
                {aerialStatus(site)}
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
