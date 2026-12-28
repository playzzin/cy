import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import CheongyeonOrgChartPage from './CheongyeonOrgChartPage';
import { useOrganizationTree } from './hooks/useOrganizationTree';
import type { OrganizationData } from './organizationModel';

jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { getReportsByRange: jest.fn().mockResolvedValue([]) } }));
jest.mock('./hooks/useOrganizationTree', () => ({ useOrganizationTree: jest.fn() }));
const mockHook = useOrganizationTree as jest.MockedFunction<typeof useOrganizationTree>;
const refresh = jest.fn();
const fixture = (): OrganizationData => ({
    companies: [{ id: 'c1', name: '청연', code: 'CY', type: '시공사' }, { id: 'c2', name: '새회사', code: 'NEW' }],
    teams: [
        { id: 't1', name: '시공본부', type: '본부', companyId: 'c1', leaderId: 'w1', status: 'active' },
        { id: 't2', name: '전기팀', type: '시공팀', companyId: 'c1', parentTeamId: 't1', status: 'active' },
        { id: 't3', name: '종료팀', type: '시공팀', companyId: 'c1', status: 'closed' },
    ],
    workers: [
        { id: 'w1', name: '김민수', role: '본부장', teamId: 't1', status: '재직' },
        { id: 'w2', name: '이하나', role: '전기기사', teamId: 't2', status: '재직' },
        { id: 'w3', name: '미배정동료', role: '기사', companyId: 'c1', status: '재직' },
        { id: 'w4', name: '퇴사동료', role: '기사', teamId: 't2', status: '퇴사' },
    ],
    sites: [{ id: 's1', name: '검증 현장', code: 'TEST', address: '가상 주소', status: 'completed', responsibleTeamId: 't2' }],
});
const ready = () => ({ data: fixture(), loading: false, error: '', siteError: '', updatedAt: new Date('2026-09-16T01:00:00Z'), refresh });
beforeEach(() => { window.history.replaceState(null, '', '/cheongyeon/organization'); jest.clearAllMocks(); mockHook.mockReturnValue(ready()); });

it('납품 바로가기는 출역과 분리된 자재 납품 지도를 연다', async () => {
    window.history.replaceState(null, '', '/cheongyeon/organization#org-delivery');
    render(<CheongyeonOrgChartPage />);
    const tabs = await screen.findByRole('navigation', { name: '지도 종류' }, { timeout: 4000 });
    expect(screen.getByRole('region', { name: '흐름 지도' })).toHaveFocus();
    expect(within(tabs).getByRole('link', { name: '자재 납품' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: /안산.*현장/ })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: /지도 자동 전환/ })).toHaveAttribute('aria-pressed', 'false');
});

it.each(['org-overview', 'org-chart-title'])('focuses the team section for both current and legacy links at #%s', async id => {
    window.history.replaceState(null, '', '/cheongyeon/organization#' + id);
    render(<CheongyeonOrgChartPage />);
    const company = screen.getByRole('combobox', { name: '조회할 회사' });
    expect(await screen.findByLabelText('지도에서 볼 팀')).toBeVisible();
    const target = screen.getByRole('heading', { name: '팀 구성' });
    expect(target).toHaveFocus();
    act(() => company.focus());
    fireEvent.change(company, { target: { value: 'c2' } });
    expect(company).toHaveFocus();
});

it('switches companies without leaking teams and can inspect unassigned colleagues', async () => {
    render(<CheongyeonOrgChartPage />);
    expect(await screen.findByRole('combobox', { name: '지도에서 볼 팀' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: '조회할 회사' })).toHaveValue('c1');
    fireEvent.click(screen.getByText(/팀 미배정 구성원 1명/));
    expect(screen.getByText('미배정동료')).toBeVisible();
    fireEvent.change(screen.getByRole('combobox', { name: '조회할 회사' }), { target: { value: 'c2' } });
    expect(screen.getByText('아직 연결된 팀이 없습니다')).toBeVisible();
    expect(screen.queryByRole('button', { name: '2팀 상세 보기' })).not.toBeInTheDocument();
});

it('starts with the orbit and clears the flipped card when changing company', async () => {
    const state = ready();
    state.data.teams.push({ id: 't4', name: '설비팀', type: '시공팀', companyId: 'c2' });
    mockHook.mockReturnValue(state);
    render(<CheongyeonOrgChartPage />);
    expect(await screen.findByRole('region', { name: '팀 오르빗' })).toBeVisible();
    expect(screen.getByRole('button', { name: '오르빗' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('조직 개요')).not.toBeInTheDocument();
    const flip = screen.getByRole('button', { name: /카드 뒤집기/ });
    fireEvent.click(flip);
    expect(flip).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('조회할 회사'), { target: { value: 'c2' } });
    expect(screen.getByRole('button', { name: '1팀 카드 뒤집기' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: '다음 팀' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: '2팀 중앙으로 이동' })).toBeNull();
});

function showTree() {
    fireEvent.click(screen.getByRole('button', { name: '계층도' }));
}

it('finds a member by Korean initials, keeps parent context, and opens the right team', () => {
    render(<CheongyeonOrgChartPage />);
    showTree();
    fireEvent.change(screen.getByRole('searchbox', { name: '팀, 구성원, 직무 또는 현장 검색' }), { target: { value: 'ㅇㅎㄴ' } });
    expect(screen.getByText('1개 팀')).toBeVisible();
    expect(screen.getByText('상위 팀')).toBeVisible();
    expect(screen.queryByRole('button', { name: '3팀 상세 보기' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2팀 상세 보기' }));
    const detail = screen.getByRole('complementary', { name: '2팀' });
    expect(within(detail).getByRole('heading', { name: '2팀' })).toHaveFocus();
    expect(within(detail).getByRole('searchbox')).toHaveValue('ㅇㅎㄴ');
    fireEvent.click(within(detail).getByRole('button', { name: /이하나/ }));
    expect(within(detail).getByText('현장 미배정')).toBeVisible();
    expect(within(detail).queryByText('퇴사동료')).not.toBeInTheDocument();
    fireEvent.keyDown(detail, { key: 'Escape' });
    expect(screen.queryByRole('complementary', { name: '2팀' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2팀 상세 보기' })).toHaveFocus();
});

it('shows real site status and zero confirmed assignments without inventing a leader', () => {
    render(<CheongyeonOrgChartPage />);
    showTree();
    fireEvent.click(screen.getByRole('button', { name: '2팀 상세 보기' }));
    const detail = screen.getByRole('complementary', { name: '2팀' });
    expect(within(detail).getAllByText('팀장 미지정').length).toBeGreaterThan(0);
    fireEvent.click(within(detail).getByRole('button', { name: /담당 현장/ }));
    expect(within(detail).getByText('완료')).toBeVisible();
    expect(within(detail).getByText('0명')).toBeVisible();
    expect(within(detail).getByText('가상 주소')).toBeVisible();
});

it('filters status and attention, resets an empty search, and switches to a usable list', () => {
    render(<CheongyeonOrgChartPage />);
    fireEvent.change(screen.getByRole('combobox', { name: '팀 상태' }), { target: { value: 'closed' } });
    expect(screen.queryByRole('button', { name: '2팀 상세 보기' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '목록' }));
    expect(within(screen.getByRole('table')).getByRole('button', { name: '3팀 상세 보기' })).toBeVisible();
    fireEvent.change(screen.getByRole('searchbox', { name: '팀, 구성원, 직무 또는 현장 검색' }), { target: { value: '없는검색어' } });
    expect(screen.getByText('조건에 맞는 팀이 없습니다')).toBeVisible();
    fireEvent.click(screen.getAllByRole('button', { name: '필터 초기화' })[0]);
    fireEvent.click(screen.getByRole('button', { name: /정보 확인이 필요한 팀/ }));
    expect(within(screen.getByRole('table')).queryByRole('button', { name: '1팀 상세 보기' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByRole('button', { name: '2팀 상세 보기' })).toBeVisible();
});

it('collapses and expands descendants and exposes matching children while searching', () => {
    render(<CheongyeonOrgChartPage />);
    showTree();
    fireEvent.click(screen.getByRole('button', { name: '모두 접기' }));
    expect(screen.queryByRole('button', { name: '2팀 상세 보기' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: '팀, 구성원, 직무 또는 현장 검색' }), { target: { value: '2팀' } });
    expect(screen.getByRole('button', { name: '2팀 상세 보기' })).toBeVisible();
    expect(screen.getByRole('button', { name: '모두 접기' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '필터 초기화' }));
    fireEvent.click(screen.getByRole('button', { name: '모두 펼치기' }));
    expect(screen.getByRole('button', { name: '2팀 상세 보기' })).toBeVisible();
});

it('offers retry on failure and keeps unavailable site data clearly marked', () => {
    mockHook.mockReturnValue({ ...ready(), data: null, error: '연결 상태를 확인해 주세요.' });
    const { rerender } = render(<CheongyeonOrgChartPage />);
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    expect(refresh).toHaveBeenCalledTimes(1);
    mockHook.mockReturnValue({ ...ready(), siteError: '현장 조회 실패' });
    rerender(<CheongyeonOrgChartPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('현장 조회 실패');
    showTree();
    fireEvent.click(screen.getByRole('button', { name: '2팀 상세 보기' }));
    const detail = screen.getByRole('complementary', { name: '2팀' });
    fireEvent.click(within(detail).getByRole('button', { name: /담당 현장/ }));
    expect(within(detail).getByText('현장 정보를 다시 조회한 뒤 확인해 주세요.')).toBeVisible();
});

it('paginates a large roster and searches across all members', () => {
    const state = ready();
    state.data.workers = Array.from({ length: 45 }, (_, index) => ({ id: 'm' + index, name: '동료' + String(index).padStart(2, '0'), teamId: 't2', role: '기사' }));
    mockHook.mockReturnValue(state);
    render(<CheongyeonOrgChartPage />);
    showTree();
    fireEvent.click(screen.getByRole('button', { name: '2팀 상세 보기' }));
    const detail = screen.getByRole('complementary', { name: '2팀' });
    expect(within(detail).queryByRole('button', { name: /동료44/ })).not.toBeInTheDocument();
    fireEvent.click(within(detail).getByRole('button', { name: '구성원 더 보기 (15명)' }));
    expect(within(detail).getByRole('button', { name: /동료44/ })).toBeVisible();
    fireEvent.change(within(detail).getByRole('searchbox'), { target: { value: '동료44' } });
    expect(within(detail).getByText(/1명 표시/)).toBeVisible();
});

it('summarizes numerous sites and searches by code beyond the initially rendered sites', () => {
    const state = ready();
    state.data.sites = Array.from({ length: 130 }, (_, index) => ({
        id: 's' + index, name: '검증현장' + String(index).padStart(3, '0'), code: 'CODE-' + index,
        responsibleTeamId: 't2', status: 'active' as const,
    }));
    mockHook.mockReturnValue(state);
    render(<CheongyeonOrgChartPage />);
    showTree();
    const card = screen.getByRole('button', { name: '2팀 상세 보기' });
    expect(card).toHaveTextContent('외 128곳');
    expect(within(card).queryByText('검증현장129')).not.toBeInTheDocument();
    fireEvent.click(card);
    const detail = screen.getByRole('complementary', { name: '2팀' });
    fireEvent.click(within(detail).getByRole('button', { name: /담당 현장/ }));
    expect(within(detail).getByRole('button', { name: '현장 더 보기 (100곳)' })).toBeVisible();
    expect(within(detail).queryByRole('heading', { name: '검증현장129' })).not.toBeInTheDocument();
    fireEvent.change(within(detail).getByRole('searchbox'), { target: { value: 'code-129' } });
    expect(within(detail).getByRole('heading', { name: '검증현장129' })).toBeVisible();
    expect(within(detail).getByText(/1곳 검색됨/)).toBeVisible();
    expect(within(detail).queryByRole('button', { name: /현장 더 보기/ })).not.toBeInTheDocument();
});

it('opens the workers map above the company and teams without requiring a hash or a click', async () => {
    const state = ready();
    state.data.workers[0].address = '경기도 안산시';
    mockHook.mockReturnValue(state);
    render(<CheongyeonOrgChartPage />);
    const map = screen.getByRole('region', { name: '흐름 지도' });
    expect(await within(map).findByText(/안산 집결/)).toBeVisible();
    expect(within(map).getByRole('link', { name: /작업자.*안산/ })).toHaveAttribute('aria-current', 'page');
    expect(map.compareDocumentPosition(screen.getByRole('region', { name: '팀 구성' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('region', { name: '팀 구성' })).toBeVisible();
    expect(window.location.hash).toBe('');
    fireEvent.change(screen.getByLabelText('지도에서 볼 팀'), { target: { value: 't2' } });
    fireEvent.click(screen.getByRole('button', { name: '팀 상세' }));
    const detail = screen.getByRole('complementary', { name: '2팀' });
    fireEvent.click(within(detail).getByRole('button', { name: /담당 현장/ }));
    expect(within(detail).getByRole('link', { name: '이 팀 흐름 지도' })).toHaveAttribute('href', '#flow-sites');
    fireEvent.change(screen.getByLabelText('조회할 회사'), { target: { value: 'c2' } });
    expect(screen.getByLabelText('지도에서 볼 팀')).toHaveValue('');
    expect(screen.queryByRole('complementary', { name: '2팀' })).not.toBeInTheDocument();
});

it('keeps map context when jumping between sections and handles the existing map hashes', async () => {
    const changeHash = (hash: string) => {
        act(() => {
            window.history.replaceState(null, '', '/cheongyeon/organization' + hash);
            window.dispatchEvent(new Event('hashchange'));
        });
    };
    changeHash('#flow-sites');
    render(<CheongyeonOrgChartPage />);
    showTree();
    expect(await screen.findByLabelText('현장 진행 상태')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '2팀 상세 보기' }));
    expect(screen.getByLabelText('지도에서 볼 팀')).toHaveValue('t2');
    changeHash('#org-overview');
    expect(screen.getByLabelText('현장 진행 상태')).toBeVisible();
    changeHash('#flow-output');
    expect(await screen.findByRole('button', {name:'실인원'})).toBeVisible();
    changeHash('#flow-map');
    expect(screen.getByLabelText('지도에서 볼 팀')).toHaveValue('t2');
    expect(screen.getByRole('link', {name:/작업자.*안산/})).toHaveAttribute('aria-current', 'page');
});

it('rotates through all teams, flips in place and follows map selection', async () => {
    const state = ready();
    state.data.teams.push(...['t4','t5','t6','t7','t8'].map(id => ({ id, name: id + '공정관리팀', type: '시공팀', companyId: 'c1' })));
    mockHook.mockReturnValue(state);
    render(<CheongyeonOrgChartPage />);
    const map = await screen.findByLabelText('지도에서 볼 팀');
    const orbit = within(screen.getByRole('region', { name: '팀 오르빗' }));
    const index = within(orbit.getByRole('group', { name: '팀 바로 선택' }));
    const choices = index.getAllByRole('button');
    expect(choices).toHaveLength(8);
    fireEvent.click(orbit.getByRole('button', { name: '이전 팀' }));
    expect(choices[7]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(orbit.getByRole('button', { name: '다음 팀' }));
    expect(choices[0]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(index.getByRole('button', { name: '2팀' }));
    expect(map).toHaveValue('t2');
    const turn = orbit.getByRole('button', { name: '2팀 카드 뒤집기' });
    fireEvent.click(turn);
    expect(turn).toHaveAttribute('aria-pressed', 'true');
    expect(orbit.getByText('상위 팀 · 1팀')).toBeVisible();
    expect(orbit.getByText('검증 현장')).toBeVisible();
    fireEvent.keyDown(turn, { key: 'Escape' });
    expect(turn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.keyDown(turn, { key: 'ArrowRight' });
    expect(orbit.getByRole('button', { name: /카드 뒤집기/ })).toHaveFocus();
    expect(map).not.toHaveValue('t2');
    fireEvent.change(map, { target: { value: 't6' } });
    expect(orbit.getByRole('button', { name: '6팀 카드 뒤집기' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(orbit.getByRole('button', { name: '6팀 상세 보기' }));
    expect(screen.getByRole('complementary', { name: '6팀' })).toBeVisible();
});

it('allows sideways swipes while leaving vertical gestures and the search filter alone', async () => {
    render(<CheongyeonOrgChartPage />);
    const map = await screen.findByLabelText('지도에서 볼 팀');
    const turn = screen.getByRole('button', { name: /카드 뒤집기/ });
    const gesture = (x: number, y: number) => {
        fireEvent.touchStart(turn, { touches: [{ clientX: 160, clientY: 150 }] });
        fireEvent.touchEnd(turn, { changedTouches: [{ clientX: x, clientY: y }] });
    };
    gesture(104, 30);
    expect(map).toHaveValue('');
    gesture(60, 130);
    expect(map).not.toHaveValue('');
    fireEvent.change(screen.getByLabelText('팀, 구성원, 직무 또는 현장 검색'), { target: { value: 'ㅇㅎㄴ' } });
    expect(screen.getByRole('button', { name: '2팀 카드 뒤집기' })).toBeVisible();
    expect(screen.getByRole('button', { name: '이전 팀' })).toBeDisabled();
});

it('previews both card sides and the next team without changing map filters, and pauses on manual selection', async () => {
    jest.useFakeTimers('modern');
    try {
        render(<CheongyeonOrgChartPage />);
        const map = await screen.findByLabelText('지도에서 볼 팀');
        const buttons = within(screen.getByRole('group', { name: '팀 바로 선택' })).getAllByRole('button');
        const turn = () => screen.getByRole('button', { name: /카드 뒤집기/ });
        const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
        advance(4100);
        expect(turn()).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(screen.getByLabelText('팀 자동 재생 일시정지'));
        advance(15000);
        expect(turn()).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(screen.getByLabelText('팀 자동 재생 시작'));
        advance(5100);
        expect(buttons[1]).toHaveAttribute('aria-pressed', 'true');
        expect(turn()).toHaveAttribute('aria-pressed', 'false');
        expect(map).toHaveValue('');
        fireEvent.click(buttons[2]);
        advance(15000);
        expect(buttons[2]).toHaveAttribute('aria-pressed', 'true');
        expect(map).not.toHaveValue('');
        expect(screen.getByLabelText('팀 자동 재생 시작')).toBeVisible();
    } finally {
        jest.useRealTimers();
    }
});

it('opens the optional leader view without changing the map team or fetching ID photos', async () => {
    const state = ready();
    state.data.teams[1].leaderId = 'w2';
    state.data.workers[1].profileImageUrl = '/id_cards/blocked.png';
    mockHook.mockReturnValue(state);
    render(<CheongyeonOrgChartPage />);
    const map = await screen.findByRole('combobox', { name: '지도에서 볼 팀' });
    expect(screen.queryByRole('region', { name: '팀장 캐릭터' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '팀장' }));
    const stage = await screen.findByRole('region', { name: '팀장 캐릭터' });
    expect(within(stage).getByText('김민수')).toBeVisible();
    fireEvent.click(within(stage).getByRole('button', { name: '다음 팀장' }));
    expect(within(stage).getByText('이하나')).toBeVisible();
    expect(map).toHaveValue('');
    fireEvent.click(within(stage).getByRole('button', { name: '2팀 구성원 보기' }));
    expect(map).toHaveValue('t2');
    expect(screen.queryAllByRole('presentation', { hidden: true }).some(item => item.getAttribute('src')?.includes('id_cards'))).toBe(false);
    fireEvent.change(screen.getByRole('searchbox', { name: '팀, 구성원, 직무 또는 현장 검색' }), { target: { value: '3팀' } });
    expect(screen.getByText('선택한 팀에 연결된 팀장이 없습니다.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }));
    fireEvent.click(screen.getByRole('button', { name: '오르빗' }));
    expect(screen.getByRole('region', { name: '팀 오르빗' })).toBeVisible();
});

it('freezes the tour in a hidden tab and resumes at the remaining time', async () => {
    jest.useFakeTimers('modern');
    const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    try {
        render(<CheongyeonOrgChartPage />);
        await screen.findByLabelText('지도에서 볼 팀');
        const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
        const visibility = (value: boolean) => {
            hidden.mockReturnValue(value);
            fireEvent(document, new Event('visibilitychange'));
        };
        const turn = screen.getByRole('button', { name: /카드 뒤집기/ });
        advance(3000);
        visibility(true);
        advance(25000);
        expect(turn).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByText(/안산 집결/)).toBeVisible();
        visibility(false);
        advance(1200);
        expect(turn).toHaveAttribute('aria-pressed', 'true');
    } finally {
        hidden.mockRestore();
        jest.useRealTimers();
    }
});

it('starts with a stationary team card when reduced motion is enabled', async () => {
    const media = window.matchMedia;
    try {
        window.matchMedia = jest.fn().mockReturnValue({ matches: true });
        render(<CheongyeonOrgChartPage />);
        await screen.findByLabelText('지도에서 볼 팀');
        expect(screen.getByLabelText('팀 자동 재생 시작')).toBeVisible();
        expect(screen.getByRole('button', { name: /카드 뒤집기/ })).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByLabelText('흐름 재생')).toBeVisible();
    } finally {
        window.matchMedia = media;
    }
});

it('회사별 번호가 필터와 상세에서 유지되고 원본 팀명과 연결 ID는 변경하지 않는다', async () => {
    const state = ready();
    state.data.teams.push(...Array.from({ length: 9 }, (_, i) => ({
        id: 'extra' + i, name: '추가팀' + i, type: '시공팀', companyId: 'c1', status: 'active' as const,
    })));
    mockHook.mockReturnValue(state);
    render(<CheongyeonOrgChartPage />);
    const map = await screen.findByLabelText('지도에서 볼 팀');
    expect(within(map).getByRole('option', { name: /12팀/ })).toHaveValue('extra8');
    expect(document.body).not.toHaveTextContent(/시공본부|전기팀|종료팀|추가팀/);
    fireEvent.click(screen.getByRole('button', { name: '목록' }));
    const search = screen.getByRole('searchbox', { name: '팀, 구성원, 직무 또는 현장 검색' });
    fireEvent.change(search, { target: { value: '2팀' } });
    const list = within(screen.getByRole('table'));
    expect(list.queryByRole('button', { name: '12팀 상세 보기' })).toBeNull();
    fireEvent.click(list.getByRole('button', { name: '2팀 상세 보기' }));
    expect(map).toHaveValue('t2');
    expect(screen.getByText('상위 팀 · 1팀')).toBeInTheDocument();
    expect(state.data.teams[1].name).toBe('전기팀');
});
