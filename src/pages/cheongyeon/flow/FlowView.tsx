import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowDownLeft,
    ArrowLeft,
    ArrowRight,
    ArrowUpRight,
    Building2,
    ChevronDown,
    CircleHelp,
    HardHat,
    MapPin,
    Maximize2,
    Minimize2,
    Pause,
    Play,
    RotateCcw,
    Users,
    X,
} from 'lucide-react';
import type { OrganizationCompany } from '../organizationModel';
import { FlowMode, HUB, SiteFilter, StreetLookup, areaLabel, collectFlows, createLookup, inCapital } from './flowModel';
import FlowAtlas from './FlowAtlas';
import './FlowView.css';

type Props = {
    company: OrganizationCompany;
    initialTeam: string;
    siteError: string;
    error: string;
    loading: boolean;
    refresh: () => void;
    mode: FlowMode;
    onClose: () => void;
};
const fmt = (v: number) => v.toLocaleString('ko-KR');

export default function FlowView({ company, initialTeam, siteError, error, loading, refresh, mode, onClose }: Props) {
    const [teamId, setTeam] = useState(initialTeam);
    const [status, setStatus] = useState<SiteFilter>('all');
    const [selection, select] = useState('');
    const [paused, setPaused] = useState(() => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const [background, setBackground] = useState(document.hidden);
    const [replay, restart] = useState(0);
    const [metro, zoom] = useState(false);
    const [large, expand] = useState(false);
    const [roadLookup, setRoadLookup] = useState<StreetLookup>();
    const [roadError, setRoadError] = useState(false);
    const title = useRef<HTMLHeadingElement>(null);
    const inspector = useRef<HTMLDivElement>(null);
    const team = company.teams.find((t) => t.id === teamId);
    const inbound = mode === 'workers';
    const summary = useMemo(
        () => collectFlows(company, team?.id || '', mode, status, roadLookup),
        [company, team, mode, status, roadLookup],
    );
    useEffect(() => {
        if (!summary.needsStreets || roadError) return;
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
    }, [summary.needsStreets, roadError]);
    const { total, mapped, local, rows, missing, unclear, unlinked } = summary;
    const outside = mapped - local;
    const selected = rows.find((row) => row.area === selection);
    const unit = inbound ? '명' : '곳';
    const key = mode + '-' + teamId + '-' + status + '-' + replay;
    const chosen = selected?.area || '';
    const showError = siteError && !inbound;
    const max = rows[0]?.count || 1;
    const capitalCount = rows.filter((r) => inCapital(r.area)).reduce((sum, r) => sum + r.count, 0);
    const viewLabel = inbound ? '작업자 주소' : '팀 담당 현장';
    useEffect(() => {
        title.current?.focus({ preventScroll: true });
        title.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    }, []);
    useEffect(() => {
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        const motion = () => {
            if (reduce?.matches) setPaused(true);
        };
        const change = () => setBackground(document.hidden);
        reduce?.addEventListener?.('change', motion);
        document.addEventListener('visibilitychange', change);
        return () => {
            document.removeEventListener('visibilitychange', change);
            reduce?.removeEventListener?.('change', motion);
        };
    }, []);
    useEffect(() => {
        const esc = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.target instanceof HTMLSelectElement) return;
            if (large) expand(false);
            else if (chosen) select('');
            else onClose();
        };
        document.addEventListener('keydown', esc);
        return () => document.removeEventListener('keydown', esc);
    }, [chosen, large, onClose]);
    useEffect(() => {
        select('');
        zoom(false);
        inspector.current?.scrollTo?.(0, 0);
    }, [teamId, mode, status]);

    const toggle = (area: string) => {
        select(area === chosen ? '' : area);
        if (!inCapital(area)) zoom(false);
    };
    const props = { rows, inbound, playing: !paused && !background, selected: chosen, onSelect: toggle };
    return (
        <div className={'cy-org af-page' + (large ? ' af-expanded' : '')} data-direction={mode}>
            <div className="af-shell">
                <header className="af-head">
                    <div className="af-heading">
                        <button type="button" className="af-back" onClick={onClose}>
                            <ArrowLeft />
                            조직도
                        </button>
                        <h1 ref={title} tabIndex={-1}>
                            흐름 지도
                        </h1>
                        <span className="af-company">{company.name}</span>
                    </div>
                    <div className="af-filters">
                        <label className="af-filter">
                            <Users />
                            <select
                                aria-label="지도에서 볼 팀"
                                value={team?.id || ''}
                                onChange={(e) => setTeam(e.target.value)}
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
                        {!inbound && (
                            <label className="af-filter">
                                <Building2 />
                                <select
                                    aria-label="현장 진행 상태"
                                    value={status}
                                    onChange={(e) => setStatus(e.target.value as SiteFilter)}
                                >
                                    <option value="all">모든 현장</option>
                                    <option value="active">진행 중</option>
                                    <option value="planned">예정</option>
                                    <option value="completed">완료</option>
                                </select>
                                <ChevronDown />
                            </label>
                        )}
                        <button
                            type="button"
                            className="af-tool"
                            onClick={refresh}
                            disabled={loading}
                            title="조직 정보 새로고침"
                            aria-label="조직 정보 새로고침"
                        >
                            <RotateCcw />
                        </button>
                    </div>
                </header>
                {error && (
                    <p role="alert" className="af-warning">
                        {error}
                    </p>
                )}
                {summary.needsStreets && roadError && (
                    <p role="alert" className="af-warning">
                        도로명 자료를 불러오지 못해 일부 주소가 제외됐습니다.{' '}
                        <button className="af-back" onClick={() => setRoadError(false)}>
                            다시 조회
                        </button>
                    </p>
                )}
                <div className="af-board">
                    <div className="af-toolbar">
                        <nav className="af-switch" aria-label="흐름 방향">
                            <a href="#flow-map" aria-current={inbound ? 'page' : undefined}>
                                <ArrowDownLeft />
                                작업자 <ArrowRight /> 안산
                            </a>
                            <a href="#flow-sites" aria-current={!inbound ? 'page' : undefined}>
                                <ArrowUpRight />
                                안산 <ArrowRight /> 현장
                            </a>
                        </nav>
                        <div className="af-tools">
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
                    </div>
                    {showError ? (
                        <div className="af-state" role="status">
                            <MapPin />
                            <p>{siteError}</p>
                            <button onClick={refresh} disabled={loading}>
                                다시 조회
                            </button>
                        </div>
                    ) : (
                        <div className="af-body">
                            <section
                                className={'af-scene' + (metro ? ' is-zoomed' : '')}
                                aria-label={viewLabel + ' 지도'}
                            >
                                <div className="af-overview">
                                    <div className="af-lead">
                                        <p className="af-kicker">
                                            <i />
                                            {inbound ? '안산 집결' : '현장 이동'}
                                            <span>/</span>
                                            {team?.name || '전체 팀'}
                                        </p>
                                        <div className="af-figure" aria-live="polite">
                                            <strong>{fmt(mapped)}</strong>
                                            <b>{unit}</b>
                                            <span>
                                                {summary.needsStreets && !roadError ? '도로명 대조 중' : '지역 확인'} ·
                                                전체 {fmt(total)}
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
                                <div className="af-area-toggle">
                                    <button type="button" aria-pressed={!metro} onClick={() => zoom(false)}>
                                        전국
                                    </button>
                                    <button type="button" aria-pressed={metro} onClick={() => zoom(true)}>
                                        수도권
                                    </button>
                                </div>
                                <div className="af-national">
                                    <FlowAtlas key={key + 'nation'} {...props} metro={false} />
                                </div>
                                <footer className="af-legend">
                                    {selected ? (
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
                            </section>
                            <aside className="af-panel" aria-label="지역별 상세">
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
                                            {unit} · 주소 확인분의 {((100 * selected.count) / mapped).toFixed(1)}%
                                        </p>
                                        {!inbound && (
                                            <ul>
                                                {selected.sites.map((name, index) => (
                                                    <li key={index}>{name}</li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                )}
                                <div className="af-list" ref={inspector}>
                                    {rows.map((row, index) => (
                                        <button
                                            key={row.area}
                                            type="button"
                                            className={'af-row' + (row.area === HUB ? ' local' : '')}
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
                                    {!inbound && unlinked > 0 && <p>연결 미확인 현장 {unlinked}건은 집계에서 제외</p>}
                                    {!inbound && summary.pendingSites.length > 0 && (
                                        <details key={key}>
                                            <summary>미표시 현장 {summary.pendingSites.length}곳 보기</summary>
                                            <ul>
                                                {summary.pendingSites.map((s, i) => (
                                                    <li key={i}>
                                                        {s.name}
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
                        등록 주소를 기준으로 그린 흐름입니다. 실제 이동 기록과 다를 수 있습니다.
                        <ChevronDown />
                    </summary>
                    <p>
                        {inbound
                            ? '조직도에 표시되는 재직 구성원의 등록 주소를 지역 단위로 집계합니다. 전체 팀에는 회사 소속의 팀 미배정 인원도 포함합니다. 개별 성명과 상세 주소는 지도에 표시하지 않습니다.'
                            : '조직도에서 팀과 연결된 현장의 등록 주소를 사용합니다. 전체 팀에서 같은 현장 ID는 한 번만 세며, 실제 이동 인원은 집계하지 않습니다. 지역을 선택하면 연결 현장을 볼 수 있습니다.'}
                    </p>
                    <p>
                        안산은 집결·출발 기준점입니다. 안산 내 인원과 현장은 금색 지점에 포함하고 별도의 이동선을 그리지
                        않습니다. 시·군·구가 생략된 주소는 읍·면·동이나 도로명이 한 지역으로 좁혀지는 경우에만
                        집계합니다. 광역시와 제주도는 더 세부적인 구분이 어려우면 해당 광역 단위에 표시합니다. 주소는 이
                        브라우저에서 분류합니다.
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
