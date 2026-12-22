import Swal from 'sweetalert2';
import withReactContent from 'sweetalert2-react-content';
import { MESSAGES } from '../constants/messages';
import { getFriendlyErrorMessage, isDeadlineExceededError } from './firebaseError';

import { notice } from './toast';

const MySwal = withReactContent(Swal);

// -- Sound Effects --
const playSound = (soundName?: string) => {
    if (!soundName || soundName === 'none') return;

    let audioSrc = '';
    switch (soundName) {
        case 'success': audioSrc = 'https://actions.google.com/sounds/v1/cartoon/cartoon_boing.ogg'; break;
        case 'error': audioSrc = 'https://actions.google.com/sounds/v1/alarms/beep_short.ogg'; break;
        case 'chime': audioSrc = 'https://actions.google.com/sounds/v1/cartoon/pop.ogg'; break;
        default: break;
    }

    if (audioSrc) {
        const audio = new Audio(audioSrc);
        audio.volume = 0.5;
        audio.play().catch(e => console.warn("Sound play failed", e));
    }
};

// Only confirmation dialogs use SweetAlert. A background notification must never close a dialog.
export const toast = {
    ...notice,
    delayed: (action = '처리') => notice.info(action + ' 요청은 전달됐지만 완료 응답 확인이 지연되고 있습니다. 잠시 후 목록을 다시 불러와 완료 여부를 확인해주세요.'),
    saved: (target: string, count = 1) => notice.success(MESSAGES.SUCCESS.SAVE(target, count).text),
    deleted: (target: string, count = 1) => notice.warning(MESSAGES.SUCCESS.DELETE(target, count).text),
    updated: (target: string) => notice.info(MESSAGES.SUCCESS.UPDATE(target).text),
    processed: (action: string) => notice.success(MESSAGES.SUCCESS.PROCESS(action).text)
};

// -- Existing Alert API (Blocking) --
export const showSuccessAlert = (title: string, text?: string) => {
    return MySwal.fire({
        icon: 'success',
        title: title,
        text: text,
        confirmButtonColor: '#1abc9c',
        confirmButtonText: '확인'
    });
};

export const showErrorAlert = (title: string, text?: string) => {
    return MySwal.fire({
        icon: 'error',
        title: title,
        text: text,
        confirmButtonColor: '#e74c3c',
        confirmButtonText: '확인'
    });
};

// -- Smart Confirm Helper --
const fireConfirm = (
    baseIcon: 'warning' | 'question' | 'error' | 'success',
    title: string,
    msg: any,
    confirmText: string,
    cancelText: string = '취소',
    confirmColor: string = '#3498db'
) => {
    const text = typeof msg === 'string' ? msg : msg.text;
    const style = typeof msg === 'string' ? undefined : msg.style;

    if (style?.sound) playSound(style.sound);

    return MySwal.fire({
        icon: baseIcon,
        title: title,
        text: text,
        background: style?.color ? style.color : undefined,
        color: style?.color ? '#fff' : undefined,
        showCancelButton: true,
        confirmButtonColor: confirmColor,
        cancelButtonColor: '#95a5a6',
        confirmButtonText: confirmText,
        cancelButtonText: cancelText
    });
};

// -- Smart Confirm API --
export const confirm = {
    save: (title: string = '저장 확인') => fireConfirm('question', title, MESSAGES.CONFIRM.SAVE(), '저장'),
    delete: (title: string = '삭제 확인') => fireConfirm('warning', title, MESSAGES.CONFIRM.DELETE(), '삭제', '취소', '#e74c3c'),
    action: (action: string) => fireConfirm('question', `${action} 확인`, MESSAGES.CONFIRM.ACTION(action), '확인'),
    batch: (target: string, count: number) => fireConfirm('question', '일괄 수정 확인', MESSAGES.CONFIRM.BATCH(target, count), '일괄 수정', '취소', '#e74c3c'),
    overwrite: (target: string) => fireConfirm('warning', '덮어쓰기 확인', MESSAGES.CONFIRM.OVERWRITE(target), '덮어쓰기', '건너뛰기', '#e74c3c')
};

export const showConfirmAlert = (title: string, text: string, confirmButtonText: string = '확인') => {
    return MySwal.fire({
        icon: 'warning',
        title: title,
        text: text,
        showCancelButton: true,
        confirmButtonColor: '#e74c3c',
        cancelButtonColor: '#95a5a6',
        confirmButtonText: confirmButtonText,
        cancelButtonText: '취소'
    });
};

export const showInfoAlert = (title: string, text?: string) => {
    return MySwal.fire({
        icon: 'info',
        title: title,
        text: text,
        confirmButtonColor: '#3498db',
        confirmButtonText: '확인'
    });
};

