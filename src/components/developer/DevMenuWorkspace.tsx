import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowUpRight, ChevronRight, Database, Eye, House, LayoutGrid, ListTree, Search, ShieldCheck, Activity } from 'lucide-react';
import type { MenuItem } from '../../types/menu';
import { buildDevMenuCatalog, devMenuTitle, matchesDevMenu, type DevMenuEntry } from './devMenuCatalog';
import { devMenuTabs, devMenuUrl, type DevMenuTab, type DevWorkspace } from './devMenuNavigation';
import './DevMenuWorkspace.css';

interface Props {
    workspace: DevWorkspace;
    items: MenuItem[];
    menuPaths: Record<string, string>;
    displayText: (text: string) => string;
    onNavigate: (path: string) => void;
    classic: boolean;
    collapsed: boolean;
    onToggleClassic: () => void;
}

const icons = { home: House, work: LayoutGrid, access: ShieldCheck, tools: Database, logs: Activity };
const tabs = Object.keys(devMenuTabs) as DevMenuTab[];
const quickPaths = ['/payroll/team-settlement', '/support/team-expense-requests', '/admin/menu-manager',
    '/admin/user-management', '/settlement/alerts', '/database/manpower-db'];
const examples = ['경비 입력', '팀 정산', '서명생성기'];
const sectionOrder: Partial<Record<DevMenuTab, string[]>> = {
    work: ['현장·일보', '인원·서류', '급여·정산', '거래·세무', '경비·자재', '사무실 운영', '기타 업무'],
    logs: ['이상 내역 확인', '접속과 권한', '업무별 기록', '파일과 서비스'],
    tools: ['자료 관리', 'AI 도구', '개발 도구'],
};

function TabButtons({ tab, onNavigate, collapsed }: {
    tab: DevMenuTab | null; onNavigate: Props['onNavigate']; collapsed?: boolean;
}) {
    return <>{tabs.map(key => {
        const Icon = icons[key];
        return <button key={key} type="button" aria-label={devMenuTabs[key]} title={devMenuTabs[key]}
            aria-current={tab === key ? 'page' : undefined} onClick={() => onNavigate(devMenuUrl(key))}>
            <Icon size={19} aria-hidden="true" />
            {!collapsed && <span>{devMenuTabs[key]}</span>}
        </button>;
    })}</>;
}

export default function DevMenuWorkspace(props: Props) {
    const { workspace: { tab, host }, classic, collapsed, onToggleClassic, onNavigate } = props;
    const toggleText = classic ? 'DEV 메뉴로 돌아가기' : '기존 메뉴 보기';
    const [revision, setRevision] = useState(0);
    const openTab = (path: string) => {
        if (tab && devMenuUrl(tab) === path) setRevision(n => n + 1);
        onNavigate(path);
    };
    return <>
        <div className={`dev-rail${classic ? ' dev-rail--classic' : ''}${collapsed ? ' dev-rail--compact' : ''}`}>
            {!classic && <>
                {!collapsed && <p>개발자 메뉴</p>}
                <TabButtons tab={tab} onNavigate={openTab} collapsed={collapsed} />
            </>}
            <button className="dev-rail-toggle" type="button" onClick={onToggleClassic} aria-label={toggleText} title={toggleText}>
                {classic ? <ArrowLeft size={18} /> : <ListTree size={18} />}
                {!collapsed && toggleText}
            </button>
            {!classic && !collapsed && <p className="dev-rail-hint">
                <strong>직책별 메뉴 확인</strong>
                DEV 홈에서 직책을 고르면 해당 직책에 등록된 메뉴 이름과 위치를 볼 수 있습니다.
            </p>}
        </div>
        {/* Use the sidebar's existing access checks and menu navigation, even in the main pane. */}
        {tab && host && createPortal(<DevDirectory key={tab + revision} {...props} tab={tab} openTab={openTab} />, host)}
    </>;
}

type Group = { label: string; entries: DevMenuEntry[] };

function groupEntries(entries: DevMenuEntry[], site: string, query: string, tab: DevMenuTab): Group[] {
    const groups = new Map<string, DevMenuEntry[]>();
    if (!site && !query && tab === 'home') {
        const quick = quickPaths.flatMap(path => entries.filter(entry => entry.path === path));
        if (quick.length) groups.set('빠른 점검', quick);
    }
    for (const entry of entries) {
        if (!site && !query && entry.tab !== tab) continue;
        if (!matchesDevMenu(entry, site, query)) continue;
        const source = entry.sources.find(s => s.site === site);
        const label = query ? '검색 결과' : source ? source.trail.split(' › ')[0] : entry.group;
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label)!.push(entry);
    }
    const result = Array.from(groups, ([label, rows]) => ({ label, entries: rows }));
    const order = sectionOrder[tab];
    if (order && !site && !query) result.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
    return result;
}

function DevDirectory({ tab, items, menuPaths, displayText, workspace, onNavigate, openTab }: Props & {
    tab: DevMenuTab; openTab: Props['onNavigate'];
}) {
    const { roles, entries } = useMemo(() => buildDevMenuCatalog(items, menuPaths, displayText), [items, menuPaths, displayText]);
    const [filter, setFilter] = useState('');
    const [search, setSearch] = useState('');
    const [section, setSection] = useState('');
    const [path, setPath] = useState('');
    const detail = useRef<HTMLElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const searchBox = useRef<HTMLInputElement>(null);
    const site = roles.has(filter) ? filter : '';
    const query = search.trim();
    const all = groupEntries(entries, site, query, tab);
    const showFilters = !query && (site || tab === 'work' || tab === 'logs') && all.length > 1;
    const activeSection = showFilters && all.some(g => g.label === section) ? section : '';
    const groups = activeSection ? all.filter(g => g.label === activeSection) : all;
    const visible = groups.flatMap(g => g.entries);
    const selected = visible.find(e => e.path === path) ?? visible[0];
    const filtered = Boolean(query || site);
    const title = query ? '메뉴 검색' : site ? roles.get(site) + ' 메뉴' : devMenuTabs[tab];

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
            <TabButtons tab={tab} onNavigate={openTab} />
        </div>
        <div className="dev-directory-toolbar">
            <label className="dev-directory-search">
                <Search size={18} aria-hidden="true" />
                <input type="search" ref={searchBox} value={search} aria-label="DEV 메뉴 검색"
                    placeholder="업무명, 기존 메뉴명, 주소 검색"
                    onChange={event => { setSearch(event.target.value); setSection(''); }} />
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
                                        : [devMenuTabs[entry.tab], entry.group].join(' › ')}</small>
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
