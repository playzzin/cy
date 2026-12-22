import { notice } from '../../utils/toast';
import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { manpowerService, Worker } from '../../services/manpowerService';
import { BANK_PHOTO_ACCEPT, deleteWorkerDirectPayAccount, readWorkerBankPhoto, saveWorkerBankPhoto } from '../../services/workerBankPhotoService';
import { analyzeBankAccountPhoto, isCompleteBankAccount, normalizeBankAccountFields, snapshotBankAccountPhoto } from '../../services/bankAccountPhotoService';
import { getWorkerAccount, WorkerAccountPurpose, workerAccountLabel, workerAccountPatch, workerPhotoField } from '../../utils/workerAccount';
import { directPayAccountHolderError } from '../../utils/workerDirectPayAccount';
import { isForeignWorker } from '../../utils/workerForeignStatus';
import type { WorkerPhotoDraft } from '../../services/workerRegistrationSave';

interface Props {
    worker: Worker;
    purpose: WorkerAccountPurpose;
    onSaved: (updates: Partial<Worker>) => void;
    onClose: () => void;
    draft?: { photo?: WorkerPhotoDraft; basicPhoto?: WorkerPhotoDraft; onApply: (updates: Partial<Worker>, photo: WorkerPhotoDraft | undefined) => void };
}
const newPhotoId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

export default function WorkerAccountRegistrationModal({ worker, purpose, onSaved, onClose, draft }: Props) {
    const [fields, setFields] = useState(() => getWorkerAccount(worker, purpose));
    const [photo, setPhoto] = useState<{ file: File; id: string } | null>(() => draft?.photo || null);
    const [preview, setPreview] = useState('');
    const [busy, setBusy] = useState(false);
    const [analyzing, setAnalyzing] = useState(false);
    const [viewedPhoto, setViewedPhoto] = useState<File | null>(null);
    const analysisVersion = useRef(0);
    const [error, setError] = useState('');
    const [photoNotice, setNotice] = useState('');
    const [invalidPhoto, setInvalidPhoto] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [confirmPhotoDelete, setConfirmPhotoDelete] = useState(false);
    const [copiedPhotoRequired, setCopiedPhotoRequired] = useState(false);
    const running = useRef(false);
    // A photo retry must not write the already-saved account over a later edit elsewhere.
    const savedAccount = useRef<string | null>(null);
    const persistedWorker = useRef(worker);
    const photoField = workerPhotoField(purpose);
    const expectedPhotoId = useRef(worker[photoField] || '');
    const label = workerAccountLabel(purpose);
    const basic = getWorkerAccount(worker, 'default');
    const analysisFile = photo?.file ?? viewedPhoto;
    const holderError = purpose === 'directPay' ? directPayAccountHolderError(worker, fields.accountHolder) : '';
    const canDelete = Boolean((draft || purpose === 'directPay') &&
        (Object.values(getWorkerAccount(persistedWorker.current, purpose)).some(Boolean) || (draft && photo) || expectedPhotoId.current));

    useEffect(() => () => { analysisVersion.current += 1; }, []);

    const analyzePhoto = async (file: File) => {
        if (running.current) return;
        const requestVersion = ++analysisVersion.current;
        setAnalyzing(true); setError(''); setNotice('');
        try {
            const result = normalizeBankAccountFields(await analyzeBankAccountPhoto(file));
            if (requestVersion !== analysisVersion.current) return;
            // Replace the whole account so missing OCR fields cannot mix with an old account.
            setFields(result);
            setNotice(isCompleteBankAccount(result)
                ? 'Gemini가 계좌정보를 자동입력했습니다. 사진과 내용을 확인한 뒤 저장해 주세요.'
                : 'Gemini가 읽은 항목을 입력했습니다. 비어 있는 항목은 사진을 확인해 직접 입력해 주세요.');
        } catch (failure) {
            if (requestVersion !== analysisVersion.current) return;
            setError(`${failure instanceof Error ? failure.message : '사진 분석에 실패했습니다.'} 다시 분석하거나 계좌정보를 직접 입력해 주세요.`);
        } finally {
            if (requestVersion === analysisVersion.current) setAnalyzing(false);
        }
    };

    const selectPhoto = async (file: File) => {
        const requestVersion = ++analysisVersion.current;
        setAnalyzing(true); setNotice(''); setError('');
        try {
            const snapshot = await snapshotBankAccountPhoto(file);
            if (requestVersion !== analysisVersion.current) return;
            setPhoto({ file: snapshot, id: newPhotoId() }); setViewedPhoto(null);
            setFields(normalizeBankAccountFields({}));
            setInvalidPhoto(false);
            setCopiedPhotoRequired(false);
            await analyzePhoto(snapshot);
        } catch (failure) {
            if (requestVersion !== analysisVersion.current) return;
            setAnalyzing(false); setInvalidPhoto(true);
            setError(failure instanceof Error ? failure.message : '통장사본 파일을 읽을 수 없습니다. 파일을 다시 선택해 주세요.');
        }
    };

    useEffect(() => {
        if (!photo) { setPreview(''); return; }
        const url = URL.createObjectURL(photo.file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [photo]);

    const copyBasic = async () => {
        if (running.current) return;
        running.current = true; setBusy(true); setError('');
        try {
            // Fetch before changing the draft so a failed read cannot silently copy only half of it.
            const file = draft?.basicPhoto !== undefined ? draft.basicPhoto?.file || null
                : worker.bankPhotoId ? await readWorkerBankPhoto(worker.id!, `${worker.name}_기본계좌`) : null;
            if (worker.bankPhotoId && draft?.basicPhoto === undefined && !file) throw new Error('기본 계좌사진이 변경되었습니다. 새로고침 후 다시 시도해 주세요.');
            const copiedPhoto = file ? { file, id: newPhotoId() } : null;
            setFields(basic);
            setPhoto(copiedPhoto);
            setPreview('');
            setViewedPhoto(null);
            setInvalidPhoto(false);
            setCopiedPhotoRequired(!file && Boolean(expectedPhotoId.current));
            setNotice(file ? '기본 계좌정보와 사진을 가져왔습니다. 저장하면 직불용으로 별도 보관됩니다.'
                : expectedPhotoId.current ? '기본 계좌사진이 없습니다. 이전 직불용 사진과 섞이지 않도록 새 사진을 선택한 뒤 저장해 주세요.'
                : '기본 계좌정보를 가져왔습니다. 기본 계좌사진이 없어 직불용 사진은 아래에서 선택해 주세요.');
        } catch (failure) { setError(failure instanceof Error ? failure.message : '기본 계좌를 가져오지 못했습니다.'); }
        finally { running.current = false; setBusy(false); }
    };
    const viewPhoto = async () => {
        if (running.current) return;
        running.current = true; setBusy(true); setError('');
        try {
            const file = await readWorkerBankPhoto(worker.id!, `${worker.name}_${label}`, undefined, purpose);
            if (!file) throw new Error('등록된 사진이 없습니다.');
            // Viewing the original must not stage it for another upload.
            const url = URL.createObjectURL(file);
            viewedUrls.current.push(url); setPreview(url); setViewedPhoto(file);
        } catch (failure) { setError(failure instanceof Error ? failure.message : '사진을 불러오지 못했습니다.'); }
        finally { running.current = false; setBusy(false); }
    };
    const viewedUrls = useRef<string[]>([]);
    useEffect(() => { const urls = viewedUrls.current; return () => urls.forEach(url => URL.revokeObjectURL(url)); }, []);

    const save = async () => {
        if (running.current || analyzing || (!worker.id && !draft) || invalidPhoto || copiedPhotoRequired || holderError || !isCompleteBankAccount(fields)) return;
        if (draft) {
            draft.onApply(workerAccountPatch(normalizeBankAccountFields(fields), purpose), photo || draft.photo);
            onClose();
            return;
        }
        if (!worker.id) return;
        running.current = true; setBusy(true); setError('');
        const task = notice.begin('계좌 정보를 저장하고 있습니다.', 400);
        let accountSaved = savedAccount.current !== null;
        try {
            const updates = workerAccountPatch(normalizeBankAccountFields(fields), purpose);
            const serialized = JSON.stringify(updates);
            if (savedAccount.current !== serialized) {
                accountSaved = false;
                await manpowerService.updateWorker(worker.id, updates, 'silent');
                savedAccount.current = serialized;
                persistedWorker.current = { ...persistedWorker.current, ...updates };
                accountSaved = true;
                onSaved(updates);
            }
            if (photo) {
                const id = await saveWorkerBankPhoto(worker.id, photo.file, photo.id, expectedPhotoId.current, purpose);
                expectedPhotoId.current = id;
                persistedWorker.current = { ...persistedWorker.current, [photoField]: id };
                onSaved({ [photoField]: id });
            }
            task.finish('success', photo ? '계좌와 통장사진을 저장했습니다.' : '계좌를 저장했습니다.');
            onClose();
        } catch (failure) {
            task.finish('error', accountSaved ? '계좌는 저장했지만 통장사진을 저장하지 못했습니다.' : '계좌를 저장하지 못했습니다.');
            setError(`${accountSaved ? '계좌정보는 저장됐지만 사진은 저장하지 못했습니다. 다시 저장을 눌러 주세요. ' : ''}${failure instanceof Error ? failure.message : '저장하지 못했습니다.'}`);
        } finally { running.current = false; setBusy(false); }
    };
    const removeAccount = async () => {
        if (running.current || analyzing || (!worker.id && !draft) || !canDelete) return;
        if (draft) {
            draft.onApply({ ...workerAccountPatch({ bankName: '', accountNumber: '', accountHolder: '' }, purpose), [photoField]: '' }, null);
            onClose();
            return;
        }
        running.current = true; setBusy(true); setError('');
        try {
            const updates = await deleteWorkerDirectPayAccount(persistedWorker.current);
            onSaved(updates);
            notice.warning('직불용 계좌를 삭제했습니다.');
            onClose();
        } catch (failure) {
            notice.error('직불용 계좌를 삭제하지 못했습니다.');
            setError(failure instanceof Error ? failure.message : '직불용 계좌를 삭제하지 못했습니다. 다시 시도해 주세요.');
        } finally { running.current = false; setBusy(false); }
    };
    const close = () => {
        if (!running.current) { analysisVersion.current += 1; onClose(); }
    };

    return <Dialog.Root open onOpenChange={open => { if (!open) close(); }}><Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[101] max-h-[92dvh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
            onPointerDownOutside={event => event.preventDefault()} onEscapeKeyDown={event => { if (running.current) event.preventDefault(); }}>
            <Dialog.Title className="text-lg font-bold text-slate-900">{worker.name} · {label} 등록</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-slate-600">통장 사진을 선택하면 Gemini가 은행·계좌번호·예금주를 자동입력합니다. {draft ? '입력 적용 후 작업자 저장을 누르면 계좌와 사진이 함께 저장됩니다.' : '내용을 확인한 뒤 저장해 주세요.'}</Dialog.Description>
            {purpose === 'directPay' && <div className="my-4 rounded-xl border border-indigo-200 bg-indigo-50 p-3">
                <button type="button" disabled={busy || analyzing || !isCompleteBankAccount(basic)} onClick={() => void copyBasic()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">기본 계좌와 동일</button>
                <p className="mt-2 text-xs text-indigo-800">기본 계좌정보와 등록된 사진을 함께 복사합니다. 이후 변경은 각각 저장합니다.</p>
                <p className="mt-1 text-xs text-indigo-800">{isForeignWorker(worker)
                    ? '외국인 작업자는 이름과 예금주가 달라도 저장할 수 있습니다. 예금주는 입력해 주세요.'
                    : '내국인은 직불용 예금주가 작업자 이름과 같아야 저장할 수 있습니다. 외국인 여부는 작업자 등록·수정에서 확인해 주세요.'}</p>
                {!isCompleteBankAccount(basic) && <p className="mt-1 text-xs text-amber-800">기본 계좌의 은행·계좌번호·예금주를 먼저 입력해 주세요.</p>}
            </div>}
            <fieldset disabled={busy} className="mt-4 space-y-3">
                {(['bankName', 'accountNumber', 'accountHolder'] as const).map(key => <label key={key} className="block text-sm font-medium text-slate-700">
                    {{ bankName: '은행명', accountNumber: '계좌번호', accountHolder: '예금주' }[key]}
                    <input aria-label={`${label} ${{ bankName: '은행명', accountNumber: '계좌번호', accountHolder: '예금주' }[key]}`} value={fields[key]} disabled={analyzing} inputMode={key === 'accountNumber' ? 'numeric' : 'text'} autoComplete="off" maxLength={100}
                        onChange={event => setFields(previous => ({ ...previous, [key]: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                    {key === 'accountNumber' && fields.accountNumber.trim() && !normalizeBankAccountFields(fields).accountNumber && <span role="alert" className="mt-1 block text-xs text-red-700">계좌번호는 앞자리 0을 포함한 숫자 6~20자리로 입력해 주세요. 공백과 하이픈은 저장할 때 제거됩니다.</span>}
                    {key === 'accountHolder' && fields.accountHolder.trim() && holderError && <span role="alert" className="mt-1 block text-xs text-red-700">{holderError}</span>}
                </label>)}
                <div className="rounded-xl border border-slate-200 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2"><span className="text-sm font-semibold">{label} 사진 · {copiedPhotoRequired ? '새 사진 필요' : photo ? '저장 대기' : expectedPhotoId.current ? '등록됨' : '미등록'}</span>
                        {!!expectedPhotoId.current && !photo && !copiedPhotoRequired && <button type="button" disabled={analyzing} className="text-sm text-indigo-700 underline disabled:opacity-50" onClick={() => void viewPhoto()}>등록된 사진 보기</button>}
                    </div>
                    <input type="file" accept={BANK_PHOTO_ACCEPT} aria-label={`${label} 사진 선택`} className="w-full text-sm" onChange={event => {
                        const file = event.currentTarget.files?.[0];
                        if (file) void selectPhoto(file);
                        event.currentTarget.value = '';
                    }} />
                    <p className="mt-2 text-xs text-slate-500">JPG · PNG · WEBP / 5MB 이하. 사진을 선택하면 이 계좌의 기존 사진을 교체합니다.</p>
                    {analysisFile && <button type="button" disabled={analyzing || invalidPhoto} onClick={() => void analyzePhoto(analysisFile)}
                        className="mt-3 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-700 disabled:opacity-50">
                        {analyzing ? 'Gemini 분석 중…' : 'Gemini로 자동입력'}
                    </button>}
                    {preview && <img src={preview} alt={`${label} 사진 미리보기`} className="mt-3 max-h-56 w-full rounded-lg object-contain" />}
                    {draft && (photo || expectedPhotoId.current) && <button type="button" disabled={analyzing} onClick={() => { setConfirmPhotoDelete(true); setConfirmDelete(false); }} className="mt-3 text-sm text-red-700 underline">통장사본만 삭제</button>}
                </div>
            </fieldset>
            {(analyzing || photoNotice) && <p role="status" className="mt-3 text-sm text-indigo-700">{analyzing ? 'Gemini가 사진에서 계좌정보를 읽고 있습니다…' : photoNotice}</p>}
            {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
            {confirmPhotoDelete && draft && <div role="group" aria-label="통장사본 삭제 확인" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-800">계좌정보는 유지하고 통장사본만 삭제합니다. 작업자 저장 시 반영됩니다.</p>
                <div className="mt-3 flex justify-end gap-2">
                    <button type="button" onClick={() => setConfirmPhotoDelete(false)} className="rounded-lg border px-3 py-2 text-sm">삭제 취소</button>
                    <button type="button" onClick={() => { draft.onApply({ ...workerAccountPatch(fields, purpose), [photoField]: '' }, null); onClose(); }} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white">사진 삭제 확인</button>
                </div>
            </div>}
            {confirmDelete && <div role="group" aria-label={`${label} 삭제 확인`} className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-800">{worker.name}의 {label}정보와 등록된 통장사본을 삭제합니다. {draft ? '작업자 저장 시 반영됩니다.' : '기본 계좌는 유지됩니다.'}</p>
                <div className="mt-3 flex justify-end gap-2">
                    <button type="button" disabled={busy} onClick={() => setConfirmDelete(false)} className="rounded-lg border px-3 py-2 text-sm">삭제 취소</button>
                    <button type="button" disabled={busy || analyzing} onClick={() => void removeAccount()} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">삭제 확인</button>
                </div>
            </div>}
            <div className="mt-5 flex justify-end gap-2">
                {canDelete && !confirmDelete && !confirmPhotoDelete && <button type="button" disabled={busy || analyzing} onClick={() => { setError(''); setConfirmDelete(true); }} className="mr-auto rounded-lg border border-red-300 px-3 py-2 text-sm text-red-700 disabled:opacity-50">{label} 삭제</button>}
                <button type="button" disabled={busy} onClick={close} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">취소</button>
                <button type="button" disabled={busy || analyzing || confirmDelete || confirmPhotoDelete || invalidPhoto || copiedPhotoRequired || !!holderError || !isCompleteBankAccount(fields)} onClick={() => void save()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? '처리 중…' : draft ? '입력 적용' : `${label} 저장`}</button>
            </div>
        </Dialog.Content>
    </Dialog.Portal></Dialog.Root>;
}
