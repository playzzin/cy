import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, CircleAlert, FlipHorizontal2, MapPin, Users } from 'lucide-react';
import { text, teamStatus, type OrganizationCompany, type OrganizationTeam } from './organizationModel';
import OrbitHub from './OrbitHub';
import './TeamOrbit.css';

export function organizationTeamColor(team: OrganizationTeam) {
    const color = text(team.source.color);
    return /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color) ? color : '#79dfcc';
}

type Props = {
    company: OrganizationCompany;
    teams: OrganizationTeam[];
    focusedId?: string;
    onFocus: (id: string) => void;
    onOpen: (team: OrganizationTeam, button: HTMLButtonElement) => void;
    siteError: boolean;
};

const labelIndex = (i: number) => String(i + 1).padStart(2, '0');

// Use the shortest arc across the seam between the last and first teams.
function position(index: number, current: number, count: number) {
    const offset = (index - current + count) % count;
    return offset > count / 2 ? offset - count : offset;
}

export default function TeamOrbit({ company, teams, focusedId, onFocus, onOpen, siteError }: Props) {
    const current = Math.max(0, teams.findIndex(team => team.id === focusedId));
    const active = teams[current];
    const count = teams.length;
    const [flipped, flip] = useState(false);
    const touchStart = useRef<{ x: number; y: number } | null>(null);
    const focusCard = useRef(false);
    const cardButton = useRef<HTMLButtonElement>(null);
    const stage = useRef<HTMLDivElement>(null);
    const [inView, setInView] = useState(true);

    useEffect(() => {
        const node = stage.current;
        if (!node || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
        observer.observe(node);
        return () => observer.disconnect();
    }, []);
    useLayoutEffect(() => {
        flip(false);
        if (focusCard.current) cardButton.current?.focus({ preventScroll: true });
        focusCard.current = false;
    }, [active?.id]);

    if (!active) return null;
    const move = (index: number, keyboard = false) => {
        const next = teams[(index + count) % count];
        if (next === active) return;
        focusCard.current = keyboard;
        onFocus(next.id);
    };
    const onKey = (event: React.KeyboardEvent) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const steps: Record<string, number> = {
            ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: count - 1,
        };
        if (event.key === 'Escape') flip(false);
        if (steps[event.key] === undefined) return;
        event.preventDefault();
        move(steps[event.key], true);
    };
    const parent = company.teams.find(team => team.id === active.parentId);
    const sites = active.sites;
    const activeColor = organizationTeamColor(active);

    return <section className="org-orbit" aria-label="팀 오르빗" aria-roledescription="캐러셀"
        onKeyDown={onKey} style={{ '--orbit-focus': activeColor } as React.CSSProperties}>
        <div className="orbit-stage" ref={stage} data-running={inView}
            onTouchStart={event => {
                const point = event.touches[0];
                touchStart.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
            }}
            onTouchCancel={() => { touchStart.current = null; }}
            onTouchEnd={event => {
                const start = touchStart.current;
                touchStart.current = null;
                if (!start || !event.changedTouches.length) return;
                const end = event.changedTouches[0];
                const dx = end.clientX - start.x;
                if (Math.abs(dx) < 42 || Math.abs(dx) < 1.4 * Math.abs(end.clientY - start.y)) return;
                if (event.cancelable) event.preventDefault();
                move(current + (dx < 0 ? 1 : -1));
            }}>
            <OrbitHub name={company.name} />
            {teams.map((team, index) => {
                const slot = position(index, current, count);
                const depth = Math.abs(slot);
                if (depth > 3) return null;
                const center = depth === 0;
                const back = center && flipped;
                const accent = { '--dir': Math.sign(slot), '--team': organizationTeamColor(team) } as React.CSSProperties;
                return <div key={team.id} className="orbit-node" data-depth={depth} data-flipped={back} style={accent}>
                    <div className="orbit-card">
                        <div className="orbit-sides">
                            <div className="orbit-face" aria-hidden={back}>
                                <div className="orbit-meta">
                                    <span><i />{text(team.source.status) ? teamStatus(team.source.status) : team.parentId ? '하위 팀' : '회사 직속'}</span>
                                    {team.issues.length > 0 && <CircleAlert size={15} aria-label="확인 필요" />}
                                    <b>{labelIndex(index)}</b>
                                </div>
                                <div className="orbit-title">
                                    <span className="orbit-emblem" aria-hidden="true">{Array.from(team.name)[0]}</span>
                                    <div><strong>{team.name}</strong><span>{team.leaderLabel}</span></div>
                                </div>
                                <div className="orbit-totals">
                                    <span><Users />구성원 <b>{team.members.length.toLocaleString('ko-KR')}</b>명</span>
                                    <span><MapPin />현장 <b>{siteError ? '—' : team.sites.length.toLocaleString('ko-KR')}</b>{!siteError && '곳'}</span>
                                </div>
                            </div>
                            {center && <div className="orbit-face orbit-reverse" aria-hidden={!back}>
                                <div className="orbit-parent">{parent ? '상위 팀 · ' + parent.name : '회사 직속'}</div>
                                <strong>{team.name}</strong>
                                <p>담당 현장{!siteError && ' ' + sites.length + '곳'}</p>
                                {siteError ? <span>현장 정보 확인 불가</span> : sites.length ? <>
                                    {sites.slice(0, 2).map(site => <span key={site.key}><MapPin />{site.name}</span>)}
                                    {sites.length > 2 && <small>외 {sites.length - 2}곳</small>}
                                </> : <span>담당 현장 미등록</span>}
                            </div>}
                        </div>
                    </div>
                    <div className="orbit-actions">
                        <button type="button" ref={center ? cardButton : null} tabIndex={center ? 0 : -1}
                            className="orbit-turn" aria-label={team.name + (center ? ' 카드 뒤집기' : ' 중앙으로 이동')}
                            aria-pressed={center ? back : undefined}
                            onClick={() => center ? flip(value => !value) : move(index)}>
                            {center && <><FlipHorizontal2 />{back ? '앞면 보기' : '뒤집기'}</>}
                        </button>
                        {center && <button type="button" className="orbit-open" aria-label={team.name + ' 팀 상세 보기'}
                            onClick={event => onOpen(team, event.currentTarget)}>팀 상세 <ArrowUpRight /></button>}
                    </div>
                </div>;
            })}
            <div className="orbit-nav">
                <button type="button" aria-label="이전 팀" disabled={count < 2} onClick={() => move(current - 1)}><ChevronLeft /></button>
                <span aria-live="polite" aria-atomic="true"><span className="cy-org-sr">{active.name} </span>
                    <b>{labelIndex(current)}</b> / {String(count).padStart(2, '0')}</span>
                <button type="button" aria-label="다음 팀" disabled={count < 2} onClick={() => move(current + 1)}><ChevronRight /></button>
            </div>
        </div>
        {count > 1 && <div className="orbit-index" role="group" aria-label="팀 바로 선택">
            {teams.map((team, i) => <button type="button" key={team.id}
                aria-pressed={i === current} style={{ '--team': organizationTeamColor(team) } as React.CSSProperties}
                onClick={() => move(i)}><i />{team.name}</button>)}
        </div>}
    </section>;
}
