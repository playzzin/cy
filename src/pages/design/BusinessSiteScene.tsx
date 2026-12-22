import React from 'react';
import { MotionSprite } from './BusinessMotionArtwork';
import { Locator, SiteObject } from './BusinessSceneLayers';
import './BusinessSiteScene.css';

const feet = [[306, 370], [445, 414], [559, 449], [371, 330], [496, 368], [624, 408]];
const rim = 'M248 376 372 302 689 401 563 481Z';

const Base = ({ id }: { id: string }) => (
    <g data-motion-object="foundation">
        <defs>
            <linearGradient id={id + '-stone'} x2="1" y2=".4">
                <stop stopColor="#5f7286" /><stop offset=".5" stopColor="#39495b" /><stop offset="1" stopColor="#7e8c9c" />
            </linearGradient>
            <pattern id={id + '-texture'} width="13" height="11" patternUnits="userSpaceOnUse">
                <path d="M3 3h1m5 4h2" stroke="#c1cee1" strokeOpacity=".23" />
            </pattern>
        </defs>
        <path d="M248 376v24l315 106v-25Z" fill="#243448" stroke="#435a70" />
        <path d="M563 481v25l126-81v-24Z" fill="#17293b" stroke="#435a70" />
        <path d={rim} fill={`url(#${id}-stone)`} stroke="#9fb5c6" strokeWidth="2" />
        <path d={rim} fill={`url(#${id}-texture)`} />
        {feet.map(([x, y]) => <g key={x} transform={`translate(${x} ${y})`}>
            <path d="M-19 1 0-9 20-2 3 9Z" fill="#0a192c" stroke="#7c95ab" strokeWidth="2" />
            <ellipse rx="8" ry="4" fill="#b4ced8" />
        </g>)}
    </g>
);

const Survey = () => (
    <g data-motion-object="site-survey">
        <g className="cy-survey-grid" fill="#58cfed0e" stroke="#8cecff" strokeWidth="1.7">
            <path d={rim} pathLength="1" />
            <path d="M306 370 371 330 624 408 559 449ZM445 414 496 368" pathLength="1" />
        </g>
        <g className="cy-survey-model">
            <MotionSprite moduleId="system-dongbari-scaffolding" tile={1} x={265} y={70} width={400} height={395} />
            <g stroke="#83e8ff" strokeWidth="1.6" strokeDasharray="5 4">
                {feet.map(([x,y]) => <path key={x} d={`M${x} ${y}v-228`} />)}
                <path d="M306 142 371 102 624 180 559 221ZM445 186 496 140" />
            </g>
        </g>
        <ellipse cx="154" cy="432" rx="95" ry="22" fill="#01091a" opacity=".48" />
        <SiteObject name="survey" x={63} y={133} width={181} height={301} />
        <circle cx="174" cy="181" r="6" fill="#fff3cb" stroke="#ffad47" strokeWidth="3" />
        {feet.map(([x, y], i) => <g key={x} style={{ '--measure': i } as React.CSSProperties}>
            <path className="cy-survey-ray" d={`M174 181L${x} ${y}`} pathLength="1" stroke="#ffcb6d" strokeWidth="2" />
            <g transform={`translate(${x} ${y})`}><g className="cy-survey-pin">
                <circle r="12" stroke="#a8eeff" strokeWidth="1.5" />
                <path d="M-21 0h42M0-21v42" stroke="#76e2fa" />
                <circle r="3.5" fill="white" />
            </g></g>
        </g>)}
        <SiteObject name="briefing" x={686} y={174} width={226} height={308} />
        <g className="cy-site-caption">
            <text x="54" y="68" fill="#f1f9ff" fontSize="28" fontWeight="750">기준점 측량</text>
            <text x="54" y="98" fill="#b5d6e6" fontSize="18">도면과 바닥 조건 확인</text>
        </g>
    </g>
);

const Leveling = ({ id }: { id: string }) => (
    <g data-motion-object="jack-leveling">
        <defs>
            <linearGradient id={id + '-steel'}>
                <stop stopColor="#577283" /><stop offset=".22" stopColor="#d9e5ed" />
                <stop offset=".37" stopColor="#98b0c0" /><stop offset=".8" stopColor="#344b5e" /><stop offset="1" stopColor="#7493a2" />
            </linearGradient>
            <pattern id={id + '-threads'} width="24" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(-7)">
                <path d="M0 0h24" stroke="#0a1826" strokeWidth="4" /><path d="M0 3h24" stroke="#f0f6fa" />
            </pattern>
        </defs>
        {feet.map(([x,y],i) => <g key={x} transform={`translate(${x} ${y})`}>
            <path d="M-6 0v-51H6V0" fill={`url(#${id}-steel)`} />
            <path d="M-7 -3v-45H7v45Z" fill={`url(#${id}-threads)`} />
            <g className="cy-level-sleeve" style={{ '--adjust': `${i % 2 ? 19 : -12}px` } as React.CSSProperties}>
                <path d="M-16 -24h32" stroke="#efa638" strokeWidth="6" strokeLinecap="round" />
                <rect x="-10" y="-87" width="20" height="60" fill={`url(#${id}-steel)`} />
                <ellipse cy="-87" rx="10" ry="4" fill="#142639" stroke="#d7ecf6" strokeWidth="2" />
            </g>
        </g>)}
        <g className="cy-level-plane">
            <path d="M280 288 371 227 661 317 567 379Z" fill="#69edc636" stroke="#8bffdd" strokeWidth="2" />
            <path d="M306 283 559 362M371 243 624 321M445 327 496 281" stroke="#b0ffe9" strokeDasharray="6 4" />
        </g>
        <g transform="translate(55 95)">
            <text y="-23" fill="#e5f6ff" fontSize="27" fontWeight="700">수평 기준 정렬</text>
            <text y="5" fill="#bfd8e7" fontSize="18">잭베이스 높이 조정</text>
            <path d="M27 236v-130h62v130" fill={`url(#${id}-steel)`} />
            <path d="M27 236v-130h62v130" fill={`url(#${id}-threads)`} />
            <path d="M-2 236h121l34 29H-14Z" fill="#668198" stroke="#a5c1d4" strokeWidth="3" />
            <g className="cy-level-sleeve" style={{ '--adjust': '58px' } as React.CSSProperties}>
                <rect x="17" y="38" width="82" height="88" fill={`url(#${id}-steel)`} rx="5" />
                <path d="M0 148h123" stroke="#ad6a19" strokeLinecap="round" strokeWidth="17" />
                <path d="M0 144h123" stroke="#efb44d" strokeLinecap="round" strokeWidth="9" />
                <rect x="15" y="128" width="86" height="33" rx="5" fill="#fdb43b" stroke="#ffda8d" strokeWidth="3" />
            </g>
        </g>
        <g transform="translate(473 150)">
            <g className="cy-level-gauge">
                <rect x="-179" y="-29" width="358" height="58" rx="9" fill="#f6b641" stroke="#ffe296" strokeWidth="3" />
                <rect x="-108" y="-21" width="216" height="42" rx="19" fill="#1e4543" stroke="#33372f" strokeWidth="5" />
                <rect x="-98" y="-14" width="196" height="28" rx="14" fill="#b2db4c" />
                <ellipse className="cy-level-bubble" rx="18" ry="13" stroke="#598622" fill="#f4ffcc" strokeWidth="2" />
                <path d="M-22-17v34M22-17v34" stroke="#244630" strokeWidth="3" />
            </g>
        </g>
        <MotionSprite moduleId="system-dongbari-scaffolding" tile={3} x={720} y={121} width={144} height={353} object="engineer" />
    </g>
);

const Frame = ({ id, step }: { id: string; step: number }) => {
    const frame = <MotionSprite moduleId="system-dongbari-scaffolding" tile={1} x={265} y={70} width={400} height={395} object="scaffold" />;
    if (step !== 2) return frame;

    return <>
        {[[310,190],[188,122],[60,128]].map(([y, height], i) =>
            <g key={i} className={`cy-film-motion cy-film-tier-${i}`}>
                <clipPath id={`${id}-tier-${i}`}><rect x="245" y={y} width="440" height={height} /></clipPath>
                <g clipPath={`url(#${id}-tier-${i})`}>{frame}</g>
            </g>
        )}
        <g className="cy-film-motion cy-film-hoist">
            <MotionSprite moduleId="system-dongbari-scaffolding" tile={2} x={639} y={28} width={165} height={224} object="crane-hook" />
        </g>
    </>;
};

const Checks = ({ step }: { step: number }) => {
    const safety = step === 3;
    const labels = step === 2 ? ['수직재','수평재','가새 체결'] : safety ? ['작업 발판','안전 난간','통로 확인'] : ['부재 간격','체결 상태','수평 확인'];
    return <>
        {safety && <g className="cy-rail-highlight" stroke="#ffdc7f" strokeWidth="4" strokeLinejoin="round">
            <path pathLength="1" d="M306 208 371 171 624 233 559 271Z" fill="#fbcf662e" />
            <path pathLength="1" d="M306 125 371 98 624 155 559 183ZM306 125V208M559 183V271M624 155V233" />
        </g>}
        {step === 4 && <>
            <g className="cy-film-motion cy-film-inspection-sweep">
                <rect x="262" y="62" width="403" height="38" fill="#4ec6ec40" />
                <path d="M262 100h403" stroke="#a4fff3" strokeWidth="3" />
            </g>
            <Locator x={370} y={172} /><Locator x={448} y={245} /><Locator x={560} y={406} />
        </>}
        {step !== 2 && <g className="cy-film-motion cy-film-engineer">
            <MotionSprite moduleId="system-dongbari-scaffolding" tile={3} x={712} y={182} width={124} height={298} object="engineer" />
        </g>}
        <g transform="translate(48 140)">
            <rect width="204" height="215" rx="14" fill="#071929ec" stroke="#547b94" />
            <text x="20" y="43" fill="#e3f6ff" fontSize="24" fontWeight="700">{step === 2 ? '프레임 조립' : safety ? '안전 설비' : '최종 품질 검측'}</text>
            {labels.map((text, i) => <g key={text} transform={`translate(32 ${86+i*45})`}>
                <circle r="13" fill="#133844" stroke="#6599a4" />
                <path d="m-6 0 4 5 9-10" pathLength="1" className="cy-inspection-tick" stroke="#96ffcd" strokeWidth="3.5" strokeLinecap="round"
                    style={{ '--tick': i } as React.CSSProperties} />
                <text x="26" y="7" fontSize="19" fill="#cfe7f1">{text}</text>
            </g>)}
        </g>
    </>;
};

export default function BusinessSiteScene({ step, id }: { step: number; id: string }) {
    return <>
        <ellipse cx="472" cy="421" rx="252" ry="85" fill="#020a16" opacity=".4" />
        <Base id={id} />
        {step === 0 ? <Survey /> : step === 1 ? <Leveling id={id} /> : <>
            <Frame step={step} id={id} />
            <Checks step={step} />
        </>}
    </>;
}
