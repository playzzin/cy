import React from 'react';
import { render, screen } from '@testing-library/react';
import WorkbookInputHotTable from './WorkbookInputHotTable';

const mockHotTableProps = jest.fn();

jest.mock('@handsontable/react', () => ({
    HotTable: jest.requireActual('react').forwardRef((props: Record<string, unknown>, _ref: unknown) => {
        mockHotTableProps(props);
        return jest.requireActual('react').createElement('div', {
            'data-testid': 'workbook-input-hot-table',
            'data-ime-fast-edit': String(props.imeFastEdit),
            'data-after-init': String(typeof props.afterInit),
            'data-after-selection-end': String(typeof props.afterSelectionEnd),
            'data-before-key-down': String(typeof props.beforeKeyDown),
            'data-modify-focused-element': String(typeof props.modifyFocusedElement),
            'data-grid-height': String(props.height),
            'data-fixed-columns': String(props.fixedColumnsStart),
            'data-outside-click-deselects': String(props.outsideClickDeselects),
        });
    }),
}));

jest.mock('handsontable/registry', () => ({
    registerAllModules: jest.fn(),
}));

const renderInputTable = () => render(
    <WorkbookInputHotTable
        hotRef={React.createRef()}
        data={[]}
        dataSchema={{}}
        columns={[]}
        colHeaders={[]}
        cells={() => ({})}
        beforePaste={jest.fn()}
        beforeChange={jest.fn()}
        afterChange={jest.fn()}
        beforeOnCellMouseDown={jest.fn()}
    />
);

describe('WorkbookInputHotTable', () => {
    it('한글 입력은 내장 IME 흐름만 사용하고 수동 포커스 훅을 연결하지 않는다', () => {
        renderInputTable();

        const hotTable = screen.getByTestId('workbook-input-hot-table');
        expect(hotTable.getAttribute('data-ime-fast-edit')).toBe('true');
        expect(hotTable.getAttribute('data-after-init')).toBe('undefined');
        expect(hotTable.getAttribute('data-after-selection-end')).toBe('undefined');
        expect(hotTable.getAttribute('data-before-key-down')).toBe('undefined');
        expect(hotTable.getAttribute('data-modify-focused-element')).toBe('undefined');
        expect(hotTable.getAttribute('data-grid-height')).toBe('min(68vh, 760px)');
        expect(hotTable.getAttribute('data-fixed-columns')).toBe('2');
        expect(hotTable.getAttribute('data-outside-click-deselects')).toBe('true');
    });

    it('날짜 열을 줄일 때 설정한 최소 폭을 적용한다', () => {
        renderInputTable();
        const { beforeColumnResize } = mockHotTableProps.mock.calls.at(-1)![0];
        const setManualSize = jest.fn((_column: number, width: number) => width);
        const table = {
            colToProp: (column: number) => column === 1 ? 'date' : 'partnerName',
            getColumnMeta: () => ({ width: 112 }),
            getPlugin: () => ({ setManualSize }),
        };

        expect(beforeColumnResize.call(table, 78, 1, false)).toBe(112);
        expect(beforeColumnResize.call(table, 120, 1, false)).toBeUndefined();
        expect(beforeColumnResize.call(table, 78, 2, false)).toBeUndefined();
        expect(setManualSize).toHaveBeenCalledTimes(1);
        expect(setManualSize).toHaveBeenCalledWith(1, 112);
    });
});
