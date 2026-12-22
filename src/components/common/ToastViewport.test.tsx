import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { defaultToastSettings, getToastSettings } from '../../types/toastSettings';
import { notice, toastStore } from '../../utils/toast';
import { toast } from '../../utils/swal';
import { deleteDatabaseRows, saveInline } from '../../pages/database/databaseFeedback';
import ToastViewport from './ToastViewport';

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => {
    act(() => toastStore.reset());
    jest.useRealTimers();
    jest.restoreAllMocks();
});

it('기본 위치·시간과 알림 종류를 구분하고 오류는 직접 닫을 때까지 유지한다', () => {
    render(<ToastViewport />);
    act(() => {
        toast.saved('현장');
        toast.updated('작업자');
        toast.deleted('팀', 3);
        toast.error('저장 실패');
    });
    const stack = screen.getByRole('region', { name: '작업 알림' });
    expect(stack).toHaveAttribute('data-desktop', 'bottom-right');
    expect(stack).toHaveAttribute('data-mobile', 'top-center');
    expect(toastStore.get().map(m => m.kind)).toEqual(['error', 'warning', 'info', 'success']);
    act(() => { jest.advanceTimersByTime(2000); });
    expect(toastStore.get().map(m => m.kind)).toEqual(['error', 'warning']);
    act(() => { jest.advanceTimersByTime(30000); });
    expect(screen.getByRole('alert')).toHaveTextContent('저장 실패');
    fireEvent.click(screen.getByRole('button', { name: '알림 닫기' }));
    expect(screen.queryByRole('region')).toBeNull();
});

it('연속 저장은 하나로 묶고 사용자가 읽는 동안 타이머를 멈춘다', async () => {
    render(<ToastViewport />);
    await act(async () => {
        await saveInline(async () => undefined, '저장됨');
        await saveInline(async () => undefined, '저장됨');
    });
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('×2');
    act(() => { jest.advanceTimersByTime(1000); });
    const close = screen.getByRole('button', { name: '알림 닫기' });
    fireEvent.focus(close);
    act(() => { jest.advanceTimersByTime(5000); });
    expect(close).toBeVisible();
    fireEvent.blur(close);
    act(() => { jest.advanceTimersByTime(1000); });
    expect(screen.queryByRole('status')).toBeNull();
});

it('진행 알림을 최종 결과로 교체하고 결과 보기는 한 번만 실행한다', () => {
    render(<ToastViewport />);
    const run = jest.fn();
    act(() => {
        const upload = notice.begin('등록 중');
        upload.update('등록 중 2 / 3건', 67);
        jest.advanceTimersByTime(40000);
        expect(toastStore.get()[0]).toMatchObject({ progress: 67, kind: 'progress' });
        upload.finish('error', '성공 2건 · 실패 1건', { action: { label: '결과 보기', run } });
        upload.finish('success', '잘못된 완료');
    });
    expect(screen.getByRole('alert')).toHaveTextContent('성공 2건 · 실패 1건');
    expect(screen.queryByText('잘못된 완료')).toBeNull();
    fireEvent.click(screen.getByText('결과 보기'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(toastStore.get()).toHaveLength(0);
});

it('실패한 행만 남기고 오류 원문이나 개별 대상 정보를 노출하지 않는다', async () => {
    const bad = await deleteDatabaseRows('회사', ['a', 'b', 'c'], async id => {
        if (id === 'b') throw new Error('private');
    });
    expect(bad).toEqual(['b']);
    expect(toastStore.get()).toHaveLength(1);
    expect(toastStore.get()[0].text).toContain('삭제 2건 · 실패 1건');
    expect(toastStore.get()[0].text).not.toContain('private');
});

it('설정이 없거나 유효하지 않아도 기본값을 쓰고 설정된 위치·색·시간은 실제 알림에 적용한다', () => {
    expect(getToastSettings(null)).toEqual(defaultToastSettings);
    const settings = getToastSettings({ mobile: 'bad', desktop: 'top-left', info: { seconds: 5, color: '#abc123', sound: 'remote' } });
    expect(settings.info.sound).toBe('none');
    expect(settings.mobile).toBe('top-center');
    toastStore.configure(settings);
    render(<ToastViewport />);
    act(() => { toast.info('저장했습니다.'); });
    expect(screen.getByRole('region')).toHaveAttribute('data-desktop', 'top-left');
    expect(toastStore.preferences().info.color).toBe('#abc123');
    act(() => { jest.advanceTimersByTime(4999); });
    expect(screen.getByRole('status')).toBeVisible();
    act(() => { jest.advanceTimersByTime(1); });
    expect(screen.queryByRole('status')).toBeNull();
});

it('지연 중 진행률도 반영하고 세션이 바뀌면 이전 요청은 새 화면에 표시하지 않는다', () => {
    render(<ToastViewport />);
    const job = notice.begin('시작', 350);
    act(() => { job.update('파일 업로드 중 · 2 / 3건', 66.67); jest.advanceTimersByTime(349); });
    expect(screen.queryByRole('status')).toBeNull();
    act(() => { jest.advanceTimersByTime(1); });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '67');
    expect(screen.getByRole('status')).toHaveTextContent('파일 업로드 중 · 2 / 3건');
    expect(screen.getByRole('status').textContent).toContain('2\u00a0/\u00a03건');
    act(() => { toastStore.reset(); job.finish('success', '다른 계정'); });
    expect(screen.queryByRole('region')).toBeNull();
});

it('빠른 작업은 진행 알림을 생략하고 최종 상태만 표시한다', () => {
    render(<ToastViewport />);
    act(() => {
        const job = notice.begin('등록 준비 중', 300);
        job.update('처리 중', 10);
        job.finish('success', '등록 완료');
        jest.advanceTimersByTime(301);
    });
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('등록 완료');
    expect(screen.queryByRole('progressbar')).toBeNull();
});
