import React from 'react';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { findProjects, historyProjects, periodLabel, photoCount, photoPath, projectYears, projectsInYear } from './historyProjectData';
import { ProjectBrowser, ProjectDetails, ProjectSpotlight, YearProjects } from './HistoryProjects';
import HistoryProjectBook from './HistoryProjectBook';

jest.mock('framer-motion', () => ({ useInView: () => true, useReducedMotion: () => false }));

const site = (id: number) => historyProjects.find(project => project.id === id)!;

test('29개 현장의 여섯 항목과 서로 다른 원본 사진 58장을 보존한다', () => {
    expect(historyProjects.map(project => project.id).sort((a, b) => a - b)).toEqual(Array.from({ length: 29 }, (_, i) => i + 1));
    expect(photoCount).toBe(58);
    expect(new Set(historyProjects.flatMap(project => project.photos)).size).toBe(58);
    for (const project of historyProjects) {
        expect([project.name, project.location, project.contractor, project.partner, project.period, project.scale].every(Boolean)).toBe(true);
        expect(project.startYear).toBeLessThanOrEqual(project.endYear);
        expect(project.photos).toHaveLength(2);
        project.photos.forEach((file, index) => {
            expect(file.startsWith(`${String(project.id).padStart(2, '0')}-${index ? 'b' : 'a'}-`)).toBe(true);
            expect(photoPath(file)).toMatch(/^\/media\/cheongyeon\/history\/[\w-]+\.(jpg|png)$/);
            const bytes = readFileSync(join(__dirname, '../../../public', photoPath(file)));
            expect(file.split('.')[0].slice(-10)).toBe(createHash('sha256').update(bytes).digest('hex').slice(0, 10));
        });
    }
});

test('시공실적 제목 아래에서 대표 현장 재생을 멈추고 선택한 현장을 연다', () => {
    jest.useFakeTimers();
    try {
        const props = { onExplore: jest.fn(), onOpen: jest.fn() };
        const view = render(<ProjectSpotlight {...props} paused={false} />);
        expect(screen.getByRole('heading', { name: '청연ENG 시공실적' })).toBeVisible();
        const cover = screen.getByRole('button', { name: /상세 보기/ });
        const first = cover.getAttribute('aria-label');
        act(() => { jest.advanceTimersByTime(3999); });
        expect(cover).toHaveAttribute('aria-label', first);
        act(() => { jest.advanceTimersByTime(1); });
        const next = cover.getAttribute('aria-label');
        expect(next).not.toBe(first);
        fireEvent.click(screen.getByRole('button', { name: '사진 자동 재생 멈춤' }));
        act(() => { jest.advanceTimersByTime(16000); });
        expect(cover).toHaveAttribute('aria-label', next);
        fireEvent.click(screen.getByRole('button', { name: '이전 현장' }));
        expect(cover).toHaveAttribute('aria-label', first);
        fireEvent.click(cover);
        expect(props.onOpen).toHaveBeenCalledWith(site(7));
        fireEvent.click(screen.getByRole('button', { name: '시공실적 둘러보기' }));
        expect(props.onExplore).toHaveBeenCalled();
        view.unmount();
    } finally {
        jest.useRealTimers();
    }
});

test('일반 시공실적에는 착공 연도에만 한 번씩, 공사기간 조회에는 시작·종료 연도를 모두 포함한다', () => {
    const onOpen = jest.fn();
    const onYear = jest.fn();
    render(<>{projectYears.slice(0, 12).map(year =>
        <YearProjects year={year} key={year} onOpen={onOpen} onYear={onYear} />)}</>);
    expect(screen.getAllByRole('button', { name: /시공실적 상세 보기/ })).toHaveLength(29);
    for (const project of historyProjects) {
        const group = within(screen.getByRole('region', { name: `${project.startYear}년 시공실적` }));
        fireEvent.click(group.getByRole('button', { name: `${project.name} 시공실적 상세 보기` }));
        expect(onOpen).toHaveBeenLastCalledWith(project);
    }
    expect(projectsInYear(2015).map(item => item.id)).toEqual([1, 2]);
    expect(projectsInYear(2017)).toHaveLength(5);
    expect(projectsInYear(2018)).toContain(site(1));
    expect(projectsInYear(2019)).not.toContain(site(1));
    expect(projectsInYear(2029)).toEqual(expect.arrayContaining([site(27), site(29)]));
    expect(projectYears).toEqual(Array.from({ length: 15 }, (_, i) => 2015 + i));
    expect(screen.queryByText(/착공 현장|\d+곳/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2017년 공사 현장 보기' }));
    expect(onYear).toHaveBeenCalledWith(2017);
});

test('가산동 STT와 시흥하중은 정정된 착공월을 표시하고 공사기간에 속하는 연도에만 검색된다', () => {
    expect(periodLabel(site(17))).toBe('2023.12 – 2025.06');
    expect(findProjects(2023, 'stt 데이터센터')).toEqual([site(17)]);
    expect(findProjects(2025, 'STT')).toEqual([site(17)]);
    expect(findProjects(2026, 'STT')).toEqual([]);

    expect(periodLabel(site(28))).toBe('2026.03 – 2028.02');
    expect(site(28).status).toBe('진행중');
    expect(findProjects(2025, '시흥하중')).toEqual([]);
    for (const year of [2026, 2027, 2028]) {
        expect(findProjects(year, '시흥 하중')).toEqual([site(28)]);
    }
    expect(findProjects(2029, '시흥하중')).toEqual([]);
});

test('지역·시공사·협력사·이전 현장명으로 찾고 자료의 미상 월과 진행 표기를 구분한다', () => {
    expect(findProjects(2015, '안산시 우창건설')).toEqual([site(2)]);
    expect(findProjects(null, 'TP타워 삼성물산')).toEqual([site(6)]);
    expect(periodLabel({ ...site(17), startMonth: null })).toContain('월 미상');
    expect(historyProjects.filter(item => item.status)).toHaveLength(5);
    expect(site(13).status).toBe('');
    expect(site(13).period).toContain('총 33개월');
});

test('실적 모아보기에서 검색과 연도 선택, 결과 없음, 전체 시공실적으로 복귀를 제공한다', () => {
    const props = { onSearch: jest.fn(), onYear: jest.fn(), onOpen: jest.fn(), onRead: jest.fn(), onToggle: jest.fn(), isBrowsing: true };
    const view = render(<ProjectBrowser {...props} year={null} query="" />);
    expect(screen.getAllByRole('button', { name: /시공실적 상세 보기/ })).toHaveLength(29);
    expect(screen.queryByText(/\d+곳/)).not.toBeInTheDocument();
    view.rerender(<ProjectBrowser {...props} year={2015} query="" />);
    fireEvent.click(screen.getByRole('button', { name: `${site(1).name} 시공실적 상세 보기` }));
    expect(props.onOpen).toHaveBeenCalledWith(site(1), [site(1), site(2)]);
    fireEvent.click(screen.getByRole('button', { name: '책으로 보기' }));
    expect(props.onRead).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '서울역' } });
    expect(props.onSearch).toHaveBeenCalledWith('서울역');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2029' } });
    expect(props.onYear).toHaveBeenCalledWith(2029);
    view.rerender(<ProjectBrowser {...props} year={2016} query="서울역" />);
    expect(screen.getByRole('status')).toHaveTextContent('조건에 맞는 현장이 없습니다');
    expect(screen.getByRole('button', { name: '책으로 보기' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '전체 시공실적' }));
    expect(props.onToggle).toHaveBeenCalled();
});

test('시공실적집은 검색 영역 안에서 열리고 연도와 검색 결과에 맞는 현장만 담는다', () => {
    const props = {
        onSearch: jest.fn(), onYear: jest.fn(), onOpen: jest.fn(), onRead: jest.fn(), onToggle: jest.fn(), isBrowsing: true,
        renderBook: (matches: typeof historyProjects) => <HistoryProjectBook projects={matches} dark={false} onClose={jest.fn()} />,
    };
    const view = render(<ProjectBrowser {...props} year={2015} query="" />);
    const browser = screen.getByRole('region', { name: '시공실적 찾기' });
    const reader = within(browser).getByRole('region', { name: '시공실적집' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(reader).getAllByRole('option')).toHaveLength(2);
    view.rerender(<ProjectBrowser {...props} year={2015} query="메트로타운" />);
    expect(within(reader).getAllByRole('option')).toHaveLength(1);
    view.rerender(<ProjectBrowser {...props} year={2015} query="검색 결과 없음" />);
    expect(screen.queryByRole('region', { name: '시공실적집' })).toBeNull();
    expect(screen.getByRole('button', { name: '책 접기' })).toBeEnabled();
});

test('책에서 키보드와 목차로 이동하며 사진을 열어도 현재 쪽을 유지한다', () => {
    const proto = HTMLDialogElement.prototype;
    const show = proto.showModal;
    const close = proto.close;
    proto.showModal = function () { this.setAttribute('open', ''); };
    proto.close = function () { this.removeAttribute('open'); };
    try {
        const onClose = jest.fn();
        const view = render(<HistoryProjectBook projects={[site(1), site(17), site(29)]} dark={false} onClose={onClose} />);
        const book = screen.getByRole('region', { name: '시공실적집' });
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(screen.getByRole('button', { name: '이전 페이지' })).toBeDisabled();
        fireEvent.keyDown(book, { key: 'ArrowRight' });
        expect(book).toHaveTextContent('2023년 12월 ~ 2025년 06월');
        fireEvent.click(screen.getByRole('button', { name: /사진 2 크게 보기/ }));
        expect(screen.getByRole('link', { name: '원본 열기' })).toHaveAttribute('href', photoPath(site(17).photos[1]));
        fireEvent.click(screen.getByRole('button', { name: '상세 닫기' }));
        expect(screen.getByRole('heading', { name: site(17).name })).toBeInTheDocument();
        fireEvent.change(screen.getByRole('combobox', { name: '시공실적 목차' }), { target: { value: '2' } });
        expect(screen.getByRole('button', { name: '다음 페이지' })).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: '책 닫기' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        view.unmount();
    } finally {
        proto.showModal = show;
        proto.close = close;
    }
});

test('상세에서 두 사진을 전환·확대하고 현장 항목 전체를 확인한다', () => {
    const project = site(17);
    const close = jest.fn();
    const proto = HTMLDialogElement.prototype;
    const showModal = proto.showModal;
    const closeModal = proto.close;
    proto.showModal = function () { this.setAttribute('open', ''); };
    proto.close = function () { this.removeAttribute('open'); };
    try {
        const { unmount } = render(<ProjectDetails project={project} group={[project, site(29)]} dark onClose={close} />);
        const dialog = screen.getByRole('dialog', { name: project.name });
        for (const text of [project.location, project.contractor, project.partner, project.scale, '2023년 12월 ~ 2025년 06월']) {
            expect(dialog).toHaveTextContent(text);
        }
        const checkPhoto = (index: number) => {
            const url = photoPath(project.photos[index]);
            expect(screen.getByAltText(`${project.name} 사진 ${index + 1}`)).toHaveAttribute('src', url);
            expect(screen.getByRole('link', { name: '원본 열기' })).toHaveAttribute('href', url);
        };
        checkPhoto(0);
        const image = screen.getByAltText(`${project.name} 사진 1`);
        fireEvent.touchStart(image, { touches: [{ clientX: 200, clientY: 150 }] });
        expect(fireEvent.touchMove(image, { touches: [{ clientX: 196, clientY: 90 }] })).toBe(true);
        fireEvent.touchEnd(image, { changedTouches: [{ clientX: 195, clientY: 45 }] });
        checkPhoto(0);
        fireEvent.touchStart(image, { touches: [{ clientX: 200, clientY: 150 }] });
        expect(fireEvent.touchMove(image, { touches: [{ clientX: 180, clientY: 150 }] })).toBe(false);
        fireEvent.touchEnd(image, { changedTouches: [{ clientX: 80, clientY: 150 }] });
        checkPhoto(1);
        fireEvent.click(screen.getByRole('button', { name: '이전 사진' }));
        fireEvent.click(screen.getByRole('button', { name: '다음 사진' }));
        checkPhoto(1);
        fireEvent.click(screen.getByRole('button', { name: '사진 확대' }));
        expect(dialog).toHaveClass('is-expanded');
        fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
        checkPhoto(0);
        fireEvent.click(screen.getByRole('button', { name: '사진 축소' }));
        fireEvent.click(screen.getByRole('button', { name: '다음 사진' }));
        fireEvent.click(screen.getByRole('button', { name: '다음 현장' }));
        expect(dialog).toHaveAccessibleName(site(29).name);
        expect(screen.getByRole('link', { name: '원본 열기' })).toHaveAttribute('href', photoPath(site(29).photos[0]));
        fireEvent.click(screen.getByRole('button', { name: '이전 현장' }));
        expect(dialog).toHaveAccessibleName(project.name);
        checkPhoto(0);
        fireEvent.click(screen.getByRole('button', { name: '상세 닫기' }));
        expect(close).toHaveBeenCalled();
        unmount();
    } finally {
        proto.showModal = showModal;
        proto.close = closeModal;
    }
});
