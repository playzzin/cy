import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useMasterData } from '../../contexts/MasterDataContext';
import CompanyTeamSelector from '../../components/common/CompanyTeamSelector';
import { HotTable } from '@handsontable/react';
import { registerAllModules } from 'handsontable/registry';
import 'handsontable/dist/handsontable.full.min.css';
import Handsontable from 'handsontable';
import { freelancerService } from '../../services/freelancerService';
import { buildFreelancerTaxExcelRows } from '../../utils/freelancerTaxExcel';
import { freelancerReportRowKey } from '../../utils/freelancerYearlyData';
import { FreelancerPaymentConflictError, isFreelancerPaymentField, type FreelancerPaymentEdit, type FreelancerPaymentField } from '../../types/freelancer';
import { employmentToday } from '../../utils/workerEmploymentPeriod';
import { buildFreelancerTeamHistory, freelancerTeamBackground } from '../../utils/freelancerTeamHistory';
import type { FreelancerTeamHistory } from '../../utils/freelancerTeamHistory';
import { normalizeHexColor } from '../../utils/color';
import FreelancerTeamHistoryDialog from './FreelancerTeamHistoryDialog';

import { addYears, subYears } from 'date-fns';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronLeft, faChevronRight, faFileExcel, faSave, faSpinner, faUsers } from '@fortawesome/free-solid-svg-icons';
import Swal from 'sweetalert2';
import './FreelancerPage.css';

import { registerLanguageDictionary, koKR } from 'handsontable/i18n';

// Register all Handsontable modules
registerAllModules();

// Register Korean language dictionary for better IME support
registerLanguageDictionary(koKR);

const freelancerAccentColor = (team: { name: string; color?: string }, index: number): string =>
    normalizeHexColor(freelancerTeamBackground(team, index).match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i)?.[0]);

const getGridNo = (row: { gridNo?: unknown }) => {
    const no = Number(row.gridNo);
    return Number.isSafeInteger(no) && no > 0 ? no : 0;
};

const FreelancerPage: React.FC = () => {
    const [currentDate, setCurrentDate] = useState(new Date());
    const [allFreelancers, setAllFreelancers] = useState<any[]>([]);
    const [displayData, setDisplayData] = useState<any[]>([]);
    const [historyDetails, setHistoryDetails] = useState<{ name: string; teamId: string; history: FreelancerTeamHistory } | null>(null);
    const [editedTeamHistory, setEditedTeamHistory] = useState<Map<string, FreelancerTeamHistory> | null>(null);
    const historyRefreshFrame = useRef<number | null>(null);
    const EXTRA_EDIT_ROWS = 10;
    const { teams: masterTeams, companies: masterCompanies, loading: masterLoading } = useMasterData();
    const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
    const [reportTeams, setReportTeams] = useState<Array<{ id: string; name: string }>>([]);
    const [savedPayrollMonthsByTeam, setSavedPayrollMonthsByTeam] = useState<Record<string, number[]>>({});
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [downloadingExcel, setDownloadingExcel] = useState(false);
    const [downloadingTaxExcel, setDownloadingTaxExcel] = useState(false);
    const [taxExcelMonth, setTaxExcelMonth] = useState(new Date().getMonth() + 1);
    const [tableHeight, setTableHeight] = useState<number>(480);
    const hotRef = useRef<any>(null);
    const tableWrapRef = useRef<HTMLDivElement>(null);
    const allFreelancersRef = useRef<any[]>([]);
    const fetchRequestRef = useRef(0);
    const paymentEditsRef = useRef(new Map<string, Map<FreelancerPaymentField | 'name', unknown>>());
    const savingPaymentsRef = useRef(false);
    const year = currentDate.getFullYear();
    const toFiniteAmount = useCallback((value: unknown): number => {
        if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
        if (typeof value === 'string') {
            const cleaned = value.replace(/,/g, '').trim();
            if (!cleaned) return 0;
            const numericCandidate = cleaned.replace(/[^0-9.-]/g, '');
            if (!numericCandidate || numericCandidate === '-' || numericCandidate === '.' || numericCandidate === '-.') {
                return 0;
            }
            const parsed = Number(numericCandidate);
            return Number.isFinite(parsed) ? parsed : 0;
        }
        return 0;
    }, []);
    const normalizeTeamNameKey = useCallback((value: unknown) => String(value ?? '').trim().replace(/\s+/g, ''), []);

    // --- Renderers ---

    const centerRenderer = useCallback((instance: any, td: HTMLTableCellElement, row: number, col: number, prop: string, value: any, cellProperties: any) => {
        Handsontable.renderers.TextRenderer.apply(this, [instance, td, row, col, prop, value, cellProperties]);
        td.className = 'htCenter htMiddle';
        return td;
    }, []);

    const currencyRenderer = useCallback((instance: any, td: HTMLTableCellElement, row: number, col: number, prop: string, value: any, cellProperties: any) => {
        Handsontable.renderers.NumericRenderer.apply(this, [instance, td, row, col, prop, value, cellProperties]);
        td.className = 'htRight htMiddle px-3';
        if (value) {
            td.innerText = Number(value).toLocaleString();
        }
        return td;
    }, []);

    const currencyRedRenderer = useCallback((instance: any, td: HTMLTableCellElement, row: number, col: number, prop: string, value: any, cellProperties: any) => {
        Handsontable.renderers.NumericRenderer.apply(this, [instance, td, row, col, prop, value, cellProperties]);
        td.className = 'htRight htMiddle px-3 ht-total-red';
        if (value) {
            td.innerText = Number(value).toLocaleString();
        }
        return td;
    }, []);

    const glowRenderer = useCallback((instance: any, td: HTMLTableCellElement, row: number, col: number, prop: string, value: any, cellProperties: any) => {
        Handsontable.renderers.NumericRenderer.apply(this, [instance, td, row, col, prop, value, cellProperties]);
        td.className = 'htRight htMiddle px-3 col-orange-bg';
        if (value) {
            td.innerText = Number(value).toLocaleString();
        }
        return td;
    }, []);

    const normalizeSalaryModel = useCallback((value: unknown) => {
        const raw = typeof value === 'string' ? value.trim() : '';
        if (!raw) return '';
        if (raw.includes('월급')) return '월급제';
        if (raw.includes('일급')) return '일급제';
        if (raw.includes('용역')) return '용역팀';
        return raw;
    }, []);

    const getSalaryModelPriority = useCallback((value: unknown) => {
        const salaryModel = normalizeSalaryModel(value);
        if (salaryModel === '월급제') return 0;
        if (salaryModel === '일급제') return 1;
        if (salaryModel === '용역팀') return 2;
        return 3;
    }, [normalizeSalaryModel]);

    const sortFreelancers = useCallback((left: any, right: any) => {
        const salaryPriorityCompare = getSalaryModelPriority(left?.salaryModel) - getSalaryModelPriority(right?.salaryModel);
        if (salaryPriorityCompare !== 0) return salaryPriorityCompare;

        const leftGridNo = getGridNo(left);
        const rightGridNo = getGridNo(right);

        if (leftGridNo > 0 && rightGridNo > 0 && leftGridNo !== rightGridNo) {
            return leftGridNo - rightGridNo;
        }

        if (leftGridNo > 0 && rightGridNo <= 0) return -1;
        if (leftGridNo <= 0 && rightGridNo > 0) return 1;

        return String(left?.name || '').localeCompare(String(right?.name || ''), 'ko');
    }, [getSalaryModelPriority]);

    // --- Data Fetching ---

    // 청연 시공사 소속 팀 목록 추출 (마스터 데이터 기준)
    const cheongyeonTeams = useMemo(() => {
        const cheongyeonCompanies = masterCompanies.filter(c => c.name?.includes('청연'));
        const companyIds = cheongyeonCompanies
            .map(c => c.id)
            .filter((id): id is string => !!id);

        return masterTeams
            .filter(t => t.companyId && companyIds.includes(t.companyId))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [masterTeams, masterCompanies]);

    const cheongyeonTeamIdMap = useMemo(() => {
        const map = new Map<string, string>();
        cheongyeonTeams.forEach(team => {
            if (team.id) map.set(String(team.id), String(team.id));
            if (team.legacyId) map.set(String(team.legacyId), String(team.id || team.legacyId));
        });
        return map;
    }, [cheongyeonTeams]);

    const cheongyeonTeamNameMap = useMemo(() => {
        const map = new Map<string, string>();
        cheongyeonTeams.forEach(team => {
            if (team.id) map.set(String(team.id), team.name);
            if (team.legacyId) map.set(String(team.legacyId), team.name);
        });
        return map;
    }, [cheongyeonTeams]);

    const cheongyeonTeamIdByNameMap = useMemo(() => {
        const map = new Map<string, string>();
        cheongyeonTeams.forEach(team => {
            const name = normalizeTeamNameKey(team.name);
            const id = String(team.id ?? '').trim();
            if (!name || !id || map.has(name)) return;
            map.set(name, id);
        });
        return map;
    }, [cheongyeonTeams, normalizeTeamNameKey]);

    const normalizeTeamId = useCallback((id?: string | null) => {
        if (!id) return '';
        const raw = String(id);
        return cheongyeonTeamIdMap.get(raw) || raw;
    }, [cheongyeonTeamIdMap]);

    const visibleTeams = useMemo(() => {
        const shouldRestrictByCheongyeonTeam = cheongyeonTeamIdMap.size > 0;

        if (reportTeams.length === 0) {
            return cheongyeonTeams
                .filter(t => t.id)
                .map(t => ({
                    id: String(t.id),
                    name: t.name,
                    color: t.color // 팀 데이터의 고유 색상 추가
                }))
                .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
        }

        return reportTeams
            .map(team => {
                const normalizedId = normalizeTeamId(team.id);
                const masterTeam = cheongyeonTeams.find(t => String(t.id) === normalizedId);
                return {
                    id: normalizedId,
                    name: team.name || cheongyeonTeamNameMap.get(normalizedId) || team.name,
                    color: masterTeam?.color // 마스터 데이터에서 색상 가져오기
                };
            })
            .filter(team => team.id && (!shouldRestrictByCheongyeonTeam || cheongyeonTeamIdMap.has(team.id)))
            .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    }, [reportTeams, cheongyeonTeams, cheongyeonTeamIdMap, cheongyeonTeamNameMap, normalizeTeamId]);

    const teamOptions = useMemo(() => visibleTeams.map((team, index) => ({
        ...team, color: freelancerAccentColor(team, index),
    })), [visibleTeams]);
    const ledgerLoading = loading || masterLoading || (teamOptions.length > 0 && !teamOptions.some(team => team.id === selectedTeamId));

    const recalcTableHeight = useCallback(() => {
        if (!tableWrapRef.current) return;
        const rect = tableWrapRef.current.getBoundingClientRect();
        const reserveBottom = 130; // 저장 버튼 + 여백
        const nextHeight = Math.max(320, Math.floor(window.innerHeight - rect.top - reserveBottom));
        setTableHeight(nextHeight);
    }, []);

    const fetchData = useCallback(async () => {
        if (masterLoading) return;
        const request = ++fetchRequestRef.current;
        setLoading(true);
        setAllFreelancers([]);
        setLoadError('');

        try {
            // 월 정산 당시의 작업자·팀별 신고 금액과 수기 입력을 병합한다.
            const freelancerResult = await freelancerService.getFreelancerYearlyData(year);
            if (request !== fetchRequestRef.current) return;

            const cheongyeonTeamIds = cheongyeonTeams
                .map(t => t.id)
                .filter((id): id is string => !!id);
            const shouldRestrictByCheongyeonTeam = cheongyeonTeamIds.length > 0;

            const teamsFound = new Map<string, string>();

            const normalized = freelancerResult.freelancers
                .map((f: any) => {
                    const normalizedTeamId = normalizeTeamId(f.teamId)
                        || cheongyeonTeamIdByNameMap.get(normalizeTeamNameKey(f.teamName))
                        || f.teamId || '';
                    const teamName = cheongyeonTeamNameMap.get(normalizedTeamId) || f.teamName || '';
                    if (normalizedTeamId) teamsFound.set(normalizedTeamId, teamName);
                    return { ...f, teamId: normalizedTeamId || f.teamId, teamName };
                })
                .filter((f: any) => {
                    if (!shouldRestrictByCheongyeonTeam) return true;
                    return f.teamId && cheongyeonTeamIdMap.has(f.teamId);
                });

            // 실제 데이터에서 팀 목록 구성
            const reportTeamsNormalized = Array.from(teamsFound.entries())
                .filter(([id]) => !shouldRestrictByCheongyeonTeam || cheongyeonTeamIdMap.has(id))
                .map(([id, name]) => ({ id, name: cheongyeonTeamNameMap.get(id) || name }));
            setReportTeams(reportTeamsNormalized);
            setSavedPayrollMonthsByTeam(freelancerResult.savedPayrollMonthsByTeam ?? {});

            setAllFreelancers(normalized);
            allFreelancersRef.current = normalized;
        } catch (error) {
            if (request === fetchRequestRef.current) {
                setLoadError(error instanceof Error ? error.message : '신고 자료를 불러오지 못했습니다. 다시 시도해 주세요.');
            }
        } finally {
            if (request === fetchRequestRef.current) setLoading(false);
        }
    }, [year, cheongyeonTeams, masterLoading, cheongyeonTeamIdMap, cheongyeonTeamNameMap, cheongyeonTeamIdByNameMap, normalizeTeamId, normalizeTeamNameKey]);

    useEffect(() => {
        fetchData();
        return () => { fetchRequestRef.current++; };
    }, [fetchData]);

    useEffect(() => {
        const timer = window.setTimeout(() => recalcTableHeight(), 0);
        const onResize = () => recalcTableHeight();
        window.addEventListener('resize', onResize);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('resize', onResize);
        };
    }, [recalcTableHeight, selectedTeamId, displayData.length, loading]);

    // 표시 데이터 필터링 (전체 보기) 및 합계 행 추가
    useEffect(() => {
        let filtered = allFreelancers;
        if (selectedTeamId) {
            filtered = allFreelancers.filter(f => normalizeTeamId(f.teamId) === selectedTeamId);
        }
        filtered = [...filtered].sort(sortFreelancers);

        const maxGridNo = filtered.reduce((max, item) => Math.max(max, getGridNo(item)), 0);
        const totalSlots = Math.max(filtered.length, maxGridNo) + EXTRA_EDIT_ROWS;

        // 전체 데이터를 한 번에 보여주되, 하단 입력용 빈 행은 소량만 남긴다.
        const slots = Array.from({ length: totalSlots }, (_, i) => ({
            no: i + 1,
            name: '',
            isEmpty: true,
            readOnly: false,
            total: null, m01: null, m02: null, m03: null, m04: null, m05: null, m06: null,
            m07: null, m08: null, m09: null, m10: null, m11: null, m12: null,
            performanceBonus: null, reportingBalance: null, reportableAmount: null
        }));

        const unplaced = filtered.filter(item => {
            const slotIdx = getGridNo(item) - 1;
            if (slotIdx >= 0 && slots[slotIdx].isEmpty) {
                slots[slotIdx] = { ...item, isEmpty: false };
                return false;
            }
            return true;
        });

        // 번호가 같거나 배정되지 않은 작업자는 남은 칸에 배치한다.
        let unplacedIndex = 0;
        for (let i = 0; i < totalSlots && unplacedIndex < unplaced.length; i++) {
            if (slots[i].isEmpty) {
                slots[i] = { ...unplaced[unplacedIndex], isEmpty: false };
                unplacedIndex++;
            }
        }

        const formatted = slots.map((item: any, index) => {
            const monthlyKeys = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10', 'm11', 'm12'];
            const monthlySum = monthlyKeys.reduce((sum, key) => sum + toFiniteAmount(item[key]), 0);
            const bonus = toFiniteAmount(item.performanceBonus);
            const reportable = toFiniteAmount(item.reportableAmount);

            // 화면 가독성을 위해 0은 null(표시 안함)로 처리
            const displayItem = { ...item };
            if (!item.isEmpty) {
                monthlyKeys.forEach(key => {
                    if (toFiniteAmount(displayItem[key]) === 0) displayItem[key] = null;
                });
                if (toFiniteAmount(displayItem.performanceBonus) === 0) displayItem.performanceBonus = null;
            }

            return {
                ...displayItem,
                no: index + 1,
                total: (monthlySum + bonus) || null,
                reportingBalance: (reportable - monthlySum) || null,
                reportableAmount: reportable || null,
            };
        });

        // 3. 하단 합계 데이터 산출 (실제 데이터만 합산)
        const footer: any = {
            no: '',
            name: '합 계',
            isFooter: true,
            readOnly: true
        };
        const colsToSum = ['total', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10', 'm11', 'm12', 'performanceBonus', 'reportingBalance', 'reportableAmount'];

        colsToSum.forEach(col => {
            const sumValue = formatted
                .filter((r: any) => !r.isEmpty && !r.isFooter)
                .reduce((sum, row: any) => sum + toFiniteAmount(row[col]), 0);
            footer[col] = sumValue || null;
        });
        formatted.push(footer);

        setDisplayData(formatted);
    }, [EXTRA_EDIT_ROWS, allFreelancers, selectedTeamId, normalizeTeamId, sortFreelancers, toFiniteAmount]);

    const historyThemes = useMemo(() => visibleTeams.map((team, index) => ({
            id: team.id,
            name: team.name,
            background: freelancerTeamBackground(team, index),
        })), [visibleTeams]);
    const loadedTeamHistory = useMemo(() => buildFreelancerTeamHistory(allFreelancers, historyThemes, year), [allFreelancers, historyThemes, year]);
    const teamHistory = editedTeamHistory ?? loadedTeamHistory;

    useEffect(() => {
        setEditedTeamHistory(null);
        return () => {
            if (historyRefreshFrame.current !== null) cancelAnimationFrame(historyRefreshFrame.current);
            historyRefreshFrame.current = null;
        };
    }, [loadedTeamHistory, selectedTeamId]);

    const readGridHistory = useCallback((instance: any) => {
        const latestRows = new Map(allFreelancers.map(item => [freelancerReportRowKey(item), item]));
        instance.getSourceData().filter((item: any) => item && !item.isEmpty && !item.isFooter)
            .forEach((item: any) => latestRows.set(freelancerReportRowKey(item), item));
        return buildFreelancerTeamHistory(Array.from(latestRows.values()), historyThemes, year);
    }, [allFreelancers, historyThemes, year]);

    const refreshHistoryAfterEdit = useCallback(() => {
        if (historyRefreshFrame.current !== null) cancelAnimationFrame(historyRefreshFrame.current);
        // 입력 확정과 새 행 승격이 끝난 다음 안내만 갱신한다. 그리드 원본/행 순서는 유지한다.
        historyRefreshFrame.current = requestAnimationFrame(() => {
            historyRefreshFrame.current = null;
            const instance = hotRef.current?.hotInstance;
            if (instance && !instance.isDestroyed) setEditedTeamHistory(readGridHistory(instance));
        });
    }, [readGridHistory]);

    const closeHistoryDetails = useCallback(() => setHistoryDetails(null), []);
    useEffect(() => { closeHistoryDetails(); }, [selectedTeamId, year, closeHistoryDetails]);

    const selectedTeamTheme = teamOptions.find(team => team.id === selectedTeamId)?.color ?? '#0b8d69';

    const columns = useMemo((): any[] => [
        { data: 'no', title: 'No', readOnly: true, width: 45, renderer: centerRenderer },
        {
            data: 'name', title: '이     름', type: 'text', width: 170, renderer: (instance: any, td: HTMLTableCellElement, row: number, col: number, prop: string, value: any, cellProperties: any) => {
                centerRenderer(instance, td, row, col, prop, value, cellProperties);
                td.classList.add('freelancer-name-cell');
                // Handsontable은 팀 전환/스크롤 시 셀을 재사용한다.
                td.style.removeProperty('--previous-team-background');
                td.style.removeProperty('--previous-team-text');
                td.style.removeProperty('font-weight');
                td.style.removeProperty('color');
                td.removeAttribute('title');
                td.removeAttribute('aria-label');
                td.removeAttribute('data-previous-team-id');
                if (cellProperties.isFooter) {
                    td.style.textAlign = 'center';
                    td.innerText = value;
                    return td;
                }
                const rowData = instance.getSourceDataAtRow(instance.toPhysicalRow(row));
                if (rowData?.needsRetirementDate) {
                    const badge = document.createElement('span');
                    badge.className = 'freelancer-retirement-date';
                    badge.textContent = '퇴사일 확인 필요';
                    td.append(badge);
                }
                const history = rowData?.id && !rowData.isEmpty ? teamHistory.get(freelancerReportRowKey(rowData)) : undefined;
                if (history) {
                    td.title = history.title;
                    td.setAttribute('aria-label', `${value}${rowData.needsRetirementDate ? ' · 퇴사일 확인 필요' : ''}\n${history.title}`);
                    if (history.background && history.textColor) {
                        td.classList.add('freelancer-previous-team-cell');
                        td.style.setProperty('--previous-team-background', history.background);
                        td.style.setProperty('--previous-team-text', history.textColor);
                        if (history.previousTeamId) td.dataset.previousTeamId = history.previousTeamId;
                    }
                    const detailsButton = document.createElement('button');
                    detailsButton.type = 'button';
                    detailsButton.className = 'freelancer-history-button';
                    detailsButton.setAttribute('aria-label', `${value} · ${history.otherTeams.map(team => team.teamName).join(', ')} · 신고 내역 보기`);
                    history.otherTeams.forEach(team => {
                        const chip = document.createElement('span');
                        chip.className = 'freelancer-history-team-chip';
                        chip.dataset.teamId = team.teamId;
                        chip.textContent = team.teamName;
                        chip.style.setProperty('--freelancer-history-color', normalizeHexColor(team.background?.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i)?.[0]));
                        detailsButton.append(chip);
                    });
                    detailsButton.onmousedown = event => event.stopPropagation();
                    detailsButton.ondblclick = event => event.stopPropagation();
                    detailsButton.onkeydown = event => event.stopPropagation();
                    detailsButton.onclick = event => {
                        event.stopPropagation();
                        // 입력 중에는 그리드만 갱신되므로, 열 때 최신 화면 금액을 함께 읽는다.
                        const latestHistory = readGridHistory(instance).get(freelancerReportRowKey(rowData));
                        if (latestHistory) setHistoryDetails({ name: String(value), teamId: rowData.teamId || '', history: latestHistory });
                    };
                    td.append(detailsButton);
                }
                return td;
            }
        },
        { data: 'total', title: '합     계', readOnly: true, width: 130, renderer: currencyRedRenderer },

        { data: 'm01', title: '01월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm02', title: '02월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm03', title: '03월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm04', title: '04월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm05', title: '05월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm06', title: '06월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm07', title: '07월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm08', title: '08월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm09', title: '09월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm10', title: '10월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm11', title: '11월', type: 'numeric', width: 112, renderer: currencyRenderer },
        { data: 'm12', title: '12월', type: 'numeric', width: 112, renderer: currencyRenderer },

        { data: 'performanceBonus', title: '성 과 급', type: 'numeric', width: 100, renderer: currencyRenderer },
        { data: 'reportingBalance', title: '신고 잔액', type: 'numeric', readOnly: true, width: 130, className: 'col-green-bg', renderer: currencyRenderer },
        { data: 'reportableAmount', title: '신고 가능 금액', type: 'numeric', width: 120, className: 'col-orange-bg', renderer: glowRenderer },
        { data: 'depositDate', title: '입금 날짜', type: 'date', dateFormat: 'YYYY-MM-DD', width: 130, className: 'htCenter htMiddle' },
        { data: 'paymentMemo', title: '비     고', type: 'text', width: 180, className: 'htMiddle px-3' }
    ], [centerRenderer, currencyRedRenderer, currencyRenderer, glowRenderer, teamHistory, readGridHistory]);

    const nestedHeaders = useMemo(() => [
        [
            'No',
            '이     름',
            '합     계',
            '01월', '02월', '03월', '04월', '05월', '06월', '07월', '08월', '09월', '10월', '11월', '12월',
            '성 과 급',
            '신고 잔액',
            '신고 가능 금액',
            '입금 날짜',
            '비     고'
        ]
    ], []);

    useEffect(() => {
        const hotInstance = hotRef.current?.hotInstance;
        if (hotInstance) {
            hotInstance.updateSettings({
                imeEnabled: true,
                imeFastEdit: true,
            } as any);
        }
    }, []);

    const syncRefToState = useCallback(() => {
        const hotInstance = hotRef.current?.hotInstance;
        if (!hotInstance) return;

        // 그리드의 소스 데이터(현재 표시 중인 데이터)를 기반으로 Ref 업데이트
        const currentGridData = hotInstance.getSourceData();
        // 실제 데이터 항목(isEmpty: false)들만 추출하여 전체 목록(allFreelancers)에 반영
        const modifiedInGrid = currentGridData.filter((row: any) => row && !row.isEmpty && !row.isFooter);

        setAllFreelancers(prev => {
            const next = [...prev];
            modifiedInGrid.forEach((item: any) => {
                const idx = next.findIndex(f => freelancerReportRowKey(f) === freelancerReportRowKey(item));
                if (idx !== -1) {
                    next[idx] = { ...item };
                } else {
                    next.push({ ...item });
                }
            });
            allFreelancersRef.current = next;
            return next;
        });

    }, []);

    const afterChange = (changes: any, source: string) => {
        if (!changes || source === 'internal' || source === 'loadData') return;
        const hotInstance = hotRef.current?.hotInstance;
        if (!hotInstance) return;

        let hasDataChange = false;

        changes.forEach(([row, prop, oldValue, newValue]: any) => {
            if (oldValue === newValue) return;

            const physicalRow = hotInstance.toPhysicalRow(row);
            const rowData = hotInstance.getSourceDataAtRow(physicalRow);
            if (!rowData || rowData.isFooter) return;
            hasDataChange = true;

            // 1. 숫자/텍스트 타입 변환
            const numericCols = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10', 'm11', 'm12', 'performanceBonus', 'reportableAmount'];
            const isNumeric = numericCols.includes(String(prop));
            const processedValue = isNumeric
                ? (newValue === '' || newValue === null ? 0 : toFiniteAmount(newValue))
                : newValue;

            const currentTeam = rowData.isEmpty ? cheongyeonTeams.find(t => t.id === selectedTeamId) : undefined;
            const draft = rowData.isEmpty ? {
                id: Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''),
                isNewFreelancer: true,
                gridNo: rowData.no,
                isEmpty: false,
                teamId: selectedTeamId,
                teamName: currentTeam?.name || '',
                companyId: currentTeam?.companyId || '',
                companyName: currentTeam?.companyName || '',
            } : null;
            // Handsontable의 행 조회 결과는 복사본이므로 원본 데이터 API로 숨은 필드까지 기록한다.
            if (draft || processedValue !== newValue) {
                const sourceUpdates = Object.entries({ ...draft, [prop]: processedValue })
                    .map(([field, value]) => [physicalRow, field, value]);
                hotInstance.setSourceDataAtCell(sourceUpdates, 'internal');
            }
            if (isNumeric) recalculateRow(row, hotInstance);

            if (isFreelancerPaymentField(prop) || prop === 'name') {
                const key = freelancerReportRowKey(draft ?? rowData);
                const fields = paymentEditsRef.current.get(key) ?? new Map();
                if (!fields.has(prop)) fields.set(prop, oldValue);
                paymentEditsRef.current.set(key, fields);
            }
        });

        // 4. Ref 업데이트 (상태 변경 없이 메모리 상에서만 유지)
        allFreelancersRef.current = hotInstance.getSourceData().filter((r: any) => r && !r.isEmpty && !r.isFooter);
        if (hasDataChange) refreshHistoryAfterEdit();
    };

    const recalculateRow = (row: number, hotInstance: any) => {
        const rowData = hotInstance.getSourceDataAtRow(hotInstance.toPhysicalRow(row));
        if (!rowData) return;

        const monthlyKeys = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10', 'm11', 'm12'];
        const monthlySum = monthlyKeys.reduce((sum, key) => sum + toFiniteAmount(rowData[key]), 0);
        const total = monthlySum + toFiniteAmount(rowData.performanceBonus);
        const balance = toFiniteAmount(rowData.reportableAmount) - monthlySum;

        hotInstance.setDataAtRowProp([
            [row, 'total', total || null, 'internal'],
            [row, 'reportingBalance', balance || null, 'internal']
        ]);

        // 푸터 업데이트 (합계 행)
        updateFooter(hotInstance);
    };

    const updateFooter = (hotInstance: any) => {
        const rowCount = hotInstance.countRows();
        const footerRow = rowCount - 1;
        const allData = hotInstance.getSourceData();
        const realData = allData.filter((r: any) => r && !r.isEmpty && !r.isFooter);

        const keys = ['total', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10', 'm11', 'm12', 'performanceBonus', 'reportingBalance', 'reportableAmount'];

        const footerUpdates: any[] = [];
        keys.forEach(key => {
            const sum = realData.reduce((acc: number, curr: any) => acc + toFiniteAmount(curr[key]), 0);
            footerUpdates.push([footerRow, key, sum || null, 'internal']);
        });

        requestAnimationFrame(() => {
            hotInstance.setDataAtRowProp(footerUpdates);
        });
    };

    const handleSave = async () => {
        if (savingPaymentsRef.current) return;
        syncRefToState(); // 저장 전 최신 데이터 동기화
        const hotInstance = hotRef.current?.hotInstance;

        const dataToSave: FreelancerPaymentEdit[] = [];
        for (const row of hotInstance?.getSourceData() ?? []) {
            if (!row?.id) continue;
            const fields = paymentEditsRef.current.get(freelancerReportRowKey(row));
            if (!fields) continue;
            const originalValues = new Map<FreelancerPaymentField, unknown>();
            for (const [field, value] of fields) {
                if (isFreelancerPaymentField(field)) originalValues.set(field, value);
            }
            const name = String(row.name ?? '').trim();
            if (row.isNewFreelancer && !name) {
                const hasPaymentInput = Array.from(originalValues.keys()).some(field => {
                    const value = row[field];
                    return typeof value === 'string' ? value.trim() !== '' : toFiniteAmount(value) !== 0;
                });
                if (hasPaymentInput) {
                    Swal.fire('이름 확인', '신규 행의 이름을 입력한 뒤 저장해 주세요.', 'warning');
                    return;
                }
                continue;
            }
            if (name && (row.isNewFreelancer || originalValues.size)) dataToSave.push({ row: { ...row, name }, originalValues });
        }
        if (!dataToSave.length) {
            Swal.fire({ icon: 'info', title: '저장할 내용이 없습니다.', timer: 1500, showConfirmButton: false });
            return;
        }

        savingPaymentsRef.current = true;
        setLoading(true);
        try {
            await freelancerService.saveYearlyPayments(year, dataToSave);
            paymentEditsRef.current.clear();
            await fetchData();
            await Swal.fire('저장 완료', '변경사항이 저장되었습니다.', 'success');
        } catch (error) {
            console.error('Save failed:', error);
            await Swal.fire('저장 실패', error instanceof FreelancerPaymentConflictError ? error.message : '저장 중 오류가 발생했습니다.', 'error');
        } finally {
            savingPaymentsRef.current = false;
            setLoading(false);
        }
    };

    const handleYearChange = async (offset: number) => {
        if (savingPaymentsRef.current) return;
        syncRefToState(); // 년도 변경 전 동기화

        if (paymentEditsRef.current.size > 0) {
            const result = await Swal.fire({
                title: '미저장 데이터 경고',
                text: '년도를 변경하면 현재 입력 중인 내역이 소실될 수 있습니다. 계속하시겠습니까?',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#3085d6',
                cancelButtonColor: '#d33',
                confirmButtonText: '네, 변경합니다',
                cancelButtonText: '취소'
            });

            if (!result.isConfirmed) return;
        }

        // 상태 초기화
        paymentEditsRef.current.clear();
        setCurrentDate(prev => offset > 0 ? addYears(prev, offset) : subYears(prev, Math.abs(offset)));
    };

    const handleTeamChange = async (teamId: string | null) => {
        if (savingPaymentsRef.current || selectedTeamId === teamId) return;
        syncRefToState();

        if (paymentEditsRef.current.size > 0) {
            const result = await Swal.fire({
                title: '미저장 데이터 경고',
                text: '팀을 변경하면 현재 입력 중인 내역이 소실될 수 있습니다. 계속하시겠습니까?',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#3085d6',
                cancelButtonColor: '#d33',
                confirmButtonText: '네, 변경합니다',
                cancelButtonText: '취소'
            });

            if (!result.isConfirmed) return;
        }

        // 상태 초기화
        paymentEditsRef.current.clear();
        setSelectedTeamId(teamId);
    };

    const handleDownloadExcel = useCallback(async () => {
        const monthlyKeys = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10', 'm11', 'm12'] as const;
        const filtered = allFreelancers
            .filter((freelancer) => !selectedTeamId || normalizeTeamId(freelancer.teamId) === selectedTeamId)
            .sort(sortFreelancers);

        if (filtered.length === 0) {
            Swal.fire('안내', '다운로드할 프리랜서 데이터가 없습니다.', 'info');
            return;
        }

        setDownloadingExcel(true);

        try {
            const XLSX = await import('xlsx');
            const teamName = selectedTeamId
                ? visibleTeams.find((team: any) => team.id === selectedTeamId)?.name || '전체'
                : '전체';

            const rows = filtered.map((item, index) => {
                const monthlyAmounts = monthlyKeys.reduce((sum, key) => sum + toFiniteAmount(item[key]), 0);
                const performanceBonus = toFiniteAmount(item.performanceBonus);
                const reportableAmount = toFiniteAmount(item.reportableAmount);
                const reportingBalance = reportableAmount - monthlyAmounts;
                const total = monthlyAmounts + performanceBonus;

                return {
                    No: index + 1,
                    팀명: item.teamName || teamName,
                    이름: item.name || '',
                    총액: total || 0,
                    '01월': toFiniteAmount(item.m01),
                    '02월': toFiniteAmount(item.m02),
                    '03월': toFiniteAmount(item.m03),
                    '04월': toFiniteAmount(item.m04),
                    '05월': toFiniteAmount(item.m05),
                    '06월': toFiniteAmount(item.m06),
                    '07월': toFiniteAmount(item.m07),
                    '08월': toFiniteAmount(item.m08),
                    '09월': toFiniteAmount(item.m09),
                    '10월': toFiniteAmount(item.m10),
                    '11월': toFiniteAmount(item.m11),
                    '12월': toFiniteAmount(item.m12),
                    성과금: performanceBonus,
                    신고잔액: reportingBalance || 0,
                    신고가능금액: reportableAmount || 0,
                    입금일: item.depositDate || '',
                    비고: item.paymentMemo || ''
                };
            });

            const summaryRow = rows.reduce<Record<string, string | number>>((accumulator, row) => ({
                ...accumulator,
                총액: Number(accumulator['총액'] || 0) + Number(row['총액'] || 0),
                '01월': Number(accumulator['01월'] || 0) + Number(row['01월'] || 0),
                '02월': Number(accumulator['02월'] || 0) + Number(row['02월'] || 0),
                '03월': Number(accumulator['03월'] || 0) + Number(row['03월'] || 0),
                '04월': Number(accumulator['04월'] || 0) + Number(row['04월'] || 0),
                '05월': Number(accumulator['05월'] || 0) + Number(row['05월'] || 0),
                '06월': Number(accumulator['06월'] || 0) + Number(row['06월'] || 0),
                '07월': Number(accumulator['07월'] || 0) + Number(row['07월'] || 0),
                '08월': Number(accumulator['08월'] || 0) + Number(row['08월'] || 0),
                '09월': Number(accumulator['09월'] || 0) + Number(row['09월'] || 0),
                '10월': Number(accumulator['10월'] || 0) + Number(row['10월'] || 0),
                '11월': Number(accumulator['11월'] || 0) + Number(row['11월'] || 0),
                '12월': Number(accumulator['12월'] || 0) + Number(row['12월'] || 0),
                성과금: Number(accumulator['성과금'] || 0) + Number(row['성과금'] || 0),
                신고잔액: Number(accumulator['신고잔액'] || 0) + Number(row['신고잔액'] || 0),
                신고가능금액: Number(accumulator['신고가능금액'] || 0) + Number(row['신고가능금액'] || 0)
            }), {
                No: '',
                팀명: '',
                이름: '합계',
                총액: 0,
                '01월': 0,
                '02월': 0,
                '03월': 0,
                '04월': 0,
                '05월': 0,
                '06월': 0,
                '07월': 0,
                '08월': 0,
                '09월': 0,
                '10월': 0,
                '11월': 0,
                '12월': 0,
                성과금: 0,
                신고잔액: 0,
                신고가능금액: 0,
                입금일: '',
                비고: ''
            });

            const worksheet = XLSX.utils.json_to_sheet([...rows, summaryRow]);
            worksheet['!cols'] = [
                { wch: 6 },
                { wch: 14 },
                { wch: 14 },
                { wch: 14 },
                { wch: 10 },
                { wch: 10 },
                { wch: 10 },
                { wch: 10 },
                { wch: 10 },
                { wch: 10 },
                { wch: 10 },
                { wch: 10 },
                { wch: 10 },
                { wch: 10 },
                { wch: 10 },
                { wch: 10 },
                { wch: 12 },
                { wch: 12 },
                { wch: 14 },
                { wch: 12 },
                { wch: 28 }
            ];

            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, '프리랜서관리');
            XLSX.writeFile(workbook, `프리랜서관리_${teamName}_${year}.xlsx`);
        } catch (error) {
            console.error('Excel download failed:', error);
            Swal.fire('오류', '엑셀 다운로드 중 오류가 발생했습니다.', 'error');
        } finally {
            setDownloadingExcel(false);
        }
    }, [allFreelancers, normalizeTeamId, selectedTeamId, sortFreelancers, toFiniteAmount, visibleTeams, year]);

    const handleDownloadTaxExcel = useCallback(async () => {
        const monthKey = `m${String(taxExcelMonth).padStart(2, '0')}`;
        const gridData = hotRef.current?.hotInstance?.getSourceData?.();
        const currentTeamRows = Array.isArray(gridData)
            ? gridData.filter((row: any) => row && !row.isEmpty && !row.isFooter)
            : undefined;
        const taxReport = buildFreelancerTaxExcelRows({
            allRows: allFreelancers,
            currentTeamRows,
            selectedTeamId,
            monthKey,
            normalizeTeamId,
            sortFreelancers,
            toFiniteAmount,
        });

        if (taxReport.detailRows.length === 0) {
            Swal.fire('안내', `${taxExcelMonth}월 전체법인 정산 인원이 없습니다.`, 'info');
            return;
        }

        setDownloadingTaxExcel(true);
        try {
            const XLSX = await import('xlsx-js-style');
            const monthText = String(taxExcelMonth).padStart(2, '0');
            const lastDay = new Date(year, taxExcelMonth, 0).getDate();
            const firstDataRow = 4;
            const lastDataRow = firstDataRow + taxReport.detailRows.length - 1;
            const totalRow = lastDataRow + 1;
            const worksheetRows: Array<Array<string | number>> = [
                ['세무서 제출 자료', '', '', '', ''],
                [`기간 : ${year}-${monthText}-01  ~  ${year}-${monthText}-${String(lastDay).padStart(2, '0')}`, '', '', '', ''],
                ['번호', '이름', '주민등록번호', '본봉', ''],
                ...taxReport.detailRows.map((row) => [...row, '']),
                ['', '합  계', '', taxReport.grandTotal, ''],
            ];
            const worksheet = XLSX.utils.aoa_to_sheet(worksheetRows);

            worksheet['!merges'] = [
                { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
                { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
            ];
            worksheet['!cols'] = [{ wch: 7 }, { wch: 16 }, { wch: 23 }, { wch: 18 }, { wch: 18 }];
            worksheet['!rows'] = worksheetRows.map((_, index) => ({
                hpt: index === 0 ? 30 : index === 1 ? 22 : index === 2 ? 28 : 20,
            }));
            (worksheet as any)['!pageSetup'] = {
                orientation: 'portrait',
                paperSize: 9,
                fitToWidth: 1,
                fitToHeight: 0,
            };
            (worksheet as any)['!printArea'] = `A1:D${totalRow}`;
            (worksheet as any)['!margins'] = { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0, footer: 0 };

            const thinBorder = {
                top: { style: 'thin', color: { rgb: '000000' } },
                bottom: { style: 'thin', color: { rgb: '000000' } },
                left: { style: 'thin', color: { rgb: '000000' } },
                right: { style: 'thin', color: { rgb: '000000' } },
            };
            const applyCellStyle = (row: number, col: number, style: Record<string, unknown>) => {
                const address = XLSX.utils.encode_cell({ r: row - 1, c: col - 1 });
                const cell = worksheet[address] as any;
                if (!cell) return;
                cell.s = style;
            };
            const ensureCell = (address: string) => {
                if (!worksheet[address]) worksheet[address] = { t: 's', v: '' } as any;
                return worksheet[address] as any;
            };

            applyCellStyle(1, 1, {
                font: { name: '맑은 고딕', sz: 18, bold: false, color: { rgb: '000000' } },
                fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
                alignment: { horizontal: 'center', vertical: 'center' },
            });
            applyCellStyle(2, 1, {
                font: { name: '맑은 고딕', sz: 12, color: { rgb: '000000' } },
                fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
                alignment: { horizontal: 'center', vertical: 'center' },
                border: { bottom: { style: 'thin', color: { rgb: '000000' } } },
            });

            for (let col = 1; col <= 4; col += 1) {
                applyCellStyle(3, col, {
                    font: { name: '맑은 고딕', sz: 12, bold: true, color: { rgb: 'FFFFFF' } },
                    fill: { patternType: 'solid', fgColor: { rgb: col === 4 ? 'C00000' : '4F6228' } },
                    alignment: { horizontal: 'center', vertical: 'center' },
                    border: thinBorder,
                });
            }

            for (let row = firstDataRow; row <= lastDataRow; row += 1) {
                for (let col = 1; col <= 4; col += 1) {
                    applyCellStyle(row, col, {
                        font: { name: '맑은 고딕', sz: 12, color: { rgb: '000000' } },
                        fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
                        alignment: { horizontal: col === 4 ? 'right' : 'center', vertical: 'center' },
                        border: thinBorder,
                        ...(col === 4 ? { numFmt: '#,##0' } : {}),
                    });
                }
                ensureCell(`E${row}`).s = {
                    font: { name: '맑은 고딕', sz: 11, color: { rgb: '000000' } },
                    fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
                    alignment: { horizontal: 'left', vertical: 'center' },
                };
            }

            taxReport.teamSummaries.forEach((summary) => {
                const startRow = firstDataRow + summary.startIndex;
                const endRow = firstDataRow + summary.endIndex;
                const labelRow = Math.max(startRow, endRow - 1);
                const labelCell = ensureCell(`E${labelRow}`);
                const totalCell = ensureCell(`E${endRow}`);

                if (startRow === endRow) {
                    labelCell.v = `${summary.teamName}  ${summary.total.toLocaleString('ko-KR')}`;
                    labelCell.t = 's';
                } else {
                    labelCell.v = summary.teamName;
                    labelCell.t = 's';
                    totalCell.f = `SUM(D${startRow}:D${endRow})`;
                    totalCell.v = summary.total;
                    totalCell.t = 'n';
                    totalCell.z = '#,##0';
                }

                labelCell.s = {
                    font: { name: '맑은 고딕', sz: 11, color: { rgb: '000000' } },
                    fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
                    alignment: { horizontal: 'left', vertical: 'center' },
                };
                totalCell.s = {
                    ...(totalCell.s ?? {}),
                    font: { name: '맑은 고딕', sz: 11, color: { rgb: '000000' } },
                    fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
                    alignment: { horizontal: startRow === endRow ? 'left' : 'right', vertical: 'center' },
                    ...(startRow === endRow ? {} : { numFmt: '#,##0' }),
                };

                for (let col = 1; col <= 5; col += 1) {
                    const address = XLSX.utils.encode_cell({ r: endRow - 1, c: col - 1 });
                    const cell = worksheet[address] as any;
                    if (!cell) continue;
                    cell.s = {
                        ...(cell.s ?? {}),
                        border: {
                            ...((cell.s ?? {}).border ?? {}),
                            bottom: { style: 'double', color: { rgb: '000000' } },
                        },
                    };
                }
            });

            for (let col = 1; col <= 4; col += 1) {
                applyCellStyle(totalRow, col, {
                    font: { name: '맑은 고딕', sz: 12, bold: col === 2, color: { rgb: '000000' } },
                    fill: { patternType: 'solid', fgColor: { rgb: 'FFFF00' } },
                    alignment: { horizontal: col === 4 ? 'right' : 'center', vertical: 'center' },
                    border: thinBorder,
                    ...(col === 4 ? { numFmt: '#,##0' } : {}),
                });
            }
            const grandTotalCell = worksheet[`D${totalRow}`] as any;
            grandTotalCell.f = `SUM(D${firstDataRow}:D${lastDataRow})`;
            grandTotalCell.v = taxReport.grandTotal;

            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, '세무서제출');
            XLSX.writeFile(
                workbook,
                `세무서제출자료_${year}-${monthText}_전체팀.xlsx`
            );
        } catch (error) {
            console.error('Tax Excel download failed:', error);
            Swal.fire('오류', '세무용 엑셀 다운로드 중 오류가 발생했습니다.', 'error');
        } finally {
            setDownloadingTaxExcel(false);
        }
    }, [
        allFreelancers,
        normalizeTeamId,
        selectedTeamId,
        sortFreelancers,
        taxExcelMonth,
        toFiniteAmount,
        year,
    ]);

    const [todayYear, todayMonth] = employmentToday().split('-').map(Number);
    const closedMonths = year < todayYear ? 12 : year === todayYear ? todayMonth - 1 : 0;
    const savedMonths = selectedTeamId ? savedPayrollMonthsByTeam[selectedTeamId] ?? [] : [];
    const missingMonths = Array.from({ length: closedMonths }, (_, index) => index + 1)
        .filter(month => !savedMonths.includes(month));

    return (
        <div className="freelancer-page-container">
            <header className="freelancer-page-header">
                <h1><FontAwesomeIcon icon={faUsers} />프리랜서 관리</h1>
                <span>{year}년 사업소득세 신고 내역</span>
            </header>
            {loadError && <div role="alert" className="p-3 text-red-700 bg-red-50">
                신고 자료를 표시할 수 없습니다. {loadError}
                <button type="button" onClick={fetchData} className="ml-3 underline">다시 불러오기</button>
            </div>}
            {/* 상단 팀 내비게이션 */}
            <div className="team-tab-navigation">
                {/* 년도 조절기 (전체보기 버튼 대신 위치) */}
                <div className="freelancer-year-filter">
                    <span className="freelancer-filter-label">조회 연도</span>
                    <div className="year-picker-container">
                    <button aria-label="이전 연도" onClick={() => handleYearChange(-1)}>
                        <FontAwesomeIcon icon={faChevronLeft} className="text-gray-400" />
                    </button>
                    <span>
                        {year}년
                    </span>
                    <button aria-label="다음 연도" onClick={() => handleYearChange(1)}>
                        <FontAwesomeIcon icon={faChevronRight} className="text-gray-400" />
                    </button>
                    </div>
                </div>

                <div className="freelancer-team-selector">
                    <CompanyTeamSelector
                        internalTeams={teamOptions}
                        selectedTeamId={selectedTeamId ?? ''}
                        onChange={handleTeamChange}
                        onMissingSelection={loading || masterLoading ? undefined : setSelectedTeamId}
                        allowAllTeams={false}
                        ariaLabel="프리랜서 신고 팀 선택"
                        appearance="advance"
                    />
                </div>
            </div>

            <section className="freelancer-ledger" style={{ '--freelancer-team-color': selectedTeamTheme } as React.CSSProperties} aria-label="사업소득세 신고 내역">
            <div className="freelancer-ledger-heading">
                <h2>{selectedTeamId ? visibleTeams.find((t: any) => t.id === selectedTeamId)?.name : '청연팀 전체'}</h2>
                <span>{year}년 사업소득세 신고</span>
            </div>

            <div className="freelancer-salary-legend">
                <span className="freelancer-salary-legend-label">급여형태 표시</span>
                <span className="freelancer-salary-legend-chip is-daily">일급제</span>
                <span className="freelancer-salary-legend-chip is-monthly">월급제</span>
                <span className="freelancer-salary-legend-chip is-agency">용역팀</span>
                <span className="freelancer-ledger-description">
                    전체법인은 세전 금액, 전체 노무는 미신고로 표시합니다. 퇴사한 달에는 신고 결과를, 다음 달부터는 퇴사를 표시합니다. 이전 신고액은 정산 당시 팀에서 조회할 수 있습니다.
                </span>
            </div>

            {!ledgerLoading && !loadError && selectedTeamId && missingMonths.length > 0 && (
                <p className="freelancer-payroll-coverage" role="status">
                    <strong>통합급여 저장본 없음 · {missingMonths.map(month => `${month}월`).join(', ')}</strong>{' '}
                    통합급여에서 해당 팀·월의 ‘초안 저장’을 완료하면 신고 내역에 반영됩니다.
                </p>
            )}

            <p className="freelancer-team-history-hint">
                이름 아래 팀명을 누르면 팀별 신고 내역을 볼 수 있습니다.
            </p>

            {historyDetails && <FreelancerTeamHistoryDialog
                name={historyDetails.name} year={year} teamId={historyDetails.teamId}
                history={historyDetails.history} onClose={closeHistoryDetails} />}

            <main className="excel-main">
                <div className="relative freelancer-table-shell" ref={tableWrapRef}>
                    {ledgerLoading && (
                        <div className="absolute inset-0 bg-white/40 backdrop-blur-sm z-[100] flex items-center justify-center">
                            <div className="freelancer-loading" role="status"><FontAwesomeIcon icon={faSpinner} spin />데이터 로딩 중...</div>
                        </div>
                    )}
                    <HotTable
                        ref={hotRef}
                        data={displayData}
                        readOnly={!!loadError || ledgerLoading}
                        columns={columns}
                        rowHeaders={false}
                        nestedHeaders={nestedHeaders}
                        language="ko-KR"
                        layoutDirection="ltr"
                        beforeRenderer={(td, row, _col, _prop, value, _cellProperties) => {
                            // 헤더 그라데이션 적용 로직 (prop 기준)
                            if (row < 0) { // Header row
                                const headerText = String(value);
                                if (headerText.includes('성 과 급')) td.classList.add('header-yellow');
                                if (headerText.includes('신고 잔액')) td.classList.add('header-green');
                                if (headerText.includes('신고 가능 금액')) td.classList.add('header-orange');
                            }
                        }}
                        afterGetColHeader={(_col, TH) => {
                            // 중첩 헤더인 경우 TH 내부에 클래스 주입
                            const headerText = TH.innerText;
                            if (headerText.includes('성 과 급')) TH.classList.add('header-yellow');
                            if (headerText.includes('신고 잔액')) TH.classList.add('header-green');
                            if (headerText.includes('신고 가능 금액')) TH.classList.add('header-orange');
                        }}
                        afterRenderer={(TD, row, _col, prop, value, cellProperties) => {

                            if (cellProperties?.isFooter) {
                                TD.classList.add('ht-footer-row');
                                return;
                            }

                            if (typeof prop !== 'string' || !/^m\d{2}$/.test(prop)) return;

                            const instance = hotRef.current?.hotInstance;
                            const rowData = instance ? instance.getSourceDataAtRow(instance.toPhysicalRow(row)) : displayData[row];
                            const statusLabel = rowData?.[`${prop}_statusLabel`];
                            const hasAmount = toFiniteAmount(value) !== 0;
                            if (statusLabel && (!hasAmount || statusLabel === '퇴사')) {
                                const label = document.createElement('span');
                                label.className = 'freelancer-month-status';
                                label.textContent = statusLabel;
                                if (hasAmount) {
                                    TD.prepend(label);
                                } else {
                                    TD.classList.replace('htRight', 'htCenter');
                                    TD.replaceChildren(label);
                                }
                            }
                            const salaryModel = normalizeSalaryModel(rowData?.[`${prop}_salaryModel`]);

                            TD.classList.remove('freelancer-salary-daily-cell', 'freelancer-salary-monthly-cell', 'freelancer-salary-agency-cell');
                            TD.removeAttribute('data-salary-model');

                            if (salaryModel === '일급제' || salaryModel === '월급제' || salaryModel === '용역팀') {
                                TD.dataset.salaryModel = salaryModel;
                                TD.classList.add(
                                    salaryModel === '월급제'
                                        ? 'freelancer-salary-monthly-cell'
                                        : salaryModel === '용역팀'
                                            ? 'freelancer-salary-agency-cell'
                                            : 'freelancer-salary-daily-cell'
                                );
                            }
                        }}
                        height={tableHeight}
                        licenseKey="non-commercial-and-evaluation"
                        stretchH="all"
                        columnHeaderHeight={38}
                        fixedColumnsLeft={2}
                        rowHeights={row => {
                            const data = displayData[row];
                            const history = data && !data.isEmpty && !data.isFooter ? teamHistory.get(freelancerReportRowKey(data)) : undefined;
                            return 38 + (history?.otherTeams.length ?? 0) * 32 + (data?.needsRetirementDate ? 16 : 0);
                        }}
                        manualColumnResize={true}
                        contextMenu={true}
                        copyPaste={true}
                        enterBeginsEditing={true}
                        autoWrapCol={false}
                        autoWrapRow={false}
                        afterChange={afterChange}
                        cells={(row, _col, _prop) => {
                            const cellProperties: any = {};
                            const rowData = displayData[row];
                            if (rowData && rowData.isFooter) {
                                cellProperties.readOnly = true;
                                cellProperties.isFooter = true;
                                cellProperties.className = 'ht-footer-row';
                            }
                            return cellProperties;
                        }}
                        className="custom-ledger-grid"
                    />
                </div>

                <div className="freelancer-actions">
                    <select
                        value={taxExcelMonth}
                        onChange={(event) => setTaxExcelMonth(Number(event.target.value))}
                        disabled={ledgerLoading || !!loadError || downloadingTaxExcel}
                        aria-label="세무용 엑셀 월 선택"
                        className="freelancer-export-month"
                    >
                        {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                            <option key={month} value={month}>{month}월</option>
                        ))}
                    </select>
                    <button
                        onClick={handleDownloadTaxExcel}
                        disabled={ledgerLoading || !!loadError || downloadingTaxExcel}
                        className="freelancer-action"
                    >
                        <FontAwesomeIcon icon={downloadingTaxExcel ? faSpinner : faFileExcel} spin={downloadingTaxExcel} />
                        세무서 제출 자료
                    </button>
                    <button
                        onClick={handleDownloadExcel}
                        disabled={ledgerLoading || !!loadError || downloadingExcel}
                        className="freelancer-action"
                    >
                        <FontAwesomeIcon icon={downloadingExcel ? faSpinner : faFileExcel} spin={downloadingExcel} />
                        엑셀 다운로드
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={ledgerLoading || !!loadError}
                        className="freelancer-action freelancer-action--primary"
                    >
                        <FontAwesomeIcon icon={faSave} />
                        {year}년 변경 내용 저장하기
                    </button>
                </div>
            </main>
            </section>
        </div>
    );
};

export default FreelancerPage;
