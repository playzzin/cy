import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

const numberFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
export const format = (value: number) => numberFormat.format(value);

export function useActivityView<T extends HTMLElement>() {
    const ref = useRef<T>(null);
    const [inView, setInView] = useState(false);
    const [canAnimate, setCanAnimate] = useState(false);

    useEffect(() => {
        if (!ref.current || !window.matchMedia || typeof IntersectionObserver === 'undefined') return;
        const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
        let visible = false;
        const sync = () => {
            setCanAnimate(!preference.matches);
            setInView(visible && !document.hidden);
        };
        const observer = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting && entry.intersectionRatio >= 0.12;
            sync();
        }, { threshold: 0.12 });
        observer.observe(ref.current);
        sync();
        preference.addEventListener('change', sync);
        document.addEventListener('visibilitychange', sync);
        return () => {
            observer.disconnect();
            preference.removeEventListener('change', sync);
            document.removeEventListener('visibilitychange', sync);
        };
    }, []);

    return { ref, inView, canAnimate, active: canAnimate && inView };
}

// Keep the final text in the layout and accessibility tree. Only the visual copy rolls.
export function ActivityValue({ value, animate, suffix = '' }: { value: number; animate: boolean; suffix?: string }) {
    const visual = useRef<HTMLSpanElement>(null);
    const last = useRef<number>();
    useLayoutEffect(() => {
        const node = visual.current;
        if (!node || !animate || last.current === value) return;
        const from = last.current ?? 0;
        const duration = last.current === undefined ? 980 : 640;
        const scale = Number.isInteger(value) && Number.isInteger(from) ? 1 : 100;
        const start = performance.now();
        let frame: number;
        const tick = (now: number) => {
            const t = Math.min(1, Math.max(0, (now - start) / duration));
            if (t === 1) {
                last.current = value;
                node.removeAttribute('data-count');
                return;
            }
            const amount = from + (value - from) * (1 - (1 - t) ** 3);
            node.dataset.count = format(Math.round(amount * scale) / scale) + suffix;
            frame = requestAnimationFrame(tick);
        };
        tick(start);
        return () => {
            cancelAnimationFrame(frame);
            node.removeAttribute('data-count');
        };
    }, [animate, value, suffix]);

    return <span className="cy-live-number">
        <span ref={visual} aria-hidden="true" /><span>{format(value)}{suffix}</span>
    </span>;
}

export function useChartTour(order: number[], initial: number, duration: number, hold = false) {
    const view = useActivityView<HTMLDivElement>();
    const [choice, choose] = useState<number>();
    const [paused, setPaused] = useState(false);
    const index = choice ?? initial;
    const next = order.find(item => item > index) ?? order[0];
    const available = view.canAnimate && order.length > 1;
    const playing = available && view.active && !hold && !paused;

    useEffect(() => {
        if (!playing) return;
        const timer = window.setTimeout(() => choose(next), duration);
        return () => window.clearTimeout(timer);
    }, [playing, duration, next, index]);

    const select = (value: number) => {
        choose(value);
        setPaused(true);
    };
    return { ...view, index, select, paused, setPaused, playing, duration, available };
}

export function ChartControl({ title, tour, onPlay }: {
    title: string; tour: ReturnType<typeof useChartTour>; onPlay?: () => void;
}) {
    if (!tour.available) return null;
    const label = tour.paused ? '자동재생' : '일시정지';
    return <button type="button" className="cy-chart-control" aria-label={title + ' ' + label}
        onClick={() => {
            if (tour.paused) onPlay?.();
            tour.setPaused(!tour.paused);
        }}>
        <span aria-hidden="true">
            <svg viewBox="0 0 28 28">
                <circle cx="14" cy="14" r="12" opacity=".24" />
                {tour.playing && <circle key={tour.index} cx="14" cy="14" r="12" pathLength={1}
                    className="cy-tour-clock" style={{ animationDuration: tour.duration + 'ms' }} />}
            </svg>
            {tour.paused ? <Play size={12} /> : <Pause size={12} />}
        </span>{label}
    </button>;
}
