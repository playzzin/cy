import { arrangeDevMenu, buildDevMenuCatalog } from '../../../../components/developer/devMenuCatalog';
import type { DevMenuLayout } from '../../../../types/menuSchema';
import { buildDevTree, editDevNodes, moveDevNode, pinDevScreen } from './devMenuTreeModel';

const menu = [
    { id: 'write', path: '/reports/daily?tab=input', text: '입력' },
    { id: 'list', path: '/reports/daily?tab=list-v2', text: '보기' },
    { id: 'pay', path: '/payroll/monthly-wage', text: '급여' },
    { id: 'hidden', path: '/hidden', text: '비공개', hide: true },
];
const tree = (devMenuLayout?: DevMenuLayout) => buildDevTree({
    pos_dev: { name: 'DEV', icon: '', menu, devMenuLayout },
}, 'pos_dev');
const runtime = (layout: DevMenuLayout) => arrangeDevMenu(buildDevMenuCatalog(menu, {}).entries, layout);

it('같은 분류와 다른 분류에 놓은 순서, 추가 폴더 및 상위 탭 이동을 복원한다', () => {
    const write = 'screen:' + menu[0].path;
    const list = 'screen:' + menu[1].path;
    const start = tree({ groups: [{ key: 'custom:1', tab: 'tools', title: '내 분류' }] });
    const next = tree(moveDevNode(start, list, write));
    expect(next.nodes.get('group:현장·일보')?.sub?.map(n => n.id)).toEqual([list, write]);
    const moved = tree(moveDevNode(next, list, 'group:custom:1'));
    expect(moved.parent.get(list)?.text).toBe('내 분류');
    const result = moveDevNode(moved, 'group:custom:1', 'tab:home');
    expect(runtime(result).screens.find(e => e.path === menu[1].path)).toMatchObject({ tab: 'home', group: 'custom:1' });
    expect(runtime(result).screens.find(e => e.path === menu[0].path)).toMatchObject({ tab: 'work', group: '현장·일보' });
    expect(tree(result).parent.get('group:custom:1')?.text).toBe('DEV 홈');
});

it('빠른 실행과 같은 화면의 이름·서식을 공유하고 원래 권한과 숨김은 유지한다', () => {
    const path = menu[0].path;
    const initial = tree({ quickPaths: [menu[1].path] });
    const pinned = tree(moveDevNode(initial, 'screen:' + path, 'quick'));
    const ordered = tree(moveDevNode(pinned, 'pin:' + path, 'pin:' + menu[1].path));
    expect(runtime(ordered.layout).quick[0].path).toBe(path);
    const updated = editDevNodes(ordered, [{ ...ordered.nodes.get('pin:' + path), text: '내 일보', path: '/forged',
        roles: ['admin'], fontPreset: 'pretendard', backgroundColor: '#ffffff' }]);
    const reloaded = tree(updated);
    expect(reloaded.nodes.get('screen:' + path)).toMatchObject({ text: '내 일보', path, fontPreset: 'pretendard' });
    expect(JSON.stringify(updated)).not.toMatch(/forged|roles|admin/);
    expect(pinDevScreen(reloaded, '/hidden', true)).toBe(updated);
    expect(pinDevScreen(reloaded, '/unknown', true)).toBe(updated);
    expect(menu[0].text).toBe('입력');
    expect(moveDevNode(reloaded, 'screen:' + path, 'group:가짜')).toBe(updated);
});

it.each(['tab:work', 'group:현장·일보', 'screen:' + menu[0].path])('숨긴 상위 메뉴 또는 화면 %s 은 빠른 실행과 검색에 노출하지 않는다', id => {
    const current = tree({ quickPaths: [menu[0].path] });
    const hidden = editDevNodes(current, [{ ...current.nodes.get(id)!, hide: true }]);
    expect(runtime(hidden).quick).toHaveLength(0);
    expect(runtime(hidden).screens.map(e => e.path)).not.toContain(menu[0].path);
    const reopened = tree(hidden);
    expect(reopened.nodes.get(id)?.hide).toBe(true);
    const visible = editDevNodes(reopened, [{ ...reopened.nodes.get(id)!, hide: false }]);
    expect(runtime(visible).quick[0].path).toBe(menu[0].path);
});
