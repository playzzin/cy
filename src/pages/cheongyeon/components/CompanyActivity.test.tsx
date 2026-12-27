import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { initializeApp } from 'firebase/app';
import { doc, getFirestore, onSnapshot } from 'firebase/firestore';
import { koreaToday, periodDays, readReport, useCompanyActivity } from '../companyActivity';
import CompanyActivity from './CompanyActivity';

let mockStaging = false;
jest.mock('../../../config/deploymentEnvironment', () => ({ get isStaging() { return mockStaging; } }));
jest.mock('firebase/app', () => ({ initializeApp: jest.fn() }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getFirestore: jest.fn(), onSnapshot: jest.fn() }));
jest.mock('../../../config/firebase', () => ({ db: {} }));

const row = { date: '2026-01-01', workers: 33, sites: 6, teams: 4, reports: 7, manDays: 33.5 };
const now = Date.parse('2026-01-02T00:30:00Z');
const data = { version: 1, through: '2026-01-02', updatedAt: { toMillis: () => now },
    days: [{ ...row, date: '2025-12-31' }, row] };
const report = readReport(data)!;
const feed = { today: data.through, state: 'current' as const, report, retry: jest.fn(), showPublicSource: false };

it('한국 날짜로 구분하고 잘못된 집계를 차단하며 원본 정보가 화면에 남지 않는다', () => {
    expect(koreaToday(Date.parse('2025-12-31T15:00:00Z'))).toBe('2026-01-01');
    expect(periodDays(report, 7)[0].date).toBe('2025-12-27');
    for (const days of [[row, row], [{ ...row, workers: -1 }], [{ ...row, date: '2026-02-30' }], [{ ...row, date: '2026-01-03' }]]) {
        expect(readReport({ ...data, days })).toBeUndefined();
    }
    expect(readReport({ ...data, days: [{ ...row, teamName: '실제팀', amount: 10000 }] })?.days).toEqual([row]);
});

it('기록이 없는 날과 실제 출역일, 올해 공수, 기간 합계와 일별 선택을 구분한다', () => {
    render(<CompanyActivity feed={feed} />);
    expect(screen.getByRole('status')).toHaveTextContent('실시간 연결');
    expect(screen.getByText('2026.01.02 09:30 갱신 · 한국 시간')).toBeVisible();
    expect(screen.getByRole('img', { name: '14일 중 2일 출역 확인' })).toBeVisible();
    expect(screen.getByText('67공수')).toBeVisible();
    expect(screen.getByRole('button', { name: '1월 33.5공수' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '7일' }));
    expect(screen.getByRole('img', { name: '7일 중 2일 출역 확인' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '공수' }));
    const slider = screen.getByRole('slider', { name: '공수 날짜 선택' });
    fireEvent.change(slider, { target: { value: 6 } });
    expect(slider).toHaveAttribute('aria-valuetext', '2026.01.02 출역 기록 없음');
    fireEvent.click(screen.getByText('집계 기준과 일별 수치 보기'));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
});

function Connected() {
    return <CompanyActivity feed={useCompanyActivity()} />;
}

it('단일 집계 문서만 구독하고 캐시, 새 데이터, 실패, 재연결 및 구독 해제를 구분한다', async () => {
    const unsubscribe = jest.fn();
    (onSnapshot as jest.Mock).mockReturnValue(unsubscribe);
    const { unmount } = render(<Connected />);
    expect(screen.getByRole('status')).toHaveTextContent('집계 확인 중');
    expect(screen.queryByRole('slider')).toBeNull();
    await waitFor(() => expect(onSnapshot).toHaveBeenCalledTimes(1));
    expect(doc).toHaveBeenCalledWith({}, 'company_activity_public', 'summary');
    expect(initializeApp).not.toHaveBeenCalled();
    const [, , update, fail] = (onSnapshot as jest.Mock).mock.calls[0];
    act(() => update({ data: () => data, metadata: { fromCache: true } }));
    expect(screen.getByRole('status')).toHaveTextContent('연결 대기');
    act(() => update({ data: () => ({ ...data, days: [{ ...row, workers: 89 }] }), metadata: {} }));
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '2026.01.01 89명');
    expect(screen.getByRole('status')).toHaveTextContent('이전 집계');
    act(() => fail());
    expect(screen.getByRole('status')).toHaveTextContent('갱신 실패');
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '2026.01.01 89명');
    fireEvent.click(screen.getByRole('button', { name: '다시 확인' }));
    await waitFor(() => expect(onSnapshot).toHaveBeenCalledTimes(2));
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
});

describe('검증 서버의 공개 통계', () => {
    const previous = process.env.REACT_APP_USE_EMULATORS;

    beforeEach(() => {
        mockStaging = true;
        process.env.REACT_APP_USE_EMULATORS = 'false';
        jest.clearAllMocks();
    });
    afterEach(() => {
        mockStaging = false;
        if (previous === undefined) delete process.env.REACT_APP_USE_EMULATORS;
        else process.env.REACT_APP_USE_EMULATORS = previous;
    });

    it('별도 앱으로 공식 사이트의 집계 한 건만 구독하고 변경과 해제를 반영한다', async () => {
        const app = { name: 'cy-public-company-activity' };
        const store = { app };
        const summary = { path: 'company_activity_public/summary' };
        const unsubscribe = jest.fn();
        (initializeApp as jest.Mock).mockReturnValue(app);
        (getFirestore as jest.Mock).mockReturnValue(store);
        (doc as jest.Mock).mockReturnValue(summary);
        (onSnapshot as jest.Mock).mockReturnValue(unsubscribe);
        const { unmount } = render(<Connected />);
        await waitFor(() => expect(onSnapshot).toHaveBeenCalledTimes(1));
        expect(initializeApp).toHaveBeenCalledWith({ projectId: 'cyee-9c1e4' }, app.name);
        expect(getFirestore).toHaveBeenCalledWith(app);
        expect(doc).toHaveBeenCalledTimes(1);
        expect(doc).toHaveBeenCalledWith(store, 'company_activity_public', 'summary');
        const [ref, options, update] = (onSnapshot as jest.Mock).mock.calls[0];
        expect(ref).toBe(summary);
        expect(options).toEqual({ includeMetadataChanges: true });
        expect(screen.getByText(/운영 사이트 공개 집계/)).toBeVisible();
        act(() => update({ data: () => data, metadata: {} }));
        expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '2026.01.01 33명');
        act(() => update({ data: () => ({ ...data, days: [{ ...row, workers: 34 }] }), metadata: {} }));
        expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '2026.01.01 34명');
        unmount();
        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });

    it('에뮬레이터에서는 운영 서버에 연결하지 않는다', async () => {
        process.env.REACT_APP_USE_EMULATORS = 'true';
        render(<Connected />);
        await waitFor(() => expect(onSnapshot).toHaveBeenCalledTimes(1));
        expect(initializeApp).not.toHaveBeenCalled();
        expect(getFirestore).not.toHaveBeenCalled();
        expect(doc).toHaveBeenCalledWith({}, 'company_activity_public', 'summary');
        expect(screen.queryByText(/운영 사이트 공개 집계/)).toBeNull();
    });
});

it('빈 집계에 숫자를 생성하지 않는다', () => {
    render(<CompanyActivity feed={{ ...feed, report: { ...report, days: [] } }} />);
    expect(screen.getByText(/현재 집계 범위에 출역이 확인된 일보가 없습니다/)).toBeVisible();
    expect(screen.queryByRole('slider')).toBeNull();
});

describe('운영 통계의 자동재생', () => {
    const originalMedia = window.matchMedia;
    const originalObserver = window.IntersectionObserver;
    let reduced = false;
    const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
    const button = (name: string) => screen.getByRole('button', { name });
    const annual = {
        ...feed, today: '2026-05-08',
        report: {
            ...report, through: '2026-05-08', days: [
                row, { ...row, date: '2026-03-05', manDays: 13.25 },
                { ...row, date: '2026-05-07', manDays: 5.5 },
            ],
        },
    };

    beforeEach(() => {
        jest.useFakeTimers('modern');
        reduced = false;
        window.matchMedia = jest.fn(() => ({
            matches: reduced, addEventListener: jest.fn(), removeEventListener: jest.fn(),
        })) as unknown as typeof window.matchMedia;
        window.IntersectionObserver = class {
            constructor(private notify: IntersectionObserverCallback) {}
            observe() {
                this.notify([{ isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry],
                    this as unknown as IntersectionObserver);
            }
            disconnect() {}
        } as unknown as typeof IntersectionObserver;
    });
    afterEach(() => {
        window.matchMedia = originalMedia;
        window.IntersectionObserver = originalObserver;
        jest.restoreAllMocks();
        jest.useRealTimers();
    });

    it('기간은 유지하고 네 지표를 순환하며 직접 선택 및 일시정지 후에는 재생을 기다린다', () => {
        render(<CompanyActivity feed={annual} />);
        fireEvent.click(button('30일'));
        for (const name of ['공수', '현장 수', '팀 수', '출역 인원']) {
            advance(5000);
            expect(button(name)).toHaveAttribute('aria-pressed', 'true');
            expect(button('30일')).toHaveAttribute('aria-pressed', 'true');
        }
        fireEvent.click(button('일별 추이 일시정지'));
        advance(6000);
        expect(button('출역 인원')).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(button('현장 수'));
        advance(6000);
        expect(button('현장 수')).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(button('일별 추이 자동재생'));
        advance(5000);
        expect(button('팀 수')).toHaveAttribute('aria-pressed', 'true');
        fireEvent.change(screen.getByRole('slider'), { target: { value: 29 } });
        advance(6000);
        expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '2026.05.08 출역 기록 없음');
        expect(button('일별 추이 자동재생')).toBeVisible();
    });

    it('기록이 있는 달만 순환하며 월 선택과 일별 추이는 서로 독립적이다', () => {
        render(<CompanyActivity feed={annual} />);
        expect(button('5월 5.5공수')).toHaveAttribute('aria-pressed', 'true');
        advance(3200);
        expect(button('1월 33.5공수')).toHaveAttribute('aria-pressed', 'true');
        advance(3200);
        expect(button('3월 13.25공수')).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(button('1월 33.5공수'));
        expect(button('공수')).toHaveAttribute('aria-pressed', 'true');
        advance(5000);
        expect(button('1월 33.5공수')).toHaveAttribute('aria-pressed', 'true');
        expect(button('월별 공수 자동재생')).toBeVisible();
        expect(button('현장 수')).toHaveAttribute('aria-pressed', 'true');
    });

    it('탭을 숨기면 순환을 멈추고 돌아왔을 때 다시 시작한다', () => {
        const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        render(<CompanyActivity feed={annual} />);
        advance(6700);
        expect(button('출역 인원')).toHaveAttribute('aria-pressed', 'true');
        expect(button('5월 5.5공수')).toHaveAttribute('aria-pressed', 'true');
        hidden.mockReturnValue(false);
        fireEvent(document, new Event('visibilitychange'));
        advance(5000);
        expect(button('공수')).toHaveAttribute('aria-pressed', 'true');
    });

    it('동작 줄이기는 자동 전환 없이 확정 수치를 바로 읽고 지표를 선택할 수 있다', () => {
        reduced = true;
        render(<CompanyActivity feed={annual} />);
        advance(12000);
        expect(screen.queryByRole('button', { name: /자동재생|일시정지/ })).toBeNull();
        expect(button('출역 인원')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('52.25')).toBeVisible();
        fireEvent.click(button('공수'));
        expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '2026.05.07 5.5공수');
    });
});
