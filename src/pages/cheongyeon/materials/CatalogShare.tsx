import React, { useState } from 'react';
import { Check, Link2 } from 'lucide-react';

export default function CatalogShare({ search }: { search: string }) {
    const [status, setStatus] = useState<'idle'|'copied'|'manual'>('idle');
    const url = new URL('/company/materials' + search, window.location.origin).href;
    async function copy() {
        try {
            await navigator.clipboard.writeText(url);
            setStatus('copied');
        } catch {
            setStatus('manual');
        }
    }
    return <>
        <button type="button" className="mc-copy" onClick={copy} aria-live="polite">
            {status === 'copied' ? <Check /> : <Link2 />}
            {status === 'copied' ? '링크 복사됨' : '규격 링크 복사'}
        </button>
        {status === 'manual' && <label className="mc-copy-manual">
            공개 링크를 직접 복사해 주세요
            <input aria-label="자재 공개 링크" readOnly value={url} onFocus={e=>e.target.select()} onClick={e=>e.currentTarget.select()} />
        </label>}
    </>;
}
