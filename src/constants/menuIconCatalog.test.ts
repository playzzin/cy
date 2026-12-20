import { faAddressBook, faChartPie, faFolder, faPhotoFilm, fas } from '@fortawesome/free-solid-svg-icons';
import { menuIconNames, resolveMenuIcon } from './menuIconCatalog';

test('선택창의 모든 아이콘은 저장된 이름으로 원래 도형을 찾는다', () => {
    expect(menuIconNames).toEqual(Object.keys(fas).sort());
    expect(menuIconNames.filter(name => resolveMenuIcon(name) !== fas[name])).toEqual([]);
});

test('주소록의 저장 이름과 기존 CSS 이름, 별칭을 모두 표시한다', () => {
    for (const name of ['faAddressBook', 'fa-address-book', ' faContactBook ', 'fa-contact-book']) {
        expect(resolveMenuIcon(name)).toBe(faAddressBook);
    }
    expect(resolveMenuIcon('fa-youtube')).toBe(faPhotoFilm);
});

test('원형 차트를 직접 고른 경우와 미지정·알 수 없는 아이콘의 기본값을 구분한다', () => {
    expect(resolveMenuIcon('faChartPie', faFolder)).toBe(faChartPie);
    for (const name of [undefined, '', 'faNoSuchIcon', 'constructor', 'fas']) {
        expect(resolveMenuIcon(name, faFolder)).toBe(faFolder);
    }
});
