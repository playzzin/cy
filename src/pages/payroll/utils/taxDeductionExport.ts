import { type DeductionRow, type EmployerRates, COLUMN_LABELS, GROUP_LABELS, groupDeductions, type GroupBy, type Amounts, type DeductionConfig, describePayrollRates } from './taxDeductionReport';

const fields = ['대상 노무비', '국민연금', '건강보험', '장기요양', '고용보험', '보험료 계', '소득세', '지방소득세', '원천세 계', '급여 공제 합계', '회사 고용안정 등', '회사 산재보험', '회사 부담 예상'];
const amounts = (a: Amounts, rates: EmployerRates | null) => [
    a.gross, a.pension, a.health, a.care, a.employment, a.insurance, a.incomeTax, a.residentTax, a.tax, a.deduction,
    ...(rates ? [a.training, a.accident, a.employer] : [null, null, null]),
];

export async function exportTaxDeductions(
    month: string, field: GroupBy, rows: DeductionRow[], rates: EmployerRates | null,
    insurance: DeductionConfig['insuranceConfig'],
) {
    const { applied, warning } = describePayrollRates(month, insurance);
    const XLSX = await import('xlsx-js-style');
    const book = XLSX.utils.book_new();
    const addSheet = (title: string, headers: string[], data: (string | number | null)[][]) => {
        const sheet = XLSX.utils.aoa_to_sheet([headers, ...data]);
        sheet['!cols'] = headers.map(h => ({ wch: h === '산정 방식' ? 100 : h === '근무일자' ? 70 : [COLUMN_LABELS.client, '현장', '팀', '작업자'].includes(h) ? 26 : 19 }));
        sheet['!autofilter'] = { ref: sheet['!ref']! };
        for (const address of Object.keys(sheet)) {
            if (address.startsWith('!')) continue;
            const cell = sheet[address];
            if (cell.t === 'n') cell.z = Number.isInteger(cell.v) ? '#,##0' : '#,##0.00';
            if (XLSX.utils.decode_cell(address).r === 0) cell.s = {
                font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '1E3A5F' } },
            };
        }
        XLSX.utils.book_append_sheet(book, sheet, title);
    };
    addSheet(GROUP_LABELS[field] + '별 예상', ['월', COLUMN_LABELS[field], '대상 인원', ...fields],
        groupDeductions(rows, field).map(g => [month, g.item.name, g.workers, ...amounts(g.totals, rates)]));
    addSheet('근로자별 예상', ['월', COLUMN_LABELS.client, '현장', '팀', '작업자', '근무 자료', '현장 실근로일', '해당 팀 근무일', '공수', ...fields, '근무일자'],
        rows.map(r => [month, r.client.name, r.site.name, r.team.name, r.worker.name, r.source, r.days, r.dates.length, r.manDay,
            ...amounts(r.amounts, rates), r.dates.map(d => d.slice(5)).join(', ')]));
    addSheet('산정 기준', ['구분', '산정 방식'], [
        ['급여 공제 합계', '같은 발주사·현장에서 월 8일 이상 근무한 노무 내역의 보험료와 원천세 예상액입니다. 현재 통합급여 요율을 사용합니다.'],
        ['적용 보험 요율', applied],
        [COLUMN_LABELS.client, '통합DB 현장의 발주사를 표시합니다. 비어 있으면 일보를 참고하고 확정·지급 팀은 저장한 발주사를 유지합니다.'],
        ...(warning ? [['요율 확인', warning]] : []),
        ['회사 부담 예상', rates ? '근로자 보험료와 같은 금액에 고용안정 등 ' + rates.training + '%, 산재 ' + rates.accident + '%를 더합니다.' : '회사 추가 요율 미입력'],
        ['근무 자료', '확정 및 지급은 저장된 근무 내역을 뜻합니다. 실제 공제액은 급여 마감 자료와 대조하세요.'],
    ]);
    XLSX.writeFile(book, '세금공제관리_예상_' + month + '_' + GROUP_LABELS[field] + '별.xlsx');
}
