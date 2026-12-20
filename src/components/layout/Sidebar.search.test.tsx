import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { useMobileSidebarHistory } from '../../hooks/useMobileSidebarHistory';
import Sidebar from './Sidebar';
import { MenuItem, SiteData } from '../../types/menu';
import { linkedMenuId } from '../../utils/linkedPositionMenus';

jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: null }) }));
jest.mock('../../config/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), onSnapshot: jest.fn(() => jest.fn()) }));
jest.mock('../../utils/devAdminSession', () => ({ isDevAdminSessionEnabled: () => false }));
jest.mock('../../utils/devAdminFixtures', () => ({ devUsers: [] }));
jest.mock('../../services/userMenuPositionService', () => ({ userMenuPositionService: {} }));
jest.mock('../../services/rolePermissionService', () => ({
    rolePermissionService: {
        subscribe: () => () => undefined,
        getPermissions: async () => ({}),
        hasAccess: () => true
    }
}));

const menu: MenuItem[] = [
    { id: 'reports', text: '현장 관리', sub: [
        { text: '보고서', sub: [
            { text: '급여 관리', path: '/payroll?tab=monthly' },
            '일보목록v2',
            { text: '급여 관리자 전용', path: '/restricted', roles: ['admin'] },
            { text: '급여 숨김', path: '/hidden', hide: true }
        ] }
    ] },
    { id: 'excel', text: 'Excel 변환', path: '/excel?newTab=1' }
];
const site: SiteData = { name: '테스트', icon: 'fa-list', menu, sidebarSearchEnabled: true };
const LocationProbe = () => {
    const location = useLocation();
    return <div data-testid="location">{location.pathname}{location.search}</div>;
};
const defaults = {
    currentSite: 'admin', currentSiteData: site, closeAll: jest.fn(), activeMenuItems: {},
    activeNestedMenuItems: {}, toggleSubmenu: jest.fn(), toggleNestedSubmenu: jest.fn(),
    handleMenuItemClick: jest.fn(), handleSubMenuClick: jest.fn(), handleLogoClick: jest.fn(),
    menuPaths: { '일보목록v2': '/reports/daily?tab=list-v2' }, isSidebarCollapsed: false,
    isMobile: false, openMobileSidebar: jest.fn(), toggleSidebar: jest.fn()
};
const app = (props: Partial<React.ComponentProps<typeof Sidebar>> = {}) => (
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Sidebar {...defaults} {...props} /><LocationProbe /></MemoryRouter>
);
const searchFor = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: '메뉴 검색' }), { target: { value } });

it('2단 메뉴는 권한 필터를 적용한 그룹만 보여주고 검색 후 같은 그룹에 돌아온다', () => {
    const navigateMenuPath = jest.fn();
    const data: SiteData = { ...site, sidebarTheme: 'two-column', menu: [
        ...menu, { id: 'settings', text: '기타', sub: [{ text: '기타 화면', path: '/other' }] },
    ] };
    const view = render(app({ currentSiteData: data, navigateMenuPath }));
    const panel = screen.getByRole('region', { name: '현장 관리 하위 메뉴' });
    expect(within(panel).queryByText('급여 숨김')).toBeNull();
    expect(within(panel).queryByText('급여 관리자 전용')).toBeNull();
    fireEvent.click(within(panel).getByRole('link', { name: '급여 관리' }));
    expect(navigateMenuPath).toHaveBeenCalledWith('/payroll?tab=monthly');
    fireEvent.click(screen.getByRole('button', { name: '기타' }));
    expect(defaults.toggleSubmenu).toHaveBeenCalledWith('settings');
    view.rerender(app({ currentSiteData: data, activeMenuItems: { settings: true } }));
    expect(screen.getByRole('link', { name: '기타 화면' })).toBeInTheDocument();
    searchFor('급여');
    expect(screen.queryByText('기타 화면')).toBeNull();
    expect(screen.queryByText('급여 숨김')).toBeNull();
    searchFor('');
    expect(screen.getByRole('region', { name: '기타 하위 메뉴' })).toBeInTheDocument();
});

it('모바일 아이콘 레일은 선택한 그룹을 옆으로 열고 확장 레일은 이름을 펼친다', () => {
    const props = { isMobile: true, mobileOpen: true, activeMenuItems: { reports: true } };
    const view = render(app({ ...props, currentSiteData: { ...site, sidebarTheme: 'icon-rail' } }));
    expect(screen.getByRole('region', { name: '현장 관리 하위 메뉴' })).toBeInTheDocument();
    view.rerender(app({ ...props, currentSiteData: { ...site, sidebarTheme: 'expanding-rail' } }));
    fireEvent.click(screen.getByRole('button', { name: '현장 관리' }));
    expect(screen.getByRole('button', { name: '보고서' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '메뉴 이름 펼치기' })).toBeNull();
});

it('DEV 홈과 사이드바는 통합 메뉴에 저장된 빠른 실행 아이콘을 함께 갱신한다', async () => {
    const host = document.createElement('div');
    const path = '/payroll/workbook-ledger';
    const renderMenu = (icon: string) => app({
        currentSite: 'pos_dev',
        currentSiteData: {
            ...site, menu: [{ text: '매입매출 관리', path }],
            devMenuLayout: { quickPaths: [path], styles: [{ id: 'screen:' + path, icon }] },
        },
        devWorkspace: { tab: 'home', host },
        navigateMenuPath: jest.fn(),
    });
    const view = render(renderMenu('faAddressBook'));
    const check = async (icon: string) => {
        const shortcut = await screen.findByRole('button', { name: '매입매출 관리' });
        const entry = within(host).getByRole('button', { name: /^매입매출 관리/ });
        for (const button of [shortcut, entry]) {
            expect(within(button).getByRole('img', { hidden: true })).toHaveAttribute('data-icon', icon);
        }
    };
    await check('address-book');
    view.rerender(renderMenu('faCalculator'));
    await check('calculator');
});

it('DEV 빠른 실행과 메뉴 편집은 기존 권한 및 좌측 검색 설정을 따른다', async () => {
    const navigateMenuPath = jest.fn();
    const siteKey = 'pos_custom';
    const props = {
        currentSite: siteKey, navigateMenuPath, devWorkspace: { tab: null, host: null },
        currentSiteData: { ...site, devMenuLayout: { quickPaths: ['/restricted', '/hidden', '/admin/menu-manager', '/reports/daily?tab=list-v2'] } },
    };
    const view = render(app(props));
    const finder = await screen.findByRole('searchbox', { name: 'DEV 바로가기 검색' });
    expect(screen.queryByRole('button', { name: 'DEV 메뉴 편집 열기' })).not.toBeInTheDocument();
    expect(screen.queryByText(/급여 숨김|급여 관리자 전용/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '일보 목록' }));
    expect(navigateMenuPath).toHaveBeenCalledWith('/reports/daily?tab=list-v2');
    fireEvent.change(finder, { target: { value: '급여 관리' } });
    fireEvent.keyDown(finder, { key: 'Enter' });
    expect(navigateMenuPath).toHaveBeenLastCalledWith('/payroll?tab=monthly');
    view.rerender(app({ ...props, currentSiteData: { ...site, sidebarSearchEnabled: false,
        menu: [{ text: '메뉴관리', path: '/admin/menu-manager' }] } }));
    expect(screen.queryByRole('searchbox', { name: 'DEV 바로가기 검색' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'DEV 메뉴 편집 열기' }));
    expect(navigateMenuPath).toHaveBeenLastCalledWith('/admin/menu-manager?site=pos_custom&editDev=1');
});

it('DEV 검색과 직책 비교에도 기존 숨김·권한·연결 변경을 반영하며 화면 진입과 미리보기를 분리한다', async () => {
    const onPreview = jest.fn();
    const navigateMenuPath = jest.fn();
    const path = '/support/team-expense-requests';
    const linked: MenuItem[] = [
        { id: linkedMenuId('pos_leader'), text: '팀장', sub: [
            { text: '경비입력', path }, { text: '비공개', path: '/private', roles: ['admin'] },
        ] },
        { id: linkedMenuId('pos_office'), text: '사무실', sub: [{ text: '경비 승인', path }] },
    ];
    function DevSidebar({ preview, groups }: { preview: boolean; groups: MenuItem[] }) {
        const [host, setHost] = React.useState<HTMLDivElement | null>(null);
        return <><div ref={setHost} />{app({
            currentSite: 'pos_dev', currentSiteData: { ...site, menu: [...menu, ...groups] },
            devWorkspace: { tab: 'home', host, onPreview: preview ? onPreview : undefined },
            navigateMenuPath,
        })}</>;
    }
    const view = render(<DevSidebar groups={linked} preview />);
    const search = await screen.findByRole('searchbox', { name: 'DEV 메뉴 검색' });
    const type = (value: string) => fireEvent.change(search, { target: { value } });
    for (const word of ['급여 숨김', '/restricted', '/private']) {
        type(word);
        expect(screen.getByText(/검색 결과가 없습니다/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: '화면 열기' })).not.toBeInTheDocument();
    }
    type('경비 입력');
    expect(screen.getByRole('link', { name: '경비 신청·승인 바로 열기' })).toHaveAttribute('href', path);
    const role = screen.getByRole('combobox', { name: '직책별 보기' });
    fireEvent.change(role, { target: { value: 'pos_leader' } });
    expect(screen.getByRole('link', { name: '경비입력 바로 열기' })).toHaveAttribute('href', path);
    expect(onPreview).not.toHaveBeenCalled();
    expect(navigateMenuPath).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '팀장 경비입력 사용자 화면 확인' }));
    expect(onPreview).toHaveBeenCalledWith('pos_leader', path);
    fireEvent.click(screen.getByRole('button', { name: '화면 열기' }));
    expect(navigateMenuPath).toHaveBeenCalledWith(path);
    view.rerender(<DevSidebar groups={linked} preview={false} />);
    expect(screen.queryByRole('button', { name: /사용자 화면 확인/ })).not.toBeInTheDocument();
    view.rerender(<DevSidebar groups={[]} preview={false} />);
    expect(screen.queryByRole('link', { name: /경비입력/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '팀장' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '기존 메뉴 보기' }));
    expect(screen.getByRole('searchbox', { name: '메뉴 검색' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'DEV 메뉴로 돌아가기' }));
    expect(screen.queryByRole('searchbox', { name: '메뉴 검색' })).not.toBeInTheDocument();
});

it.each(['하위 메뉴', '메뉴 검색'])('모바일 %s 선택은 목적지로 이동하고 뒤로 가기에 메뉴 기록을 남기지 않는다', async mode => {
    const MobileSidebar = () => {
        const { isOpen, setOpen, navigateFromMenu } = useMobileSidebarHistory(true);
        const navigate = useNavigate();
        return <>
            <Sidebar {...defaults} isMobile
                currentSiteData={{ ...site, menu: [{ id: 'group', text: '현장 관리', sub: [{ text: '팀 정산', path: '/payroll' }] }] }}
                activeMenuItems={{ group: true }} navigateMenuPath={navigateFromMenu}
                closeAll={() => setOpen(false)} openMobileSidebar={() => setOpen(true)} />
            <button onClick={() => setOpen(true)}>검증 메뉴 열기</button>
            <button onClick={() => navigate(-1)}>검증 뒤로</button>
            <output data-testid="mobile-menu-state">{isOpen ? '열림' : '닫힘'}</output>
            <LocationProbe />
        </>;
    };
    render(<MemoryRouter initialEntries={['/previous', '/start']} initialIndex={1}><MobileSidebar /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: '검증 메뉴 열기' }));
    expect(screen.getByTestId('mobile-menu-state')).toHaveTextContent('열림');
    if (mode === '메뉴 검색') searchFor('팀 정산');
    fireEvent.click(screen.getByRole('link', { name: /^팀 정산/ }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/payroll'));
    expect(screen.getByTestId('mobile-menu-state')).toHaveTextContent('닫힘');
    fireEvent.click(screen.getByRole('button', { name: '검증 뒤로' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/start'));
    expect(screen.getByTestId('mobile-menu-state')).toHaveTextContent('닫힘');
    fireEvent.click(screen.getByRole('button', { name: '검증 뒤로' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/previous'));
});

it('직책 및 연결 원본 글꼴을 상속하고 메뉴 글꼴 예외를 검색과 접힌 패널에서도 표시한다', async () => {
    const group = linkedMenuId('pos_leader');
    const currentSiteData: SiteData = { ...site, sidebarFontPreset: 'pretendard', menu: [
        { id: 'home', text: '홈', path: '/' },
        { id: group, text: '팀장', sub: [
            { id: linkedMenuId('pos_leader', 'daily'), text: '일보', path: '/daily', fontPreset: 'nanum-myeongjo' },
            { id: linkedMenuId('pos_leader', 'list'), text: '작업목록', path: '/jobs' }
        ] }
    ] };
    const props = { currentSiteData, siteData: { pos_leader: { ...site, sidebarFontPreset: 'noto-sans-kr' } } as Record<string, SiteData>, activeMenuItems: { [group]: true } };
    const view = render(app(props));
    expect(screen.getByRole('navigation').style.fontFamily).toContain('Pretendard');
    expect(screen.getByRole('link', { name: '홈' }).style.fontFamily).toContain('Pretendard');
    expect(screen.getByRole('button', { name: '팀장' }).style.fontFamily).toContain('Noto Sans KR Variable');
    expect(screen.getByRole('link', { name: '작업목록' }).style.fontFamily).toContain('Noto Sans KR Variable');
    expect(screen.getByRole('link', { name: '일보' }).style.fontFamily).toContain('Nanum Myeongjo');
    view.rerender(app({ ...props, isSidebarCollapsed: true }));
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    expect(screen.getByRole('link', { name: '일보' }).style.fontFamily).toContain('Nanum Myeongjo');
    view.rerender(app(props));
    searchFor('일보');
    expect(screen.getByRole('link', { name: /일보/ }).style.fontFamily).toContain('Nanum Myeongjo');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('검색 결과 1개'));
});

it('경로가 바뀌면 이전 메뉴의 일반 배경을 복원하고 현재 페이지만 메뉴·직책 선택 배경으로 표시한다', async () => {
    const group = linkedMenuId('pos_leader');
    const currentSiteData: SiteData = { ...site, sidebarBackgroundColor: '#183355', sidebarSelectedBackgroundColor: '#ffeeaa', menu: [
        { id: 'home', text: '홈', path: '/' },
        { id: group, text: '팀장', sub: [
            { id: linkedMenuId('pos_leader', 'first'), text: '일보', path: '/daily', backgroundColor: '#ffffff', selectedBackgroundColor: '#102030' },
            { id: linkedMenuId('pos_leader', 'second'), text: '작업목록', path: '/jobs' }
        ] }
    ] };
    const props = { currentSiteData, siteData: { pos_leader: { ...site, sidebarBackgroundColor: '#335577', sidebarSelectedBackgroundColor: '#eeeeee' } }, activeMenuItems: { [group]: true } };
    const view = render(app(props));
    const home = screen.getByRole('link', { name: '홈' });
    const daily = screen.getByRole('link', { name: '일보' });
    const jobs = screen.getByRole('link', { name: '작업목록' });
    expect(home).toHaveStyle({ backgroundColor: '#ffeeaa', color: '#000000' });
    expect(daily).toHaveStyle({ backgroundColor: '#ffffff' });
    expect(daily.style.getPropertyValue('--sidebar-highlight-bg')).toBe('#102030');
    expect(jobs.style.getPropertyValue('--sidebar-highlight-bg')).toBe('#eeeeee');
    fireEvent.click(daily);
    expect(home).toHaveStyle({ backgroundColor: '#183355', color: '#ffffff' });
    expect(daily).toHaveStyle({ backgroundColor: '#102030', color: '#ffffff' });
    expect(screen.getByRole('button', { name: '팀장' })).toHaveStyle({ backgroundColor: '#335577' });
    fireEvent.click(jobs);
    expect(jobs).toHaveStyle({ backgroundColor: '#eeeeee', color: '#000000' });
    expect(daily).toHaveStyle({ backgroundColor: '#ffffff', color: '#000000' });
    view.rerender(app({ ...props, isSidebarCollapsed: true }));
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    expect(screen.getByRole('link', { name: '작업목록' })).toHaveStyle({ backgroundColor: '#eeeeee' });
    view.rerender(app(props));
    searchFor('작업목록');
    expect(screen.getByRole('link', { name: /작업목록/ })).toHaveStyle({ backgroundColor: '#eeeeee' });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/jobs'));
});

it('사이드바 바탕과 연결 직책·메뉴 행의 배경을 펼침·접힘·검색 상태에 적용한다', async () => {
    const group = linkedMenuId('pos_leader');
    const currentSiteData: SiteData = { ...site, sidebarBackgroundColor: '#111111', menu: [
        { id: group, text: '팀장', sub: [
            { id: linkedMenuId('pos_leader', 'daily'), text: '일보', path: '/', backgroundColor: '#ffffff' },
            { id: linkedMenuId('pos_leader', 'list'), text: '일보 목록', path: '/list' }
        ] }
    ] };
    const props = { currentSiteData, siteData: { pos_leader: { ...site, sidebarBackgroundColor: '#224466' } }, activeMenuItems: { [group]: true } };
    const view = render(app(props));
    expect(screen.getByRole('navigation')).toHaveStyle({ backgroundColor: '#111111' });
    expect(screen.getByRole('button', { name: '팀장' })).toHaveStyle({ backgroundColor: '#224466' });
    expect(screen.getByRole('link', { name: '일보' })).toHaveStyle({ backgroundColor: '#ffffff', color: '#000000' });
    expect(screen.getByRole('link', { name: '일보 목록' })).toHaveStyle({ backgroundColor: '#224466', color: '#ffffff' });
    view.rerender(app({ ...props, isSidebarCollapsed: true }));
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    expect(screen.getByRole('link', { name: '일보' })).toHaveStyle({ backgroundColor: '#ffffff' });
    view.rerender(app(props));
    searchFor('일보');
    expect(screen.getByRole('link', { name: '일보 팀장' })).toHaveStyle({ backgroundColor: '#ffffff' });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('검색 결과 2개'));
});

it('직책 기본색과 메뉴별 예외를 현재 경로, 연결된 하위 메뉴, 접힌 패널 및 검색에 반영한다', async () => {
    const group = linkedMenuId('pos_leader');
    const currentSiteData: SiteData = { ...site, sidebarAccentColor: '#9933cc', menu: [
        { id: 'home', text: '시작', path: '/' },
        { id: group, text: '팀장', sub: [
            { id: linkedMenuId('pos_leader', 'report'), text: '보고', path: '/report', activeColor: '#ffaa22' }
        ] }
    ] };
    const props = { currentSiteData, siteData: { pos_leader: { ...site, sidebarAccentColor: '#2288cc' } }, activeMenuItems: { [group]: true } };
    const view = render(app(props));
    expect(screen.getByRole('link', { name: '시작' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: '팀장' })).not.toHaveAttribute('aria-current');
    const report = screen.getByRole('link', { name: '보고' });
    expect(within(report).getByRole('img', { hidden: true })).toHaveStyle({ color: '#2288cc' });
    fireEvent.click(report);
    expect(report).toHaveAttribute('aria-current', 'page');
    expect(within(report).getByRole('img', { hidden: true })).toHaveStyle({ color: '#ffaa22' });
    view.rerender(app({ ...props, isSidebarCollapsed: true }));
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    expect(within(screen.getByRole('link', { name: '보고' })).getByRole('img', { hidden: true })).toHaveStyle({ color: '#ffaa22' });
    view.rerender(app(props));
    searchFor('보고');
    expect(screen.getByRole('link', { name: /보고/ }).style.boxShadow).toContain('#ffaa22');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/report'));
});

it('직책을 포함해 5단계 이상인 메뉴도 열고 이동하며 접힌 패널에 실시간 변경을 반영한다', async () => {
    const deepSite: SiteData = { ...site, sidebarSearchEnabled: false, menu: [{ id: 'role', text: '팀장', sub: [
        { id: 'a', text: '현장', sub: [{ id: 'b', text: '일보', sub: [{ id: 'c', text: '상세', sub: [{ id: 'leaf', text: '최하위', path: '/deep' }] }] }] }
    ] }] };
    const view = render(app({ currentSiteData: deepSite, activeMenuItems: { role: true }, activeNestedMenuItems: { a: true, b: true, c: true } }));
    fireEvent.click(screen.getByRole('link', { name: '최하위' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/deep');
    view.rerender(app({ currentSiteData: deepSite, isSidebarCollapsed: true }));
    fireEvent.mouseEnter(screen.getByRole('button', { name: '팀장' }));
    const changed = JSON.parse(JSON.stringify(deepSite));
    changed.menu[0].sub[0].sub[0].sub[0].sub[0].text = '갱신된 메뉴';
    view.rerender(app({ currentSiteData: changed, isSidebarCollapsed: true }));
    expect(screen.getByRole('link', { name: '갱신된 메뉴' })).toHaveAttribute('href', '/deep');
    expect(screen.queryByRole('link', { name: '최하위' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/deep'));
});

beforeEach(() => jest.clearAllMocks());

it('접힌 사이드바를 클릭으로 열고 패널 안의 폴더를 접거나 펼칠 수 있다', async () => {
    render(app({ isSidebarCollapsed: true }));
    const root = screen.getByRole('button', { name: '현장 관리' });
    expect(root).toHaveAttribute('aria-label', '현장 관리');
    expect(screen.getByRole('link', { name: 'Excel 변환' })).toHaveAttribute('aria-label', 'Excel 변환');
    expect(root).toHaveAttribute('aria-expanded', 'false');
    // Keyboard activation produces a click without a prior mouseenter.
    fireEvent.click(root, { detail: 0 });
    expect(root).toHaveAttribute('aria-expanded', 'true');
    const folder = screen.getByRole('button', { name: '보고서' });
    expect(screen.getByRole('link', { name: '급여 관리' })).toBeInTheDocument();
    fireEvent.click(folder);
    expect(folder).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: '급여 관리' })).not.toBeInTheDocument();
    fireEvent.click(folder);
    expect(screen.getByRole('link', { name: '급여 관리' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '하위 메뉴 닫기' }));
    await waitFor(() => expect(root).toHaveAttribute('aria-expanded', 'false'));
});

it('접힌 하위 링크를 탭 이동 대상에서 제거하고 모바일 hover 패널은 열지 않는다', async () => {
    const view = render(app());
    expect(screen.queryByRole('link', { name: '급여 관리' })).not.toBeInTheDocument();
    view.rerender(app({ isMobile: true, isSidebarCollapsed: true }));
    fireEvent.mouseEnter(screen.getByRole('button', { name: '현장 관리' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: '하위 메뉴 닫기' })).not.toBeInTheDocument());
});

it('구분선을 모든 메뉴 깊이에서 링크 없이 표시하고 숨김 설정을 반영한다', async () => {
    render(app({
        activeMenuItems: { group: true }, activeNestedMenuItems: { nested: true },
        currentSiteData: { ...site, menu: [
            { id: 'divider-root', text: '-', dividerSpacing: 'relaxed', dividerStyle: 'dashed' },
            { id: 'hidden-divider', text: '-', hide: true },
            { id: 'group', text: '그룹', sub: ['-', { id: 'nested', text: '하위 그룹', sub: [
                { text: '-', dividerSpacing: 'compact' }, { text: '실제 메뉴', path: '/real' }
            ] }] }
        ] }
    }));
    expect(await screen.findAllByRole('separator', { name: '메뉴 구분선' })).toHaveLength(3);
    expect(screen.queryByRole('link', { name: /^-/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('separator')[0]).toHaveStyle({ padding: '22px 16px' });
    expect(screen.getByRole('link', { name: /실제 메뉴/ })).toHaveAttribute('href', '/real');
});

it('설정을 켰을 때만 검색을 표시하고 사이트 변경 시 검색어를 초기화한다', async () => {
    const view = render(app({ currentSiteData: { ...site, sidebarSearchEnabled: undefined } }));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    view.rerender(app());
    searchFor('급여');
    view.rerender(app({ currentSite: 'pos_leader' }));
    expect(screen.getByRole('searchbox')).toHaveValue('');
    view.rerender(app({ currentSiteData: { ...site, sidebarSearchEnabled: false } }));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(await screen.findByText('현장 관리')).toBeInTheDocument();
});

it('접힌 하위 메뉴를 검색하고 권한이 없거나 숨긴 항목은 결과에서 제외한다', async () => {
    render(app());
    searchFor('급여관리');
    const results = screen.getByRole('list', { name: '메뉴 검색 결과' });
    expect(within(results).getAllByRole('link')).toHaveLength(1);
    expect(within(results).getByText('현장 관리 › 보고서')).toBeInTheDocument();
    fireEvent.click(within(results).getByRole('link', { name: /급여 관리/ }));
    expect(screen.getByTestId('location')).toHaveTextContent('/payroll?tab=monthly');
    expect(screen.getByRole('searchbox')).toHaveValue('');
    await waitFor(() => expect(screen.queryByRole('list', { name: '메뉴 검색 결과' })).not.toBeInTheDocument());
});

it('부모 메뉴명, 표시명, 공백과 영문 대소문자로 검색하고 Esc 또는 지우기로 복원한다', async () => {
    render(app());
    searchFor('현장관리');
    expect(screen.getByRole('status')).toHaveTextContent('검색 결과 2개');
    searchFor('일보목록');
    expect(screen.getByRole('link', { name: /일보목록/ })).toHaveAttribute('href', '/reports/daily?tab=list-v2');
    searchFor('없는메뉴');
    expect(screen.getByRole('status')).toHaveTextContent('검색 결과가 없습니다.');
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });
    expect(screen.getByRole('searchbox')).toHaveValue('');
    searchFor(' excel 변환 ');
    expect(screen.getByRole('link', { name: 'Excel 변환' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '메뉴 검색어 지우기' }));
    expect(screen.getByRole('searchbox')).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
});

it('접힌 검색 버튼으로 펼친 뒤 입력창에 초점을 맞추며 모바일에서도 입력할 수 있다', async () => {
    const view = render(app({ isSidebarCollapsed: true }));
    fireEvent.click(screen.getByRole('button', { name: '메뉴 검색 열기' }));
    expect(defaults.toggleSidebar).toHaveBeenCalledTimes(1);
    view.rerender(app());
    expect(screen.getByRole('searchbox')).toHaveFocus();
    view.rerender(app({ isSidebarCollapsed: true, isMobile: true }));
    searchFor('급여');
    fireEvent.click(screen.getByRole('link', { name: /급여 관리/ }));
    expect(defaults.closeAll).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/payroll?tab=monthly'));
});

it('검색 결과에서도 새 탭 메뉴 설정을 유지한다', async () => {
    const open = jest.spyOn(window, 'open').mockImplementation(() => null);
    render(app());
    searchFor('excel');
    fireEvent.click(screen.getByRole('link', { name: 'Excel 변환' }));
    expect(open).toHaveBeenCalledWith('/excel?newTab=1', '_blank', 'noopener,noreferrer');
    expect(screen.getByTestId('location')).toHaveTextContent('/');
    open.mockRestore();
    await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue(''));
});

it('DEV 구분선 아래 연결된 직책 메뉴도 일반 링크처럼 이동한다', () => {
    const root='__linked_position__/pos_leader/root';
    const linkedSite: SiteData={...site, sidebarSearchEnabled:false, menu:[{id:root,text:'팀장',sub:[{id:'__linked_position__/pos_leader/item/work',text:'근무내역',path:'/work'}]}]};
    render(app({currentSite:'pos_dev',currentSiteData:linkedSite,activeMenuItems:{[root]:true}}));
    expect(screen.queryByRole('button',{name:'이 직책으로 보기'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link',{name:'근무내역'}));
    expect(screen.getByTestId('location')).toHaveTextContent('/work');
});

it('오른쪽 접힌 메뉴의 하위 패널은 화면 안쪽으로 열리고 링크 이동 후 닫힌다', async () => {
    render(app({ isSidebarCollapsed: true, side: 'right' }));
    fireEvent.click(screen.getByRole('button', { name: '현장 관리' }));
    // eslint-disable-next-line testing-library/no-node-access
    const panel = screen.getByRole('button', { name: '하위 메뉴 닫기' }).closest('.submenu-panel');
    expect(panel).toHaveStyle({ left: 'auto', right: 'var(--sidebar-collapsed-width, 60px)', transformOrigin: 'right top' });
    fireEvent.click(within(panel as HTMLElement).getByRole('link', { name: '급여 관리' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/payroll?tab=monthly');
    await waitFor(() => expect(screen.queryByRole('button', { name: '하위 메뉴 닫기' })).not.toBeInTheDocument());
});
