import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, ChevronLeft, ChevronRight, CalendarDays, CircleAlert, Play, Pause, X, MapPin } from 'lucide-react';
import type { OrganizationCompany } from '../organizationModel';
import FlowAtlas from './FlowAtlas';
import { SiteHistory } from '../showcase/NetworkTour';
import { useSceneClock } from '../useSceneClock';
import { areaLabel, inCapital, StreetLookup } from './geoIndex';
import { matchLabel } from './siteArea';
import {
    dailyTotals,
    DirectorySite,
    measure,
    Metric,
    metrics,
    monthWindow,
    OutputEntry,
    projectOutput,
    shiftMonth,
    summarizeOutput,
    todayKorea,
} from './outputModel';

type Props = {
    company: OrganizationCompany;
    teamId: string;
    directory?: readonly DirectorySite[];
    street?: StreetLookup;
    loadingSources: boolean;
    revision: number;
    includeEstimates: boolean;
    setEstimates: (value: boolean) => void;
    selection: string;
    select: (area: string) => void;
    metro: boolean;
    zoom: (value: boolean) => void;
    playing: boolean;
    sceneRef?: React.Ref<HTMLElement>;
    onPlay: () => void;
    replay: number;
};
type Result = { request: object; entries: OutputEntry[]; failed: boolean };
const fmt = (v: number) => v.toLocaleString('ko-KR', { maximumFractionDigits: 4 });
const shortDate = (s: string) => Number(s.slice(5, 7)) + '월 ' + Number(s.slice(-2)) + '일';
const metricKeys = Object.keys(metrics) as Metric[];
const EMPTY: OutputEntry[] = [];
const PUBLISHED_RESULT = { entries: EMPTY, failed: false };
const regionalCues = [2000, 5300, 8600, 11900];

export default function OutputView({
    company,
    teamId,
    directory,
    street,
    loadingSources,
    revision,
    includeEstimates,
    setEstimates,
    selection,
    select,
    metro,
    zoom,
    playing,
    sceneRef,
    onPlay,
    replay,
}: Props) {
    const today = todayKorea();
    const [month, setMonth] = useState(() => today.slice(0, 7));
    const [day, setDay] = useState('');
    const [metric, setMetric] = useState<Metric>('work');
    const [result, setResult] = useState<Result>();
    const [retry, tryAgain] = useState(0);
    const [running, run] = useState(false);
    const [autoRegions, setAutoRegions] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const [round, setRound] = useState(0);
    const { title, unit } = metrics[metric];

    // Do not start a report read from the worker or site maps. Keep only the
    // mapped facts, never payroll details or employee names, in component state.
    const request = useMemo(
        () => ({ month, company, directory, street, revision, retry }),
        [month, company, directory, street, revision, retry],
    );
    useEffect(() => {
        if (company.published || loadingSources) return;
        let active = true;
        const { startDate, endDate } = monthWindow(month);
        void import('../../../services/dailyReportService')
            .then(({ dailyReportService }) =>
                active && company.teams.length ? dailyReportService.getReportsByRange(startDate, endDate) : [],
            )
            .then((reports) => {
                if (!active) return;
                const sites =
                    directory ?? company.teams.flatMap((t) => t.sites.flatMap((s) => (s.site ? [s.site] : [])));
                setResult({ request, entries: projectOutput(reports, company, sites, month, street), failed: false });
            })
            .catch(() => {
                if (active) setResult({ request, entries: [], failed: true });
            });
        return () => {
            active = false;
        };
    }, [request, loadingSources, month, company, street, directory]);
    const current = company.published ? PUBLISHED_RESULT
        : !loadingSources && result?.request === request ? result : undefined;
    const entries = current?.entries ?? EMPTY;
    const published = company.published?.output[teamId];
    const days = useMemo(() => published
        ? monthWindow(month).days.map(date => ({ day: date, ...(published[date]?.all.totals ?? measure([])) }))
        : dailyTotals(entries, month, teamId), [published, entries, month, teamId]);
    const activeDays = useMemo(() => days.filter((d) => d.reports > 0), [days]);
    const peak = Math.max(0.001, ...days.map((d) => d[metric]));
    const summary = useMemo(() => {
        const snapshot = published?.[day || month];
        if (snapshot) return includeEstimates ? snapshot.all : snapshot.exact ?? snapshot.all;
        return summarizeOutput(entries, teamId, day, includeEstimates);
    }, [published, entries, month, teamId, day, includeEstimates]);
    const { totals, mapped, regions, pending, estimates, unmapped, capital } = summary;
    const ranked = useMemo(
        () =>
            regions
                .filter((r) => r[metric] > 0)
                .sort((a, b) => b[metric] - a[metric] || a.area.localeCompare(b.area, 'ko')),
        [regions, metric],
    );
    const rows = useMemo(() => ranked.map((r) => ({ area: r.area, count: r[metric], sites: [] })), [ranked, metric]);
    const selected = ranked.find((r) => r.area === selection);
    const max = rows[0]?.count || 1;
    // Only animate the data already loaded for the current month. The day, metric and totals stay fixed.
    const canGuide = !running && !day && !selected && rows.length > 1 && !metro;
    const guiding = canGuide && autoRegions;
    useEffect(() => { setRound(0); }, [month, metric, teamId, revision, includeEstimates, replay, guiding]);
    const { step: cue } = useSceneClock(
        guiding ? JSON.stringify([month, metric, teamId, revision, includeEstimates, replay, round]) : 'off',
        guiding && playing, regionalCues, () => setRound(value => value + 1),
    );
    const rank = guiding && cue > 0 && cue <= rows.length ? (round * 3 + cue - 1) % rows.length : -1;
    const feature = rows[rank];
    const teamNames = useMemo(() => new Map(company.teams.map((t) => [t.id, t.name])), [company]);
    const choose = (value: string) => {
        run(false);
        select('');
        setDay(value);
    };
    const changeMonth = (v: string) => {
        if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(v)) return;
        choose('');
        setMonth(v);
    };
    const toggle = (area: string) => {
        setAutoRegions(false);
        run(false);
        select(area === selection ? '' : area);
        if (!inCapital(area)) zoom(false);
    };
    const playDays = () => {
        if (running && playing) {
            run(false);
            return;
        }
        if (!playing) onPlay();
        select('');
        if (!day || (activeDays[activeDays.length - 1]?.day ?? '') <= day) setDay(activeDays[0]?.day || '');
        run(true);
    };
    useEffect(() => {
        run(false);
    }, [teamId, revision, metric, replay]);
    useEffect(() => {
        if (!running || !playing || !current || !activeDays.length) return;
        const next = activeDays.find((d) => d.day > day);
        const timer = window.setTimeout(() => {
            if (next) setDay(next.day);
            else run(false);
        }, 1700);
        return () => window.clearTimeout(timer);
    }, [current, running, playing, activeDays, day]);
    const dateIndex = day ? days.findIndex((d) => d.day === day) : -1;
    const props = {
        rows,
        inbound: false,
        playing,
        selected: selected?.area || '',
        spotlight: feature?.area,
        onSelect: toggle,
        metricUnit: unit,
        scaleMax: max,
    };
    return (
        <>
            <div className="af-period">
                <div className="af-month">
                    <button
                        type="button"
                        aria-label="이전 달"
                        disabled={month === '1000-01'}
                        onClick={() => changeMonth(shiftMonth(month, -1))}
                    >
                        <ChevronLeft />
                    </button>
                    <label>
                        <CalendarDays />
                        <input
                            type="month"
                            aria-label="출력일보 조회 월"
                            value={month}
                            onChange={(e) => changeMonth(e.target.value)}
                        />
                    </label>
                    <button
                        type="button"
                        aria-label="다음 달"
                        disabled={month === '9999-12'}
                        onClick={() => changeMonth(shiftMonth(month, 1))}
                    >
                        <ChevronRight />
                    </button>
                </div>
                <button
                    type="button"
                    className="af-today"
                    aria-pressed={day === today}
                    onClick={() => {
                        changeMonth(today.slice(0, 7));
                        choose(today);
                    }}
                >
                    오늘
                </button>
                <div className="af-metric" role="group" aria-label="분포 기준">
                    {metricKeys.map((k) => (
                        <button
                            type="button"
                            key={k}
                            aria-pressed={metric === k}
                            onClick={() => {
                                setMetric(k);
                                select('');
                            }}
                        >
                            {metrics[k].title}
                        </button>
                    ))}
                </div>
            </div>
            {!current ? (
                <div className="af-state" role="status">
                    <BarChart3 />
                    <p>{month} 출력일보를 집계하고 있습니다.</p>
                </div>
            ) : current.failed ? (
                <div className="af-state" role="alert">
                    <CircleAlert />
                    <p>출력일보를 불러오지 못했습니다. 조회 권한과 연결을 확인해 주세요.</p>
                    <button type="button" onClick={() => tryAgain((x) => x + 1)}>
                        일보 다시 조회
                    </button>
                </div>
            ) : (
                <>
                    {!company.published && !!activeDays.length && <details className="cy-site-daily"><summary>현장별 인력 배치 기록</summary>
                        <SiteHistory periods={Object.fromEntries(activeDays.map(d=>[d.day,{all:summarizeOutput(entries,teamId,d.day,includeEstimates)}]))}/>
                    </details>}
                    <div className="af-days">
                        <div className="af-day-actions">
                            <button type="button" aria-pressed={!day} onClick={() => choose('')}>
                                월 전체
                            </button>
                            <button
                                type="button"
                                className="af-time"
                                disabled={activeDays.length < 2}
                                onClick={playDays}
                                aria-label={running && playing ? '날짜 재생 멈춤' : '출력일 순서대로 재생'}
                            >
                                {running && playing ? <Pause /> : <Play />}
                                {running && playing ? '멈춤' : '일별 재생'}
                            </button>
                        </div>
                        <div className="af-bars" aria-label={'날짜별 ' + title} role="group">
                            {days.map((d, i) => {
                                const label = shortDate(d.day) + ' · ' + fmt(d[metric]) + unit;
                                return (
                                    <button
                                        type="button"
                                        key={d.day}
                                        aria-pressed={d.day === day}
                                        aria-label={label}
                                        title={label}
                                        className={d.day === today ? 'is-today' : ''}
                                        onClick={() => choose(d.day)}
                                    >
                                        <i
                                            style={{
                                                height: d[metric]
                                                    ? 'max(2px, calc((100% - 17px) * ' + d[metric] / peak + '))'
                                                    : '2px',
                                                opacity: d[metric] ? 1 : 0.3,
                                            }}
                                        />
                                        <span>{i + 1}</span>
                                    </button>
                                );
                            })}
                        </div>
                        <div className="af-day-pick">
                            <button
                                type="button"
                                aria-label="전날"
                                disabled={dateIndex === 0}
                                onClick={() => choose(days[dateIndex < 0 ? days.length - 1 : dateIndex - 1].day)}
                            >
                                <ChevronLeft />
                            </button>
                            <strong>{day ? shortDate(day) : activeDays.length + '일간'}</strong>
                            <button
                                type="button"
                                aria-label="다음날"
                                disabled={dateIndex === days.length - 1}
                                onClick={() => choose(days[dateIndex + 1].day)}
                            >
                                <ChevronRight />
                            </button>
                        </div>
                    </div>
                    <div className="af-body">
                        <section
                            ref={sceneRef}
                            className={'af-scene' + (metro ? ' is-zoomed' : '')}
                            aria-label="출력일보 지역 분포"
                            style={{ '--af-clock': playing ? 'running' : 'paused' } as React.CSSProperties}
                        >
                            <div className="af-overview">
                                <div className="af-lead">
                                    <p className="af-kicker">
                                        <i />
                                        {day ? shortDate(day) : Number(month.slice(5)) + '월 전체'}
                                        <span>/</span> {title}
                                    </p>
                                    <div
                                        className="af-figure"
                                        role="group"
                                        aria-label="선택 기간 출력 합계"
                                        aria-live={running ? 'off' : 'polite'}
                                    >
                                        <strong>{fmt(totals[metric])}</strong>
                                        <b>{unit}</b>
                                        <span>일보 {fmt(totals.reports)}건</span>
                                    </div>
                                    <div className="af-figures">
                                        {metricKeys
                                            .filter((k) => k !== metric)
                                            .map((k) => (
                                                <span key={k}>
                                                    <i />
                                                    {metrics[k].title}
                                                    <b>
                                                        {fmt(totals[k])}
                                                        {k === 'work' ? '' : metrics[k].unit}
                                                    </b>
                                                </span>
                                            ))}
                                    </div>
                                </div>
                                <div className="af-lens">
                                    <div className="af-lens-title">
                                        <span>수도권 확대</span>
                                        <b>
                                            {fmt(capital[metric])}
                                            {unit}
                                        </b>
                                    </div>
                                    <FlowAtlas key={replay + 'metro'} {...props} metro />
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
                                <FlowAtlas key={replay + 'nation'} {...props} metro={false} />
                            </div>
                            {!ranked.length && (
                                <div className="af-no-data">
                                    <MapPin />
                                    {!totals.reports
                                        ? '이 기간에 출력 기록이 없습니다.'
                                        : !totals[metric]
                                          ? '집계할 ' + title + ' 정보가 없습니다.'
                                          : '현장 지역을 확인해 주세요.'}
                                </div>
                            )}
                            <footer className="af-legend">
                                {feature ? (
                                    <div className="af-route-caption af-output-feature" key={feature.area}>
                                        <small>{String(rank + 1).padStart(2, '0')}</small>
                                        <b>{areaLabel(feature.area)}</b>
                                        <strong>{fmt(feature.count)}{unit}</strong>
                                    </div>
                                ) : selected ? (
                                    <span className="af-key">
                                        {areaLabel(selected.area)} · {fmt(selected[metric])}
                                        {unit}
                                        <button type="button" aria-label="전체 지역 보기" onClick={() => select('')}>
                                            <X />
                                        </button>
                                    </span>
                                ) : (
                                    <span>
                                        {title} 적음 <i className="af-spectrum" /> 많음
                                    </span>
                                )}
                                <span>
                                    최대 {fmt(rows[0]?.count ?? 0)}
                                    {unit}
                                </span>
                            </footer>
                        </section>
                        <aside className="af-panel" aria-label="출력 지역별 상세">
                            <div className="af-panel-top">
                                <h2>
                                    <BarChart3 />
                                    지역별 {title}
                                </h2>
                                {canGuide && <button className="af-region-auto" type="button"
                                    aria-label="출력 지역 자동 강조" aria-pressed={autoRegions}
                                    onClick={() => {
                                        if (!autoRegions && !playing) onPlay();
                                        setAutoRegions(!autoRegions);
                                    }}>자동 강조</button>}
                                <span>{ranked.length}개 지역</span>
                            </div>
                            {selected && (
                                <div className="af-selection" role="status">
                                    <div>
                                        <strong>{areaLabel(selected.area)}</strong>
                                        <button
                                            className="af-tool"
                                            aria-label="지역 선택 해제"
                                            type="button"
                                            onClick={() => select('')}
                                        >
                                            <X />
                                        </button>
                                    </div>
                                    <p>
                                        {fmt(selected.work)}공수 · 실인원 {selected.people}명 · {selected.sites}곳
                                    </p>
                                    <ul className="af-output-sites">
                                        {[...selected.list]
                                            .sort((a, b) => b[metric] - a[metric])
                                            .map((s) => (
                                                <li key={s.key}>
                                                    <b>{s.name}</b>
                                                    <span>
                                                        {fmt(s.work)}공수 · {s.people}명 ·{' '}
                                                        {s.teams.map((id) => teamNames.get(id)).join(', ')}
                                                        {s.source !== 'address' ? ' · ' + matchLabel[s.source] : ''}
                                                    </span>
                                                </li>
                                            ))}
                                    </ul>
                                </div>
                            )}
                            <div className="af-list" key={metric + teamId + month + day}>
                                {ranked.map((r, index) => (
                                    <button
                                        type="button"
                                        key={r.area}
                                        className={'af-row' + (r.area === feature?.area ? ' is-touring' : '')}
                                        aria-pressed={r.area === selection}
                                        onClick={() => toggle(r.area)}
                                    >
                                        <span className="af-number">{String(index + 1).padStart(2, '0')}</span>
                                        <span className="af-place">
                                            {areaLabel(r.area)}
                                            <span className="af-meter">
                                                <i style={{ width: (100 * r[metric]) / max + '%' }} />
                                            </span>
                                        </span>
                                        <strong>
                                            {fmt(r[metric])}
                                            <small>{unit}</small>
                                        </strong>
                                    </button>
                                ))}
                                {!ranked.length && <div className="af-empty">표시할 지역이 없습니다.</div>}
                            </div>
                            <div className="af-foot">
                                <div>
                                    <span>지도 표시</span>
                                    <b>
                                        {fmt(mapped[metric])}
                                        {unit}
                                    </b>
                                    <span>전체</span>
                                    <b>
                                        {fmt(totals[metric])}
                                        {unit}
                                    </b>
                                </div>
                                {estimates.sites > 0 && (
                                    <label className="af-estimate">
                                        <input
                                            type="checkbox"
                                            checked={includeEstimates}
                                            onChange={(e) => setEstimates(e.target.checked)}
                                        />{' '}
                                        지역 추정 {estimates.sites}곳 포함
                                    </label>
                                )}
                                {totals.anonymous > 0 && <p>ID 없는 {fmt(totals.anonymous)}공수는 실인원에서 제외</p>}
                                {!!pending.length && (
                                    <details key={day + month + teamId}>
                                        <summary>
                                            미표시 {pending.length}곳 · {fmt(unmapped.work)}공수
                                        </summary>
                                        <ul>
                                            {pending.map((s) => (
                                                <li key={s.key}>
                                                    {s.name}
                                                    <span>
                                                        {s.source === 'estimate' ? '추정 제외' : matchLabel[s.source]} ·{' '}
                                                        {fmt(s.work)}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    </details>
                                )}
                            </div>
                        </aside>
                    </div>
                </>
            )}
        </>
    );
}
