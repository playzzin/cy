import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, CircleAlert, Info, LoaderCircle, X } from 'lucide-react';
import { ToastSettings, toastLabels } from '../../types/toastSettings';
import { notice, ToastEntry, toastStore } from '../../utils/toast';
import './ToastViewport.css';

const icons = { success: CheckCircle2, info: Info, warning: AlertTriangle, error: CircleAlert, progress: LoaderCircle };

function ToastCard({ item, settings, close }: {
    item: ToastEntry; settings: ToastSettings; close: (id: number) => void;
}) {
    const { kind, id, action, revision, progress } = item;
    const Icon = icons[kind];
    const { color, seconds } = settings[kind];
    const duration = kind === 'progress' ? 0 : seconds * 1000;
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const [hidden, setHidden] = useState(document.hidden);
    const paused = hovered || focused || hidden;
    const remaining = useRef(duration);

    useEffect(() => {
        const onVisibility = () => setHidden(document.hidden);
        document.addEventListener('visibilitychange', onVisibility);
        return () => document.removeEventListener('visibilitychange', onVisibility);
    }, []);
    useEffect(() => { remaining.current = duration; }, [revision, duration]);
    useEffect(() => {
        if (!duration || paused) return;
        const start = Date.now();
        const timer = window.setTimeout(() => close(id), remaining.current);
        return () => {
            window.clearTimeout(timer);
            remaining.current -= Date.now() - start;
        };
    }, [duration, revision, paused, close, id]);

    return <div className="cy-toast" data-kind={kind} style={{ '--cy-accent': color } as React.CSSProperties}
        onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)} onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}>
        <span className="cy-toast__icon"><Icon size={20} aria-hidden /></span>
        <div className="cy-toast__message" role={kind === 'error' ? 'alert' : 'status'} aria-atomic="true">
            <span className="sr-only">{toastLabels[kind]} </span>{item.text}
            {item.count > 1 && <span className="cy-toast__count">×{item.count}</span>}
        </div>
        {action && <button type="button" className="cy-toast__action" onClick={async () => {
            close(id);
            try { await action.run(); } catch { notice.error('요청을 완료하지 못했습니다. 목록을 다시 확인해 주세요.'); }
        }}>{action.label}</button>}
        <button type="button" className="cy-toast__close" aria-label="알림 닫기" onClick={() => close(id)}><X size={17} /></button>
        {duration > 0 && <span key={revision + '-' + duration} className="cy-toast__timer" style={{
            animationDuration: duration + 'ms', animationPlayState: paused ? 'paused' : 'running'
        }} />}
        {progress !== undefined && <span className="cy-toast__meter" style={{ width: Math.min(100, Math.max(0, progress)) + '%' }} />}
    </div>;
}

export function ToastStack({ entries, settings, close }: {
    entries: ToastEntry[]; settings: ToastSettings; close: (id: number) => void;
}) {
    if (!entries.length) return null;
    return <div className="cy-toasts" data-desktop={settings.desktop} data-mobile={settings.mobile} aria-label="작업 알림" role="region">
        {entries.map(entry => <ToastCard key={entry.id} item={entry} settings={settings} close={close} />)}
    </div>;
}

export default function ToastViewport() {
    const entries = useSyncExternalStore(toastStore.subscribe, toastStore.get);
    return createPortal(<ToastStack entries={entries} settings={toastStore.preferences()} close={toastStore.close} />, document.body);
}
