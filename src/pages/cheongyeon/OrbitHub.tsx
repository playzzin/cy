import React, { memo, useId } from 'react';

// An isometric symbol for the company, independent of site and personnel data.
function Tower({ id, x, y, floors, size }: { id: string; x: number; y: number; floors: number; size: number }) {
    const h = floors * 7;
    return <g transform={'translate(' + x + ' ' + y + ') scale(' + size + ')'} strokeWidth=".85" strokeLinejoin="round">
        <path d={`M-17 -8v-${h}l17 8v${h}Z`} fill={'url(#' + id + 'a)'} stroke="#67edee" />
        <path d={`M17 -8v-${h}l-17 8v${h}Z`} fill={'url(#' + id + 'b)'} stroke="#3dacc5" />
        {Array.from({ length: floors }, (_, i) => <g key={i} transform={'translate(0 ' + (-3 - i * 7) + ')'}>
            <path d="M-16 -7.5 0 0 16 -7.5" stroke="#aaffff" strokeOpacity=".66" fill="none" />
            <path d="M-13 -8.4 -4 -4.2M3 -3.6 14 -8.9" strokeWidth="2.1"
                stroke={i % 4 === 1 ? '#ffe3a4' : '#56e4ef'} strokeDasharray="2 2" opacity=".86"/>
        </g>)}
        <g transform={'translate(0 ' + -h + ')'}>
            <path d="M-17 -8 0 -16 17 -8 0 0Z" fill="#81f8e9" stroke="#ccfff3" />
            <path d="M-11 -8 0 -13 11 -8 0 -3Z" fill="#24768e" />
            {floors > 6 && <>
                <path d="M0 -8V-26" stroke="#9be5f4" />
                <circle cy="-26" r="2" fill="#ffcf72" />
                <circle className="orbit-beacon" cy="-26" r="5" fill="none" stroke="#ffcf72" />
            </>}
        </g>
    </g>;
}

export default memo(function OrbitHub({ name }: { name: string }) {
    const id = 'oh' + useId().replace(/[^a-z0-9]/gi, '');
    return <>
        <svg className="orbit-rails" aria-hidden="true" viewBox="0 0 1200 460" preserveAspectRatio="none" fill="none">
            <ellipse cx="600" cy="199" rx="530" ry="152" stroke="#467992" strokeDasharray="2 7" opacity=".6" />
            <ellipse cx="600" cy="199" rx="487" ry="143" stroke="#317383" />
            <ellipse cx="600" cy="199" rx="487" ry="143" className="orbit-signal" pathLength={1000} stroke="currentColor" strokeWidth="2" strokeDasharray="55 445" />
            <ellipse cx="600" cy="199" rx="451" ry="125" stroke="#3b687c" strokeDasharray="6 5" opacity=".66" />
            <ellipse cx="600" cy="199" rx="324" ry="98" stroke="#29667d" opacity=".7" />
            <ellipse cx="600" cy="199" rx="324" ry="98" className="orbit-signal" pathLength={1000} stroke="#ffd894" strokeWidth="3" strokeDasharray="4 246" />
            <path d="M80 199H1120M600 88V400" stroke="#6dbad6" strokeOpacity=".24" strokeDasharray="3 8" />
        </svg>
        <div className="orbit-hub">
            <svg aria-hidden="true" viewBox="0 0 186 134" fill="none">
                <defs>
                    <linearGradient id={id + 'a'} x2="0" y2="1">
                        <stop stopColor="#3194aa" /><stop offset="1" stopColor="#12506a" />
                    </linearGradient>
                    <linearGradient id={id + 'b'} x2="0" y2="1">
                        <stop stopColor="#135887" /><stop offset="1" stopColor="#082642" />
                    </linearGradient>
                </defs>
                <ellipse cx="93" cy="104" rx="83" ry="26" stroke="currentColor" opacity=".23" />
                <ellipse cx="93" cy="104" rx="72" ry="22" stroke="currentColor" strokeDasharray="4 4" opacity=".75" />
                <path d="M36 101 93 77 150 101V107L93 129 36 107Z" fill="#103449" stroke="#39a7bf" />
                <path d="M36 101 93 77 150 101 93 122Z" fill="#154756" stroke="#57f2d1" />
                <Tower id={id} x={89} y={102} floors={10} size={1.04} />
                <Tower id={id} x={66} y={107} floors={5} size={.8} />
                <Tower id={id} x={116} y={107} floors={7} size={.83} />
                <Tower id={id} x={95} y={117} floors={4} size={.68} />
            </svg>
            <strong>{name}</strong>
        </div>
    </>;
});
