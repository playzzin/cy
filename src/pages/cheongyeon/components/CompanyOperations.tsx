import React, { useEffect, useRef, useState } from 'react';
import { useInView, useReducedMotion } from 'framer-motion';
import { MapPin, Pause, Play, Users } from 'lucide-react';
import DocumentWorkflow, { forms } from './DocumentWorkflow';
import DispatchMap, { assignments } from './DispatchMap';
import './CompanyOperations.css';

const stages = [
    { title: '인력 요청', time: '05:40', sender: '현장 반장', message: 'A 현장 6명, B 현장 5명, C 현장 4명 필요합니다.', status: '세 현장에서 15명을 요청해 청연 인원 10명 외에 5명이 더 필요합니다.' },
    { title: '협력사 지원', time: '05:43', sender: '협력사 배차방', message: '1팀에 2명, 2팀에 2명, 3팀에 1명 지원합니다.', status: '두 협력사가 각각 2명과 3명을 지원해 청연 인원과 함께 세 팀을 꾸립니다.' },
    { title: '배차 확정', time: '05:50', sender: '배차 담당', message: '1팀부터 3팀까지 한 대씩 배정했습니다.', status: '팀장이 집결지에서 지원 인원과 탑승 차량을 확인합니다.' },
    { title: '현장 이동', time: '06:10', sender: '차량 팀장', message: '세 차량 모두 출발했습니다.', status: '1팀은 A 현장, 2팀은 B 현장, 3팀은 C 현장으로 이동합니다.' },
    { title: '출역 확인', time: '06:50', sender: '현장 반장', message: '전원 도착했습니다. 출역 15명 기록했습니다.', status: '각 현장에서 도착한 인원을 확인하고 협력사 지원 인원까지 작업일보에 기록합니다.' },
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
    const [replay, setReplay] = useState(0);
    const visible = !hidden && !reduced && inView;
    const running = !paused && visible;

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
        setReplay(value => value + 1);
        setManual(true);
        setIndex(next);
        setPaused(true);
    };

    const toggle = () => {
        setManual(false);
        setPaused(value => !value);
    };
    return { ref, index, paused, reduced, running, manual, replay, visible, still: manual || reduced, select, toggle };
}

type Playback = ReturnType<typeof usePlayback>;

function Controls({ playback, title, items }: { playback: Playback; title: string; items: readonly { title: string }[] }) {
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
    const player = usePlayback(forms.length, 6000);
    const form = forms[player.index];
    // Selecting a tab plays its sequence once and holds the receipt until autoplay resumes.
    const scene = [form.title, player.manual, player.replay].join('-');
    return (
        <section className="cy-ops-section cy-ops-docs" id="cheongyeon-system" aria-labelledby="cy-ops-erp">
            <div className="cy-ops-inner">
                <div className="cy-op-heading">
                    <div>
                        <p className="cy-op-index">01 <i /> 청연 ERP</p>
                        <h2 id="cy-ops-erp">현장은 앱에서,<br />본사는 웹에서.</h2>
                    </div>
                    <p>현장 앱에 찍어 올린 서류와 출역 기록을 본사 웹에서 모아 수량과 공수를 계산합니다. 임대사에는 견적의뢰서, 건설사에는 노임청구서, 근로자에게는 급여명세서를 보냅니다.</p>
                </div>
                <div ref={player.ref} className="cy-op-show" data-running={player.manual ? player.visible : player.running}
                    data-still={player.reduced}
                    style={{ '--ink': form.color, '--duration': '6s' } as React.CSSProperties}>
                    <Controls playback={player} title="서류 자동화" items={forms} />
                    <DocumentWorkflow key={scene} form={form} />
                    <div className="cy-op-caption">
                        <span>{String(player.index + 1).padStart(2, '0')} / {String(forms.length).padStart(2, '0')}</span>
                        <p>{form.copy}</p>
                        <div className="cy-op-meter" key={scene} />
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
    return (
        <section className="cy-ops-section cy-ops-dispatch" id="cheongyeon-business" aria-labelledby="cy-ops-routes">
            <div className="cy-ops-inner">
                <div className="cy-op-heading">
                    <div>
                        <p className="cy-op-index">02 <i /> 인력 배치</p>
                        <h2 id="cy-ops-routes">협력사 지원부터<br />세 현장 출역까지</h2>
                    </div>
                    <p>새벽 5시 40분, 세 현장에서 15명을 요청합니다. 청연 10명에 협력사 두 곳에서 지원한 5명이 합류합니다. 카카오톡 배차방에서 팀별 차량과 목적지를 확인하고, 현장에 도착하면 앱에 출역을 기록합니다.</p>
                </div>
                <div className="cy-op-show" ref={player.ref} data-running={player.running} data-still={player.still}
                    style={{ '--duration': '3.4s' } as React.CSSProperties}>
                    <Controls playback={player} title="인력 배치" items={stages} />
                    <div className="cy-dispatch-stage">
                        <div className="cy-dispatch-chat">
                            <div className="cy-chat-title"><Users size={17} /> 카카오톡 배차방<span>예시 대화</span></div>
                            <ol>
                                {stages.map(({ sender, message, time }, i) => (
                                    <li key={time} hidden={i > player.index} data-current={i === player.index}>
                                        <span>{sender} <time>{time}</time></span>
                                        <p>{message}</p>
                                    </li>
                                ))}
                            </ol>
                        </div>
                        <div className="cy-dispatch-tracker">
                            <div className="cy-dispatch-title">
                                <span><MapPin size={16} /> {player.index < 2 ? '지원 인원 배치' : player.index === 4 ? '현장별 출역 확인' : '현장 배치도'}</span>
                                <strong>{current.time}</strong>
                            </div>
                            <DispatchMap stage={player.index} />
                            <ul className="cy-car-list" aria-label="차량별 탑승 인원" data-stage={player.index}>
                                {assignments.map((team, i) => (
                                    <li key={team.site} style={{ '--car': team.color } as React.CSSProperties}>
                                        <span>{i + 1}팀 · {i + 1}호차</span><strong>{team.site} · {team.people}명</strong>
                                        <div aria-hidden="true" className="cy-passengers">
                                            {Array.from({ length: team.people }, (_, seat) => (
                                                <svg key={seat} data-support={seat >= team.people - team.support} viewBox="0 0 12 17" fill="currentColor"
                                                    style={{ animationDelay: (i * 0.24 + seat * 0.16) + 's' }}>
                                                    <circle cx="6" cy="4" r="3.5" />
                                                    <path d="M1 16V12a5 4 0 0 1 10 0V16Z" />
                                                </svg>
                                            ))}
                                        </div>
                                        <small>청연 {team.people - team.support} · 지원 {team.support}</small>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                    <div className="cy-op-caption">
                        <span>{player.index === 4 ? '출역' : '총'} {count}명</span><p>{current.status}</p>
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
