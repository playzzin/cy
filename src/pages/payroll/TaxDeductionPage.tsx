import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Calculator, ChevronDown, Download, Info, MapPin, RefreshCw, Search, Users } from 'lucide-react';
import MonthNavigator from '../../components/common/MonthNavigator';
import { useAuth } from '../../contexts/AuthContext';
import { getKoreanDateKey } from '../../utils/koreanBusinessDate';
import { loadTaxDeductions } from './utils/loadTaxDeductions';
import {
    COLUMN_LABELS, GROUP_LABELS, MIN_DAYS, describePayrollRates, employerDefaults, groupDeductions, summarizeDeductions, withEmployerRates,
    type Amounts, type DeductionReport, type DeductionRow, type EmployerRates, type GroupBy,
} from './utils/taxDeductionReport';
import './TaxDeductionPage.css';

const won = (n: number) => n.toLocaleString('ko-KR');
const fields = Object.keys(GROUP_LABELS) as GroupBy[];
const icons = { client: Building2, site: MapPin, team: Users };
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const cost = (a: Amounts, rates: EmployerRates | null) => rates ? won(a.employer) : '요율 확인';

function AmountDetail({ a, rates }: { a: Amounts; rates: EmployerRates | null }) {
    return (
        <dl className="tdm-breakdown">
            {[
                ['국민연금', a.pension], ['건강보험', a.health], ['장기요양', a.care], ['고용보험', a.employment],
                ['소득세', a.incomeTax], ['지방소득세', a.residentTax],
            ].map(([title, value]) => (
                <div key={title}><dt>{title}</dt><dd>{won(Number(value))}</dd></div>
            ))}
            {rates && <>
                <div className="tdm-extra"><dt>회사 고용안정 등</dt><dd>{won(a.training)}</dd></div>
                <div className="tdm-extra"><dt>회사 산재보험</dt><dd>{won(a.accident)}</dd></div>
            </>}
        </dl>
    );
}

function WorkerDetail({ row, rates }: { row: DeductionRow; rates: EmployerRates | null }) {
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
            <AmountDetail a={row.amounts} rates={rates} />
            <div className="tdm-detail-totals">
                <span>급여 공제 <b>{won(row.amounts.deduction)}원</b></span>
                <span>회사 별도 부담 <b>{cost(row.amounts, rates)}{rates && '원'}</b></span>
            </div>
        </div>
    </details>;
}

function ReportGroup({ group, rates }: { group: ReturnType<typeof groupDeductions>[number]; rates: EmployerRates | null }) {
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
            <span className="tdm-employer"><small>회사 별도 부담</small>{cost(totals, rates)}</span>
        </button>
        {open && <div className="tdm-expanded">
            <AmountDetail a={totals} rates={rates} />
            <div className="tdm-worker-title">근로자별 내역 <small>이름을 누르면 근무일과 항목별 금액을 볼 수 있습니다.</small></div>
            {entries.map(row => <WorkerDetail key={row.key} row={row} rates={rates} />)}
        </div>}
    </section>;
}

function readRate(input: string) {
    if (!/^\d{1,3}(?:\.\d{1,4})?$/.test(input) || Number(input) > 100) return null;
    return Number(input);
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
    const defaults = employerDefaults(month);
    const [training, setTraining] = useState(String(defaults?.training ?? ''));
    const [accident, setAccident] = useState(String(defaults?.accident ?? ''));
    const rates = useMemo(() => {
        const t = readRate(training);
        const a = readRate(accident);
        return t === null || a === null ? null : { training: t, accident: a };
    }, [training, accident]);

    // Eligibility belongs to the whole month. Filtering must only change which shares are visible.
    const options = useMemo(() => {
        const choices = (field: GroupBy) => Array.from(new Map(report.rows.map(row =>
            [row[field].id, row[field].name] as const))).sort((a, b) => a[1].localeCompare(b[1], 'ko'));
        return { client: choices('client'), site: choices('site'), team: choices('team') };
    }, [report.rows]);
    const rows = useMemo(() => report.rows.filter(row =>
        fields.every(key => !filter[key] || row[key].id === filter[key]) &&
        row.worker.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
    ).map(row => withEmployerRates(row, rates)), [report.rows, filter, search, rates]);
    const groups = useMemo(() => groupDeductions(rows, by), [rows, by]);
    const { totals, workers } = useMemo(() => summarizeDeductions(rows), [rows]);
    const reset = () => { setParams({ yearMonth: month, groupBy: by }, { replace: true }); setSearch(''); };
    const download = async () => {
        setExportState('busy');
        try {
            const { exportTaxDeductions } = await import('./utils/taxDeductionExport');
            await exportTaxDeductions(month, by, rows, rates, report.config.insuranceConfig);
            setExportState('idle');
        } catch {
            setExportState('failed');
        }
    };
    const { applied, warning } = describePayrollRates(month, report.config.insuranceConfig);

    return <>
        <div className="tdm-filters">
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
            <div className="tdm-cost"><span>회사 별도 부담 예상</span><strong>{cost(totals, rates)}{rates && <small>원</small>}</strong></div>
        </div>
        {warning && rows.length > 0 && <p className="tdm-alert">{warning}</p>}
        <details className="tdm-rules" open={!rates && !defaults ? true : undefined}>
            <summary><Info size={15} />산정 기준과 회사 요율 {rates ? '' : '입력 필요'}<ChevronDown size={16} /></summary>
            <div>
                <p>근로자별로 한 달 동안 같은 현장과 발주사에서 일한 노무 일자를 셉니다. 같은 날 여러 번 일해도 하루로 세고, 팀이 바뀌면 각 팀의 노무비만 반영합니다.</p>
                <p>건설사는 통합DB의 현장에 등록된 발주사입니다. 현장에 발주사가 없으면 일보의 발주사를 사용합니다. 확정·지급한 급여는 저장된 발주사를 유지합니다.</p>
                <p>확정 및 지급 팀은 저장된 근무 내역, 그 외는 현재 일보를 사용합니다. 현재 통합급여 요율로 각 현장과 팀에서 계산한 예상액이라 공수 기준의 마감액과 다를 수 있습니다.</p>
                <p>{applied}입니다. 원천세에는 소득세와 지방소득세가 포함됩니다.</p>
                <p>회사 부담은 근로자 보험료와 같은 금액에 아래 두 항목을 더한 추정치입니다. 급여에서 빼지 않습니다. {defaults ? '초깃값은 2026년 건설업, 150명 미만, 회사 직접 납부 기준입니다.' : '해당 연도에 적용할 요율을 직접 입력해 주세요.'}</p>
                <div className="tdm-rate-fields">
                    <label>고용안정 등 (%)<input type="number" min="0" max="100" step="0.0001" value={training} onChange={e => setTraining(e.target.value)} /></label>
                    <label>산재보험 (%)<input type="number" min="0" max="100" step="0.0001" value={accident} onChange={e => setAccident(e.target.value)} /></label>
                    <small>이 화면에서만 적용됩니다.</small>
                </div>
                <p>8일 미만 근무의 고용보험, 연금 소득 기준 및 현장 합산 등은 포함하지 않습니다. 실제 공제 전에는 가입 자격과 공단 고지액을 대조하세요.</p>
            </div>
        </details>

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
                    <span>원천세</span><span>급여 공제 합계</span><span>회사 별도 부담</span>
                </div>
                {groups.map(group => <ReportGroup key={by + ':' + group.item.id} group={group} rates={rates} />)}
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
                    <button className="tdm-action" type="button" onClick={() => setRevision(r => r + 1)}><RefreshCw size={15} />새로고침</button>
                </div>
            </header>
            {currentUser?.uid && <ReportLoader key={JSON.stringify([currentUser.uid, month, revision])} month={month} />}
        </div>
    </div>;
}
