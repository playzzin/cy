import React from 'react';
import { HotTable } from '@handsontable/react';
import type Handsontable from 'handsontable';
import { registerAllModules } from 'handsontable/registry';
import 'handsontable/dist/handsontable.full.min.css';

registerAllModules();

interface WorkbookInputHotTableProps {
    hotRef: React.Ref<any>;
    data: any[];
    dataSchema: any;
    columns: any[];
    colHeaders: string[];
    cells: any;
    readOnly?: boolean;
    beforePaste: any;
    beforeChange: any;
    afterChange: any;
    beforeOnCellMouseDown: any;
}

function keepDateColumnWidth(this: Handsontable.Core, newWidth: number, column: number) {
    if (this.colToProp(column) !== 'date') return;
    const minimumWidth = this.getColumnMeta(column).width;
    if (typeof minimumWidth === 'number' && newWidth < minimumWidth) {
        // A drag already recorded the manual width before this hook runs.
        return this.getPlugin('manualColumnResize').setManualSize(column, minimumWidth);
    }
}

// Handsontable의 내장 IME 포커스 흐름을 사용해야 한글 조합 첫 글자가 보존된다.
const WorkbookInputHotTable: React.FC<WorkbookInputHotTableProps> = ({
    hotRef,
    data,
    dataSchema,
    columns,
    colHeaders,
    cells,
    readOnly = false,
    beforePaste,
    beforeChange,
    afterChange,
    beforeOnCellMouseDown,
}) => (
    <HotTable
        ref={hotRef}
        data={data}
        dataSchema={dataSchema}
        columns={columns}
        colHeaders={colHeaders}
        rowHeaders={true}
        rowHeights={34}
        columnHeaderHeight={42}
        width="100%"
        height="min(68vh, 760px)"
        stretchH="all"
        fixedColumnsStart={2}
        manualColumnResize={true}
        beforeColumnResize={keepDateColumnWidth}
        contextMenu={true}
        minSpareRows={8}
        licenseKey="non-commercial-and-evaluation"
        beforePaste={beforePaste}
        beforeChange={beforeChange}
        afterChange={afterChange}
        beforeOnCellMouseDown={beforeOnCellMouseDown}
        copyPaste={true}
        imeFastEdit={true}
        outsideClickDeselects={true}
        className="excel-handsontable"
        cells={cells}
        readOnly={readOnly}
    />
);

export default React.memo(WorkbookInputHotTable);
