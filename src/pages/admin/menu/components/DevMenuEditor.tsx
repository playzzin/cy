import React, { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowDown, ArrowUp, ChevronDown, Plus, Search, X } from 'lucide-react';
import type { SiteDataType } from '../../../../types/menu';
import type { DevMenuLayout } from '../../../../types/menuSchema';
import { devMenuGroups, devMenuTabs, maxQuickLinks, maxScreenLabel, maxTabLabel } from '../../../../constants/devMenu';
import { MENU_PATHS } from '../../../../constants/menuPaths';
import { getPositionMenuView } from '../../../../utils/linkedPositionMenus';
import { menuConfigsEqual } from '../../../../utils/menuConfigChanges';
import { arrangeDevMenu, buildDevMenuCatalog, devMenuTitle, matchesDevMenu } from '../../../../components/developer/devMenuCatalog';
import { resolveDevTabs } from '../../../../components/developer/devMenuNavigation';
import './DevMenuEditor.css';

type Props = {
    data: SiteDataType;
    siteKey: string;
    onApply: (layout?: DevMenuLayout) => void;
    onClose: () => void;
};
type ScreenChange = NonNullable<DevMenuLayout['screens']>[number];
const panels = { quick: '빠른 실행', tabs: '메뉴 이름·순서', screens: '화면별 설정' };

function MoveButtons({ name, index, count, move }: {
    name: string; index: number; count: number; move: (delta: number) => void;
}) {
    return <>
        <button type="button" disabled={index === 0} aria-label={name + ' 위로'} onClick={() => move(-1)}><ArrowUp size={16} /></button>
        <button type="button" disabled={index === count - 1} aria-label={name + ' 아래로'} onClick={() => move(1)}><ArrowDown size={16} /></button>
    </>;
}

function moved<T>(items: T[], index: number, delta: number) {
    const next = [...items];
    next.splice(index + delta, 0, ...next.splice(index, 1));
    return next;
}

export default function DevMenuEditor({ data, siteKey, onApply, onClose }: Props) {
    const current = data[siteKey].devMenuLayout;
    const [initial] = useState(current);
    const [draft, setDraft] = useState<DevMenuLayout>(() => initial?.tabs ? { ...initial, tabs: resolveDevTabs(initial) } : initial ?? {});
    const [panel, setPanel] = useState<keyof typeof panels>('quick');
    const [search, setSearch] = useState('');
    const [expanded, setExpanded] = useState('');
    const entries = useMemo(() => buildDevMenuCatalog(getPositionMenuView(data, siteKey),
        data[siteKey].menuRegistrationVersion ? {} : MENU_PATHS).entries, [data, siteKey]);
    const { screens, quick } = arrangeDevMenu(entries, draft);
    const tabs = draft.tabs ?? resolveDevTabs();
    const paths = draft.quickPaths ?? quick.map(entry => entry.path);
    const names = tabs.map(t => t.label.trim());
    const conflict = !menuConfigsEqual(initial, current);
    const error = conflict ? '다른 창에서 DEV 메뉴를 수정했습니다. 편집 창을 닫고 다시 열어 주세요.'
        : names.includes('') ? '메뉴 이름을 입력해 주세요.'
        : new Set(names).size < names.length ? '메뉴 이름은 서로 다르게 입력해 주세요.' : '';
    const list = screens.filter(entry => (entry.path === expanded || matchesDevMenu(entry, '', search))
        && (panel !== 'quick' || !paths.includes(entry.path)));
    const setPaths = (quickPaths: string[]) => setDraft({ ...draft, quickPaths });
    const changeScreen = (path: string, override: Partial<ScreenChange>) => {
        const previous = draft.screens ?? [];
        const next = { path, ...previous.find(item => item.path === path), ...override };
        const others = previous.filter(item => item.path !== path);
        setDraft({ ...draft, screens: next.title || next.group ? [...others, next] : others });
    };
    const apply = () => {
        if (error) return;
        const next: DevMenuLayout = {};
        if (draft.tabs) next.tabs = draft.tabs.map(({ key, label }) => ({ key, label: label.trim() }));
        if (draft.quickPaths) next.quickPaths = draft.quickPaths;
        const changed = draft.screens?.map(s => ({ ...s, title: s.title?.trim() || undefined })).filter(s => s.title || s.group);
        if (changed?.length) next.screens = changed;
        onApply(Object.keys(next).length ? next : undefined);
    };

    return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
        <Dialog.Portal>
            <Dialog.Overlay className="dev-editor-overlay" />
            <Dialog.Content className="dev-editor" onPointerDownOutside={event => event.preventDefault()}>
                <header>
                    <div>
                        <Dialog.Title>DEV 메뉴 편집</Dialog.Title>
                        <Dialog.Description>DEV 직책에 공통 적용됩니다. 다른 직책의 메뉴와 접근 권한은 유지됩니다.</Dialog.Description>
                    </div>
                    <Dialog.Close aria-label="DEV 메뉴 편집 닫기"><X size={20} /></Dialog.Close>
                </header>
                <div className="dev-editor-nav" role="group" aria-label="편집 대상">
                    {(Object.keys(panels) as (keyof typeof panels)[]).map(key => <button key={key} type="button"
                        aria-pressed={panel === key} onClick={() => { setPanel(key); setSearch(''); setExpanded(''); }}>
                        {panels[key]}
                    </button>)}
                </div>
                <div className="dev-editor-body" key={panel}>
                    {panel === 'tabs' && <>
                        <p>PC와 모바일에 표시할 이름을 입력하고 화살표로 순서를 바꾸세요.</p>
                        {tabs.map(({ key, label }, i) => <div className="dev-editor-row" key={key}>
                            <label>{devMenuTabs[key]}
                                <input value={label} maxLength={maxTabLabel} aria-label={devMenuTabs[key] + ' 메뉴명'}
                                    onChange={event => setDraft({ ...draft, tabs: tabs.map(t => t.key === key ? { key, label: event.target.value } : t) })} />
                            </label>
                            <MoveButtons name={devMenuTabs[key]} index={i} count={tabs.length}
                                move={delta => setDraft({ ...draft, tabs: moved(tabs, i, delta) })} />
                        </div>)}
                    </>}
                    {panel === 'quick' && <>
                        <p>왼쪽과 홈에 바로가기를 최대 {maxQuickLinks}개까지 표시할 수 있습니다.</p>
                        <h3>선택한 화면 <span>{paths.length} / {maxQuickLinks}</span></h3>
                        {paths.map((path, i) => {
                            const entry = screens.find(e => e.path === path);
                            const title = entry ? devMenuTitle(entry, '') : '연결이 해제된 화면';
                            return <div className="dev-editor-row" key={path}>
                                <span>{title}</span>
                                <MoveButtons name={title} index={i} count={paths.length} move={delta => setPaths(moved(paths, i, delta))} />
                                <button type="button" aria-label={title + ' 바로가기 제거'} onClick={() => setPaths(paths.filter(p => p !== path))}>
                                    <X size={16} />
                                </button>
                            </div>;
                        })}
                        <h3>바로가기 추가</h3>
                        {paths.length >= maxQuickLinks && <p role="status">바로가기를 추가하려면 위에서 하나를 제거해 주세요.</p>}
                    </>}
                    {panel === 'screens' && <p>화면을 선택해 DEV에 표시할 이름과 분류를 바꾸세요. 직책별 보기에서는 원래 이름이 표시됩니다.</p>}
                    {panel !== 'tabs' && <>
                        <label className="dev-editor-search">
                            <Search size={17} />
                            <input type="search" aria-label="등록된 화면 검색" placeholder="화면 이름, 업무명, 주소 검색"
                                value={search} onChange={event => { setSearch(event.target.value); setExpanded(''); }} />
                        </label>
                        {!list.length && <p role="status">조건에 맞는 등록 화면이 없습니다.</p>}
                        {list.map(entry => {
                            const { path } = entry;
                            const title = devMenuTitle(entry, '');
                            const override = draft.screens?.find(s => s.path === path);
                            const original = entries.find(e => e.path === path)!;
                            const isQuick = panel === 'quick';
                            const open = expanded === path;
                            return <div className="dev-editor-item" key={path}>
                                <button type="button" aria-label={title + (isQuick ? ' 바로가기 추가' : ' 화면 설정')}
                                    aria-expanded={isQuick ? undefined : open}
                                    disabled={isQuick && paths.length >= maxQuickLinks}
                                    onClick={() => isQuick ? setPaths([...paths, path]) : setExpanded(open ? '' : path)}>
                                    <span>{title}<small>{entry.group} · {path}</small></span>
                                    {isQuick ? <Plus size={18} /> : <ChevronDown size={18} />}
                                </button>
                                {open && <div className="dev-editor-fields">
                                    <label>DEV 표시명
                                        <input maxLength={maxScreenLabel} placeholder={devMenuTitle(original, '')} value={override?.title ?? ''}
                                            onChange={event => changeScreen(path, { title: event.target.value })} />
                                    </label>
                                    <label>화면 분류
                                        <select value={override?.group ?? ''} onChange={event => changeScreen(path, { group: event.target.value || undefined })}>
                                            <option value="">기본 분류 · {original.group}</option>
                                            {tabs.map(t => <optgroup key={t.key} label={t.label || devMenuTabs[t.key]}>
                                                {devMenuGroups[t.key].map(group => <option key={group} value={group}>{group}</option>)}
                                            </optgroup>)}
                                        </select>
                                    </label>
                                    <button type="button" onClick={() => changeScreen(path, { title: undefined, group: undefined })}>이 화면 초기화</button>
                                </div>}
                            </div>;
                        })}
                    </>}
                </div>
                {error && <p role="alert">{error}</p>}
                <footer>
                    <button type="button" onClick={() => { setDraft({}); setExpanded(''); setSearch(''); }}>전체 기본값 복원</button>
                    <Dialog.Close>취소</Dialog.Close>
                    <button type="button" className="dev-editor-save" disabled={Boolean(error)} onClick={apply}>변경 사항 적용</button>
                </footer>
            </Dialog.Content>
        </Dialog.Portal>
    </Dialog.Root>;
}
