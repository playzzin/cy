import { millimeters, widths, type Sheet, type Spec } from './catalog';

export type Choice = Record<string, string>;
export type SelectChoice = (values: Choice) => void;

export function catalogLink(page: number, selection: Choice = {}) {
    return page > 2 ? '?' + new URLSearchParams({page: String(page), ...selection}) : '?';
}

export function rowChoice(block: Spec, index: number, row: number): Choice {
    if (block.layout === 'platform') return {length:String(millimeters(block.rows[row][0]))};
    if (block.headers[0] === '모델') return {model:block.rows[row][0]};
    return {item:(index+1) + '.' + (row+1)};
}

export function isSelected(choice: Choice, block: Spec, index: number, row: number) {
    const mark = rowChoice(block, index, row);
    return Object.keys(mark).every(key => choice[key] === mark[key]);
}

// Never include ERP route parameters or unrecognised values in a public link.
export function readChoice(sheet: Sheet, params: URLSearchParams): Choice {
    const selection: Choice = {};
    const measure = params.get('measure');
    if (sheet.page === 15 && measure && ['length','shoring','scaffold'].includes(measure)) selection.measure = measure;
    const part = Number(params.get('part'));
    if (sheet.assembly?.parts[part - 1]) selection.part = String(part);
    const access=params.get('access');
    if (sheet.page===9 && selection.part && part<=6 && ((access==='stairs' && part!==4) || access==='hatch')) selection.access=access;
    if (sheet.page === 12) {
        const width = Number(params.get('width'));
        if (widths.includes(width)) selection.width = String(width);
    }
    for (const [i, block] of sheet.blocks.entries()) {
        for (const row of block.rows.keys()) {
            const candidate = rowChoice(block, i, row);
            const key = Object.keys(candidate)[0];
            if (params.get(key) === candidate[key]) return {...selection,...candidate};
        }
    }
    return selection;
}
