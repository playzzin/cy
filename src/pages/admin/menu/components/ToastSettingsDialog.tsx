import React, { useCallback, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { BellRing, Play, RotateCcw, X } from 'lucide-react';
import { ToastStack } from '../../../../components/common/ToastViewport';
import { defaultToastSettings, getToastSettings, ToastKind, toastKinds, toastLabels, toastPositions, ToastSettings, toastSounds } from '../../../../types/toastSettings';
import { playToastSound, ToastEntry } from '../../../../utils/toast';

const examples = {
    success: '작업자 정보를 저장했습니다.',
    info: '담당팀을 변경했습니다.',
    warning: '작업자 3명을 퇴사 처리했습니다.',
    error: '계좌를 저장하지 못했습니다. 다시 시도해 주세요.',
    progress: '계좌를 반영하고 있습니다. 6 / 10건'
};
const fieldClass = 'min-w-0 w-full h-10 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800 focus:border-indigo-500';

export default function ToastSettingsDialog({ value, onApply }: {
    value?: ToastSettings; onApply: (value: ToastSettings) => void;
}) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState(defaultToastSettings);
    const [preview, setPreview] = useState<ToastEntry[]>([]);
    const closePreview = useCallback(() => setPreview([]), []);
    const change = (kind: ToastKind, patch: Partial<ToastSettings[ToastKind]>) => {
        setDraft({ ...draft, [kind]: { ...draft[kind], ...patch } });
    };
    const showExample = (kind: ToastKind) => {
        const now = Date.now();
        playToastSound(draft[kind].sound);
        setPreview([{ kind, text: examples[kind], id: now, updated: now, count: 1, revision: 0,
            progress: kind === 'progress' ? 60 : undefined }]);
    };

    return <Dialog.Root open={open} onOpenChange={next => {
        if (next) setDraft(getToastSettings(value));
        closePreview();
        setOpen(next);
    }}>
        <Dialog.Trigger className="ml-2 mb-1 inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700">
            <BellRing size={14} />토스트 설정
        </Dialog.Trigger>
        <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-[10000] bg-slate-950/60" />
            <Dialog.Content className="fixed inset-0 z-[10001] m-auto flex h-fit max-h-[94dvh] w-[min(94vw,620px)] flex-col rounded-2xl bg-white text-slate-900 shadow-2xl">
                <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-5 py-4">
                    <div>
                        <Dialog.Title className="text-lg font-bold">공통 토스트 설정</Dialog.Title>
                        <Dialog.Description className="mt-1 text-sm text-slate-600">모든 직책에 적용됩니다. 미리보기는 내 화면에만 표시됩니다.</Dialog.Description>
                    </div>
                    <Dialog.Close aria-label="토스트 설정 닫기" className="rounded-lg p-2 hover:bg-slate-100"><X size={19} /></Dialog.Close>
                </div>
                <div className="min-h-0 overflow-y-auto px-4 py-4 sm:px-5">
                    <div className="grid grid-cols-2 gap-3">
                        {(['desktop', 'mobile'] as const).map(screen => <label key={screen} className="text-sm font-semibold">
                            {screen === 'desktop' ? 'PC 위치' : '모바일 위치'}
                            <select className={fieldClass + ' mt-1.5'} value={draft[screen]}
                                onChange={e => setDraft({ ...draft, [screen]: e.target.value })}>
                                {Object.entries(toastPositions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                            </select>
                        </label>)}
                    </div>
                    <div className="mt-5 hidden grid-cols-[1fr_50px_105px_105px_48px] items-center gap-3 rounded-lg bg-slate-50 py-2 text-center text-xs font-semibold text-slate-500 sm:grid">
                        <span className="pl-2 text-left">알림 종류</span><span>색상</span><span>표시 시간</span><span>효과음</span><span>예시</span>
                    </div>
                    {toastKinds.map(kind => {
                        const label = toastLabels[kind];
                        const style = draft[kind];
                        return <div key={kind} className="grid grid-cols-[42px_1fr_1fr_42px] items-center gap-2 border-b border-slate-100 py-2 sm:grid-cols-[1fr_50px_105px_105px_48px] sm:gap-3">
                            <span className="col-span-4 text-sm font-bold sm:col-span-1 sm:pl-2">{label}</span>
                            <input type="color" aria-label={label + ' 색상'} value={style.color} onChange={e => change(kind, { color: e.target.value })}
                                className="h-10 w-full cursor-pointer rounded-lg border border-slate-200 bg-white p-1" />
                            {kind === 'progress' ? <span className="text-center text-sm font-medium text-slate-600">완료까지</span> :
                                <select aria-label={label + ' 표시 시간'} className={fieldClass} value={style.seconds}
                                    onChange={e => change(kind, { seconds: Number(e.target.value) })}>
                                    <option value={0}>닫을 때까지</option>
                                    {Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>{i + 1}초</option>)}
                                </select>}
                            <select aria-label={label + ' 효과음'} className={fieldClass} value={style.sound}
                                onChange={e => change(kind, { sound: e.target.value as typeof style.sound })}>
                                {Object.entries(toastSounds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                            </select>
                            <button type="button" aria-label={label + ' 미리보기'} title="위치·색상·시간·효과음 미리보기"
                                className="grid h-10 place-items-center rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                                onClick={() => showExample(kind)}><Play size={16} /></button>
                        </div>;
                    })}
                    <p className="mt-3 text-xs leading-5 text-slate-600">▶ 버튼으로 현재 기기의 알림을 확인하세요. 브라우저가 소리 재생을 제한할 수 있습니다.</p>
                </div>
                <div className="flex items-center gap-2 border-t border-slate-200 p-4 text-sm font-semibold">
                    <button type="button" className="mr-auto flex items-center gap-1 text-slate-600" onClick={() => {
                        closePreview(); setDraft(defaultToastSettings);
                    }}><RotateCcw size={14} />기본값 복원</button>
                    <Dialog.Close className="rounded-lg px-3 py-2.5 text-slate-700 hover:bg-slate-100">취소</Dialog.Close>
                    <Dialog.Close className="rounded-lg bg-indigo-600 px-4 py-2.5 text-white hover:bg-indigo-700"
                        onClick={() => onApply(draft)}>설정 적용</Dialog.Close>
                </div>
                <ToastStack entries={preview} settings={draft} close={closePreview} />
            </Dialog.Content>
        </Dialog.Portal>
    </Dialog.Root>;
}
