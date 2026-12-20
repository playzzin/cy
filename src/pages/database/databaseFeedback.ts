import { notice, ResultKind, ToastOptions } from '../../utils/toast';

/** The caller owns refresh/rollback. Don't report a failed refresh as a failed write. */
export async function saveInline(
    write: () => Promise<unknown>, message: string, kind: ResultKind = 'info', options?: ToastOptions
) {
    const pending = notice.begin('변경 내용을 저장하고 있습니다.', 450);
    try {
        await write();
        pending.finish(kind, message, options);
        return true;
    } catch (error) {
        console.error('Database edit failed', error);
        pending.finish('error', '변경 내용을 저장하지 못했습니다. 목록을 확인해 주세요.');
        return false;
    }
}

/** Called after confirmation. Keep failed rows selected for review, never repeat successful deletes. */
export async function deleteDatabaseRows(label: string, ids: string[], remove: (id: string) => Promise<void>) {
    const task = notice.begin(label + ' 삭제 중');
    let completed = 0;
    const outcomes = await Promise.allSettled(ids.map(async id => {
        try { await remove(id); }
        finally {
            completed += 1;
            task.update(label + ' 삭제 중 · ' + completed + ' / ' + ids.length + '건', 100 * completed / ids.length);
        }
    }));
    const failed = ids.filter((_, i) => outcomes[i].status === 'rejected');
    if (failed.length) {
        task.finish('error', label + ' 삭제 ' + (ids.length - failed.length) + '건 · 실패 ' + failed.length + '건\n실패한 항목만 선택해 두었습니다.');
    } else {
        task.finish('warning', label + ' ' + ids.length + '건을 삭제했습니다.');
    }
    return failed;
}
