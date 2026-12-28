import React from 'react';
import { Check, HardHat, UsersRound } from 'lucide-react';
import korea from './flow/korea.json';

// Each scene uses the same 420 × 300 drawing board and inherits the selected brand's colour.
export function Construction() {
    return (
        <g stroke="currentColor" strokeWidth="1.4">
            <path d="M20 218 173 148 400 218 244 291Z M90 186 308 261 M177 269 330 197" opacity=".3" />
            <g className="cy-draw" strokeWidth="2">
                <path pathLength="1" d="M308 226V49L318 11 328 49V226ZM308 49 125 66V52L308 49 380 49V64L125 66M124 52 318 11 380 49M308 67 328 88 308 109 328 130 308 151 328 172 308 193 328 214" />
                <path pathLength="1" d="M147 52 161 65 175 52 189 65 203 52 217 65 231 52 245 65 259 52 273 65 287 52M180 66V91L172 102H188L180 91" />
                <path d="M348 66H378V81H348Z" fill="currentColor" />
            </g>
            {[0, 1, 2, 3].map(floor => (
                <g key={floor} transform={`translate(0 ${-floor * 33})`}>
                    <g className="cy-build" style={{ animationDelay: floor * 220 + 'ms' }}>
                        <path d="M75 191 192 231 289 188V219L192 263 75 223Z" fill="#103749" />
                        <path d="M75 191 192 231V263L75 223Z" fill="currentColor" fillOpacity=".15" />
                        {[0, 1, 2, 3].map(i => (
                            <path key={i} d={`M${75 + 29 * i} ${194 + i * 10}v29l29 -19v29M${192 + 24 * i} ${234 - i * 11}v29l24 -40v29`} opacity=".7" />
                        ))}
                        <path d="M75 191 171 150 289 188 192 231Z" fill="#316473" />
                        <path d="M75 191 171 150 289 188 192 231Z" fill="currentColor" fillOpacity=".45" />
                        <path d="M75 193 192 233 289 190" strokeWidth="3" />
                    </g>
                </g>
            ))}
        </g>
    );
}

export function Rental() {
    return (
        <g stroke="currentColor" strokeWidth="1.8">
            <path d="M30 243H390M58 254H320" opacity=".45" />
            <g className="cy-truck">
                <path d="M50 192H293V108H346L382 158V221H50Z" fill="#16374c" />
                <path d="M307 121H339L365 158H307Z" fill="currentColor" fillOpacity=".55" />
                <path d="M308 174H322M373 185H382M293 192V221M50 202H293" strokeWidth="4" />
                {[94, 146, 331].map(x => (
                    <g key={x} transform={`translate(${x} 220)`}>
                        <circle r="22" fill="#091e32" /><circle r="12" /><circle r="5" fill="currentColor" />
                    </g>
                ))}
                {[0, 1, 2, 3, 4, 5].map(row => (
                    <g transform={`translate(${row % 2 * 10} ${-row * 22})`} key={row}>
                        <g className="cy-build" style={{ animationDelay: row * 125 + 400 + 'ms' }}>
                            <rect x="62" y="169" width="197" height="22" rx="11" fill="#3a4250" />
                            <circle cx="248" cy="180" r="10" fill="#102337" />
                            <path d="M76 175H228" strokeWidth="3" opacity=".55" />
                        </g>
                    </g>
                ))}
                <path className="cy-draw" pathLength="1" d="M110 61V192M210 61V192" strokeWidth="7" />
            </g>
        </g>
    );
}

export function Network() {
    const points = [[-46, -188], [84, -192], [135, 80], [-55, 103], [-83, 273], [98, -39]];
    return (
        <g transform="translate(207 151) scale(.46)" stroke="currentColor">
            {korea.map.map(({ name, d }) => (
                <path d={d} key={name} fillRule="evenodd" fill="currentColor" fillOpacity=".16" strokeOpacity=".6" />
            ))}
            {points.map(([x, y], i) => (
                <g key={x}>
                    <path className="cy-draw" style={{ animationDelay: i * 140 + 'ms' }} pathLength="1"
                        d={`M-10 -54 Q${x} -60 ${x} ${y}`} strokeWidth="3" />
                    <circle cx={x} cy={y} r="8" fill="white" />
                    <circle className="cy-ping" style={{ animationDelay: i * 140 + 'ms' }} cx={x} cy={y} r="18" strokeWidth="3" />
                </g>
            ))}
            <circle cx="-10" cy="-54" r="16" fill="currentColor" />
            <circle cx="-10" cy="-54" r="7" fill="white" />
        </g>
    );
}

export function Staffing() {
    return (
        <g stroke="currentColor" strokeWidth="2">
            {[-1, 1].map(side => (
                <g key={side} transform={`translate(${210 + 100 * side} 151) rotate(${side * 12})`}>
                    <g className="cy-build" opacity=".65">
                        <rect x="-61" y="-76" width="122" height="152" rx="15" fill="#183449" />
                        <UsersRound x="-29" y="-44" size={58} strokeWidth={1.3} />
                        <path d="M-25 38H25M-16 50H16" />
                    </g>
                </g>
            ))}
            <g className="cy-build" style={{ animationDelay: '200ms' }}>
                <rect x="126" y="37" width="168" height="221" rx="19" fill="#10283e" />
                <path d="M192 57H228" strokeWidth="7" />
                <circle cx="210" cy="142" r="58" fill="currentColor" fillOpacity=".13" strokeOpacity=".35" />
                <HardHat x="173" y="103" size={74} strokeWidth={1.4} />
                <path d="M171 222H249M188 235H232" strokeWidth="4" />
                <g className="cy-build" style={{ animationDelay: '.9s' }}>
                    <circle cx="292" cy="229" r="30" fill="currentColor" />
                    <Check x="272" y="209" size={40} color="#10283e" strokeWidth={3} />
                </g>
            </g>
        </g>
    );
}

export function Platform() {
    return (
        <g stroke="currentColor" strokeWidth="2">
            <rect x="36" y="42" width="304" height="191" rx="13" fill="#122d48" />
            <path d="M36 72H340M96 72V233M166 233V256H210V233M131 257H244M53 92H78M53 109H73M53 126H74" />
            {[55, 68, 81].map(x => <circle key={x} cx={x} cy="57" r="3" fill="currentColor" />)}
            {[42, 66, 51, 94, 79, 113].map((height, i) => (
                <rect key={height} className="cy-grow" x={119 + i * 28} y={210 - height} width="17" height={height}
                    fill="currentColor" fillOpacity=".35" rx="4" style={{ animationDelay: i * 110 + 'ms' }} />
            ))}
            <path className="cy-draw" pathLength="1" d="M119 154 155 132 184 143 212 105 239 116 270 83" strokeWidth="4" />
            <g className="cy-build" style={{ animationDelay: '.5s' }}>
                <rect x="291" y="110" width="93" height="166" rx="14" fill="#16233f" strokeWidth="3" />
                <path d="M325 124H350M325 262H350" strokeWidth="4" />
                {[154, 190, 226].map((y, i) => (
                    <g key={y} className="cy-build" style={{ animationDelay: 800 + 210 * i + 'ms' }}>
                        <circle cx="315" cy={y} r="12" fill="currentColor" /><Check x="306" y={y - 9} size={18} color="#16233f" />
                        <path d={`M337 ${y - 4}h32M337 ${y + 4}h22`} />
                    </g>
                ))}
            </g>
        </g>
    );
}
