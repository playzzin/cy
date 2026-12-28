import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowDownLeft,
    ArrowRight,
    ArrowUpRight,
    BarChart3,
    Building2,
    ChevronDown,
    CircleHelp,
    HardHat,
    MapPin,
    Maximize2,
    Minimize2,
    Pause,
    Play,
    Repeat2,
    Truck,
    RotateCcw,
    Users,
    X,
} from 'lucide-react';
import type { OrganizationCompany } from '../organizationModel';
import { FlowMode, HUB, SiteFilter, StreetLookup, areaLabel, collectFlows, createLookup, deliveryStops, inCapital, shortLabel, tourStops } from './flowModel';
import FlowAtlas from './FlowAtlas';
import { materials, routeColors, tripTime } from './MapDelivery';
import { useSceneClock } from '../useSceneClock';
import type { useFlowView } from './useFlowView';
import OutputView from './OutputView';
import type { DirectorySite } from './outputModel';
import { matchLabel } from './siteArea';
import './FlowView.css';
import './OutputView.css';

type Props = {
    published?: boolean;
    company: OrganizationCompany;
    teamId: string;
    onTeamChange: (id: string) => void;
    onOpenTeam: (button: HTMLButtonElement) => void;
    onReady?: () => void;
    revision: number;
    siteError: string;
    loading: boolean;
    refresh: () => void;
    mode: FlowMode;
    tour?: ReturnType<typeof useFlowView>;
    directory?: readonly DirectorySite[];
};
const fmt = (v: number) => v.toLocaleString('ko-KR');

// Establish the geography, follow two real routes, then pull back for the hand-off.
const sceneDuration = 10000;
const routeCues = [2200, 5200, 8200, sceneDuration];
const deliveryCues = [750, 3650, tripTime, tripTime + 750, tripTime + 3650, sceneDuration];

export default function FlowView({
    company,
    published,
    directory,
    teamId,
    onTeamChange,
    onOpenTeam,
    onReady,
    revision,
    siteError,
    loading,
    refresh,
    tour,
    mode,
}: Props) {
    const [includeEstimates, setEstimates] = useState(true);
    const output = mode === 'output';
    const [status, setStatus] = useState<SiteFilter>('all');
    const [selection, select] = useState('');
    const [paused, setPaused] = useState(() => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const [background, setBackground] = useState(document.hidden);
    const [replay, restart] = useState(0);
    const [material, setMaterial] = useState('auto');
    const [metro, zoom] = useState(false);
    const [large, expand] = useState(false);
    const [roadLookup, setRoadLookup] = useState<StreetLookup>();
    const [roadError, setRoadError] = useState(false);
    const board = useRef<HTMLDivElement>(null);
    const [scene, setScene] = useState<HTMLElement | null>(null);
    const [inView, setInView] = useState(true);
    const playing = !paused && !background && inView;
    const inspector = useRef<HTMLDivElement>(null);
    const team = company.teams.find((t) => t.id === teamId);
    const inbound = mode === 'workers';
    const summary = useMemo(
        () => collectFlows(company, team?.id || '', mode, status, roadLookup, includeEstimates),
        [company, team, mode, status, roadLookup, includeEstimates],
    );
    const canTour = !!tour && !output && !siteError && company.teams.some(t => t.sites.length > 0);
    const automatic = canTour && tour?.automatic;
    const setAutomatic = tour?.setAutomatic;
    const pinScene = () => setAutomatic?.(false);
    // Prepare the street index during the opening leg so the next map opens with resolved sites.
    const prepareSites = useMemo(
        () => automatic && inbound && !roadLookup && collectFlows(company, team?.id || '', 'sites', status).needsStreets,
        [automatic, inbound, roadLookup, company, team, status],
    );
    const needsIndex = output ? !roadLookup : summary.needsStreets || prepareSites;
    useEffect(() => {
        if (!needsIndex || roadError) return;
        let cancelled = false;
        import('./streets.json')
            .then((result) => {
                if (!cancelled) setRoadLookup(() => createLookup(result.default));
            })
            .catch(() => {
                if (!cancelled) setRoadError(true);
            });
        return () => {
            cancelled = true;
        };
    }, [needsIndex, roadError]);
    const advancing = playing && !loading && !(needsIndex && !roadError);
    const { total, mapped, local, rows, missing, unclear, unlinked } = summary;
    const outside = mapped - local;
    const selected = rows.find((row) => row.area === selection);
    const unit = inbound ? '명' : '곳';
    const key = mode + '-' + teamId + '-' + status + '-' + replay;
    const [pass, setPass] = useState(0);
    useEffect(() => { setPass(0); }, [teamId, status, automatic, replay]);
    const delivering = mode === 'delivery';
    const hasDelivery = delivering && !siteError && mapped > 0;
    const deliveryKey = [key, pass, material, selection, metro, mapped].join('/');
    const { step: cue, offset } = useSceneClock(hasDelivery ? deliveryKey : automatic ? key : 'manual',
        (!!automatic || hasDelivery) && advancing, hasDelivery ? deliveryCues : routeCues, () => {
        if (delivering) setPass(value => value + 1);
        if (automatic) tour?.advance();
    });
    const visibleRows = useMemo(() => metro ? rows.filter(r => inCapital(r.area)) : rows, [metro, rows]);
    const wave = 2 * pass + (cue < 3 ? 0 : 1);
    const targets = useMemo(() => {
        if (!hasDelivery) return [];
        if (selected) return visibleRows.includes(selected) ? [selected] : [];
        return deliveryStops(visibleRows, wave);
    }, [hasDelivery, selected, visibleRows, wave]);
    const cargo = material === 'auto' ? wave % materials.length : Number(material);
    const delivery = useMemo(() => targets.length && !loading && (!needsIndex || roadError)
        ? { areas: targets.map(t => t.area), cargo, id: deliveryKey + '/' + wave } : undefined,
        [targets, loading, needsIndex, roadError, cargo, deliveryKey, wave]);
    const focus = automatic && !delivering && !selection && (cue === 1 || cue === 2)
        ? tourStops(visibleRows, inbound, pass)[cue - 1] : undefined;
    const chosen = output ? selection : selected?.area || '';
    const showError = siteError && !inbound;
    const max = rows[0]?.count || 1;
    const capitalCount = rows.filter((r) => inCapital(r.area)).reduce((sum, r) => sum + r.count, 0);
    const viewLabel = inbound ? '작업자 주소' : delivering ? '자재 납품' : '작업자 현장 출역';
    useEffect(() => {
        onReady?.();
    }, [onReady]);
    useEffect(() => {
        // The output map only mounts after the monthly report load. Observe the actual
        // scene, not the long list beneath it, including after retry or a month change.
        if (!scene || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), {
            rootMargin: '-60px 0px 0px',
        });
        observer.observe(scene);
        return () => observer.disconnect();
    }, [scene]);
    useEffect(() => {
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        const motion = () => {
            if (reduce?.matches) {
                setPaused(true);
                setAutomatic?.(false);
            }
        };
        const change = () => setBackground(document.hidden);
        reduce?.addEventListener?.('change', motion);
        document.addEventListener('visibilitychange', change);
        return () => {
            document.removeEventListener('visibilitychange', change);
            reduce?.removeEventListener?.('change', motion);
        };
    }, [setAutomatic]);
    useEffect(() => {
        const esc = (event: KeyboardEvent) => {
            if (
                event.key !== 'Escape' ||
                event.defaultPrevented ||
                event.target instanceof HTMLSelectElement ||
                event.target instanceof HTMLInputElement
            )
                return;
            if (large) expand(false);
            else if (chosen && board.current?.contains(event.target as Node)) select('');
        };
        document.addEventListener('keydown', esc);
        return () => document.removeEventListener('keydown', esc);
    }, [chosen, large]);
    useEffect(() => {
        select('');
        zoom(false);
        inspector.current?.scrollTo?.(0, 0);
    }, [teamId, mode, status, includeEstimates]);

    const toggle = (area: string) => {
        pinScene();
        select(area === chosen ? '' : area);
        if (!inCapital(area)) zoom(false);
    };
    const props = { rows, inbound, playing: hasDelivery ? advancing : playing, delivery, selected: chosen, spotlight: focus?.area, onSelect: toggle };
    return (
        <div className={'cy-org af-page' + (large ? ' af-expanded' : '')} data-direction={mode} data-motion={playing ? 'running' : 'paused'}>
            <div className="af-shell">
                {needsIndex && roadError && (
                    <p role="alert" className="af-warning">
                        도로명 자료를 불러오지 못해 일부 주소가 제외됐습니다.{' '}
                        <button className="af-back" onClick={() => setRoadError(false)}>
                            다시 조회
                        </button>
                    </p>
                )}
                <div className="af-board" ref={board}>
                    <div className="af-toolbar">
                        <nav className="af-switch" aria-label="지도 종류">
                            <a href="#flow-map" onClick={() => tour?.choose('workers')} aria-current={inbound ? 'page' : undefined}>
                                <ArrowDownLeft />
                                작업자 <ArrowRight /> 안산
                            </a>
                            <a href="#flow-sites" onClick={() => tour?.choose('sites')} aria-current={mode === 'sites' ? 'page' : undefined}>
                                <ArrowUpRight />
                                안산 <ArrowRight /> 현장
                            </a>
                            <a href="#flow-delivery" onClick={() => tour?.choose('delivery')} aria-current={delivering ? 'page' : undefined}>
                                <Truck />
                                자재 납품
                            </a>
                            <a href="#flow-output" onClick={() => tour?.choose('output')} aria-current={output ? 'page' : undefined}>
                                <BarChart3 />
                                출력분포도
                            </a>
                        </nav>
                        <div className="af-filters" onFocusCapture={pinScene} onPointerDown={pinScene}>
                            <label className="af-filter">
                                <Users />
                                <select
                                    aria-label="지도에서 볼 팀"
                                    value={team?.id || ''}
                                    onChange={(e) => { pinScene(); onTeamChange(e.target.value); }}
                                >
                                    <option value="">전체 팀 ({company.teams.length})</option>
                                    {company.teams.map((t) => (
                                        <option value={t.id} key={t.id}>
                                            {t.name}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown />
                            </label>
                            {(mode === 'sites' || delivering) && (
                                <label className="af-filter">
                                    <Building2 />
                                    <select
                                        aria-label="현장 진행 상태"
                                        value={status}
                                        onChange={(e) => { pinScene(); setStatus(e.target.value as SiteFilter); }}
                                    >
                                        <option value="all">모든 현장</option>
                                        <option value="active">진행 중</option>
                                        <option value="planned">예정</option>
                                        <option value="completed">완료</option>
                                    </select>
                                    <ChevronDown />
                                </label>
                            )}
                            {team && (
                                <button
                                    className="af-back af-detail-link"
                                    type="button"
                                    onClick={(event) => {
                                        expand(false);
                                        onOpenTeam(event.currentTarget);
                                    }}
                                >
                                    팀 상세 <ArrowRight />
                                </button>
                            )}
                        </div>
                        <div className="af-tools">
                            {canTour && (
                                <button type="button" className="af-tool af-tour" aria-label="집결·출역·납품 지도 자동 전환"
                                    aria-pressed={!!automatic} title={automatic ? '현재 지도에 고정' : '집결·출역·납품 순서로 재생'}
                                    onClick={() => {
                                        if (!automatic) {
                                            setPaused(false);
                                            select('');
                                        }
                                        setAutomatic?.(!automatic);
                                    }}>
                                    <Repeat2 /><span>자동</span>
                                </button>
                            )}
                            <button
                                type="button"
                                className="af-tool af-play"
                                onClick={() => setPaused(!paused)}
                                aria-label={paused ? '흐름 재생' : '흐름 일시정지'}
                            >
                                {paused ? <Play /> : <Pause />}
                                <span>{paused ? '재생' : '일시정지'}</span>
                            </button>
                            <button
                                type="button"
                                className="af-tool af-replay"
                                aria-label="흐름 처음부터 재생"
                                title="처음부터 재생"
                                onClick={() => {
                                    restart(replay + 1);
                                    setPaused(false);
                                }}
                            >
                                <RotateCcw />
                            </button>
                            <button
                                type="button"
                                className="af-tool af-expand"
                                title={large ? '기본 크기' : '크게 보기'}
                                aria-label={large ? '기본 크기' : '크게 보기'}
                                onClick={() => expand(!large)}
                            >
                                {large ? <Minimize2 /> : <Maximize2 />}
                            </button>
                        </div>
                        {automatic && <span key={key} className="af-scene-progress" aria-hidden="true"
                            style={advancing ? { animationDuration: sceneDuration + 'ms', animationDelay: -offset + 'ms' }
                                : { animationName: 'none', transform: 'scaleX(' + offset / sceneDuration + ')' }} />}
                    </div>
                    {showError ? (
                        <div className="af-state" role="status">
                            <MapPin />
                            <p>{siteError}</p>
                            <button onClick={refresh} disabled={loading}>
                                다시 조회
                            </button>
                        </div>
                    ) : output ? (
                        <OutputView
                            sceneRef={setScene}
                            company={company}
                            teamId={team?.id || ''}
                            directory={directory}
                            street={roadLookup}
                            loadingSources={loading || (needsIndex && !roadError)}
                            revision={revision}
                            includeEstimates={includeEstimates}
                            setEstimates={setEstimates}
                            selection={selection}
                            select={select}
                            metro={metro}
                            zoom={zoom}
                            playing={playing}
                            onPlay={() => setPaused(false)}
                            replay={replay}
                        />
                    ) : (
                        <div className="af-body">
                            <section
                                ref={setScene}
                                className={'af-scene' + (metro ? ' is-zoomed' : '')}
                                style={automatic || delivery ? { '--af-scene-duration': sceneDuration + 'ms', '--af-clock': advancing ? 'running' : 'paused' } as React.CSSProperties : undefined}
                                data-cue={automatic ? cue : undefined}
                                aria-label={viewLabel + ' 지도'}
                            >
                                <div className="af-overview">
                                    <div key={key} className="af-lead">
                                        <p className="af-kicker">
                                            <i />
                                            {inbound ? '안산 집결' : viewLabel}
                                            <span>/</span>
                                            {team?.name || '전체 팀'}
                                        </p>
                                        <div className="af-figure" aria-live="polite">
                                            <strong>{fmt(mapped)}</strong>
                                            <b>{unit}</b>
                                            <span>
                                                {summary.needsStreets && !roadError
                                                    ? '도로명 대조 중'
                                                    : inbound
                                                      ? '지역 확인'
                                                      : '지도 표시'}{' '}
                                                · 전체 {fmt(total)}
                                                {unit}
                                            </span>
                                        </div>
                                        <div className="af-figures">
                                            <span>
                                                <i />
                                                {inbound ? '타 지역' : '외부 현장'}{' '}
                                                <b>
                                                    {fmt(outside)}
                                                    {unit}
                                                </b>
                                            </span>
                                            <span>
                                                <i />
                                                안산 내{' '}
                                                <b>
                                                    {fmt(local)}
                                                    {unit}
                                                </b>
                                            </span>
                                        </div>
                                    </div>
                                    <div className="af-lens">
                                        <div className="af-lens-title">
                                            <span>수도권 확대</span>
                                            <b>
                                                {fmt(capitalCount)}
                                                {unit}
                                            </b>
                                        </div>
                                        <FlowAtlas key={key + 'metro'} {...props} metro />
                                    </div>
                                </div>
                                <div className="af-area-toggle" onFocusCapture={pinScene} onPointerDown={pinScene}>
                                    <button type="button" aria-pressed={!metro} onClick={() => zoom(false)}>
                                        전국
                                    </button>
                                    <button type="button" aria-pressed={metro} onClick={() => {
                                        if (selected && !inCapital(selected.area)) select('');
                                        zoom(true);
                                    }}>
                                        수도권
                                    </button>
                                </div>
                                <div className="af-national">
                                    <FlowAtlas key={key + 'nation'} {...props} metro={false} />
                                </div>
                                <footer className="af-legend">
                                    {delivery && !selected ? (
                                        <div className="af-destinations" role="group" aria-label="자재 납품 경로">
                                            안산 <ArrowRight aria-hidden="true" />
                                            {delivery.areas.map((area, index) => <b key={area} style={{ color: routeColors[index] }}>
                                                {area === HUB ? '안산 내' : shortLabel(area)}
                                            </b>)}
                                        </div>
                                    ) : focus ? (
                                        <div className="af-route-caption" key={focus.area}>
                                            <b>{inbound ? areaLabel(focus.area) : '안산'}</b>
                                            <i aria-hidden="true"><ArrowRight /></i>
                                            <b>{inbound ? '안산' : areaLabel(focus.area)}</b>
                                            <strong>{fmt(focus.count)}{unit}</strong>
                                        </div>
                                    ) : selected ? (
                                        <span className="af-key">
                                            {chosen === HUB
                                                ? '안산 내'
                                                : inbound
                                                  ? areaLabel(chosen) + ' → 안산'
                                                  : '안산 → ' + areaLabel(chosen)}{' '}
                                            · {fmt(selected.count)}
                                            {unit}
                                            <button
                                                type="button"
                                                aria-label="전체 경로 보기"
                                                onClick={() => select('')}
                                            >
                                                <X />
                                            </button>
                                        </span>
                                    ) : (
                                        <span>
                                            <i className="af-sample" />
                                            {inbound ? '작업자 수' : '현장 수'}에 따라 선이 굵어집니다
                                        </span>
                                    )}
                                    <span>지역별 대표 지점</span>
                                </footer>
                                {delivery && <div className="af-cargo" role="group" aria-label="지도 위 자재 납품 예시">
                                    <strong><Truck aria-hidden="true" />납품 예시</strong>
                                    <select aria-label="납품 예시 자재" value={material} onChange={e => {
                                        pinScene();
                                        setMaterial(e.target.value);
                                    }}>
                                        <option value="auto">{materials[cargo].label} · 자동</option>
                                        {materials.map((item, i) => <option value={i} key={item.label}>{item.label}</option>)}
                                    </select>
                                    <b>{!playing ? '정지' : ['상차',delivery.areas[0] === HUB ? '안산 내' : '운송 중','하차'][cue % 3]}</b>
                                    <a aria-label="자재 규격 보기" href={(published ? '/company' : '/cheongyeon') + '/materials?page=' + materials[cargo].page}>
                                        규격 <ArrowUpRight aria-hidden="true" />
                                    </a>
                                </div>}
                            </section>
                            <aside className="af-panel" aria-label="지역별 상세" onFocusCapture={pinScene} onPointerDown={pinScene} onWheel={pinScene}>
                                <div className="af-panel-top">
                                    <h2>
                                        {inbound ? <Users /> : <HardHat />}
                                        {inbound ? '출발 지역' : '현장 지역'}
                                    </h2>
                                    <span>{fmt(rows.length)}개 지역</span>
                                </div>
                                {selected && (
                                    <div className="af-selection" role="status">
                                        <div>
                                            <strong>
                                                {selected.area === HUB
                                                    ? '안산 내'
                                                    : inbound
                                                      ? areaLabel(chosen) + ' → 안산'
                                                      : '안산 → ' + areaLabel(chosen)}
                                            </strong>
                                            <button
                                                className="af-tool"
                                                type="button"
                                                aria-label="지역 선택 해제"
                                                onClick={() => select('')}
                                            >
                                                <X />
                                            </button>
                                        </div>
                                        <p>
                                            {fmt(selected.count)}
                                            {unit} · 표시된 전체의 {((100 * selected.count) / mapped).toFixed(1)}%
                                        </p>
                                        {!inbound && (
                                            <ul>
                                                {selected.sites.map(({ name, source }, index) => (
                                                    <li key={index}>
                                                        <span>{name}</span>
                                                        {source !== 'address' && (
                                                            <small className={'af-source ' + source}>
                                                                {matchLabel[source]}
                                                            </small>
                                                        )}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                )}
                                <div className="af-list" ref={inspector} key={mode}>
                                    {rows.map((row, index) => (
                                        <button
                                            key={row.area}
                                            type="button"
                                            className={'af-row' + (row.area === HUB ? ' local' : '') + (row.area === focus?.area || (!selected && delivery?.areas.includes(row.area)) ? ' is-touring' : '')}
                                            aria-pressed={row.area === chosen}
                                            onClick={() => toggle(row.area)}
                                        >
                                            <span className="af-number">{String(index + 1).padStart(2, '0')}</span>
                                            <span className="af-place">
                                                {areaLabel(row.area)}
                                                <span className="af-meter">
                                                    <i style={{ width: (row.count / max) * 100 + '%' }} />
                                                </span>
                                            </span>
                                            <strong>
                                                {fmt(row.count)}
                                                <small>{unit}</small>
                                            </strong>
                                        </button>
                                    ))}
                                    {!rows.length && (
                                        <div className="af-empty" role="status">
                                            <MapPin />
                                            {loading
                                                ? '조회 중'
                                                : total
                                                  ? '지도에 표시할 주소를 확인해 주세요.'
                                                  : inbound
                                                    ? '해당 재직자가 없습니다.'
                                                    : '조건에 맞는 현장이 없습니다.'}
                                        </div>
                                    )}
                                </div>
                                <div className="af-foot">
                                    <div>
                                        <span>주소 미등록</span>
                                        <b>
                                            {missing}
                                            {unit}
                                        </b>
                                        <span>지역 확인 필요</span>
                                        <b>
                                            {unclear}
                                            {unit}
                                        </b>
                                    </div>
                                    {!inbound && (summary.paired > 0 || summary.estimates > 0) && (
                                        <div className="af-sources">
                                            <span>현장명 대조 {summary.paired}곳</span>
                                            {summary.estimates > 0 && (
                                                <label className="af-estimate">
                                                    <input
                                                        type="checkbox"
                                                        checked={includeEstimates}
                                                        onChange={(e) => { pinScene(); setEstimates(e.target.checked); }}
                                                    />
                                                    추정 {summary.estimates}곳 포함
                                                </label>
                                            )}
                                        </div>
                                    )}
                                    {!inbound && unlinked > 0 && <p>연결 미확인 현장 {unlinked}건은 집계에서 제외</p>}
                                    {!inbound && summary.pendingSites.length > 0 && (
                                        <details key={key}>
                                            <summary>미표시 현장 {summary.pendingSites.length}곳 보기</summary>
                                            <ul>
                                                {summary.pendingSites.map((s, i) => (
                                                    <li key={i}>
                                                        <div>
                                                            {s.name}
                                                            {s.candidates && (
                                                                <small className="af-candidates">
                                                                    후보 · {s.candidates.slice(0, 5).join(' / ')}
                                                                    {s.candidates.length > 5 &&
                                                                        ' 외 ' + (s.candidates.length - 5) + '곳'}
                                                                </small>
                                                            )}
                                                        </div>
                                                        <span>{s.reason}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </details>
                                    )}
                                </div>
                            </aside>
                        </div>
                    )}
                </div>
                <details className="af-info">
                    <summary>
                        <CircleHelp />
                        {output
                            ? '출력일보 집계 기준과 미표시 현장 안내'
                            : '등록 주소를 기준으로 그린 흐름입니다. 실제 이동 기록과 다를 수 있습니다.'}
                        <ChevronDown />
                    </summary>
                    {output ? (
                        <>
                            <p>
                                선택 회사의 일보 작성팀과 조회 월을 기준으로 합니다. 결근과 0 이하 공수는 제외하고 지원
                                인력의 공수는 포함합니다. 실인원은 작업자 ID로 중복을 제거합니다. 개인 ID가 없는 지원
                                기록은 공수에만 반영합니다. 동일인이 여러 지역에서 일하면 지역별 실인원의 합과 전체
                                실인원이 다를 수 있습니다.
                            </p>
                            <p>
                                일보에 저장된 당시 주소를 우선합니다. 빈 주소는 통합DB의 동일 현장 ID에서 보완하며 ID가
                                없을 때만 이름이 유일한 현장을 사용합니다. 위치를 확인할 수 없는 현장도 총계와 일별
                                막대에는 포함합니다. 점의 크기와 색은 선택한 기간의 지역 최댓값을 기준으로 하며 일별
                                재생은 출력이 있는 날만 순서대로 보여 줍니다.
                            </p>
                        </>
                    ) : (
                        <p>
                            {inbound
                                ? '네트워크에 표시되는 재직 구성원의 등록 주소를 지역 단위로 집계합니다. 전체 팀에는 회사 소속의 팀 미배정 인원도 포함합니다. 개별 성명과 상세 주소는 지도에 표시하지 않습니다.'
                                : delivering
                                  ? '팀에 등록된 현장 주소를 바탕으로 자재 납품 과정을 보여 주는 예시입니다. 실제 차량 위치나 납품 내역은 표시하지 않습니다.'
                                  : '안산에서 팀별 담당 현장으로 출역하는 방향을 보여 줍니다. 숫자는 중복을 제외한 현장 수입니다. 실제 출역 인원은 출력분포도에서 확인하세요.'}
                        </p>
                    )}
                    <p>
                        {!output && '안산 내 인원과 현장은 금색 기준점에 합산하고 경로는 생략합니다. '}
                        {!inbound &&
                            '현장명 대조는 주소 후보와 현장명의 지명이 한 지역으로 좁혀진 경우입니다. 시설명이나 축약 도로명과 현장명을 참고한 지역 추정은 체크를 해제해 제외할 수 있습니다. '}
                        시·군·구가 생략된 주소는 읍·면·동과 도로명을 대조합니다. 광역시와 제주도는 더 세부적인 구분이
                        어려우면 해당 광역 단위에 표시합니다. 주소는 이 브라우저에서 분류합니다.
                    </p>
                    <p>
                        지역 대조 ·{' '}
                        <a href="https://www.code.go.kr/stdcode/regCodeL.do" target="_blank" rel="noreferrer">
                            행정안전부 법정동 코드
                        </a>{' '}
                        ·{' '}
                        <a
                            href="https://www.epost.go.kr/search/zipcode/areacdAddressDown.jsp"
                            target="_blank"
                            rel="noreferrer"
                        >
                            우정사업본부 범위주소 DB
                        </a>
                    </p>
                    <p>
                        지도 경계 ·{' '}
                        <a href="https://sgis.kostat.go.kr/" target="_blank" rel="noreferrer">
                            통계청 SGIS
                        </a>{' '}
                        공공누리 제1유형 ·{' '}
                        <a href="https://github.com/vuski/admdongkor" target="_blank" rel="noreferrer">
                            vuski/admdongkor
                        </a>{' '}
                        가공 자료{' '}
                        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
                            CC BY 4.0
                        </a>{' '}
                        · 전국지도 8종의 경계를 단순화하고 행정구역 대표점을 보완했습니다. 울릉도와 독도는 별도
                        축척입니다.
                    </p>
                </details>
            </div>
        </div>
    );
}
