import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { WorkbookLedgerEntry } from '../../services/workbookLedgerService';

const mockGetEntries = jest.fn();
const mockLinkSalesAdjustment = jest.fn();
jest.mock('sweetalert2', () => ({ __esModule: true, default: { fire: jest.fn() } }));
jest.mock('../../config/firebase', () => ({ db: {} }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'search-test' } }) }));
jest.mock('../../services/companyService', () => ({ companyService: { getActiveCompanies: async () => [] } }));
jest.mock('../../services/siteService', () => ({ siteService: { getSites: async () => [] } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: async () => [] } }));
jest.mock('../../services/accountDirectoryService', () => ({ accountDirectoryService: { getEntriesByCategory: async () => [] } }));
jest.mock('../../services/aiSettingsService', () => ({ aiSettingsService: {} }));
jest.mock('../../services/quarterVatPaymentService', () => ({ createQuarterVatPaymentService: () => ({ getPayments: async () => [] }) }));
jest.mock('../../services/taxInvoiceBulkImportService', () => ({ createTaxInvoiceDuplicateFingerprint: () => '' }));
jest.mock('./components/TaxInvoiceBulkImportModal', () => () => null);
jest.mock('../../components/common/AppIntroScreen', () => () => <div>조회 중</div>);
jest.mock('../../services/workbookLedgerService', () => {
    const service = {
        getEntries: (...args: unknown[]) => mockGetEntries(...args),
        linkSalesAdjustment: (...args: unknown[]) => mockLinkSalesAdjustment(...args),
        invalidateCache: jest.fn(),
    };
    return { ...jest.requireActual('../../services/workbookLedgerService'), createWorkbookLedgerService: () => service };
});

const { default: WorkbookLedgerPage } = require('./WorkbookLedgerPage') as typeof import('./WorkbookLedgerPage');
const makeInvoice = (id: string, partnerName: string, siteName: string, teamName: string): WorkbookLedgerEntry => ({
    id, partnerName, siteName, teamName, transactionType: '매출', date: '2026-09-01', description: id,
    supplyAmount: 100000, taxAmount: 10000, totalAmount: 110000, paymentAmount: 0,
});
const entries = [
    makeInvoice('a-gwangmyeong', '테스트건설 A', '광명 현장', '검증 1팀'),
    makeInvoice('a-seoul', '테스트건설 A', '서울 현장', '검증 2팀'),
    makeInvoice('b-gwangmyeong', '테스트건설 B', '광명 현장', '검증 1팀'),
    makeInvoice('a-gwangmyeong-team2', '테스트건설 A', '광명 현장', '검증 2팀'),
];

const setSearch = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: '조회' }));
const resultCells = (value: string) => within(screen.getByRole('table')).queryAllByRole('cell', { name: value });
const renderLedgerInApp = () => render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <main><WorkbookLedgerPage /></main>
    </MemoryRouter>
);

describe('sales and receivables payment history', () => {
    const withAdvance = makeInvoice('with-advance', '테스트건설 A', '선수금 보유 현장', '검증 팀');
    const withoutAdvance = makeInvoice('without-advance', '테스트건설 B', '선수금 없는 현장', '검증 팀');
    const paidInvoice = makeInvoice('fully-paid', '테스트건설 A', '완납 현장', '검증 팀');
    const paidReceipt = {
        ...paidInvoice,
        id: 'linked-receipt',
        date: '2026-09-02',
        supplyAmount: 0,
        taxAmount: 0,
        totalAmount: 0,
        paymentAmount: 130000,
        matchedEntryId: paidInvoice.id,
        note: '계좌 입금 확인',
    };
    const partialReceipt = {
        ...paidReceipt,
        id: 'partial-receipt',
        siteName: withAdvance.siteName,
        matchedEntryId: withAdvance.id,
        paymentAmount: 20000,
    };

    const resultRow = (name: RegExp) => within(screen.getByRole('row', { name }));

    beforeEach(() => {
        window.sessionStorage.clear();
        window.sessionStorage.setItem('workbook-ledger:cheongyeon:active-tab', 'summary');
        mockGetEntries.mockReset().mockImplementation(async (options) => (
            [withAdvance, withoutAdvance, paidInvoice, paidReceipt, partialReceipt].filter((entry) => (
                entry.transactionType === options.transactionType
                && (!options.startDate || entry.date >= options.startDate)
                && (!options.endDate || entry.date <= options.endDate)
            ))
        ));
    });

    const mountSummary = async () => {
        renderLedgerInApp();
        setSearch('검색시작일', '2026-09-01');
        setSearch('검색종료일', '2026-09-01');
        submit();
        await waitFor(() => expect(resultRow(/선수금 보유 현장/).getByRole('button', { name: '선수금' })).toBeEnabled());
    };

    it('keeps the same receivables actions on every row and enables advance use only for an eligible partner', async () => {
        await mountSummary();
        for (const site of [/선수금 보유 현장/, /선수금 없는 현장/]) {
            expect(resultRow(site).getAllByRole('button').map((button) => button.textContent)).toEqual(['입금', '선수금', '내역']);
        }
        expect(resultRow(/선수금 없는 현장/).getByRole('button', { name: '선수금' })).toBeDisabled();
        expect(screen.queryByRole('row', { name: /완납 현장/ })).not.toBeInTheDocument();

        fireEvent.click(resultRow(/선수금 보유 현장/).getByRole('button', { name: '내역' }));
        const history = within(screen.getByRole('dialog', { name: '입금내역' }));
        const payment = within(history.getByRole('row', { name: /20,000 계좌 입금 확인/ }));
        expect(payment.getByRole('button', { name: '수정' })).toBeEnabled();
    });

    it('shows read-only receipt details for a fully paid sale and an empty history for an unpaid sale', async () => {
        await mountSummary();
        fireEvent.click(screen.getByRole('tab', { name: '매출' }));
        expect(screen.queryByRole('columnheader', { name: '선수금' })).not.toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: '입금내역' })).toBeInTheDocument();
        await waitFor(() => expect(resultRow(/완납 현장/).getByRole('button', { name: '입금내역' })).toBeEnabled());

        fireEvent.click(resultRow(/완납 현장/).getByRole('button', { name: '입금내역' }));
        const dialog = screen.getByRole('dialog', { name: '입금내역' });
        expect(screen.getByRole('main')).not.toContainElement(dialog);
        const history = within(dialog);
        expect(history.getByRole('row', { name: '2026-09-02 130,000 계좌 입금 확인' })).toBeInTheDocument();
        expect(history.getAllByRole('button')).toEqual([history.getByRole('button', { name: '내역 닫기' })]);
        fireEvent.click(history.getByRole('button', { name: '내역 닫기' }));
        expect(dialog).not.toBeInTheDocument();

        fireEvent.click(resultRow(/선수금 없는 현장/).getByRole('button', { name: '입금내역' }));
        expect(within(screen.getByRole('dialog', { name: '입금내역' })).getByText('등록된 입금내역이 없습니다.')).toBeInTheDocument();
    });
});

describe('manual sales credit matching', () => {
    const sale = makeInvoice('original', '가상 거래처', '기존 현장', '검증 팀');
    const payment = { ...sale, id: 'receipt', date: '2026-09-02', totalAmount: 0, paymentAmount: 80000, matchedEntryId: sale.id };
    const credit = { ...sale, id: 'credit', date: '2026-09-03', siteName: '정정 현장', totalAmount: -30000 };
    let records: WorkbookLedgerEntry[];
    beforeAll(() => {
        HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
        HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    });
    beforeEach(() => {
        window.sessionStorage.clear();
        window.sessionStorage.setItem('workbook-ledger:cheongyeon:active-tab', 'summary');
        records = [sale, payment, credit];
        mockGetEntries.mockReset().mockImplementation(async () => records);
        mockLinkSalesAdjustment.mockReset().mockImplementation(async (adjustment, invoice) => {
            records = records.map((item) => item.id === adjustment.id ? { ...item, matchedEntryId: invoice.id } : item);
        });
    });
    const openMatching = async () => {
        renderLedgerInApp();
        setSearch('검색시작일', '2026-09-01');
        setSearch('검색종료일', '2026-09-01');
        submit();
        fireEvent.click(await screen.findByRole('button', { name: '마이너스 연결' }));
        return screen.findByRole('dialog', { name: '마이너스 계산서 연결' });
    };
    it('requires an explicit choice, refreshes outstanding rows and shows the credit separately in sales history', async () => {
        const picker = within(await openMatching());
        const save = picker.getByRole('button', { name: '연결 저장' });
        expect(save).toBeDisabled();
        expect(picker.getByText(/자동추천 · 잔액 일치/)).toBeInTheDocument();
        fireEvent.click(picker.getByRole('radio', { name: /정정 현장/ }));
        expect(picker.getByText(/연결 후 미수금 0원/)).toBeInTheDocument();
        fireEvent.click(save);
        await waitFor(() => expect(mockLinkSalesAdjustment).toHaveBeenCalledWith(credit, sale, 'search-test'));
        expect(await screen.findByText('조회 결과가 없습니다.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: '매출' }));
        await waitFor(() => expect(screen.getByRole('button', { name: '입금내역' })).toBeEnabled());
        fireEvent.click(screen.getByRole('button', { name: '입금내역' }));
        const dialog = screen.getByRole('dialog', { name: '입금내역' });
        const history = within(dialog);
        expect(history.getByText('마이너스 계산서 · 직접 연결')).toBeInTheDocument();
        expect(history.getByText('2026-09-03 · -30,000원')).toBeInTheDocument();
        expect(history.getByText('80,000원')).toBeInTheDocument();
        expect(history.queryByText(/자동매칭 합계/)).not.toBeInTheDocument();
        expect(screen.getByRole('main')).not.toContainElement(dialog);
        fireEvent.click(history.getByText('마이너스 계산서 · 직접 연결'));
        expect(dialog).toBeInTheDocument();
        fireEvent.click(history.getByRole('button', { name: '내역 닫기' }));
        expect(dialog).not.toBeInTheDocument();
    });
    it('lets the user cancel and refuses to save an outdated balance', async () => {
        const picker = within(await openMatching());
        fireEvent.click(picker.getByRole('radio'));
        fireEvent.click(picker.getByRole('button', { name: '취소' }));
        expect(mockLinkSalesAdjustment).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: '마이너스 연결' }));
        fireEvent.click(screen.getByRole('radio'));
        records = [sale, { ...payment, paymentAmount: 85000 }, credit];
        fireEvent.click(screen.getByRole('button', { name: '연결 저장' }));
        await waitFor(() => expect(screen.getAllByRole('cell', { name: '25,000' }).length).toBeGreaterThan(0));
        expect(mockLinkSalesAdjustment).not.toHaveBeenCalled();
    });

    it('loads older sales for a recent DB credit and never picks one of two equal balances by itself', async () => {
        const another = { ...sale, id: 'second', paymentAmount: 80000, siteName: '다른 현장' };
        records = [sale, payment, credit, another];
        window.sessionStorage.setItem('workbook-ledger:cheongyeon:active-tab', 'database');
        mockGetEntries.mockImplementation(async (options) => options.limitCount
            ? records.filter((item) => item.id === credit.id) : records);
        render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><WorkbookLedgerPage /></MemoryRouter>);
        fireEvent.click(await screen.findByRole('button', { name: '마이너스 연결' }));
        const picker = within(await screen.findByRole('dialog', { name: '마이너스 계산서 연결' }));
        expect(picker.getAllByRole('radio')).toHaveLength(2);
        expect(picker.queryByText(/자동추천/)).not.toBeInTheDocument();
        expect(picker.getByRole('button', { name: '연결 저장' })).toBeDisabled();
        fireEvent.change(picker.getByRole('searchbox'), { target: { value: '다른 현장' } });
        fireEvent.click(picker.getByRole('radio'));
        fireEvent.click(picker.getByRole('button', { name: '연결 저장' }));
        await waitFor(() => expect(mockLinkSalesAdjustment).toHaveBeenCalledWith(credit, another, 'search-test'));
        expect(await screen.findByRole('button', { name: '연결 변경' })).toBeEnabled();
    });
});

describe.each(['ledger', 'summary'] as const)('%s combined search', (tab) => {
    beforeEach(() => {
        window.sessionStorage.clear();
        window.sessionStorage.setItem('workbook-ledger:cheongyeon:active-tab', tab);
        mockGetEntries.mockReset().mockResolvedValue(entries);
    });

    const mount = async () => {
        render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><WorkbookLedgerPage /></MemoryRouter>);
        setSearch('검색시작일', '2026-09-01');
        setSearch('검색종료일', '2026-09-30');
        submit();
        await waitFor(() => expect(resultCells('광명 현장')).toHaveLength(3));
    };

    it('keeps the partner when narrowing, changing, and clearing the site', async () => {
        await mount();
        setSearch('거래처 검색', '테스트건설 A');
        submit();
        expect(resultCells('테스트건설 A')).toHaveLength(3);
        expect(resultCells('테스트건설 B')).toHaveLength(0);

        setSearch('현장명 검색', '광명');
        submit();
        expect(resultCells('광명 현장')).toHaveLength(2);
        expect(resultCells('서울 현장')).toHaveLength(0);
        expect(resultCells('테스트건설 B')).toHaveLength(0);

        setSearch('현장명 검색', '서울');
        fireEvent.keyDown(screen.getByRole('textbox', { name: '현장명 검색' }), { key: 'Enter' });
        expect(screen.getByRole('textbox', { name: '거래처 검색' })).toHaveValue('테스트건설 A');
        expect(resultCells('서울 현장')).toHaveLength(1);
        expect(resultCells('광명 현장')).toHaveLength(0);

        setSearch('현장명 검색', '');
        submit();
        expect(resultCells('테스트건설 A')).toHaveLength(3);
        expect(resultCells('테스트건설 B')).toHaveLength(0);
    });

    it('combines all three fields and permits a site-only search', async () => {
        await mount();
        setSearch('거래처 검색', '테스트건설 A');
        setSearch('현장명 검색', '광명');
        setSearch('팀명 검색', '검증 2팀');
        fireEvent.keyDown(screen.getByRole('textbox', { name: '팀명 검색' }), { key: 'Enter' });
        expect(resultCells('테스트건설 A')).toHaveLength(1);
        expect(resultCells('검증 2팀')).toHaveLength(1);
        expect(resultCells('테스트건설 B')).toHaveLength(0);

        setSearch('거래처 검색', '');
        setSearch('팀명 검색', '');
        submit();
        expect(resultCells('광명 현장')).toHaveLength(3);
        expect(resultCells('테스트건설 B')).toHaveLength(1);
        expect(resultCells('서울 현장')).toHaveLength(0);
    });

    it('preserves combined filters in monthly searches and when moving between months', async () => {
        await mount();
        setSearch('거래처 검색', '테스트건설 A');
        setSearch('현장명 검색', '광명');
        fireEvent.click(screen.getByRole('tab', { name: '월별' }));
        fireEvent.change(screen.getByLabelText(tab === 'ledger' ? '거래장 조회월' : '전체조회 조회월'), { target: { value: '2026-09' } });
        submit();
        await waitFor(() => expect(resultCells('광명 현장')).toHaveLength(2));
        expect(resultCells('테스트건설 B')).toHaveLength(0);
        fireEvent.click(screen.getByRole('button', { name: '다음 달 조회' }));
        await waitFor(() => expect(resultCells('광명 현장')).toHaveLength(0));
        expect(screen.getByRole('textbox', { name: '거래처 검색' })).toHaveValue('테스트건설 A');
        expect(screen.getByRole('textbox', { name: '현장명 검색' })).toHaveValue('광명');
        fireEvent.click(screen.getByRole('button', { name: '이전 달 조회' }));
        await waitFor(() => expect(resultCells('광명 현장')).toHaveLength(2));
    });

    it('does not submit incomplete Korean composition and shows no rows for an unmatched combination', async () => {
        await mount();
        setSearch('거래처 검색', '테스트건설 B');
        setSearch('현장명 검색', '서울');
        fireEvent.keyDown(screen.getByRole('textbox', { name: '현장명 검색' }), { key: 'Enter', isComposing: true });
        expect(resultCells('광명 현장')).toHaveLength(3);
        fireEvent.keyDown(screen.getByRole('textbox', { name: '현장명 검색' }), { key: 'Enter' });
        expect(resultCells('테스트건설 A')).toHaveLength(0);
        expect(resultCells('테스트건설 B')).toHaveLength(0);
        expect(screen.getByText('조회 결과가 없습니다.')).toBeInTheDocument();
    });
});

describe.each(['cheongyeon', 'dawon'] as const)('%s ledger transaction type switch', (tenantKey) => {
    const purchaseEntries = entries.map((entry) => ({
        ...entry,
        id: `purchase-${entry.id}`,
        description: `purchase-${entry.id}`,
        transactionType: '매입' as const,
        supplyAmount: 200000,
        taxAmount: 20000,
        totalAmount: 220000,
    }));
    const paymentEntries = [entries[0], purchaseEntries[0]].map((entry) => ({
        ...entry,
        id: `payment-${entry.id}`,
        description: `payment-${entry.id}`,
        date: '2026-09-02',
        supplyAmount: 0,
        taxAmount: 0,
        totalAmount: 0,
        paymentAmount: entry.transactionType === '매출' ? 20000 : 40000,
        matchedEntryId: entry.id,
    }));

    beforeEach(() => {
        window.sessionStorage.clear();
        window.sessionStorage.setItem(`workbook-ledger:${tenantKey}:active-tab`, 'ledger');
        mockGetEntries.mockReset().mockImplementation(async (options) => (
            [...entries, ...purchaseEntries, ...paymentEntries].filter((entry) => (
                entry.transactionType === options.transactionType
                && entry.date >= options.startDate
                && entry.date <= options.endDate
            ))
        ));
    });

    it.each(['기간별', '월별'])('immediately switches rows, amounts, and query type while preserving %s filters', async (dateMode) => {
        render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <WorkbookLedgerPage tenantKey={tenantKey} />
        </MemoryRouter>);
        setSearch('검색시작일', '2026-09-01');
        setSearch('검색종료일', '2026-09-30');
        setSearch('거래처 검색', '테스트건설 A');
        setSearch('현장명 검색', '광명');
        setSearch('팀명 검색', '검증 1팀');
        if (dateMode === '월별') {
            fireEvent.click(screen.getByRole('tab', { name: '월별' }));
            setSearch('거래장 조회월', '2026-09');
        }
        submit();
        await waitFor(() => expect(resultCells('a-gwangmyeong')).toHaveLength(1));

        // Unsubmitted text remains a draft; switching type preserves the displayed search.
        setSearch('현장명 검색', '서울');
        const typeButtons = within(screen.getByRole('group', { name: '조회 구분' }));
        for (const transactionType of ['매입', '매출'] as const) {
            mockGetEntries.mockClear();
            fireEvent.click(typeButtons.getByRole('button', { name: transactionType }));
            await waitFor(() => expect(mockGetEntries).toHaveBeenLastCalledWith(expect.objectContaining({
                startDate: '2026-09-01', endDate: '2026-09-30', transactionType,
            })));

            const isPurchase = transactionType === '매입';
            const description = isPurchase ? 'purchase-a-gwangmyeong' : 'a-gwangmyeong';
            await waitFor(() => expect(resultCells(description)).toHaveLength(1));
            expect(resultCells(isPurchase ? 'a-gwangmyeong' : 'purchase-a-gwangmyeong')).toHaveLength(0);
            expect(resultCells('광명 현장')).toHaveLength(2);
            expect(resultCells('서울 현장')).toHaveLength(0);
            expect(resultCells('테스트건설 B')).toHaveLength(0);
            expect(resultCells('검증 2팀')).toHaveLength(0);
            expect(screen.getByRole('columnheader', { name: `${transactionType}금액` })).toBeInTheDocument();
            expect(screen.getByRole('columnheader', { name: isPurchase ? '지급금액' : '입금금액' })).toBeInTheDocument();
            const totals = within(screen.getByRole('row', { name: /합계/ }));
            expect(totals.getByRole('cell', { name: isPurchase ? '220,000' : '110,000' })).toBeInTheDocument();
            expect(totals.getByRole('cell', { name: isPurchase ? '40,000' : '20,000' })).toBeInTheDocument();
            expect(totals.getByRole('cell', { name: isPurchase ? '180,000' : '90,000' })).toBeInTheDocument();
            expect(typeButtons.getByRole('button', { name: transactionType })).toHaveAttribute('aria-pressed', 'true');
            expect(typeButtons.getByRole('button', { name: isPurchase ? '매출' : '매입' })).toHaveAttribute('aria-pressed', 'false');
            expect(screen.getByLabelText('거래처 검색')).toHaveValue('테스트건설 A');
            expect(screen.getByLabelText('현장명 검색')).toHaveValue('서울');
            expect(screen.getByLabelText('팀명 검색')).toHaveValue('검증 1팀');
        }
    });
});
