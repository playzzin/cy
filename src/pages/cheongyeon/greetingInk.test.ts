import { letterTiming, playGreeting } from './greetingInk';

it('한글과 이모지는 글자 단위로 쓰고 쉼표와 마침표는 길게 쉰다', () => {
    expect(letterTiming('청연, A😀.')).toEqual([0, 20, 40, 105, 114, 134, 154, 293]);
});

it('본문은 화면에 들어와서 쓰고, 서명은 이름이 보일 때 시작하며 멈춤·완성·다시 쓰기를 지원한다', () => {
    const original = window.IntersectionObserver;
    const rect = Range.prototype.getBoundingClientRect;
    const disconnect = jest.fn();
    const callbacks = new Map<number,FrameRequestCallback>();
    let next = 1;
    jest.spyOn(window,'requestAnimationFrame').mockImplementation(cb => {
        callbacks.set(next,cb);
        return next++;
    });
    jest.spyOn(window,'cancelAnimationFrame').mockImplementation(id=>{callbacks.delete(id);});
    const step = (now:number) => {
        const frames = [...callbacks.values()];
        callbacks.clear();
        frames.forEach(frame=>frame(now));
    };
    const letter = document.createElement('div');
    letter.innerHTML = '<div class="cy-ink-body"><p>청연입니다.</p><span class="cy-ink-caret"></span></div>' +
        '<svg class="cy-ink-name"><g data-strokes><path /></g><g data-pen></g></svg>';
    const p = letter.querySelector('p')!;
    const svg = letter.querySelector('svg')!;
    const pen = letter.querySelector('[data-pen]')!;
    const path = letter.querySelector('path')!;
    Object.assign(path,{getTotalLength:()=>100,getPointAtLength:(x:number)=>({x,y:7})});
    let observe!: (target:Element,ratio:number)=>void;
    window.IntersectionObserver = jest.fn(cb=>{
        observe=(target,ratio)=>cb([{target,isIntersecting:ratio>0,intersectionRatio:ratio}]);
        return {observe:jest.fn(),disconnect};
    }) as unknown as typeof IntersectionObserver;
    Range.prototype.getBoundingClientRect=()=>({top:0,bottom:20,right:21,height:20} as DOMRect);
    const notify=jest.fn();
    try {
        const playback = playGreeting(letter,notify)!;
        expect(callbacks.size).toBe(0);
        expect(p.textContent).toBe('청연입니다.');
        observe(letter,1);
        step(1);
        step(55);
        expect(p.style.clipPath).toContain('polygon');
        playback.toggle();
        step(3000);
        expect(notify).toHaveBeenLastCalledWith('paused');
        playback.toggle();
        step(3100);
        step(3800);
        expect(notify).toHaveBeenLastCalledWith('waiting');
        expect(p.style.clipPath).toBe('');
        expect(path.style.opacity).toBe('0');
        observe(svg,.42);
        expect(callbacks.size).toBe(0);
        observe(svg,.8);
        step(4000);
        step(4095);
        expect(notify).toHaveBeenLastCalledWith('signing');
        expect(Number(path.style.strokeDashoffset)).toBeGreaterThan(0);
        expect(Number(path.style.strokeDashoffset)).toBeLessThan(1);
        expect(pen.getAttribute('opacity')).toBe('1');
        const pausedAt=pen.getAttribute('transform');
        playback.toggle();
        step(4400);
        expect(notify).toHaveBeenLastCalledWith('sign-paused');
        expect(pen.getAttribute('transform')).toBe(pausedAt);
        playback.toggle();
        expect(notify).toHaveBeenLastCalledWith('signing');
        expect(pen.getAttribute('transform')).toBe(pausedAt);
        observe(letter,0);
        step(6000);
        expect(callbacks.size).toBe(0);
        observe(letter,1);
        step(6800);
        step(7600);
        expect(notify).toHaveBeenLastCalledWith('done');
        expect(pen.getAttribute('opacity')).toBe('0');
        expect(path.style.strokeDashoffset).toBe('0');
        playback.toggle();
        expect(p.style.clipPath).toContain('inset');
        playback.finish();
        expect(p.style.clipPath).toBe('');
        expect(path.style.opacity).toBe('1');
        playback.sign();
        expect(path.style.opacity).toBe('0');
        expect(p.style.clipPath).toBe('');
        playback.dispose();
        expect(disconnect).toHaveBeenCalled();
        expect(callbacks.size).toBe(0);
        expect(path.style.opacity).toBe('1');
    } finally {
        window.IntersectionObserver=original;
        Range.prototype.getBoundingClientRect=rect;
        jest.restoreAllMocks();
    }
});
