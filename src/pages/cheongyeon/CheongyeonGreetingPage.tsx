import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, Plus } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import { useSiteMode } from '../../contexts/SiteModeContext';
import portrait from '../../assets/ceo_portrait.png';
import { historyProjects, photoPath } from './historyProjectData';
import './CheongyeonGreetingPage.css';

const career = [
    ['현재', '주식회사 청연이엔지 대표이사', '경영 전략을 수립하고 현장 운영과 안전관리, 협력사와의 업무를 총괄합니다.'],
    ['운영 총괄', '전사 사무관리 체계 구축·운영', '계약부터 공정, 인력 배치, 출역, 정산까지 사무실과 현장의 기록을 연결합니다.'],
    ['현장 관리', '실시간 현장관리 및 책임 시공', '작업 진척도와 안전 정보를 확인하며 시공 품질과 공사 기한, 마감 상태를 관리합니다.'],
    ['상생 관리', '근로 기록·정산 및 협력사 운영', '근로 기록을 정산 근거와 대조하고 협력사와 지급 기준을 공유해 임금 사고를 예방합니다.'],
];

const principles = [
    { title: '투명한 운영', text: '현장과 사무실이 같은 작업 기록을 봅니다. 발주처와 협력사, 근로자가 공정과 정산의 근거를 확인할 수 있도록 하겠습니다.', siteId: 7 },
    { title: '공기와 품질에 대한 책임', text: '작업이 지연될 수 있는 구간을 미리 찾아 공정을 조정합니다. 약속한 기한을 지키고 마지막 마감까지 직접 확인하겠습니다.', siteId: 6 },
    { title: '사람과 안전', text: '작업에 앞서 위험 요소를 점검합니다. 일한 날짜와 시간을 정확히 기록하고 임금이 약속대로 지급되는지 살피겠습니다.', siteId: 8 },
    { title: '협력사와의 상생', text: '자체팀과 협력사팀이 작업 순서와 안전 기준을 함께 정합니다. 공정이 바뀌면 담당자와 작업 범위를 다시 확인하겠습니다.', siteId: 29 },
];

export default function CheongyeonGreetingPage() {
    const { isDarkMode } = useSiteMode();
    const reduced = useReducedMotion();
    const root = React.useRef<HTMLDivElement>(null);
    const [active, setActive] = React.useState(0);
    const site = historyProjects.find(item => item.id === principles[active].siteId)!;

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

    const jump = (id: string) => {
        const section = root.current?.querySelector<HTMLElement>(`#${id}`);
        section?.focus({ preventScroll: true });
        section?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' });
    };

    return (
        <div className="cy-ceo" ref={root} data-dark={isDarkMode}>
            <div className="cy-ceo-content">
                <header className="cy-ceo-hero" tabIndex={-1} id="ceo-top">
                    <div className="cy-ceo-copy">
                        <h1>대표이사 인사말</h1>
                        <p>신뢰는 <br /><em>투명한 운영</em>에서<br /> 시작됩니다.</p>
                        <div>주식회사 청연이엔지 대표이사 <strong>이재욱</strong></div>
                    </div>
                    <img src={portrait} alt="주식회사 청연이엔지 이재욱 대표이사" />
                    <nav aria-label="대표 소개 바로가기">
                        <button onClick={() => jump('ceo-letter')}>인사말 <ArrowDown /></button>
                        <button onClick={() => jump('ceo-career')}>대표 이력 <ArrowDown /></button>
                        <button onClick={() => jump('ceo-values')}>경영철학 <ArrowDown /></button>
                    </nav>
                </header>

                <section id="ceo-letter" tabIndex={-1} className="cy-ceo-section" aria-labelledby="letter-title">
                    <h2 id="letter-title" data-reveal><small>01</small>인사말</h2>
                    <div className="cy-ceo-letter" data-reveal>
                        <p>청연이엔지에 보내주시는 관심과 신뢰에 깊이 감사드립니다.</p>
                        <p>사무실에서 세운 계획은 현장에서 지켜질 때 의미가 있습니다. 청연은 계약과 공정, 인력 배치와 정산을 하나로 연결합니다. 현장에서 작업 상황과 안전 정보를 기록하면 사무실에서도 바로 확인하고 필요한 결정을 내립니다.</p>
                        <p>현장에서는 자체팀과 협력사팀이 공사 일정과 품질 기준을 공유합니다. 일을 시작하기 전부터 마무리하는 순간까지 안전을 먼저 살피고, 일한 만큼 정확히 정산받을 수 있도록 근로 기록을 꼼꼼히 확인하겠습니다.</p>
                        <p>발주처가 안심하고 맡길 수 있는 시공, 함께 일하는 분들이 믿을 수 있는 현장을 만들겠습니다. 마지막 마감까지 책임지겠습니다.</p>
                        <div>청연이엔지 대표이사 <strong>이재욱</strong></div>
                    </div>
                </section>

                <section id="ceo-career" tabIndex={-1} className="cy-ceo-section" aria-labelledby="career-title">
                    <h2 id="career-title" data-reveal><small>02</small>대표 이력</h2>
                    <ol className="cy-ceo-career">
                        {career.map(([label, title, description]) => (
                            <li key={label} data-reveal>
                                <span>{label}</span>
                                <div><h3>{title}</h3><p>{description}</p></div>
                            </li>
                        ))}
                    </ol>
                </section>

                <section id="ceo-values" tabIndex={-1} className="cy-ceo-values" aria-labelledby="values-title">
                    <div>
                        <h2 id="values-title" data-reveal><small>03</small>경영철학</h2>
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
                    <figure data-reveal>
                        <img key={site.id} src={photoPath(site.photos[0])} alt="" loading="lazy" />
                        <figcaption>공사실적 · {site.name}</figcaption>
                    </figure>
                </section>
                <button type="button" className="cy-ceo-top" onClick={() => jump('ceo-top')}>맨 위로 <ArrowUp size={17} /></button>
            </div>
        </div>
    );
}
