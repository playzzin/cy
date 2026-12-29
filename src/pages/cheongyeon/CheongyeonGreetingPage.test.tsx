import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import userEvent from '@testing-library/user-event';
import { useReducedMotion } from 'framer-motion';
import { playGreeting } from './greetingInk';
import CheongyeonGreetingPage from './CheongyeonGreetingPage';

jest.mock('../../contexts/SiteModeContext', () => ({ useSiteMode: () => ({ isDarkMode: false }) }));
jest.mock('framer-motion', () => ({ useReducedMotion: jest.fn() }));
jest.mock('./greetingInk', () => ({ ...jest.requireActual('./greetingInk'), playGreeting: jest.fn() }));

beforeEach(()=>jest.mocked(useReducedMotion).mockReturnValue(true));

it('바로 읽기와 서명 재생·정지 뒤 키보드 초점을 유지한다',()=>{
    jest.mocked(useReducedMotion).mockReturnValue(false);
    jest.mocked(playGreeting).mockImplementationOnce((_letter,notify)=>{
        notify('writing');
        return {finish:()=>notify('done'),sign:()=>notify('signing'),toggle:()=>notify('sign-paused'),dispose:jest.fn()};
    });
    render(<MemoryRouter><CheongyeonGreetingPage /></MemoryRouter>);
    const button=(name:string)=>screen.getByRole('button',{name});
    userEvent.click(button('바로 읽기'));
    expect(button('다시 쓰기')).toHaveFocus();
    userEvent.click(button('서명 다시 쓰기'));
    expect(button('서명 일시정지')).toHaveFocus();
    userEvent.keyboard('{Enter}');
    expect(button('서명 계속 쓰기')).toHaveFocus();
});

it('동작 줄이기에서는 원문과 대표자명이 즉시 읽히며 재생 조작은 숨긴다', () => {
    render(<MemoryRouter><CheongyeonGreetingPage /></MemoryRouter>);
    const letter = screen.getByRole('region', { name: /01\s*인사말$/ });
    expect(within(letter).getByText(/청연이엔지에 보내주시는/)).toBeVisible();
    expect(within(letter).getByText(/사무실에서 세운 계획/)).toBeVisible();
    expect(within(letter).getByText(/현장에서는 자체팀과 협력사팀/)).toBeVisible();
    expect(within(letter).getByText(/마지막 마감까지 책임지겠습니다/)).toBeVisible();
    expect(within(letter).getByText('이재욱')).toBeVisible();
    expect(within(letter).queryByRole('button')).toBeNull();
    expect(within(letter).queryByRole('img')).toBeNull();
});

it('대표 소개는 인사말·경영철학·기술비전·브랜드를 차례로 보여주고 이력과 견적 문의는 제외한다', () => {
    render(<MemoryRouter><CheongyeonGreetingPage /></MemoryRouter>);
    expect(screen.getByRole('img', { name: /이재욱 대표이사/ })).toBeVisible();
    for (const name of [/01\s*인사말$/, /02\s*경영철학$/, /03\s*기술비전$/, /04\s*브랜드$/]) {
        expect(screen.getByRole('region', { name })).toBeVisible();
    }
    expect(screen.getByText(/청연 ERP에서/)).toBeVisible();
    expect(screen.queryByRole('link', { name: /견적 문의/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^(인사말|경영철학|기술비전|브랜드)$/ })).toHaveLength(4);
    expect(screen.queryByRole('tab')).toBeNull();
    expect(document.body).not.toHaveTextContent(/대표브랜드|대표\s*이력|대표소개서|견적\s*문의/);
    expect(screen.queryByText('근로 기록·정산 및 협력사 운영')).toBeNull();
});

it('경영철학을 펼치면 해당 설명과 현장 사진이 함께 바뀐다', () => {
    render(<MemoryRouter><CheongyeonGreetingPage /></MemoryRouter>);
    const earlier = screen.getByText(/^시공실적 · /).textContent;
    const button = screen.getByRole('button', { name: '사람과 안전' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/작업에 앞서 위험 요소/)).toBeVisible();
    expect(screen.getByText(/^시공실적 · /)).not.toHaveTextContent(earlier!);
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

it('브랜드별 로고와 업종을 표시하고 시공사 목표와 협력사 규모를 구분한다', () => {
    render(<MemoryRouter><CheongyeonGreetingPage /></MemoryRouter>);
    const stories = [
        ['청연ENG', '시공사', '12개 팀, 100여 명', '200명 규모로 성장해 전국 1위 시공사가 되는 것을 목표'],
        ['다원가설', '임대사', '가설자재', '자재를 임대'],
        ['전국시스템', '협력사', '안산에서 전국 100여 팀', '지역별 시공팀'],
        ['전국시스템인력', '직업소개소', '시스템 시공 전문 근로자', '출역 가능한 일정'],
        ['그뚠엔터', '소프트웨어', 'ERP를 개발', '전사적 사무관리 플랫폼 청연 ERP'],
    ];
    for (const [name, role, lead, detail] of stories) {
        const button = screen.getByRole('button', { name: name + ' ' + role });
        expect(within(button).getByAltText('')).toHaveAttribute('src');
        fireEvent.click(button);
        expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('heading', { name })).toBeVisible();
        expect(screen.getByText(new RegExp(lead))).toBeVisible();
        expect(screen.getByText(new RegExp(detail))).toBeVisible();
    }
});

it('브랜드는 방향키와 가로 스와이프로 순환하고 세로 스크롤에는 바뀌지 않는다', () => {
    render(<MemoryRouter><CheongyeonGreetingPage /></MemoryRouter>);
    const previous = screen.getByRole('button', { name: '이전 브랜드' });
    fireEvent.click(previous);
    expect(screen.getByRole('heading', { name: '그뚠엔터' })).toBeVisible();
    fireEvent.keyDown(previous, { key: 'ArrowRight' });
    const first = screen.getByRole('heading', { name: '청연ENG' });
    fireEvent.touchStart(first, { touches: [{ clientX: 200, clientY: 5 }] });
    fireEvent.touchEnd(first, { changedTouches: [{ clientX: 125, clientY: 190 }] });
    expect(first).toBeVisible();
    fireEvent.touchStart(first, { touches: [{ clientX: 200, clientY: 5 }] });
    fireEvent.touchEnd(first, { changedTouches: [{ clientX: 125, clientY: 10 }] });
    expect(screen.getByRole('heading', { name: '다원가설' })).toBeVisible();
});
