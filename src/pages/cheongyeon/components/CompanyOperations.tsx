import React, { useEffect, useRef, useState } from 'react';
import { useInView, useReducedMotion } from 'framer-motion';
import {
    ArrowRight, Check, CheckCheck, MapPin, Monitor, Pause, Play, ScanLine, Users,
} from 'lucide-react';
import RecipientIllustration from './RecipientIllustration';
import DispatchMap, { assignments } from './DispatchMap';
import './CompanyOperations.css';

// Illustration data only. This page never initiates a request, payment or chat.
const forms = [
    {
        title: '사업계획서', color: '#1b59bf', to: '건설사', action: '착공 계획 제출', receipt: '공정 계획 접수',
        entry: '공정 계획', value: '5일 × 6명', result: '계획 공수', total: '30공수',
        rows: [['작업 구역', 'A동 3층'], ['공종', '동바리 설치'], ['투입 인원', '6명']],
        copy: '현장 앱에 입력한 일정과 인원으로 본사에서 사업계획서를 작성해 건설사에 제출합니다.',
    },
    {
        title: '견적의뢰서', color: '#126b87', to: '임대사', action: '임대 견적 의뢰', receipt: '견적 요청 접수',
        entry: '필요 자재', value: '수직재 120개', result: '임대 기간', total: '30일',
        rows: [['품목', '수직재 P-04'], ['요청 수량', '120개'], ['납품 장소', 'A 현장']],
        copy: '현장에서 필요한 자재와 사용 기간을 올리면 본사가 임대사에 견적을 요청합니다.',
    },
    {
        title: '거래명세서', color: '#067a61', to: '임대사', action: '입고 내역 회신', receipt: '수량 확인 완료',
        entry: '자재 입고', value: '수직재 120개', result: '공급가액', total: '1,200,000원',
        rows: [['품목', '수직재 P-04'], ['입고 수량', '120개'], ['임대 단가', '10,000원']],
        copy: '현장에서 종이 거래명세서를 촬영합니다. 본사는 입고 수량과 견적 단가를 대조해 임대사에 회신합니다.',
    },
    {
        title: '작업일보', color: '#215caf', to: '건설사', action: '작업 실적 보고', receipt: '당일 실적 접수',
        entry: '오늘 출역', value: '1팀 6명', result: '오늘 공수', total: '6공수',
        rows: [['작업 구역', 'A동 3층'], ['작업 내용', '동바리 설치'], ['출역 인원', '6명']],
        copy: '팀장이 앱으로 출역 인원과 작업 내용을 기록합니다. 본사는 일보를 확인해 건설사에 진행 상황을 알립니다.',
    },
    {
        title: '노임청구서', color: '#126f94', to: '건설사', action: '노무비 청구', receipt: '청구서 접수',
        entry: '팀 작업일보', value: '6명 × 5일', result: '청구 금액', total: '6,000,000원',
        rows: [['작업 내용', '동바리 설치'], ['누적 공수', '30공수'], ['공수 단가', '200,000원']],
        copy: '본사는 현장에서 보낸 5일간의 작업일보를 모아 약정 단가로 노무비를 계산하고 건설사에 청구합니다.',
    },
    {
        title: '세금계산서', color: '#a34c16', to: '건설사', action: '세금계산서 전달', receipt: '증빙 수신',
        entry: '기성 확인', value: '공사 1건', result: '합계 금액', total: '6,600,000원',
        rows: [['공급 내역', '동바리 설치'], ['공급가액', '6,000,000원'], ['세액', '600,000원']],
        copy: '현장의 작업 실적과 청구 내역을 대조합니다. 본사는 공급가액과 세액을 확인해 건설사에 세금계산서를 보냅니다.',
    },
    {
        title: '임대료정산서', color: '#09705f', to: '임대사', action: '임대료 지급', receipt: '임대료 입금 확인',
        entry: '자재 반납', value: '수직재 120개', result: '지급액', total: '1,320,000원',
        rows: [['사용 기간', '30일'], ['임대료', '1,200,000원'], ['부가세', '120,000원']],
        copy: '자재를 반납한 뒤 입고·반납 기록과 거래명세서를 맞춰 보고 임대사에 임대료를 지급합니다.',
    },
    {
        title: '급여명세서', color: '#6745aa', to: '근로자', action: '급여 지급', receipt: '명세서 도착',
        entry: '개인 월 출역', value: '20공수', result: '실지급액', total: '3,840,000원',
        rows: [['월 근무 기록', '20공수'], ['일급', '200,000원'], ['공제 합계', '160,000원']],
        copy: '본사는 월 출역 기록에 일급과 공제액을 반영해 급여를 지급합니다. 근로자는 앱에서 개인 명세서를 확인합니다.',
    },
] as const;

type Form = typeof forms[number];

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

function Paper({ form, miniature = false }: { form: Form; miniature?: boolean }) {
    return <div className={miniature ? 'cy-paper-mini' : 'cy-doc-page'} aria-hidden={miniature || undefined}
        role={miniature ? undefined : 'group'} aria-label={miniature ? undefined : '본사 웹 문서'}>
        <div className="cy-paper-meta"><b>청연이엔지</b><span>A 현장 · 예시</span></div>
        <div className="cy-doc-name">{form.title}</div>
        <dl>
            {form.rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
            <div><dt>{form.result}</dt><dd>{form.total}</dd></div>
        </dl>
        <div className="cy-paper-sign"><span>{form.to} 귀중</span><b>검토 완료</b></div>
    </div>;
}

function Transfer({ form, outbound = false }: { form: Form; outbound?: boolean }) {
    return <div className={outbound ? 'cy-doc-transfer cy-outbound' : 'cy-doc-transfer'} aria-hidden="true">
        <ArrowRight size={20} />
        <i><Paper form={form} miniature /></i>
    </div>;
}

function Paperwork() {
    const player = usePlayback(forms.length, 6000);
    const form = forms[player.index];
    return (
        <section className="cy-ops-section cy-ops-docs" id="cheongyeon-system" aria-labelledby="cy-ops-erp">
            <div className="cy-ops-inner">
                <div className="cy-op-heading">
                    <div>
                        <p className="cy-op-index">01 <i /> 청연 ERP</p>
                        <h2 id="cy-ops-erp">현장은 앱에서,<br />본사는 웹에서.</h2>
                    </div>
                    <p>현장에서는 종이 서류를 앱으로 찍고 출역 인원을 기록합니다. 본사는 웹에서 기록을 확인해 임대사에 견적을 의뢰하고 건설사에 노무비를 청구합니다. 근로자는 지급받은 급여의 계산 내역을 앱에서 확인합니다.</p>
                </div>
                <div ref={player.ref} className="cy-op-show" data-running={player.running} data-still={player.still}
                    style={{ '--ink': form.color, '--duration': '6s' } as React.CSSProperties}>
                    <Controls playback={player} title="서류 자동화" items={forms} />
                    <div className="cy-doc-studio" key={form.title}>
                        <div className="cy-doc-phone" role="group" aria-label="현장 앱 기록">
                            <div className="cy-device"><ScanLine size={17} />현장 앱</div>
                            <div className="cy-phone-scan" aria-hidden="true">
                                <Paper form={form} miniature />
                                <i />
                            </div>
                            <div className="cy-device-data"><span>{form.entry}</span><strong>{form.value}</strong></div>
                            <div className="cy-device-status"><Check size={15} />본사 전송</div>
                        </div>
                        <Transfer form={form} />
                        <div className="cy-doc-workspace">
                            <div className="cy-doc-top"><Monitor size={16} />본사 웹<span>청연 ERP</span></div>
                            <div className="cy-paper-stack"><Paper form={form} /></div>
                        </div>
                        <Transfer form={form} outbound />
                        <div className="cy-doc-recipient" role="group" aria-label="서류 전달 결과">
                            <div className="cy-doc-target"><RecipientIllustration recipient={form.to} /></div>
                            <div className="cy-target-copy">
                                <span>{form.to}</span>
                                <strong>{form.action}</strong>
                                <div className="cy-receipt"><CheckCheck size={18} />{form.receipt}</div>
                            </div>
                        </div>
                    </div>
                    <div className="cy-op-caption">
                        <span>{String(player.index + 1).padStart(2, '0')} / {String(forms.length).padStart(2, '0')}</span>
                        <p>{form.copy}</p>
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
