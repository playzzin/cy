import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Calculator, ChevronDown, Download, MapPin, RefreshCw, Search, SlidersHorizontal, Users } from 'lucide-react';
import MonthNavigator from '../../components/common/MonthNavigator';
import { useAuth } from '../../contexts/AuthContext';
import { getKoreanDateKey } from '../../utils/koreanBusinessDate';
import { loadTaxDeductions } from './utils/loadTaxDeductions';
import {
    COLUMN_LABELS, GROUP_LABELS, MIN_DAYS, describePayrollRates, groupDeductions, summarizeDeductions,
    type Amounts, type DeductionReport, type DeductionRow, type GroupBy,
} from './utils/taxDeductionReport';
import TaxDeductionGuide from './TaxDeductionGuide';
import './TaxDeductionPage.css';

const won = (n: number) => n.toLocaleString('ko-KR');
const fields = Object.keys(GROUP_LABELS) as GroupBy[];
const icons = { client: Building2, site: MapPin, team: Users };
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

function AmountDetail({ a }: { a: Amounts }) {
    return (
        <dl className="tdm-breakdown">
            {[
                ['국민연금', a.pension], ['건강보험', a.health], ['장기요양', a.care], ['고용보험', a.employment],
                ['소득세', a.incomeTax], ['지방소득세', a.residentTax],
            ].map(([title, value]) => (
                <div key={title}><dt>{title}</dt><dd>{won(Number(value))}</dd></div>
            ))}
        </dl>
    );
}

function WorkerDetail({ row }: { row: DeductionRow }) {
    return <details className="tdm-worker">
        <summary>
            <span className="tdm-person"><b>{row.worker.name}</b><small>{row.source} 기준</small></span>
            <span className="tdm-place">{row.client.name} / {row.site.name} / {row.team.name}</span>
            <span>현장 {row.days}일{row.days !== row.dates.length && ' (팀 ' + row.dates.length + '일)'}</span>
            <span>노무비 {won(row.amounts.gross)}원</span>
            <strong>공제 {won(row.amounts.deduction)}원</strong><ChevronDown size={16} />
        </summary>
        <div className="tdm-worker-info">
            <p>근무일 {row.dates.map(d => Number(d.slice(-2))).join(', ')}일 / {won(row.manDay)}공수</p>
            <AmountDetail a={row.amounts} />
            <div className="tdm-detail-totals">급여 공제 합계 <b>{won(row.amounts.deduction)}원</b></div>
        </div>
    </details>;
}

function ReportGroup({ group }: { group: ReturnType<typeof groupDeductions>[number] }) {
    const [open, setOpen] = useState(false);
    const { item, totals, entries, workers } = group;
    return <section className="tdm-group">
        <button type="button" className="tdm-line" onClick={() => setOpen(!open)} aria-expanded={open}>
            <span className="tdm-name"><ChevronDown size={17} /><b>{item.name}</b></span>
            <span className="tdm-count">{workers}명</span>
            <span><small>대상 노무비</small>{won(totals.gross)}</span>
            <span><small>근로자 보험료</small>{won(totals.insurance)}</span>
            <span><small>원천세</small>{won(totals.tax)}</span>
            <strong><small>급여 공제 합계</small>{won(totals.deduction)}</strong>
        </button>
        {open && <div className="tdm-expanded">
            <AmountDetail a={totals} />
            <div className="tdm-worker-title">근로자별 내역 <small>이름을 누르면 근무일과 항목별 금액을 볼 수 있습니다.</small></div>
            {entries.map(row => <WorkerDetail key={row.key} row={row} />)}
        </div>}
    </section>;
}

function DeductionResults({ report, month }: { report: DeductionReport; month: string }) {
    const [params, setParams] = useSearchParams();
    const by = fields.find(field => field === params.get('groupBy')) ?? 'client';
    const filter = useMemo(() => ({
        client: params.get('clientId') ?? '', site: params.get('siteId') ?? '', team: params.get('teamId') ?? '',
    }), [params]);
    const setOption = (name: string, value: string) => {
        const next = new URLSearchParams(params);
        if (value) next.set(name, value);
        else next.delete(name);
        setParams(next, { replace: true });
    };
    const [search, setSearch] = useState('');
    const [exportState, setExportState] = useState<'idle' | 'busy' | 'failed'>('idle');

    // Eligibility belongs to the whole month. Filtering must only change which shares are visible.
    const options = useMemo(() => {
        const choices = (field: GroupBy) => Array.from(new Map(report.rows.map(row =>
            [row[field].id, row[field].name] as const))).sort((a, b) => a[1].localeCompare(b[1], 'ko'));
        return { client: choices('client'), site: choices('site'), team: choices('team') };
    }, [report.rows]);
    const rows = useMemo(() => report.rows.filter(row =>
        fields.every(key => !filter[key] || row[key].id === filter[key]) &&
        row.worker.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
    ), [report.rows, filter, search]);
    const groups = useMemo(() => groupDeductions(rows, by), [rows, by]);
    const { totals, workers } = useMemo(() => summarizeDeductions(rows), [rows]);
    const reset = () => { setParams({ yearMonth: month, groupBy: by }, { replace: true }); setSearch(''); };
    const download = async () => {
        setExportState('busy');
        try {
            const { exportTaxDeductions } = await import('./utils/taxDeductionExport');
            await exportTaxDeductions(month, by, rows, report.config.insuranceConfig);
            setExportState('idle');
        } catch {
            setExportState('failed');
        }
    };
    const [filtersOpen, setFiltersOpen] = useState(false);
    const filterCount = fields.filter(key => filter[key]).length + Number(Boolean(search.trim()));
    const { warning } = describePayrollRates(month, report.config.insuranceConfig);

    return <>
        <TaxDeductionGuide month={month} report={report} rows={rows} totals={totals} workers={workers} />
        <button className="tdm-action tdm-filter-toggle" type="button" aria-expanded={filtersOpen}
            aria-label={filterCount ? `조회 조건 ${filterCount}개 적용 중` : '조회 조건'}
            aria-controls="tdm-filter-fields" onClick={() => setFiltersOpen(value => !value)}>
            <SlidersHorizontal size={15} /><span><span className="tdm-filter-prefix">조회 </span>조건</span>
            {filterCount > 0 && <b>{filterCount}</b>}
        </button>
        <div className="tdm-filters" id="tdm-filter-fields">
            {fields.map(key => <label key={key}>{COLUMN_LABELS[key]}
                <select value={filter[key]} onChange={e => setOption(key + 'Id', e.target.value)}>
                    <option value="">전체 {GROUP_LABELS[key]}</option>
                    {filter[key] && !options[key].some(([id]) => id === filter[key]) && <option value={filter[key]}>선택한 {GROUP_LABELS[key]} (대상 없음)</option>}
                    {options[key].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
            </label>)}
            <label>근로자<span className="tdm-search"><Search size={16} />
                <input type="search" placeholder="이름 검색" value={search} onChange={e => setSearch(e.target.value)} />
            </span></label>
            <button className="tdm-action" type="button" onClick={reset}>조건 초기화</button>
        </div>
        {report.missing > 0 && <p role="alert" className="tdm-alert">현장, 단가 또는 저장된 근무 내역을 확인할 수 없는 자료 {report.missing}건을 제외했습니다. 통합급여에서 확인하세요.</p>}
        <div className="tdm-totals" aria-live="polite">
            <div className="tdm-main"><span>급여 공제 합계 <b>{workers}명</b></span><strong>{won(totals.deduction)}<small>원</small></strong></div>
            <div><span>근로자 보험료</span><strong>{won(totals.insurance)}<small>원</small></strong></div>
            <div><span>원천세</span><strong>{won(totals.tax)}<small>원</small></strong></div>
        </div>
        {warning && rows.length > 0 && <p className="tdm-alert">{warning}</p>}

        <div className="tdm-box">
            <div className="tdm-tools">
                <div className="tdm-tabs" role="group" aria-label="집계 기준">
                    {fields.map(key => {
                        const Icon = icons[key];
                        return <button type="button" key={key} aria-pressed={by === key} onClick={() => setOption('groupBy', key)}>
                            <Icon size={16} />{GROUP_LABELS[key]}별
                        </button>;
                    })}
                </div>
                <span>대상 노무비 {won(totals.gross)}원</span>
                <button type="button" className="tdm-action" disabled={!rows.length || exportState === 'busy'} onClick={download}>
                    <Download size={15} />{exportState === 'busy' ? '준비 중' : '엑셀 저장'}
                </button>
            </div>
            {exportState === 'failed' && <p role="alert" className="tdm-alert">엑셀 파일을 만들지 못했습니다. 다시 시도하세요.</p>}
            {groups.length ? <>
                <div className="tdm-line tdm-labels">
                    <span>{COLUMN_LABELS[by]}</span><span>인원</span><span>대상 노무비</span><span>근로자 보험료</span>
                    <span>원천세</span><span>급여 공제 합계</span>
                </div>
                {groups.map(group => <ReportGroup key={by + ':' + group.item.id} group={group} />)}
            </> : <div className="tdm-message" role="status">
                {report.rows.length ? '조회 조건에 맞는 근로자가 없습니다.' : '이 달에는 8일 이상 근무한 노무 내역이 없습니다.'}
                {(search || fields.some(key => filter[key])) && <button className="tdm-action" type="button" onClick={reset}>전체 보기</button>}
            </div>}
        </div>
        {report.below > 0 && <p className="tdm-foot">월 전체 근로자별 현장 내역 중 실근로일 {MIN_DAYS}일 미만 {report.below}건은 제외했습니다.</p>}
    </>;
}

function ReportLoader({ month }: { month: string }) {
    const [report, setReport] = useState<DeductionReport>();
    const [error, setError] = useState('');
    useEffect(() => {
        const controller = new AbortController();
        loadTaxDeductions(month, controller.signal).then(data => {
            if (!controller.signal.aborted && data) setReport(data);
        }).catch(reason => {
            if (!controller.signal.aborted) setError(reason?.code === 'permission-denied'
                ? '급여 정산 조회 권한이 필요합니다.'
                : '급여 자료를 불러오지 못했습니다. 새로고침을 눌러 다시 조회하세요.');
        });
        return () => controller.abort();
    }, [month]);
    if (error) return <div className="tdm-message" role="alert">{error}</div>;
    if (!report) return <div className="tdm-message" role="status">급여 자료를 불러오는 중입니다.</div>;
    return <DeductionResults report={report} month={month} />;
}

export default function TaxDeductionPage() {
    const { currentUser } = useAuth();
    const [params, setParams] = useSearchParams();
    const raw = params.get('yearMonth') ?? '';
    const month = monthPattern.test(raw) ? raw : getKoreanDateKey().slice(0, 7);
    const [revision, setRevision] = useState(0);
    function changeMonth(yearMonth: string) {
        if (!monthPattern.test(yearMonth)) return;
        const next = new URLSearchParams(params);
        next.set('yearMonth', yearMonth);
        setParams(next, { replace: true });
    }
    return <div className="tdm-page">
        <div className="tdm-content">
            <header className="tdm-header">
                <div className="tdm-title"><span><Calculator size={21} /></span>
                    <div><h1>세금공제관리</h1><p>현장별 실근로일 {MIN_DAYS}일 이상 / 급여 공제 예상액</p></div>
                </div>
                <div className="tdm-month">
                    <MonthNavigator value={month} onChange={changeMonth}
                        valueControl={<input type="month" aria-label="근무월" value={month} onChange={e => changeMonth(e.target.value)} />} />
                    <button className="tdm-action tdm-refresh" type="button" aria-label="새로고침" title="새로고침"
                        onClick={() => setRevision(r => r + 1)}><RefreshCw size={16} /><span>새로고침</span></button>
                </div>
            </header>
            {currentUser?.uid && <ReportLoader key={JSON.stringify([currentUser.uid, month, revision])} month={month} />}
        </div>
    </div>;
}
