import { sumManDays } from '../../../utils/manDayMath';
import { formatLaborStatementPaymentAccountLabel } from '../../../utils/payrollLaborStatementDefaults';
import { getLaborStatementSplitPoint } from '../../../utils/laborCostStatementExcelStyles';
import { getMonthLastDay, sumDaysForMonth, type LaborStatementDocument } from './laborStatementWorkbook';

export function summarizeSheet(doc: LaborStatementDocument) {
    const lastDay = getMonthLastDay(doc.month);
    const workers = doc.rows.filter(row => row.workerName.trim() || row.days.slice(0, lastDay).some(Boolean)).map(row => {
        const days = sumDaysForMonth(row.days, lastDay);
        const rate = Number(row.unitPrice.replace(/,/g, '')) || 0;
        const shifts = row.days.slice(0, lastDay).flatMap((value, i) => Number(value) ? [`${i + 1}일 · ${value}공수`] : []);
        return { row, name: row.workerName, days, rate, amount: Math.round(days * rate), shifts };
    });
    const expenses = doc.showBillingColumns ? doc.expenses ?? [] : [];
    const expenseAmount = expenses.reduce((sum, item) => sum + item.amount, 0);
    const totalAmount = workers.reduce((sum, row) => sum + row.amount, 0);
    return { workers, expenses, lastDay, totalManDay: sumManDays(workers.map(row => row.days)),
        totalAmount, expenseAmount, combinedAmount: totalAmount + expenseAmount };
}

export type StatementImageFormat = 'summary' | 'table';
type Cell = {
    text: string;
    width: number;
    fill?: string;
    color?: string;
    align?: CanvasTextAlign;
    lowerDay?: { text: string; fill: string; divider: string };
    amount?: boolean;
};
type Line = { height: number; paint: (y: number) => void };
const money = (amount: number) => amount.toLocaleString('ko-KR');
const ink = '#14263d';
const navy = '#17304d';
const teal = '#00695d';
const pale = '#e8f7f3';
const font = (size: number, bold: boolean) => `${bold ? 700 : 500} ${size}px Pretendard, "Malgun Gothic", sans-serif`;

// Draw from the edited document. A phone's viewport, scroll offset, form controls and
// sticky headers must not change the geometry or the values included in a shared PNG.
export async function createLaborStatementImages(doc: LaborStatementDocument, team: string, format: StatementImageFormat): Promise<File[]> {
    await document.fonts?.ready;
    const data = summarizeSheet(doc);
    const compact = format === 'summary';
    const split = doc.isSplitView ? getLaborStatementSplitPoint(data.lastDay) : data.lastDay;
    const columns = Math.max(split, data.lastDay - split);
    const leading = [46, 140, 158, 296];
    const fixed = leading.reduce((sum, n) => sum + n, 0);
    const dayWidth = 46;
    const trailing = [78, ...(doc.showBillingColumns ? [108, 140] : []), ...(doc.showBankColumn ? [260] : [])];
    const width = compact ? 408 : fixed + columns * dayWidth + trailing.reduce((sum, n) => sum + n, 0);
    const margin = compact ? 16 : 24;
    const fullWidth = width + margin * 2;
    const scale = compact ? 3 : Math.min(2, 4096 / fullWidth);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('이미지 생성 실패');
    const label = (text: string, x: number, y: number, w: number, size: number,
        color = ink, bold = false, align: CanvasTextAlign = 'left', amount = false) => {
        ctx.font = amount ? `bold ${size}px Consolas, "Liberation Mono", monospace` : font(size, bold);
        ctx.fillStyle = color;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x + (align === 'center' ? w / 2 : align === 'right' ? w : 0), y, w);
    };
    const wrap = (text: string, limit: number, size: number, bold: boolean) => {
        ctx.font = font(size, bold);
        return text.split('\n').flatMap(part => {
            const lines = [''];
            for (const character of Array.from(part)) {
                const index = lines.length - 1;
                if (ctx.measureText(lines[index] + character).width > limit) lines.push(character);
                else lines[index] += character;
            }
            return lines;
        });
    };
    const row = (cells: Cell[], minHeight = 38, size = 15, bold = false): Line => {
        const lines = cells.map(cell => cell.lowerDay || cell.amount ? [] : wrap(cell.text, cell.width - 10, size, bold));
        const step = size + 6;
        const splitRow = cells.some(cell => cell.lowerDay);
        const height = Math.max(minHeight, splitRow ? 60 : 0,
            ...lines.map(items => items.length * step + 14));
        return { height, paint: y => {
            let x = margin;
            cells.forEach((cell, i) => {
                ctx.fillStyle = cell.fill || '#ffffff';
                ctx.fillRect(x, y, cell.width, height);
                if (cell.lowerDay) {
                    // The two dates occupy equal halves even if another cell makes the worker row taller.
                    const middle = y + height / 2;
                    ctx.fillStyle = cell.lowerDay.fill;
                    ctx.fillRect(x, middle, cell.width, height / 2);
                    ctx.fillStyle = cell.lowerDay.divider;
                    ctx.fillRect(x, middle - 1, cell.width, 2);
                    label(cell.text, x + 3, y + height / 4, cell.width - 6, size, cell.color, bold, 'center');
                    label(cell.lowerDay.text, x + 3, y + height * 3 / 4, cell.width - 6, size, cell.color, bold, 'center');
                } else if (cell.amount) {
                    label(cell.text, x + 10, y + height / 2, cell.width - 20, size, cell.color, true, 'right', true);
                }
                ctx.strokeStyle = compact ? '#e2e8f0' : '#a4b2bf';
                ctx.strokeRect(x, y, cell.width, height);
                const start = y + (height - (lines[i].length - 1) * step) / 2;
                lines[i].forEach((line, j) => label(line, x + 5, start + step * j, cell.width - 10,
                    size, cell.color, bold, cell.align || 'center'));
                x += cell.width;
            });
            if (splitRow) {
                ctx.fillStyle = '#536b80';
                ctx.fillRect(margin, y + height - 2, width, 2);
            }
        } };
    };
    const stack = (...lines: Line[]): Line => ({ height: lines.reduce((sum, line) => sum + line.height, 0),
        paint: y => lines.forEach(line => { line.paint(y); y += line.height; }) });
    const dayCells = (value: (day: number) => string, header = false): Cell[] => Array.from({ length: columns }, (_, i) => {
        const day = i + 1;
        return {
            width: dayWidth, text: day <= split ? value(day) : '',
            fill: header ? '#116468' : i % 2 ? '#edf7f7' : '#ffffff',
            color: header ? '#ffffff' : ink,
            lowerDay: doc.isSplitView ? {
                text: day + split <= data.lastDay ? value(day + split) : '',
                fill: header ? '#933c44' : i % 2 ? '#fbeee9' : '#fff6f1',
                divider: header ? '#ffffff' : '#8396a7',
            } : undefined,
        };
    });
    const head = (text: string, w: number) => ({ text, width: w, color: '#ffffff', fill: navy });
    const heading = row([head(`${doc.statementTitle || '노무내역서'}  ·  ${doc.month}`, width)], 57, compact ? 21 : 25, true);
    const subheading = row([{ text: [team, doc.siteNameInput].filter(Boolean).join('  /  '), width, fill: '#eef3f8' }], 44, 17, true);
    const totals = row([
        { text: `총 ${data.totalManDay}공수`, width: doc.showBillingColumns ? width * 0.35 : width, fill: pale, color: teal },
        ...(doc.showBillingColumns ? [{ text: `노무비 ${money(data.totalAmount)}원`, width: width * 0.65, fill: pale, color: teal }] : []),
    ], 48, 17, true);
    const header = stack(heading, subheading, totals, ...(!compact ? [row([
        ...['순번', '성명', '주민등록번호\n연락처', '주소'].map((name, i) => head(name, leading[i])),
        ...dayCells(String, true), ...['공수', ...(doc.showBillingColumns ? ['단가', '인건비총액'] : []),
            ...(doc.showBankColumn ? ['계좌 / 지급구분'] : [])].map((name, i) => head(name, trailing[i])),
    ], 48, 14, true)] : []));
    const lines = data.workers.map(({ row: worker, name, shifts, days, rate, amount }, i) => {
        const workerName = [name + (worker.isRetired ? ' (퇴사)' : ''), doc.showTeamUnderName ? worker.teamName : ''].filter(Boolean).join('\n');
        if (compact) {
            // Keep the mobile summary free of identity, address, telephone and banking data.
            const parts = [row([
                { text: workerName, width: 190, align: 'left', fill: '#f2f6fc' },
                { text: `${days}공수${doc.showBillingColumns ? ' · ' + money(amount) + '원' : ''}`, width: width - 190, align: 'right', fill: '#f2f6fc' },
            ], 46, 16, true)];
            if (doc.showBillingColumns) parts.push(row([{ text: `단가  ${money(rate)}원`, width, align: 'right', color: teal }]));
            for (let start = 0; start < shifts.length; start += 3) {
                parts.push(row(Array.from({ length: 3 }, (_, j) => ({ text: shifts[start + j] || '', width: width / 3 })), 36, 14));
            }
            return stack(...parts);
        }
        const bank = [formatLaborStatementPaymentAccountLabel(worker.payType, worker.accountPurpose),
            [worker.bankName, worker.bankOwner].filter(Boolean).join(' '), worker.bankAccount].filter(Boolean).join('\n');
        const address = [worker.workerAddress, doc.showBankUnderAddress ? bank : ''].filter(Boolean).join('\n');
        return row([
            ...[String(i + 1), workerName, [worker.workerSsn, worker.workerPhone].join('\n'), address]
                .map((text, j) => ({ text, width: leading[j] })),
            ...dayCells(day => worker.days[day - 1] || ''),
            { text: String(days), width: trailing[0], fill: '#fff6d9' },
            ...(doc.showBillingColumns ? [{ text: money(rate), width: trailing[1] }, { text: money(amount), width: trailing[2], fill: '#fff6d9' }] : []),
            ...(doc.showBankColumn ? [{ text: bank, width: 260, fill: worker.payType === 'delegate' ? '#fff0ab' : '#ffffff' }] : []),
        ], 54, 14);
    });
    if (!compact) lines.push(row([
        { text: '날짜별 공수합계', width: fixed, fill: pale },
        ...dayCells(day => String(sumManDays(data.workers.map(item => item.row.days[day - 1])) || '')),
        { text: String(data.totalManDay), width: trailing[0], fill: pale },
        ...(doc.showBillingColumns ? [{ text: '', width: trailing[1] }, { text: money(data.totalAmount), width: trailing[2], fill: pale }] : []),
        ...(doc.showBankColumn ? [{ text: '', width: 260 }] : []),
    ], 52, 14, true));
    if (data.expenses.length) {
        // Follow the final table column instead of cutting a second boundary through it.
        const amountWidth = compact ? 148 : trailing[trailing.length - 1];
        lines.push(...data.expenses.map(item => row([
            { text: `후청구  ·  ${item.date}  ·  ${item.category}`, width: width - amountWidth, align: 'left', fill: pale },
            { text: money(item.amount) + '원', width: amountWidth, amount: true, fill: pale },
        ], 46, 16)));
        lines.push(stack(row([{ text: `후청구 경비 ${data.expenses.length}건   ${money(data.expenseAmount)}원`, width, fill: pale }], 42, 16, true),
            row([head(`노무비 + 경비   ${money(data.combinedAmount)}원`, width)], 52, 19, true)));
    }

    // Bound the pixel budget on mobile. Never cut a worker or a pair of totals across files.
    const maxHeight = Math.min(Math.floor(4096 / scale), Math.floor(12000000 / fullWidth / scale ** 2));
    const overhead = header.height + margin * 2 + 30;
    const pages: Line[][] = [[]];
    let height = overhead;
    for (const line of lines) {
        if (height + line.height > maxHeight && pages[pages.length - 1].length) { pages.push([]); height = overhead; }
        if (height + line.height > maxHeight) throw new Error('한 행의 표시 한도를 넘었습니다.');
        pages[pages.length - 1].push(line);
        height += line.height;
    }
    const files: File[] = [];
    for (const [index, page] of pages.entries()) {
        canvas.width = Math.round(fullWidth * scale);
        canvas.height = Math.ceil((overhead + page.reduce((total, line) => total + line.height, 0)) * scale);
        ctx.scale(scale, scale);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, fullWidth, canvas.height / scale);
        stack(header, ...page).paint(margin);
        label(`${compact ? '간편 요약' : '전체 표'}   ·   ${index + 1} / ${pages.length}`, margin, canvas.height / scale - 24, width, 13, '#526580', true, 'right');
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('이미지 저장 실패');
        const base = [doc.statementTitle, doc.month, team, doc.siteNameInput, compact ? '요약' : '전체'].join('_').replace(/[\\/:*?"<>|]/g, '-');
        files.push(new File([blob], `${base}${pages.length > 1 ? '_' + (index + 1) : ''}.png`, { type: 'image/png' }));
    }
    canvas.width = canvas.height = 0;
    return files;
}
