import { useTeamMobile } from '../team-mobile/TeamMobileUI';
import React, { useEffect, useId, useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, Users, ZoomIn, ZoomOut } from 'lucide-react';
import type { DailyReportWorkerRow } from '../../services/dailyReportService';
import ResponsiveDetailDialog from '../common/ResponsiveDetailDialog';
import { resolveReportPayType } from '../../utils/payType';
import { groupWorkTeams, recordedWorkTeam, workTeamStyle, WorkHistoryTeam } from './workHistoryTeams';
import './WorkerWorkHistory.css';

type Props = { rows: DailyReportWorkerRow[]; month: string; loading: boolean; error: string; teams?: WorkHistoryTeam[] }
    & ({ workerName: string; siteName?: never } | { siteName: string; workerName?: never });
const number = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
export const workHistoryAmount = (row: DailyReportWorkerRow) => {
    if (row.isSiteSupport) return 0;
    const calculated = number(row.manDay) * number(row.unitPrice);
    return calculated > 0 ? calculated : number(row.amount);
};
const money = (value: number) => `${Math.round(value).toLocaleString('ko-KR')}원`;
const days = (value: number) => value.toLocaleString('ko-KR', { maximumFractionDigits: 4 });
const workerCount = (rows: DailyReportWorkerRow[]) => new Set(rows.map(row => row.workerId || row.workerName || row.name)).size;
const EMPTY_TEAMS: WorkHistoryTeam[] = [];
const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

function SiteWorkDayDetails({ rows, teams }: { rows: DailyReportWorkerRow[]; teams: WorkHistoryTeam[] }) {
    const groups = groupWorkTeams(rows, teams);
    const entries = rows.map((row, index) => ({ row, index, teamKey: recordedWorkTeam(row, teams).key }));
    const hasVisibleWages = rows.some(row => !row.isSiteSupport);
    const hasHiddenWages = rows.some(row => row.isSiteSupport);
    if (rows.length === 0) return <div className="work-day__empty">
        <CalendarDays size={32} aria-hidden="true" /><h3>등록된 출력일보가 없습니다</h3>
        <p>해당 날짜의 근무내역이 없습니다.</p>
    </div>;

    return <div className="work-day">
        <section className="work-day__summary" aria-label="일일 출력 요약">
            <dl className="work-day__stats">
                <div><dt>총 공수</dt><dd>{days(rows.reduce((sum, row) => sum + number(row.manDay), 0))}<small>공수</small></dd></div>
                <div><dt>투입 인원</dt><dd>{workerCount(rows)}<small>명</small></dd></div>
                <div><dt>참여 팀</dt><dd>{groups.length}<small>개</small></dd></div>
            </dl>
            {hasVisibleWages && <div className="work-day__wage-total"><span>{hasHiddenWages ? '조회 가능 노무비' : '총 노무비'}</span>
                <strong>{money(rows.reduce((sum, row) => sum + workHistoryAmount(row), 0))}</strong></div>}
        </section>
        <div className="work-day__section-title"><h3><Users size={16} aria-hidden="true" />팀별 작업 내역</h3><span>작업 기록 {rows.length}건</span></div>
        <div className="work-day__groups">{groups.map(team => <section key={team.key} className="work-day__team"
            style={workTeamStyle(team.color) as React.CSSProperties} aria-label={`${team.name} 출력 내역`}>
            <header className="work-day__team-header">
                <div className="work-day__team-identity"><span className="work-day__team-dot" aria-hidden="true" />
                    <div><h3>{team.name}</h3><p><span className="work-day__team-badge">{team.support ? '지원팀' : '현장팀'}</span><span>작업자 {team.workers.size}명</span></p></div>
                </div>
                <div className="work-day__team-total"><span>팀 합계</span><strong>{days(team.manDay)}<small>공수</small></strong></div>
            </header>
            <div className="work-day__workers">{entries.filter(entry => entry.teamKey === team.key).map(({ row, index }) => {
                const name = row.workerName || row.name || '작업자 미지정';
                return <article key={`${row.reportId}-${index}`} className="work-day__worker" aria-label={`${name} 작업 내역`}>
                    <header className="work-day__worker-header"><span className="work-day__avatar" aria-hidden="true">{name.slice(0, 1)}</span>
                        <h4>{name}</h4><span className="work-day__man-day">{days(number(row.manDay))}<small>공수</small></span></header>
                    {!row.isSiteSupport && <dl className="work-day__pay">
                        <div><dt>단가</dt><dd>{money(number(row.unitPrice))}</dd></div>
                        <div><dt>금액</dt><dd>{money(workHistoryAmount(row))}</dd></div>
                    </dl>}
                    <dl className="work-day__meta">
                        <div><dt>현장소속팀</dt><dd>{row.responsibleTeamName || row.teamName || '-'}</dd></div>
                        {!row.isSiteSupport && <div><dt>급여방식</dt><dd>{resolveReportPayType(row) || '-'}</dd></div>}
                        {row.workContent && <div className="work-day__content"><dt>작업내용</dt><dd>{row.workContent}</dd></div>}
                    </dl>
                </article>;
            })}</div>
        </section>)}</div>
    </div>;
}

export default function WorkerWorkHistory({ rows, month, workerName, siteName, loading, error, teams = EMPTY_TEAMS }: Props) {
    const mobile = useTeamMobile();
    const isSite = siteName !== undefined;
    const canChooseView = isSite || mobile;
    const subjectName = siteName ?? workerName;
    const title = isSite ? '출력일보' : '근무내역';
    const [selectedMode, setMode] = useState<'calendar' | 'list' | null>(null);
    const mode = canChooseView ? selectedMode ?? (mobile ? 'list' : 'calendar') : 'calendar';
    const [selectedDate, setSelectedDate] = useState('');
    const [expandedDate, setExpandedDate] = useState('');
    const [largeDays, setLargeDays] = useState(false);
    const enlarged = mobile && isSite && largeDays;
    const id = useId();
    useEffect(() => { setSelectedDate(''); setExpandedDate(''); }, [month, subjectName, loading, error]);
    const grouped = useMemo(() => {
        const result = new Map<string, DailyReportWorkerRow[]>();
        rows.filter(row => !row.isEmptyReport && row.date?.startsWith(`${month}-`)).forEach(row => result.set(row.date, [...(result.get(row.date) || []), row]));
        return result;
    }, [rows, month]);
    const visibleRows = Array.from(grouped.values()).flat();
    const totalDays = visibleRows.reduce((sum, row) => sum + number(row.manDay), 0);
    const totalAmount = visibleRows.reduce((sum, row) => sum + workHistoryAmount(row), 0);
    const hasRedactedWages = visibleRows.some(row => row.isSiteSupport);
    const supportDays = visibleRows.filter(row => recordedWorkTeam(row, teams).support).reduce((sum, row) => sum + number(row.manDay), 0);
    const hasOwnRows = visibleRows.some(row => !row.isSiteSupport);
    const monthTeams = groupWorkTeams(visibleRows, teams);
    const teamNumbers = new Map(monthTeams.map((team, index) => [team.key, index + 1]));
    const [year, monthNumber] = month.split('-').map(Number);
    const offset = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7;
    const dayCount = new Date(year, monthNumber, 0).getDate();
    const cellCount = Math.ceil((offset + dayCount) / 7) * 7;
    const selectedRows = grouped.get(selectedDate) || [];
    const today = new Date();
    const todayDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    return <section className={`worker-history${isSite ? '' : ' worker-history--personal'}`} aria-label={isSite ? '현장 출력일보' : '작업자 근무내역'}>
        <header className="worker-history__header"><h3>{title}</h3>
            {!loading && !error && <p>{grouped.size}일 · <strong>{days(totalDays)}공수</strong>
                {mode === 'list' && supportDays > 0 && <span className="worker-history__support-total"> · 지원 {days(supportDays)}공수 포함</span>}
                {hasOwnRows && <> · {hasRedactedWages ? '조회 가능 노무비 ' : ''}{money(totalAmount)}</>}</p>}
        </header>
        {canChooseView && <div role="tablist" aria-label={`${title} 보기 방식`} className="worker-history__tabs">
            {(['calendar', 'list'] as const).map(value => <button key={value} type="button" role="tab" id={`${id}-${value}`}
                aria-selected={mode === value} aria-controls={`${id}-panel`} onClick={() => setMode(value)}>{value === 'calendar' ? '달력보기' : '목록보기'}</button>)}
        </div>}
        <div role={canChooseView ? 'tabpanel' : 'region'} id={`${id}-panel`} aria-labelledby={canChooseView ? `${id}-${mode}` : undefined} aria-label={canChooseView ? undefined : '근무내역 달력'}>
            {loading ? <p role="status">{title}{isSite ? '를' : '을'} 불러오는 중입니다.</p> : error ? <p role="alert">{error}</p> : mode === 'calendar' ? <>
                <div className="worker-history__calendar-heading"><div><h4>{year}년 {monthNumber}월</h4>
                    <p className="worker-history__hint">{isSite ? '팀별 공수를 한눈에 확인하고 날짜를 눌러 작업자 내역을 보세요.' : '날짜를 누르면 현장과 금액을 자세히 볼 수 있습니다.'}</p></div>
                    <span className="worker-history__month-total">월 합계 <strong>{days(totalDays)}</strong> 공수</span>
                    {mobile && isSite && <button type="button" className="worker-history__zoom" aria-controls={`${id}-calendar`}
                        onClick={() => setLargeDays(value => !value)}>
                        {enlarged ? <ZoomOut size={18} aria-hidden /> : <ZoomIn size={18} aria-hidden />}
                        {enlarged ? '한 달 보기' : '달력 크게 보기'}
                    </button>}
                </div>
                {isSite && monthTeams.length > 0 && <ul className="worker-history__legend" aria-label="팀별 색상과 월 공수">
                    {monthTeams.map(team => <li key={team.key} style={workTeamStyle(team.color) as React.CSSProperties}>
                        <i aria-hidden="true" /><span className="worker-history__team-number">#{teamNumbers.get(team.key)}</span>
                        <span>{team.name}</span><strong>{days(team.manDay)}공수</strong>
                    </li>)}
                </ul>}
                <div className={`worker-history__calendar${enlarged ? ' worker-history__calendar--large' : ''}`} id={`${id}-calendar`} aria-label={`${subjectName}의 ${month} 출력일보 달력`}>
                    {!enlarged && WEEKDAYS.map((day, index) => <span className={`worker-history__weekday${index === 5 ? ' worker-history__saturday' : index === 6 ? ' worker-history__sunday' : ''}`} key={day}>{day}</span>)}
                    {Array.from({ length: cellCount }, (_, index) => {
                        const day = index - offset + 1;
                        if (day < 1 || day > dayCount) return enlarged ? null : <span key={index} className="worker-history__blank" />;
                        const date = `${month}-${String(day).padStart(2, '0')}`;
                        const entries = grouped.get(date) || [];
                        const sum = entries.reduce((value, row) => value + number(row.manDay), 0);
                        const sites = Array.from(new Set(entries.map(row => row.siteName || '현장 미지정')));
                        const dayClass = ['worker-history__day', entries.length ? 'worker-history__day--worked' : '',
                            date === todayDate ? 'worker-history__day--today' : '', index % 7 === 5 ? 'worker-history__saturday' : index % 7 === 6 ? 'worker-history__sunday' : ''].filter(Boolean).join(' ');
                        return <button type="button" key={index} className={dayClass} aria-current={date === todayDate ? 'date' : undefined}
                            aria-label={`${date}${enlarged ? ` ${WEEKDAYS[index % 7]}요일` : ''} 근무내역${entries.length ? ` ${days(sum)}공수` : ' 없음'}`} onClick={() => setSelectedDate(date)}>
                            <span className="worker-history__day-number">{day}{enlarged && `일 (${WEEKDAYS[index % 7]})`}{date === todayDate && <span className="worker-history__today-label">오늘</span>}</span>
                            {entries.length > 0 && <><span className="worker-history__day-total"><strong>{days(sum)}</strong><small>공수</small></span>
                                <small className="worker-history__day-count">{isSite ? `${workerCount(entries)}명` : sites.length > 1 ? `${sites.length}개 현장` : sites[0]}</small>
                                {isSite && <span className="worker-history__day-teams">{groupWorkTeams(entries, teams).map(team => <span key={team.key}
                                    className="worker-history__day-team" style={workTeamStyle(team.color) as React.CSSProperties}
                                    title={`${team.name} ${days(team.manDay)}공수`}>
                                    <span className="worker-history__team-number">#{teamNumbers.get(team.key)}</span>
                                    <span className="worker-history__team-name">{team.name}</span><b>{days(team.manDay)}</b>
                                </span>)}</span>}</>}
                            {entries.length === 0 && <span className="worker-history__no-work" aria-hidden="true">—</span>}
                        </button>;
                    })}
                </div>
            </> : grouped.size === 0 ? <p>선택한 기간의 근무내역이 없습니다.</p> : <>
                <div className="worker-history__list-heading"><div><h4>{year}년 {monthNumber}월</h4>
                    <p className="worker-history__hint">{isSite ? '날짜를 펼치면 팀·작업자별 공수를 확인할 수 있습니다.' : '날짜를 펼치면 현장별 근무내역을 확인할 수 있습니다.'}</p></div>
                    <span className="worker-history__list-order">최신 날짜순 · {grouped.size}일</span></div>
                <div className="worker-history__list">
                    {Array.from(grouped.entries()).sort(([a], [b]) => b.localeCompare(a)).map(([date, entries]) => {
                        const dayTeams = isSite ? groupWorkTeams(entries, teams) : [];
                        const weekday = new Date(year, monthNumber - 1, Number(date.slice(8))).getDay();
                        const isToday = date === todayDate;
                        const isExpanded = expandedDate === date;
                        const triggerId = `${id}-trigger-${date}`;
                        const panelId = `${id}-date-${date}`;
                        return <article key={date} className={`worker-history__date${isToday ? ' worker-history__date--today' : ''}`} aria-label={`${date} 출력 내역`}>
                            <button type="button" className="worker-history__row" id={triggerId} aria-expanded={isExpanded} aria-controls={panelId}
                                onClick={() => setExpandedDate(current => current === date ? '' : date)} aria-label={`${date} 근무내역`}>
                                <time dateTime={date} className={`worker-history__date-tile${weekday === 6 ? ' worker-history__saturday' : weekday === 0 ? ' worker-history__sunday' : ''}`}>
                                    <small>{monthNumber}월</small><strong>{Number(date.slice(8))}</strong></time>
                                <span className="worker-history__date-summary"><span className="worker-history__date-title">{['일', '월', '화', '수', '목', '금', '토'][weekday]}요일
                                    {isToday && <span className="worker-history__list-today">오늘</span>}</span>
                                    <span className="worker-history__date-meta">{isSite ? `${dayTeams.length}개 팀 · 작업자 ${workerCount(entries)}명` : Array.from(new Set(entries.map(row => row.siteName || '현장 미지정'))).join(' · ')}</span>
                                    <span className="worker-history__accordion-hint">{isExpanded ? '내역 접기' : '내역 펼치기'}</span></span>
                                <span className="worker-history__date-amount"><span className="worker-history__daily-total"><small>일 합계</small><span><strong>{days(entries.reduce((sum, row) => sum + number(row.manDay), 0))}</strong>공수</span></span>
                                    {entries.some(row => !row.isSiteSupport) && <span className="worker-history__daily-wage"><small>{hasRedactedWages ? '조회 가능 노무비' : '노무비'}</small>{' '}<strong>{money(entries.reduce((sum, row) => sum + workHistoryAmount(row), 0))}</strong></span>}</span>
                                <ChevronDown className="worker-history__chevron" size={18} aria-hidden="true" />
                            </button>
                            <div id={panelId} role="region" aria-labelledby={triggerId} hidden={!isExpanded} className="worker-history__accordion-panel">
                            {isExpanded && <>{isSite ? <ul className="worker-history__teams" aria-label={`${date} 팀별 공수`}>{dayTeams.map(team => <li className="worker-history__team-card" key={team.key} style={workTeamStyle(team.color) as React.CSSProperties}>
                                <div className="worker-history__team-heading"><div><strong><i aria-hidden="true" />{team.name}</strong>
                                    <span className="worker-history__team-meta"><span className={team.support ? 'worker-history__badge worker-history__badge--support' : 'worker-history__badge'}>{team.support ? '지원팀' : '내 팀'}</span><span>{team.workers.size}명</span></span></div>
                                    <b>{days(team.manDay)}<small>공수</small></b></div>
                                <ul className="worker-history__members" aria-label={`${team.name} 작업자 공수`}>{[...team.workers.values()].map(worker => <li key={worker.key}><span>{worker.name}</span><strong>{days(worker.manDay)}공수</strong></li>)}</ul>
                            </li>)}</ul> : <ul className="worker-history__sites" aria-label={`${date} 현장별 근무내역`}>{entries.map((row, index) => <li key={`${row.reportId}-${index}`}>
                                <span>{row.siteName || '현장 미지정'}</span><strong>{days(number(row.manDay))}공수</strong>
                            </li>)}</ul>}
                                <div className="worker-history__accordion-actions"><button type="button" onClick={() => setSelectedDate(date)} aria-label={`${date} 근무 상세`}>상세 내역 보기 <span aria-hidden="true">↗</span></button></div>
                            </>}
                            </div>
                        </article>;
                    })}
                </div>
            </>}
        </div>
        <ResponsiveDetailDialog mobileBreakpoint={mobile ? 768 : 640} open={!!selectedDate && !loading && !error} onOpenChange={open => { if (!open) setSelectedDate(''); }}
            className={isSite ? 'work-day-dialog' : undefined}
            title={`${selectedDate} ${title}`} description={`${subjectName} · ${selectedRows.length}건`}>
            {isSite ? <SiteWorkDayDetails rows={selectedRows} teams={teams} /> : selectedRows.length === 0 ? <p>해당 날짜의 근무내역이 없습니다.</p> : selectedRows.map((row, index) => <article className="worker-history__detail" key={`${row.reportId}-${index}`}>
                <h4>{row.siteName || '현장 미지정'}</h4><dl>
                    <div><dt>공수</dt><dd>{days(number(row.manDay))}공수</dd></div>
                    {!row.isSiteSupport && <><div><dt>단가</dt><dd>{money(number(row.unitPrice))}</dd></div>
                    <div><dt>금액</dt><dd>{money(workHistoryAmount(row))}</dd></div></>}
                    <div><dt>현장소속팀</dt><dd>{row.responsibleTeamName || row.teamName || '-'}</dd></div>
                    <div><dt>소속팀</dt><dd>{row.workerTeamName || '-'}</dd></div>
                    {row.workContent && <div><dt>작업내용</dt><dd>{row.workContent}</dd></div>}
                </dl>
            </article>)}
        </ResponsiveDetailDialog>
    </section>;
}
