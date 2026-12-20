import React, { useEffect, useRef, useState } from 'react';
import { type LeaderAction, type LeaderStyle } from './leaderStyle';

type Props = {
    style: LeaderStyle;
    color: string;
    action?: { name: LeaderAction; revision: number };
    paused?: boolean;
    onStatic?: (value: boolean) => void;
};

function FlatPortrait({ style, color }: Pick<Props, 'style' | 'color'>) {
    const x = style.eyes === 'wide' ? 15 : style.eyes === 'close' ? 11 : 13;
    const d = style.smile === 'wide' ? 10 : 7;
    return <svg viewBox="0 0 100 110" fill="none">
        <path d="M14 110Q15 77 50 77T86 110" fill="#375273" />
        <path d="M29 86L26 110M71 86L74 110" stroke={color} strokeWidth="10" />
        <rect x="12" y="46" width="76" height="17" rx="8" fill="#ee9474" />
        <ellipse cx="50" cy="50" rx={style.shape === 'slim' ? 29 : 33} ry="34" fill="#ffbc96" />
        {[-1, 1].map(s => <g key={s} transform={'translate(' + (50 + s * x) + ' 53)'}>
            <ellipse rx="3" ry="4.6" fill="#322231" />
            <path d="M-5 -9 Q0 -12 5 -9" stroke="#422937" strokeWidth="3" strokeLinecap="round" />
            {style.glasses && <circle r="9" stroke="#263646" strokeWidth="2" />}
        </g>)}
        <path d={'M' + (50 - d) + ' 67 Q50 73 ' + (50 + d) + ' 67'} stroke="#833731" strokeWidth="2" strokeLinecap="round" />
        <path d="M15 36A35 31 0 0 1 85 36Z" fill="#f0f7ff" />
        <path d="M15 31H85" stroke={color} strokeWidth="5" />
        <rect x="10" y="33" width="80" height="5" rx="2.5" fill="#cce2f8" />
        <text x="50" y="25" fill="#142539" fontSize="14" fontWeight="900" textAnchor="middle">CY</text>
    </svg>;
}

export default function LeaderPortrait({ style, color, action, paused, onStatic }: Props) {
    const ref = useRef<HTMLCanvasElement>(null);
    const [ready, setReady] = useState(false);
    const hero = !!action;
    const resume = useRef<() => void>();
    const latest = useRef({ action, paused });
    useEffect(() => { latest.current = { action, paused }; resume.current?.(); }, [action, paused]);

    useEffect(() => {
        const canvas = ref.current;
        if (!canvas || !window.WebGL2RenderingContext) { onStatic?.(true); return; }
        let disposed = false, started = false, visible = true;
        let frame = 0, elapsed = 0, previous = 0, revision = -1, drawn = false;
        let portrait: ReturnType<typeof import('./leaderRenderer').createPortrait> | undefined;
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        const stop = () => {
            cancelAnimationFrame(frame);
            portrait?.dispose();
            portrait = undefined;
        };
        const tick = (now: number) => {
            if (!portrait || disposed || !visible) return;
            const { action: pose, paused: pause } = latest.current;
            if (pose?.revision !== revision) {
                revision = pose?.revision ?? -1;
                elapsed = 0;
                previous = 0;
            }
            if (!previous || now - previous >= 1000 / 30 - 1) {
                if (previous) elapsed += now - previous;
                previous = now;
                try {
                    portrait.draw(pose?.name || 'wave', elapsed / 1000, !pose || !!reduced?.matches);
                } catch {
                    stop(); setReady(false); onStatic?.(true); return;
                }
                if (!drawn) { drawn = true; setReady(true); }
            }
            if (!pose) stop();
            else if (!pause && !reduced?.matches) frame = requestAnimationFrame(tick);
        };
        const wake = () => {
            cancelAnimationFrame(frame);
            previous = 0;
            tick(performance.now());
        };
        resume.current = wake;
        const motionChanged = () => { onStatic?.(!!reduced?.matches); wake(); };
        if (hero) reduced?.addEventListener?.('change', motionChanged);
        const render = async () => {
            if (started) return;
            started = true;
            try {
                const { createPortrait } = await import('./leaderRenderer');
                if (disposed) return;
                portrait = createPortrait(canvas, style, color, hero);
                motionChanged();
            } catch { if (!disposed) { setReady(false); onStatic?.(true); } }
        };
        const observer = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            if (!visible) cancelAnimationFrame(frame);
            else if (!started) void render();
            else wake();
        });
        if (observer) observer.observe(canvas);
        else void render();
        return () => {
            disposed = true;
            resume.current = undefined;
            observer?.disconnect();
            reduced?.removeEventListener?.('change', motionChanged);
            stop();
            canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
        };
    }, [style, color, hero, onStatic]);

    return <span className={hero ? 'cy-leader-art' : 'cy-leader-thumb'} aria-hidden="true">
        {!ready && <FlatPortrait style={style} color={color} />}
        <canvas ref={ref} width={hero ? 560 : 120} height={hero ? 432 : 120} style={{ opacity: ready ? 1 : 0 }} />
    </span>;
}
