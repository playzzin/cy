import React from 'react';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { findProjects, historyProjects, periodLabel, photoCount, photoPath, projectYears, projectsInYear } from './historyProjectData';
import { ProjectBrowser, ProjectDetails, YearProjects } from './HistoryProjects';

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

test('일반 연혁에는 착공 연도에만 한 번씩, 공사기간 조회에는 시작·종료 연도를 모두 포함한다', () => {
    const onOpen = jest.fn();
    const onYear = jest.fn();
    render(<>{projectYears.slice(0, 12).map(year =>
        <YearProjects year={year} key={year} onOpen={onOpen} onYear={onYear} />)}</>);
    expect(screen.getAllByRole('button', { name: /공사 실적 상세 보기/ })).toHaveLength(29);
    for (const project of historyProjects) {
        const group = within(screen.getByRole('region', { name: `${project.startYear}년 공사 실적` }));
        fireEvent.click(group.getByRole('button', { name: `${project.name} 공사 실적 상세 보기` }));
        expect(onOpen).toHaveBeenLastCalledWith(project);
    }
    expect(projectsInYear(2015).map(item => item.id)).toEqual([1, 2]);
    expect(projectsInYear(2017)).toHaveLength(5);
    expect(projectsInYear(2018)).toContain(site(1));
    expect(projectsInYear(2019)).not.toContain(site(1));
    expect(projectsInYear(2029)).toEqual(expect.arrayContaining([site(27), site(29)]));
    expect(projectYears).toEqual(Array.from({ length: 15 }, (_, i) => 2015 + i));
    fireEvent.click(screen.getByRole('button', { name: '2017년 공사 현장 5곳 보기' }));
    expect(onYear).toHaveBeenCalledWith(2017);
});

test('지역·시공사·협력사·이전 현장명으로 찾고 자료의 미상 월과 진행 표기를 구분한다', () => {
    expect(findProjects(2015, '안산시 우창건설')).toEqual([site(2)]);
    expect(findProjects(null, 'TP타워 삼성물산')).toEqual([site(6)]);
    expect(findProjects(2023, 'stt 데이터센터')).toEqual([site(17)]);
    expect(findProjects(2026, 'STT')).toEqual([]);
    expect(periodLabel(site(17))).toContain('월 미상');
    expect(historyProjects.filter(item => item.status)).toHaveLength(5);
    expect(site(13).status).toBe('');
    expect(site(13).period).toContain('총 33개월');
});

test('실적 모아보기에서 검색과 연도 선택, 결과 없음, 전체 연혁으로 복귀를 제공한다', () => {
    const props = { onSearch: jest.fn(), onYear: jest.fn(), onOpen: jest.fn(), onToggle: jest.fn(), isBrowsing: true };
    const view = render(<ProjectBrowser {...props} year={null} query="" />);
    expect(screen.getByRole('status')).toHaveTextContent('29곳');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '서울역' } });
    expect(props.onSearch).toHaveBeenCalledWith('서울역');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2029' } });
    expect(props.onYear).toHaveBeenCalledWith(2029);
    view.rerender(<ProjectBrowser {...props} year={2016} query="서울역" />);
    expect(screen.getByRole('status')).toHaveTextContent('조건에 맞는 현장이 없습니다');
    fireEvent.click(screen.getByRole('button', { name: '전체 연혁' }));
    expect(props.onToggle).toHaveBeenCalled();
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
        const { unmount } = render(<ProjectDetails project={project} dark onClose={close} />);
        const dialog = screen.getByRole('dialog', { name: project.name });
        for (const text of [project.location, project.contractor, project.partner, project.scale, '2023년 (월 미상) ~ 2025년 06월']) {
            expect(dialog).toHaveTextContent(text);
        }
        const checkPhoto = (index: number) => {
            const url = photoPath(project.photos[index]);
            expect(screen.getByAltText(`${project.name} 사진 ${index + 1}`)).toHaveAttribute('src', url);
            expect(screen.getByRole('link', { name: '원본 열기' })).toHaveAttribute('href', url);
        };
        checkPhoto(0);
        fireEvent.click(screen.getByRole('button', { name: '다음 사진' }));
        checkPhoto(1);
        fireEvent.click(screen.getByRole('button', { name: '사진 확대' }));
        expect(dialog).toHaveClass('is-expanded');
        fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
        checkPhoto(0);
        fireEvent.click(screen.getByRole('button', { name: '상세 닫기' }));
        expect(close).toHaveBeenCalled();
        unmount();
    } finally {
        proto.showModal = showModal;
        proto.close = closeModal;
    }
});
