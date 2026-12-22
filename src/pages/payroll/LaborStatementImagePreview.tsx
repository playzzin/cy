import React, { useEffect, useRef, useState } from 'react';
import { saveAs } from 'file-saver';
import type { StatementImageFormat } from './utils/laborStatementOutput';

export interface LaborPreview {
    format: StatementImageFormat;
    files: File[];
}

interface Props extends LaborPreview {
    onChangeFormat: (format: StatementImageFormat) => void;
    onClose: () => void;
    busy: boolean;
    message: string;
}

export default function LaborStatementImagePreview({ files, format, onChangeFormat, onClose, busy, message }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [index, setIndex] = useState(0);
    const [url, setUrl] = useState('');
    const [notice, setNotice] = useState('');
    const [zoom, setZoom] = useState(false);
    const file = files[index];
    const canShare = !!navigator.share && (!navigator.canShare || navigator.canShare({ files }));
    useEffect(() => {
        const element = dialog.current!;
        element.showModal();
        return () => element.close();
    }, []);
    useEffect(() => {
        const objectUrl = URL.createObjectURL(file);
        setUrl(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [file]);
    const send = async () => {
        // The PNGs are ready before this tap, preserving the user gesture required by Web Share.
        try {
            await navigator.share({ files });
            onClose();
        } catch (error) {
            if ((error as DOMException)?.name !== 'AbortError') setNotice('공유창을 열지 못했습니다. PNG를 저장해 파일로 보내세요.');
        }
    };
    return <dialog ref={dialog} className="labor-image-preview" aria-label="공유 이미지 미리보기" onCancel={onClose}>
        <header>
            <strong>공유 미리보기</strong>
            <button type="button" disabled={busy} onClick={onClose}>닫기</button>
        </header>
        <div className="labor-formats">
            {(['summary', 'table'] as const).map(option => <button key={option} type="button" disabled={busy}
                aria-pressed={format === option} onClick={() => { if (option !== format) onChangeFormat(option); }}>
                {option === 'summary' ? '간편 요약' : '전체 표'}
            </button>)}
        </div>
        <p className="px-4 pb-2 text-sm text-slate-700">{format === 'summary'
            ? '주민번호·연락처·주소·계좌는 제외됩니다.'
            : '주민번호 등 개인정보가 포함됩니다. 받는 사람을 확인하세요.'}</p>
        <div className="labor-image-scroll">
            <button type="button" aria-pressed={zoom} aria-label="이미지 확대" onClick={() => setZoom(value => !value)}>
                {url && <img alt={`${index + 1}번째 공유 이미지`} src={url} style={{ width: zoom ? 'auto' : '100%' }} />}
            </button>
        </div>
        {files.length > 1 && <nav aria-label="이미지 페이지">
            <button type="button" disabled={!index} onClick={() => setIndex(index - 1)}>이전</button>
            <span>{index + 1} / {files.length}장</span>
            <button type="button" disabled={index + 1 >= files.length} onClick={() => setIndex(index + 1)}>다음</button>
        </nav>}
        <p role="status" className="px-4 pt-2 text-sm text-slate-700">{busy ? '이미지를 준비 중입니다…' : notice || message ||
            (!canShare ? '이 브라우저에서는 PNG를 저장해 파일로 보내세요.' : '이미지를 누르면 확대됩니다.')}</p>
        <footer>
            <button type="button" disabled={busy} onClick={() => saveAs(file, file.name)}>현재 PNG 저장</button>
            {canShare && <button className="labor-primary" type="button" disabled={busy} onClick={() => void send()}>
                {files.length > 1 ? `${files.length}장 공유` : '공유하기'}
            </button>}
        </footer>
    </dialog>;
}
