import React, { useState } from 'react';
import { CalendarDays, RefreshCw } from 'lucide-react';
import { ActivityDay, ActivityReport, periodDays, useCompanyActivity } from '../companyActivity';
import { ActivityValue, ChartControl, format, useActivityView, useChartTour } from './ActivityMotion';
import './CompanyActivity.css';

const dateLabel = (s: string) => s.replaceAll('-', '.');
const timeLabel = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(0, 16).replaceAll('-', '.').replace('T', ' ');
const sum = (days: ActivityDay[], key: 'workers' | 'manDays' | 'reports') => days.reduce((n, row) => n + row[key], 0);
const metrics = [
    { key: 'workers', label: '출역 인원', unit: '명' }, { key: 'manDays', label: '공수', unit: '공수' },
    { key: 'sites', label: '현장 수', unit: '곳' }, { key: 'teams', label: '팀 수', unit: '팀' },
] as const;

const colors = ['#76f3da', '#8ecaff', '#ffcf80', '#c4afff'];
const metricOrder = metrics.map((_, index) => index);
type Period = ReturnType<typeof periodDays>;

function LatestStats({ last, period }: { last: ActivityDay; period: Period }) {
    const view = useActivityView<HTMLDListElement>();
    return <dl ref={view.ref} className="cy-live-stats" data-animate={view.active}>
        {metrics.map(({ key, label, unit }) => {
            const max = Math.max(1, ...period.map(item => item.row?.[key] ?? 0));
            return <div key={key}>
                <dt>{label}</dt>
                <dd><ActivityValue value={last[key]} animate={view.active} /><small>{unit}</small></dd>
                <svg className="cy-stat-trend" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
                    {period.map(({ date, row }, index) => {
                        if (!row) return null;
                        const height = row[key] * 19 / max;
                        const width = 100 / period.length;
                        return <rect key={date} x={index * width} y={20 - height} rx="1.1" width={width * .72}
                            height={height} data-last={date === last.date} style={{ animationDelay: index * 14 + 'ms' }} />;
                    })}
                </svg>
            </div>;
        })}
    </dl>;
}

function DailyChart({ period: points }: { period: Period }) {
    const count = points.length;
    const [selected, setSelected] = useState<string>();
    const [hovered, setHovered] = useState<string>();
    const present = points.flatMap(({ row }, i) => row ? [{ row, i }] : []);
    const tour = useChartTour(present.length ? metricOrder : [], 0, 5000, !!hovered);
    const metric = tour.index;
    const { key, label, unit } = metrics[metric];
    const max = Math.max(1, ...present.map(({ row }) => row[key]));
    const ceiling = Math.ceil(max / 4) * 4;
    const x = (index: number) => (index + .5) * 100 / count;
    const y = (value: number) => 100 - value * 100 / ceiling;
    const active = points.findIndex(p => p.date === (hovered ?? selected));
    const chosen = active >= 0 ? active : present[present.length - 1]?.i;
    const focus = points[chosen];
    const bars = metric === 1 || metric === 3;
    // Start a new line and a new area after every missing report.
    const segments: typeof present[] = [];
    present.forEach((entry, n) => {
        if (present[n - 1]?.i !== entry.i - 1) segments.push([]);
        segments[segments.length - 1].push(entry);
    });
    const gradient = React.useId().replaceAll(':', '');
    const selectDate = (date: string) => {
        setHovered(undefined);
        setSelected(date);
        tour.setPaused(true);
    };

    return <div ref={tour.ref} className="cy-live-series" data-animate={tour.active}
        style={{ '--series': colors[metric] } as React.CSSProperties}>
        <div className="cy-live-subhead">
            <h3>일별 추이</h3>
            <ChartControl title="일별 추이" tour={tour} onPlay={() => setSelected(undefined)} />
        </div>
        <div role="group" aria-label="그래프 지표" className="cy-metric-keys">
            {metrics.map((item, i) => <button type="button" key={item.key} aria-pressed={metric === i}
                onClick={() => tour.select(i)}>{item.label}</button>)}
        </div>
        {!present.length ? <p className="cy-chart-empty">선택한 기간에 출역이 확인된 일보가 없습니다.</p> : <>
            <div className="cy-day-value">
                <span>{dateLabel(focus.date)}</span>
                {focus.row ? <b><ActivityValue key={key} value={focus.row[key]}
                    animate={tour.playing} /><small>{unit}</small></b> : <strong>출역 기록 없음</strong>}
            </div>
            <div className="cy-plot" data-bars={bars}>
                {[0, 1, 2, 3, 4].map(i => <div key={i} className="cy-plot-grid" style={{ bottom: i * 25 + '%' }}>
                    <span>{format(ceiling * i / 4)}</span>
                </div>)}
                <div className="cy-series-data" aria-hidden="true" key={key + count}>
                    {!bars && <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                        <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                            <stop stopColor="var(--series)" stopOpacity=".32" />
                            <stop offset="1" stopColor="var(--series)" stopOpacity="0" />
                        </linearGradient></defs>
                        {segments.map(segment => {
                            const start = x(segment[0].i);
                            const end = x(segment[segment.length - 1].i);
                            const path = 'M' + segment.map(({ row, i }) => x(i) + ' ' + y(row[key])).join(' L');
                            return <g key={segment[0].row.date}>
                                <path d={path + ' V100 H' + start + ' Z'} fill={'url(#' + gradient + ')'} />
                                {end > start && <path d={path} vectorEffect="non-scaling-stroke" fill="none"
                                    stroke="var(--series)" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round" />}
                            </g>;
                        })}
                    </svg>}
                    {present.map(({ row, i }) => <i className="cy-plot-marker" key={row.date} data-current={chosen === i}
                        style={{ left: x(i) + '%', height: (100 - y(row[key])) + '%', width: 56 / count + '%',
                            animationDelay: Math.round(i / count * 420) + 'ms' }} />)}
                    <div className="cy-plot-cursor" style={{ left: x(chosen) + '%' }} />
                </div>
                <input type="range" min={0} max={count - 1} step={1} value={chosen} aria-label={label + ' 날짜 선택'}
                    aria-valuetext={dateLabel(focus.date) + ' ' + (focus.row ? format(focus.row[key]) + unit : '출역 기록 없음')}
                    onPointerMove={event => {
                        if (event.pointerType !== 'mouse') return;
                        const bounds = event.currentTarget.getBoundingClientRect();
                        const index = Math.floor((event.clientX - bounds.left) / bounds.width * count);
                        setHovered(points[Math.min(count - 1, Math.max(0, index))].date);
                    }}
                    onPointerLeave={() => setHovered(undefined)}
                    onFocus={() => tour.setPaused(true)}
                    onChange={event => selectDate(points[Number(event.currentTarget.value)].date)} />
            </div>
            <div className="cy-live-dates">
                {[0, .33, .67, 1].map(ratio => <span key={ratio}>{points[Math.round((count - 1) * ratio)].date.slice(5).replace('-', '/')}</span>)}
            </div>
            <p>그래프에서 날짜를 선택하세요. 출역 기록이 없는 날은 비워 둡니다.</p>
        </>}
    </div>;
}

function PeriodSummary({ recent, count }: { recent: ActivityDay[]; count: number }) {
    const view = useActivityView<HTMLDivElement>();
    return <div ref={view.ref} className="cy-live-ring" data-animate={view.active}>
        <h3>기간 내 출역 실적</h3>
        <div className="cy-day-dial" role="img" aria-label={`${count}일 중 ${recent.length}일 출역 확인`}>
            <svg viewBox="0 0 110 110" aria-hidden="true">
                <circle cx="55" cy="55" r="46" stroke="#e5ebf3" />
                <circle cx="55" cy="55" r="46" stroke="#087c73" transform="rotate(-90 55 55)" pathLength="100"
                    strokeDasharray={`${recent.length / count * 100} 100`} />
            </svg>
            <div>출역일<strong><ActivityValue value={recent.length} animate={view.active} /><small> / {count}일</small></strong></div>
        </div>
        <dl>
            <div><dt>누적 출역</dt><dd><ActivityValue value={sum(recent, 'workers')} animate={view.active} suffix="인일" /></dd></div>
            <div><dt>누적 공수</dt><dd><ActivityValue value={sum(recent, 'manDays')} animate={view.active} suffix="공수" /></dd></div>
            <div><dt>출역 일보</dt><dd><ActivityValue value={sum(recent, 'reports')} animate={view.active} suffix="건" /></dd></div>
        </dl>
    </div>;
}

function MonthlyChart({ report }: { report: ActivityReport }) {
    const year = report.through.slice(0, 4);
    const annual = report.days.filter(row => row.date.startsWith(year));
    const months = Array.from({ length: 12 }, (_, index) =>
        sum(annual.filter(row => Number(row.date.slice(5, 7)) === index + 1), 'manDays'));
    const maximum = Math.max(...months, 1);
    const recorded = months.flatMap((value, i) => value > 0 ? [i] : []);
    const [hovered, setHovered] = useState<number>();
    const tour = useChartTour(recorded, recorded[recorded.length - 1] ?? 0, 3200, hovered !== undefined);
    const month = hovered ?? tour.index;

    return <div ref={tour.ref} className="cy-live-year" data-animate={tour.active}>
        <div>
            <h3>{year}년 누적 공수</h3>
            <strong><ActivityValue value={sum(annual, 'manDays')} animate={tour.active} /><small>공수</small></strong>
            <p>1월 1일부터 {dateLabel(report.through)}까지</p>
        </div>
        {annual.length ? <div className="cy-month-view">
            <div className="cy-live-subhead">
                <b>{month + 1}월　{months[month] ? <ActivityValue key={month} value={months[month]}
                    animate={tour.playing} suffix="공수" /> : '출역 기록 없음'}</b>
                <ChartControl title="월별 공수" tour={tour} />
            </div>
            <div className="cy-months" role="group" aria-label="월별 공수" onPointerLeave={() => setHovered(undefined)}>
                {months.map((total, i) => <button key={i} type="button" disabled={i + 1 > Number(report.through.slice(5, 7))}
                    aria-pressed={month === i} aria-label={`${i + 1}월 ${format(total)}공수`}
                    onClick={() => { setHovered(undefined); tour.select(i); }}
                    onPointerEnter={event => { if (event.pointerType === 'mouse' && total) setHovered(i); }}>
                    <i style={{ height: total / maximum * 100 + '%', animationDelay: i * 42 + 'ms' }} /><span>{i + 1}</span>
                </button>)}
            </div>
        </div> : <p>올해 출역 기록이 없습니다.</p>}
    </div>;
}

function ActivityCharts({ report }: { report: ActivityReport }) {
    const [count, setCount] = useState(14);
    const last = report.days[report.days.length - 1];
    const period = periodDays(report, count);
    const recent = period.flatMap(point => point.row ? [point.row] : []);
    if (!last) return <div className="cy-live-notice">현재 집계 범위에 출역이 확인된 일보가 없습니다.</div>;
    return <>
        <div className="cy-latest"><CalendarDays size={17} />최근 출역일 <b>{dateLabel(last.date)}</b>
            {last.date !== report.through && <span>{dateLabel(report.through)} 출역 기록 없음</span>}
        </div>
        <LatestStats last={last} period={period} />
        <div className="cy-period-head">
            <span>{dateLabel(period[0].date)} – {dateLabel(report.through)}</span>
            <div className="cy-period-keys" role="group" aria-label="집계 기간">
                {[7, 14, 30].map(days => <button type="button" key={days} aria-pressed={days === count}
                    onClick={() => setCount(days)}>{days}일</button>)}
            </div>
        </div>
        <div className="cy-live-charts">
            <DailyChart period={period} />
            <PeriodSummary count={count} recent={recent} />
        </div>
        <MonthlyChart report={report} />
        <details className="cy-live-note">
            <summary>집계 기준과 일별 수치 보기</summary>
            <p>청연이엔지 소속 현장의 출역일보를 기준으로 합니다. 외부팀 현장, 결근과 0공수는 제외합니다. 같은 날 여러 현장에 출역한 근로자는 한 명으로 세고, 각 기록의 공수는 합산합니다. 인일은 매일의 출역 인원을 더한 값입니다. 현장 소속은 매일 새벽 전체 집계 때 다시 확인합니다.</p>
            <table><caption>최근 {count}일 중 출역이 확인된 날짜</caption>
                <thead><tr><th>날짜</th><th>인원</th><th>공수</th><th>현장</th><th>팀</th><th>일보</th></tr></thead>
                <tbody>{[...recent].reverse().map(row => <tr key={row.date}><th scope="row">{row.date.slice(5)}</th>
                    <td>{row.workers}</td><td>{format(row.manDays)}</td><td>{row.sites}</td><td>{row.teams}</td><td>{row.reports}</td></tr>)}</tbody>
            </table>
        </details>
    </>;
}

export default function CompanyActivity({ feed }: { feed: ReturnType<typeof useCompanyActivity> }) {
    const { report, state, today, retry } = feed;
    const live = report && state === 'current' && report.through === today;
    const status = live ? '실시간 연결' : state === 'failed' ? '갱신 실패' : state === 'offline' ? '연결 대기'
        : state === 'loading' ? '집계 확인 중' : '이전 집계';
    return <section className="cy-live" aria-labelledby="cy-live-title" id="company-activity">
        <div className="cy-ops-inner">
            <div className="cy-live-head">
                <div>
                    <p>청연이엔지 · {feed.showPublicSource ? '운영 사이트 공개 집계' : '출역일보 기준'}</p>
                    <h2 id="cy-live-title">현장 운영 현황</h2>
                </div>
                <div className="cy-live-state">
                    <span role="status" data-live={!!live}>{status}</span>
                    {report && <time dateTime={new Date(report.updatedAt).toISOString()}>{timeLabel(report.updatedAt)} 갱신 · 한국 시간</time>}
                </div>
            </div>
            {state === 'failed' || state === 'offline' ? <div className="cy-live-notice">
                <span>{report ? '연결이 끊겨 마지막으로 확인한 집계를 표시합니다.' : '현재 집계를 불러올 수 없습니다.'}</span>
                <button type="button" onClick={retry}><RefreshCw size={15} />다시 확인</button>
            </div> : null}
            {report ? <ActivityCharts key={report.through.slice(0, 4)} report={report} />
                : state === 'loading' && <div className="cy-live-notice">청연 현장의 출역 기록을 확인하고 있습니다.</div>}
        </div>
    </section>;
}
