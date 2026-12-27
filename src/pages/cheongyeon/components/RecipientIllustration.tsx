import React from 'react';

function Contractor() {
    return <>
        <path d="M130 130V25L148 43V130M130 35L88 57M130 25L178 51M131 60L148 78L131 96L148 114M148 60L131 78L148 96L131 114" stroke="#af6b18" strokeWidth="3" fill="none" />
        <path d="M48 48H185V57H48L36 56Z" fill="#ffb943" />
        <path d="M57 49l9 7 9-7 9 7 9-7 9 7 9-7 9 7 9-7 9 7 9-7 9 7 9-7" stroke="#c87910" strokeWidth="2" fill="none" />
        <path d="M57 57v12c0 7 10 7 10 0" stroke="#1d3953" strokeWidth="2" fill="none" />
        <path d="M148 58h27v9h-27z" fill="#315374" />
        <path d="M29 139V87L63 73l34 13V54l22-9 29 11v80l-55 18Z" fill="#4779a7" />
        <path d="M29 139V87L63 73v79ZM97 136V54l22-9v87Z" fill="#214668" />
        <path d="M29 87L63 73l34 13-34 14Z M97 54L119 45l29 11-23 10Z" fill="#d8f0fc" />
        <path d="M63 100l34-14v53l-34 13Z" fill="#7ab6da" />
        {Array.from({ length: 4 }, (_, i) => <path key={i} transform={`translate(0 ${i * 11})`}
            d="M35 99l22 9m12 0 22-9m11-28 17 7 24-10" fill="none" stroke="#c1eaff" strokeWidth="4" />)}
        <path d="M107 126V99l15-6 41 15v26l-15 6Z" fill="#386182" />
        <path d="M107 99l15-6 41 15-15 6Z" fill="#f2f7fc" /><path d="M148 114l15-6v26l-15 6Z" fill="#193550" />
    </>;
}

function Supplier() {
    return <>
        <path d="M22 80l43-31 107 17v65l-101 16-49-18Z" fill="#396488" />
        <path d="M22 80l49 11v56l-49-18Z" fill="#7faccc" />
        <path d="M17 79l38-34 49 11-33 38Z" fill="#264763" />
        <path d="M55 45l82-14 41 33L71 94Z" fill="#5089b0" />
        {Array.from({ length: 7 }, (_, i) => <path key={i} d="M63 45l20 44" transform={`translate(${i * 12} ${i * -2.3})`} stroke="#82b4d1" strokeWidth="2" />)}
        <path d="M82 145v-39l40-10v42ZM133 104V94l29-8v11Z" fill="#143454" />
        <path d="M31 100l31 9m-31 4 31 9" stroke="#d1edff" strokeWidth="6" />
        {[0, 1, 2].map(row => <g key={row} transform={`translate(${row * 3} ${row * -9})`}>
            <path d="M93 155l77-17" stroke="#f2ac37" strokeWidth="10" strokeLinecap="round" />
            <circle cx="93" cy="155" r="5" fill="#a35613" stroke="#ffc659" strokeWidth="2" />
            <path d="M112 147l3 9m31-16 3 8" stroke="#855016" strokeWidth="3" />
        </g>)}
    </>;
}

function Worker() {
    return <>
        <path d="M42 149v-23q2-20 43-28h32q37 7 40 28v23q-57 30-115 0" fill="#173859" />
        <path d="M65 106l12-7 18 59-21-2ZM134 103l-12-4-18 59 21-2Z" fill="#feb339" />
        <path d="M74 111l11 43m41-43-11 43" stroke="white" strokeWidth="4" />
        <path d="M85 85v20l15 13 15-13V85Z" fill="#ce8350" />
        <path d="M72 56Q65 95 97 103Q126 103 128 56Z" fill="#ffc798" />
        <path d="M72 79L67 53h65l-5 24-6-14-27-3-14 3Z" fill="#263956" />
        <path d="M88 75v2m22-2v2m-16 11q6 5 12 0" fill="none" stroke="#423039" strokeWidth="3" strokeLinecap="round" />
        <path d="M62 52q3-33 38-33t38 33Z" fill="#ffbc39" />
        <path d="M94 49V18h12v31" fill="#ffe094" />
        <rect x="56" y="49" width="88" height="10" rx="5" fill="#ed9415" />
        <g transform="translate(129 96) rotate(9)">
            <rect width="35" height="56" rx="6" fill="#11253d" stroke="#678899" strokeWidth="2" />
            <rect x="4" y="5" width="27" height="45" rx="3" fill="#f8fcff" />
            <path d="M9 15h17M9 20h12" stroke="#7c9fbc" strokeWidth="2" />
            <text x="17" y="39" fill="#06755e" fontSize="13" fontWeight="800" textAnchor="middle">₩</text>
        </g>
    </>;
}

export default function RecipientIllustration({ recipient }: { recipient: '건설사' | '임대사' | '근로자' }) {
    return <svg viewBox="0 0 200 178" fill="none" aria-hidden="true">
        <circle cx="101" cy="87" r="81" fill="var(--ink)" opacity=".07" />
        <ellipse cx="100" cy="142" rx="84" ry="19" fill="#103957" opacity=".11" />
        {recipient === '건설사' ? <Contractor /> : recipient === '임대사' ? <Supplier /> : <Worker />}
        <g className="cy-target-check" transform="translate(158 48)">
            <circle r="21" fill="#008162" stroke="white" strokeWidth="4" />
            <path d="M-9 0l6 6L9-7" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
    </svg>;
}
