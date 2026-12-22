import { notice, toastStore } from '../../utils/toast';
import { withReportProgress } from './dailyReportProgress';

beforeEach(() => { jest.useFakeTimers(); toastStore.reset(); });
afterEach(() => { toastStore.reset(); jest.useRealTimers(); });

it('빠른 저장이나 취소 이후에 진행 알림이 뒤늦게 나타나지 않는다', async () => {
    await expect(withReportProgress('일보 저장 중', async () => false)).resolves.toBe(false);
    jest.advanceTimersByTime(500);
    expect(toastStore.get()).toHaveLength(0);
});

it('저장 결과를 그대로 돌려주고 진행 알림만 닫는다', async () => {
    notice.warning('다른 작업 알림');
    const submit = jest.fn(async () => {
        jest.advanceTimersByTime(300);
        expect(toastStore.get()[0]).toMatchObject({ kind: 'progress', text: '일보 저장 중' });
        return { saved: 2 };
    });
    await expect(withReportProgress('일보 저장 중', submit)).resolves.toEqual({ saved: 2 });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(toastStore.get().map(item => item.text)).toEqual(['다른 작업 알림']);
});

it('삭제 충돌 시 진행 알림을 닫고 원래 오류를 전달하며 재전송하지 않는다', async () => {
    const conflict = new Error('다른 화면에서 일보가 변경됐습니다.');
    const submit = jest.fn(async () => {
        jest.advanceTimersByTime(301);
        expect(toastStore.get()).toHaveLength(1);
        throw conflict;
    });
    await expect(withReportProgress('선택한 일보 삭제 중', submit)).rejects.toBe(conflict);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(toastStore.get()).toHaveLength(0);
});
