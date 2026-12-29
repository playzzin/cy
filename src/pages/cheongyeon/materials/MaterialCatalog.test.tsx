import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import MaterialCatalog from './MaterialCatalog';
import { readChoice } from './catalogSelection';
import { contents, chapters, diameters, lengths, references, searchCatalog, sheets } from './catalog';

jest.mock('../../../contexts/SiteModeContext', () => ({ useSiteMode: () => ({ isDarkMode: false }) }));

const open = (page = 1) => render(<MemoryRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}} initialEntries={['/company/materials?page=' + page]}><MaterialCatalog /></MemoryRouter>);

it('표지와 목차 다음의 모든 쪽을 한 번씩 연결하고 표의 열 수를 유지한다', () => {
    expect(chapters.flatMap(item => contents(item.start).map(sheet => sheet.page))).toEqual(Array.from({length:24}, (_, i) => i + 3));
    expect(lengths).toHaveLength(10);
    expect(diameters).toHaveLength(6);
    expect(references).toHaveLength(12);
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

it('멍에재와 승강 자재를 이름, 별칭과 규격으로 찾고 기존 쪽 번호를 유지한다',()=>{
    expect(searchCatalog('멍에 2500')[0]).toMatchObject({page:25,selection:{item:'1.3'}});
    expect(searchCatalog('해치 500×1817')[0]).toMatchObject({page:13,selection:{item:'1.3'}});
    expect(searchCatalog('계단 400×2637')[0]).toMatchObject({page:13,selection:{item:'1.2'}});
    expect(searchCatalog('워킹타워').map(s=>s.page)).toEqual(expect.arrayContaining([9,26]));
    expect(readChoice(sheets.find(s=>s.page===9)!,new URLSearchParams('part=4&access=stairs'))).toEqual({part:'4'});
});

it('13쪽 개폐형 발판의 길이 비교와 상세를 확대하면 같은 세로 개방 예시가 표시된다',()=>{
    open(13);
    const modal = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    try {
        expect(screen.getByRole('link',{name:/명진공업 제품 사진·규격/})).toHaveAttribute('href','https://www.myungjin.kr/bbs/content.php?co_id=03_01');
        expect(screen.getByText(/청연 보유품의 덮개 크기/)).toBeInTheDocument();
        const row=screen.getByRole('button',{name:'개폐형 발판 · 500 × 1,817 mm 확대'});
        expect(within(row).getByAltText('')).toHaveAttribute('src','/company-materials/13-hatch-top.webp');
        for(const trigger of [row,screen.getByRole('button',{name:/사다리 위의 작은 덮개/})]){
            fireEvent.click(trigger);
            expect(within(screen.getByRole('dialog')).getByText(/걸쇠 형상은 미확인/)).toBeVisible();
            expect(screen.getByRole('img',{name:/개폐형 발판.*세로 개방 구조 예시.*AI 생성/}))
                .toHaveAttribute('src','/company-materials/13-hatch-open.webp');
        }
    } finally {
        HTMLDialogElement.prototype.showModal=modal;
    }
});

it('해치·사다리와 워킹타워의 공통 부재를 고를 때 조립 예시가 유지된다',()=>{
    open(9);
    const press=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
    press('해치·사다리');
    press('수직재 위치');
    expect(screen.getByRole('button',{name:'수직사다리 위치'})).toBeInTheDocument();
    press('워킹타워');
    expect(screen.queryByRole('button',{name:'수직사다리 위치'})).not.toBeInTheDocument();
    press('잭 베이스 위치');
    expect(screen.getByRole('button',{name:'시스템 계단 위치'})).toBeInTheDocument();
    press('기본 발판');
    expect(screen.getByRole('button',{name:'안전발판 위치'})).toHaveAttribute('aria-pressed','true');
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

it('6개 수평재의 3개 측정 기준이 규격표 및 공유 주소와 일치한다', () => {
    open(15);
    const rows = within(screen.getByRole('table',{name:'모델별 길이와 중심 간격 규격'})).getAllByRole('row').slice(1);
    const options = within(screen.getByRole('group',{name:'측정 기준'})).getAllByRole('button');
    for (const row of rows) {
        const model = within(row).getByRole('button');
        fireEvent.click(model);
        expect(screen.getByLabelText('수평재 모델')).toHaveValue(model.textContent);
        options.forEach((option,i)=>{
            fireEvent.click(option);
            expect(option).toHaveAttribute('aria-pressed','true');
            expect(screen.getByRole('status')).toHaveTextContent(within(row).getAllByRole('cell')[i].textContent!);
        });
    }
    expect(readChoice(sheets.find(s=>s.page===15)!,new URLSearchParams('model=H-12&measure=scaffold')))
        .toEqual({model:'H-12',measure:'scaffold'});
});

it('발판 폭이 바뀌어도 같은 길이의 겸용 규격을 유지한다', () => {
    open(12);
    for (const width of [250,400,500]) {
        fireEvent.click(screen.getByRole('button', { name: '폭 ' + width + ' mm' }));
        expect(screen.getByRole('button', { name: width + ' × 1,817 확대' })).toHaveTextContent('1,817(1,829)');
    }
});

it.each(['500×1817','500*1817','500 X 1,817 mm','500㎜ × 1817㎜','안전발판 500x1817mm'])('%s 검색 결과에서 정확한 폭과 길이를 복원한다', term => {
    expect(searchCatalog(term)[0]).toMatchObject({page:12,selection:{width:'500',length:'1817'}});
});

it('발판 규격 변경 뒤 선택한 길이와 폭만 공개 주소에 복사한다', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    const original = Object.getOwnPropertyDescriptor(navigator,'clipboard');
    Object.defineProperty(navigator,'clipboard',{value:{writeText},configurable:true});
    try {
        open();
        fireEvent.change(screen.getByRole('searchbox'), {target:{value:'500×1512mm'}});
        fireEvent.click(screen.getByRole('link',{name:/12쪽 · 시스템비계/}));
        expect(screen.getByRole('button',{name:'폭 500 mm'})).toHaveAttribute('aria-pressed','true');
        expect(screen.getByRole('button',{name:'500 × 1,512 확대'})).toHaveAttribute('data-picked','true');
        fireEvent.click(screen.getByRole('button',{name:'폭 400 mm'}));
        fireEvent.click(screen.getByRole('button',{name:'규격 링크 복사'}));
        await screen.findByText('링크 복사됨');
        expect(writeText).toHaveBeenCalledWith(window.location.origin + '/company/materials?page=12&width=400&length=1512');
    } finally {
        if (original) Object.defineProperty(navigator,'clipboard',original);
        else Reflect.deleteProperty(navigator,'clipboard');
    }
});

it('불명확한 규격 및 허용되지 않은 매개변수는 공유 대상에서 뺀다', () => {
    expect(searchCatalog('안전발판').find(s=>s.page===12)?.selection).toEqual({});
    expect(readChoice(sheets.find(s=>s.page===12)!,new URLSearchParams('width=470&length=0&token=secret'))).toEqual({});
    expect(searchCatalog('H-18').find(s=>s.page===6)?.selection.model).toBe('H-18');
    expect(searchCatalog('H-18').find(s=>s.page===15)?.selection.model).toBe('H-18');
});

it('조립도에서 부재를 선택하면 그림 옆에 규격 링크를 표시한다', () => {
    open(9);
    fireEvent.click(screen.getByRole('button',{name:'안전발판 위치'}));
    expect(within(screen.getByRole('figure')).getByRole('link',{name:'안전발판 규격'})).toHaveAttribute('href','/company/materials?page=12');
});

it('첫 화면에서 비계와 동바리를 직접 열고 검색 중에는 상단을 접는다', () => {
    open();
    const shortcuts = within(screen.getByRole('navigation',{name:'주요 자재'}));
    expect(shortcuts.getByRole('link',{name:'시스템비계'})).toHaveAttribute('href','/company/materials?page=9');
    expect(shortcuts.getByRole('link',{name:'시스템동바리'})).toHaveAttribute('href','/company/materials?page=5');
    fireEvent.click(screen.getByRole('button',{name:'500 × 1817'}));
    expect(screen.queryByRole('navigation',{name:'주요 자재'})).not.toBeInTheDocument();
    expect(screen.getByRole('link',{name:/12쪽 · 시스템비계/})).toHaveAttribute('href','/company/materials?page=12&width=500&length=1817');
    fireEvent.click(screen.getByRole('button',{name:'검색어 지우기'}));
    expect(screen.getByRole('searchbox')).toHaveFocus();
    expect(screen.getByRole('navigation',{name:'품목별 목차'})).toBeInTheDocument();
});

it.each([5,9])('%i쪽은 현장 선택 없이 부재 치수만 펼치고 접는다', page => {
    open(page);
    expect(screen.queryByRole('button', {name: /현장\s*보기/})).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', {name:'치수 보기'});
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('combobox', {name:'수직재 규격 선택'})).toBeVisible();
    expect(screen.queryByRole('combobox', {name:'시공 현장 선택'})).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', {name:'수직재 규격 선택'})).not.toBeInTheDocument();
});

it('부재 전환과 치수 접기 뒤에도 발판 폭과 길이를 유지한다', () => {
    open(9);
    fireEvent.click(screen.getByRole('button',{name:'안전발판 위치'}));
    const toggle=screen.getByRole('button',{name:'치수 보기'});
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText('발판 폭 선택'),{target:{value:'250'}});
    fireEvent.change(screen.getByLabelText('안전발판 규격 선택'),{target:{value:'3'}});
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button',{name:'수평재 위치'}));
    fireEvent.click(toggle);
    expect(screen.getByText('1,769')).toBeVisible();
    expect(screen.getByText('1,817')).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'안전발판 위치'}));
    expect(screen.getByLabelText('발판 폭 선택')).toHaveValue('250');
    expect(screen.getByLabelText('안전발판 규격 선택')).toHaveValue('3');
    expect(screen.getByRole('link',{name:/선택 규격 열기/})).toHaveAttribute('href','/company/materials?page=12&length=902&width=250');
});

it('비계 발판의 치수 보기에서 고른 폭과 길이를 상세에서도 함께 유지한다', () => {
    open(9);
    fireEvent.click(screen.getByRole('button',{name:'안전발판 위치'}));
    fireEvent.click(screen.getByRole('button',{name:'치수 보기'}));
    fireEvent.change(screen.getByRole('combobox',{name:'안전발판 규격 선택'}),{target:{value:'2'}});
    fireEvent.change(screen.getByRole('combobox',{name:'발판 폭 선택'}),{target:{value:'500'}});
    fireEvent.click(screen.getByRole('link',{name:/선택 규격 열기/}));
    expect(screen.getByRole('button',{name:'500 × 1,207 확대'})).toHaveAttribute('data-picked','true');
});

it.each([5,9])('3D가 없는 환경에서 %i쪽 모든 부재와 규격을 선택할 수 있다', page=>{
    open(page);
    fireEvent.click(screen.getByRole('button',{name:'치수 보기'}));
    for (const [name,,to] of sheets.find(s=>s.page===page)!.assembly!.parts) {
        if(name==='해치발판') fireEvent.click(screen.getByRole('button',{name:'해치·사다리'}));
        if(name==='시스템 계단') fireEvent.click(screen.getByRole('button',{name:'워킹타워'}));
        fireEvent.click(screen.getByRole('button',{name:name+' 위치'}));
        expect(screen.getByRole('combobox',{name:name+' 규격 선택'})).toBeVisible();
        expect(screen.getByRole('link',{name:/선택 규격 열기/})).toHaveAttribute('href',expect.stringContaining('?page='+to+'&'));
    }
});
