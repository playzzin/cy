import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowUpRight, ChevronRight, Database, Eye, House, LayoutGrid, ListTree, Search, Settings2, ShieldCheck, Activity } from 'lucide-react';
import { devMenuGroups } from '../../constants/devMenu';
import type { MenuItem } from '../../types/menu';
import type { DevMenuLayout } from '../../types/menuSchema';
import { arrangeDevMenu, buildDevMenuCatalog, devMenuTitle, matchesDevMenu, type DevMenuEntry } from './devMenuCatalog';
import { devMenuUrl, resolveDevTabs, type DevMenuTab, type DevWorkspace } from './devMenuNavigation';
import './DevMenuWorkspace.css';

interface Props {
    workspace: DevWorkspace;
    siteKey: string;
    layout?: DevMenuLayout;
    searchEnabled: boolean;
    items: MenuItem[];
    menuPaths: Record<string, string>;
    displayText: (text: string) => string;
    onNavigate: (path: string) => void;
    classic: boolean;
    collapsed: boolean;
    onToggleClassic: () => void;
}

const icons = { home: House, work: LayoutGrid, access: ShieldCheck, tools: Database, logs: Activity };
const examples = ['경비 입력', '팀 정산', '서명생성기'];

function TabButtons({ tab, tabs, onNavigate, collapsed }: {
    tabs: ReturnType<typeof resolveDevTabs>;
    tab: DevMenuTab | null; onNavigate: Props['onNavigate']; collapsed?: boolean;
}) {
    return <>{tabs.map(({ key, label }) => {
        const Icon = icons[key];
        return <button key={key} type="button" aria-label={label} title={label}
            aria-current={tab === key ? 'page' : undefined} onClick={() => onNavigate(devMenuUrl(key))}>
            <Icon size={19} aria-hidden="true" />
            {!collapsed && <span>{label}</span>}
        </button>;
    })}</>;
}

export default function DevMenuWorkspace(props: Props) {
    const { workspace: { tab, host }, classic, collapsed, onToggleClassic, onNavigate } = props;
    const { items, menuPaths, displayText, layout, siteKey, searchEnabled } = props;
    const tabs = resolveDevTabs(layout);
    const catalog = useMemo(() => {
        const { roles, entries } = buildDevMenuCatalog(items, menuPaths, displayText);
        return { roles, ...arrangeDevMenu(entries, layout) };
    }, [items, menuPaths, displayText, layout]);
    const manager = catalog.screens.find(e => e.path === '/admin/menu-manager' || e.path === '/admin/menu');
    const [search, setSearch] = useState('');
    const query = searchEnabled && !collapsed ? search.trim() : '';
    const shortcuts = query ? catalog.screens.filter(e => matchesDevMenu(e, '', query)) : catalog.quick;
    const openShortcut = (entry: DevMenuEntry) => {
        setSearch('');
        onNavigate(entry.path);
    };
    const toggleText = classic ? 'DEV 메뉴로 돌아가기' : '기존 메뉴 보기';
    const [revision, setRevision] = useState(0);
    const openTab = (path: string) => {
        setSearch('');
        if (tab && devMenuUrl(tab) === path) setRevision(n => n + 1);
        onNavigate(path);
    };
    return <>
        <div className={`dev-rail${classic ? ' dev-rail--classic' : ''}${collapsed ? ' dev-rail--compact' : ''}`}>
            {!classic && <>
                {!collapsed && searchEnabled && <label className="dev-rail-search">
                    <Search size={16} aria-hidden="true" />
                    <input type="search" aria-label="DEV 바로가기 검색" placeholder="메뉴 바로 찾기" value={search}
                        onChange={event => setSearch(event.target.value)}
                        onKeyDown={event => {
                            if (event.nativeEvent.isComposing) return;
                            if (event.key === 'Escape') setSearch('');
                            if (event.key === 'Enter' && query && shortcuts[0]) openShortcut(shortcuts[0]);
                        }} />
                </label>}
                {!query && <TabButtons tabs={tabs} tab={tab} onNavigate={openTab} collapsed={collapsed} />}
                {!collapsed && (query || shortcuts.length > 0) && <div className="dev-rail-shortcuts">
                    <p>{query ? '검색 결과 ' + shortcuts.length + '개' : '빠른 실행'}</p>
                    {shortcuts.map(entry => <button type="button" key={entry.path} title={entry.path}
                        onClick={() => openShortcut(entry)}>
                        <span>{devMenuTitle(entry, '')}</span><ArrowUpRight size={15} aria-hidden="true" />
                    </button>)}
                    {query && !shortcuts.length && <button type="button" onClick={() => setSearch('')}>검색 지우기</button>}
                </div>}
                {manager && <button type="button" className="dev-rail-edit" aria-label="DEV 메뉴 편집 열기" title="DEV 메뉴 편집"
                    onClick={() => { setSearch(''); onNavigate(manager.path + '?site=' + encodeURIComponent(siteKey) + '&editDev=1'); }}>
                    <Settings2 size={17} />{!collapsed && 'DEV 메뉴 편집'}
                </button>}
            </>}
            <button className="dev-rail-toggle" type="button" onClick={onToggleClassic} aria-label={toggleText} title={toggleText}>
                {classic ? <ArrowLeft size={18} /> : <ListTree size={18} />}
                {!collapsed && toggleText}
            </button>
        </div>
        {/* Use the sidebar's existing access checks and menu navigation, even in the main pane. */}
        {tab && host && createPortal(<DevDirectory key={tab + revision} workspace={props.workspace} onNavigate={onNavigate}
            tab={tab} tabs={tabs} {...catalog} openTab={openTab} />, host)}
    </>;
}

type Group = { label: string; entries: DevMenuEntry[] };

function groupEntries(entries: DevMenuEntry[], quick: DevMenuEntry[], site: string, query: string, tab: DevMenuTab): Group[] {
    const groups = new Map<string, DevMenuEntry[]>();
    const showQuick = !site && !query && tab === 'home' && quick.length > 0;
    if (showQuick) groups.set('빠른 실행', quick);
    for (const entry of entries) {
        if (showQuick && quick.includes(entry)) continue;
        if (!site && !query && entry.tab !== tab) continue;
        if (!matchesDevMenu(entry, site, query)) continue;
        const source = entry.sources.find(s => s.site === site);
        const label = query ? '검색 결과' : source ? source.trail.split(' › ')[0] : entry.group;
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label)!.push(entry);
    }
    const result = Array.from(groups, ([label, rows]) => ({ label, entries: rows }));
    const order = devMenuGroups[tab];
    if (!site && !query) result.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
    return result;
}

function DevDirectory({ tab, tabs, roles, screens: entries, quick, workspace, onNavigate, openTab }: {
    tab: DevMenuTab; tabs: ReturnType<typeof resolveDevTabs>; openTab: Props['onNavigate'];
    workspace: DevWorkspace; onNavigate: Props['onNavigate'];
    roles: Map<string, string>; screens: DevMenuEntry[]; quick: DevMenuEntry[];
}) {
    const labels = new Map(tabs.map(t => [t.key, t.label]));
    const [filter, setFilter] = useState('');
    const [search, setSearch] = useState('');
    const [section, setSection] = useState('');
    const [path, setPath] = useState('');
    const detail = useRef<HTMLElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const searchBox = useRef<HTMLInputElement>(null);
    const site = roles.has(filter) ? filter : '';
    const query = search.trim();
    const all = groupEntries(entries, quick, site, query, tab);
    const showFilters = !query && (site || tab === 'work' || tab === 'logs') && all.length > 1;
    const activeSection = showFilters && all.some(g => g.label === section) ? section : '';
    const groups = activeSection ? all.filter(g => g.label === activeSection) : all;
    const visible = groups.flatMap(g => g.entries);
    const selected = visible.find(e => e.path === path) ?? visible[0];
    const filtered = Boolean(query || site);
    const title = query ? '메뉴 검색' : site ? roles.get(site) + ' 메뉴' : labels.get(tab);

    const suggestions = useMemo(() => examples.filter(text => entries.some(entry => matchesDevMenu(entry, '', text))), [entries]);
    const searchAll = (text: string) => {
        setSearch(text); setFilter(''); setSection(''); setPath('');
        searchBox.current?.focus();
    };
    const selectEntry = (entry: DevMenuEntry) => {
        setPath(entry.path);
        if (window.matchMedia?.('(max-width: 1080px)').matches) {
            detail.current?.focus({ preventScroll: true });
            detail.current?.scrollIntoView({ block: 'start' });
        }
    };

    return <div className="dev-directory">
        <div className="dev-directory-tabs" role="group" aria-label="DEV 메뉴 이동">
            <TabButtons tabs={tabs} tab={tab} onNavigate={openTab} />
        </div>
        <div className="dev-directory-toolbar">
            <label className="dev-directory-search">
                <Search size={18} aria-hidden="true" />
                <input type="search" ref={searchBox} value={search} aria-label="DEV 메뉴 검색"
                    placeholder="업무명, 기존 메뉴명, 주소 검색"
                    onChange={event => { setSearch(event.target.value); setSection(''); setPath(''); }}
                    onKeyDown={event => {
                        if (event.nativeEvent.isComposing || !query) return;
                        if (event.key === 'Enter' && selected) onNavigate(selected.path);
                        if (event.key === 'Escape') setSearch('');
                        if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && selected) {
                            event.preventDefault();
                            const delta = event.key === 'ArrowDown' ? 1 : -1;
                            setPath(visible[(visible.indexOf(selected) + delta + visible.length) % visible.length].path);
                        }
                    }} />
            </label>
            <label className="dev-directory-role">직책별 보기
                <select value={site} onChange={event => { setFilter(event.target.value); setSection(''); }}>
                    <option value="">전체 직책</option>
                    {Array.from(roles, ([id, role]) => <option value={id} key={id}>{role}</option>)}
                </select>
            </label>
        </div>
        <div className="dev-directory-heading">
            <h1>{title}</h1>
            {filtered && <button type="button" onClick={() => searchAll('')}>초기화</button>}
        </div>
        <p className="dev-directory-caption">{site
            ? '선택한 직책의 메뉴 위치를 표시합니다. 화면은 현재 계정 권한으로 열립니다.'
            : '메뉴를 선택하면 직책별 위치를 비교할 수 있습니다. 화살표를 누르면 해당 화면으로 이동합니다.'}</p>
        {showFilters && <div className="dev-directory-filters" role="group" aria-label="메뉴 분류">
            {['', ...all.map(g => g.label)].map(label => <button type="button" key={label} aria-pressed={activeSection === label}
                onClick={() => { setSection(label); setPath(''); }}>{label || '전체'}</button>)}
        </div>}
        <div className="dev-directory-columns">
            <div className="dev-directory-list" ref={list}>
                {!visible.length && <p role="status">{query ? '검색 결과가 없습니다. 검색어나 직책을 변경해 보세요.'
                    : site ? '이 직책에 표시할 메뉴가 없습니다. 다른 직책을 선택해 보세요.' : '표시할 메뉴가 없습니다.'}</p>}
                {groups.map(group => <section key={group.label}>
                    <h2>{group.label} <small>{group.entries.length}개</small></h2>
                    {group.entries.map(entry => {
                        const label = devMenuTitle(entry, site);
                        const source = entry.sources.find(s => s.site === site);
                        const count = new Set(entry.sources.map(s => s.site)).size;
                        return <div key={entry.path} className="dev-directory-row" data-selected={selected === entry}>
                            <button type="button" aria-pressed={selected === entry} onClick={() => selectEntry(entry)}>
                                <span>{label}
                                    <small>{source ? source.trail.split(' › ').slice(0, -1).join(' › ') || '상위 메뉴'
                                        : [labels.get(entry.tab), entry.group].join(' › ')}</small>
                                </span>
                                <span className="dev-directory-count">{source?.role || (count > 1 ? count + '개 직책' : entry.sources[0].role)}</span>
                            </button>
                            <a href={entry.path} aria-label={label + ' 바로 열기'} title="바로 열기"
                                onClick={event => {
                                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                                    event.preventDefault();
                                    onNavigate(entry.path);
                                }}><ArrowUpRight size={18} /></a>
                        </div>;
                    })}
                </section>)}
            </div>
            {selected && <aside ref={detail} className="dev-directory-detail" tabIndex={-1} aria-label="선택한 화면">
                <p>선택한 화면</p>
                <h2>{devMenuTitle(selected, site)}</h2>
                <code>{selected.path}</code>
                <button className="dev-directory-open" type="button" onClick={() => onNavigate(selected.path)}>
                    화면 열기 <ChevronRight size={17} />
                </button>
                <h3>직책별 메뉴 위치</h3>
                {selected.sources.map(source => <div key={JSON.stringify([source.site, source.trail])} className="dev-directory-source">
                    <span data-active={source.site === (site || 'dev')}>{source.role}</span>
                    <div>{source.trail}</div>
                    {workspace.onPreview && source.site !== 'dev' && <button type="button"
                        aria-label={source.role + ' ' + source.title + ' 사용자 화면 확인'} title="사용자 화면 확인 · 조회 전용"
                        onClick={() => workspace.onPreview?.(source.site, selected.path)}>
                        <Eye size={17} />
                    </button>}
                </div>)}
                {workspace.onPreview && selected.sources.some(source => source.site !== 'dev') &&
                    <p className="dev-directory-help">눈 아이콘을 누르면 조회 전용으로 확인할 사용자를 선택할 수 있습니다.</p>}
                {suggestions.length > 0 && <>
                    <h3>전체 직책에서 찾아보기</h3>
                    <div className="dev-directory-filters">
                        {suggestions.map(text => <button type="button" key={text} onClick={() => searchAll(text)}>{text}</button>)}
                    </div>
                </>}
                <button type="button" className="dev-directory-return" onClick={() => {
                    const row = list.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
                    row?.focus({ preventScroll: true });
                    row?.scrollIntoView({ block: 'center' });
                }}>목록으로 돌아가기</button>
            </aside>}
        </div>
    </div>;
}
