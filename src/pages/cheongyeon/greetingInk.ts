export type InkPhase='ready'|'writing'|'waiting'|'signing'|'paused'|'sign-paused'|'done';
export const isPaused=(phase:InkPhase)=>phase==='paused'||phase==='sign-paused';
export type InkPlayback={toggle:()=>void;finish:()=>void;sign:()=>void;dispose:()=>void};

const clamp=(n:number)=>Math.max(0,Math.min(1,n));
export function letterTiming(text:string) {
    const stops=[0];
    for(const glyph of text) {
        const pause=glyph==='.' ? 139 : glyph===',' ? 65 : glyph===' ' ? 9 : 20;
        stops.push(stops[stops.length-1]+pause);
    }
    return stops;
}

// Reveal the fully laid out paragraph by the position of its current glyph.
// This leaves the actual text, word wrapping, selection and accessibility tree intact.
function prepareParagraph(element:HTMLParagraphElement,start:number) {
    const text=element.firstChild as Text;
    const stops=letterTiming(text.data);
    const offsets=[0];
    for (const glyph of text.data) offsets.push(offsets[offsets.length-1]+glyph.length);
    const range=document.createRange();
    let shown=-1;
    const end=start+stops[stops.length-1];
    return {
        end,
        paint(elapsed:number,caret:HTMLElement,force=false) {
            const next=elapsed>=end ? stops.length-1 : elapsed<=start ? 0 :
                stops.findIndex(t=>t>elapsed)-1;
            if (next===shown && !force) return;
            shown=next;
            if (next===0 || next===stops.length-1) {
                element.style.clipPath=next===0 ? 'inset(0 100% 0 0)' : '';
                if (next) caret.style.opacity='0';
                return;
            }
            range.setStart(text,offsets[next-1]);
            range.setEnd(text,offsets[next]);
            const glyph=range.getBoundingClientRect();
            if (!glyph.height) return;
            const rect=element.getBoundingClientRect();
            const x=glyph.right-rect.left, mid=(glyph.top+glyph.bottom)/2-rect.top;
            const half=(parseFloat(getComputedStyle(element).lineHeight)||glyph.height)/2;
            const upper=mid-half,lower=mid+half;
            element.style.clipPath='polygon(0 0,100% 0,100% '+upper+'px,'+x+'px '+upper+'px,'+x+'px '+lower+'px,0 '+lower+'px)';
            caret.style.opacity='1';
            caret.style.transform='translate('+x+'px,'+(element.offsetTop+mid)+'px)';
        },
    };
}

function prepareSignature(svg:SVGSVGElement) {
    const pen=svg.querySelector<SVGGElement>('[data-pen]')!;
    let duration=0;
    const strokes=Array.from(svg.querySelectorAll<SVGPathElement>('[data-strokes] path'),path=>{
        const length=path.getTotalLength();
        const start=duration;
        const finish=start+Math.max(80,length*1.94);
        duration=finish+58;
        const from=path.getPointAtLength(0),to=path.getPointAtLength(length);
        path.style.strokeDasharray='1 1';
        return {path,start,finish,length,from,to};
    });
    const move=(x:number,y:number,opacity:number)=>{
        pen.setAttribute('transform','translate('+x+' '+y+')');
        pen.setAttribute('opacity',String(opacity));
    };
    function paint(ms:number) {
        if (ms<=0) pen.setAttribute('opacity','0');
        strokes.forEach(({path,start,finish,length,to},i)=>{
            const time=clamp((ms-start)/(finish-start));
            const t=time*(1.25-.25*time);
            path.style.strokeDashoffset=String(1-t);
            path.style.opacity=t===0?'0':'1';
            if(ms>=start && ms<finish) {
                const tip=path.getPointAtLength(length*t);
                move(tip.x,tip.y,clamp(ms/65));
            } else if (ms>=finish && ms<finish+58) {
                const next=strokes[i+1]?.from ?? to, u=(ms-finish)/58;
                move(to.x+(next.x-to.x)*u,to.y+(next.y-to.y)*u-5*Math.sin(Math.PI*u),1);
            }
        });
        if(ms>=duration) {
            const end=strokes[strokes.length-1].to, u=clamp((ms-duration)/310);
            move(end.x+8*u,end.y-17*u,u>.999?0:1-u);
        }
    }
    return {duration:duration+310,paint};
}

export function playGreeting(letter:HTMLElement,notify:(phase:InkPhase)=>void):InkPlayback|undefined {
    const svg=letter.querySelector<SVGSVGElement>('.cy-ink-name')!;
    if (!window.IntersectionObserver || !svg.querySelector('path')?.getTotalLength ||
        !document.createRange().getBoundingClientRect) return;
    const caret=letter.querySelector<HTMLElement>('.cy-ink-caret')!;
    let end=0;
    const paragraphs=Array.from(letter.querySelectorAll<HTMLParagraphElement>('.cy-ink-body p'),p=>{
        const paragraph=prepareParagraph(p,end);
        end=paragraph.end+100;
        return paragraph;
    });
    const signature=prepareSignature(svg);
    const total=end+signature.duration;
    let ink=0,frame=0,last=0,phase:InkPhase='ready';
    let visible=false,signatureVisible=false,disposed=false;
    const setPhase=(next:InkPhase)=>{
        if(phase!==next){phase=next;notify(next);}
    };
    const draw=(force=false)=>{
        paragraphs.forEach(p=>p.paint(ink,caret,force));
        if (force || ink>=end) signature.paint(ink-end);
        letter.style.setProperty('--written',String(clamp(ink/end)));
    };
    function schedule(){
        if(disposed || document.hidden || !visible || isPaused(phase)||phase==='done') return;
        if(ink>=end && !signatureVisible) {setPhase('waiting');return;}
        if(!frame) frame=requestAnimationFrame(tick);
    }
    function tick(now:number) {
        frame=0;
        if(!visible || document.hidden || disposed || isPaused(phase) || phase==='done') return;
        const dt=last ? now-last : 0;
        last=now;
        if(ink>=end && !signatureVisible) {setPhase('waiting');return;}
        // A slow frame near the last sentence must not consume the pen entrance.
        ink=Math.min(ink<end?end:total,ink+dt);
        draw();
        if (ink>=total) {setPhase('done');return;}
        setPhase(ink<end?'writing':signatureVisible?'signing':'waiting');
        schedule();
    }
    const observer=new IntersectionObserver(entries=>{
        entries.forEach(e=>{
            if(e.target===letter) visible=e.isIntersecting;
            if(e.target===svg) signatureVisible=e.isIntersecting && e.intersectionRatio>=.55;
        });
        last=0;
        schedule();
    },{threshold:[0,.55],rootMargin:'0px 0px -12px'});
    const refresh=()=>{if(!disposed) draw(true);};
    const visibility=()=>{last=0;schedule();};
    const resize=window.ResizeObserver && new ResizeObserver(refresh);
    observer.observe(letter);
    observer.observe(svg);
    resize?.observe(letter);
    document.fonts?.ready.then(refresh);
    document.addEventListener('visibilitychange',visibility);
    notify(phase);
    draw(true);
    function reset(position:number) {
        ink=position;
        last=0;
        caret.style.opacity='0';
        draw(true);
        setPhase(ink===total?'done':ink>=end?'signing':'writing');
        schedule();
    }
    return {
        finish:()=>reset(total),
        sign:()=>reset(end),
        toggle() {
            if (phase==='done'||phase==='waiting') reset(0);
            else if(isPaused(phase)) reset(ink);
            else setPhase(phase==='signing'?'sign-paused':'paused');
        },
        dispose(){
            disposed=true;
            cancelAnimationFrame(frame);
            observer.disconnect();
            resize?.disconnect();
            document.removeEventListener('visibilitychange',visibility);
            ink=total;
            draw(true);
        },
    };
}
