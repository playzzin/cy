export type InkPhase = 'writing' | 'paused' | 'done';
export type InkPlayback = { toggle: () => void; finish: () => void; dispose: () => void };

// Time each syllable, pausing after punctuation and briefly at word boundaries.
// The same sentence keeps the same rhythm on replay and on slower displays.
export function letterTiming(text: string) {
    const cadence = [44, 38, 35, 40, 36, 48, 37];
    const stops = [0];
    let previous = '';
    for (const glyph of text) {
        const pause = /[.!?]/.test(previous) ? 220 : previous === ',' ? 110 : previous === ' ' ? 35 : 0;
        const tap = glyph === ' ' ? 18 : cadence[(stops.length - 1) % cadence.length];
        stops.push(stops[stops.length - 1] + pause + tap);
        previous = glyph;
    }
    return stops;
}

// Keep complete text nodes for copying, screen readers and printing. Only the
// current line is clipped, so the rest of the paragraph never reflows mid-word.
function prepareText(element: HTMLElement, start: number) {
    const text = element.firstChild as Text;
    const stops = letterTiming(text.data);
    const offsets = [0];
    for (const glyph of text.data) offsets.push(offsets[offsets.length - 1] + glyph.length);
    const range = document.createRange();
    const end = start + stops[stops.length - 1];
    let shown = -1;

    return {
        end,
        paint(time: number, letter: HTMLElement, caret: HTMLElement, force: boolean) {
            const count = time >= end ? stops.length - 1 : time <= start ? 0 :
                stops.findIndex(stop => stop > time - start) - 1;
            if (count === shown && !force) return;
            shown = count;
            if (count === 0 || time >= end) {
                element.style.clipPath = count === 0 ? 'inset(0 100% 0 0)' : '';
                if (time >= end) caret.style.opacity = '0';
                return;
            }

            range.setStart(text, offsets[count - 1]);
            range.setEnd(text, offsets[count]);
            const glyph = range.getBoundingClientRect();
            if (!glyph.height) return;
            const box = element.getBoundingClientRect();
            const origin = letter.getBoundingClientRect();
            const x = glyph.right - box.left;
            const mid = (glyph.top + glyph.bottom) / 2 - box.top;
            const half = (parseFloat(getComputedStyle(element).lineHeight) || glyph.height) / 2;
            const top = mid - half;
            const bottom = mid + half;
            element.style.clipPath = `polygon(0 0,100% 0,100% ${top}px,${x}px ${top}px,${x}px ${bottom}px,0 ${bottom}px)`;
            caret.style.opacity = '1';
            caret.style.transform = `translate(${glyph.right - origin.left}px,${box.top - origin.top + mid}px)`;
        },
    };
}

export function playGreeting(letter: HTMLElement, notify: (phase: InkPhase) => void): InkPlayback | undefined {
    if (!window.IntersectionObserver || !document.createRange().getBoundingClientRect) return;
    const caret = letter.querySelector<HTMLElement>('.cy-ink-caret')!;
    let duration = 0;
    const parts = Array.from(letter.querySelectorAll<HTMLElement>('.cy-ink-body p, .cy-ink-byline'), element => {
        const part = prepareText(element, duration);
        duration = part.end + 320;
        return part;
    });

    let elapsed = 0;
    let frame = 0;
    let last: number | undefined;
    let phase: InkPhase = 'writing';
    let visible = false;
    let disposed = false;
    const paint = (force = false) => {
        for (const part of parts) part.paint(elapsed, letter, caret, force);
    };
    function schedule() {
        if (!frame && !disposed && visible && !document.hidden && phase === 'writing') {
            frame = requestAnimationFrame(tick);
        }
    }
    function finish() {
        cancelAnimationFrame(frame);
        frame = 0;
        elapsed = duration;
        paint(true);
        phase = 'done';
        notify(phase);
    }
    function tick(now: number) {
        frame = 0;
        if (disposed || !visible || document.hidden || phase !== 'writing') return;
        // A busy frame or a resumed tab should never reveal a whole sentence at once.
        if (last !== undefined) elapsed += Math.min(now - last, 100);
        last = now;
        if (elapsed >= duration) return finish();
        paint();
        schedule();
    }

    const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        last = undefined;
        schedule();
    }, { rootMargin: '0px 0px -48px' });
    const refresh = () => { if (!disposed && phase !== 'done') paint(true); };
    const visibility = () => { last = undefined; schedule(); };
    const resize = window.ResizeObserver && new ResizeObserver(refresh);
    observer.observe(letter);
    resize?.observe(letter);
    document.fonts?.ready.then(refresh);
    document.addEventListener('visibilitychange', visibility);
    notify(phase);
    paint(true);

    return {
        finish,
        toggle() {
            if (phase === 'done') {
                elapsed = 0;
                paint(true);
            }
            phase = phase === 'writing' ? 'paused' : 'writing';
            last = undefined;
            notify(phase);
            schedule();
        },
        dispose() {
            disposed = true;
            cancelAnimationFrame(frame);
            observer.disconnect();
            resize?.disconnect();
            document.removeEventListener('visibilitychange', visibility);
            elapsed = duration;
            paint(true);
        },
    };
}
