import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsUp, Hand, Pause, Play, Rotate3d, ScanFace, X } from 'lucide-react';
import { identityPath, type LeaderAction } from './leaderStyle';
import type { Gallery, LeaderEntry } from './useLeaderGallery';
import LeaderPortrait from './LeaderPortrait';
import './LeaderStage.css';

export function PhotoControls({ gallery }: { gallery: Gallery }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const { candidates, busy, saving, results, message, generate, clear, save } = gallery;
    const available = candidates.filter(team => identityPath(team));
    const count = available.filter(team => picked.has(team.id)).length;
    if (!candidates.length) return null;
    return <>
        <button type="button" className="cy-org-button cy-org-photo-btn" onClick={() => dialog.current?.showModal()}>
            <ScanFace size={16} />{busy ? message : '팀장 사진 반영'}
        </button>
        <dialog ref={dialog} className="cy-org-photo-dialog" aria-labelledby="cy-photo-title">
            <header><h2 id="cy-photo-title">팀장 사진으로 캐릭터 만들기</h2>
                <button type="button" onClick={() => dialog.current?.close()} aria-label="사진 선택 닫기"><X size={20} /></button>
            </header>
            <p>신분증 사진을 캐릭터 제작에 사용하는 데 동의한 팀장만 선택해 주세요. 작업자 ID와 소속이 확인된 팀장만 표시됩니다.</p>
            <p>사진은 이 기기에서만 분석합니다. 미리보기에서 ‘저장’을 누르면 캐릭터 디자인만 네트워크에 공유됩니다.</p>
            {!!available.length && <label><input type="checkbox" checked={count === available.length} disabled={busy}
                onChange={e => setPicked(new Set(e.target.checked ? available.map(team => team.id) : []))} />전체 선택 ({available.length}명)</label>}
            <div className="cy-org-photo-list">
                {candidates.map(team => {
                    const result = results.get(team.id);
                    const entry = gallery.byTeam.get(team.id)!;
                    return <div key={team.id} className="cy-photo-row">
                        <label><input type="checkbox" checked={picked.has(team.id)} disabled={busy || !identityPath(team)}
                            onChange={() => setPicked(prev => {
                                const next = new Set(prev);
                                if (next.has(team.id)) next.delete(team.id);
                                else next.add(team.id);
                                return next;
                            })} />
                        <LeaderPortrait color={entry.color} style={entry.style} />
                        <span>{team.leaderLabel} · {team.name}
                            {(result || entry.saved) && <small>{typeof result === 'string' ? result : entry.preview ? '미리보기' : '저장됨'}</small>}
                        </span></label>
                        {(entry.preview || entry.saved) && <button type="button" className={'cy-org-button' + (entry.preview ? ' is-primary' : '')}
                            aria-label={team.name + (entry.preview ? ' 캐릭터 저장' : ' 저장 해제')} disabled={busy}
                            onClick={() => {
                                if (entry.preview || window.confirm(team.name + '의 저장된 캐릭터를 해제하고 기본 모습으로 돌아갈까요?')) void save(entry);
                            }}>{entry.preview ? '저장' : '해제'}</button>}
                    </div>;
                })}
            </div>
            <p aria-live="polite">{message}</p>
            <footer>
                <button type="button" className="cy-org-button" onClick={clear} disabled={saving || (!busy && !results.size)}>{busy && !saving ? '중단 및 초기화' : '미리보기 지우기'}</button>
                <button type="button" className="cy-org-button is-primary" onClick={() => void generate(picked)} disabled={busy || !count}>{busy && !saving ? '만드는 중…' : count + '명 만들기'}</button>
            </footer>
        </dialog>
    </>;
}

const actions = [
    { id: 'wave', title: '인사', icon: Hand },
    { id: 'cheer', title: '응원', icon: ChevronsUp },
    { id: 'turn', title: '회전', icon: Rotate3d },
] as const;

export function LeaderStage({ entries, focus, onFocus, open }: {
    entries: LeaderEntry[];
    focus: string;
    onFocus: (teamId: string) => void;
    open: (team: LeaderEntry['team'], button: HTMLButtonElement) => void;
}) {
    const [action, setAction] = useState<{ name: LeaderAction; revision: number }>({ name: 'wave', revision: 0 });
    const [paused, setPaused] = useState(false);
    const [tour, setTour] = useState(false);
    const [staticOnly, setStaticOnly] = useState(false);
    const screenRef = useRef<HTMLDivElement>(null);
    const index = Math.max(0, entries.findIndex(entry => entry.team.id === focus));
    const entry = entries[index];
    useEffect(() => {
        if (!tour || entries.length < 2 || paused) return;
        const timer = window.setInterval(() => {
            const bounds = screenRef.current?.getBoundingClientRect();
            if (!bounds || bounds.bottom < 0 || bounds.top > window.innerHeight || document.hidden || document.querySelector('dialog[open]')) return;
            const next = (index + 1) % entries.length;
            setAction(prev => ({ name: actions[next % actions.length].id, revision: prev.revision + 1 }));
            onFocus(entries[next].team.id);
        }, 4500);
        return () => window.clearInterval(timer);
    }, [tour, index, entries, onFocus, paused]);
    if (!entry) return null;
    const { team, style, color, preview, saved } = entry;
    const step = (delta: number) => {
        setTour(false);
        onFocus(entries[(index + delta + entries.length) % entries.length].team.id);
    };
    return <section className="cy-leader-stage" aria-label="팀장 캐릭터" style={{ '--leader-color': color } as React.CSSProperties}>
        <div className="cy-leader-screen" ref={screenRef}>
            <div className="cy-leader-orbit" aria-hidden="true" />
            <LeaderPortrait key={team.id} action={action} paused={paused} color={color} style={style} onStatic={setStaticOnly} />
            <span className="cy-leader-counter">{String(index + 1).padStart(2, '0')} <i /> {String(entries.length).padStart(2, '0')}</span>
            {entries.length > 1 && <>
                <button type="button" className="cy-leader-tour" aria-pressed={tour} onClick={() => { setTour(value => !value); setPaused(false); }}>
                    {tour ? '소개 정지' : '자동 소개'}
                </button>
                <button type="button" className="cy-leader-prev" aria-label="이전 팀장" onClick={() => step(-1)}><ChevronLeft size={20} /></button>
                <button type="button" className="cy-leader-next" aria-label="다음 팀장" onClick={() => step(1)}><ChevronRight size={20} /></button>
            </>}
        </div>
        <button type="button" className="cy-leader-name" onClick={e => { setTour(false); open(team, e.currentTarget); }} aria-label={team.name + ' 구성원 보기'}>
            <span aria-live="polite"><strong>{team.leaderLabel}</strong> <span>{team.name} · 팀장</span></span>
            <small>{preview ? '미리보기' : saved ? '저장된 캐릭터' : '기본 캐릭터'}</small>
        </button>
        {!staticOnly && <div className="cy-leader-controls" role="group" aria-label="캐릭터 동작">
            {actions.map(({ id, title, icon: Icon }) => <button type="button" key={id} aria-pressed={!paused && action.name === id}
                onClick={() => { setTour(false); setPaused(false); setAction(prev => ({ name: id, revision: prev.revision + 1 })); }}>
                <Icon size={14} />{title}
            </button>)}
            <button type="button" aria-label={paused ? '캐릭터 재생' : '캐릭터 정지'} onClick={() => { setTour(false); setPaused(value => !value); }}>
                {paused ? <Play size={14} /> : <Pause size={14} />}
            </button>
        </div>}
    </section>;
}
