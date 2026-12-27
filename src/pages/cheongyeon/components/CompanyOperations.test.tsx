import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { useInView, useReducedMotion } from 'framer-motion';
import CompanyOperations from './CompanyOperations';

jest.mock('framer-motion', () => ({ useInView: jest.fn(), useReducedMotion: jest.fn() }));

const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
    jest.useFakeTimers('modern');
    (useInView as jest.Mock).mockReturnValue(true);
    (useReducedMotion as jest.Mock).mockReturnValue(false);
});

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
});

it('현장 앱 기록과 웹 문서를 5초씩 차례로 보여주고 처음으로 돌아온다', () => {
    render(<CompanyOperations />);
    for (const [title, entry, result] of [
        ['사업계획서', '5일 × 6명', '30공수'],
        ['거래명세서', '수직재 120개', '1,200,000원'],
        ['급여명세서', '20공수', '3,840,000원'],
        ['세금계산서', '자재 납품 1건', '1,320,000원'],
        ['노임청구서', '6명 × 5일', '6,000,000원'],
    ]) {
        expect(button(title)).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('group', { name: '현장 앱 기록' })).toHaveTextContent(entry);
        expect(screen.getByRole('group', { name: '본사 웹 문서' })).toHaveTextContent(result);
        advance(5000);
    }
    expect(button('사업계획서')).toHaveAttribute('aria-pressed', 'true');
});

it('일시정지, 화면 밖, 탭 전환 중에는 재생 시간을 소모하지 않는다', () => {
    const { rerender } = render(<CompanyOperations />);
    advance(2000);
    fireEvent.click(button('서류 자동화 일시정지'));
    advance(6000);
    (useInView as jest.Mock).mockReturnValue(false);
    rerender(<CompanyOperations />);
    fireEvent.click(button('서류 자동화 재생'));
    advance(6000);
    const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    fireEvent(document, new Event('visibilitychange'));
    (useInView as jest.Mock).mockReturnValue(true);
    rerender(<CompanyOperations />);
    advance(6000);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    advance(2999);
    expect(button('사업계획서')).toHaveAttribute('aria-pressed', 'true');
    advance(1);
    expect(button('거래명세서')).toHaveAttribute('aria-pressed', 'true');
});

it('배차방, 3개 경로와 차량별 인원을 맞추고 도착 후 배차를 다시 시작한다', () => {
    render(<CompanyOperations />);
    const map = screen.getByRole('img', { name: /배차지에서/ });
    const list = screen.getByRole('list', { name: '차량별 탑승 인원' });
    expect(list).toHaveTextContent(/1호차.*A 현장 · 6명.*2호차.*B 현장 · 5명.*3호차.*C 현장 · 4명/);
    expect(screen.getByText('총 15명')).toBeInTheDocument();
    for (const [i, text] of ['필요합니다', '배정했습니다', '출발했습니다', '전원 도착'].entries()) {
        expect(map).toHaveAttribute('data-stage', String(i));
        expect(screen.getByText(new RegExp(text))).toBeVisible();
        advance(3400);
    }
    expect(map).toHaveAttribute('data-stage', '0');
});

it('서류를 직접 고르면 선택한 예시만 멈추고 배차는 계속 재생한다', () => {
    render(<CompanyOperations />);
    advance(1500);
    fireEvent.click(button('급여명세서'));
    advance(5000);
    expect(button('급여명세서')).toHaveAttribute('aria-pressed', 'true');
    expect(button('배차 확정')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button('서류 자동화 재생'));
    advance(4999);
    expect(button('급여명세서')).toHaveAttribute('aria-pressed', 'true');
    advance(1);
    expect(button('세금계산서')).toHaveAttribute('aria-pressed', 'true');
});

it('동작 줄이기 설정에서는 시간 경과 없이 각 장면을 직접 선택할 수 있다', () => {
    (useReducedMotion as jest.Mock).mockReturnValue(true);
    render(<CompanyOperations />);
    expect(screen.queryByRole('button', { name: /일시정지|재생/ })).toBeNull();
    fireEvent.click(button('노임청구서'));
    fireEvent.click(button('도착 확인'));
    advance(8700);
    expect(screen.getByText('6,000,000원')).toBeInTheDocument();
    expect(button('도착 확인')).toHaveAttribute('aria-pressed', 'true');
});
