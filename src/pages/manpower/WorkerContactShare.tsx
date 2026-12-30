import React, { useState } from 'react';
import { Copy, Send } from 'lucide-react';
import { toast } from '../../utils/swal';

type Props = { name?: string; idNumber?: string; contact?: string; address?: string };

// Only the confirmed profile fields. No bank details, identity photo or signature.
export default function WorkerContactShare({ name, idNumber, contact, address }: Props) {
    const [busy, setBusy] = useState(false);
    const deliver = async (copy: boolean) => {
        const text = [
            name && `이름 ${name}`, idNumber && `주민번호 ${idNumber}`,
            contact && `연락처 ${contact}`, address && `주소 ${address}`,
        ].filter(Boolean).join('\n');
        setBusy(true);
        try {
            if (copy) {
                await navigator.clipboard.writeText(text);
                toast.success('작업자정보를 복사했습니다. 붙여넣기 전에 받는 사람을 확인해 주세요.');
            } else {
                await navigator.share({ text });
            }
        } catch (error) {
            if ((error as DOMException)?.name !== 'AbortError') {
                toast.error(copy ? '작업자정보를 복사하지 못했습니다.' : '공유창을 열지 못했습니다. 복사를 이용해 주세요.');
            }
        } finally {
            setBusy(false);
        }
    };
    return <div className="mb-3 flex flex-wrap gap-2 print:hidden" data-html2canvas-ignore>
        <button className="tw-secondary-button" type="button" disabled={busy} onClick={() => void deliver(true)}>
            <Copy size={16} /> 작업자정보 복사
        </button>
        {typeof navigator.share === 'function' && <button className="tw-secondary-button" type="button" disabled={busy} onClick={() => void deliver(false)}>
            <Send size={16} /> 작업자정보 공유
        </button>}
    </div>;
}
