import React from 'react';

// Decorative lettering for the public greeting. The strokes are drawn for this
// wordmark only, with no link to ERP document signatures or seals.
const strokes:[string,number][]=[
    ['M56 58 C43 47 22 63 19 83 C16 102 34 102 48 86 C61 71 61 53 48 54 C40 54 30 59 25 67',3.65],
    ['M81 34 Q89 31 85 44 L66 117 Q64 124 71 117',4.25],
    ['M94 61 Q97 66 108 62 L139 52 Q141 52 138 58 C131 70 111 91 90 103',3.95],
    ['M118 79 Q123 80 137 99',3.35],
    ['M156 46 Q161 47 158 55 L144 106',3.8],
    ['M152 75 L173 69',3.65],
    ['M183 33 Q187 35 183 49 L164 121',4.25],
    ['M224 43 C205 43 190 57 197 67 C205 78 237 64 238 51 Q236 38 216 44',3.8],
    ['M182 86 Q185 90 202 86 Q234 78 259 77',3.85],
    ['M224 83 Q224 88 216 102',4.1],
    ['M191 111 Q196 114 207 111 Q224 107 240 106 Q244 106 239 113 L226 133',4],
    ['M46 139 C100 129 147 129 179 132 C202 135 256 145 281 124',1.8],
];

export function GreetingSignature() {
    const key=React.useId().replace(/:/g,'');
    const lacquer=key+'-lacquer', gold=key+'-gold';
    return <svg className="cy-ink-name" aria-hidden="true" viewBox="0 0 351 158" fill="none">
        <defs>
            <linearGradient id={gold}>
                <stop stopColor="#775024" /><stop offset=".22" stopColor="#e5b663" />
                <stop offset=".45" stopColor="#fff3bc" /><stop offset=".65" stopColor="#d6973b" />
                <stop offset=".83" stopColor="#ffe19c" /><stop offset="1" stopColor="#8a5520" />
            </linearGradient>
            <linearGradient id={lacquer}>
                <stop stopColor="#051524" /><stop offset=".28" stopColor="#154562" />
                <stop offset=".39" stopColor="#608396" /><stop offset=".54" stopColor="#183d54" />
                <stop offset=".87" stopColor="#041829" /><stop offset="1" stopColor="#0d3146" />
            </linearGradient>
        </defs>
        <g data-strokes="" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            {strokes.map(([d,width],i)=><path pathLength="1" key={i} d={d} strokeWidth={width} />)}
        </g>
        <g data-pen="" opacity="0">
            <g transform="rotate(38)" stroke="#091d30" strokeWidth=".7">
                <path d="M-9-36 Q-11-84-8-107 Q0-116 8-107 Q11-84 9-36Z" fill={'url(#'+lacquer+')'}/>
                <path d="M-9-97H9V-94H-9ZM-10-48H10V-43H-10Z" fill={'url(#'+gold+')'}/>
                <path d="M-10-43H10L8-28H-8Z" fill={'url(#'+lacquer+')'}/>
                <path d="M-9-31H9V-27H-9Z M-7-27H7L9-18Q4-13 0 0Q-4-13-9-18Z" fill={'url(#'+gold+')'}/>
                <path d="M-5-24H5L6-19L0-9L-6-19Z M0-14V0" />
                <circle cy="-16" r="1.5" fill="#182432"/>
            </g>
        </g>
    </svg>;
}
