import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, PanelTop, Plus, X } from 'lucide-react';
import { availableCompanyPages, type CompanyPage } from '../../../constants/publicCompanyPages';
import { publishCompanyNavigation, readCompanyNavigation, serializeNavigation } from '../../../services/companyNavigation';

const ContentEditor=React.lazy(()=>import('../../cheongyeon/showcase/Editor'));

export default function CompanyNavigationEditor() {
    const [editing,edit]=useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    const [pages, setPages] = useState<CompanyPage[]>([]);
    const [initial, setInitial] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState(false);
    const read = useRef<AbortController>();
    useEffect(() => () => read.current?.abort(), []);
    const open = async () => {
        const current = new AbortController();
        read.current = current;
        setInitial('');
        setPages([]);
        setError('');
        setSaved(false);
        dialog.current?.showModal();
        try {
            const items = await readCompanyNavigation(current.signal);
            if (current.signal.aborted) return;
            setInitial(serializeNavigation(items));
            setPages(items);
        } catch {
            if (!current.signal.aborted) setError('메뉴를 불러오지 못했습니다. 닫고 다시 시도하세요.');
        }
    };
    const save = async () => {
        setBusy(true);
        setError('');
        try {
            await publishCompanyNavigation(pages, initial);
            setInitial(serializeNavigation(pages));
            setSaved(true);
        } catch (e) {
            setError(e instanceof Error && e.message.startsWith('다른 관리자') ? e.message : '등록하지 못했습니다. 관리자 권한과 연결 상태를 확인하세요.');
        } finally { setBusy(false); }
    };
    const move = (index: number, step: number) => {
        const next = [...pages];
        [next[index], next[index+step]] = [next[index+step], next[index]];
        setPages(next);
    };
    const dirty = initial !== serializeNavigation(pages);
    return <>
        <button type="button" onClick={open} className="inline-flex items-center gap-2 rounded-lg bg-teal-800 px-3 py-2 text-sm font-bold text-white hover:bg-teal-700">
            <PanelTop size={17} />회사소개 상단 메뉴
        </button>
        <dialog ref={dialog} aria-labelledby="cy-nav-editor" className="m-auto max-h-[90dvh] w-[min(94vw,540px)] overflow-auto rounded-2xl bg-slate-900 p-5 text-white backdrop:bg-slate-950/75"
            onClose={() => read.current?.abort()} onCancel={event => { if (busy) event.preventDefault(); }}>
            <div className="flex items-center justify-between">
                <h2 id="cy-nav-editor" className="text-xl font-bold">회사소개 상단 메뉴</h2>
                <button type="button" disabled={busy} onClick={() => dialog.current?.close()} aria-label="상단 메뉴 설정 닫기" className="p-3"><X /></button>
            </div>
            <p className="mb-4 text-sm leading-6 text-slate-300">등록하면 로그인 전과 청연 사이트 모드에 같은 순서로 표시됩니다. 메뉴에서 빼도 페이지 주소는 유지됩니다.</p>
            <button type="button" onClick={()=>edit(true)} className="rounded-lg bg-teal-800 px-3 py-2 mb-3">회사소개 콘텐츠 관리</button>
            {editing && <React.Suspense fallback={<p>편집기 준비 중</p>}><ContentEditor close={()=>edit(false)}/></React.Suspense>}
            {!initial && !error && <p role="status">메뉴 불러오는 중</p>}
            {initial && <fieldset disabled={busy}>
                <ol>
                    {pages.map(({ path, label }, index) => <li key={path} className="flex min-h-12 items-center gap-2 border-b border-slate-700">
                        <span className="text-slate-400">{index+1}</span><strong className="mr-auto">{label}</strong>
                        {index === 0 ? <span className="text-xs text-slate-400">첫 화면 고정</span> : <>
                            <button type="button" aria-label={label+' 위로'} disabled={index===1} onClick={() => move(index,-1)} className="p-2 disabled:opacity-25"><ArrowUp size={18} /></button>
                            <button type="button" aria-label={label+' 아래로'} disabled={index===pages.length-1} onClick={() => move(index,1)} className="p-2 disabled:opacity-25"><ArrowDown size={18} /></button>
                            <button type="button" aria-label={label+' 메뉴에서 빼기'} onClick={() => setPages(pages.filter(p => p.path !== path))} className="p-2 text-slate-300"><X size={18} /></button>
                        </>}
                    </li>)}
                </ol>
                {availableCompanyPages.filter(p => !pages.some(item => item.path === p.path)).map(item =>
                    <button key={item.path} type="button" className="mr-2 mt-3 inline-flex items-center gap-1 rounded border border-slate-600 p-2 text-sm"
                        onClick={() => setPages([...pages, item])}><Plus size={16} />{item.label} 추가</button>)}
                <button type="button" onClick={save} disabled={!dirty} className="mt-5 w-full rounded-xl bg-teal-700 p-3 font-bold disabled:opacity-50">
                    {busy ? '저장 중' : '상단 메뉴 등록'}
                </button>
                {saved && !dirty && <p role="status" className="mt-3 text-teal-300">상단 메뉴가 등록되었습니다.</p>}
            </fieldset>}
            {error && <p role="alert" className="mt-3 text-rose-300">{error}</p>}
        </dialog>
    </>;
}
