import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useActivityView } from '../components/ActivityMotion';
import { useSceneClock } from '../useSceneClock';
import './stage.css';

export function economy() {
    const n = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    return Boolean(n.connection?.saveData || (n.deviceMemory || 8) <= 2 || (n.hardwareConcurrency || 8) <= 2);
}

export function useStage(length: number, ms: number, initial = 0, auto = true, suspended = false) {
    const { ref, active, inView } = useActivityView<HTMLDivElement>();
    const [index, set] = useState(initial);
    const [play, toggle] = useState<boolean>();
    const playing = play ?? (auto && active && !economy());
    const running = playing && inView && !suspended;
    const cues = React.useMemo(() => [ms], [ms]);
    useSceneClock(String(index), running, cues, () => set(i => (i + 1) % length));
    return { ref, index, set, playing, running, toggle, select: (i: number) => { toggle(false); set(i); } };
}

export function StageDialog({ title, children, close, immersive = false }: React.PropsWithChildren<{
    title: string; close: () => void; immersive?: boolean;
}>) {
    const ref = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => {
        const el = ref.current!;
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        el.showModal();
        const root=document.documentElement;
        const own=immersive && !document.fullscreenElement && document.fullscreenEnabled;
        if(own) void root.requestFullscreen?.().catch(()=>{});
        return () => {
            if (own && document.fullscreenElement === root) void document.exitFullscreen().catch(() => {});
            el.close();
            document.body.style.overflow = previous;
        };
    }, [immersive]);
    return createPortal(<dialog className="cy-stage-dialog" ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); close(); }}>
        <button className="cy-stage-close" type="button" aria-label={title + ' 닫기'} onClick={close}><X /></button>
        {children}
    </dialog>, document.body);
}

export function PageShare({ path, label }: { path: string; label: string }) {
    const [notice, set] = useState('');
    const url = window.location.origin + '/share/' + (path.split('/').pop() || 'home') + '.html';
    useEffect(() => {
        const previous = document.title;
        document.title = label + ' | 청연ENG';
        return () => { document.title = previous; };
    }, [label]);
    useEffect(() => {
        const id = window.setTimeout(() => set(''), 3600);
        return () => clearTimeout(id);
    }, [notice]);
    const share = async () => {
        try {
            if (navigator.share) await navigator.share({ title: '청연ENG · ' + label, url });
            else { await navigator.clipboard.writeText(url); set('공유 링크를 복사했습니다'); }
        } catch (error) { if ((error as Error).name !== 'AbortError') window.prompt('공유 링크 복사', url); }
    };
    return <><button className="cy-share" type="button" aria-label={label + ' 공유'} onClick={share}>
        <svg width="19" height="19" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path d="M12 15V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2"/></svg>
    </button>{notice && <span role="status" className="cy-share-toast">{notice}</span>}</>;
}
