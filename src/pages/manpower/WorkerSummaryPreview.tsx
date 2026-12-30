import React, { useLayoutEffect, useRef, useState } from 'react';
import { saveAs } from 'file-saver';
import { canShareImageFile, copyImageFile, shareImageFile } from '../../utils/imageFileDelivery';

type Props = { file: File; count: number; close: () => void };

const secondaryAction = 'min-h-[44px] rounded-lg border border-slate-400 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-blue-700';

export default function WorkerSummaryPreview({ file, count, close }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const image = useRef<HTMLImageElement>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [zoom, setZoom] = useState(false);
    const canShare = canShareImageFile(file);
    useLayoutEffect(() => {
        const element = dialog.current!;
        const url = URL.createObjectURL(file);
        image.current!.src = url;
        element.showModal();
        return () => { element.close(); URL.revokeObjectURL(url); };
    }, [file]);

    const deliver = async (copy: boolean) => {
        setError('');
        setBusy(true);
        try {
            if (copy) await copyImageFile(file);
            else await shareImageFile(file);
            close();
        } catch (failure) {
            if ((failure as DOMException)?.name !== 'AbortError') {
                setError(copy ? '복사하지 못했습니다. PNG 저장을 이용해 주세요.' : '공유창을 열지 못했습니다. 복사 또는 PNG 저장을 이용해 주세요.');
            }
        } finally {
            setBusy(false);
        }
    };

    return <dialog ref={dialog} aria-label="작업자 요약 공유 미리보기" onCancel={close}
        style={{ colorScheme: 'light' }}
        className="m-auto w-[94vw] max-w-3xl rounded-2xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 print:hidden">
        <div className="flex max-h-[90dvh] flex-col">
            <div className="flex items-center justify-between px-4 py-2">
                <strong className="text-base text-slate-900">작업자 요약 · {count}명</strong>
                <button type="button" className={secondaryAction} onClick={close}>닫기</button>
            </div>
            <p className="bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950">
                개인정보가 포함됩니다. 받는 사람을 확인해 주세요.
                <span className="mt-1 block text-xs">명단을 누르면 {zoom ? '원래 크기로 돌아갑니다.' : '확대됩니다.'}</span>
            </p>
            <div className="min-h-0 overflow-auto bg-slate-100 p-3">
                <button type="button" aria-label={zoom ? '명단 축소' : '명단 확대'} onClick={() => setZoom(value => !value)}
                    className="block bg-white" style={{ width: zoom ? 1080 : '100%' }}>
                    <img ref={image} alt="전달할 작업자 요약 이미지" className="w-full" />
                </button>
            </div>
            {error && <p role="alert" className="px-4 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2 p-3 text-sm font-bold">
                <button type="button" className={secondaryAction} disabled={busy} onClick={() => saveAs(file, file.name)}>PNG 저장</button>
                <button type="button" className={secondaryAction} disabled={busy} onClick={() => void deliver(true)}>이미지 복사</button>
                {canShare && <button type="button" className="min-h-[44px] rounded-lg bg-blue-700 px-4 text-white" disabled={busy} onClick={() => void deliver(false)}>공유창 열기</button>}
            </div>
        </div>
    </dialog>;
}
