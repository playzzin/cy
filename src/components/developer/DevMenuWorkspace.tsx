import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    Activity, ArrowLeft, ArrowUpRight, BellRing, Bot, Check, ChevronRight, Copy, Database, Eye, House,
    LayoutGrid, ListChecks, ListTree, MessagesSquare, ReceiptText, Search, Settings2, ShieldCheck,
    StickyNote, UsersRound, Wallet, X, type LucideIcon,
} from 'lucide-react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { resolveMenuIcon } from '../../constants/menuIconCatalog';
import { useSidebarFonts } from '../../hooks/useSidebarFonts';
import { sidebarColors, sidebarRowStyle, type SidebarColorSource } from '../../utils/sidebarColors';
import type { MenuItem } from '../../types/menu';
import type { DevMenuLayout } from '../../types/menuSchema';
import { arrangeDevMenu, buildDevMenuCatalog, devMenuTitle, matchesDevMenu, resolveDevGroups, searchDevMenu, type DevMenuEntry } from './devMenuCatalog';
import { devMenuUrl, resolveDevTabs, type DevMenuTab, type DevWorkspace } from './devMenuNavigation';
import './DevMenuWorkspace.css';

interface Props {
    workspace: DevWorkspace;
    siteKey: string;
    layout?: DevMenuLayout;
    colorSource?: SidebarColorSource;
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
const examples = ['경비 입력', '팀 정산', 'AI 에이전트', '서명생성기'];
const screenIcons: Record<string, LucideIcon> = {
    '/payroll/team-settlement': Wallet, '/support/team-expense-requests': ReceiptText,
    '/admin/menu-manager': Settings2, '/admin/user-management': UsersRound, '/database/manpower-db': Database,
    '/notices': BellRing, '/todo': ListChecks, '/messages': MessagesSquare, '/memos': StickyNote,
    '/admin/agent-playground': Bot, '/admin/agent-dashboard': Bot,
};

function usePresentation(layout?: DevMenuLayout, source?: SidebarColorSource) {
    const styles = useMemo(() => new Map(layout?.styles?.map(s => [s.id, s])), [layout]);
    const fonts = useMemo(() => Array.from(styles.values(), s => ({ ...s, text: '' })), [styles]);
    useSidebarFonts(fonts, source);
    const groups = resolveDevGroups(layout);
    const groupTitles = new Map(groups.map(g => [g.key, g.title]));
    const quickLabel = layout?.quickLabel || '빠른 실행';
    const style = (id: string, active = false) => {
        const item = styles.get(id);
        const base = source?.();
        if (!item && !base?.sidebarFontPreset && !base?.sidebarBackgroundColor && !base?.sidebarSelectedBackgroundColor && !base?.sidebarAccentColor) return;
        const colors = sidebarColors(item || {}, base);
        return sidebarRowStyle(colors, active && !!(colors.selectedBackground || item?.activeColor || base?.sidebarAccentColor));
    };
    const icon = (id: string, active = false, fallback?: React.ReactNode) => {
        const item = styles.get(id);
        const color = active ? item?.activeColor || item?.iconColor : item?.iconColor;
        return item?.icon ? <FontAwesomeIcon icon={resolveMenuIcon(item.icon)} style={{ color }} /> : fallback;
    };
    return { styles, groups, groupTitles, quickLabel, style, icon };
}
type Presentation = ReturnType<typeof usePresentation>;

function ScreenIcon({ entry, view, active = false }: { entry: DevMenuEntry; view: Presentation; active?: boolean }) {
    const id = 'screen:' + entry.path;
    const custom = view.styles.get(id);
    const Icon = screenIcons[entry.path] || icons[entry.tab];
    return <span className="dev-screen-icon" data-category={entry.tab} aria-hidden="true">
        {view.icon(id, active, <Icon size={18} color={(active && custom?.activeColor) || custom?.iconColor} />)}
    </span>;
}

function TabButtons({ tab, tabs, onNavigate, collapsed, view }: {
    view: Presentation;
    tabs: ReturnType<typeof resolveDevTabs>;
    tab: DevMenuTab | null; onNavigate: Props['onNavigate']; collapsed?: boolean;
}) {
    return <>{tabs.map(({ key, label }) => {
        const Icon = icons[key];
        const id = 'tab:' + key;
        const style = view.styles.get(id);
        return <button key={key} type="button" aria-label={label} title={label}
            style={view.style(id, tab === key)} aria-current={tab === key ? 'page' : undefined} onClick={() => onNavigate(devMenuUrl(key))}>
            {view.icon(id, tab === key, <Icon size={19} color={tab === key ? style?.activeColor : style?.iconColor} aria-hidden="true" />)}
            {!collapsed && <span>{label}</span>}
        </button>;
    })}</>;
}

export default function DevMenuWorkspace(props: Props) {
    const { workspace: { tab: requested, host }, classic, collapsed, onToggleClassic, onNavigate } = props;
    const { items, menuPaths, displayText, layout, siteKey, searchEnabled } = props;
    const view = usePresentation(layout, props.colorSource);
    const tabs = resolveDevTabs(layout).filter(t => !view.styles.get('tab:' + t.key)?.hide);
    const tab = requested && !tabs.some(t => t.key === requested) ? tabs[0]?.key : requested;
    const catalog = useMemo(() => {
        const { roles, entries } = buildDevMenuCatalog(items, menuPaths, displayText);
        return { roles, ...arrangeDevMenu(entries, layout) };
    }, [items, menuPaths, displayText, layout]);
    const manager = catalog.screens.find(e => e.path === '/admin/menu-manager' || e.path === '/admin/menu');
    const [search, setSearch] = useState('');
    const query = searchEnabled && !collapsed ? search.trim() : '';
    const shortcuts = query ? searchDevMenu(catalog.screens, '', query) : catalog.quick;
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
                {!query && <TabButtons view={view} tabs={tabs} tab={tab} onNavigate={openTab} collapsed={collapsed} />}
                {!collapsed && (query || shortcuts.length > 0) && <div className="dev-rail-shortcuts">
                    <p style={query ? undefined : view.style('quick')}>{!query && view.icon('quick')}{query ? '검색 결과 ' + shortcuts.length + '개' : view.quickLabel}</p>
                    {shortcuts.map(entry => <button type="button" key={entry.path} title={entry.path}
                        style={view.style('screen:' + entry.path)} onClick={() => openShortcut(entry)}>
                        <ScreenIcon entry={entry} view={view} />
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
            tab={tab} tabs={tabs} view={view} {...catalog} openTab={openTab} />, host)}
    </>;
}

type Group = { id: string; label: string; entries: DevMenuEntry[] };

function groupEntries(entries: DevMenuEntry[], quick: DevMenuEntry[], site: string, query: string, tab: DevMenuTab, view: Presentation): Group[] {
    if (query) {
        const results = searchDevMenu(entries, site, query);
        return results.length ? [{ id: 'results', label: '검색 결과', entries: results }] : [];
    }
    const groups = new Map<string, DevMenuEntry[]>();
    const showQuick = !site && tab === 'home' && quick.length > 0;
    if (showQuick) groups.set('quick', quick);
    for (const entry of entries) {
        if (showQuick && quick.includes(entry)) continue;
        if (!site && entry.tab !== tab) continue;
        const source = entry.sources.find(s => s.site === site);
        if (site && !source) continue;
        const label = source ? source.trail.split(' › ')[0] : 'group:' + entry.group;
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label)!.push(entry);
    }
    const result = Array.from(groups, ([id, rows]) => ({
        id, label: site ? id : id === 'quick' ? view.quickLabel : view.groupTitles.get(id.slice(6)) || id.slice(6), entries: rows,
    }));
    const order = view.groups.map(g => 'group:' + g.key);
    if (!site) result.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    return result;
}

function useInlineDetail() {
    const [media] = useState(() => window.matchMedia?.('(max-width: 1080px)'));
    const [inline, setInline] = useState(media?.matches ?? false);
    useEffect(() => {
        if (!media) return;
        const sync = () => setInline(media.matches);
        media.addEventListener?.('change', sync);
        return () => media.removeEventListener?.('change', sync);
    }, [media]);
    return inline;
}

function MenuDetail({ entry, view, site, onPreview, onNavigate, onClose }: {
    entry: DevMenuEntry; view: Presentation; site: string;
    onPreview: DevWorkspace['onPreview']; onNavigate: Props['onNavigate']; onClose?: () => void;
}) {
    const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
    useEffect(() => {
        if (copy === 'idle') return;
        const timer = window.setTimeout(() => setCopy('idle'), 3000);
        return () => window.clearTimeout(timer);
    }, [copy]);
    const copyPath = async () => {
        try {
            await navigator.clipboard.writeText(entry.path);
            setCopy('copied');
        } catch {
            setCopy('failed');
        }
    };
    const canPreview = onPreview && entry.sources.some(source => source.site !== 'dev');
    return <aside className="dev-directory-detail" aria-label="선택한 화면">
        <div className="dev-detail-title">
            {!onClose && <ScreenIcon entry={entry} view={view} active />}
            <div>
                {!onClose && <p>선택한 화면</p>}
                <h2>{devMenuTitle(entry, site)}</h2>
            </div>
            {onClose && <button type="button" aria-label="목록으로 돌아가기" onClick={onClose}><X size={17} /></button>}
        </div>
        <div className="dev-detail-path">
            <code>{entry.path}</code>
            <button type="button" aria-label="화면 경로 복사" title="화면 경로 복사" onClick={copyPath}>
                {copy === 'copied' ? <Check size={16} /> : <Copy size={16} />}
            </button>
        </div>
        {copy !== 'idle' && <p role="status">{copy === 'copied' ? '경로를 복사했습니다.' : '경로를 직접 선택해 복사해 주세요.'}</p>}
        <button className="dev-directory-open" type="button" onClick={() => onNavigate(entry.path)}>
            화면 열기 <ArrowUpRight size={17} />
        </button>
        <h3>직책별 메뉴 위치</h3>
        {entry.sources.map(source => <div key={JSON.stringify([source.site, source.trail])} className="dev-directory-source">
            <span data-active={source.site === (site || 'dev')}>{source.role}</span>
            <div>{source.trail}</div>
            {onPreview && source.site !== 'dev' && <button type="button"
                aria-label={source.role + ' ' + source.title + ' 사용자 화면 확인'} title="사용자 화면 확인 · 조회 전용"
                onClick={() => onPreview(source.site, entry.path)}>
                <Eye size={17} />
            </button>}
        </div>)}
        {canPreview && <p className="dev-directory-help"><Eye size={15} />사용자 화면을 읽기 전용으로 확인할 수 있습니다.</p>}
    </aside>;
}

function DevDirectory({ tab, tabs, roles, screens: entries, quick, workspace, onNavigate, openTab, view }: {
    view: Presentation;
    tab: DevMenuTab; tabs: ReturnType<typeof resolveDevTabs>; openTab: Props['onNavigate'];
    workspace: DevWorkspace; onNavigate: Props['onNavigate'];
    roles: Map<string, string>; screens: DevMenuEntry[]; quick: DevMenuEntry[];
}) {
    const labels = new Map(tabs.map(t => [t.key, t.label]));
    const [filter, setFilter] = useState('');
    const [search, setSearch] = useState('');
    const [section, setSection] = useState('');
    const [path, setPath] = useState('');
    const inline = useInlineDetail();
    const list = useRef<HTMLDivElement>(null);
    const searchBox = useRef<HTMLInputElement>(null);
    const site = roles.has(filter) ? filter : '';
    const query = search.trim();
    const all = groupEntries(entries, quick, site, query, tab, view);
    const showFilters = !query && (site || tab !== 'home') && all.length > 1;
    const activeSection = showFilters && all.some(g => g.id === section) ? section : '';
    const groups = activeSection ? all.filter(g => g.id === activeSection) : all;
    const visible = groups.flatMap(g => g.entries);
    const chosen = visible.find(e => e.path === path);
    const selected = chosen ?? visible[0];
    const filtered = Boolean(query || site);
    const title = query ? '메뉴 검색' : site ? roles.get(site) + ' 메뉴' : labels.get(tab);
    const suggestions = useMemo(() => examples.filter(text => entries.some(entry => matchesDevMenu(entry, '', text))), [entries]);

    // Reveal the local panel without sending the user to the end of the list.
    // On a very short viewport, keep the selected row and primary action first.
    useLayoutEffect(() => {
        if (!path) return;
        const row = list.current?.querySelector<HTMLElement>('.dev-directory-row[data-selected="true"]');
        if (!row) return;
        const item = inline ? row.parentElement : row;
        item?.scrollIntoView?.({ block: item.offsetHeight > window.innerHeight - 80 ? 'start' : 'nearest' });
    }, [inline, path]);

    useEffect(() => {
        const focusSearch = (event: KeyboardEvent) => {
            if (event.key !== '/' || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
            if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
                event.target.closest('input,textarea,select,[role="textbox"],[role="dialog"]'))) return;
            if (document.querySelector('dialog[open],[aria-modal="true"]')) return;
            event.preventDefault();
            searchBox.current?.focus();
        };
        document.addEventListener('keydown', focusSearch);
        return () => document.removeEventListener('keydown', focusSearch);
    }, []);

    const updateSearch = (text: string) => {
        setSearch(text); setSection(''); setPath('');
    };
    const reset = () => {
        updateSearch(''); setFilter(''); searchBox.current?.focus();
    };
    const closeDetail = () => {
        list.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
        setPath('');
    };
    const detail = selected && <MenuDetail key={selected.path} entry={selected} view={view} site={site}
        onNavigate={onNavigate} onPreview={workspace.onPreview} onClose={inline ? closeDetail : undefined} />;

    return <div className="dev-directory">
        <div className="dev-directory-tabs" role="group" aria-label="DEV 메뉴 이동">
            <TabButtons view={view} tabs={tabs} tab={tab} onNavigate={openTab} />
        </div>
        <div className="dev-directory-toolbar">
            <h1>{title}</h1>
            <div className="dev-directory-search">
                <Search size={18} aria-hidden="true" />
                <input type="search" ref={searchBox} value={search} aria-label="DEV 메뉴 검색" aria-keyshortcuts="/"
                    placeholder="업무명, 메뉴명, 경로 검색"
                    onChange={event => updateSearch(event.target.value)}
                    onKeyDown={event => {
                        if (event.nativeEvent.isComposing) return;
                        if (event.key === 'Escape') updateSearch('');
                        if (!query || !selected) return;
                        if (event.key === 'Enter') onNavigate(selected.path);
                        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                            event.preventDefault();
                            const delta = event.key === 'ArrowDown' ? 1 : -1;
                            const index = (visible.indexOf(selected) + delta + visible.length) % visible.length;
                            setPath(visible[index].path);
                        }
                    }} />
                {search ? <button type="button" aria-label="검색어 지우기" onClick={() => {
                    updateSearch(''); searchBox.current?.focus();
                }}><X size={17} /></button> : <kbd aria-hidden="true">/</kbd>}
            </div>
            <label className="dev-directory-role">
                <UsersRound size={16} aria-hidden="true" />
                <select aria-label="직책별 보기" value={site} onChange={event => {
                    setFilter(event.target.value); setSection(''); setPath('');
                }}>
                    <option value="">전체 직책</option>
                    {Array.from(roles, ([id, role]) => <option value={id} key={id}>{role}</option>)}
                </select>
            </label>
        </div>
        {filtered && <div className="dev-directory-caption">
            <span>{site ? '선택한 직책의 메뉴입니다. 현재 계정 권한으로 열립니다.' : '전체 직책에서 검색 중'}</span>
            <button type="button" onClick={reset}>초기화</button>
        </div>}
        {showFilters && <div className="dev-directory-filters" role="group" aria-label="메뉴 분류">
            {[{ id: '', label: '전체' }, ...all].map(({ id, label }) => <button type="button" key={id} aria-pressed={activeSection === id}
                onClick={() => { setSection(id); setPath(''); }}>{label}</button>)}
        </div>}
        {tab === 'home' && !filtered && suggestions.length > 0 &&
            <div className="dev-directory-filters dev-suggestions" role="group" aria-label="추천 검색어">
                <span>추천 검색</span>
                {suggestions.map(text => <button type="button" key={text} onClick={() => {
                    updateSearch(text); searchBox.current?.focus();
                }}>{text}</button>)}
            </div>}
        <div className="dev-directory-columns">
            <div className="dev-directory-list" ref={list}>
                {!visible.length && <div className="dev-directory-empty" role="status">
                    <Search size={24} />
                    <p>{query ? '검색 결과가 없습니다. 검색어나 직책을 변경해 보세요.'
                        : site ? '이 직책에 표시할 메뉴가 없습니다. 다른 직책을 선택해 보세요.' : '표시할 메뉴가 없습니다.'}</p>
                    {filtered && <button type="button" onClick={reset}>전체 메뉴로 돌아가기</button>}
                </div>}
                {groups.map(group => {
                    const tiles = !filtered && group.id === 'quick';
                    return <section key={group.id} className={tiles ? 'dev-directory-quick' : undefined}>
                        <h2 style={filtered ? undefined : view.style(group.id)}>
                            {!filtered && view.icon(group.id)}{group.label} <small>{group.entries.length}개</small>
                        </h2>
                        <div className="dev-directory-entries">
                            {group.entries.map(entry => {
                                const label = devMenuTitle(entry, site);
                                const source = entry.sources.find(s => s.site === site);
                                const count = new Set(entry.sources.map(s => s.site)).size;
                                const context = source ? source.trail.split(' › ').slice(0, -1).join(' › ')
                                    : query || tiles ? view.groupTitles.get(entry.group) : undefined;
                                const active = inline ? chosen === entry : selected === entry;
                                return <div key={entry.path} className="dev-menu-item">
                                    <div className="dev-directory-row" data-selected={active}>
                                        <button type="button" style={view.style('screen:' + entry.path, active)}
                                            aria-pressed={inline ? undefined : active} aria-expanded={inline ? active : undefined}
                                            title="직책별 메뉴 위치 보기" onClick={() => setPath(inline && active ? '' : entry.path)}>
                                            <ScreenIcon entry={entry} view={view} active={active} />
                                            <span className="dev-row-label">{label}
                                                {context && context !== group.label && <small>{context}</small>}
                                            </span>
                                            {!site && !tiles && <span className="dev-directory-count">
                                                {count > 1 ? count + '개 직책' : entry.sources[0].role}
                                            </span>}
                                            {inline && <ChevronRight size={15} className="dev-row-expand" aria-hidden="true" />}
                                        </button>
                                        <a href={entry.path} aria-label={label + ' 바로 열기'} title="바로 열기"
                                            onClick={event => {
                                                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                                                event.preventDefault();
                                                onNavigate(entry.path);
                                            }}><ArrowUpRight size={18} /></a>
                                    </div>
                                    {inline && active && detail}
                                </div>;
                            })}
                        </div>
                    </section>;
                })}
            </div>
            {!inline && detail}
        </div>
    </div>;
}
