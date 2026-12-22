import { useLayoutEffect, useRef, useState } from 'react';

// Cues are absolute milliseconds from the beginning of a scene; the final one advances it.
// CSS and SVG handle the frames. No component tree needs to render on every tick.
export function useSceneClock(key: string, running: boolean, cues: readonly number[], onEnd: () => void) {
    const [marker, setMarker] = useState({ key, step: 0, offset: 0 });
    const position = useRef({ elapsed: 0, next: 0 });
    const finish = useRef(onEnd);

    useLayoutEffect(() => {
        finish.current = onEnd;
    }, [onEnd]);

    useLayoutEffect(() => {
        position.current = { elapsed: 0, next: 0 };
        setMarker(prev => prev.key === key ? prev : { key, step: 0, offset: 0 });
    }, [key]);

    useLayoutEffect(() => {
        const clock = position.current;
        if (!running) {
            // Freeze progress indicators at the same elapsed time as the timers, even if
            // the browser throttles CSS animations in a hidden tab.
            const offset = Math.min(clock.elapsed, cues[cues.length - 1]);
            setMarker(prev => prev.offset === offset ? prev : { ...prev, offset });
            return;
        }
        const started = performance.now();
        const timers: number[] = [];
        for (let i = clock.next; i < cues.length; i++) {
            timers.push(window.setTimeout(() => {
                clock.next = i + 1;
                if (clock.next === cues.length) finish.current();
                else setMarker({ key, step: clock.next, offset: clock.elapsed });
            }, Math.max(0, cues[i] - clock.elapsed)));
        }
        return () => {
            timers.forEach(timer => window.clearTimeout(timer));
            clock.elapsed += performance.now() - started;
        };
    }, [key, running, cues]);

    return marker.key === key ? marker : { key, step: 0, offset: 0 };
}
