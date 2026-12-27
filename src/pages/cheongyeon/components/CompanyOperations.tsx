import React, { useEffect, useRef, useState } from 'react';
import { useInView, useReducedMotion } from 'framer-motion';
import {
    ArrowRight, Check, CheckCheck, FileCheck, FileSpreadsheet, FileText, FolderOpen, HardHat,
    MapPin, Monitor, Pause, Play, ReceiptText, Smartphone, Users, Wallet,
} from 'lucide-react';
import DispatchMap, { assignments } from './DispatchMap';
import './CompanyOperations.css';

// Demonstration values only. The public page never needs an ERP or chat session.
const forms = [
    {
        title: '사업계획서', icon: FileText, color: '#1b59cf', folder: '사업 계획',
        entry: '공정 계획', value: '5일 × 6명', result: '계획 공수', total: '30공수',
        rows: [['작업 구역', 'A동 3층'], ['작업 내용', '동바리 설치'], ['예정 기간', '5일']],
        copy: '공정별 작업 일수와 투입 인원으로 필요한 공수를 계산합니다.',
    },
    {
        title: '거래명세서', icon: FileSpreadsheet, color: '#067a61', folder: '자재 거래',
        entry: '자재 입고', value: '수직재 120개', result: '공급가액', total: '1,200,000원',
        rows: [['품목', '수직재 P-04'], ['수량', '120개'], ['단가', '10,000원']],
        copy: '현장에서 확인한 품목과 수량에 단가를 적용해 거래 내역을 정리합니다.',
    },
    {
        title: '급여명세서', icon: Wallet, color: '#6441b9', folder: '개인 급여',
        entry: '작업자 출역', value: '20공수', result: '지급액', total: '3,840,000원',
        rows: [['근무 기록', '20공수'], ['일급', '200,000원'], ['공제 합계', '160,000원']],
        copy: '작업자별 출역 기록을 모아 일급과 공제 내역을 반영합니다.',
    },
    {
        title: '세금계산서', icon: ReceiptText, color: '#b7561e', folder: '세무 증빙',
        entry: '거래 확인', value: '자재 납품 1건', result: '합계 금액', total: '1,320,000원',
        rows: [['공급 품목', '수직재 P-04'], ['공급가액', '1,200,000원'], ['세액', '120,000원']],
        copy: '거래명세서의 금액을 불러와 공급가액과 세액을 나란히 검토합니다.',
    },
    {
        title: '노임청구서', icon: FileCheck, color: '#126f94', folder: '노무비 청구',
        entry: '팀 작업일보', value: '6명 × 5일', result: '청구 금액', total: '6,000,000원',
        rows: [['작업 내용', '동바리 설치'], ['투입 공수', '30공수'], ['공수 단가', '200,000원']],
        copy: '팀별 작업일보와 약정 단가를 대조해 현장별 노임 청구 금액을 집계합니다.',
    },
];

const stages = [
    { title: '인력 요청', time: '05:40', status: '세 현장에서 오늘 필요한 인원을 공유합니다.' },
    { title: '배차 확정', time: '05:45', status: '팀별 탑승 인원과 차량을 대화방에서 확인합니다.' },
    { title: '현장 이동', time: '06:10', status: '세 차량이 각 현장으로 출발합니다.' },
    { title: '도착 확인', time: '06:50', status: '도착한 팀이 실제 투입 인원을 작업일보에 남깁니다.' },
];

function usePlayback(count: number, duration: number) {
    const ref = useRef<HTMLDivElement>(null);
    const inView = useInView(ref, { amount: 0.2 });
    const reduced = useReducedMotion();
    const [hidden, setHidden] = useState(document.hidden);
    const [paused, setPaused] = useState(false);
    const [manual, setManual] = useState(false);
    const [index, setIndex] = useState(0);
    const remaining = useRef(duration);
    const running = !paused && !hidden && !reduced && inView;

    useEffect(() => {
        const handleVisibility = () => setHidden(document.hidden);
        document.addEventListener('visibilitychange', handleVisibility);
        return () => document.removeEventListener('visibilitychange', handleVisibility);
    }, []);

    // A new scene gets a full interval. Pausing, scrolling away or switching tabs retains the remainder.
    useEffect(() => { remaining.current = duration; }, [index, manual, duration]);

    useEffect(() => {
        if (!running) return;
        const start = performance.now();
        const timer = window.setTimeout(() => setIndex(current => (current + 1) % count), remaining.current);
        return () => {
            window.clearTimeout(timer);
            remaining.current = Math.max(0, remaining.current - (performance.now() - start));
        };
    }, [index, running, count]);

    const select = (next: number) => {
        setManual(true);
        setIndex(next);
        setPaused(true);
    };

    const toggle = () => {
        setManual(false);
        setPaused(value => !value);
    };
    return { ref, index, paused, reduced, running, still: manual || reduced, select, toggle };
}

type Playback = ReturnType<typeof usePlayback>;

function Controls({ playback, title, items }: { playback: Playback; title: string; items: { title: string }[] }) {
    return <div className="cy-op-tabs" role="group" aria-label={title}>
        {items.map((item, index) => (
            <button key={item.title} type="button" aria-pressed={playback.index === index}
                onClick={() => playback.select(index)}>{item.title}</button>
        ))}
        {!playback.reduced && (
            <button type="button" aria-label={title + (playback.paused ? ' 재생' : ' 일시정지')}
                className="cy-op-play" onClick={playback.toggle}>
                {playback.paused ? <Play size={16} /> : <Pause size={16} />}
                <span>{playback.paused ? '재생' : '일시정지'}</span>
            </button>
        )}
    </div>;
}

function Paperwork() {
    const player = usePlayback(forms.length, 5000);
    const form = forms[player.index];
    return (
        <section className="cy-ops-section cy-ops-docs" id="cheongyeon-system" aria-labelledby="cy-ops-erp">
            <div className="cy-ops-inner">
                <div className="cy-op-heading">
                    <div>
                        <p className="cy-op-index">01 <i /> 청연 ERP</p>
                        <h2 id="cy-ops-erp">현장은 앱에서,<br />본사는 웹에서.</h2>
                    </div>
                    <p>청연 ERP는 청연이 시공 현장과 본사 업무를 하나로 연결하기 위해 처음 도입한 전사 관리 시스템입니다. 현장에서 한 번 입력한 기록으로 서류를 자동 정리하고, 공수와 단가부터 최종 지급액까지 투명하고 정확하게 관리합니다.</p>
                </div>
                <div ref={player.ref} className="cy-op-show" data-running={player.running} data-still={player.still}
                    style={{ '--ink': form.color, '--duration': '5s' } as React.CSSProperties}>
                    <Controls playback={player} title="서류 자동화" items={forms} />
                    <div className="cy-doc-studio">
                        <div className="cy-doc-mobile">
                            <div className="cy-doc-phone" role="group" aria-label="현장 앱 기록">
                                <div className="cy-device"><Smartphone /> 현장 앱</div>
                                <div className="cy-device-site"><HardHat /> A 현장</div>
                                <div key={form.title} className="cy-device-data"><span>{form.entry}</span><strong>{form.value}</strong></div>
                                <span className="cy-device-status"><Check size={15} /> 기록 완료</span>
                            </div>
                        </div>
                        <div className="cy-doc-transfer" aria-hidden="true">
                            <span /><i key={form.title}><form.icon /></i><ArrowRight />
                        </div>
                        <div className="cy-doc-workspace">
                            <div className="cy-doc-top"><Monitor size={16} /> 본사 웹 <span>청연 ERP</span></div>
                            <div className="cy-doc-files">
                                <div className="cy-folder-list" aria-hidden="true">
                                    <strong>현장별 문서</strong>
                                    {forms.map(item => <span key={item.folder} data-active={item === form}>
                                        <FolderOpen size={15} />{item.folder}
                                    </span>)}
                                </div>
                                <div className="cy-doc-page" role="group" aria-label="본사 웹 문서" key={form.title}>
                                    <div className="cy-doc-name"><form.icon size={22} />{form.title}<span>예시</span></div>
                                    <dl>
                                        {form.rows.map(([name, value]) => (
                                            <div key={name}><dt>{name}</dt><dd>{value}</dd></div>
                                        ))}
                                        <div><dt>{form.result}</dt><dd>{form.total}</dd></div>
                                    </dl>
                                    <div className="cy-doc-saved"><CheckCheck size={17} /> {form.folder} 폴더에 정리</div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="cy-op-caption">
                        <span>0{player.index + 1} / 05</span><p>{form.copy}</p>
                        <div className="cy-op-meter" key={form.title} />
                    </div>
                </div>
            </div>
        </section>
    );
}

function Dispatch() {
    const player = usePlayback(stages.length, 3400);
    const current = stages[player.index];
    const count = assignments.reduce((sum, team) => sum + team.people, 0);
    const messages = [
        ['현장 반장', assignments.map(team => team.site + ' ' + team.people + '명').join(' · ') + ' 필요합니다.'],
        ['배차 담당', '1호차부터 A, B, C 현장 순서로 배정했습니다.'],
        ['차량 팀장', '세 차량 모두 출발했습니다.'],
        ['배차 담당', '전원 도착 확인했습니다. 오늘도 안전 작업하세요!'],
    ];
    return (
        <section className="cy-ops-section cy-ops-dispatch" id="cheongyeon-business" aria-labelledby="cy-ops-routes">
            <div className="cy-ops-inner">
                <div className="cy-op-heading">
                    <div>
                        <p className="cy-op-index">02 <i /> 인력 배치</p>
                        <h2 id="cy-ops-routes">오늘의 인력 배치,<br />배차방에서 현장까지</h2>
                    </div>
                    <p>새벽 5시 40분, 카카오톡 배차방에 세 현장의 인력 요청이 도착합니다. 팀장들이 차량별 목적지와 탑승 인원을 확인합니다. 15명이 각 현장에 도착하면 그날의 작업일보에 투입 인원을 기록합니다.</p>
                </div>
                <div className="cy-op-show" ref={player.ref} data-running={player.running} data-still={player.still}
                    style={{ '--duration': '3.4s' } as React.CSSProperties}>
                    <Controls playback={player} title="인력 배치" items={stages} />
                    <div className="cy-dispatch-stage">
                        <div className="cy-dispatch-chat">
                            <div className="cy-chat-title"><Users size={17} /> 카카오톡 배차방<span>예시 대화</span></div>
                            <ol>
                                {messages.map(([who, text], i) => (
                                    <li key={who + i} hidden={i > player.index} data-current={i === player.index}>
                                        <span>{who} <time>{stages[i].time}</time></span>
                                        <p>{text}</p>
                                    </li>
                                ))}
                            </ol>
                        </div>
                        <div className="cy-dispatch-tracker">
                            <div className="cy-dispatch-title">
                                <span><MapPin size={16} /> 현장 배치도</span>
                                <strong>{current.time}</strong>
                            </div>
                            <DispatchMap stage={player.index} />
                            <ul className="cy-car-list" aria-label="차량별 탑승 인원" data-stage={player.index}>
                                {assignments.map((team, i) => (
                                    <li key={team.site} style={{ '--car': team.color } as React.CSSProperties}>
                                        <span>{i + 1}호차</span><strong>{team.site} · {team.people}명</strong>
                                        <div aria-hidden="true" className="cy-passengers">
                                            {Array.from({ length: team.people }, (_, seat) => (
                                                <svg key={seat} viewBox="0 0 12 17" fill="currentColor"
                                                    style={{ animationDelay: (i * 0.24 + seat * 0.16) + 's' }}>
                                                    <circle cx="6" cy="4" r="3.5" />
                                                    <path d="M1 16V12a5 4 0 0 1 10 0V16Z" />
                                                </svg>
                                            ))}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                    <div className="cy-op-caption">
                        <span>총 {count}명</span><p>{current.status}</p>
                        <div className="cy-op-meter" key={current.title} />
                    </div>
                </div>
            </div>
        </section>
    );
}

export default function CompanyOperations() {
    return <div className="cy-ops"><Paperwork /><Dispatch /></div>;
}
