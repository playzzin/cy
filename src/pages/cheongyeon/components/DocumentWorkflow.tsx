import React from 'react';
import {
    ArrowDownLeft, ArrowRight, BatteryFull, Calculator, ChartColumn, Check, CheckCheck, ChevronRight,
    ClipboardList, CloudUpload, Files, House, LayoutGrid, MailCheck, ScanLine, Send, Wifi,
} from 'lucide-react';
import RecipientIllustration from './RecipientIllustration';
import './DocumentWorkflow.css';

// Illustration data only. This page never initiates a request, payment or chat.
export const forms = [
    {
        title: '사업계획서', color: '#1b59bf', to: '건설사', action: '착공 계획 제출', receipt: '공정 계획 접수',
        entry: '공정 계획', value: '5일 × 6명', result: '계획 공수',
        source: '공정 계획표', metric: '계획 공수', amounts: [6, 6, 6, 6, 6], unit: '공수', period: '일차', formula: '6명 × 5일',
        rows: [['작업 구역', 'A동 3층'], ['공종', '동바리 설치'], ['투입 인원', '6명']],
        copy: '현장 앱에 입력한 일정과 인원으로 본사에서 사업계획서를 작성해 건설사에 제출합니다.',
    },
    {
        title: '견적의뢰서', color: '#126b87', to: '임대사', action: '임대 견적 의뢰', receipt: '견적 요청 접수',
        entry: '필요 자재', value: '수직재 120개', result: '임대 기간',
        source: '자재 요청서', metric: '임대 기간', amounts: [7, 7, 7, 7, 2], unit: '일', period: '주차', formula: '4주 × 7일 + 2일',
        rows: [['품목', '수직재 P-04'], ['요청 수량', '120개'], ['납품 장소', 'A 현장']],
        copy: '현장에서 필요한 자재와 사용 기간을 올리면 본사가 임대사에 견적을 요청합니다.',
    },
    {
        title: '거래명세서', color: '#067a61', to: '임대사', action: '입고 내역 회신', receipt: '수량 확인 완료',
        entry: '자재 입고', value: '수직재 120개', result: '공급가액',
        source: '거래명세서', metric: '입고 수량', amounts: [20, 35, 25, 40], unit: '개', period: '차', rate: 10000,
        rows: [['품목', '수직재 P-04'], ['입고 수량', '120개'], ['임대 단가', '10,000원']],
        copy: '현장에서 종이 거래명세서를 촬영합니다. 본사는 입고 수량과 견적 단가를 대조해 임대사에 회신합니다.',
    },
    {
        title: '작업일보', color: '#215caf', to: '건설사', action: '작업 실적 보고', receipt: '당일 실적 접수',
        entry: '오늘 출역', value: '1팀 6명', result: '오늘 공수',
        source: '출역표', metric: '출역 공수', amounts: [2, 3, 1], unit: '공수', period: '구역', formula: '2 + 3 + 1공수',
        rows: [['작업 구역', 'A동 3층'], ['작업 내용', '동바리 설치'], ['출역 인원', '6명']],
        copy: '팀장이 앱으로 출역 인원과 작업 내용을 기록합니다. 본사는 일보를 확인해 건설사에 진행 상황을 알립니다.',
    },
    {
        title: '노임청구서', color: '#126f94', to: '건설사', action: '노무비 청구', receipt: '청구서 접수',
        entry: '팀 작업일보', value: '6명 × 5일', result: '청구 금액',
        source: '작업일보', metric: '출역 공수', amounts: [6, 6, 6, 6, 6], unit: '공수', period: '일차', rate: 200000,
        rows: [['작업 내용', '동바리 설치'], ['누적 공수', '30공수'], ['공수 단가', '200,000원']],
        copy: '본사는 현장에서 보낸 5일간의 작업일보를 모아 약정 단가로 노무비를 계산하고 건설사에 청구합니다.',
    },
    {
        title: '세금계산서', color: '#a34c16', to: '건설사', action: '세금계산서 전달', receipt: '증빙 수신',
        entry: '기성 확인', value: '공사 1건', result: '합계 금액',
        source: '기성 확인서', metric: '확정 공수', amounts: [6, 6, 6, 6, 6], unit: '공수', period: '일차', rate: 200000, tax: 0.1,
        rows: [['공급 내역', '동바리 설치'], ['공급가액', '6,000,000원'], ['세액', '600,000원']],
        copy: '현장의 작업 실적과 청구 내역을 대조합니다. 본사는 공급가액과 세액을 확인해 건설사에 세금계산서를 보냅니다.',
    },
    {
        title: '임대료정산서', color: '#09705f', to: '임대사', action: '임대료 지급', receipt: '임대료 입금 확인',
        entry: '자재 반납', value: '수직재 120개', result: '지급액',
        source: '자재 반납증', metric: '반납 수량', amounts: [18, 34, 20, 48], unit: '개', period: '차', rate: 10000, tax: 0.1,
        rows: [['사용 기간', '30일'], ['임대료', '1,200,000원'], ['부가세', '120,000원']],
        copy: '자재를 반납한 뒤 입고·반납 기록과 거래명세서를 맞춰 보고 임대사에 임대료를 지급합니다.',
    },
    {
        title: '급여명세서', color: '#6745aa', to: '근로자', action: '급여 지급', receipt: '명세서 도착',
        entry: '개인 월 출역', value: '20공수', result: '실지급액',
        source: '월 출역표', metric: '출역 공수', amounts: [5, 6, 4, 5], unit: '공수', period: '주차', rate: 200000, deduction: 160000,
        rows: [['월 근무 기록', '20공수'], ['일급', '200,000원'], ['공제 합계', '160,000원']],
        copy: '본사는 월 출역 기록에 일급과 공제액을 반영해 급여를 지급합니다. 근로자는 앱에서 개인 명세서를 확인합니다.',
    },
] as const;

type Form = typeof forms[number];

const number = (value: number) => value.toLocaleString('ko-KR');
const won = (value: number) => number(value) + '원';

// Build the chart, worksheet and outgoing paper from the same illustrative inputs.
function calculate(form: Form) {
    let quantity = 0;
    const points = form.amounts.map(value => {
        quantity += value;
        return quantity;
    });
    const base = 'rate' in form ? quantity * form.rate : quantity;
    const adjustment = 'tax' in form ? Math.round(base * form.tax) : 'deduction' in form ? -form.deduction : 0;
    const formula = 'rate' in form ? quantity + form.unit + ' × ' + won(form.rate) : form.formula;
    const extra = adjustment > 0 ? '부가세 + ' + won(adjustment)
        : adjustment < 0 ? '공제 − ' + won(-adjustment) : '';
    const total = 'rate' in form ? won(base + adjustment) : number(quantity) + form.unit;
    return { points, quantity, formula, extra, total };
}

type Worksheet = { form: Form; sheet: ReturnType<typeof calculate> };

function FieldApp({ form }: { form: Form }) {
    return <div className="cy-doc-phone" role="group" aria-label="현장 앱 기록">
        <div className="cy-phone-bar" aria-hidden="true">09:41<i /><Wifi size={12} /><BatteryFull size={15} /></div>
        <div className="cy-app-head"><LayoutGrid size={15} />현장 앱<span>A 현장</span></div>
        <div className="cy-phone-scan">
            <div className="cy-scan-sheet">
                <b>{form.source}</b>
                <div aria-hidden="true"><i /><i /><i /><i /></div>
                <span>{form.value}</span>
            </div>
            <i className="cy-scan-beam" />
            <ScanLine className="cy-scan-ok" size={19} />
        </div>
        <div className="cy-device-data"><span>{form.entry}</span><strong>{form.value}</strong></div>
        <div className="cy-device-status"><CloudUpload size={16} />본사 전송<Check size={14} /></div>
        <div className="cy-phone-nav" aria-hidden="true"><House /><ScanLine /><Files /></div>
    </div>;
}

function Chart({ form, sheet }: Worksheet) {
    const { points, quantity } = sheet;
    const coords = points.map((p, i) => [12 + 156 * i / (points.length - 1), 71 - 62 * p / quantity]);
    return <div className="cy-calc-graph">
        <div><span>누적 {form.metric}</span><b>{quantity}{form.unit}</b></div>
        <svg viewBox="0 0 180 76" role="img" aria-label={form.metric + ' 누계 ' + points.join(' → ') + form.unit}>
            <path d="M0 9h180M0 40h180M0 71h180" stroke="#cfdfed" strokeDasharray="3 3" fill="none" />
            {coords.map(([x, y], i) => <rect key={x} x={x - 9} y={y} width="18" height={72 - y} rx="3"
                style={{ animationDelay: (1.45 + i * .15) + 's' }} />)}
            <polyline points={coords.map(([x, y]) => x + ',' + y).join(' ')} fill="none" pathLength={1}
                stroke="currentColor" strokeWidth="2.7" strokeLinejoin="round" strokeLinecap="round" />
            {coords.map(([x, y], i) => <circle key={x} cx={x} cy={y} r={i === coords.length - 1 ? 4.6 : 3.2}
                fill="currentColor" stroke="#fff" strokeWidth="1.5" style={{ animationDelay: (1.75 + i * .19) + 's' }} />)}
        </svg>
        <div className="cy-axis"><span>1{form.period}</span><span>{points.length}{form.period}</span></div>
    </div>;
}

function OfficeWeb({ form, sheet }: Worksheet) {
    return <div className="cy-doc-workspace">
        <div className="cy-web-app" role="group" aria-label="본사 웹 통계와 정산">
            <div className="cy-doc-top"><i aria-hidden="true" />본사 웹<span>청연 ERP</span></div>
            <div className="cy-mini-menu" aria-hidden="true">
                <LayoutGrid /><ChartColumn /><ClipboardList /><Calculator /><Send />
            </div>
            <div className="cy-web-main">
                <div className="cy-web-path">A 현장<ChevronRight size={13} />통계·정산<span>예시</span></div>
                <Chart form={form} sheet={sheet} />
                <div className="cy-calc-panel">
                    <div><Calculator size={14} />{form.result}</div>
                    <div className="cy-math-lines">
                        <p>{sheet.formula}</p>
                        {sheet.extra && <p>{sheet.extra}</p>}
                    </div>
                    <strong aria-label={sheet.total}>
                        {Array.from(sheet.total, (char, index) => /\d/.test(char)
                            ? <i key={index} style={{ animationDelay: (2.35 + index * .045) + 's' }}>{char}</i>
                            : <span key={index}>{char}</span>)}
                    </strong>
                </div>
            </div>
        </div>
        <div className="cy-paper-stack">
            <ArrowDownLeft className="cy-mobile-print" size={20} aria-hidden="true" />
            <div className="cy-doc-page" role="group" aria-label="본사 웹 문서">
                <div className="cy-paper-meta"><b>청연이엔지</b><span>A 현장</span></div>
                <div className="cy-doc-name">{form.title}</div>
                <dl>
                    {form.rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
                    <div><dt>{form.result}</dt><dd>{sheet.total}</dd></div>
                </dl>
                <div className="cy-paper-sign"><span>{form.to} 귀중</span><b>검토 완료</b></div>
            </div>
        </div>
    </div>;
}

function Delivery({ form }: { form: Form }) {
    return <div className="cy-doc-recipient" role="group" aria-label="서류 전달 결과">
        <div className="cy-doc-target">
            <RecipientIllustration recipient={form.to} />
            <div className="cy-inbox" aria-hidden="true">
                <div className="cy-flying-sheet"><b>{form.title}</b><i /><i /><i /><i /></div>
                <div className="cy-envelope"><MailCheck size={18} /></div>
            </div>
        </div>
        <div className="cy-target-copy">
            <span>{form.to}</span>
            <strong>{form.action}</strong>
            <div className="cy-receipt"><CheckCheck size={17} />{form.receipt}</div>
        </div>
    </div>;
}

export default function DocumentWorkflow({ form }: { form: Form }) {
    const sheet = calculate(form);
    return <div className="cy-doc-studio">
        <FieldApp form={form} />
        <div className="cy-doc-transfer" aria-hidden="true"><i><CloudUpload size={18} /></i><ArrowRight size={17} /></div>
        <OfficeWeb form={form} sheet={sheet} />
        <div className="cy-doc-transfer cy-outbound" aria-hidden="true"><ArrowRight size={17} /></div>
        <Delivery form={form} />
    </div>;
}
