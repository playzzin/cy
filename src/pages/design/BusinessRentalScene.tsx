import React from 'react';
import { MotionSprite } from './BusinessMotionArtwork';
import { Locator, Signal } from './BusinessSceneLayers';
import BusinessFreight from './BusinessFreight';
import './BusinessRentalScene.css';

const Stock = ({ request }: { request: boolean }) => (
    <g>
        <ellipse cx="252" cy="435" rx="218" ry="50" fill="#06101f" opacity=".45" />
        <MotionSprite moduleId="material-rental" tile={0} x={49} y={56} width={358} height={401} object="material-rack" />
        <g className="cy-stock-laser">
            <path d="M62 112l272 94 72-36-271-94Z" fill="#6aefff" opacity=".27" />
            <path d="M62 112l272 94 72-36" stroke="#b3fbff" strokeWidth="4" />
        </g>
        {request ? <>
            <path d="M348 245H610" stroke="#93deff" strokeWidth="2" />
            <Signal d="M610 245H348" />
            <g className="cy-order-sheet">
                <path d="M577 65h223l66 65v266H577Z" fill="#eef8fe" />
                <path d="M800 65v65h66Z" fill="#b3d4e5" />
                <text x="605" y="129" fontSize="26" fontWeight="750" fill="#154260">현장 자재 요청</text>
                {['품목과 규격 확인', '출고 수량 확인', '반입 일정 조율'].map((text, i) =>
                    <g key={text} transform={`translate(606 ${187+i*50})`}><g className="cy-stock-line" style={{'--stock':i} as React.CSSProperties}>
                        <path d="M0-26h223" stroke="#b3d4e5" />
                        <text y="5" fontSize="19" fill="#154260">{text}</text>
                        <path d="m197 0 7 7 16-18" stroke="#088270" strokeWidth="4" />
                    </g></g>)}
                <g className="cy-stock-confirm">
                    <rect x="600" y="322" width="242" height="48" rx="6" fill="#146279" />
                    <text x="721" y="355" fontSize="22" textAnchor="middle" fontWeight="750" fill="#eeffff">출고 요청 접수</text>
                </g>
            </g>
            <g className="cy-stock-pick"><MotionSprite moduleId="material-rental" tile={2} x={290} y={310} width={237} height={178} object="cargo" /></g>
        </> : <>
            <text x="514" y="94" fontSize="29" fontWeight="700" fill="#eff8ff">규격별 재고 분류</text>
            {['품목 구분', '규격과 등급', '가용 재고'].map((text,i) => {
                const y = 157 + i * 93;
                const route = `M320 ${y + 26}h77l32-26h100`;
                return <g key={text} style={{'--stock':i} as React.CSSProperties}>
                    <path d={route} className="cy-stock-route" pathLength="1" stroke="#9be2ff" strokeWidth="2" />
                    <g transform={`translate(518 ${y})`}><g className="cy-stock-line">
                        <rect x="-8" y="-29" width="345" height="65" rx="9" stroke="#5383a5" fill="#0b2439" />
                        <text x="14" y="10" fontSize="20" fill="#bcaff5">0{i+1}</text>
                        <text x="68" y="10" fontSize="22" fontWeight="650" fill="#d6ebff">{text}</text>
                        <path d="m281 2 9 9 16-17" stroke="#98efce" strokeWidth="4" strokeLinecap="round" />
                    </g></g>
                </g>;
            })}
            <MotionSprite moduleId="material-rental" tile={2} x={300} y={365} width={214} height={146} object="cargo" />
        </>}
    </g>
);

const Cycle = () => (
    <g data-motion-object="rental-cycle">
        <text x="480" y="64" textAnchor="middle" fontSize="28" fontWeight="700" fill="#ecf6ff">회수부터 다음 현장까지</text>
        {['M256 354Q303 206 396 198','M559 198Q680 223 718 354','M695 414Q471 508 260 414'].map((d,i) =>
            <g key={d}>
                <path d={d} stroke="#5b8fa8" strokeWidth="2" strokeDasharray="6 6" />
                <Signal d={d} delay={i*500} color="#ccbfff" />
            </g>)}
        <MotionSprite moduleId="material-rental" tile={1} x={51} y={237} width={242} height={151} object="truck" />
        <MotionSprite moduleId="material-rental" tile={2} x={80} y={225} width={88} height={76} object="cargo" />
        <MotionSprite moduleId="material-rental" tile={0} x={397} y={94} width={173} height={168} object="material-rack" />
        <MotionSprite moduleId="system-dongbari-scaffolding" tile={1} x={691} y={166} width={201} height={219} object="scaffold" />
        {[[172,413],[480,282],[792,413]].map(([x,y],i) =>
            <g key={x} transform={`translate(${x} ${y})`}>
                <g className="cy-stock-line" style={{'--stock':i} as React.CSSProperties}>
                    <rect x="-111" y="-22" width="222" height="46" rx="23" fill="#0a2133" stroke="#78a7bd" />
                    <Locator x={-82} y={1} color="#bcafff" />
                    <text x="10" textAnchor="middle" y="9" fontSize="21" fill="#e3efff" fontWeight="650">{['회수 확인','정비 · 재고 분류','다음 현장 연결'][i]}</text>
                </g>
            </g>)}
    </g>
);

export default function BusinessRentalScene({ step, id }: { step: number; id: string }) {
    if (step < 2) return <Stock request={step === 1} />;
    if (step < 4) return <BusinessFreight id={id} returning={step === 3} />;
    return <Cycle />;
}
