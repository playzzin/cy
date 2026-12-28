import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Pause, Play, Truck } from 'lucide-react';
import { useActivityView } from '../components/ActivityMotion';
import './MaterialDelivery.css';

const shipments = [
    { name: '수직재', model: 'P-17', measurement: '길이 1,725 mm', image: '3-10', page: 6 },
    { name: '수평재', model: 'H-18', measurement: '동바리 중심 간격 1,829 mm', image: '6-7', page: 6 },
    { name: '안전발판', model: '폭 500', measurement: '비계 기준 길이 1,817 mm', image: '3-9', page: 12 },
];
const stages = ['상차', '현장 운송', '하차', '현장 반입'];

function DeliveryScene({ image }: { image: string }) {
    return <svg className="cy-delivery-scene" viewBox="0 0 760 254" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g stroke="#79b2ce" strokeOpacity=".28" fill="#12304a">
            {[0,1,2,3,4,5,6,7,8,9,10].map(i => <g transform={`translate(${i*70} ${110+(i%4)*16})`} key={i}>
                <rect width="67" height="130" /><path d="M9 12h48M9 22h48M9 32h48M9 42h48" />
            </g>)}
        </g>
        <g stroke="#68c4d2" strokeWidth="2" fill="#143751">
            <path d="M14 214V99L107 54 200 99V214Z" /><path d="M33 214V115H181V214" fill="#081e32" />
            <path d="M8 96 107 47 207 96M70 96H144M107 54V96M25 110H190" />
            <path d="M555 214V92H740V214M545 91H750M545 128H750M545 165H750M608 92V213M680 92V213" />
            <path d="M688 91V16H701V91M538 47H744V58H538ZM538 47 694 13 744 47M619 58V81" />
            <path d="M555 92 608 128 555 165 608 207M740 92 680 128 740 165 680 207" opacity=".7" />
        </g>
        <path fill="#10263b" d="M0 218H760V254H0Z" />
        <path stroke="#82c4dd" d="M0 218H760" /><path d="M0 236H760" stroke="#cceff4" strokeDasharray="28 17" opacity=".6" />
        <path className="cy-delivery-line" pathLength="1" d="M206 102Q364 -30 526 102" stroke="#6df2d7" strokeWidth="3" />
        <g fill="#7bf6dd">{[205,526].map(x => <circle key={x} cx={x} cy="102" r="5" />)}</g>
        <g className="cy-delivery-vehicle" stroke="#defbff" strokeWidth="1.6">
            <path d="M17 182H179V136H213L239 166V206H17Z" fill="#117d7d" />
            <path d="M189 146H209L228 167H189Z" fill="#0b2436" />
            <path d="M20 192H178M179 183V205M189 177H197" />
            <path d="M232 186H238" stroke="#ffe598" strokeWidth="5" />
            {[50,86,209].map(x=><g key={x}><circle cx={x} cy="205" r="14" fill="#091728" /><circle cx={x} cy="205" r="6" fill="#99bbcf" /></g>)}
            <g className="cy-delivery-load">
                <rect x="26" y="176" width="145" height="5" fill="#edb063" stroke="#eeb369" />
                {image === '3-9' ? <image href="/company-materials/3-9.webp" x="28" y="135" width="140" height="41" />
                    : [0,1,2,3].map(i=><image key={i} href={'/company-materials/'+image+'.webp'} x="28" y={165-i*11} width="140" height="11" />)}
                <path d="M54 133V179M144 133V179" stroke="#ffce86" strokeWidth="4" />
            </g>
        </g>
        <g className="cy-delivery-received">
            <circle cx="640" cy="110" r="17" fill="#70f5ce" /><path d="m631 110 6 6 12-13" stroke="#12364b" strokeWidth="4" />
        </g>
    </svg>;
}

export default function MaterialDelivery({ published = false }: { published?: boolean }) {
    const { ref, active, canAnimate } = useActivityView<HTMLElement>();
    const [paused, setPaused] = useState(false);
    const [index, setIndex] = useState(0);
    const [stage, setStage] = useState(0);
    const shipment = shipments[index];
    const playing = active && !paused;
    useEffect(() => {
        if (!playing) return;
        const timer = window.setTimeout(() => {
            if (stage === stages.length-1) {
                setIndex(i => (i+1) % shipments.length);
                setStage(0);
            } else setStage(i => i+1);
        }, stage === 1 ? 3200 : 1700);
        return () => window.clearTimeout(timer);
    }, [stage, playing, index]);
    const current = canAnimate ? stage : stages.length-1;
    return <section ref={ref} id="org-delivery" tabIndex={-1} className="cy-delivery" aria-labelledby="cy-delivery-title" data-playing={playing}>
        <div className="org-section-heading">
            <h2 id="cy-delivery-title"><Truck />자재 납품</h2>
            <span>운송 예시</span>
            {canAnimate && <button type="button" onClick={() => setPaused(!paused)}
                aria-label={paused ? '자재 납품 재생' : '자재 납품 일시정지'}>
                {paused ? <Play size={16}/> : <Pause size={16}/>} {paused ? '재생' : '정지'}
            </button>}
        </div>
        <div className="cy-delivery-board">
            <div>
                <div className="cy-delivery-tabs" role="group" aria-label="납품 예시 자재">
                    {shipments.map((item,i)=><button key={item.name} type="button" aria-pressed={index===i}
                        onClick={() => { setIndex(i); setStage(0); setPaused(false); }}>{item.name}</button>)}
                </div>
                <h3>{shipment.name} · {shipment.model}</h3>
                <p>{shipment.measurement}</p>
                <a href={(published ? '/company' : '/cheongyeon')+'/materials?page='+shipment.page}>자재 규격 보기 <ArrowUpRight size={16}/></a>
            </div>
            <div data-stage={current} key={index}>
                <DeliveryScene image={shipment.image} />
                <ol>{stages.map((name,i) => <li key={name} aria-current={current===i ? 'step' : undefined} data-done={current>=i}>{name}</li>)}</ol>
            </div>
        </div>
    </section>;
}
