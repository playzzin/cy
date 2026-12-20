import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdvancedMenuManager from './AdvancedMenuManager';
import { menuServiceV11 } from '../../../services/menuServiceV11';
import type { SiteDataType } from '../../../types/menu';

jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: null }) }));
jest.mock('../../../contexts/SiteModeContext', () => ({ useSiteMode: () => ({ positions: [], changePosition: jest.fn() }) }));
jest.mock('../../../utils/devAdminSession', () => ({ isDevAdminSessionEnabled: () => false }));
jest.mock('../../../services/menuServiceV11', () => ({ menuServiceV11: { subscribe: jest.fn(), getMenuConfig: jest.fn(), saveMenuConfig: jest.fn(), isMenuRegistrationPending: jest.fn() } }));
jest.mock('./components/RoleManager', () => () => null);
jest.mock('./components/SiteManager', () => () => null);
jest.mock('./components/PositionMenuCopyModal', () => () => null);
jest.mock('./components/IconPicker', () => () => null);
jest.mock('./components/ToolboxPanel', () => () => null);

const config = (): SiteDataType => ({
    admin: { name: '전체', icon: '', menu: [], positionConfig: [
        { id: 'dev', name: 'DEV', icon: '', color: '' },
        { id: 'leader', name: '팀장', icon: '', color: '' },
    ] },
    pos_dev: { name: 'DEV', icon: '', menu: [{ id: 'own', text: 'DEV 도구' }] },
    pos_leader: { name: '팀장', icon: '', menu: [{ id: 'report', text: '일보 관리', sub: [{ id: 'write', text: '일보 작성', path: '/daily' }] }] },
});
let receive: (data: SiteDataType) => void;
let stored: SiteDataType;
const unsubscribe = jest.fn();
beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    stored = config();
    (menuServiceV11.subscribe as jest.Mock).mockImplementation(callback => { receive = callback; callback(stored); return unsubscribe; });
    (menuServiceV11.saveMenuConfig as jest.Mock).mockImplementation(async data => { stored = data; receive(data); return data; });
    (menuServiceV11.getMenuConfig as jest.Mock).mockImplementation(async () => stored);
});
const openEditor = () => render(<MemoryRouter initialEntries={['/admin/menu-manager?site=pos_dev']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AdvancedMenuManager /></MemoryRouter>);
const openLinked = () => fireEvent.click(screen.getByRole('button', { name: '팀장 연결 메뉴 펼치기' }));

it('DEV 표시 설정을 한 번에 저장하고 원본을 유지하며 실행 취소한다', async () => {
    const original = config();
    openEditor();
    fireEvent.click(await screen.findByRole('button', { name: 'DEV 메뉴 편집' }));
    fireEvent.click(screen.getByRole('button', { name: '일보 작성 바로가기 추가' }));
    fireEvent.click(screen.getByRole('button', { name: '메뉴 이름·순서' }));
    const input = screen.getByLabelText('업무 화면 메뉴명');
    fireEvent.change(input, { target: { value: 'DEV 홈' } });
    expect(screen.getByRole('button', { name: '변경 사항 적용' })).toBeDisabled();
    fireEvent.change(input, { target: { value: '현장 업무' } });
    fireEvent.click(screen.getByRole('button', { name: '업무 화면 위로' }));
    fireEvent.click(screen.getByRole('button', { name: '화면별 설정' }));
    fireEvent.click(screen.getByRole('button', { name: '일보 작성 화면 설정' }));
    fireEvent.change(screen.getByLabelText('DEV 표시명'), { target: { value: '출력 일보' } });
    fireEvent.change(screen.getByLabelText('화면 분류'), { target: { value: '현장·일보' } });
    expect(menuServiceV11.saveMenuConfig).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '변경 사항 적용' }));
    await waitFor(() => expect(stored.pos_dev.devMenuLayout?.quickPaths).toEqual(['/daily']));
    expect(stored.pos_dev.devMenuLayout?.tabs?.[0]).toEqual({ key: 'work', label: '현장 업무' });
    expect(stored.pos_dev.devMenuLayout?.screens).toEqual([{ path: '/daily', title: '출력 일보', group: '현장·일보' }]);
    expect(stored.pos_dev.menu).toEqual(original.pos_dev.menu);
    expect(stored.pos_leader).toEqual(original.pos_leader);
    expect(menuServiceV11.saveMenuConfig).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTitle('실행 취소 (Undo)'));
    await waitFor(() => expect(stored.pos_dev.devMenuLayout).toBeUndefined());
});

it('다른 창의 DEV 설정이 변경되면 이전 초안으로 덮어쓰지 않는다', async () => {
    openEditor();
    fireEvent.click(await screen.findByRole('button', { name: 'DEV 메뉴 편집' }));
    fireEvent.click(screen.getByRole('button', { name: '일보 작성 바로가기 추가' }));
    const incoming = config();
    incoming.pos_dev.devMenuLayout = { quickPaths: [] };
    act(() => receive(incoming));
    expect(await screen.findByText(/다른 창에서 DEV 메뉴를 수정/)).toBeVisible();
    expect(screen.getByRole('button', { name: '변경 사항 적용' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(menuServiceV11.saveMenuConfig).not.toHaveBeenCalled();
});

it('관리자가 최초 등록을 확정하고 DEV 연결의 추가·이름 변경·해제를 저장한다', async () => {
    let pending = true;
    (menuServiceV11.isMenuRegistrationPending as jest.Mock).mockImplementation(() => pending);
    (menuServiceV11.saveMenuConfig as jest.Mock).mockImplementation(async data => {
        pending = false; stored = data; receive(data); return data;
    });
    const original = JSON.parse(JSON.stringify(stored.pos_leader.menu));
    const view = openEditor();
    fireEvent.click(screen.getByRole('button', { name: '기본 메뉴 등록' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: '기본 메뉴 등록' })).not.toBeInTheDocument());
    fireEvent.click(screen.getByText('연결 폴더 관리'));
    const input = screen.getByRole('textbox', { name: '팀장 연결 폴더 이름' });
    fireEvent.change(input, { target: { value: '현장팀' } });
    fireEvent.blur(input);
    await waitFor(() => expect(stored.pos_dev.linkedPositionGroups).toEqual([{ sourceSite: 'pos_leader', text: '현장팀' }]));
    expect(screen.getByRole('button', { name: '현장팀 연결 메뉴 펼치기' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '팀장 연결 해제' }));
    await waitFor(() => expect(stored.pos_dev.linkedPositionGroups).toEqual([]));
    view.unmount();
    openEditor();
    expect(screen.queryByRole('button', { name: /팀장 연결 메뉴/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('연결 폴더 관리'));
    fireEvent.change(screen.getByRole('combobox', { name: '직책 연결 추가' }), { target: { value: 'pos_leader' } });
    await waitFor(() => expect(stored.pos_dev.linkedPositionGroups).toEqual([{ sourceSite: 'pos_leader' }]));
    expect(stored.pos_leader.menu).toEqual(original);
    expect(screen.getByRole('button', { name: '팀장 연결 메뉴 펼치기' })).toBeInTheDocument();
});

it('팀장 화면 글꼴을 등록하고 다시 열어 변경하거나 프리텐다드 기본값으로 복원한다', async () => {
    stored.pos_leader.sidebarFontPreset = 'maru-buri';
    const view = openEditor();
    const picker = () => screen.getByRole('combobox', { name: '팀장 화면 기본 글꼴' });
    expect(screen.queryByRole('combobox', { name: '팀장 화면 기본 글꼴' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    expect(picker()).toHaveValue('');
    fireEvent.change(picker(), { target: { value: 'pretendard' } });
    await waitFor(() => expect(stored.pos_leader.teamFontPreset).toBe('pretendard'));
    view.unmount();
    openEditor();
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    expect(picker()).toHaveValue('pretendard');
    fireEvent.change(picker(), { target: { value: 'baemin-jua' } });
    await waitFor(() => expect(stored.pos_leader.teamFontPreset).toBe('baemin-jua'));
    fireEvent.change(picker(), { target: { value: '' } });
    await waitFor(() => expect(stored.pos_leader.teamFontPreset).toBeUndefined());
    expect(stored.pos_leader.sidebarFontPreset).toBe('maru-buri');
    expect(stored.pos_dev.teamFontPreset).toBeUndefined();
});

it('직책별 글꼴과 연결 메뉴 예외를 따로 저장하고 다중 선택에서 직책 글꼴로 복원한다', async () => {
    stored.pos_dev.sidebarFontPreset = 'pretendard';
    stored.pos_leader.sidebarAccentColor = '#123456';
    const view = openEditor();
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    fireEvent.change(screen.getByRole('combobox', { name: '좌측 메뉴 기본 글꼴' }), { target: { value: 'noto-sans-kr' } });
    await waitFor(() => expect(stored.pos_leader.sidebarFontPreset).toBe('noto-sans-kr'));
    expect(stored.pos_dev.sidebarFontPreset).toBe('pretendard');
    expect(stored.pos_leader.menu).toEqual(config().pos_leader.menu);
    view.unmount();
    openEditor();
    openLinked();
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 작성 선택' }));
    expect(screen.getByRole('option', { name: '직책 글꼴 사용 · 본고딕 (Noto Sans KR)' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: '메뉴 글꼴' }), { target: { value: 'nanum-myeongjo' } });
    await waitFor(() => expect(stored.pos_leader.menu[0].sub![0]).toMatchObject({ fontPreset: 'nanum-myeongjo' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 관리 선택' }));
    expect(screen.getByRole('combobox', { name: '메뉴 글꼴' })).toHaveValue('mixed');
    fireEvent.change(screen.getByRole('combobox', { name: '메뉴 글꼴' }), { target: { value: 'baemin-jua' } });
    await waitFor(() => expect(stored.pos_leader.menu[0]).toMatchObject({ fontPreset: 'baemin-jua', sub: [{ fontPreset: 'baemin-jua' }] }));
    fireEvent.change(screen.getByRole('combobox', { name: '메뉴 글꼴' }), { target: { value: '' } });
    await waitFor(() => expect(stored.pos_leader.menu).toEqual(config().pos_leader.menu));
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    fireEvent.change(screen.getByRole('combobox', { name: '좌측 메뉴 기본 글꼴' }), { target: { value: '' } });
    await waitFor(() => expect(stored.pos_leader.sidebarFontPreset).toBeUndefined());
    expect(stored.pos_leader.sidebarAccentColor).toBe('#123456');
});

it('선택 배경을 일반 배경과 독립적으로 저장하고 연결 메뉴와 폴더의 롤오버에 일괄 지정한다', async () => {
    stored.pos_leader.sidebarBackgroundColor = '#123456';
    const view = openEditor();
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    fireEvent.change(screen.getByLabelText('좌측 메뉴 선택 배경색'), { target: { value: '#eeeeee' } });
    await waitFor(() => expect(stored.pos_leader.sidebarSelectedBackgroundColor).toBe('#eeeeee'));
    view.unmount();
    openEditor();
    openLinked();
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 관리 선택' }));
    expect(screen.getByLabelText('선택 배경색 코드')).toHaveValue('#eeeeee');
    expect(screen.getByText('롤오버')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 작성 선택' }));
    expect(screen.getByLabelText('선택 배경색 코드')).toHaveValue('#eeeeee');
    fireEvent.change(screen.getByLabelText('선택 배경색 직접 지정'), { target: { value: '#332211' } });
    await waitFor(() => expect(stored.pos_leader.menu[0].sub![0]).toMatchObject({ selectedBackgroundColor: '#332211' }));
    expect(stored.pos_leader.menu[0].selectedBackgroundColor).toBe('#332211');
    expect(stored.pos_dev.sidebarSelectedBackgroundColor).toBeUndefined();
    fireEvent.change(screen.getByLabelText('선택 배경색 적용 방식'), { target: { value: 'inherit' } });
    await waitFor(() => expect(screen.getByLabelText('선택 배경색 코드')).toHaveValue('#eeeeee'));
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    fireEvent.click(screen.getByRole('button', { name: '선택 배경색 기본값 복원' }));
    await waitFor(() => expect(stored.pos_leader.sidebarSelectedBackgroundColor).toBeUndefined());
    expect(stored.pos_leader.sidebarBackgroundColor).toBe('#123456');
});

it('직책 배경과 행 배경을 따로 저장하고 연결 보기에서 일괄 복원해도 강조색은 유지한다', async () => {
    stored.pos_dev.sidebarBackgroundColor = '#121212';
    const view = openEditor();
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    fireEvent.change(screen.getByLabelText('좌측 메뉴 배경색'), { target: { value: '#fafafa' } });
    await waitFor(() => expect(stored.pos_leader.sidebarBackgroundColor).toBe('#fafafa'));
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 작성 선택' }));
    expect(screen.getByLabelText('메뉴 행 배경색 코드')).toHaveValue('#fafafa');
    const bg = screen.getByLabelText('메뉴 행 배경색 코드');
    fireEvent.change(bg, { target: { value: 'red' } });
    fireEvent.blur(bg);
    expect(bg).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(screen.getByLabelText('메뉴 행 배경색 직접 지정'), { target: { value: '#123456' } });
    fireEvent.change(screen.getByLabelText('현재 메뉴 강조색 직접 지정'), { target: { value: '#cc9922' } });
    await waitFor(() => expect(stored.pos_leader.menu[0].sub![0]).toMatchObject({ backgroundColor: '#123456', activeColor: '#cc9922' }));
    view.unmount();
    openEditor();
    openLinked();
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 작성 선택' }));
    expect(screen.getByLabelText('메뉴 행 배경색 코드')).toHaveValue('#123456');
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 관리 선택' }));
    expect(screen.getByLabelText('메뉴 행 배경색 적용 방식')).toHaveValue('mixed');
    fireEvent.change(screen.getByLabelText('메뉴 행 배경색 적용 방식'), { target: { value: 'inherit' } });
    await waitFor(() => expect(screen.getByLabelText('메뉴 행 배경색 코드')).toHaveValue('#fafafa'));
    expect(stored.pos_leader.menu[0].sub![0]).toEqual(expect.objectContaining({ activeColor: '#cc9922' }));
    expect(stored.pos_leader.menu[0].sub![0]).not.toHaveProperty('backgroundColor');
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    fireEvent.click(screen.getByRole('button', { name: '배경색 기본값 복원' }));
    await waitFor(() => expect(stored.pos_leader.sidebarBackgroundColor).toBeUndefined());
    expect(stored.pos_dev.sidebarBackgroundColor).toBe('#121212');
});

it('직책 기본색과 메뉴 예외를 따로 저장하고 DEV 연결 보기와 일괄 상속 복원을 일치시킨다', async () => {
    stored.pos_dev.sidebarAccentColor = '#8844aa';
    const view = openEditor();
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    fireEvent.change(screen.getByLabelText('좌측 메뉴 기본색'), { target: { value: '#4080cc' } });
    await waitFor(() => expect(stored.pos_leader.sidebarAccentColor).toBe('#4080cc'));
    expect(stored.pos_dev.sidebarAccentColor).toBe('#8844aa');
    expect(stored.pos_leader.menu).toEqual(config().pos_leader.menu);
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 작성 선택' }));
    expect(screen.getByLabelText('아이콘 색상 직접 지정')).toHaveValue('#4080cc');
    const code = screen.getByLabelText('현재 메뉴 강조색 코드');
    fireEvent.change(code, { target: { value: '#ff' } });
    fireEvent.blur(code);
    expect(code).toHaveAttribute('aria-invalid', 'true');
    expect(stored.pos_leader.menu).toEqual(config().pos_leader.menu);
    fireEvent.change(code, { target: { value: '#ffaa22' } });
    fireEvent.blur(code);
    await waitFor(() => expect(stored.pos_leader.menu[0].sub![0]).toMatchObject({ activeColor: '#ffaa22' }));
    fireEvent.change(screen.getByLabelText('좌측 메뉴 기본색'), { target: { value: '#20a080' } });
    await waitFor(() => expect(stored.pos_leader.sidebarAccentColor).toBe('#20a080'));
    view.unmount();
    openEditor();
    openLinked();
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 작성 선택' }));
    expect(screen.getByLabelText('아이콘 색상 직접 지정')).toHaveValue('#20a080');
    expect(screen.getByLabelText('현재 메뉴 강조색 직접 지정')).toHaveValue('#ffaa22');
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 관리 선택' }));
    expect(screen.getByLabelText('현재 메뉴 강조색 적용 방식')).toHaveValue('mixed');
    fireEvent.click(screen.getByRole('button', { name: '선택 메뉴 모두 기본색 사용' }));
    await waitFor(() => expect(stored.pos_leader.menu).toEqual(config().pos_leader.menu));
    expect(stored.pos_dev.menu).toEqual(config().pos_dev.menu);
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    fireEvent.click(screen.getByRole('button', { name: '시스템 기본값 복원' }));
    await waitFor(() => expect(stored.pos_leader.sidebarAccentColor).toBeUndefined());
});

it('자동 연결 구분선을 선택해 제목과 모양을 저장하고 다시 열어도 유지한다', async () => {
    const view = openEditor();
    fireEvent.click(screen.getByRole('button', { name: '구분선 설정 열기' }));
    expect(screen.getByRole('heading', { name: '구분선 설정' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: '구분선 제목' }), { target: { value: '직책별 메뉴' } });
    fireEvent.blur(screen.getByRole('textbox', { name: '구분선 제목' }));
    fireEvent.click(screen.getByRole('button', { name: '점선' }));
    fireEvent.click(screen.getByRole('button', { name: '좁게' }));
    await waitFor(() => expect(stored.pos_dev.linkedPositionDivider).toEqual({
        dividerTitle: '직책별 메뉴', dividerStyle: 'dashed', dividerSpacing: 'compact'
    }));
    expect(stored.pos_dev.menu).toEqual(config().pos_dev.menu);
    expect(stored.pos_leader.menu).toEqual(config().pos_leader.menu);
    expect(JSON.stringify(stored)).not.toContain('__linked_position__');
    view.unmount();
    openEditor();
    fireEvent.click(screen.getByRole('button', { name: '구분선 설정 열기' }));
    expect(screen.getByRole('textbox', { name: '구분선 제목' })).toHaveValue('직책별 메뉴');
    expect(screen.getByRole('button', { name: '점선' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('checkbox', { name: '구분선 표시' }));
    await waitFor(() => expect(stored.pos_dev.linkedPositionDivider?.hide).toBe(true));
    fireEvent.click(screen.getByTitle('실행 취소 (Undo)'));
    await waitFor(() => expect(screen.getByRole('checkbox', { name: '구분선 표시' })).toBeChecked());
    fireEvent.click(screen.getByRole('button', { name: '구분선 추가' }));
    await waitFor(() => expect(stored.pos_dev.menu).toHaveLength(2));
    expect(stored.pos_dev.menu[1]).toMatchObject({ text: '-' });
});

it('DEV 연결 메뉴와 해당 직책 양쪽에서 수정하고 실시간 갱신·연결 해제를 처리한다', async () => {
    const view = openEditor();
    openLinked();
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 작성 선택' }));
    fireEvent.change(screen.getByPlaceholderText('메뉴명을 입력하세요'), { target: { value: 'DEV에서 수정' } });
    await waitFor(() => expect(stored.pos_leader.menu[0].sub![0]).toMatchObject({ id: 'write', text: 'DEV에서 수정' }));
    expect(stored.pos_dev.menu).toEqual([{ id: 'own', text: 'DEV 도구' }]);
    expect(JSON.stringify(stored)).not.toContain('__linked_position__');
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'DEV에서 수정 선택' }));
    fireEvent.change(screen.getByPlaceholderText('메뉴명을 입력하세요'), { target: { value: '직책에서 수정' } });
    await waitFor(() => expect(stored.pos_leader.menu[0].sub![0]).toMatchObject({ text: '직책에서 수정' }));
    fireEvent.click(screen.getByRole('button', { name: 'DEV' }));
    openLinked();
    expect(screen.getByRole('checkbox', { name: '직책에서 수정 선택' })).toBeInTheDocument();
    const remote = JSON.parse(JSON.stringify(stored));
    remote.pos_leader.menu[0].sub[0].text = '다른 창 수정';
    act(() => receive(remote));
    expect(screen.getByRole('checkbox', { name: '다른 창 수정 선택' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: '직책별 메뉴 연결 사용' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /팀장 연결 메뉴/ })).not.toBeInTheDocument());
    expect(stored.pos_leader.menu[0].sub![0]).toMatchObject({ text: '다른 창 수정' });
    view.unmount();
    expect(unsubscribe).toHaveBeenCalled();
});

it('DEV에서 추가·삭제한 하위 항목은 연결된 원본에 저장하고 직책 그룹 삭제는 제공하지 않는다', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    openEditor();
    openLinked();
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 작성 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '구분선 추가' }));
    await waitFor(() => expect(stored.pos_leader.menu[0].sub!.map(i => typeof i === 'string' ? i : i.text)).toEqual(['일보 작성', '-']));
    fireEvent.click(screen.getAllByTitle('단일 항목 삭제').slice(-1)[0]);
    await waitFor(() => expect(stored.pos_leader.menu[0].sub!).toHaveLength(1));
    expect(stored.pos_dev.menu).toHaveLength(1);
    fireEvent.click(screen.getByTitle('실행 취소 (Undo)'));
    await waitFor(() => expect(stored.pos_leader.menu[0].sub!).toHaveLength(2));
    confirm.mockRestore();
});

it('연결 메뉴 여러 개 선택 후 구분선을 추가해도 해당 직책 원본에 남는다', async () => {
    openEditor();
    openLinked();
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 관리 선택' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 작성 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '구분선 추가' }));
    await waitFor(() => expect(stored.pos_leader.menu).toHaveLength(2));
    expect(stored.pos_leader.menu[1]).toMatchObject({ text: '-' });
    expect(stored.pos_dev.menu).toEqual(config().pos_dev.menu);
    expect(JSON.stringify(stored)).not.toContain('__linked_position__');
});

it('행의 숨기기 버튼이 원본을 수정하고 실행 취소로 복원된다', async () => {
    openEditor();
    openLinked();
    fireEvent.click(screen.getByRole('button', { name: '일보 작성 숨기기' }));
    await waitFor(() => expect(stored.pos_leader.menu[0].sub![0]).toMatchObject({ hide: true }));
    expect(screen.getByRole('button', { name: '일보 작성 표시하기' })).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('실행 취소 (Undo)'));
    await waitFor(() => expect(stored.pos_leader.menu[0].sub![0]).not.toHaveProperty('hide', true));
    expect(screen.getByRole('button', { name: '일보 작성 숨기기' })).toBeInTheDocument();
});

it('상위·하위 이동을 실행 취소할 수 있고 연결 직책 밖으로 이동하지 않는다', async () => {
    openEditor();
    openLinked();
    expect(screen.getAllByTitle('상위로 이동 (Outdent)')).toHaveLength(1);
    fireEvent.click(screen.getByTitle('상위로 이동 (Outdent)'));
    await waitFor(() => expect(stored.pos_leader.menu).toHaveLength(2));
    expect(screen.queryByTitle('상위로 이동 (Outdent)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle('실행 취소 (Undo)'));
    await waitFor(() => expect(stored.pos_leader.menu[0].sub).toHaveLength(1));
    fireEvent.click(screen.getByTitle('상위로 이동 (Outdent)'));
    await waitFor(() => expect(stored.pos_leader.menu).toHaveLength(2));
    fireEvent.click(screen.getByTitle('하위로 이동 (Indent)'));
    await waitFor(() => expect(stored.pos_leader.menu).toHaveLength(1));
    fireEvent.click(screen.getByTitle('실행 취소 (Undo)'));
    await waitFor(() => expect(stored.pos_leader.menu).toHaveLength(2));
    expect(stored.pos_dev.menu).toEqual(config().pos_dev.menu);
});

it('연결 해제로 사라진 선택을 해제하고 다음 추가는 DEV에 적용한다', async () => {
    openEditor();
    openLinked();
    fireEvent.click(screen.getByRole('checkbox', { name: '일보 작성 선택' }));
    fireEvent.click(screen.getByRole('switch', { name: '직책별 메뉴 연결 사용' }));
    await waitFor(() => expect(stored.pos_dev.linkedPositionMenusEnabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '구분선 추가' }));
    await waitFor(() => expect(stored.pos_dev.menu).toHaveLength(2));
    expect(stored.pos_leader.menu).toEqual(config().pos_leader.menu);
});
