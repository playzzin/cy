// Shared by the integrated uploader and in-browser validation of practice sheets.
const getCellString = (val: unknown) => String(val ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();

export const normalizeDailyReportStatus = (value: unknown) => {
    const raw = getCellString(value).replace(/\s+/g, '').toLowerCase();
    if (!raw) return undefined;
    if (['출근', '근무', '정상', 'attendance', 'present'].includes(raw)) return 'attendance';
    if (['결근', '미출근', 'absent', 'absence'].includes(raw)) return 'absent';
    if (['반차', '반일', '반공수', 'half', 'halfday'].includes(raw)) return 'half';
    return undefined;
};

export const normalizeSiteTypeValue = (value: unknown) => {
    const raw = getCellString(value).replace(/\s+/g, '');
    if (!raw) return undefined;
    if (raw.includes('도급')) return '도급';
    if (raw.includes('직영')) return '직영';
    if (raw.includes('지원')) return '지원';
    return undefined;
};

export const normalizePaymentMethodValue = (value: unknown) => {
    const raw = getCellString(value).replace(/\s+/g, '');
    if (!raw) return undefined;
    if (raw.includes('계산서') || raw.includes('세금계산서')) return '계산서';
    if (raw.includes('노무')) return '노무';
    return undefined;
};
