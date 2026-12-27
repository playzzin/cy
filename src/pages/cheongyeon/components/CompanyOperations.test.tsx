import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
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

it('현장 앱 기록과 웹 문서를 6초씩 차례로 보여주고 처음으로 돌아온다', () => {
    render(<CompanyOperations />);
    for (const [title, entry, result, recipient, action] of [
        ['사업계획서', '5일 × 6명', '30공수', '건설사', '착공 계획 제출'],
        ['견적의뢰서', '수직재 120개', '30일', '임대사', '임대 견적 의뢰'],
        ['거래명세서', '수직재 120개', '1,200,000원', '임대사', '입고 내역 회신'],
        ['작업일보', '1팀 6명', '6공수', '건설사', '작업 실적 보고'],
        ['노임청구서', '6명 × 5일', '6,000,000원', '건설사', '노무비 청구'],
        ['세금계산서', '공사 1건', '6,600,000원', '건설사', '세금계산서 전달'],
        ['임대료정산서', '수직재 120개', '1,320,000원', '임대사', '임대료 지급'],
        ['급여명세서', '20공수', '3,840,000원', '근로자', '급여 지급'],
    ]) {
        expect(button(title)).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('group', { name: '현장 앱 기록' })).toHaveTextContent(entry);
        const office = screen.getByRole('group', { name: '본사 웹 통계와 정산' });
        expect(within(office).getByRole('img', { name: /누계/ })).toBeInTheDocument();
        expect(within(office).getByLabelText(result)).toHaveTextContent(result);
        expect(screen.getByRole('group', { name: '본사 웹 문서' })).toHaveTextContent(result);
        expect(screen.getByRole('group', { name: '서류 전달 결과' })).toHaveTextContent(title);
        expect(screen.getByRole('group', { name: '서류 전달 결과' })).toHaveTextContent(recipient + action);
        advance(6000);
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
    advance(3999);
    expect(button('사업계획서')).toHaveAttribute('aria-pressed', 'true');
    advance(1);
    expect(button('견적의뢰서')).toHaveAttribute('aria-pressed', 'true');
});

it('배차방, 3개 경로와 차량별 인원을 맞추고 도착 후 배차를 다시 시작한다', () => {
    render(<CompanyOperations />);
    const map = screen.getByRole('img', { name: /협력사에 요청한 5명/ });
    const list = screen.getByRole('list', { name: '차량별 탑승 인원' });
    expect(list).toHaveTextContent(/1호차.*A 현장 · 6명.*2호차.*B 현장 · 5명.*3호차.*C 현장 · 4명/);
    expect(screen.getByText('총 15명')).toBeInTheDocument();
    for (const [i, text] of ['필요합니다', '지원합니다', '배정했습니다', '출발했습니다', '전원 도착'].entries()) {
        expect(map).toHaveAttribute('data-stage', String(i));
        expect(screen.getAllByText(new RegExp(text)).some(node => node.tagName === 'P')).toBe(true);
        expect(screen.queryByText('출역 15명') !== null).toBe(i === 4);
        expect(map.getAttribute('aria-label')?.includes('2명과 3명이 합류')).toBe(i === 1);
        advance(3400);
    }
    expect(map).toHaveAttribute('data-stage', '0');
});

it('서류를 직접 고르면 선택한 예시만 멈추고 배차는 계속 재생한다', () => {
    render(<CompanyOperations />);
    advance(1500);
    fireEvent.click(button('급여명세서'));
    advance(1900);
    advance(3400);
    expect(button('급여명세서')).toHaveAttribute('aria-pressed', 'true');
    expect(button('배차 확정')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button('서류 자동화 재생'));
    advance(5999);
    expect(button('급여명세서')).toHaveAttribute('aria-pressed', 'true');
    advance(1);
    expect(button('사업계획서')).toHaveAttribute('aria-pressed', 'true');
});

it('동작 줄이기 설정에서는 시간 경과 없이 각 장면을 직접 선택할 수 있다', () => {
    (useReducedMotion as jest.Mock).mockReturnValue(true);
    render(<CompanyOperations />);
    expect(screen.queryByRole('button', { name: /일시정지|재생/ })).toBeNull();
    fireEvent.click(button('노임청구서'));
    fireEvent.click(button('출역 확인'));
    advance(8700);
    expect(screen.getByRole('group', { name: '본사 웹 문서' })).toHaveTextContent('6,000,000원');
    expect(button('출역 확인')).toHaveAttribute('aria-pressed', 'true');
});

it('선택한 서류를 다시 재생하고 원본에서 공수·단가·세금과 공제 내역을 계산한다', () => {
    render(<CompanyOperations />);
    const office = () => screen.getByRole('group', { name: '본사 웹 통계와 정산' });
    fireEvent.click(button('급여명세서'));
    const first = office();
    expect(screen.getByRole('group', { name: '현장 앱 기록' })).toHaveTextContent('월 출역표');
    expect(first).toHaveTextContent('20공수 × 200,000원');
    expect(first).toHaveTextContent('공제 − 160,000원');
    expect(first).toHaveTextContent('3,840,000원');
    fireEvent.click(button('급여명세서'));
    expect(office()).not.toBe(first);
    advance(12500);
    expect(button('급여명세서')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button('임대료정산서'));
    expect(office()).toHaveTextContent('120개 × 10,000원');
    expect(office()).toHaveTextContent('부가세 + 120,000원');
    expect(office()).toHaveTextContent('1,320,000원');
});
