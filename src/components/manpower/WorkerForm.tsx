import { notice } from '../../utils/toast';
import React, { useState, useEffect, useRef } from 'react';
import { teamService } from '../../services/teamService';
import { Worker } from '../../services/manpowerService';
import { Team } from '../../services/teamService';
import { Company } from '../../services/companyService';
import { Position } from '../../services/positionService';
import { geminiService } from '../../services/geminiService';
import { recordIdentityDocumentLog } from '../../services/identityDocumentLogService';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faUserTag, faCamera, faCheck, faTimes, faSpinner } from '@fortawesome/free-solid-svg-icons';
import { showSuccessAlert, showErrorAlert } from '../../utils/swal';
import SingleSelectPopover from '../common/SingleSelectPopover';
import { prepareIdCardAnalysisImage } from '../../utils/idCardAnalysisImage';
import { employmentToday, validateEmploymentPeriod } from '../../utils/workerEmploymentPeriod';
import { getWorkerMasterLaborStatementPayType } from '../../utils/payrollLaborStatementDefaults';
import { assertWorkerDirectPayAccount } from '../../utils/workerDirectPayAccount';
import { hasForeignRegistrationNumber, isForeignWorker } from '../../utils/workerForeignStatus';
import WorkerAccountRegistrationModal from '../accounts/WorkerAccountRegistrationModal';
import type { WorkerPhotoDrafts } from '../../services/workerRegistrationSave';
import { getWorkerAccount, workerPhotoField, type WorkerAccountPurpose } from '../../utils/workerAccount';
import { isCompleteBankAccount } from '../../services/bankAccountPhotoService';

interface WorkerFormProps {
    initialData?: Worker | null;
    teams: Team[];
    companies: Company[];
    positions: Position[];
    onSave: (worker: Omit<Worker, 'id'> | Partial<Worker>, file?: File | null, photos?: WorkerPhotoDrafts) => Promise<void>;
    onCancel: () => void;
    isEditMode?: boolean;
    useToasts?: boolean;
}

type AffiliationType = '시공사' | '협력사';

const CONSTRUCTION_COMPANY_TYPE: AffiliationType = '시공사';
const PARTNER_COMPANY_TYPE: AffiliationType = '협력사';
const UNASSIGNED_TEAM_TYPE = '미배정';
const EXTERNAL_TEAM_NAME = '외부팀';
const EXTERNAL_TEAM_COMPANY_VALUE = '__EXTERNAL_TEAM__';
const DAILY_PAY_TYPE = '일급제';
const SUPPORT_PAY_TYPE = '지원팀';
const ACCOUNT_SECTIONS = [
    { purpose: 'default', label: '기본 계좌', description: '다른 사람 명의의 계좌도 등록할 수 있습니다.', fields: [
        { key: 'bankName', label: '은행명' }, { key: 'accountNumber', label: '계좌번호' }, { key: 'accountHolder', label: '예금주' },
    ] },
    { purpose: 'directPay', label: '직불용 계좌', description: '내국인은 작업자 이름과 예금주가 같아야 저장할 수 있습니다. 이름의 공백은 제외하고 비교합니다.', fields: [
        { key: 'directPayBankName', label: '은행명' }, { key: 'directPayAccountNumber', label: '계좌번호' }, { key: 'directPayAccountHolder', label: '예금주' },
    ] },
] as const;

const compareTeamsByName = (a: Team, b: Team): number =>
    String(a.name ?? '').localeCompare(String(b.name ?? ''), 'ko', {
        numeric: true,
        sensitivity: 'base',
    });

const applyCompanySelectionDefaults = (
    prev: Partial<Worker>,
    company?: Company | null
): Partial<Worker> => {
    if (company?.type === PARTNER_COMPANY_TYPE) {
        return {
            ...prev,
            companyId: company.id || '',
            companyName: company.name,
            teamId: '',
            teamName: '',
            teamType: UNASSIGNED_TEAM_TYPE,
            payType: SUPPORT_PAY_TYPE,
            salaryModel: SUPPORT_PAY_TYPE,
        };
    }

    const next: Partial<Worker> = {
        ...prev,
        companyId: company?.id || '',
        companyName: company?.name || '',
        teamId: '',
        teamName: '',
        teamType: UNASSIGNED_TEAM_TYPE,
    };

    if (prev.payType === SUPPORT_PAY_TYPE || prev.salaryModel === SUPPORT_PAY_TYPE) {
        next.payType = DAILY_PAY_TYPE;
        next.salaryModel = DAILY_PAY_TYPE;
    }

    return next;
};

const applyExternalCompanyDefaults = (prev: Partial<Worker>): Partial<Worker> => ({
    ...prev,
    companyId: '',
    companyName: EXTERNAL_TEAM_NAME,
    teamId: '',
    teamName: '',
    teamType: UNASSIGNED_TEAM_TYPE,
    payType: SUPPORT_PAY_TYPE,
    salaryModel: SUPPORT_PAY_TYPE,
});

const WorkerForm: React.FC<WorkerFormProps> = ({ initialData, teams, companies, positions, onSave, onCancel, isEditMode = false, useToasts = false }) => {
    const [formData, setFormData] = useState<Partial<Worker>>({
        name: '',
        idNumber: '',
        address: '',
        contact: '',
        email: '',
        role: '작업자',
        teamType: UNASSIGNED_TEAM_TYPE,
        teamName: '',
        teamId: '',
        companyId: '',
        companyName: '',
        status: UNASSIGNED_TEAM_TYPE,
        unitPrice: 0,
        bankName: '',
        accountNumber: '',
        accountHolder: '',
        fileNameSaved: '',
        payType: DAILY_PAY_TYPE,
        salaryModel: DAILY_PAY_TYPE,
        laborStatementPayType: 'direct',
        color: '#0f766e',
        bloodType: ''
    });
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [accountPurpose, setAccountPurpose] = useState<WorkerAccountPurpose | null>(null);
    const [accountPhotos, setAccountPhotos] = useState<WorkerPhotoDrafts>({});
    const [isSaving, setIsSaving] = useState(false);
    const saveInFlight = useRef(false);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const aiInputRef = useRef<HTMLInputElement>(null);
    const analysisRequest = useRef(0);
    const analysisInFlight = useRef(false);
    const [affiliationType, setAffiliationType] = useState<AffiliationType>(CONSTRUCTION_COMPANY_TYPE);
    const [isNewTeam, setIsNewTeam] = useState(false);
    const [newTeamName, setNewTeamName] = useState('');
    const isPartnerAffiliation = affiliationType === PARTNER_COMPANY_TYPE;
    const isExternalCompanySelected =
        isPartnerAffiliation &&
        !formData.companyId &&
        String(formData.companyName ?? '').trim() === EXTERNAL_TEAM_NAME;
    const companyOptions = React.useMemo(() => companies
        .filter((company) => company.type === affiliationType && Boolean(company.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
        .map((company) => ({
            id: company.id!,
            name: company.name
        })), [companies, affiliationType]);
    const displayedCompanyOptions = React.useMemo(
        () => isPartnerAffiliation
            ? [{ id: EXTERNAL_TEAM_COMPANY_VALUE, name: EXTERNAL_TEAM_NAME }, ...companyOptions]
            : companyOptions,
        [companyOptions, isPartnerAffiliation]
    );
    const selectedCompanyOptionId = isExternalCompanySelected
        ? EXTERNAL_TEAM_COMPANY_VALUE
        : (formData.companyId || '');
    const selectedCompany = formData.companyId
        ? companies.find(c => c.id === formData.companyId)
        : null;
    const teamOptions = React.useMemo(() => {
        if (isExternalCompanySelected) {
            return teams.filter((team) => {
                const teamCompany = team.companyId ? companies.find(c => c.id === team.companyId) : null;
                const teamType = String(team.type ?? '').trim();
                const teamCompanyName = String(team.companyName ?? '').trim();
                return (
                    teamCompanyName === EXTERNAL_TEAM_NAME ||
                    teamCompany?.type === PARTNER_COMPANY_TYPE ||
                    teamType === SUPPORT_PAY_TYPE ||
                    teamType === '용역팀'
                );
            }).sort(compareTeamsByName);
        }

        if (!formData.companyId) return [];

        return teams.filter(t =>
            t.companyId === formData.companyId ||
            (selectedCompany?.name && t.companyName === selectedCompany.name)
        ).sort(compareTeamsByName);
    }, [companies, formData.companyId, isExternalCompanySelected, selectedCompany?.name, teams]);
    const canSelectTeam = Boolean(formData.companyId) || isExternalCompanySelected;
    const foreignByNumber = hasForeignRegistrationNumber(formData.idNumber);
    const foreignWorker = isForeignWorker(formData);
    const incompletePhotoAccount = ACCOUNT_SECTIONS.find(account => accountPhotos[account.purpose] &&
        !isCompleteBankAccount(getWorkerAccount(formData as Worker, account.purpose)));
    const directPayErrorId = React.useId();
    const directPayError = React.useMemo(() => {
        try {
            assertWorkerDirectPayAccount(initialData, formData);
            return '';
        } catch (error) {
            return error instanceof Error ? error.message : '직불용 계좌의 예금주를 확인해 주세요.';
        }
    }, [initialData, formData]);

    // companyId가 변경되면 affiliationType을 동기화
    useEffect(() => {
        if (formData.companyId) {
            const comp = companies.find(c => c.id === formData.companyId);
            if (comp && (comp.type === CONSTRUCTION_COMPANY_TYPE || comp.type === PARTNER_COMPANY_TYPE)) {
                setAffiliationType(comp.type as AffiliationType);
            }
        }
    }, [formData.companyId, companies]);

    useEffect(() => {
        analysisRequest.current += 1;
        analysisInFlight.current = false;
        setIsAnalyzing(false);
        setSelectedFile(null);
        setAccountPhotos({});
        setAccountPurpose(null);
        if (initialData) {
            setFormData({
                ...initialData,
                laborStatementPayType: getWorkerMasterLaborStatementPayType(initialData) ?? 'direct',
            });
        } else {
            setFormData({
                name: '',
                idNumber: '',
                address: '',
                contact: '',
                email: '',
                role: '작업자',
                teamType: UNASSIGNED_TEAM_TYPE,
                teamName: '',
                teamId: '',
                companyId: '',
                companyName: '',
                status: UNASSIGNED_TEAM_TYPE,
                unitPrice: 0,
                bankName: '',
                accountNumber: '',
                accountHolder: '',
                fileNameSaved: '',
                payType: DAILY_PAY_TYPE,
                salaryModel: DAILY_PAY_TYPE,
                laborStatementPayType: 'direct',
                color: '#0f766e',
                bloodType: ''
            });
            setSelectedFile(null);
        }
        return () => { analysisRequest.current += 1; };
    }, [initialData]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setFormData(prev => {
            const updates = { ...prev, [name]: value };

            if (name === 'unitPrice') {
                updates.unitPrice = parseInt(value) || 0;
            }

            if (name === 'payType' || name === 'salaryModel') {
                updates.payType = isPartnerAffiliation ? SUPPORT_PAY_TYPE : value;
                updates.salaryModel = isPartnerAffiliation ? SUPPORT_PAY_TYPE : value;
            }

            if (name === 'teamId') {
                const team = teams.find(t => t.id === value);
                if (team) {
                    const shouldKeepExternalCompany =
                        isPartnerAffiliation &&
                        !prev.companyId &&
                        String(prev.companyName ?? '').trim() === EXTERNAL_TEAM_NAME;

                    updates.teamName = team.name;
                    updates.teamType = team.type;

                    // 소속 회사 자동 설정 (팀에 연결된 회사가 있는 경우)
                    if (shouldKeepExternalCompany) {
                        updates.companyId = '';
                        updates.companyName = EXTERNAL_TEAM_NAME;
                    } else if (team.companyId) {
                        const comp = companies.find(c => c.id === team.companyId);
                        if (comp) {
                            updates.companyId = comp.id;
                            updates.companyName = comp.name;
                        }
                    }

                    // 팀의 기본 지급구분이 설정되어 있고 현재 salaryModel이 비어있으면 자동 설정
                    if (!formData.payType && team.defaultSalaryModel) {
                        updates.payType = team.defaultSalaryModel;
                        updates.salaryModel = team.defaultSalaryModel;
                    }

                    if (isPartnerAffiliation) {
                        updates.payType = SUPPORT_PAY_TYPE;
                        updates.salaryModel = SUPPORT_PAY_TYPE;
                    }
                } else {
                    updates.teamName = '';
                    updates.teamType = UNASSIGNED_TEAM_TYPE;
                    if (isPartnerAffiliation) {
                        updates.payType = SUPPORT_PAY_TYPE;
                        updates.salaryModel = SUPPORT_PAY_TYPE;
                    }
                }
            }

            if (name === 'companyId') {
                const company = companies.find(c => c.id === value);
                return applyCompanySelectionDefaults(updates, company);
            }

            return updates;
        });
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            void recordIdentityDocumentLog({ action: 'files_added', status: 'success', fileNames: [file.name], fileCount: 1, workerId: initialData?.id });
            setSelectedFile(file);
            setFormData(prev => ({
                ...prev,
                fileNameSaved: file.name
            }));
        }
    };

    const handleAiClick = () => {
        aiInputRef.current?.click();
    };

    const handleAiFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const input = e.currentTarget;
        const file = input.files?.[0];
        input.value = '';
        if (!file || analysisInFlight.current) return;
        const requestId = ++analysisRequest.current;
        analysisInFlight.current = true;
        setIsAnalyzing(true);

        try {
            // Save the same supported, size-bounded photo that was analyzed.
            const preparedFile = await prepareIdCardAnalysisImage(file);
            if (requestId !== analysisRequest.current) return;
            const result = await geminiService.analyzeImage(preparedFile);
            if (requestId !== analysisRequest.current) return;
            void recordIdentityDocumentLog({ action: 'document_analysis', status: 'success', fileNames: [file.name], fileCount: 1,
                personNames: [result.name || ''], workerId: initialData?.id });
            setFormData(prev => ({
                ...prev,
                name: result.name || prev.name,
                idNumber: result.idNumber || prev.idNumber,
                address: result.address || prev.address,
                fileNameSaved: preparedFile.name
            }));
            setSelectedFile(preparedFile);
            const missingFields = [!result.name && '이름', !result.idNumber && '주민번호', !result.address && '주소'].filter(Boolean);
            const message = missingFields.length
                ? `읽은 정보를 입력했습니다. ${missingFields.join(', ')}은(는) 인식되지 않아 기존 값을 유지했습니다. 저장 전에 확인해 주세요.`
                : '신분증 정보를 입력하고 사진을 첨부했습니다. 저장 전에 내용을 확인해 주세요.';
            if (!useToasts) await showSuccessAlert('인식 성공', message);
            else if (missingFields.length) notice.warning(message);
            else notice.success(message);
        } catch (error: any) {
            if (requestId !== analysisRequest.current) return;
            void recordIdentityDocumentLog({ action: 'document_analysis', status: 'failure', fileNames: [file.name], fileCount: 1, reason: 'processing_failed', workerId: initialData?.id });
            if (useToasts) notice.error('신분증을 인식하지 못했습니다. 다시 시도해 주세요.');
            else await showErrorAlert('인식 실패', error?.message || '신분증을 인식하지 못했습니다. 다시 시도해 주세요.');
        } finally {
            if (requestId === analysisRequest.current) {
                analysisInFlight.current = false;
                setIsAnalyzing(false);
            }
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (analysisInFlight.current || saveInFlight.current || accountPurpose) return;

        let finalData = { ...formData };

        const periodError = validateEmploymentPeriod(finalData);
        if (periodError) {
            await showErrorAlert('재직 기간 확인', periodError);
            return;
        }

        if (!finalData.name?.trim() || (!finalData.idNumber?.trim() && !foreignWorker)) {
            await showErrorAlert('입력 오류', '이름과 주민번호는 필수입니다. 외국인 작업자는 번호 없이 등록할 수 있습니다.');
            return;
        }

        if (directPayError) {
            await showErrorAlert('직불용 계좌 확인', directPayError);
            return;
        }
        if (incompletePhotoAccount) {
            await showErrorAlert('계좌정보 확인', `${incompletePhotoAccount.label}의 은행명·계좌번호·예금주를 확인해 주세요.`);
            return;
        }

        saveInFlight.current = true;
        setIsSaving(true);
        try {

            // 새 팀 생성 로직 (팀장인 경우만)
            if (isNewTeam && finalData.role === '팀장') {
                if (!newTeamName.trim()) {
                    await showErrorAlert('입력 오류', '팀명을 입력해주세요.');
                    return;
                }
                try {
                    const newTeamId = await teamService.addTeam({
                        name: newTeamName,
                        type: affiliationType,
                        companyId: finalData.companyId,
                        companyName: finalData.companyName,
                        leaderName: finalData.name,
                        status: 'active'
                    } as any);

                    finalData.teamId = newTeamId;
                    finalData.teamName = newTeamName;
                    finalData.teamType = affiliationType;
                    setFormData(previous => ({ ...previous, teamId: newTeamId, teamName: newTeamName, teamType: affiliationType }));
                    setIsNewTeam(false);
                } catch (err: any) {
                    await showErrorAlert('팀 생성 실패', err.message);
                    return;
                }
            }

            const shouldUseExternalCompanyDefault =
                affiliationType === PARTNER_COMPANY_TYPE &&
                (!finalData.companyId || String(finalData.companyName ?? '').trim() === EXTERNAL_TEAM_NAME);

            if (shouldUseExternalCompanyDefault) {
                finalData = {
                    ...finalData,
                    companyId: '',
                    companyName: EXTERNAL_TEAM_NAME,
                    payType: SUPPORT_PAY_TYPE,
                    salaryModel: SUPPORT_PAY_TYPE,
                };
            }

            if (Object.keys(accountPhotos).length) await onSave(finalData, selectedFile, accountPhotos);
            else await onSave(finalData, selectedFile);
        } finally {
            saveInFlight.current = false;
            setIsSaving(false);
        }
    };

    return (
        <form aria-label="작업자 등록·수정" onSubmit={handleSubmit} className="bg-white rounded-xl shadow-xl overflow-hidden max-w-5xl mx-auto border border-slate-200">
            {/* Header */}
            <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                <h3 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-8 h-8 rounded-full bg-brand-100 flex items-center justify-center text-brand-600">
                        <FontAwesomeIcon icon={faUserTag} className="text-sm" />
                    </span>
                    <span>{isEditMode ? '근로자 정보 수정' : '신규 근로자 등록'}</span>
                </h3>
                {!isEditMode && (
                    <button type="button" disabled={isSaving} onClick={onCancel} className="text-slate-400 hover:text-slate-600 transition">
                        <FontAwesomeIcon icon={faTimes} className="text-xl" />
                    </button>
                )}
            </div>

            <fieldset disabled={isSaving} className="min-w-0 p-6 space-y-6 max-h-[75vh] overflow-y-auto custom-scrollbar">
                {/* 1. Basic Information */}
                <section className="border border-slate-300 rounded-lg overflow-hidden shadow-sm">
                    <div className="bg-slate-800 px-4 py-2.5 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-brand-400"></span>
                            기본 정보 (Basic Information)
                        </h3>
                    </div>

                    <div className="grid grid-cols-12 text-sm divide-y divide-slate-200">
                        {/* Row 1: Name & ID Number */}
                        <div className="col-span-12 grid grid-cols-12">
                            <div className="col-span-3 md:col-span-2 bg-slate-50 flex items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200">
                                이름 <span className="text-red-500 ml-1">*</span>
                            </div>
                            <div className="col-span-9 md:col-span-4 p-2 border-r border-slate-200">
                                <div className="relative flex items-center">
                                    <input
                                        type="text"
                                        name="name"
                                        value={formData.name || ''}
                                        onChange={handleChange}
                                        required
                                        className="w-full border-slate-200 bg-white rounded focus:ring-1 focus:ring-brand-500 focus:border-brand-500 text-sm py-1.5 px-3 pr-9 shadow-sm placeholder:text-slate-300"
                                        placeholder="이름 입력"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleAiClick}
                                        disabled={isAnalyzing}
                                        className="absolute right-2 text-brand-500 hover:text-brand-700 p-1"
                                        title="AI 신분증 인식"
                                    >
                                        <FontAwesomeIcon icon={isAnalyzing ? faSpinner : faCamera} spin={isAnalyzing} />
                                    </button>
                                    <input type="file" ref={aiInputRef} aria-label="AI 신분증 사진 선택" accept="image/*" className="hidden" disabled={isAnalyzing} onChange={handleAiFileChange} />
                                </div>
                                {isAnalyzing && <p role="status" className="mt-1 text-xs text-brand-600">신분증을 인식하고 있습니다...</p>}
                            </div>
                            <div className="hidden md:flex col-span-3 md:col-span-2 bg-slate-50 items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200 border-t md:border-t-0">
                                주민·외국인번호
                            </div>
                            <div className="col-span-12 md:col-span-4 p-2 border-t md:border-t-0">
                                <input
                                    type="text"
                                    name="idNumber"
                                    aria-label="주민·외국인등록번호"
                                    value={formData.idNumber || ''}
                                    onChange={handleChange}
                                    required={!foreignWorker}
                                    className="w-full border-slate-200 bg-white rounded focus:ring-1 focus:ring-brand-500 focus:border-brand-500 text-sm py-1.5 px-3 shadow-sm placeholder:text-slate-300"
                                    placeholder="000000-0000000"
                                />
                                <label className="mt-2 flex items-center gap-2 text-sm font-medium text-slate-700">
                                    <input type="checkbox" checked={foreignWorker} disabled={foreignByNumber}
                                        onChange={event => setFormData(previous => ({ ...previous, isForeignWorker: event.target.checked }))}
                                        className="rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                                    외국인 작업자
                                </label>
                                <p className="mt-1 text-xs text-slate-600">{foreignByNumber
                                    ? '등록번호로 외국인이 자동 적용되었습니다.'
                                    : '외국인등록번호로 자동 구분합니다. 번호가 없으면 외국인 작업자를 직접 선택해 주세요.'}</p>
                            </div>
                        </div>

                        {/* Row 2: Contact & Email */}
                        <div className="col-span-12 grid grid-cols-12">
                            <div className="col-span-3 md:col-span-2 bg-slate-50 flex items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200">
                                연락처
                            </div>
                            <div className="col-span-9 md:col-span-4 p-2 border-r border-slate-200">
                                <input
                                    type="text"
                                    name="contact"
                                    value={formData.contact || ''}
                                    onChange={handleChange}
                                    className="w-full border-slate-200 bg-white rounded focus:ring-1 focus:ring-brand-500 focus:border-brand-500 text-sm py-1.5 px-3 shadow-sm placeholder:text-slate-300"
                                    placeholder="010-0000-0000"
                                />
                            </div>
                            <div className="hidden md:flex col-span-3 md:col-span-2 bg-slate-50 items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200 border-t md:border-t-0">
                                이메일
                            </div>
                            <div className="col-span-12 md:col-span-4 p-2 border-t md:border-t-0">
                                <input
                                    type="email"
                                    name="email"
                                    value={formData.email || ''}
                                    onChange={handleChange}
                                    className="w-full border-slate-200 bg-white rounded focus:ring-1 focus:ring-brand-500 focus:border-brand-500 text-sm py-1.5 px-3 shadow-sm placeholder:text-slate-300"
                                    placeholder="example@email.com"
                                />
                            </div>
                        </div>

                        {/* Row 3: Address & Blood Type */}
                        <div className="col-span-12 grid grid-cols-12">
                            <div className="col-span-3 md:col-span-2 bg-slate-50 flex items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200">
                                주소
                            </div>
                            <div className="col-span-9 md:col-span-4 p-2 border-r border-slate-200">
                                <input
                                    type="text"
                                    name="address"
                                    value={formData.address || ''}
                                    onChange={handleChange}
                                    className="w-full border-slate-200 bg-white rounded focus:ring-1 focus:ring-brand-500 focus:border-brand-500 text-sm py-1.5 px-3 shadow-sm placeholder:text-slate-300"
                                    placeholder="주소 입력"
                                />
                            </div>
                            <div className="hidden md:flex col-span-3 md:col-span-2 bg-slate-50 items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200 border-t md:border-t-0">
                                혈액형
                            </div>
                            <div className="col-span-12 md:col-span-4 p-2 border-t md:border-t-0">
                                <select
                                    name="bloodType"
                                    value={formData.bloodType || ''}
                                    onChange={handleChange}
                                    className="w-full border-slate-200 rounded text-sm py-1.5 px-3 font-medium cursor-pointer focus:ring-1 focus:ring-brand-500 focus:border-brand-500 bg-white"
                                >
                                    <option value="">선택 안함</option>
                                    <option value="A">A형</option>
                                    <option value="B">B형</option>
                                    <option value="O">O형</option>
                                    <option value="AB">AB형</option>
                                    <option value="기타">기타</option>
                                </select>
                            </div>
                        </div>

                        {/* Row 4: Status */}
                        <div className="col-span-12 grid grid-cols-12">
                            <div className="col-span-3 md:col-span-2 bg-slate-50 flex items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200">
                                상태
                            </div>
                            <div className="col-span-9 md:col-span-10 p-2">
                                <select
                                    name="status"
                                    value={formData.status || '미배정'}
                                    onChange={event => {
                                        const status = event.target.value;
                                        setFormData(current => ({ ...current, status, retirementDate: status === '퇴사' ? current.retirementDate || employmentToday() : '' }));
                                    }}
                                    className="w-full md:w-1/2 border-slate-200 rounded text-sm py-1.5 px-3 font-medium cursor-pointer focus:ring-1 focus:ring-brand-500 focus:border-brand-500 bg-white"
                                >
                                    <option value="미배정">미배정</option>
                                    <option value="재직">재직</option>
                                    <option value="퇴사">퇴사</option>
                                    <option value="휴직">휴직</option>
                                </select>
                                <div className="mt-3 flex flex-wrap gap-3">
                                    <label className="text-sm">입사일
                                        <input type="date" name="joinDate" aria-label="입사일" value={formData.joinDate || ''} onChange={handleChange} className="ml-2 rounded border px-2 py-1.5" />
                                    </label>
                                    <label className="text-sm">퇴사일
                                        <input type="date" name="retirementDate" aria-label="퇴사일" value={formData.retirementDate || ''} onChange={handleChange} min={formData.joinDate || undefined} disabled={formData.status !== '퇴사'} className="ml-2 rounded border px-2 py-1.5" />
                                    </label>
                                </div>
                                <p className="mt-2 text-xs text-slate-600">재직 기간은 입사일부터 퇴사일까지입니다. 노임체크는 출역 없는 달도 이 기간에 포함되면 표시합니다. 과거 날짜는 확인 후 입력해 주세요.</p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* 2. Work Information */}
                <section className="border border-slate-300 rounded-lg overflow-hidden shadow-sm">
                    <div className="bg-slate-800 px-4 py-2.5 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                            근로 정보 (Work Information)
                        </h3>
                    </div>

                    <div className="grid grid-cols-12 text-sm divide-y divide-slate-200 border-t border-slate-200">
                        {/* Row 1: Company & Team (Swapped) */}
                        <div className="col-span-12 grid grid-cols-12">
                            {/* 1. Company Selection (Now on Left) */}
                            <div className="col-span-3 md:col-span-2 bg-slate-50 flex items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200">
                                소속 회사
                            </div>
                            <div className="col-span-9 md:col-span-4 p-2 border-r border-slate-200">
                                <div className="space-y-2">
                                    <div className="flex items-center gap-4">
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input
                                                type="radio"
                                                name="affiliationType"
                                                checked={affiliationType === CONSTRUCTION_COMPANY_TYPE}
                                                onChange={() => {
                                                    setAffiliationType(CONSTRUCTION_COMPANY_TYPE);
                                                    setFormData(prev => applyCompanySelectionDefaults(prev, null));
                                                }}
                                                disabled={isNewTeam}
                                                className="text-brand-600 focus:ring-brand-500"
                                            />
                                            <span className="text-sm text-slate-700">시공사</span>
                                        </label>
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input
                                                type="radio"
                                                name="affiliationType"
                                                checked={affiliationType === PARTNER_COMPANY_TYPE}
                                                onChange={() => {
                                                    setAffiliationType(PARTNER_COMPANY_TYPE);
                                                    setFormData(prev => applyExternalCompanyDefaults(prev));
                                                }}
                                                disabled={isNewTeam}
                                                className="text-brand-600 focus:ring-brand-500"
                                            />
                                            <span className="text-sm text-slate-700">협력사</span>
                                        </label>
                                    </div>
                                    <SingleSelectPopover
                                        options={displayedCompanyOptions}
                                        selectedId={selectedCompanyOptionId}
                                        onSelect={(val) => {
                                            if (val === EXTERNAL_TEAM_COMPANY_VALUE) {
                                                setFormData(prev => applyExternalCompanyDefaults(prev));
                                                return;
                                            }
                                            const comp = companies.find(c => c.id === val);
                                            setFormData(prev => applyCompanySelectionDefaults(prev, comp));
                                        }}
                                        placeholder={'\uD68C\uC0AC \uAC80\uC0C9'}
                                    />
                                    {false && <select
                                        name="companyId"
                                        value={selectedCompanyOptionId}
                                        onChange={(e) => {
                                            // Handle Change locally to ensure Team reset
                                            const val = e.target.value;
                                            if (val === EXTERNAL_TEAM_COMPANY_VALUE) {
                                                setFormData(prev => applyExternalCompanyDefaults(prev));
                                                return;
                                            }
                                            const comp = companies.find(c => c.id === val);
                                            setFormData(prev => applyCompanySelectionDefaults(prev, comp));
                                        }}
                                        className="w-full border-slate-200 rounded text-sm py-1.5 px-3 font-medium cursor-pointer focus:ring-1 focus:ring-brand-500 focus:border-brand-500 bg-white"
                                    >
                                        <option value="">
                                            {affiliationType === '시공사' ? '시공사 선택' : '협력사 선택'}
                                        </option>
                                        {displayedCompanyOptions
                                            .map(c => (
                                                <option key={c.id} value={c.id}>{c.name}</option>
                                            ))
                                        }
                                    </select>}
                                </div>
                            </div>

                            {/* 2. Team Assignment (Now on Right) */}
                            <div className="hidden md:flex col-span-3 md:col-span-2 bg-slate-50 items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200 border-t md:border-t-0">
                                팀 배정
                            </div>
                            <div className="col-span-12 md:col-span-4 p-2 border-t md:border-t-0">
                                <select
                                    name="teamId"
                                    value={formData.teamId || ''}
                                    onChange={handleChange}
                                    disabled={isNewTeam || !canSelectTeam}
                                    className={`w-full border-slate-200 rounded text-sm py-1.5 px-3 font-medium focus:ring-1 focus:ring-brand-500 focus:border-brand-500 bg-white ${(isNewTeam || !canSelectTeam) ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : 'cursor-pointer'}`}
                                >
                                    <option value="">
                                        {isNewTeam ? '새 팀 생성 예정' : (!canSelectTeam ? '회사 먼저 선택' : '팀 선택')}
                                    </option>
                                    {teamOptions
                                        .map(t => (
                                            <option key={t.id} value={t.id}>{t.name}</option>
                                        ))
                                    }
                                </select>
                            </div>
                        </div>

                        {/* Row 2: Role & Unit Price */}
                        <div className="col-span-12 grid grid-cols-12">
                            <div className="col-span-3 md:col-span-2 bg-slate-50 flex items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200">
                                직책
                            </div>
                            <div className="col-span-9 md:col-span-4 p-2 border-r border-slate-200">
                                <div className="space-y-3">
                                    <div className="flex items-center gap-4">
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input
                                                type="radio"
                                                name="role"
                                                checked={formData.role !== '팀장'}
                                                onChange={() => {
                                                    setFormData(prev => ({ ...prev, role: '일반' }));
                                                    setIsNewTeam(false);
                                                }}
                                                className="text-brand-600 focus:ring-brand-500"
                                            />
                                            <span className="text-sm text-slate-700">일반</span>
                                        </label>
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input
                                                type="radio"
                                                name="role"
                                                checked={formData.role === '팀장'}
                                                onChange={() => {
                                                    setFormData(prev => ({ ...prev, role: '팀장' }));
                                                    // 팀장 선택 시 팀명 기본제안
                                                    if (!formData.teamId) {
                                                        setNewTeamName(`${formData.name || ''}팀`);
                                                    }
                                                }}
                                                className="text-brand-600 focus:ring-brand-500"
                                            />
                                            <span className="text-sm font-bold text-slate-700">팀장</span>
                                        </label>
                                    </div>

                                    {formData.role === '팀장' && (
                                        <div className="bg-slate-50 p-2 rounded border border-slate-200">
                                            <label className="flex items-center gap-2 mb-2 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={isNewTeam}
                                                    onChange={(e) => {
                                                        setIsNewTeam(e.target.checked);
                                                        if (e.target.checked) {
                                                            setNewTeamName(`${formData.name || ''}팀`);
                                                            setFormData(prev => ({ ...prev, teamId: '', teamName: '' }));
                                                        }
                                                    }}
                                                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                                                />
                                                <span className="text-xs font-bold text-slate-700">새 팀 등록 (팀 생성)</span>
                                            </label>
                                            {isNewTeam && (
                                                <input
                                                    type="text"
                                                    value={newTeamName}
                                                    onChange={(e) => setNewTeamName(e.target.value)}
                                                    placeholder="팀명 입력"
                                                    className="w-full text-xs px-2 py-1.5 border border-slate-300 rounded"
                                                />
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                            <div className="hidden md:flex col-span-3 md:col-span-2 bg-slate-50 items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200 border-t md:border-t-0">
                                단가
                            </div>
                            <div className="col-span-12 md:col-span-4 p-2 border-t md:border-t-0">
                                <input
                                    type="number"
                                    name="unitPrice"
                                    value={formData.unitPrice || 0}
                                    onChange={handleChange}
                                    placeholder="0"
                                    className="w-full border-slate-200 bg-white rounded focus:ring-1 focus:ring-brand-500 focus:border-brand-500 text-sm py-1.5 px-3 shadow-sm text-right font-mono"
                                />
                            </div>
                        </div>
                    </div>
                </section>

                {/* 3. Financial & Management */}
                <section className="border border-slate-300 rounded-lg overflow-hidden shadow-sm">
                    <div className="bg-slate-800 px-4 py-2.5 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-indigo-400"></span>
                            재무 및 관리 (Financial & Management)
                        </h3>
                    </div>

                    <div className="grid grid-cols-12 text-sm divide-y divide-slate-200 border-t border-slate-200">
                        {/* Salary model */}
                        <div className="col-span-12 grid grid-cols-12">
                            <div className="col-span-3 md:col-span-2 bg-slate-50 flex items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200">
                                지급 구분
                            </div>
                            <div className="col-span-9 md:col-span-10 p-2">
                                <select
                                    name="payType"
                                    value={isPartnerAffiliation ? SUPPORT_PAY_TYPE : (formData.payType || DAILY_PAY_TYPE)}
                                    onChange={handleChange}
                                    disabled={isPartnerAffiliation}
                                    className={`w-full border-slate-200 rounded text-sm py-1.5 px-3 font-medium focus:ring-1 focus:ring-brand-500 focus:border-brand-500 bg-white ${isPartnerAffiliation ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'cursor-pointer'}`}
                                >
                                    <option value={DAILY_PAY_TYPE}>일급제</option>
                                    <option value="주급제">주급제</option>
                                    <option value="월급제">월급제</option>
                                    <option value={SUPPORT_PAY_TYPE}>지원팀</option>
                                    <option value="용역팀">용역팀</option>
                                    <option value="가지급">가지급</option>
                                </select>
                            </div>
                        </div>

                        <div className="col-span-12 grid grid-cols-12">
                            <div className="col-span-3 md:col-span-2 bg-slate-50 flex items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200">
                                직불/위임
                            </div>
                            <div className="col-span-9 md:col-span-10 p-3">
                                <div role="radiogroup" aria-label="직불/위임" className="flex flex-wrap items-center gap-6">
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input
                                            type="radio"
                                            name="laborStatementPayType"
                                            value="direct"
                                            checked={formData.laborStatementPayType === 'direct'}
                                            onChange={handleChange}
                                            className="text-brand-600 focus:ring-brand-500"
                                        />
                                        <span>직불</span>
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input
                                            type="radio"
                                            name="laborStatementPayType"
                                            value="delegate"
                                            checked={formData.laborStatementPayType === 'delegate'}
                                            onChange={handleChange}
                                            className="text-brand-600 focus:ring-brand-500"
                                        />
                                        <span>위임</span>
                                    </label>
                                </div>
                                <p className="mt-2 text-xs text-slate-600">노무비 명세서의 기본 지급 방식으로 사용됩니다.</p>
                            </div>
                        </div>

                        <div className="col-span-12 space-y-4 p-4">
                            <p className="text-xs text-slate-600">계좌정보를 입력한 뒤 아래 {isEditMode ? '변경사항 저장' : '등록 완료'} 버튼을 눌러 주세요.</p>
                            {ACCOUNT_SECTIONS.map(account => <fieldset key={account.label} className="min-w-0 rounded-lg border border-slate-200 px-3 pb-3">
                                <legend className="px-1 font-bold text-slate-800">{account.label} 등록</legend>
                                <p className="mb-3 text-xs text-slate-600">{account.label === '직불용 계좌' && foreignWorker
                                    ? '외국인 작업자는 이름과 예금주가 달라도 저장할 수 있습니다. 예금주는 입력해 주세요.'
                                    : account.description}</p>
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                                    {account.fields.map(field => <label key={field.key} className="min-w-0 text-xs font-semibold text-slate-700">
                                        {field.label}
                                        <input type="text" name={field.key} value={formData[field.key] || ''} onChange={handleChange}
                                            aria-label={`${account.label} ${field.label}`} placeholder={field.label} maxLength={100} autoComplete="off"
                                            inputMode={field.label === '계좌번호' ? 'numeric' : 'text'}
                                            aria-invalid={field.key === 'directPayAccountHolder' && !!directPayError}
                                            aria-describedby={field.key === 'directPayAccountHolder' && directPayError ? directPayErrorId : undefined}
                                            className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm font-normal focus:border-brand-500 focus:ring-1 focus:ring-brand-500" />
                                    </label>)}
                                </div>
                                {account.label === '직불용 계좌' && directPayError && <p id={directPayErrorId} role="alert" className="mt-2 text-sm text-red-700">{directPayError}</p>}
                                <div className="mt-3 flex flex-wrap items-center gap-3">
                                    <button type="button" aria-label={`${account.label} 통장사본 등록·수정`} disabled={isAnalyzing || !formData.name?.trim()}
                                        onClick={() => setAccountPurpose(account.purpose)} className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-700 disabled:opacity-50">
                                        통장사본 첨부·Gemini 등록
                                    </button>
                                    <span className="text-xs text-slate-600">{accountPhotos[account.purpose] === null ? '통장사본 삭제 대기'
                                        : accountPhotos[account.purpose] ? '통장사본 저장 대기'
                                        : formData[workerPhotoField(account.purpose)] ? '통장사본 등록됨' : '통장사본 미등록'}</span>
                                </div>
                                {!formData.name?.trim() && <p className="mt-1 text-xs text-slate-500">작업자 이름을 먼저 입력해 주세요.</p>}
                                {incompletePhotoAccount?.purpose === account.purpose && <p role="alert" className="mt-2 text-sm text-red-700">사진을 저장하려면 은행명·계좌번호·예금주를 모두 확인해 주세요.</p>}
                            </fieldset>)}
                        </div>

                        {/* Row 2: File & Color */}
                        <div className="col-span-12 grid grid-cols-12">
                            <div className="col-span-3 md:col-span-2 bg-slate-50 flex items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200">
                                첨부 파일
                            </div>
                            <div className="col-span-9 md:col-span-4 p-2 border-r border-slate-200 flex flex-col justify-center">
                                <input
                                    type="file"
                                    aria-label="작업자 첨부 파일"
                                    disabled={isAnalyzing}
                                    onChange={handleFileChange}
                                    className="w-full text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-brand-50 file:text-brand-700 hover:file:bg-brand-100 cursor-pointer"
                                />
                                {selectedFile && <p className="mt-1 text-xs text-slate-600 break-all">저장할 사진: {selectedFile.name}</p>}
                            </div>
                            <div className="hidden md:flex col-span-3 md:col-span-2 bg-slate-50 items-center px-4 py-3 font-semibold text-slate-700 border-r border-slate-200 border-t md:border-t-0">
                                작업자 색상
                            </div>
                            <div className="col-span-12 md:col-span-4 p-2 border-t md:border-t-0">
                                <div className="flex items-center gap-3">
                                    <input
                                        type="color"
                                        name="color"
                                        value={formData.color || '#0f766e'}
                                        onChange={handleChange}
                                        className="h-8 w-8 rounded border border-slate-200 cursor-pointer p-0 shadow-sm"
                                    />
                                    <input
                                        type="text"
                                        value={formData.color || ''}
                                        onChange={(e) => setFormData(prev => ({ ...prev, color: e.target.value }))}
                                        placeholder="#0f766e"
                                        className="w-32 border-slate-200 rounded focus:ring-1 focus:ring-brand-500 focus:border-brand-500 text-sm py-1.5 px-3 font-mono shadow-sm"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            </fieldset>

            {accountPurpose && <WorkerAccountRegistrationModal worker={formData as Worker} purpose={accountPurpose}
                onSaved={() => undefined} onClose={() => setAccountPurpose(null)}
                draft={{ photo: accountPhotos[accountPurpose], basicPhoto: accountPhotos.default, onApply: (updates, photo) => {
                    setFormData(previous => ({ ...previous, ...updates }));
                    if (photo !== undefined) setAccountPhotos(previous => ({ ...previous, [accountPurpose]: photo }));
                } }} />}

            {/* Footer */}
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex justify-end gap-3">
                <button
                    type="button"
                    disabled={isSaving}
                    onClick={onCancel}
                    className="px-5 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-white hover:border-slate-300 border border-transparent transition-all"
                >
                    취소
                </button>
                <button
                    type="submit"
                    disabled={isSaving || isAnalyzing || !!accountPurpose || !!directPayError || !!incompletePhotoAccount}
                    className="px-8 py-2.5 rounded-lg text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 shadow-lg hover:shadow-brand-500/30 transition-all transform hover:-translate-y-0.5 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    <FontAwesomeIcon icon={faCheck} />
                    <span>{isSaving ? '저장 중…' : isEditMode ? '변경사항 저장' : '등록 완료'}</span>
                </button>
            </div>
        </form>
    );
};

export default WorkerForm;
