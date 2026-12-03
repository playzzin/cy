import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import DataConsolePage from './DataConsolePage';
import { getDataConsolePage, type DataConsoleRow } from '../../services/dataConsoleService';

jest.mock('../../services/dataConsoleService', () => ({ getDataConsolePage: jest.fn() }));
jest.mock('ag-grid-community', () => ({ ModuleRegistry: { registerModules: jest.fn() } }));
jest.mock('ag-grid-react', () => ({ AgGridReact: ({ rowData }: { rowData: DataConsoleRow[] }) => <div>{rowData.map(row => <p key={row.id}>{row.id}</p>)}</div> }));

beforeEach(() => jest.mocked(getDataConsolePage).mockReset());

it('전체 일보 건수와 로드 건수를 구분하고 다음 문서를 기존 표에 추가한다', async () => {
    jest.mocked(getDataConsolePage).mockImplementation(async (collection, cursor) => {
        if (collection === 'workers') return { rows: [], nextCursor: null, total: 0 };
        if (!cursor) return { rows: [{ id: 'report-0001' }], nextCursor: 'report-0001', total: 4436 };
        return { rows: [{ id: 'report-0002' }], nextCursor: null, total: undefined };
    });
    render(<DataConsolePage />);
    fireEvent.click(screen.getByRole('button', { name: /Daily reports/ }));
    expect(await screen.findByText('1 of 4,436 loaded')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('2 of 4,436 loaded')).toBeInTheDocument();
    expect(screen.getByText('report-0001')).toBeInTheDocument();
    expect(screen.getByText('report-0002')).toBeInTheDocument();
    expect(getDataConsolePage).toHaveBeenLastCalledWith('daily_reports', 'report-0001');
});

it('이전 컬렉션 조회가 늦게 끝나도 선택한 일보의 표와 건수를 유지한다', async () => {
    let resolveWorkers: ((value: Awaited<ReturnType<typeof getDataConsolePage>>) => void) | undefined;
    jest.mocked(getDataConsolePage).mockImplementation(async collection => collection === 'workers'
        ? new Promise(resolve => { resolveWorkers = resolve; })
        : { rows: [{ id: 'current-report' }], nextCursor: null, total: 1 });
    render(<DataConsolePage />);
    fireEvent.click(screen.getByRole('button', { name: /Daily reports/ }));
    expect(await screen.findByText('current-report')).toBeInTheDocument();

    await act(async () => { resolveWorkers?.({ rows: [{ id: 'previous-worker' }], nextCursor: null, total: 1 }); });
    expect(screen.queryByText('previous-worker')).not.toBeInTheDocument();
    expect(screen.getByText('current-report')).toBeInTheDocument();
    expect(screen.getByText('1 of 1 loaded')).toBeInTheDocument();
});
