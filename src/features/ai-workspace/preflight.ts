import type { IntakeKind } from './intake';

export const templates = {
  receipt: ['사용일', '사용팀', '청구팀', '경비 구분', '결제 금액', '사용 내역', '결제수단'],
  worker: ['성명', '연락처', '주소', '소속팀', '급여 구분', '단가'],
};
const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, '');
const positiveMoney = (v: string) => /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(v) && +v.replace(/,/g, '') > 0 && +v.replace(/,/g, '') <= 1e9;
export type Row = { line: number; cells: string[]; formula?: boolean };
export const sampleRows = (kind: IntakeKind): Row[] => {
  const cells = kind === 'worker'
    ? ['가상작업자', '010-0000-0042', '가상구 연습로', '1팀', '일급제', '180000']
    : ['2026-12-22', '1팀', '2팀', '식대', '12000', '점심', '현찰'];
  return [{ line: 1, cells: templates[kind] }, { line: 2, cells }, { line: 3, cells },
    { line: 4, cells: cells.map((v, i) => i === 0 ? '' : i === (kind === 'worker' ? 5 : 4) ? '-1000' : v) }];
};
export function inspectRows(kind: IntakeKind, rows: Row[]) {
  const [header, ...data] = rows;
  if (!header || header.formula || !data.length) throw new Error('첫 행에 제목, 두 번째 행부터 자료를 입력해 주세요.');
  const names = header.cells.map(normalize);
  const missing = templates[kind].filter(label => names.filter(n => n === normalize(label)).length !== 1);
  if (missing.length) throw new Error('누락 또는 중복된 열을 확인해 주세요. ' + missing.join(' · '));
  const order = templates[kind].map(label => names.indexOf(normalize(label)));
  const keys = new Map<string, number>();
  let invalid = 0, duplicates = 0;
  const issues: string[] = [];
  data.forEach(row => {
    const cells = order.map(index => (row.cells[index] || '').trim());
    const errors = cells.flatMap((cell, i) => cell ? [] : [templates[kind][i] + ' 누락']);
    if (row.formula) errors.push('수식·오류 셀은 값으로 변경');
    const [first, second] = cells;
    if (kind === 'worker') {
      if (second && !/^0\d{8,10}$/.test(second.replace(/[\s-]/g, ''))) errors.push('연락처 형식');
      if (!['일급제','주급제','월급제','지원팀','용역팀','가지급'].includes(cells[4])) errors.push('급여 구분');
      if (!positiveMoney(cells[5])) errors.push('단가 범위');
    } else {
      if (first && (!/^20\d\d-\d\d-\d\d$/.test(first) || !Number.isFinite(Date.parse(first)) || new Date(first).toISOString().slice(0, 10) !== first)) errors.push('사용일 형식');
      if (!positiveMoney(cells[4])) errors.push('결제 금액 범위');
      if (!['현찰', '개인카드', '계좌이체'].includes(cells[6])) errors.push('결제수단');
    }
    if (errors.length) invalid++;
    else {
      const key = JSON.stringify(kind === 'worker' ? [normalize(first), second.replace(/[\s-]/g,'')] :
        cells.map((s, i) => i === 4 ? String(+s.replace(/,/g, '')) : normalize(s)));
      const previous = keys.get(key);
      if (previous) { errors.push(previous + '행과 중복 후보'); duplicates++; }
      else keys.set(key, row.line);
    }
    if (errors.length) issues.push(row.line + '행 · ' + errors.join(' / '));
  });
  return { total: data.length, invalid, duplicates, issues };
}

export async function checkWorkbook(file: File, kind: IntakeKind) {
  if (!/\.xlsx$/i.test(file.name) || !file.size || file.size > 2 * 1024 * 1024) throw new Error('2MB 이하 .xlsx 파일을 선택해 주세요.');
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  try { await workbook.xlsx.load(await file.arrayBuffer()); }
  catch { throw new Error('엑셀 파일을 열 수 없습니다. 암호나 파일 형식을 확인해 주세요.'); }
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount > 1001 || sheet.columnCount > 100) throw new Error('첫 시트의 자료는 최대 1,000행, 100열까지 확인합니다.');
  const rows: Row[] = [];
  sheet.eachRow((row, line) => {
    const cells: string[] = [];
    let formula = false;
    row.eachCell((cell, i) => {
      if (cell.value instanceof Date) cells[i-1] = cell.value.toISOString().slice(0,10);
      else if (cell.value && typeof cell.value === 'object') formula = true;
      else cells[i-1] = cell.text;
    });
    rows.push({ line, cells, formula });
  });
  return inspectRows(kind, rows);
}
