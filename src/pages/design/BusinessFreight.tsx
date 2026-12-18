import React from 'react';
import './BusinessFreight.css';

const Wheel = ({ x, lift = false }: { x: number; lift?: boolean }) => (
    <g transform={`translate(${x} ${lift ? 404 : 394}) scale(${lift ? .72 : 1})`}>
        <g className={lift ? 'cy-lift-wheel' : 'cy-truck-wheel'}>
            <circle r="35" fill="#0b1320" stroke="#060d16" strokeWidth="4" />
            <circle r="32" stroke="#344556" strokeDasharray="1 3" strokeWidth="3" />
            <circle r="22" fill="#182939" stroke="#a2b4c2" strokeWidth="4" />
            <circle r="14" fill="#7f93a2" stroke="#536778" strokeWidth="4" />
            {[0,60,120,180,240,300].map(a => <circle key={a} cy="-17" transform={`rotate(${a})`} r="2" fill="#e0ebf1" />)}
            <circle r="7" fill="#2b445a" stroke="#bacdda" />
        </g>
    </g>
);

const Pipes = ({ id }: { id: string }) => (
    <g data-motion-object="pipe-bundle">
        <rect width="138" height="8" y="-8" fill="#b2845b" />
        {[6,99].map(x => <rect key={x} x={x} width="30" y="-8" height="8" fill="#644935" />)}
        {Array.from({ length: 7 }, (_,i) => (
            <g key={i} transform={`translate(0 ${-18-i*10})`}>
                <rect x="1" width="136" height="10" rx="2" fill={`url(#${id}-pipe)`} />
                <ellipse cx="2" cy="5" rx="2" ry="4" stroke="#a5bac8" fill="#243442" />
            </g>
        ))}
        {[18,111].map(x => <g key={x} transform={`translate(${x} -79)`}>
            <rect width="9" height="79" rx="1" fill="#075483" stroke="#64bae5" />
            <rect y="41" width="9" height="9" rx="1" fill="#a8bac0" />
        </g>)}
    </g>
);

const Flatbed = ({ id }: { id: string }) => <g className="cy-freight-truck" data-motion-object="truck">
    <rect x="405" y="330" width="423" height="48" fill="#111e30" />
    <rect x="396" y="318" width="315" height="18" fill="#7f98aa" stroke="#d7e9ee" strokeWidth="2" />
    <path d="M400 327H704" stroke="#ffd980" strokeWidth="7" strokeDasharray="20 13" />
    <g transform="translate(569 318)"><Pipes id={id} /></g>
    <path d="M564 385v-40h91l12 40Z" fill="#526778" stroke="#b5cbd6" strokeWidth="2" />
    <path d="M582 345v40m56 0v-40" stroke="#2b4258" strokeWidth="6" />
    <path d="M708 363V207q0-11 12-11h75q18 0 25 20l24 57v96h-15q-32-47-73 0Z" fill={`url(#${id}-cab)`} stroke="#79b9ec" strokeWidth="2" />
    <path d="M744 215h50q9 0 14 15l17 46h-81Z" fill="#172a40" stroke="#90baea" strokeWidth="3" />
    <path d="M748 219h49l-39 53h-10Zm26 53 27-40 3 7-23 33Z" fill="#86c0ea" opacity=".35" />
    <path d="M741 205v128h82v-53M709 307h134" stroke="#0b4778" strokeWidth="2" />
    <rect x="748" y="284" width="21" height="6" rx="2" fill="#081e35" />
    <path d="M419 371v-22h117l18 31m186 8q4-46 54-46 49 0 50 44" stroke="#253449" strokeWidth="13" />
    <path d="M822 246h17v31" stroke="#101f32" strokeWidth="7" />
    <rect x="832" y="337" width="16" height="20" rx="4" fill="#e6fbff" />
    <path className="cy-truck-beam" d="M848 337l105-25v94l-105-49Z" fill={`url(#${id}-beam)`} />
    <path d="M709 312h134M728 312l-12 12m40-12-12 12" stroke="#87dcff" strokeWidth="3" />
    <path d="M399 350h14" stroke="#f67951" strokeWidth="9" />
    {[452,527,794].map(x => <Wheel key={x} x={x} />)}
</g>;

const Forklift = ({ id }: { id: string }) => <g className="cy-freight-lift" data-motion-object="forklift">
    <rect x="181" y="355" width="108" height="42" rx="7" fill="#182536" />
    <path d="M89 334l21-95h96l26 113" stroke="#16212e" strokeWidth="11" />
    <path d="M119 243h82l24 106h-130Z" fill="#5391ac" opacity=".18" />
    <rect x="110" y="232" width="116" height="10" rx="2" fill="#ffc456" />
    <rect x="115" y="222" width="15" height="10" rx="3" fill="#ffad42" />
    <circle className="cy-lift-beacon" cx="122" cy="223" r="14" fill="#ffb736" />
    <path d="M125 330v-26m0 40h51" stroke="#1b2632" strokeWidth="21" strokeLinecap="round" />
    <path d="M153 310v32l30 2 14 28" stroke="#182f45" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M154 290v37" stroke="#ffb62a" strokeWidth="29" strokeLinecap="round" />
    <path d="M145 282v48M159 282v48" stroke="#fef5bd" strokeWidth="3" />
    <path d="M196 342l11-28m-8-5 19 9" stroke="#152737" strokeWidth="6" strokeLinecap="round" />
    <path d="M155 296l19 21 27-6" stroke="#184772" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="201" cy="311" r="6" fill="#f3ce9a" />
    <circle cx="155" cy="270" r="14" fill="#deb58e" />
    <path d="M140 270a15 15 0 0 1 30 0h6v4h-38Z" fill="#ffde72" />
    <path d="M67 383v-43q0-15 15-15h43l28 26h66v46H82Z" fill={`url(#${id}-lift)`} stroke="#ffcd6a" strokeWidth="2" />
    <path d="M78 344h32m-32 6h32m-32 6h32" stroke="#6d4a24" strokeWidth="3" />
    <path d="M77 396q5-37 40-37t35 37m34 0q6-37 38-37t35 37" stroke="#182736" strokeWidth="10" />
    <rect x="249" y="168" width="18" height="229" rx="2" fill="#263748" stroke="#617584" strokeWidth="3" />
    <path d="M257 175v213" stroke="#b0c5d0" strokeWidth="4" />
    <g className="cy-freight-forks">
        <path d="M271 311v89h123" stroke="#8c9fab" strokeWidth="9" strokeLinejoin="round" />
        <rect x="248" y="308" width="24" height="52" fill="#334a60" stroke="#7591a1" />
    </g>
    <Wheel x={115} lift /><Wheel x={220} lift />
</g>;

export default function BusinessFreight({ id, returning }: { id: string; returning: boolean }) {
    return <g className={`cy-freight${returning ? ' is-returning' : ''}`}>
        <defs>
            <linearGradient id={id+'-pipe'} x2="0" y2="1">
                <stop stopColor="#8da9b8" /><stop offset=".23" stopColor="#f6fcff" />
                <stop offset=".55" stopColor="#879cae" /><stop offset="1" stopColor="#34485d" />
            </linearGradient>
            <linearGradient id={id+'-cab'} x2=".6" y2="1">
                <stop stopColor="#58b8eb" /><stop offset=".54" stopColor="#217ecc" /><stop offset="1" stopColor="#154175" />
            </linearGradient>
            <linearGradient id={id+'-lift'} x2="0" y2="1"><stop stopColor="#ffd561" /><stop offset="1" stopColor="#cf751b" /></linearGradient>
            <linearGradient id={id+'-beam'}><stop stopColor="#fffacc" /><stop offset="1" stopColor="#a7e8ff" stopOpacity="0" /></linearGradient>
        </defs>
        <path d="M0 390H960V501H0Z" fill="#0c2032" />
        <path d="M0 431h960" stroke="#7899ad" strokeWidth="3" />
        <path d="M0 469h960" stroke="#e1bf7d" strokeDasharray="46 28" strokeWidth="5" opacity=".55" />
        <text x="54" y="81" fill="#eef8ff" fontWeight="750" fontSize="31">{returning ? '반납 자재 검수' : '자재 상차와 출고'}</text>
        <text x="56" y="119" fill="#bbd8e8" fontSize="20">{returning ? '차량 도착  →  하역  →  부재 점검' : '지게차 진입  →  상차  →  차량 출발'}</text>
        <path d="M273 430v-31h116v31M273 399h116" stroke="#556c7c" strokeWidth="8" />
        <path d="M273 399h116" stroke="#f7c358" strokeWidth="6" strokeDasharray="13 8" />
        <Flatbed id={id} />
        <Forklift id={id} />
        <g transform="translate(279 395)"><g className="cy-freight-bundle"><g transform="scale(.82 1)"><Pipes id={id} /></g></g></g>
        <g className="cy-freight-complete" transform="translate(668 64)">
            <rect width="232" height="52" rx="26" fill="#113e41" stroke="#72dabc" />
            <path d="m19 26 8 8 16-17" stroke="#8bffcc" strokeWidth="4" />
            <text x="58" y="34" fontSize="21" fill="#c2ffe9" fontWeight="650">{returning ? '검수대 인계 완료' : '현장으로 출발'}</text>
        </g>
    </g>;
}
