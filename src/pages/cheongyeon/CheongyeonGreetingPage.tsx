import React from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronLeft, ChevronRight, Pause, Play, Plus, RotateCcw, SkipForward } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import { useSiteMode } from '../../contexts/SiteModeContext';
import portrait from '../../assets/ceo_portrait.png';
import { historyProjects, photoPath } from './historyProjectData';
import { usePhotoSwipe } from './usePhotoSwipe';
import CeoBrands from './CeoBrands';
import { GreetingSignature } from './GreetingSignature';
import { isPaused, playGreeting, type InkPhase, type InkPlayback } from './greetingInk';
import './CheongyeonGreetingPage.css';

const vision = [
    ['하나의 기록으로 연결하는 현장', '청연 ERP에서 팀 배치와 출역을 기록하고 공정, 계약, 급여 정산까지 연결합니다. 현장과 사무실이 같은 내역을 보며 변경 사항을 확인합니다.'],
    ['자재 한 점까지 따라가는 이력', '현장마다 자재의 입출고와 재고를 대조합니다. QR 코드로 반입부터 회수까지 이력을 이어 자재 분실과 불필요한 재구매를 줄여 나가겠습니다.'],
    ['현장에 맞는 협력과 견적', '공사 규모와 일정에 맞춰 협력사와 인력, 장비를 배치합니다. 실제 투입 기록을 다음 공사의 물량과 단가 산정에 반영하고 견적의 근거를 설명하겠습니다.'],
];

const principles = [
    { title: '투명한 운영', text: '현장과 사무실이 같은 작업 기록을 봅니다. 발주처와 협력사, 근로자가 공정과 정산의 근거를 확인할 수 있도록 하겠습니다.', siteId: 7 },
    { title: '공기와 품질에 대한 책임', text: '작업이 지연될 수 있는 구간을 미리 찾아 공정을 조정합니다. 약속한 기한을 지키고 마지막 마감까지 직접 확인하겠습니다.', siteId: 6 },
    { title: '사람과 안전', text: '작업에 앞서 위험 요소를 점검하고, 근로자의 휴식과 복지를 챙깁니다. 일한 날짜와 시간을 정확히 기록하고 임금이 약속대로 지급되는지 살피겠습니다.', siteId: 8 },
    { title: '협력사와의 상생', text: '자체팀과 협력사팀이 작업 순서와 안전 기준을 함께 정합니다. 공정이 바뀌면 담당자와 작업 범위를 다시 확인하겠습니다.', siteId: 29 },
];

function phrase(text:string,offset:number) {
    return Array.from(text,(glyph,i)=>glyph===' ' ? ' ' :
        <i key={i} style={{animationDelay:(offset+i)*62+130+'ms'}}>{glyph}</i>);
}

export default function CheongyeonGreetingPage() {
    const { isDarkMode } = useSiteMode();
    const reduced = useReducedMotion();
    const { hash } = useLocation();
    const root = React.useRef<HTMLDivElement>(null);
    const letter=React.useRef<HTMLDivElement>(null);
    const playback=React.useRef<InkPlayback>();
    const playButton=React.useRef<HTMLButtonElement>(null);
    const skipButton=React.useRef<HTMLButtonElement>(null);
    const [phase,setPhase]=React.useState<InkPhase>('done');
    const replay=phase==='done'||phase==='waiting';
    const penAction=phase==='signing'?'서명 일시정지':phase==='sign-paused'?'서명 계속 쓰기':
        phase==='waiting'?'서명 쓰기':'서명 다시 쓰기';
    const [animated,setAnimated]=React.useState(false);
    React.useLayoutEffect(()=>{
        const onPhase=(next:InkPhase)=>{
            // The skip button disappears when playback ends, also on automatic completion.
            if (next==='done' && document.activeElement===skipButton.current) {
                playButton.current?.focus({preventScroll:true});
            }
            setPhase(next);
        };
        const controls=!reduced && letter.current ? playGreeting(letter.current,onPhase) : undefined;
        playback.current=controls;
        setAnimated(!!controls);
        const preference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
        const finishOnReduce=()=>{if(preference?.matches) controls?.finish();};
        preference?.addEventListener?.('change',finishOnReduce);
        return ()=>{
            preference?.removeEventListener?.('change',finishOnReduce);
            controls?.dispose();
            playback.current=undefined;
        };
    },[reduced]);
    const [active, setActive] = React.useState(0);
    const site = historyProjects.find(item => item.id === principles[active].siteId)!;
    const move = (step: number) => setActive(current => (current + step + principles.length) % principles.length);
    const swipe = usePhotoSwipe<HTMLElement>(move);

    React.useEffect(() => {
        if (reduced || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-revealed');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });
        root.current?.querySelectorAll('[data-reveal]').forEach(node => observer.observe(node));
        return () => observer.disconnect();
    }, [reduced]);

    React.useEffect(() => {
        if (hash !== '#ceo-letter' && hash !== '#ceo-values' && hash !== '#ceo-vision' && hash !== '#ceo-brands') return;
        const frame = requestAnimationFrame(() => {
            const section = root.current?.querySelector<HTMLElement>(hash);
            section?.focus({ preventScroll: true });
            section?.scrollIntoView?.({ block: 'start' });
        });
        return () => cancelAnimationFrame(frame);
    }, [hash]);

    const jump = (id: string) => {
        const section = root.current?.querySelector<HTMLElement>(`#${id}`);
        section?.focus({ preventScroll: true });
        section?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' });
    };

    return (
        <div className="cy-ceo" ref={root} data-dark={isDarkMode}>
            <div className="cy-ceo-content">
                <header className="cy-ceo-hero" tabIndex={-1} id="ceo-top">
                    <svg className="cy-ceo-lines" viewBox="0 0 600 500" preserveAspectRatio="none" aria-hidden="true">
                        <path pathLength="1" d="M0 146 188 55 450 174V500 M188 55V500 M320 500V215L490 136 600 188 M490 136V500" />
                        <path pathLength="1" d="M0 214 188 123 450 242 M0 282 188 191 450 310 M0 350 188 259 450 378 M0 418 188 327 450 446" />
                        <path pathLength="1" d="M320 500 490 414 600 466 M320 432 490 346 600 398 M320 364 490 278 600 330 M320 296 490 210 600 262" />
                        <g className="cy-ink-nodes">
                            <circle cx="188" cy="55" r="4" /><circle cx="320" cy="215" r="4" />
                            <circle cx="188" cy="327" r="4" /><circle cx="490" cy="278" r="4" />
                        </g>
                    </svg>
                    <div className="cy-ceo-copy">
                        <h1>대표이사 인사말</h1>
                        <p>
                            <span className="cy-ink-accessible">신뢰는 투명한 운영에서 시작됩니다.</span>
                            <span aria-hidden="true">{phrase('신뢰는 ',0)}</span>
                            <span aria-hidden="true"><em>{phrase('투명한 운영',4)}</em>{phrase('에서 ',10)}</span>
                            <span aria-hidden="true">{phrase('시작됩니다.',13)}</span>
                        </p>
                        <div>주식회사 청연이엔지 대표이사 <strong>이재욱</strong></div>
                    </div>
                    <img src={portrait} alt="주식회사 청연이엔지 이재욱 대표이사" />
                    <nav aria-label="대표 소개 바로가기">
                        <button onClick={() => jump('ceo-letter')}>인사말 <ArrowDown /></button>
                        <button onClick={() => jump('ceo-values')}>경영철학 <ArrowDown /></button>
                        <button onClick={() => jump('ceo-vision')}>기술비전 <ArrowDown /></button>
                        <button onClick={() => jump('ceo-brands')}>브랜드 <ArrowDown /></button>
                    </nav>
                </header>

                <section id="ceo-letter" tabIndex={-1} className="cy-ceo-section" aria-labelledby="letter-title">
                    <div className="cy-ink-heading">
                        <h2 id="letter-title" data-reveal><small>01</small>인사말</h2>
                        {animated && <div className="cy-ink-actions" role="group" aria-label="인사말 재생">
                            <button type="button" ref={playButton} onClick={()=>playback.current?.toggle()}>
                                {replay ? <><RotateCcw />다시 쓰기</> : isPaused(phase) ? <><Play />계속 쓰기</> : <><Pause />일시정지</>}
                            </button>
                            {phase!=='done' && <button type="button" ref={skipButton} onClick={()=>playback.current?.finish()}><SkipForward />바로 읽기</button>}
                        </div>}
                    </div>
                    <div className="cy-ceo-letter" ref={letter} data-phase={phase}>
                        <div className="cy-ink-body">
                            <p>청연이엔지에 보내주시는 관심과 신뢰에 깊이 감사드립니다.</p>
                            <p>사무실에서 세운 계획은 현장에서 지켜질 때 의미가 있습니다. 청연은 계약과 공정, 인력 배치와 정산을 하나로 연결합니다. 현장에서 작업 상황과 안전 정보를 기록하면 사무실에서도 바로 확인하고 필요한 결정을 내립니다.</p>
                            <p>현장에서는 자체팀과 협력사팀이 공사 일정과 품질 기준을 공유합니다. 일을 시작하기 전부터 마무리하는 순간까지 안전을 먼저 살피고, 일한 만큼 정확히 정산받을 수 있도록 근로 기록을 꼼꼼히 확인하겠습니다.</p>
                            <p>발주처가 안심하고 맡길 수 있는 시공, 함께 일하는 분들이 믿을 수 있는 현장을 만들겠습니다. 마지막 마감까지 책임지겠습니다.</p>
                            <span className="cy-ink-caret" aria-hidden="true" />
                        </div>
                        <div className="cy-ink-footer">
                            <div className="cy-ink-byline">청연이엔지 대표이사 <strong>이재욱</strong></div>
                            <div className="cy-ink-sign">
                                <GreetingSignature />
                                {animated && (replay || phase==='signing' || phase==='sign-paused') &&
                                    <button type="button" aria-label={penAction} title={penAction}
                                        onClick={()=>replay ? playback.current?.sign() : playback.current?.toggle()}>
                                        {phase==='signing' ? <Pause size={16} /> : phase==='done' ? <RotateCcw size={16} /> : <Play size={16} />}
                                    </button>}
                            </div>
                        </div>
                    </div>
                </section>

                <section id="ceo-values" tabIndex={-1} className="cy-ceo-values" aria-labelledby="values-title">
                    <div>
                        <h2 id="values-title" data-reveal><small>02</small>경영철학</h2>
                        <p className="cy-ceo-motto" data-reveal>신용 · 안전 · 기술</p>
                        {principles.map(({ title, text }, index) => (
                            <div className="cy-ceo-principle" key={title} data-reveal>
                                <h3><button type="button" aria-expanded={index === active} aria-disabled={index === active}
                                    aria-controls={`ceo-principle-${index}`} onClick={() => setActive(index)}>
                                    {title} {index === active ? <ArrowUpRight /> : <Plus />}
                                </button></h3>
                                <div id={`ceo-principle-${index}`} aria-hidden={index !== active}>
                                    <p>{text}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                    <figure data-reveal {...swipe} onKeyDown={event => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                        event.preventDefault();
                        move(event.key === 'ArrowLeft' ? -1 : 1);
                    }}>
                        <img key={site.id} src={photoPath(site.photos[0])} alt="" loading="lazy" />
                        <div className="cy-ceo-controls">
                            <button type="button" aria-label="이전 경영철학" onClick={() => move(-1)}><ChevronLeft size={19} /></button>
                            <span aria-hidden>0{active + 1} / 0{principles.length}</span>
                            <button type="button" aria-label="다음 경영철학" onClick={() => move(1)}><ChevronRight size={19} /></button>
                        </div>
                        <figcaption aria-live="polite" aria-atomic="true">
                            <div key={site.id}>
                                <strong>{principles[active].title}</strong>
                                <span>시공실적 · {site.name}</span>
                            </div>
                            <div className="cy-ceo-steps" aria-hidden="true">
                                {principles.map((item, i) => <i key={item.title} data-current={i === active} />)}
                            </div>
                        </figcaption>
                    </figure>
                </section>
                <section id="ceo-vision" className="cy-ceo-section" tabIndex={-1} aria-labelledby="vision-title">
                    <h2 id="vision-title" data-reveal><small>03</small>기술비전</h2>
                    <div className="cy-ceo-vision">
                        {vision.map(([title, description]) => (
                            <article key={title} data-reveal>
                                <h3>{title}</h3>
                                <p>{description}</p>
                            </article>
                        ))}
                    </div>
                </section>
                <CeoBrands />
                <button type="button" className="cy-ceo-top" onClick={() => jump('ceo-top')}>맨 위로 <ArrowUp size={17} /></button>
            </div>
        </div>
    );
}
