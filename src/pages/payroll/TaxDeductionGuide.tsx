import React, { useRef, useState } from 'react';
import { ChevronDown, CircleHelp, ExternalLink, X } from 'lucide-react';
import { floorLaborWon } from './utils/workEntryTax';
import { toNumber } from './utils/payrollAttendance';
import {
    calculateDeduction, describePayrollRates, MIN_DAYS, percentage,
    type Amounts, type DeductionReport, type DeductionRow,
} from './utils/taxDeductionReport';
import './TaxDeductionGuide.css';

type Props = {
    month: string;
    report: DeductionReport;
    rows: DeductionRow[];
    totals: Amounts;
    workers: number;
};

const tabs = ['대상·집계', '계산 과정', '공식 근거'] as const;
const won = (value: number) => value.toLocaleString('ko-KR', { maximumFractionDigits: 6 }) + '원';

function Summary({ report, totals, workers }: Pick<Props, 'report' | 'totals' | 'workers'>) {
    return <>
        <div className="tdg-total">
            <span>현재 조회 조건 · {workers}명</span>
            <strong>{won(totals.deduction)}</strong>
            <p>근로자 보험료 {won(totals.insurance)} + 원천세 {won(totals.tax)}</p>
        </div>
        <h3>누구를 포함하나요?</h3>
        <p>한 달 동안 근로자 한 명이 같은 발주사의 같은 현장에서 <b>서로 다른 날짜에 {MIN_DAYS}일 이상</b> 일한 노무 내역을 모읍니다. 월은 근무일 기준입니다. 일수로 판정하므로 공수 기준의 통합급여 마감 결과와 다를 수 있습니다.</p>
        <ul>
            <li>같은 날 0.5공수씩 두 번 일하면 근무일은 하루이고, 두 내역의 금액은 모두 더합니다. 8일간 매일 0.5공수면 총 4공수여도 대상입니다.</li>
            <li>같은 현장·발주사에서 A팀 5일, B팀 3일이 겹치지 않으면 두 팀 모두 대상입니다. 각 팀에는 해당 팀 노무비로 계산한 금액만 잡힙니다.</li>
            <li>현장이나 발주사가 다르면 일수를 나눠 셉니다. 현장별로 4일씩 일한 경우 두 현장 모두 이 목록에서 빠집니다.</li>
        </ul>
        <h3>어떤 자료를 사용하나요?</h3>
        <dl className="tdg-glossary">
            <div><dt>일보</dt><dd>미확정 팀은 일보의 작업자별 공수에 단가를 곱합니다. 작업자 행에 단가가 없으면 작업자 DB 단가를 씁니다. 지급 구분은 작업자 행, 일보, 현장 순으로 확인합니다. 이 중 ‘노무’로 분류된 건만 사용합니다.</dd></div>
            <div><dt>확정·지급</dt><dd>해당 월에 저장한 근무 내역과 금액, 발주사를 우선합니다. 이후 변경한 일보나 새 작업자를 섞지 않습니다. 보험료와 세금은 조회 시점의 통합급여 설정으로 다시 추정합니다.</dd></div>
            <div><dt>건설사</dt><dd>통합 DB의 현장에 등록한 발주사입니다. ‘노량진 고이건설’의 발주사가 고이건설이면 고이건설로 집계합니다. 비어 있으면 일보를 확인하고, 둘 다 없으면 ‘발주사 미지정’으로 표시합니다.</dd></div>
            <div><dt>팀</dt><dd>일보 작업자 행에 지정한 팀을 우선합니다. 없으면 일보의 팀, 작업자 소속 팀 순으로 확인합니다. 확정·지급 내역은 저장한 정산팀에 남습니다.</dd></div>
        </dl>
        <h3>어떤 내역이 빠지나요?</h3>
        <p className="tdg-note">조회 월 전체에서 {MIN_DAYS}일 미만 {report.below}건 · 자료 확인 필요 {report.missing}건</p>
        <p>일수 미달 건수는 근로자·현장·발주사 조합으로 셉니다. 노무 외 지급분과 0 이하 공수, 작업자 DB에 연결되지 않거나 급여 형태를 확인할 수 없는 일보 행은 집계 전에 걸러집니다.</p>
        <p>저장된 근무 내역이 없거나 날짜·현장·근로자를 확인할 수 없는 자료는 제외합니다. 일수를 채워도 금액이 0원 이하인 내역이 있으면 해당 근로자의 그 현장·발주사·팀 묶음은 제외합니다. 표시 건수는 인원과 다를 수 있습니다.</p>
        <h3>목록과 엑셀은 어떻게 비교하나요?</h3>
        <p>월 전체로 대상을 정한 뒤 건설사·현장·팀·이름 조건을 적용합니다. 집계 탭은 묶는 기준만 바꿉니다. 인원은 각 묶음 안에서 근로자 ID당 한 번만 세므로 여러 팀에 걸친 사람은 팀별 인원 합계에 중복될 수 있습니다.</p>
        <p>목록에서 그룹과 이름을 누르면 근무일과 여섯 항목을 볼 수 있습니다. 엑셀의 첫 시트는 선택한 집계, 두 번째는 근로자별 내역, 세 번째는 산정 기준입니다. 같은 조건에서 두 시트의 ‘급여 공제 합계’를 각각 더해 화면과 대조하세요.</p>
    </>;
}

function example(month: string, report: DeductionReport) {
    const entries = Array.from({ length: MIN_DAYS }, (_, index) => ({
        date: month + '-' + String(index + 1).padStart(2, '0'), siteName: '예시 현장', siteId: 'example',
        isLaborSite: true, unitPrice: 200000, amount: 200000, manDay: 1,
    }));
    return { entries, ...calculateDeduction(entries, MIN_DAYS, report.config) };
}

function Calculation({ rows, report, month }: Pick<Props, 'rows' | 'report' | 'month'>) {
    const [index, setIndex] = useState(0);
    const row = rows[index];
    const { amounts: a, basis, entries } = row ?? example(month, report);
    const { base, rates, taxable } = basis;
    const applyTax = report.config.insuranceConfig.withholdingApplyAllLabor !== false;
    const beforeCredit = floorLaborWon(taxable * rates.incomeTaxRate);
    const insurance = [
        ['국민연금', won(base), rates.pensionRate, a.pension],
        ['건강보험', won(base), rates.healthRate, a.health],
        ['장기요양', '건강보험료 ' + won(a.health), rates.longtermRate, a.care],
        ['고용보험', won(base), rates.employmentRate, a.employment],
    ] as const;
    return <>
        {row ? <>
            <label className="tdg-select">근로자별 계산 내역
                <select value={index} onChange={event => setIndex(Number(event.target.value))}>
                    {rows.map((r, i) => <option key={r.key} value={i}>{i + 1}. {r.worker.name} · {r.team.name} · {r.site.name} · {r.client.name}</option>)}
                </select>
            </label>
            <p><b>{row.worker.name} · {row.team.name}</b> · {row.site.name} / {row.client.name}</p>
            <p>{row.source} 기준 · 현장 {row.days}일 · 이 팀 {row.dates.length}일 / {row.manDay}공수</p>
            {row.days !== row.dates.length && <p className="tdg-note">
                같은 현장·발주사 전체 근무일은 {row.siteDates.map(d => Number(d.slice(-2))).join(', ')}일입니다.
                이 중 {row.team.name}의 {row.dates.length}일분만 아래 금액에 반영합니다.
            </p>}
        </> : <p className="tdg-note">조회 결과가 없어 일당 20만 원으로 {MIN_DAYS}일간 하루 1공수씩 일한 예시를 보여 드립니다. 조회 합계에는 포함되지 않습니다.</p>}
        <h3>1. 이 팀의 대상 노무비</h3>
        <details key={index} className="tdg-days">
            <summary>근무 내역 {entries.length}건 <b>{won(a.gross)}</b><ChevronDown size={16} /></summary>
            {[...entries].sort((x, y) => x.date.localeCompare(y.date)).map((entry, i) => {
                const amount = toNumber(entry.amount);
                const units = toNumber(entry.manDay);
                const price = toNumber(entry.unitPrice);
                return <div key={i}>
                    <span>{entry.date.slice(5).replace('-', '/')} · {units}공수</span>
                    <span>{price > 0 ? '단가' : '환산 단가'} {won(price > 0 ? price : amount / units)}</span>
                    <b>{won(amount)}</b>
                </div>;
            })}
        </details>
        <p>근무 내역의 금액을 모두 더합니다. 저장된 금액만 있으면 금액을 공수로 나눠 원천세 계산용 단가를 구합니다.</p>
        <h3>2. 근로자 보험료</h3>
        <dl className="tdg-calcs">
            {insurance.map(([name, amount, rate, value]) => <div key={name}>
                <dt>{name}<small>{amount} × {percentage(rate)}</small></dt><dd>{won(value)}</dd>
            </div>)}
            <div><dt>보험료 합계</dt><dd>{won(a.insurance)}</dd></div>
        </dl>
        <h3>3. 원천세</h3>
        {applyTax ? <p>근무 건마다 단가에서 {won(rates.withholdingBaseDeduction!)}을 빼고, 남은 양수에 공수를 곱해 더합니다. 단가가 공제액 이하면 해당 건은 0원입니다.</p>
            : <p className="tdg-note">통합급여의 노무 전체 원천세 적용이 꺼져 있어 이 화면의 보험 적용 대상은 원천세가 0원입니다.</p>}
        <dl className="tdg-calcs">
            <div><dt>원천세 계산 대상액</dt><dd>{won(taxable)}</dd></div>
            <div><dt>세액공제 전<small>{won(taxable)} × {percentage(rates.incomeTaxRate)}</small></dt><dd>{won(beforeCredit)}</dd></div>
            <div><dt>소득세<small>{won(beforeCredit)} × (100% − 세액공제율 {percentage(rates.withholdingIncomeBaseMultiplier!)})</small></dt><dd>{won(a.incomeTax)}</dd></div>
            <div><dt>지방소득세<small>소득세 {won(a.incomeTax)} × {percentage(rates.residentTaxRate)}</small></dt><dd>{won(a.residentTax)}</dd></div>
            <div><dt>원천세 합계</dt><dd>{won(a.tax)}</dd></div>
        </dl>
        <h3>4. 급여 공제 예상액</h3>
        <div className="tdg-total"><span>보험료 {won(a.insurance)} + 원천세 {won(a.tax)}</span><strong>{won(a.deduction)}</strong></div>
        <p>각 계산 단계에서 원 미만을 버린 뒤 근로자·발주사·현장·팀별 계산액을 더합니다. 전체 노무비에 한 번에 요율을 곱한 금액과 차이가 날 수 있습니다.</p>
    </>;
}

function Source({ href, children }: { href: string; children: React.ReactNode }) {
    return <a href={href} target="_blank" rel="noopener noreferrer">{children}<ExternalLink size={13} aria-hidden="true" /></a>;
}

function References({ month, report }: Pick<Props, 'month' | 'report'>) {
    const { applied, warning } = describePayrollRates(month, report.config.insuranceConfig);
    return <>
        <p className="tdg-note"><b>현장별 {MIN_DAYS}일은 이 화면의 조회 기준입니다.</b> 실제 공제 전에는 근로자의 가입 자격, 적용 기간, 공단 고지액과 지급 내역을 대조하세요.</p>
        <h3>현재 통합급여 설정</h3>
        <p>{applied}</p>
        {warning && <p className="tdm-alert">{warning}</p>}
        <p>다른 달도 현재 저장된 요율로 계산합니다. 여기서는 근로자에게 공제하는 금액만 합산합니다. 가불·경비·사업소득 3.3%는 들어가지 않습니다.</p>
        <h3>국민연금</h3>
        <p>건설 일용근로자는 1개월 이상 근로했는지와 월 소득도 확인해야 합니다. 2026년 일반 사업장가입자의 근로자 부담률은 4.75%입니다. 2025년 7월부터 현장마다 8일 미만이어도 같은 사업장 단위로 합산해 월 8일 또는 월 소득 220만 원 이상이면 가입 대상이 될 수 있습니다. 화면은 이 합산과 소득 기준, 기준소득월액의 상·하한을 자동 반영하지 않습니다.</p>
        <Source href="https://www.nps.or.kr/pnsinfo/ntpsklg/getOHAF0016M0.do?menuId=MN24001107">국민연금공단 가입 기준</Source>
        <Source href="https://www.nps.or.kr/pnsinfo/ntpsklg/getOHAF0016M0.do?menuId=MN24001108">연금보험료율</Source>
        <h3>건강보험·장기요양</h3>
        <p>건강보험은 고용 기간이 1개월 미만인 일용근로자를 직장가입 대상에서 제외합니다. 실제 가입 기간과 보수월액을 확인하세요. 여기서는 대상 노무비로 건강보험료를 추정한 뒤 그 보험료에 장기요양 비율을 곱합니다. 2026년 일반 직장가입자 기준 건강보험료율은 총 7.19%, 근로자 몫은 3.595%이며 장기요양은 건강보험료의 13.14%입니다.</p>
        <Source href="https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1032088047">국민건강보험법 제6조</Source>
        <Source href="https://www.mohw.go.kr/menu.es?mid=a10705010500">보건복지부 건강보험</Source>
        <Source href="https://www.mohw.go.kr/menu.es?mid=a10712030100">장기요양보험</Source>
        <h3>고용보험</h3>
        <p>일반 근로자의 실업급여 보험료율은 총 1.8%이며 근로자 몫은 0.9%입니다. 이 목록에서는 8일 미만 근무분의 고용보험료가 빠지므로 별도 확인이 필요합니다.</p>
        <Source href="https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029337291">보험료징수법 제13조</Source>
        <Source href="https://www.law.go.kr/lsLawLinkInfo.do?chrClsCd=010202&lsJoLnkSeq=1000953537">시행령 제12조</Source>
        <h3>일용근로소득세·지방소득세</h3>
        <p>국세청의 일용근로소득 계산은 비과세를 뺀 일급에서 15만 원을 공제하고 초과분에 6%를 적용한 뒤 산출세액의 55%를 공제합니다. 거주자의 지방소득세는 원천징수 소득세의 10%입니다.</p>
        <p>화면은 설정 단가와 공수로 계산하며 일용근로자 해당 여부, 비과세 항목, 지급액 기준 1천 원 미만 소액부징수는 자동 판정하지 않습니다. 여러 날 일당을 한 번에 지급하면 그 지급분의 세액을 합쳐 소액부징수 여부를 확인하세요.</p>
        <Source href="https://sc.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7863&mi=6427">국세청 일용근로소득</Source>
        <Source href="https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1031176375">지방세법 제103조의13</Source>
    </>;
}

export default function TaxDeductionGuide(props: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [section, setSection] = useState<typeof tabs[number] | null>(null);
    const [year, month] = props.month.split('-');
    const open = () => {
        setSection(tabs[0]);
        dialog.current?.showModal();
    };
    return <>
        <button type="button" className="tdm-action tdm-help" aria-haspopup="dialog" onClick={open}>
            <CircleHelp size={16} />설명
        </button>
        <dialog className="tdg-guide" ref={dialog} aria-labelledby="tdg-title" onClose={() => setSection(null)}>
            <header>
                <h2 id="tdg-title">공제 산정 기준</h2><span>{year}년 {Number(month)}월</span>
                <button type="button" aria-label="설명 닫기" onClick={() => dialog.current?.close()}><X size={20} /></button>
            </header>
            <div className="tdg-tabs" role="group" aria-label="설명 항목">
                {tabs.map(tab => <button type="button" key={tab} aria-pressed={tab === section}
                    onClick={() => setSection(tab)}>{tab}</button>)}
            </div>
            {section && <section key={section} className="tdg-body" aria-label={section} tabIndex={0}>
                {section === '대상·집계' && <Summary {...props} />}
                {section === '계산 과정' && <Calculation {...props} />}
                {section === '공식 근거' && <References {...props} />}
            </section>}
        </dialog>
    </>;
}
