export const MAX_DELEGATORS_PER_PAGE = 20;
export const DEFAULT_DELEGATORS_PER_PAGE = 20;

export const clampDelegatorsPerPage = (value: number): number => {
    if (!Number.isFinite(value) || value <= 0) return 1;
    return Math.min(Math.floor(value), MAX_DELEGATORS_PER_PAGE);
};

export const paginateDelegators = <T,>(items: T[], requestedPerPage: number): T[][] => {
    const pageSize = clampDelegatorsPerPage(requestedPerPage);
    const pages: T[][] = [];

    for (let index = 0; index < items.length; index += pageSize) {
        pages.push(items.slice(index, index + pageSize));
    }

    return pages;
};

export const fitDelegatorRows = (
    heights: number[], requestedPerPage: number, firstPage: number, continuation: number, footer: number
): number[] => {
    const limit = clampDelegatorsPerPage(requestedPerPage);
    const sizes: number[] = [];
    let available = firstPage;
    let count = 0;
    heights.forEach((height, index) => {
        const required = height + (index === heights.length - 1 ? footer : 0);
        if (count && (count >= limit || required > available)) {
            sizes.push(count);
            count = 0;
            available = continuation;
        }
        count += 1;
        available -= height;
    });
    if (count) sizes.push(count);
    return sizes;
};

export const measureDelegationPages = (root: HTMLElement, limit: number): number[] | null => {
    const body = root.querySelector('.delegation-letter-body')?.getBoundingClientRect();
    const heading = root.querySelector('.delegation-list-heading')?.getBoundingClientRect();
    const rows = root.querySelectorAll('.delegation-workers-table tbody tr');
    if (!body?.height || !heading || !rows.length) return null;

    const firstRow = rows[0].getBoundingClientRect();
    const footer = root.querySelector('.delegation-workers-table tfoot')?.getBoundingClientRect().height ?? 0;
    // Leave a small allowance for collapsed borders and print rounding.
    const firstPage = body.bottom - firstRow.top - 3;
    const continuation = body.height - (firstRow.top - heading.top) - 3;
    return fitDelegatorRows(
        Array.from(rows, row => row.getBoundingClientRect().height),
        limit, firstPage, continuation, footer
    );
};
