import { letterTiming, playGreeting } from './greetingInk';

it('한글 음절과 이모지를 나누지 않고 쉼표와 문장 끝을 입력한 뒤에 쉰다', () => {
    const stops = letterTiming('청연,안녕.😀');
    expect(stops).toHaveLength(8);
    const taps = stops.slice(1).map((time, i) => time - stops[i]);
    expect(taps[0]).not.toBe(taps[1]);
    expect(taps[2]).toBeLessThan(60);
    expect(taps[3]).toBeGreaterThan(100);
    expect(taps[5]).toBeLessThan(60);
    expect(taps[6]).toBeGreaterThan(taps[3]);
    expect(letterTiming('청연,안녕.😀')).toEqual(stops);
});

it('본문과 직함만 차례로 입력하고 화면 밖이나 일시정지 중에는 타자를 진행하지 않는다', () => {
    const original = window.IntersectionObserver;
    const rect = Range.prototype.getBoundingClientRect;
    const disconnect = jest.fn();
    const callbacks = new Map<number, FrameRequestCallback>();
    let next = 1;
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
        callbacks.set(next, cb);
        return next++;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
    let now = 0;
    const advance = (ms: number) => {
        now += ms;
        const frames = [...callbacks.values()];
        callbacks.clear();
        frames.forEach(frame => frame(now));
    };
    const letter = document.createElement('div');
    letter.innerHTML = '<div class="cy-ink-body"><p>청연입니다.</p></div>' +
        '<span class="cy-ink-byline">청연이엔지 대표</span><span class="cy-ink-caret"></span>';
    const p = letter.querySelector('p')!;
    const title = letter.querySelector<HTMLElement>('.cy-ink-byline')!;
    let observe!: (visible: boolean) => void;
    window.IntersectionObserver = jest.fn(cb => {
        observe = visible => cb([{ target: letter, isIntersecting: visible }]);
        return { observe: jest.fn(), disconnect };
    }) as unknown as typeof IntersectionObserver;
    Range.prototype.getBoundingClientRect = () => ({ top: 0, bottom: 20, right: 21, height: 20 } as DOMRect);
    const notify = jest.fn();
    try {
        const playback = playGreeting(letter, notify)!;
        expect(callbacks.size).toBe(0);
        expect(p.textContent).toBe('청연입니다.');
        observe(true);
        advance(1);
        advance(55);
        expect(p.style.clipPath).toContain('polygon');
        expect(title.style.clipPath).toContain('inset');
        playback.toggle();
        advance(3000);
        expect(notify).toHaveBeenLastCalledWith('paused');
        expect(p.style.clipPath).toContain('polygon');
        playback.toggle();
        observe(false);
        advance(3000);
        expect(callbacks.size).toBe(0);
        observe(true);
        advance(3000);
        expect(p.style.clipPath).toContain('polygon');
        for (let i = 0; i < 6; i++) advance(100);
        expect(p.style.clipPath).toBe('');
        expect(title.style.clipPath).toContain('polygon');
        expect(notify).toHaveBeenLastCalledWith('writing');
        for (let i = 0; i < 8; i++) advance(100);
        expect(notify).toHaveBeenLastCalledWith('done');
        expect(callbacks.size).toBe(0);
        expect(title.style.clipPath).toBe('');
        playback.toggle();
        expect(p.style.clipPath).toContain('inset');
        expect(title.style.clipPath).toContain('inset');
        playback.finish();
        expect(p.style.clipPath).toBe('');
        expect(title.style.clipPath).toBe('');
        expect(callbacks.size).toBe(0);
        playback.toggle();
        playback.dispose();
        expect(disconnect).toHaveBeenCalled();
        expect(callbacks.size).toBe(0);
        expect(p.style.clipPath).toBe('');
        expect(title.style.clipPath).toBe('');
    } finally {
        window.IntersectionObserver = original;
        Range.prototype.getBoundingClientRect = rect;
        jest.restoreAllMocks();
    }
});
