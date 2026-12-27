import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import CheongyeonGreetingPage from './CheongyeonGreetingPage';

jest.mock('../../contexts/SiteModeContext', () => ({ useSiteMode: () => ({ isDarkMode: false }) }));
jest.mock('framer-motion', () => ({ useReducedMotion: () => true }));

it('대표 사진과 인사말, 실제 이력과 경영철학을 탭 없이 한 화면에 제공한다', () => {
    render(<MemoryRouter><CheongyeonGreetingPage /></MemoryRouter>);
    expect(screen.getByRole('img', { name: /이재욱 대표이사/ })).toBeVisible();
    for (const name of [/인사말$/, /대표 이력$/, /경영철학$/, /기술비전$/]) {
        expect(screen.getByRole('region', { name })).toBeVisible();
    }
    expect(screen.getByText(/청연 ERP에서/)).toBeVisible();
    expect(screen.getByRole('link', { name: '견적 문의하기' })).toHaveAttribute('href', '/estimate/request');
    expect(screen.queryByRole('tab')).toBeNull();
    expect(document.body).not.toHaveTextContent(/대표브랜드|대표이력서|대표소개서/);
    expect(screen.getByText('근로 기록·정산 및 협력사 운영')).toBeVisible();
});

it('경영철학을 펼치면 해당 설명과 현장 사진이 함께 바뀐다', () => {
    render(<MemoryRouter><CheongyeonGreetingPage /></MemoryRouter>);
    const earlier = screen.getByText(/^공사실적 · /).textContent;
    const button = screen.getByRole('button', { name: '사람과 안전' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/작업에 앞서 위험 요소/)).toBeVisible();
    expect(screen.getByText(/^공사실적 · /)).not.toHaveTextContent(earlier!);
    expect(screen.getByRole('button', { name: '투명한 운영' })).toHaveAttribute('aria-expanded', 'false');
});

it('경영철학 사진의 버튼과 방향키로 첫 항목과 마지막 항목을 순환한다', () => {
    render(<MemoryRouter><CheongyeonGreetingPage /></MemoryRouter>);
    const previous = screen.getByRole('button', { name: '이전 경영철학' });
    fireEvent.click(previous);
    expect(screen.getByRole('button', { name: '협력사와의 상생' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(previous, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: '투명한 운영' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: '다음 경영철학' }));
    expect(screen.getByRole('button', { name: '공기와 품질에 대한 책임' })).toHaveAttribute('aria-expanded', 'true');
});
