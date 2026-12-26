import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import CheongyeonGreetingPage from './CheongyeonGreetingPage';

jest.mock('../../contexts/SiteModeContext', () => ({ useSiteMode: () => ({ isDarkMode: false }) }));
jest.mock('framer-motion', () => ({ useReducedMotion: () => true }));

it('대표 사진과 인사말, 실제 이력과 경영철학을 탭 없이 한 화면에 제공한다', () => {
    render(<CheongyeonGreetingPage />);
    expect(screen.getByRole('img', { name: /이재욱 대표이사/ })).toBeVisible();
    for (const name of [/인사말$/, /대표 이력$/, /경영철학$/]) {
        expect(screen.getByRole('region', { name })).toBeVisible();
    }
    expect(screen.queryByRole('tab')).toBeNull();
    expect(document.body).not.toHaveTextContent(/대표브랜드|대표이력서|대표소개서/);
    expect(screen.getByText('근로 기록·정산 및 협력사 운영')).toBeVisible();
});

it('경영철학을 펼치면 해당 설명과 현장 사진이 함께 바뀐다', () => {
    render(<CheongyeonGreetingPage />);
    const earlier = screen.getByText(/^공사실적 · /).textContent;
    const button = screen.getByRole('button', { name: '사람과 안전' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/작업에 앞서 위험 요소/)).toBeVisible();
    expect(screen.getByText(/^공사실적 · /)).not.toHaveTextContent(earlier!);
    expect(screen.getByRole('button', { name: '투명한 운영' })).toHaveAttribute('aria-expanded', 'false');
});
