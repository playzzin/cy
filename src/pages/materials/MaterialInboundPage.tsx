import './MaterialWorkspace.css';
import { notice } from '../../utils/toast';
/* Force Re-build: 2025-12-26 11:45 - Fixed Split Layout */
import React, { useState, useEffect } from 'react';
import { createInboundCertificateImageFile, createInboundPhotosPdfFile, downloadInboundFile as downloadGeneratedFile, MAX_INBOUND_CERTIFICATE_PHOTOS } from './materialInboundCertificateExport';
import { useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faSave,
    faRotateRight,
    faFloppyDisk,
    faTrash,
    faEdit,
    faSearch,
    faFileInvoice,
    faDownload,
    faShareNodes,
} from '@fortawesome/free-solid-svg-icons';
import materialService from '../../services/materialService';
import { siteService, Site } from '../../services/siteService';
import { companyService } from '../../services/companyService';
import { settlementTargetService } from '../../services/settlementTargetService';
import { Material, InboundTransaction } from '../../types/materials';
import { useAuth } from '../../contexts/AuthContext';
import { filterCheongyeonMaterialSites } from './materialSiteFilters';
import { handleMaterialQuantityInputKeyDown } from './materialKeyboardNavigation';
import { sortMaterialDisplayRows } from '../../utils/materialOrdering';
import { getMaterialMasterDisplayGroupKey, MaterialMasterDisplayGroupKey } from './materialMasterGrouping';
import MaterialPhotoPicker, {
    deleteUploadedMaterialPhotos,
    MaterialPhotoAttachment,
    MaterialPhotoUpload,
    revokeMaterialPhotoAttachments,
    uploadMaterialPhotoAttachments,
} from './MaterialPhotoPicker';
import MaterialSelectionActionBar, { SelectedMaterial } from './MaterialSelectionActionBar';
import MaterialSearchSelect from './MaterialSearchSelect';
import { useTeamMobile } from '../../components/team-mobile/TeamMobileUI';
import TeamMaterialQuantityList, { matchesMaterialSearch, QUICK_QUANTITY_STEPS } from './TeamMaterialQuantityList';
import MaterialRegistrationHeader from './MaterialRegistrationHeader';
import {
    createInboundCertificateDraftId,
    saveInboundCertificateDraft,
} from './materialInboundCertificateDraftStore';
import {
    buildMaterialRentalCompanyOptions,
    getMaterialRentalCompanyOptionId,
    MaterialRentalCompanyOption,
} from './materialRentalCompanyOptions';

// 임시저장 데이터 타입
type InboundTempData = {
    transactionDate: string;
    siteId: string;
    siteName: string;
    vehicleNumber: string;
    supplier: string;
    rentalCompanyId?: string;
    rentalCompanyName?: string;
    notes?: string;
    quantities: Record<string, number>;
    savedAt: number;
};

type MobileMaterialGroup = MaterialMasterDisplayGroupKey;

const ITEMS_PER_COLUMN = 10;


const createMaterialPhotoBatchId = (transactionType: 'inbound' | 'outbound') =>
    `matphoto_${transactionType}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

const getMaterialChunkGridClass = (chunkCount: number) => {
    if (chunkCount >= 7) return 'grid-cols-7 min-w-[1330px]';
    if (chunkCount === 6) return 'grid-cols-6 min-w-[1140px]';
    if (chunkCount === 5) return 'grid-cols-5 min-w-[950px]';
    if (chunkCount === 4) return 'grid-cols-4 min-w-[760px]';
    if (chunkCount === 3) return 'grid-cols-3 min-w-[570px]';
    if (chunkCount === 2) return 'grid-cols-2 min-w-[380px]';
    return 'grid-cols-1 min-w-[190px]';
};

const getQuantityAccentClasses = (colorClass: string) => {
    if (colorClass === 'slate') {
        return {
            cardActive: 'border-slate-300 bg-slate-50',
            inputActive: 'border-slate-500 text-slate-700 bg-white',
            positiveButton: 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-100 active:bg-slate-200',
            negativeButton: 'border-rose-100 bg-white text-rose-600 hover:border-rose-200 hover:bg-rose-50 active:bg-rose-100',
        };
    }

    return {
        cardActive: 'border-teal-200 bg-teal-50',
        inputActive: 'border-teal-500 text-teal-700 bg-white',
        positiveButton: 'border-teal-200 bg-white text-teal-700 hover:border-teal-300 hover:bg-teal-50 active:bg-teal-100',
        negativeButton: 'border-rose-100 bg-white text-rose-600 hover:border-rose-200 hover:bg-rose-50 active:bg-rose-100',
    };
};

const MaterialInboundPage: React.FC = () => {
    const navigate = useNavigate();
    const teamMobile = useTeamMobile();
    const { currentUser } = useAuth();
    const [initialLoading, setInitialLoading] = useState(true);
    const [directoryReady, setDirectoryReady] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [saving, setSaving] = useState(false);
    const [transactionDate, setTransactionDate] = useState(new Date().toISOString().slice(0, 10));
    const [siteId, setSiteId] = useState('');
    const [siteName, setSiteName] = useState('');
    const [vehicleNumber, setVehicleNumber] = useState('');
    const [supplier, setSupplier] = useState('');
    const [rentalCompanyId, setRentalCompanyId] = useState('');
    const [rentalCompanyName, setRentalCompanyName] = useState('');
    const [notes, setNotes] = useState('');
    const [searchFilter, setSearchFilter] = useState('');

    const [sites, setSites] = useState<Site[]>([]);
    const [rentalCompanies, setRentalCompanies] = useState<MaterialRentalCompanyOption[]>([]);
    const [materials, setMaterials] = useState<Material[]>([]);
    const [quantities, setQuantities] = useState<Record<string, number>>({});
    const [hasTempData, setHasTempData] = useState(false);
    const [mobileMaterialGroup, setMobileMaterialGroup] = useState<MobileMaterialGroup>('dongbari');
    const [mobileSelectedItemName, setMobileSelectedItemName] = useState('');
    const [photoAttachments, setPhotoAttachments] = useState<MaterialPhotoAttachment[]>([]);
    const [photoUploadProgress, setPhotoUploadProgress] = useState<number | null>(null);
    const [sharingCertificate, setSharingCertificate] = useState(false);
    const savingRef = React.useRef(false);

    // 임시저장 데이터 로드
    const loadTempData = () => {
        try {
            const tempDataStr = localStorage.getItem('inbound_temp');
            if (!tempDataStr) return;

            const tempData: InboundTempData = JSON.parse(tempDataStr);

            // 24시간 이상 된 데이터는 정리
            const now = Date.now();
            if (now - tempData.savedAt > 24 * 60 * 60 * 1000) {
                localStorage.removeItem('inbound_temp');
                return;
            }

            // 데이터 복원
            setTransactionDate(tempData.transactionDate);
            setSiteId(tempData.siteId);
            setSiteName(tempData.siteName);
            setVehicleNumber(tempData.vehicleNumber);
            setSupplier(tempData.supplier);
            setRentalCompanyId(tempData.rentalCompanyId || '');
            setRentalCompanyName(tempData.rentalCompanyName || '');
            setNotes(tempData.notes || '');
            setQuantities(tempData.quantities || {});
            setHasTempData(true);

            // Ref도 즉시 동기화 (Strict Mode 대응)
            stateRef.current = {
                transactionDate: tempData.transactionDate,
                siteId: tempData.siteId,
                siteName: tempData.siteName,
                vehicleNumber: tempData.vehicleNumber,
                supplier: tempData.supplier,
                rentalCompanyId: tempData.rentalCompanyId || '',
                rentalCompanyName: tempData.rentalCompanyName || '',
                notes: tempData.notes || '',
                quantities: tempData.quantities || {}
            };

            console.log('[Inbound] 임시저장 데이터를 복원했습니다:', tempData);
        } catch (error) {
            console.error('[Inbound] 임시저장 데이터 로드 실패:', error);
            localStorage.removeItem('inbound_temp');
        }
    };

    // 임시저장 데이터 저장

    // 임시저장 데이터 삭제
    const clearTempData = () => {
        localStorage.removeItem('inbound_temp');
        setHasTempData(false);
    };

    // 최신 상태를 추적하기 위한 Ref
    const stateRef = React.useRef({
        transactionDate,
        siteId,
        siteName,
        vehicleNumber,
        supplier,
        rentalCompanyId,
        rentalCompanyName,
        notes,
        quantities
    });

    // 렌더링마다 Ref 업데이트
    useEffect(() => {
        stateRef.current = {
            transactionDate,
            siteId,
            siteName,
            vehicleNumber,
            supplier,
            rentalCompanyId,
            rentalCompanyName,
            notes,
            quantities
        };
    }, [transactionDate, siteId, siteName, vehicleNumber, supplier, rentalCompanyId, rentalCompanyName, notes, quantities]);

    // 실제 저장 로직 (Ref 기준)
    const performSave = () => {
        try {
            const current = stateRef.current;
            const tempData: InboundTempData = {
                transactionDate: current.transactionDate,
                siteId: current.siteId,
                siteName: current.siteName,
                vehicleNumber: current.vehicleNumber,
                supplier: current.supplier,
                rentalCompanyId: current.rentalCompanyId,
                rentalCompanyName: current.rentalCompanyName,
                notes: current.notes,
                quantities: current.quantities,
                savedAt: Date.now()
            };
            localStorage.setItem('inbound_temp', JSON.stringify(tempData));
            setHasTempData(true);
            console.log('[Inbound] Auto-saved data:', tempData);
        } catch (error) {
            console.error('[Inbound] Temp save failed:', error);
        }
    };

    useEffect(() => {
        loadTempData();

        // 브라우저 종료/새로고침 시 저장
        const handleBeforeUnload = () => {
            performSave();
        };
        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
            // 컴포넌트 언마운트(페이지 이동) 시 저장
            performSave();
        };
    }, []);

    // 자동 저장 (Debounce)
    useEffect(() => {
        const timer = setTimeout(() => {
            performSave();
        }, 1000);

        return () => clearTimeout(timer);
    }, [transactionDate, siteId, siteName, vehicleNumber, supplier, rentalCompanyId, rentalCompanyName, notes, quantities]);

    useEffect(() => {
        let active = true;
        const failed = () => { if (active) setLoadError(true); };
        materialService.getUniqueMaterialsForSelection().then(materialsData => {
            if (!active) return;
            setMaterials(materialsData);
            // Keep restored quantities only for materials that can still be selected.
            setQuantities((prev) => {
                const validIds = new Set(materialsData.map((m) => m.id));
                return Object.fromEntries(Object.entries(prev).filter(([id]) => validIds.has(id)));
            });
            setInitialLoading(false);
        }).catch(failed);
        Promise.all([siteService.getSites(), companyService.getCompanies(), settlementTargetService.getTargets().catch(() => [])])
            .then(([sitesData, companiesData, settlementTargetsData]) => {
                if (!active) return;
                setSites(filterCheongyeonMaterialSites(sitesData));
                setRentalCompanies(buildMaterialRentalCompanyOptions(companiesData, settlementTargetsData));
                setDirectoryReady(true);
            }).catch(failed);
        return () => { active = false; };
    }, [loadAttempt]);

    const handleSiteChange = (selectedSiteId: string) => {
        setSiteId(selectedSiteId);
        const site = sites.find(s => s.id === selectedSiteId);
        setSiteName(site?.name || '');
    };

    const handleRentalCompanyChange = (selectedCompanyId: string) => {
        setRentalCompanyId(selectedCompanyId);
        const company = rentalCompanies.find((row) => getMaterialRentalCompanyOptionId(row) === selectedCompanyId);
        setRentalCompanyName(company?.name || '');
    };

    useEffect(() => {
        if (!rentalCompanyId) return;
        const company = rentalCompanies.find((row) => getMaterialRentalCompanyOptionId(row) === rentalCompanyId);
        if (company?.name && company.name !== rentalCompanyName) {
            setRentalCompanyName(company.name);
        }
    }, [rentalCompanyId, rentalCompanyName, rentalCompanies]);

    const handleQuantityChange = (materialId: string, value: string) => {
        const numValue = Math.max(0, parseInt(value, 10) || 0);
        setQuantities(prev => ({
            ...prev,
            [materialId]: numValue
        }));
    };

    const handleQuantityStep = (materialId: string, step: number) => {
        setQuantities(prev => ({
            ...prev,
            [materialId]: Math.max(0, (prev[materialId] || 0) + step)
        }));
    };

    const handleSave = async () => {
        if (!directoryReady || loadError) return;
        if (!siteId) {
            alert('현장을 선택하세요.');
            return;
        }
        if (!sites.some((site) => site.id === siteId)) {
            alert('(주)청연이엔지 소속 현장만 선택할 수 있습니다.');
            return;
        }

        const transactions: Array<Omit<InboundTransaction, 'id' | 'createdAt' | 'updatedAt'>> = [];

        const resolvedSiteName = siteName || sites.find(s => s.id === siteId)?.name || '';
        Object.entries(quantities).forEach(([materialId, quantity]) => {
            if (quantity > 0) {
                const material = materials.find(m => m.id === materialId);
                if (material) {
                    transactions.push({
                        transactionDate,
                        siteId,
                        siteName: String(resolvedSiteName || '').trim(),
                        vehicleNumber: vehicleNumber || '',
                        materialId: material.id,
                        materialKey: material.materialKey,
                        category: String(material.category || '').trim(),
                        itemName: String(material.itemName || '').trim(),
                        spec: String(material.spec || '').trim(),
                        quantity,
                        unit: String(material.unit || '').trim(),
                        supplier: supplier || '',
                        rentalCompanyId: rentalCompanyId || '',
                        rentalCompanyName: rentalCompanyName || '',
                        notes: notes.trim(),
                        registeredBy: currentUser?.uid || '',
                        registeredByName: currentUser?.displayName || currentUser?.email || '관리자'
                    });
                }
            }
        });

        if (transactions.length === 0) {
            alert('입고할 자재를 입력하세요.');
            return;
        }

        if (savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        const job = notice.begin(photoAttachments.length ? '자재 사진 업로드 중' : '입고 등록 중', photoAttachments.length ? 0 : 350);
        let uploadedPhotos: MaterialPhotoUpload[] = [];
        try {
            setPhotoUploadProgress(photoAttachments.length > 0 ? 0 : null);
            uploadedPhotos = await uploadMaterialPhotoAttachments({
                photos: photoAttachments,
                transactionType: 'inbound',
                transactionDate,
                siteId,
                onProgress: percent => {
                    setPhotoUploadProgress(percent);
                    job.update('자재 사진 업로드 중', percent);
                },
            });
            const photoBatchId = uploadedPhotos.length > 0 ? createMaterialPhotoBatchId('inbound') : undefined;
            const photoBatch = photoBatchId
                ? {
                    id: photoBatchId,
                    transactionType: 'inbound' as const,
                    transactionDate,
                    siteId,
                    rentalCompanyId: rentalCompanyId || undefined,
                    rentalCompanyName: rentalCompanyName || undefined,
                    photoCount: uploadedPhotos.length,
                    photos: uploadedPhotos,
                    createdBy: currentUser?.uid || '',
                    createdByName: currentUser?.displayName || currentUser?.email || 'admin',
                }
                : undefined;

            const payload = transactions.map((transaction) => ({
                ...transaction,
                ...(photoBatch ? { photoBatchId: photoBatch.id, photoCount: photoBatch.photoCount } : {}),
            }));

            job.update('입고 내역 저장 중');
            await materialService.addInboundTransactionsBatch(payload, photoBatch);
            job.finish('success', `입고 ${transactions.length}건${uploadedPhotos.length ? ' · 사진 ' + uploadedPhotos.length + '장' : ''} 등록 완료`, {
                action: { label: '입출고 내역', run: () => navigate('/materials/transactions') }
            });
            // 저장 성공 후 임시저장 데이터 삭제
            clearTempData();
            handleReset();
        } catch (error) {
            console.error('Failed to save inbound transactions:', error);
            job.finish('error', '입고 등록에 실패했습니다. 입력한 내역과 사진을 확인해 주세요.');
            if (uploadedPhotos.length > 0) {
                await deleteUploadedMaterialPhotos(uploadedPhotos);
            }
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    };

    const handleReset = () => {
        setQuantities({});
        setVehicleNumber('');
        setSupplier('');
        setRentalCompanyId('');
        setRentalCompanyName('');
        setNotes('');
        revokeMaterialPhotoAttachments(photoAttachments);
        setPhotoAttachments([]);
        setPhotoUploadProgress(null);
        // 리셋 시 임시저장 데이터도 삭제
        clearTempData();
    };



    // --- Data Processing for Layout ---
    // 1. Consolidate into Dongbari vs Scaffolding vs Others
    const dongbariList: Material[] = [];
    const scaffoldingList: Material[] = [];
    const otherList: Material[] = [];

    materials.forEach(m => {
        if (!(quantities[m.id] > 0) && !matchesMaterialSearch(m, searchFilter)) return;

        const groupKey = getMaterialMasterDisplayGroupKey(m);

        // 1. Right Column: SCAFFOLDING (비계)
        if (groupKey === 'scaffolding') {
            scaffoldingList.push(m);
        }
        // Dongbari (동바리) and Support (서포트)
        else if (groupKey === 'dongbari') {
            dongbariList.push(m);
        }
        // 3. Others
        else {
            otherList.push(m);
        }
    });

    const selectedItemCount = Object.values(quantities).filter(quantity => quantity > 0).length;
    const selectedQuantityTotal = Object.values(quantities).reduce(
        (sum, quantity) => sum + (quantity > 0 ? quantity : 0),
        0
    );
    const selectedMaterials: SelectedMaterial[] = sortMaterialDisplayRows(
        materials
            .map((material) => ({
                ...material,
                quantity: quantities[material.id] || 0,
            }))
            .filter((material) => material.quantity > 0)
    );
    const selectionActionDetails = [
        { label: '입고일자', value: transactionDate },
        { label: '현장', value: siteName },
        { label: '차량번호', value: vehicleNumber },
        { label: '임대사', value: rentalCompanyName },
    ];

    const createCurrentInboundCertificateFile = async (): Promise<File | null> => {
        if (!siteId) {
            alert('현장을 선택하세요.');
            return null;
        }
        if (selectedMaterials.length === 0) {
            alert('입고증에 넣을 자재 수량을 입력하세요.');
            return null;
        }

        return createInboundCertificateImageFile({
            transactionDate,
            siteName: siteName || sites.find((site) => site.id === siteId)?.name || '',
            siteAddress: sites.find(site => site.id === siteId)?.address || '',
            rentalCompanyAddress: rentalCompanies.find(company => getMaterialRentalCompanyOptionId(company) === rentalCompanyId)?.address || '',
            vehicleNumber,
            rentalCompanyName,
            registeredByName: currentUser?.displayName || currentUser?.email || '관리자',
            items: selectedMaterials,
        });
    };

    const handleOpenInboundCertificatePage = () => {
        if (!siteId) {
            alert('현장을 선택하세요.');
            return;
        }
        if (selectedMaterials.length === 0) {
            alert('입고증에 넣을 자재 수량을 입력하세요.');
            return;
        }

        const draftId = createInboundCertificateDraftId();
        saveInboundCertificateDraft({
            id: draftId,
            transactionDate,
            siteId,
            siteName: siteName || sites.find((site) => site.id === siteId)?.name || '',
            siteAddress: sites.find(site => site.id === siteId)?.address || '',
            rentalCompanyAddress: rentalCompanies.find(company => getMaterialRentalCompanyOptionId(company) === rentalCompanyId)?.address || '',
            vehicleNumber,
            supplier,
            rentalCompanyName,
            registeredByName: currentUser?.displayName || currentUser?.email || '관리자',
            items: selectedMaterials,
            photos: photoAttachments.map((photo) => ({
                id: photo.id,
                file: photo.file,
                source: photo.source,
            })),
            createdAt: Date.now(),
        });

        navigate(`/materials/inbound-certificate?draftId=${encodeURIComponent(draftId)}`);
    };

    const handleDownloadInboundCertificate = async () => {
        setSharingCertificate(true);
        try {
            const file = await createCurrentInboundCertificateFile();
            if (!file) return;
            downloadGeneratedFile(file);
        } catch (error) {
            console.error('Failed to download inbound certificate:', error);
            alert('입고증 이미지를 만들지 못했습니다.');
        } finally {
            setSharingCertificate(false);
        }
    };

    const handleDownloadInboundPhotos = async () => {
        setSharingCertificate(true);
        try {
            downloadGeneratedFile(await createInboundPhotosPdfFile({ transactionDate, siteName, vehicleNumber, photos: photoAttachments }));
        } catch (error) {
            console.error('Failed to download inbound photos:', error);
            alert(error instanceof Error ? error.message : '첨부사진을 저장하지 못했습니다.');
        } finally { setSharingCertificate(false); }
    };

    const handleShareInboundCertificate = async () => {
        setSharingCertificate(true);
        try {
            const certificateFile = await createCurrentInboundCertificateFile();
            if (!certificateFile) return;

            const shareFiles = [certificateFile];
            const shareTitle = '자재 입고증';
            const shareText = `${transactionDate} ${siteName || '현장'} 자재 입고증`;
            const shareTarget = navigator as any;

            if (shareTarget.canShare?.({ files: shareFiles })) {
                await shareTarget.share({ title: shareTitle, text: shareText, files: shareFiles });
                return;
            }

            if (shareTarget.canShare?.({ files: [certificateFile] })) {
                await shareTarget.share({ title: shareTitle, text: shareText, files: [certificateFile] });
                return;
            }

            downloadGeneratedFile(certificateFile);
            alert('이 브라우저에서는 파일 공유를 지원하지 않아 입고증 이미지를 저장했습니다.');
        } catch (error: any) {
            if (error?.name !== 'AbortError') {
                console.error('Failed to share inbound certificate:', error);
                alert('입고증 공유에 실패했습니다.');
            }
        } finally {
            setSharingCertificate(false);
        }
    };

    const mobileGroupOptions = [
        { key: 'dongbari' as const, title: '동바리', items: dongbariList, colorClass: 'teal' },
        { key: 'scaffolding' as const, title: '비계', items: scaffoldingList, colorClass: 'teal' },
        { key: 'other' as const, title: '기타', items: otherList, colorClass: 'slate' },
    ];
    const activeMobileGroup = mobileGroupOptions.find((option) => option.key === mobileMaterialGroup && option.items.length > 0)
        || mobileGroupOptions.find((option) => option.items.length > 0);

    // Helper to render a "Section" (Card)
    const renderSection = (title: string, items: Material[], colorClass = 'teal', sectionIndex = 0) => {
        if (items.length === 0) return null;

        const sortedItems = sortMaterialDisplayRows(items);

        // 10 rows per chunk lets 70 items render as 7 compact columns on one line.
        const chunks: Material[][] = [];
        for (let i = 0; i < sortedItems.length; i += ITEMS_PER_COLUMN) {
            chunks.push(sortedItems.slice(i, i + ITEMS_PER_COLUMN));
        }
        const accentClasses = getQuantityAccentClasses(colorClass);

        return (
            <div
                className="material-catalog-group bg-slate-50 rounded-xl border border-slate-200 overflow-hidden mb-6 h-full"
                data-material-nav-section="true"
                data-section-index={sectionIndex}
                role="region"
                aria-label={`${title} 자재`}
            >
                <header className={`bg-${colorClass}-50/50 px-4 py-3 border-b border-${colorClass}-100 flex justify-between items-center`}>
                    <h3 className="font-bold text-slate-700 flex items-center gap-2">
                        <span className={`bg-${colorClass}-500 w-2 h-6 rounded-sm`}></span>
                        {title}
                    </h3>
                    <div className={`text-xs text-${colorClass}-600 font-medium bg-white px-2 py-1 rounded border border-${colorClass}-100`}>
                        {items.length} 품목
                    </div>
                </header>

                <div className="space-y-2 p-2 md:hidden">
                    {(() => {
                        const groupedItems = sortedItems.reduce<Array<{ itemName: string; materials: Material[] }>>((groups, material) => {
                            const group = groups.find((candidate) => candidate.itemName === material.itemName);
                            if (group) {
                                group.materials.push(material);
                            } else {
                                groups.push({ itemName: material.itemName, materials: [material] });
                            }
                            return groups;
                        }, []);
                        const itemGroups = groupedItems.map((group) => ({
                            ...group,
                            quantityTotal: group.materials.reduce((sum, material) => sum + (quantities[material.id] || 0), 0),
                        }));
                        const activeItemGroup = itemGroups.find((group) => group.itemName === mobileSelectedItemName)
                            || itemGroups.find((group) => group.quantityTotal > 0)
                            || itemGroups[0];

                        return (
                            <>
                                <div className="rounded-lg border border-teal-100 bg-white p-1.5 shadow-sm">
                                    <div className="mb-1 flex items-center justify-between px-0.5">
                                        <div className="text-[10px] font-bold text-slate-500">품목 선택</div>
                                        <div className="text-[10px] font-bold text-teal-700">{itemGroups.length}개 품목</div>
                                    </div>
                                    <div className="grid max-h-40 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
                                        {itemGroups.map((group) => {
                                            const active = activeItemGroup?.itemName === group.itemName;
                                            return (
                                                <button
                                                    key={group.itemName}
                                                    type="button"
                                                    onClick={() => setMobileSelectedItemName(group.itemName)}
                                                    className={`rounded-md border px-2 py-1.5 text-left transition ${active
                                                        ? 'border-teal-500 bg-teal-50 text-teal-800 shadow-sm'
                                                        : group.quantityTotal > 0
                                                            ? 'border-teal-200 bg-teal-50/60 text-teal-800'
                                                            : 'border-slate-200 bg-white text-slate-700'
                                                        }`}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="truncate text-sm font-bold">{group.itemName}</span>
                                                        {group.quantityTotal > 0 && (
                                                            <span className="shrink-0 rounded bg-teal-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                                                                {group.quantityTotal}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] font-medium text-slate-500">{group.materials.length} 규격</div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {activeItemGroup && (
                                    <div className={`rounded-lg border p-2.5 shadow-sm ${activeItemGroup.quantityTotal > 0 ? accentClasses.cardActive : 'border-teal-200 bg-white'}`}>
                                        <div className="mb-2 flex items-center justify-between rounded-md bg-teal-50 px-2 py-2 text-teal-900">
                                            <div className="truncate text-base font-bold">{activeItemGroup.itemName}</div>
                                            <div className="shrink-0 text-xs font-bold">{activeItemGroup.materials.length} 규격 / {activeItemGroup.quantityTotal}</div>
                                        </div>
                                        <div className="rounded-lg border border-slate-200 bg-white">
                                            <div className="grid grid-cols-[1fr_0.45fr_0.7fr] border-b border-slate-200 bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-slate-500">
                                                <span>규격</span>
                                                <span className="text-center">단위</span>
                                                <span className="text-center">수량</span>
                                            </div>
                                            <div className="max-h-[52vh] overflow-y-auto divide-y divide-slate-100">
                                                {activeItemGroup.materials.map((material) => {
                                                    const qty = quantities[material.id] || 0;
                                                    return (
                                                        <div key={material.id} className={`p-2 ${qty > 0 ? 'bg-teal-50/70' : 'bg-white'}`}>
                                                            <div className="grid grid-cols-[1fr_0.45fr_0.7fr] items-center gap-2">
                                                                <div className="truncate text-base font-bold text-slate-800">{material.spec}</div>
                                                                <div className="text-center text-base font-bold text-slate-700">{material.unit}</div>
                                                                <input
                                                                    type="number"
                                                                    inputMode="numeric"
                                                                    value={qty || ''}
                                                                    onChange={(e) => handleQuantityChange(material.id, e.target.value)}
                                                                    onKeyDown={handleMaterialQuantityInputKeyDown}
                                                                    placeholder="0"
                                                                    className={`h-11 w-full rounded-lg border px-1 text-center text-lg font-bold outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${qty > 0
                                                                        ? accentClasses.inputActive
                                                                        : 'border-slate-200 bg-slate-50 text-slate-500 focus:border-teal-500 focus:bg-white focus:text-slate-800'
                                                                        }`}
                                                                    onFocus={(e) => e.target.select()}
                                                                />
                                                            </div>
                                                            <div className="mt-2 grid grid-cols-6 gap-1.5">
                                                                {QUICK_QUANTITY_STEPS.map((step) => (
                                                                    <button
                                                                        key={step}
                                                                        type="button"
                                                                        disabled={step < 0 && qty <= 0}
                                                                        onClick={() => handleQuantityStep(material.id, step)}
                                                                        className={`h-10 touch-manipulation rounded-md border text-xs font-bold shadow-sm transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${step > 0 ? accentClasses.positiveButton : accentClasses.negativeButton}`}
                                                                    >
                                                                        {step > 0 ? `+${step}` : step}
                                                                    </button>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </>
                        );
                    })()}
                </div>

                <div className="hidden overflow-x-auto md:block">
                    <div className={`p-2 grid ${getMaterialChunkGridClass(chunks.length)} gap-1.5 items-start`}>
                        {chunks.map((chunk, chunkIndex) => (
                            <div key={chunkIndex} className="bg-white rounded-md border border-slate-200 overflow-hidden shadow-sm">
                                <table className="w-full table-fixed text-[11px] leading-tight">
                                    <colgroup>
                                        <col />
                                        <col className="w-11" />
                                        <col className="w-8" />
                                    </colgroup>
                                    <thead className="bg-slate-50 border-b border-slate-200">
                                        <tr>
                                            <th className="px-1.5 py-1.5 text-left font-bold text-slate-500 uppercase whitespace-nowrap">품명/규격</th>
                                            <th className="px-0.5 py-1.5 text-center font-bold text-slate-500 uppercase whitespace-nowrap">수량</th>
                                            <th className="px-0.5 py-1.5 text-center font-bold text-slate-500 uppercase whitespace-nowrap">단위</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {chunk.map((material, rowIndex) => {
                                            const qty = quantities[material.id] || 0;
                                            return (
                                                <tr key={material.id} className={`transition-colors ${qty > 0 ? `bg-${colorClass}-50` : 'hover:bg-slate-50'}`}>
                                                    <td className="px-1.5 py-1" title={`${material.itemName} ${material.spec}`}>
                                                        <div className="flex min-w-0 items-center gap-0.5 whitespace-nowrap">
                                                            <span className="min-w-0 truncate text-slate-500">{material.itemName}</span>
                                                            <span className="shrink-0 text-slate-300">/</span>
                                                            <span className="shrink-0 font-bold text-slate-700">{material.spec}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-0.5 py-0.5 text-center">
                                                        <input
                                                            type="number"
                                                            value={qty || ''}
                                                            onChange={(e) => handleQuantityChange(material.id, e.target.value)}
                                                            onKeyDown={handleMaterialQuantityInputKeyDown}
                                                            data-material-nav="true"
                                                            data-section-index={sectionIndex}
                                                            data-column-index={chunkIndex}
                                                            data-row-index={rowIndex}
                                                            placeholder="0"
                                                            className={`h-6 w-full border rounded px-0.5 text-center font-bold text-xs transition-all outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${qty > 0
                                                                ? `border-${colorClass}-500 text-${colorClass}-700 bg-white`
                                                                : `border-slate-200 bg-slate-50 text-slate-400 focus:bg-white focus:border-${colorClass}-500 focus:text-slate-800`
                                                                }`}
                                                            onFocus={(e) => e.target.select()}
                                                        />
                                                    </td>
                                                    <td className="px-0.5 py-0.5 text-center text-[10px] text-slate-400 font-medium whitespace-nowrap">
                                                        {material.unit}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    };

    if (loadError) return <div role="alert" className="p-8 text-center">
        <p>입고 자료를 불러오지 못했습니다.</p>
        <button type="button" className="mt-2 rounded border px-3 py-2" onClick={() => {
            setLoadError(false);
            setInitialLoading(true);
            setDirectoryReady(false);
            setLoadAttempt(attempt => attempt + 1);
        }}>다시 불러오기</button>
    </div>;
    if (initialLoading) return <div className="p-8 text-center">데이터 로딩 중...</div>;

    const photoControls = <MaterialPhotoPicker
        photos={photoAttachments}
        onPhotosChange={setPhotoAttachments}
        tone="teal"
        maxPhotos={MAX_INBOUND_CERTIFICATE_PHOTOS}
        disabled={saving}
        uploadProgress={photoUploadProgress}
        compact
        leadingActions={<>
            <button type="button" onClick={() => navigate('/materials/transactions')}
                className="border border-slate-300 text-slate-600 hover:bg-slate-50">
                <FontAwesomeIcon icon={faEdit} /> 수정
            </button>
            <MaterialSelectionActionBar materials={selectedMaterials} tone="teal"
                title="입고 등록 품목" details={selectionActionDetails} />
            <button type="button" onClick={handleReset} disabled={saving}
                className="bg-slate-200 text-slate-700 hover:bg-slate-300 disabled:opacity-50">
                <FontAwesomeIcon icon={faRotateRight} /> 초기화
            </button>
        </>}
        trailingActions={<>
            <button type="button" onClick={handleOpenInboundCertificatePage}
                disabled={!directoryReady || sharingCertificate || selectedMaterials.length === 0}
                className="border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50">
                <FontAwesomeIcon icon={faFileInvoice} /> 입고증 페이지
            </button>
            <button type="button" onClick={handleDownloadInboundCertificate}
                disabled={!directoryReady || sharingCertificate || selectedMaterials.length === 0}
                className="border border-teal-200 bg-white text-teal-700 hover:bg-teal-50 disabled:opacity-50">
                <FontAwesomeIcon icon={faDownload} /> 입고증 저장
            </button>
            <button type="button" onClick={handleDownloadInboundPhotos}
                disabled={!directoryReady || sharingCertificate || photoAttachments.length === 0}
                title="첨부사진 최대 40장을 A4 최대 2장으로 저장"
                className="border border-teal-200 bg-white text-teal-700 hover:bg-teal-50 disabled:opacity-50">
                <FontAwesomeIcon icon={faDownload} /> 사진 PDF 저장
            </button>
            <button type="button" onClick={handleShareInboundCertificate}
                disabled={!directoryReady || sharingCertificate || selectedMaterials.length === 0}
                className="bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
                <FontAwesomeIcon icon={faShareNodes} />
                {sharingCertificate ? '준비 중...' : '카카오톡 공유'}
            </button>
        </>}
    />;
    const transportFields = <>
        <div className="material-registration-header__field material-registration-header__vehicle">
            <label htmlFor="inbound-vehicle">차량번호</label>
            <input id="inbound-vehicle" value={vehicleNumber} onChange={event => setVehicleNumber(event.target.value)} placeholder="12가3456" />
        </div>
        <div className="material-registration-header__field material-registration-header__rental">
            <label htmlFor="inbound-rental">임대사</label>
            <MaterialSearchSelect id="inbound-rental" label="임대사" value={rentalCompanyId} selectedName={rentalCompanyName}
                options={rentalCompanies} placeholder={directoryReady ? '임대사명 검색' : '임대사 불러오는 중…'} onChange={handleRentalCompanyChange} disabled={saving || !directoryReady} />
        </div>
    </>;

    return (
        <div className="material-page material-page--inbound mx-auto w-full max-w-[calc(100vw-30px)] space-y-3 overflow-x-hidden p-3 sm:max-w-[2100px] sm:p-4">
            <MaterialRegistrationHeader
                kind="inbound"
                saving={saving}
                saveDisabled={!directoryReady}
                onSave={handleSave}
                additionalControls={teamMobile ? null : photoControls}
            >
                <div className="material-registration-header__field">
                    <label htmlFor="inbound-date">입고일자 *</label>
                    <input id="inbound-date" type="date" value={transactionDate} onChange={event => setTransactionDate(event.target.value)} />
                </div>
                <div className="material-registration-header__field">
                    <label htmlFor="inbound-site">현장 선택</label>
                    <MaterialSearchSelect id="inbound-site" label="현장 선택" value={siteId} selectedName={siteName}
                        options={sites.map(site => ({ id: site.id, name: site.name, description: site.address || site.code, keywords: site.code }))}
                        placeholder={directoryReady ? '현장명 검색' : '현장 불러오는 중…'} onChange={handleSiteChange} disabled={saving || !directoryReady} />
                </div>
                {!teamMobile && transportFields}
            </MaterialRegistrationHeader>

            <section className="material-panel rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4" aria-label="자재 선택">
                {teamMobile ? <TeamMaterialQuantityList materials={materials} quantities={quantities} search={searchFilter}
                    onSearch={setSearchFilter} onQuantity={handleQuantityChange} onStep={handleQuantityStep} /> : <>
                        <div className="material-catalog-search mb-5 hidden flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between md:flex">
                            <div className="relative flex-1">
                                <FontAwesomeIcon icon={faSearch} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="search"
                                    value={searchFilter}
                                    onChange={(e) => setSearchFilter(e.target.value)}
                                    placeholder="품명, 규격, 분류 검색"
                                    className="w-full rounded-lg border border-slate-300 bg-white py-3 pl-10 pr-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                                <div className="material-selection-stat rounded-lg border border-teal-100 bg-white px-3 py-2 text-center">
                                    <div className="text-[11px] font-bold text-slate-400">선택 품목</div>
                                    <strong>{selectedItemCount}개</strong>
                                </div>
                                <div className="material-selection-stat rounded-lg border border-teal-100 bg-white px-3 py-2 text-center">
                                    <div className="text-[11px] font-bold text-slate-400">총 수량</div>
                                    <strong>{selectedQuantityTotal}</strong>
                                </div>
                            </div>
                        </div>

                        <div className="mb-4 space-y-3 md:hidden">
                            <div className="relative">
                                <FontAwesomeIcon icon={faSearch} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="search"
                                    value={searchFilter}
                                    onChange={(e) => setSearchFilter(e.target.value)}
                                    placeholder="품명, 규격 검색"
                                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                                />
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                                <div className="mb-2 text-[11px] font-bold text-slate-500">1단계: 분류 선택</div>
                                <div role="group" aria-label="자재 분류" className="grid grid-cols-3 gap-2">
                                    {mobileGroupOptions.map((option) => {
                                        const active = activeMobileGroup?.key === option.key;
                                        return (
                                            <button
                                                key={option.key}
                                                type="button"
                                                onClick={() => setMobileMaterialGroup(option.key)}
                                                aria-pressed={active}
                                                disabled={option.items.length === 0}
                                                className={`rounded-lg border px-3 py-2 text-left transition disabled:opacity-40 ${active
                                                    ? 'border-teal-500 bg-white text-teal-700 shadow-sm'
                                                    : 'border-slate-200 bg-white text-slate-600'
                                                    }`}
                                            >
                                                <div className="text-sm font-bold">{option.title}</div>
                                                <div className="mt-0.5 text-xs text-slate-500">{option.items.length} 품목</div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            <div className="text-[11px] font-bold text-slate-500">
                                2단계: 품목 선택 후 규격별 수량 입력
                            </div>
                        </div>

                        {/* 동바리 → 비계 → 기타 순서로 표시 */}
                        <div className="mb-6 md:hidden">
                            {activeMobileGroup
                                ? renderSection(activeMobileGroup.title, activeMobileGroup.items, activeMobileGroup.colorClass, mobileGroupOptions.findIndex((option) => option.key === activeMobileGroup.key))
                                : (
                                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                                        표시할 자재가 없습니다.
                                    </div>
                                )}
                        </div>
                        <div className="mb-6 hidden flex-col gap-6 md:flex">
                            <div className="w-full">
                                {renderSection('동바리', dongbariList, 'teal', 0)}
                            </div>

                            <div className="w-full">
                                {renderSection('비계', scaffoldingList, 'teal', 1)}
                            </div>

                            {/* Others */}
                            {otherList.length > 0 && (
                                <div className="w-full">
                                    {renderSection('기타', otherList, 'slate', 2)}
                                </div>
                            )}
                        </div>
                </>}
                {teamMobile && <details className="team-material-extras">
                    <summary>차량·거래 정보 및 사진·문서·공유{photoAttachments.length > 0 && ` · 사진 ${photoAttachments.length}장`}</summary>
                    <div className="material-registration-header__fields">{transportFields}</div>
                    {photoControls}
                </details>}
                <div className="material-notes mb-6 mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <label htmlFor="inbound-notes" className="block text-sm font-bold text-slate-700">
                        비고
                    </label>
                    <textarea
                        id="inbound-notes"
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        rows={3}
                        placeholder="입고 등록에 남길 비고를 입력하세요"
                        className="mt-2 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                    />
                </div>
                {/* 임시저장 안내 */}
                {hasTempData && (
                    <div className="bg-teal-50 border border-teal-200 rounded-lg p-4 mb-6">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-start gap-2 sm:items-center">
                                <FontAwesomeIcon icon={faFloppyDisk} className="text-teal-600" />
                                <span className="text-teal-800 font-medium">
                                    임시저장된 데이터가 있습니다. 마지막 저장: {new Date(
                                        JSON.parse(localStorage.getItem('inbound_temp') || '{}').savedAt || Date.now()
                                    ).toLocaleString('ko-KR')}
                                </span>
                            </div>
                            <button
                                onClick={() => {
                                    if (window.confirm('임시저장된 데이터를 삭제하시겠습니까?')) {
                                        clearTempData();
                                        handleReset();
                                    }
                                }}
                                className="self-end text-teal-600 hover:text-teal-800 transition-colors sm:self-auto"
                            >
                                <FontAwesomeIcon icon={faTrash} />
                            </button>
                        </div>
                    </div>
                )}

                {/* 액션 버튼 */}
                <div className="sticky bottom-0 z-20 -mx-3 -mb-3 mt-6 border-t border-slate-200 bg-white/95 p-3 backdrop-blur sm:static sm:mx-0 sm:mb-0 sm:mt-8 sm:flex sm:justify-end sm:gap-3 sm:bg-transparent sm:p-0 sm:pt-6 sm:backdrop-blur-0">
                    <div className="mb-2 flex items-center justify-between rounded-lg bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800 sm:hidden" aria-live="polite">
                        <span className="truncate">{siteName || '현장을 선택하세요'}</span>
                        <span className="shrink-0">{selectedItemCount}개 · 총 {selectedQuantityTotal}</span>
                    </div>
                    <div className="flex gap-2 sm:contents">
                    <button
                        onClick={() => window.history.back()}
                        className="hidden px-6 py-3 rounded-xl border border-slate-300 text-slate-600 font-bold hover:bg-slate-50 hover:text-slate-800 transition-colors sm:block"
                    >
                        취소
                    </button>
                    <button
                        onClick={handleReset}
                        disabled={saving}
                        className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-200 px-4 py-3 font-bold text-slate-700 transition hover:bg-slate-300 disabled:opacity-50 sm:flex-none sm:px-6"
                    >
                        <FontAwesomeIcon icon={faRotateRight} />
                        초기화
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={saving || !directoryReady}
                        className="flex flex-[1.4] items-center justify-center rounded-xl bg-teal-600 px-4 py-3 font-bold text-white shadow-lg shadow-teal-200 transition hover:bg-teal-700 hover:shadow-teal-300 active:translate-y-0 disabled:opacity-50 sm:flex-none sm:px-8"
                    >
                        {saving ? '저장 중...' : '입고 완료'}
                    </button>
                    </div>
                </div>
            </section>
        </div>
    );
};

export default MaterialInboundPage;
