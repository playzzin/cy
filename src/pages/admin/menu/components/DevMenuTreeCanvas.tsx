import React, { useMemo, useState } from 'react';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { ArrowDown, ArrowUp, Plus, Search, Star } from 'lucide-react';
import { maxQuickLinks, maxScreenLabel, maxTabLabel } from '../../../../constants/devMenu';
import type { MenuItem, SiteDataType } from '../../../../types/menu';
import type { DevMenuLayout } from '../../../../types/menuSchema';
import { sidebarColorSource } from '../../../../utils/sidebarColors';
import InspectorPanel from './InspectorPanel';
import SortableTreeCanvas from './SortableTreeCanvas';
import { buildDevTree, editDevNodes, filterDevTree, moveDevNode, pinDevScreen, type DevNode } from './devMenuTreeModel';
import './DevMenuTree.css';

interface Props {
    data: SiteDataType;
    siteKey: string;
    onUpdate: (data: SiteDataType) => void;
    openSource: (id?: string) => void;
}

export default function DevMenuTree({ data, siteKey, onUpdate, openSource }: Props) {
    const tree = useMemo(() => buildDevTree(data, siteKey), [data, siteKey]);
    const { items, nodes, parent, tabs, groups, layout, quick } = tree;
    const [ids, setIds] = useState<string[]>([]);
    const [opened, setOpened] = useState<string[]>(['quick']);
    const [search, setSearch] = useState('');
    const [notice, setNotice] = useState('');
    const colors = sidebarColorSource(data, data[siteKey]);
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
    const selection = useMemo(() => ids.map(id => nodes.get(id)).filter((n): n is DevNode => !!n), [ids, nodes]);
    const selected = selection[0];
    const toggle = (prev: string[], id: string) => prev.includes(id) ? prev.filter(key => key !== id) : [...prev, id];

    const save = (next: DevMenuLayout) => {
        setNotice('');
        if (next === layout) return;
        if (tabs.every(t => next.styles?.some(s => s.id === 'tab:' + t.key && s.hide))) {
            setNotice('상단 메뉴는 한 개 이상 표시해 주세요.');
            return;
        }
        onUpdate({ ...data, [siteKey]: { ...data[siteKey], devMenuLayout: next } });
    };
    const edit = (updated: MenuItem) => {
        const item = nodes.get(updated.id ?? '');
        if (!item) return;
        const siblings = parent.get(item.id)?.sub || items;
        if (item.sub && item.text !== updated.text && siblings.some(n => n.id !== item.id && n.text === updated.text)) {
            setNotice('같은 위치에 이미 사용 중인 이름입니다.');
            return;
        }
        save(editDevNodes(tree, [updated]));
    };
    const move = (id: string, target: string) => {
        const next = moveDevNode(tree, id, target);
        if (next === layout && id.startsWith('screen:') && (target === 'quick' || target.startsWith('pin:'))) {
            setNotice(nodes.has('pin:' + id.slice(7)) ? '이미 빠른 실행에 있습니다.' : '빠른 실행은 최대 ' + maxQuickLinks + '개입니다.');
            return;
        }
        if (next === layout) return;
        save(next);
        if (parent.get(id)?.id !== target) {
            const destination = nodes.get(target);
            const group = destination?.sub ? destination : parent.get(target);
            if (group) setOpened(prev => Array.from(new Set([...prev, group.id, parent.get(group.id)?.id ?? group.id])));
        }
    };
    const star = (item: MenuItem) => {
        if (item.sub || !item.path) return <small>{item.sub?.length}개</small>;
        const pinned = nodes.has('pin:' + item.path);
        const label = item.text + (pinned ? ' 빠른 실행 해제' : ' 빠른 실행 추가');
        return <button type="button" title={label} aria-label={label} aria-pressed={pinned} onClick={e => {
            e.stopPropagation();
            if (!pinned && quick.length >= maxQuickLinks) setNotice('빠른 실행은 최대 ' + maxQuickLinks + '개입니다.');
            else save(pinDevScreen(tree, item.path!, !pinned));
        }}><Star size={16} fill={pinned ? 'currentColor' : 'none'} /></button>;
    };

    const addFolder = (id: string) => {
        const tab = tabs.find(t => 'tab:' + t.key === id);
        if (!tab) return;
        const key = 'custom:' + Date.now();
        let title = '새 폴더';
        let n = 1;
        const titles = new Set(groups.filter(g => g.tab === tab.key).map(g => g.title));
        while (titles.has(title)) title = '새 폴더 ' + (++n);
        save({ ...layout, groups: [...groups, { key, tab: tab.key, title }] });
        setSearch('');
        setOpened(prev => prev.includes(id) ? prev : [...prev, id]);
        setIds(['group:' + key]);
    };
    const removeFolder = (item: DevNode) => {
        if (!item.id.startsWith('group:custom:') || item.sub?.length) return;
        const key = item.id.slice(6);
        save({ ...layout, groups: groups.filter(g => g.key !== key),
            styles: layout.styles?.filter(s => s.id !== item.id),
            screens: layout.screens?.map(s => s.group === key ? { path: s.path, title: s.title } : s) });
        setIds([]);
    };
    function placement(item: DevNode) {
        const group = parent.get(item.id);
        const siblings = group?.sub ?? items.filter(i => i.id !== 'quick');
        const index = siblings.indexOf(item);
        const isPin = item.id.startsWith('pin:');
        return <div className="dev-tree-placement">
            {group && !isPin && <label>상위 메뉴
                <select value={group.id} onChange={e => move(item.id, e.target.value)}>
                    {tabs.map(tab => item.sub
                        ? <option key={tab.key} value={'tab:' + tab.key}>{tab.label}</option>
                        : <optgroup key={tab.key} label={tab.label}>
                            {groups.filter(g => g.tab === tab.key).map(g =>
                                <option key={g.key} value={'group:' + g.key}>{g.title}</option>)}
                        </optgroup>)}
                </select>
            </label>}
            {index >= 0 && <div>
                <button type="button" disabled={index === 0} onClick={() => move(item.id, siblings[index - 1].id)}><ArrowUp size={14}/> 위로</button>
                <button type="button" disabled={index === siblings.length - 1} onClick={() => move(item.id, siblings[index + 1].id)}><ArrowDown size={14}/> 아래로</button>
            </div>}
            {item.id.startsWith('tab:') && <button type="button" onClick={() => addFolder(item.id)}><Plus size={15} /> 하위 폴더 추가</button>}
            {item.id.startsWith('group:custom:') && <button type="button" disabled={!!item.sub?.length}
                onClick={() => removeFolder(item)}>{item.sub?.length ? '화면을 옮긴 후 폴더 삭제 가능' : '빈 폴더 삭제'}</button>}
            {!item.sub && <>
                <code>{item.path}</code>
                <details>
                    <summary>경로·권한 등 원본 메뉴 수정</summary>
                    <p>원본을 수정하면 해당 직책에도 반영됩니다.</p>
                    {tree.screens.find(e => e.path === item.path)?.sources.map(s =>
                        <button type="button" key={s.site + '/' + s.trail} onClick={() => openSource(s.itemId)}>
                            {s.role} · {s.trail}
                        </button>)}
                </details>
            </>}
            {item.id === 'quick' && <p>화면 이름 옆 별표로 최대 {maxQuickLinks}개까지 등록할 수 있습니다.</p>}
        </div>;
    }

    return <div className="dev-tree">
        <DndContext sensors={sensors} collisionDetection={closestCenter}
            onDragEnd={({ active, over }) => { if (over) move(String(active.id), String(over.id)); }}>
            <main className="dev-tree-canvas">
                <SortableTreeCanvas siteId="DEV" colorSource={colors} title="메뉴 구조"
                    items={filterDevTree(items, search)} selectedIds={ids}
                    emptyMessage="검색 결과가 없습니다." emptyHint="다른 메뉴 이름이나 경로를 입력해 주세요."
                    onSelect={(id, multi) => { setNotice(''); setIds(prev => multi ? toggle(prev, id) : [id]); }}
                    onToggleVisibility={id => { const node = nodes.get(id); if (node) edit({ ...node, hide: !node.hide }); }}
                    options={{
                        expanded: item => !!search.trim() || opened.includes(item.id!),
                        toggle: item => { setSearch(''); setOpened(prev => toggle(prev, item.id!)); },
                        action: star, canDrag: item => item.id !== 'quick', canHide: item => !item.id?.startsWith('pin:'),
                    }}
                    headerActions={<>
                        <label className="dev-tree-search"><Search size={16} />
                            <input type="search" aria-label="편집할 메뉴 검색" placeholder="메뉴 이름 또는 경로 검색"
                                value={search} onChange={e => setSearch(e.target.value)} />
                        </label>
                        <button type="button" className="dev-tree-add" onClick={() => openSource()}><Plus size={15} /> 원본 메뉴 추가</button>
                        <p className="dev-tree-help">이름을 눌러 수정하고, 왼쪽 손잡이로 순서를 바꾸세요. 별표는 빠른 실행에 추가합니다.</p>
                    </>} />
            </main>
        </DndContext>
        {notice && <button type="button" className="dev-tree-notice" onClick={() => setNotice('')}>{notice} ×</button>}
        {selected && <aside className="dev-tree-inspector" aria-label="DEV 메뉴 속성">
            <button type="button" className="dev-tree-done" onClick={() => setIds([])}>닫기</button>
            <InspectorPanel colorSource={colors} isOpen toggle={() => setIds([])} selectedItems={selection}
                onUpdate={edit} onBatchUpdate={patch => save(editDevNodes(tree, selection.map(item => ({ ...item, ...patch }))))}
                projection={{ description: 'DEV 메뉴에만 반영', maxLength: selected.id.startsWith('tab:') ? maxTabLabel : maxScreenLabel,
                    controls: placement(selected) }} />
        </aside>}
    </div>;
}
