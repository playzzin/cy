import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import MaterialCatalog from './MaterialCatalog';
import { contents, chapters, diameters, lengths, references, searchCatalog, sheets } from './catalog';

jest.mock('../../../contexts/SiteModeContext', () => ({ useSiteMode: () => ({ isDarkMode: false }) }));

const open = (page = 1) => render(<MemoryRouter initialEntries={['/company/materials?page=' + page]}><MaterialCatalog /></MemoryRouter>);

it('표지와 목차 다음의 모든 쪽을 한 번씩 연결하고 표의 열 수를 유지한다', () => {
    expect(chapters.flatMap(item => contents(item.start).map(sheet => sheet.page))).toEqual(Array.from({length:22}, (_, i) => i + 3));
    expect(lengths).toHaveLength(10);
    expect(diameters).toHaveLength(6);
    expect(references).toHaveLength(9);
    for (const sheet of sheets) {
        for (const block of sheet.blocks) {
            for (const row of block.rows) expect(row).toHaveLength(block.headers.length);
        }
    }
    expect(searchCatalog('bds b1215').map(s => s.page)).toEqual([7]);
    expect(searchCatalog('수직재 1291').some(s => s.page===6)).toBe(true);
    expect(searchCatalog('안전발판 500x1817').some(s => s.page === 12)).toBe(true);
});

it('목차에서 모델을 찾고 해당 PDF 쪽과 제품 확대 화면을 연다', () => {
    open();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'JB42' } });
    fireEvent.click(screen.getByRole('link', { name: /브래킷 · 벽이음재/ }));
    expect(screen.getByRole('link', { name:'원본 14쪽 보기' })).toHaveAttribute('href','/company-materials/cheongyeon-eng.pdf#page=14');
    const table = within(screen.getByRole('table', { name: '잭 베이스 규격' }));
    expect(table.getByRole('row',{ name: /JB42/ })).toHaveTextContent('JB42Ø42.76005.5');
    const modal = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    fireEvent.click(screen.getByRole('button', {name: 'JB42 · 600 mm 확대'}));
    HTMLDialogElement.prototype.showModal = modal;
    expect(screen.getByAltText('JB42 · 600 mm')).toHaveAttribute('src','/company-materials/14-7.webp');
});

it('두 종류 수평재의 중심 간격과 부재 자체 길이를 구분한다', () => {
    open(15);
    const rows = within(screen.getByRole('table',{name:'모델별 길이와 중심 간격 규격'})).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(6);
    expect(within(rows[0]).getAllByRole('cell').map(c=>c.textContent)).toEqual(['1,769','1,829','1,817','12']);
    for (const row of rows) {
        const cells = within(row).getAllByRole('cell').map(c=>Number(c.textContent?.replace(',','')));
        expect(cells[1]-cells[2]).toBe(12);
    }
});

it('발판 폭이 바뀌어도 같은 길이의 겸용 규격을 유지한다', () => {
    open(12);
    for (const width of [250,400,500]) {
        fireEvent.click(screen.getByRole('button', { name: '폭 ' + width + ' mm' }));
        expect(screen.getByRole('button', { name: width + ' × 1,817 확대' })).toHaveTextContent('1,817(1,829)');
    }
});
