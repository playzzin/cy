import { createEmptyRow, type LaborStatementDocument } from './laborStatementWorkbook';
import { createLaborStatementImages, summarizeSheet } from './laborStatementOutput';

function statement(): LaborStatementDocument {
    const worker = {
        ...createEmptyRow(1), workerName: '가상 작업자', unitPrice: '230,000', workerPhone: '비공개번호',
        workerAddress: '비공개주소', workerSsn: '비공개식별자', bankAccount: '비공개계좌', bankOwner: '비공개예금주',
    };
    worker.days[0] = '1';
    worker.days[27] = '0.5';
    worker.days[30] = '2';
    return {
        month: '2026-02', siteNameInput: '가상 현장', statementTitle: '노무내역서',
        showBankColumn: true, showBillingColumns: true, showBankUnderAddress: false, showTeamUnderName: false, isSplitView: true,
        masterBank: '', masterAccount: '', masterOwner: '', rows: [worker, createEmptyRow(2)],
        expenses: [{ date: '2026-02-01', amount: 28000, category: '식대' }],
    };
}

function captureDrawing() {
    const text: string[] = [];
    const sizes: number[] = [];
    const ctx = {
        measureText: (value: string) => ({ width: value.length * 9 }),
        fillText: (value: string) => text.push(value), scale: jest.fn(), fillRect: jest.fn(), strokeRect: jest.fn(),
    };
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, callback) {
        sizes.push(this.width * this.height);
        callback(new Blob(['test'], { type: 'image/png' }));
    });
    return { text, sizes };
}
afterEach(() => { jest.restoreAllMocks(); });

it('간편 공유는 편집한 공수와 선택한 후청구만 표시하고 개인정보와 말일 이후 날짜를 제외한다', async () => {
    const doc = statement();
    expect(summarizeSheet(doc)).toMatchObject({ totalManDay: 1.5, totalAmount: 345000, expenseAmount: 28000, combinedAmount: 373000 });
    const { text } = captureDrawing();
    const files = await createLaborStatementImages(doc, '가상팀', 'summary');
    expect(files).toHaveLength(1);
    expect(files[0].type).toBe('image/png');
    expect(text.join(' ')).toMatch(/가상 작업자.*28일.*식대.*373,000원/);
    expect(text.join(' ')).not.toMatch(/비공개|31일/);
});

it.each(['summary', 'table'] as const)('청구금액 및 계좌를 숨기면 %s 이미지에 단가·금액·경비와 계좌가 남지 않는다', async format => {
    const { text } = captureDrawing();
    await createLaborStatementImages({ ...statement(), showBillingColumns: false, showBankColumn: false }, '가상팀', format);
    expect(text.join(' ')).not.toMatch(/230,000|345,000|28,000|식대|경비|계좌|예금주/);
});

it.each([true, false])('31일 공수와 계좌를 전체 표에 표시하고 긴 명세서를 작업자 단위로 나눈다 (2줄 %s)', async isSplitView => {
    const doc = statement();
    const { text, sizes } = captureDrawing();
    const rows = Array.from({ length: 75 }, (_, i) => ({ ...doc.rows[0], id: i + 1, workerName: `가상${i + 1}호` }));
    const files = await createLaborStatementImages({ ...doc, month: '2026-12', rows, isSplitView, expenses: [] }, '가상팀', 'table');
    expect(files.length).toBeGreaterThan(1);
    expect(sizes.every(area => area <= 12000000)).toBe(true);
    expect(new Set(files.map(file => file.name)).size).toBe(files.length);
    expect(text.filter(value => /^가상\d+호$/.test(value))).toEqual(rows.map(row => row.workerName));
    expect(text).toEqual(expect.arrayContaining(['31', '비공개계좌', '비공개예금주', '805,000', '날짜별 공수합계']));
});
