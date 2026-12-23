import type { WorkbookLedgerEntry } from '../services/workbookLedgerService';
import { getWorkbookNumericIssues } from './workbookLedgerValidation';

export const bulkFields = [
    { key: 'siteName', label: '현장명', list: 'workbook-site-options', clearable: true },
    { key: 'teamName', label: '팀명', list: 'workbook-team-options', clearable: true },
    { key: 'partnerName', label: '거래처명', list: 'workbook-partner-options' },
    { key: 'description', label: '내용', clearable: true },
    { key: 'appliedYear', label: '적용연도', type: 'number' },
    { key: 'appliedMonth', label: '적용월', type: 'number' },
    { key: 'date', label: '날짜', type: 'date' },
    { key: 'note', label: '비고', clearable: true },
] as const;

export type BulkField = typeof bulkFields[number]['key'];
export type WorkbookBulkPatch = Partial<Pick<WorkbookLedgerEntry, BulkField>>;

export function validateBulkPatch(input: WorkbookBulkPatch): WorkbookBulkPatch {
    const patch: WorkbookBulkPatch = {};
    for (const name of Object.keys(input)) {
        const field = bulkFields.find(f => f.key === name);
        if (!field) throw new Error('일괄수정할 수 없는 항목입니다.');
        const k = field.key;
        const value = input[k];
        if (k === 'appliedYear' || k === 'appliedMonth') {
            if (typeof value !== 'number' || !Number.isInteger(value)) throw new Error(field.label + '에 정수를 입력해 주세요.');
            patch[k] = value;
        } else {
            if (typeof value !== 'string') throw new Error(field.label + ' 값을 확인해 주세요.');
            const text = value.trim();
            if (k === 'partnerName' && !text) throw new Error('거래처명을 입력해 주세요.');
            if (k === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(Date.parse(text))
                || new Date(text).toISOString().slice(0, 10) !== text)) throw new Error('올바른 날짜를 입력해 주세요.');
            patch[k] = text;
        }
    }
    if (!Object.keys(patch).length) throw new Error('수정할 항목을 선택해 주세요.');
    const issue = getWorkbookNumericIssues(patch)[0];
    if (issue) throw new Error(issue.message);
    return patch;
}

export function getBulkChanges(entries: WorkbookLedgerEntry[], input: WorkbookBulkPatch) {
    const patch = validateBulkPatch(input);
    const ids = new Set<string>();
    return entries.flatMap(entry => {
        if (!entry.id || entry.deletedAt || ids.has(entry.id)) throw new Error('선택 목록을 다시 확인해 주세요.');
        ids.add(entry.id);
        const fields = bulkFields.filter(({ key }) => patch[key] !== undefined && (entry[key] ?? '') !== patch[key]);
        if (!fields.length) return [];
        const changes: WorkbookBulkPatch = Object.fromEntries(fields.map(({ key }) => [key, patch[key]]));
        return [{ id: entry.id, before: entry, changes, fields }];
    });
}
