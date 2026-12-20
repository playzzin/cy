import { renderDayLookupCanvas } from './dayLookupImage';

test('열 순서를 바꿔도 가장 긴 팀·이름 기준으로 복사 폭을 늘리고 긴 비고만 줄바꿈한다', () => {
    const root = document.createElement('div');
    root.innerHTML = `<dl><dt>일자</dt><dd>2026-12-31</dd></dl>
        <table><thead><tr><th>비고</th><th data-copy-single-line="true">이름</th><th data-copy-single-line="true">팀</th></tr></thead>
        <tbody>
          <tr><td>가나다라마바사아자차</td><td>김가상</td><td>검증팀</td></tr>
          <tr><td>-</td><td>가상긴이름검증작업자</td><td>가상수도권시공운영팀</td></tr>
        </tbody></table>`;
    root.querySelectorAll('th').forEach(cell => {
        cell.getBoundingClientRect = () => ({ width: 60 } as DOMRect);
    });
    const draw = jest.fn();
    const ctx = {
        measureText: (text: string) => ({ width: text.length * 10 }),
        scale: jest.fn(), fillRect: jest.fn(), strokeRect: jest.fn(), fillText: draw,
    };
    const spy = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    try {
        expect(renderDayLookupCanvas(root, () => 1).width).toBe(300);
        expect(draw).toHaveBeenCalledWith('가상긴이름검증작업자', 70, expect.any(Number));
        expect(draw).toHaveBeenCalledWith('가상수도권시공운영팀', 190, expect.any(Number));
        expect(draw).toHaveBeenCalledWith('검증팀', 190, expect.any(Number));
        expect(draw).toHaveBeenCalledWith('가나다라', 10, expect.any(Number));
        expect(draw).toHaveBeenCalledWith('자차', 10, expect.any(Number));
    } finally {
        spy.mockRestore();
    }
});

test('화면복사 이미지에 청구금액의 파랑·계좌의 붉은색·입력값 색상을 유지한다', () => {
    document.body.innerHTML = `<div id="sheet"><dl><dt>날짜</dt><dd>2026-11-08</dd></dl>
        <table><thead><tr style="color: white; background: green"><th>이름</th><th>청구금액</th><th>계좌</th><th>공수</th></tr></thead>
        <tbody><tr><td style="color: #1e1c11">검증 작업자</td><td style="color: #0369a1">200,000</td>
        <td style="color: #7a2c2c">검증 계좌</td><td><input style="color: #4a452a" value="1.5" /></td></tr></tbody></table></div>`;
    document.querySelectorAll('th').forEach(cell => {
        cell.getBoundingClientRect = () => ({ width: 150 } as DOMRect);
    });
    const painted: Array<{ text: string; color: string }> = [];
    const ctx = {
        fillStyle: '', font: '', textAlign: '',
        measureText: (text: string) => ({ width: text.length * 8 }),
        scale: jest.fn(), fillRect: jest.fn(), strokeRect: jest.fn(),
        fillText(text: string) { painted.push({ text, color: this.fillStyle }); },
    };
    const getContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    try {
        renderDayLookupCanvas(document.getElementById('sheet')!, () => 1);
        expect(painted).toEqual(expect.arrayContaining([
            { text: '200,000', color: 'rgb(3, 105, 161)' },
            { text: '검증 계좌', color: 'rgb(122, 44, 44)' },
            { text: '1.5', color: 'rgb(74, 69, 42)' },
            { text: '검증 작업자', color: 'rgb(30, 28, 17)' },
        ]));
    } finally {
        getContext.mockRestore();
        document.body.innerHTML = '';
    }
});
