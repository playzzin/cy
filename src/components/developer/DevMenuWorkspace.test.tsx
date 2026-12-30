import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { linkedMenuId } from '../../utils/linkedPositionMenus';
import DevMenuWorkspace from './DevMenuWorkspace';

const agent = '/admin/agent-playground';
const originalMedia = window.matchMedia;
afterEach(() => {
    window.matchMedia = originalMedia;
});

function setup(narrow = false) {
    const media = { matches: narrow, addEventListener: jest.fn(), removeEventListener: jest.fn() } as unknown as MediaQueryList;
    window.matchMedia = () => media;
    const host = document.createElement('div');
    const onNavigate = jest.fn();
    const onPreview = jest.fn();
    const props: React.ComponentProps<typeof DevMenuWorkspace> = {
        workspace: { tab: 'home', host, onPreview }, onNavigate, searchEnabled: true,
        siteKey: 'pos_dev', classic: false, collapsed: false, onToggleClassic: jest.fn(),
        menuPaths: {}, displayText: text => text,
        items: [
            { text: '팀 정산 통계', path: '/payroll/team-settlement-statistics' },
            { text: '에이전트 실험실', path: agent },
            { text: 'AI 에이전트 관리', path: '/admin/agent-dashboard', hide: true },
            { text: '공지사항', path: '/notices' },
            { text: '팀장', id: linkedMenuId('pos_leader'), sub: [
                { text: '팀 정산', path: '/payroll/team-settlement' },
            ] },
        ],
    };
    const { rerender } = render(<DevMenuWorkspace {...props} />);
    return { host, onNavigate, onPreview,
        hideAgent: () => rerender(<DevMenuWorkspace {...props} layout={{ styles: [{ id: 'screen:' + agent, hide: true }] }} />) };
}

it('전체 및 사이드바 검색은 같은 이름을 포함한 통계보다 정확한 화면 이름을 우선한다', () => {
    const { host, onNavigate } = setup();
    const ui = within(host);
    for (const box of [ui.getByRole('searchbox'), screen.getByRole('searchbox')]) {
        fireEvent.change(box, { target: { value: '팀정산' } });
        fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
        expect(onNavigate).not.toHaveBeenCalled();
        fireEvent.keyDown(box, { key: 'Enter' });
        expect(onNavigate).toHaveBeenCalledWith('/payroll/team-settlement');
        onNavigate.mockClear();
    }
    const search = ui.getByRole('searchbox');
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onNavigate).toHaveBeenCalledWith('/payroll/team-settlement-statistics');
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(search).toHaveValue('');
});

it('추천어와 열린 결과에는 권한이 있는 기존 에이전트 경로만 표시하고 숨김 변경을 즉시 반영한다', () => {
    const { host, hideAgent } = setup();
    const ui = within(host);
    fireEvent.click(ui.getByRole('button', { name: 'AI 에이전트' }));
    expect(ui.getAllByRole('link')).toHaveLength(1);
    expect(ui.getByRole('link')).toHaveAttribute('href', agent);
    fireEvent.change(ui.getByRole('combobox'), { target: { value: 'pos_leader' } });
    expect(ui.queryByRole('link')).toBeNull();
    fireEvent.click(ui.getByRole('button', { name: '초기화' }));
    fireEvent.click(ui.getByRole('button', { name: 'AI 에이전트' }));
    hideAgent();
    expect(ui.queryByRole('link')).toBeNull();
    expect(ui.queryByRole('complementary')).toBeNull();
    fireEvent.click(ui.getByRole('button', { name: '검색어 지우기' }));
    expect(ui.queryByRole('button', { name: 'AI 에이전트' })).toBeNull();
});

it('좁은 화면에서는 누른 행에만 상세를 펼치고 미리보기와 실제 이동을 분리한다', () => {
    const { host, onNavigate, onPreview } = setup(true);
    const ui = within(host);
    const first = ui.getByRole('button', { name: /^팀 정산/, expanded: false });
    expect(ui.queryByRole('complementary')).toBeNull();
    fireEvent.click(first);
    expect(first).toHaveAttribute('aria-expanded', 'true');
    expect(ui.getByRole('complementary')).toHaveTextContent('/payroll/team-settlement');
    fireEvent.click(ui.getByRole('button', { name: '팀장 팀 정산 사용자 화면 확인' }));
    expect(onPreview).toHaveBeenCalledWith('pos_leader', '/payroll/team-settlement');
    expect(onNavigate).not.toHaveBeenCalled();
    const next = ui.getByRole('button', { name: /^공지사항/ });
    fireEvent.click(next);
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(ui.getByRole('complementary')).toHaveTextContent('/notices');
    fireEvent.click(ui.getByRole('button', { name: '목록으로 돌아가기' }));
    expect(ui.queryByRole('complementary')).toBeNull();
    fireEvent.click(ui.getByRole('link', { name: '공지사항 바로 열기' }));
    expect(onNavigate).toHaveBeenCalledWith('/notices');
});
