import React, { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { saveAs } from 'file-saver';
import LaborCostStatementGeneratorPage, { type LaborEditorOutput, type LaborStatementSheet } from './LaborCostStatementGeneratorPage';
import { downloadLaborStatementWorkbook, type LaborStatementDocument } from './utils/laborStatementWorkbook';
import { createLaborStatementImages, summarizeSheet, type StatementImageFormat } from './utils/laborStatementOutput';
import LaborStatementImagePreview, { type LaborPreview } from './LaborStatementImagePreview';
import './SupportLaborStatementWorkspace.css';
import type { Worker } from '../../services/manpowerService';
import type { PrimaryAccountPage } from '../../services/primaryAccountService';
import { statementOutputService } from '../../services/statementOutputService';
import {
    getLaborStatementWorkerIdentityKeys,
    loadSavedLaborStatementPreset, loadLaborStatementPresetDefaults, loadStatementIssueOptionPreset, saveLaborStatementPresetDefaults,
    saveStatementIssueOptionPreset, STATEMENT_ISSUE_OPTION_PRESETS, type StatementIssueOptionPreset,
} from '../../utils/payrollLaborStatementDefaults';

export interface SupportStatementSheet extends LaborStatementSheet {
    aggregateId: string;
    direction: string;
    companyName: string;
    counterpartyName: string;
    siteId: string;
    teamName: string;
    additionalAmount: number;
    remark: string;
}

interface Props {
    month: string;
    sheets: SupportStatementSheet[];
    workers: Worker[];
    title: string;
    accountScope: PrimaryAccountPage;
    onClose: () => void;
    onMonthChange: (month: string) => void;
    autoDownload: boolean;
    agentPreview?: boolean;
    onDownloadSettled: () => void;
    expenseError: boolean;
    refreshExpenses: () => Promise<void>;
    copy: (blob: Blob) => Promise<void>;
}

const toolButton = 'rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-indigo-300 disabled:opacity-50';
const accountChoices = [
    { mode: 'default', label: '기본계좌' },
    { mode: 'direct', label: '직불계좌' },
    { mode: 'delegate', label: '위임계좌' },
] as const;

export default function SupportLaborStatementWorkspace(props: Props) {
    const { month, sheets, workers, title, accountScope, onClose, onMonthChange } = props;
    const [preset, setPreset] = useState(loadStatementIssueOptionPreset);
    const savedOptions = useMemo(() => loadSavedLaborStatementPreset(preset), [preset]);
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const [showText, setShowText] = useState(false);
    const [preview, setPreview] = useState<LaborPreview | null>(null);
    const accountRevision = useRef(0);
    const onDelegateAccountChange = useCallback(() => {
        accountRevision.current += 1;
        setPreview(current => current?.format === 'table' ? null : current);
    }, []);
    const [mobile] = useState(() => !props.autoDownload && !!window.matchMedia?.('(max-width: 767px)').matches);
    const [editing, setEditing] = useState(false);
    const compact = mobile && !editing;
    const hasSheets = sheets.length > 0;
    const modal = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const element = modal.current;
        if (!element) return;
        element.showModal();
        return () => element.close();
    }, [mobile, hasSheets]);
    const run = async (action: () => Promise<void>) => {
        setBusy(true);
        setMessage('');
        try { await action(); }
        catch (error) {
            if ((error as DOMException)?.name !== 'AbortError') setMessage(props.agentPreview ? '직책 권한·계좌 변경 여부와 시트별 공수·금액을 확인한 후 다시 시도해 주세요.' : '작업을 완료하지 못했습니다. 다시 시도해 주세요.');
        } finally { setBusy(false); }
    };
    if (!hasSheets) return <section className="space-y-3 p-6">
        <h2 className="font-bold">{title}</h2><p>{month}에 표시할 노임명세서가 없습니다.</p>
        <input type="month" aria-label="선택 월" value={month} onChange={e => e.target.value && onMonthChange(e.target.value)} />
        <button type="button" onClick={onClose} aria-label="노임명세서 닫기">명세서 접기</button>
    </section>;

    const checkedDownload = async (documents: LaborStatementDocument[], filename: string) => {
        if (!props.agentPreview) return downloadLaborStatementWorkbook(documents, filename);
        const revision = accountRevision.current;
        const { verifyAgentWorkbook } = await import('../../features/ai-workspace/agentWorkbook');
        const check = await verifyAgentWorkbook(documents, month);
        await downloadLaborStatementWorkbook(documents, filename, async stats => {
            await check(stats);
            if (revision !== accountRevision.current) throw new Error('대표계좌가 변경되었습니다.');
        });
    };
    const renderTools = (editor: LaborEditorOutput) => {
        const sheet = sheets[editor.activeIndex];
        const doc = editor.documents[editor.activeIndex];
        const downloadAll = async (closeAfter = false) => {
            if (!editor.accountReady()) return;
            await checkedDownload(editor.documents, `노무내역서_${month}_${title}.xlsx`);
            setMessage(props.agentPreview ? '시트별 공수·금액 대조 완료. 전체 현장 엑셀을 저장했습니다.' : '전체 현장 엑셀 파일을 저장했습니다.');
            if (closeAfter) onClose();
        };
        const summary = summarizeSheet(doc);
        const filledRows = doc.rows.filter(row => row.workerName.trim());
        const missingAccounts = filledRows.filter(row => !row.bankName.trim() || !row.bankOwner.trim() || !row.bankAccount.trim());
        const { disabled, canUndo, apply } = editor.accountActions;
        const expenses = sheet.expenses ?? [];
        const image = async (action: 'copy' | 'save' | 'preview', format: StatementImageFormat = 'table') => {
            if (format === 'table' && !editor.accountReady()) return;
            const revision = accountRevision.current;
            const files = await createLaborStatementImages(doc, sheet.companyName, format);
            if (format === 'table' && revision !== accountRevision.current) {
                setMessage('대표계좌가 변경되었습니다. 이미지를 다시 만들어 주세요.');
                return;
            }
            if (action === 'preview' || files.length > 1) {
                setPreview({ files, format });
            } else if (action === 'copy') {
                await props.copy(files[0]);
                setMessage('현재 명세서 이미지를 복사했습니다.');
            } else {
                saveAs(files[0], files[0].name);
                setMessage('현재 명세서를 PNG로 저장했습니다.');
            }
        };
        const openShare = () => void run(() => image('preview', mobile ? 'summary' : 'table'));
        const save = async () => {
            if (!editor.accountReady()) return;
            const previews = editor.documents.flatMap((item, i) => {
                const target = sheets[i];
                if (target.aggregateId !== sheet.aggregateId) return [];
                const summary = summarizeSheet(item);
                return [{ aggregateId: target.aggregateId, siteId: target.siteId, siteName: target.siteName,
                    workerCount: summary.workers.length, totalManDay: summary.totalManDay, totalAmount: summary.totalAmount,
                    expenseAmount: summary.expenseAmount, expenseCount: summary.expenses.length }];
            });
            const total = previews.reduce((sum, item) => sum + item.totalAmount, 0);
            const expenseTotal = previews.reduce((sum, item) => sum + item.expenseAmount, 0);
            const workerPayTypes = Object.fromEntries(filledRows.flatMap(row =>
                getLaborStatementWorkerIdentityKeys(row).map(key => [key, row.payType])));
            const options = { showBankColumn: doc.showBankColumn, showBillingColumns: doc.showBillingColumns, isSplitView: doc.isSplitView,
                showBankUnderAddress: doc.showBankUnderAddress, showTeamUnderName: doc.showTeamUnderName,
                useWorkerMasterPayType: editor.dbPayType, workerPayTypes, unitPriceOverride: editor.appliedRate };
            saveLaborStatementPresetDefaults(preset, options);
            await statementOutputService.upsertOutput({ source: 'support-team-payment', kind: 'labor', status: preset, yearMonth: month,
                statementKey: `support-team-payment::${month}::${sheet.aggregateId}`, optionPreset: preset,
                optionSnapshot: { ...options, delegateBankName: doc.masterBank, delegateAccountHolder: doc.masterOwner, delegateAccountNumber: doc.masterAccount },
                targetTitle: sheet.companyName, targetSubtitle: `${sheet.direction} · ${sheet.siteName}`, teamName: sheet.teamName,
                clientCompanyName: sheet.counterpartyName, documentTitle: doc.statementTitle,
                siteId: previews.length === 1 ? sheet.siteId : undefined, siteName: previews.map(item => item.siteName).join(', '),
                amountSummary: { manDay: previews.reduce((sum, item) => sum + item.totalManDay, 0), supplyAmount: total, totalAmount: total },
                snapshot: { expenseTotal, laborWithExpenses: total + expenseTotal, previewCount: previews.length, workerCount: previews.reduce((sum, item) => sum + item.workerCount, 0), previews },
            });
            setMessage('옵션을 저장하고 현재 명세서를 문서대장에 반영했습니다.');
        };
        const applyPreset = async (value: StatementIssueOptionPreset) => {
            setPreset(value);
            saveStatementIssueOptionPreset(value);
            await editor.applyViewOptions(loadLaborStatementPresetDefaults(value));
        };
        const text = showText ? editor.documents.flatMap((item, i) => {
            const target = sheets[i];
            if (target.aggregateId !== sheet.aggregateId) return [];
            const summary = summarizeSheet(item);
            return [`[${item.statementTitle}] ${month} · ${target.direction} · ${target.companyName} · ${target.siteName}`,
                ...summary.workers.map(row => `${row.name} · ${row.days}공수${item.showBillingColumns ? ` · ${row.amount.toLocaleString()}원` : ''}`),
                `공수합계 ${summary.totalManDay}`, ...(item.showBillingColumns ? [
                    `노무비 ${summary.totalAmount.toLocaleString()}원`,
                    ...summary.expenses.map(entry => `${entry.date} · ${entry.category} · ${entry.amount.toLocaleString()}원`),
                    ...(summary.expenses.length ? [`후청구 경비 ${summary.expenseAmount.toLocaleString()}원`,
                        `노무비 + 경비 ${summary.combinedAmount.toLocaleString()}원`] : []),
                    ...(i === sheets.findIndex(s => s.aggregateId === target.aggregateId) && target.additionalAmount
                        ? [`팀 별도 추가금액 ${target.additionalAmount.toLocaleString()}원`] : []),
                ] : []), target.remark, ''];
        }).join('\n') : '';
        return <section className="support-labor-tools">
            {mobile && <div className="labor-mobile-head">
                <button type="button" aria-label="명세서 닫기" onClick={onClose}>닫기</button>
                <button type="button" onClick={() => { setEditing(!editing); modal.current?.scrollTo(0, 0); }}>
                    {compact ? '표 편집' : '간편 보기'}
                </button>
                <button type="button" className="labor-primary" disabled={busy} onClick={openShare}>이미지 공유</button>
            </div>}
            {compact && <div className="labor-mobile-info">
                <div className="flex items-center justify-between gap-2">
                    <strong>{doc.statementTitle}</strong>
                    <input type="month" aria-label="조회 월" value={month} onChange={e => e.target.value && onMonthChange(e.target.value)} />
                </div>
                {sheets.length > 1 && <select aria-label="명세서 현장 선택" value={sheet.id} onChange={e => editor.selectSheet(e.target.value)}>
                    {sheets.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>}
                <div className="labor-site-summary">
                    <span>{sheet.direction} · {sheet.companyName}</span>
                    <h2>{sheet.siteName}</h2>
                    <div><strong>{summary.totalManDay}공수</strong>
                        {doc.showBillingColumns && <strong>{summary.totalAmount.toLocaleString()}원</strong>}</div>
                </div>
                <label><input type="checkbox" checked={doc.showBillingColumns}
                    onChange={e => editor.setBillingVisible(e.target.checked)} /> 청구단가/청구금액 표시</label>
            </div>}
            {props.agentPreview && <section aria-label="AI 엑셀 검토" className="space-y-2 border-t bg-white p-3 text-sm">
            <details className="w-full rounded-lg bg-teal-50 p-2 text-teal-950">
                <summary>전체 {editor.documents.length}개 시트 · 저장 전 검토</summary>
                {editor.documents.map((item, index) => {
                    const totals = summarizeSheet(item);
                    const ids = new Set(totals.workers.map(w => w.row.workerId).filter(Boolean));
                    const unresolved = totals.workers.filter(w => !w.row.workerId).length;
                    return <p key={sheets[index].id}>{sheets[index].label} · {ids.size}명{unresolved ? ' (ID 미확인 ' + unresolved + '행)' : ''} · {totals.totalManDay}공수 · {item.showBillingColumns ? '노무비 ' + totals.totalAmount.toLocaleString() + '원 · 후청구 ' + totals.expenseAmount.toLocaleString() + '원' : '금액 숨김'}</p>;
                })}
            </details>
                <button className="w-full rounded-lg bg-teal-700 p-3 font-bold text-white" type="button" disabled={busy} onClick={() => void run(() => downloadAll())}>전체 현장 엑셀 저장</button>
            </section>}
            <div role="group" aria-label="지원비 출력 도구" className="labor-output-actions flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50 px-6 py-2 text-sm">
            <strong className="mr-2 text-slate-700">{title}</strong>
            <select className={toolButton} aria-label="발행 옵션" value={preset} disabled={busy} onChange={e => void run(() => applyPreset(e.target.value as StatementIssueOptionPreset))}>
                {STATEMENT_ISSUE_OPTION_PRESETS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <button className={toolButton} type="button" disabled={busy} onClick={() => void run(save)}>옵션 저장</button>
            <button className={toolButton} type="button" disabled={busy} onClick={() => void run(() => image('copy'))}>이미지 복사</button>
            <button className={toolButton} type="button" disabled={busy} onClick={() => void run(() => image('save'))}>PNG 저장</button>
            {!mobile && <button className="labor-primary" type="button" disabled={busy} onClick={openShare}>이미지 공유</button>}
            {!props.agentPreview && sheets.length > 1 && <button className={toolButton} type="button" disabled={busy} onClick={() => void run(() => downloadAll())}>전체 현장 엑셀 저장</button>}
            <button className={toolButton} type="button" aria-expanded={showText} onClick={() => setShowText(!showText)}>공유 문구</button>
            {showText && <textarea readOnly aria-label="공유 문구" rows={5} value={text} className="w-full rounded-lg border p-2" />}
            </div>
            {(message || busy) && <p role="status" className="px-4 py-2 text-sm text-indigo-800">{busy ? '처리 중입니다…' : message}</p>}
            <section className="labor-expense-box" aria-label="명세서 후청구 경비">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>후청구 경비{!props.expenseError && ` · ${expenses.length}건`}</strong>
                    <button type="button" className={toolButton} disabled={busy} onClick={() => void run(async () => {
                        await props.refreshExpenses();
                        setMessage('선택한 월의 후청구 경비를 다시 불러왔습니다.');
                    })}>경비 새로고침</button>
                </div>
                {props.expenseError ? <p role="alert">경비를 불러오지 못했습니다. 경비 새로고침 후 금액을 확인하세요.</p>
                    : expenses.length === 0 ? <p>선택한 월·팀·현장에 청구완료 또는 정산완료된 후청구가 없습니다.</p>
                    : !doc.showBillingColumns ? <p>청구금액 표시를 켜면 경비도 확인할 수 있습니다.</p>
                    : <>
                        <label><input type="checkbox" checked={editor.includeExpenses} onChange={e => editor.setIncludeExpenses(e.target.checked)} />
                            이 현장 경비 포함 · {expenses.reduce((total, expense) => total + expense.amount, 0).toLocaleString()}원</label>
                        {editor.includeExpenses && <details>
                            <summary>노무비 + 경비 <strong>{summary.combinedAmount.toLocaleString()}원</strong> · 상세</summary>
                            {expenses.map((expense, i) => <div className="labor-expense-line" key={i}>
                                <span>{expense.date} · {expense.category}</span><strong>{expense.amount.toLocaleString()}원</strong>
                            </div>)}
                        </details>}
                    </>}
            </section>
            <div role="group" aria-label="계좌 일괄 적용" className="labor-bulk-accounts">
                <div className="labor-account-scope">
                    <strong>계좌 일괄 적용</strong>
                    <span>현재 현장 {filledRows.length}행</span>
                </div>
                <div className="labor-account-actions">
                    {accountChoices.map(({ mode, label }) => {
                        const active = filledRows.length > 0 && filledRows.every(row =>
                            (row.payType === 'delegate' ? 'delegate' : row.accountPurpose === 'default' ? 'default' : 'direct') === mode);
                        return <button key={mode} type="button" aria-pressed={active}
                            disabled={busy || disabled} onClick={() => {
                                if (!active || !canUndo || !doc.showBankColumn) apply(mode);
                            }}>{label}</button>;
                    })}
                    <button type="button" className="labor-account-undo" disabled={busy || disabled || !canUndo}
                        onClick={() => apply('undo')}>되돌리기</button>
                </div>
                {canUndo && missingAccounts.length > 0 && <span role="status" className="labor-account-warning">
                    계좌 정보가 비어 있는 {missingAccounts.length}행을 표에서 확인해 주세요.
                </span>}
            </div>
            {compact && <section className="labor-mobile-workers" aria-label="작업자별 공수">
                <h3>작업자별 공수</h3>
                {summary.workers.map(({ row, name, days, amount, rate, shifts }) => <article key={row.id}>
                    <header><strong>{name || '이름 미입력'}{row.isRetired && ' (퇴사)'}</strong><b>{days}공수</b></header>
                    {doc.showTeamUnderName && row.teamName && <span>{row.teamName}</span>}
                    {doc.showBillingColumns && <div><span>단가 {rate.toLocaleString()}원</span><strong>{amount.toLocaleString()}원</strong></div>}
                    <ul>{shifts.map(shift => <li key={shift}>{shift}</li>)}</ul>
                </article>)}
                {!summary.workers.length && <p>표시할 작업자가 없습니다.</p>}
            </section>}
            {preview && <LaborStatementImagePreview key={preview.format} {...preview} busy={busy} message={message}
                onClose={() => setPreview(null)} onChangeFormat={format => void run(() => image('preview', format))} />}
            {props.autoDownload && <RequestedWorkbookDownload ready={editor.accountsLoaded}
                download={() => run(() => downloadAll(true)).finally(props.onDownloadSettled)} />}
        </section>;
    };
    const editor = <LaborCostStatementGeneratorPage source={{ month, sheets, workers, primaryAccountScope: accountScope,
        agentExport: props.agentPreview ? doc => run(async () => {
            await checkedDownload([doc], '노무내역서_' + doc.siteNameInput + '_' + month + '.xlsx');
            setMessage('현재 현장의 공수·금액을 대조해 엑셀로 저장했습니다.');
        }) : undefined,
        onClose, onMonthChange, onDelegateAccountChange, renderTools, savedOptions, compact }} />;
    return mobile ? <dialog aria-label="지원팀 노무내역서" className="labor-mobile-dialog" ref={modal} onCancel={onClose}>
        {editor}
    </dialog> : editor;
}

function RequestedWorkbookDownload({ ready, download }: { ready: boolean; download: () => Promise<void> }) {
    const started = useRef(false);
    useEffect(() => {
        if (ready && !started.current) { started.current = true; void download(); }
    }, [ready, download]);
    return null;
}
