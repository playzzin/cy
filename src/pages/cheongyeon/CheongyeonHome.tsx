import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRight, faBuilding, faCalendarDays, faUsers } from '@fortawesome/free-solid-svg-icons';
import { motion, useReducedMotion } from 'framer-motion';
import { Bar, BarChart, Tooltip, XAxis, YAxis } from 'recharts';
import type { DailyReport } from '../../services/dailyReportService';
import { Link } from 'react-router-dom';
import { useSiteMode } from '../../contexts/SiteModeContext';
import CompanyHeroMark from './components/CompanyHeroMark';
import CompanyOperations from './components/CompanyOperations';
import './CheongyeonHome.css';
import logoConstruction from '../../assets/logo_construction.jpg';
import ceoPortrait from '../../assets/ceo_portrait.png';

const dashboard2HeroVideoId = 'itZAJ91VXLM';
const dashboard2HeroVideoThumbnailUrl = `https://i.ytimg.com/vi/${dashboard2HeroVideoId}/hqdefault.jpg`;

const getDashboard2HeroVideoUrl = () => {
    const baseUrl = `https://www.youtube.com/embed/${dashboard2HeroVideoId}?autoplay=1&mute=1&loop=1&playlist=${dashboard2HeroVideoId}&playsinline=1&rel=0&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1`;

    if (typeof window === 'undefined') return baseUrl;

    const origin = encodeURIComponent(window.location.origin);
    const pageUrl = encodeURIComponent(window.location.origin + window.location.pathname);
    return `${baseUrl}&origin=${origin}&widget_referrer=${pageUrl}`;
};

type DailyStatRow = {
    totalWorkers: number;
    totalManDay: number;
    siteCount: number;
    teamCount: number;
};

type DailyTrendRow = {
    dateKey: string;
    dateLabel: string;
    totalManDay: number;
    siteCount: number;
};

type SiteWorkerHighlight = {
    id: string;
    name: string;
    role: string;
    shifts: number;
};

type SiteHighlight = {
    key: string;
    siteName: string;
    latestDate: string;
    reportCount: number;
    totalWorkers: number;
    teamNames: string[];
    workers: SiteWorkerHighlight[];
};

type CompanyProfile = {
    name: string;
    businessNumber: string;
    phone: string;
    address: string;
};

type DashboardSnapshot = {
    latest: DailyStatRow;
    yearToDate: DailyStatRow;
    latestDateLabel: string;
    trend: DailyTrendRow[];
    highlights: SiteHighlight[];
};

const emptyStats: DailyStatRow = {
    totalWorkers: 0,
    totalManDay: 0,
    siteCount: 0,
    teamCount: 0,
};

const toDateString = (date: Date): string => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

const toDateNumber = (date: unknown): number => Number(String(date || '').replace(/-/g, '')) || 0;

const toKoreanDate = (date: string): string => {
    const [year, month, day] = String(date || '').split('-');
    if (!year || !month || !day) return '-';
    return `${year}.${month}.${day}`;
};

const formatNumber = (value: number, decimals = 0): string =>
    Number(value || 0).toLocaleString('ko-KR', {
        maximumFractionDigits: decimals,
        minimumFractionDigits: decimals,
    });

const formatBusinessNumber = (value: string): string => {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.length !== 10) return value || '등록 정보 확인 중';
    return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
};

const buildDateKeys = (days: number): string[] => {
    const end = new Date();
    end.setDate(end.getDate() - 1);
    const start = new Date(end);
    start.setDate(end.getDate() - (days - 1));

    return Array.from({ length: days }, (_, index) => {
        const current = new Date(start);
        current.setDate(start.getDate() + index);
        return toDateString(current);
    });
};

const computeStatRow = (reports: DailyReport[]): DailyStatRow => {
    const workers = new Set<string>();
    const sites = new Set<string>();
    const teams = new Set<string>();
    let totalManDay = 0;

    reports.forEach((report) => {
        const siteKey = String(report.siteId || report.siteName || '').trim();
        const teamKey = String((report as any).teamId || report.teamName || '').trim();
        if (siteKey) sites.add(siteKey);
        if (teamKey) teams.add(teamKey);

        (report.workers || []).forEach((worker) => {
            const workerKey = String(worker.workerId || worker.name || '').trim();
            if (workerKey) workers.add(workerKey);
            totalManDay += typeof worker.manDay === 'number' ? worker.manDay : 0;
        });
    });

    return {
        totalWorkers: workers.size,
        totalManDay: Math.round(totalManDay * 10) / 10,
        siteCount: sites.size,
        teamCount: teams.size,
    };
};

const buildDailyTrend = (reports: DailyReport[], dateKeys: string[]): DailyTrendRow[] => {
    const buckets = new Map<string, { totalManDay: number; siteSet: Set<string> }>();
    dateKeys.forEach((key) => buckets.set(key, { totalManDay: 0, siteSet: new Set<string>() }));

    reports.forEach((report) => {
        const dateKey = String(report.date || '').trim();
        const bucket = buckets.get(dateKey);
        if (!bucket) return;

        const siteKey = String(report.siteId || report.siteName || '').trim();
        if (siteKey) bucket.siteSet.add(siteKey);

        (report.workers || []).forEach((worker) => {
            bucket.totalManDay += typeof worker.manDay === 'number' ? worker.manDay : 0;
        });
    });

    return dateKeys.map((dateKey) => {
        const bucket = buckets.get(dateKey);
        return {
            dateKey,
            dateLabel: dateKey.slice(5).replace('-', '.'),
            totalManDay: Math.round((bucket?.totalManDay || 0) * 10) / 10,
            siteCount: bucket?.siteSet.size || 0,
        };
    });
};

const buildSiteHighlights = (reports: DailyReport[]): SiteHighlight[] => {
    const grouped = new Map<string, {
        key: string;
        siteName: string;
        latestDate: string;
        reportCount: number;
        teamNames: Set<string>;
        workerMap: Map<string, SiteWorkerHighlight>;
    }>();

    [...reports]
        .sort((a, b) => toDateNumber(b.date) - toDateNumber(a.date))
        .forEach((report) => {
            const siteName = String(report.siteName || '').trim() || '현장명 미등록';
            const siteId = String(report.siteId || '').trim();
            const key = siteId || `site:${siteName}`;

            if (!grouped.has(key)) {
                grouped.set(key, {
                    key,
                    siteName,
                    latestDate: String(report.date || ''),
                    reportCount: 0,
                    teamNames: new Set<string>(),
                    workerMap: new Map<string, SiteWorkerHighlight>(),
                });
            }

            const bucket = grouped.get(key)!;
            bucket.reportCount += 1;
            if (toDateNumber(report.date) > toDateNumber(bucket.latestDate)) {
                bucket.latestDate = String(report.date || '');
            }

            const teamName = String(report.teamName || '').trim();
            if (teamName) bucket.teamNames.add(teamName);

            (report.workers || []).forEach((worker, index) => {
                const name = String(worker.name || '').trim() || `작업자 ${index + 1}`;
                const workerId = String(worker.workerId || '').trim();
                const workerKey = workerId || `${name}:${index}`;
                const role = String(worker.role || '').trim() || '작업';
                const shifts = Number(worker.manDay) > 0 ? Number(worker.manDay) : 1;
                const existing = bucket.workerMap.get(workerKey);

                if (existing) {
                    existing.shifts += shifts;
                    if (existing.role === '작업' && role !== '작업') existing.role = role;
                    return;
                }

                bucket.workerMap.set(workerKey, { id: workerKey, name, role, shifts });
            });
        });

    return Array.from(grouped.values())
        .map((bucket) => ({
            key: bucket.key,
            siteName: bucket.siteName,
            latestDate: bucket.latestDate,
            reportCount: bucket.reportCount,
            totalWorkers: bucket.workerMap.size,
            teamNames: Array.from(bucket.teamNames).slice(0, 3),
            workers: Array.from(bucket.workerMap.values())
                .sort((a, b) => b.shifts - a.shifts)
                .slice(0, 5),
        }))
        .sort((a, b) => toDateNumber(b.latestDate) - toDateNumber(a.latestDate))
        .slice(0, 6);
};

const buildSnapshot = (recentReports: DailyReport[], yearReports: DailyReport[]): DashboardSnapshot => {
    const dateKeys = buildDateKeys(14);
    const latestDate = recentReports.reduce((latest, report) => {
        const reportDate = String(report.date || '');
        return toDateNumber(reportDate) > toDateNumber(latest) ? reportDate : latest;
    }, '');
    const latestReports = latestDate
        ? recentReports.filter((report) => String(report.date || '') === latestDate)
        : [];

    return {
        latest: computeStatRow(latestReports),
        yearToDate: computeStatRow(yearReports),
        latestDateLabel: latestDate ? toKoreanDate(latestDate) : '최근 일보 없음',
        trend: buildDailyTrend(recentReports, dateKeys),
        highlights: buildSiteHighlights(recentReports),
    };
};

const defaultSnapshot: DashboardSnapshot = {
    latest: emptyStats,
    yearToDate: emptyStats,
    latestDateLabel: '최근 일보 없음',
    trend: buildDailyTrend([], buildDateKeys(14)),
    highlights: [],
};

type AnimatedNumberProps = {
    value: number;
    decimals?: number;
    suffix?: string;
    className?: string;
};

const AnimatedNumber: React.FC<AnimatedNumberProps> = ({ value, decimals = 0, suffix = '', className }) => {
    const shouldReduceMotion = useReducedMotion();
    const numberRef = useRef<HTMLSpanElement | null>(null);
    const frameRef = useRef(0);
    const [display, setDisplay] = useState(() => (shouldReduceMotion ? value : 0));

    useEffect(() => {
        if (shouldReduceMotion) {
            setDisplay(value);
            return;
        }

        const element = numberRef.current;
        if (!element) return;

        const startAnimation = () => {
            cancelAnimationFrame(frameRef.current);
            setDisplay(0);

            const start = performance.now();
            const duration = 950;

            const tick = (now: number) => {
                const progress = Math.min(1, (now - start) / duration);
                const eased = 1 - Math.pow(1 - progress, 3);
                setDisplay(value * eased);
                if (progress < 1) frameRef.current = requestAnimationFrame(tick);
            };

            frameRef.current = requestAnimationFrame(tick);
        };

        let wasInView = false;
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting && !wasInView) {
                wasInView = true;
                startAnimation();
                return;
            }

            if (!entry.isIntersecting) {
                wasInView = false;
                cancelAnimationFrame(frameRef.current);
                setDisplay(0);
            }
        }, {
            rootMargin: '-8% 0px -8% 0px',
            threshold: 0.35,
        });

        observer.observe(element);

        return () => {
            observer.disconnect();
            cancelAnimationFrame(frameRef.current);
        };
    }, [decimals, shouldReduceMotion, value]);

    return <span ref={numberRef} className={className}>{formatNumber(display, decimals)}{suffix}</span>;
};

const CheongyeonHome: React.FC<{ publicView?: boolean }> = ({ publicView = false }) => {
    const { isDarkMode, changeSite } = useSiteMode();
    const shouldReduceMotion = useReducedMotion();
    const [snapshot, setSnapshot] = useState<DashboardSnapshot>(defaultSnapshot);
    const [companyProfile, setCompanyProfile] = useState<CompanyProfile>({
        name: '청연이엔지',
        businessNumber: '',
        phone: '',
        address: '',
    });
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const chartRef = useRef<HTMLDivElement | null>(null);
    const chartWasInViewRef = useRef(false);
    const [chartWidth, setChartWidth] = useState(0);
    const [chartAnimationKey, setChartAnimationKey] = useState(0);
    const [chartVisibleDays, setChartVisibleDays] = useState(0);
    const dashboard2HeroVideoUrl = useMemo(getDashboard2HeroVideoUrl, []);
    const [isDashboard2HeroVideoVisible, setIsDashboard2HeroVideoVisible] = useState(false);

    const revealVariant = useMemo(() => ({
        hidden: { opacity: shouldReduceMotion ? 1 : 0, y: shouldReduceMotion ? 0 : 34 },
        visible: {
            opacity: 1,
            y: 0,
            transition: {
                duration: shouldReduceMotion ? 0 : 0.72,
            },
        },
    }), [shouldReduceMotion]);

    const staggerVariant = useMemo(() => ({
        hidden: {},
        visible: {
            transition: {
                staggerChildren: shouldReduceMotion ? 0 : 0.09,
                delayChildren: shouldReduceMotion ? 0 : 0.08,
            },
        },
    }), [shouldReduceMotion]);

    useEffect(() => {
        document.body.classList.add('dashboard2-codeit-theme');
        return () => document.body.classList.remove('dashboard2-codeit-theme');
    }, []);

    useEffect(() => {
        const element = chartRef.current;
        if (!element) return;

        const updateChartWidth = () => {
            setChartWidth(Math.max(0, Math.floor(element.getBoundingClientRect().width)));
        };

        updateChartWidth();

        const observer = new ResizeObserver(updateChartWidth);
        observer.observe(element);
        window.addEventListener('resize', updateChartWidth);

        return () => {
            observer.disconnect();
            window.removeEventListener('resize', updateChartWidth);
        };
    }, []);

    useEffect(() => {
        const element = chartRef.current;
        if (!element || shouldReduceMotion) return;

        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting && !chartWasInViewRef.current) {
                chartWasInViewRef.current = true;
                setChartVisibleDays(0);
                setChartAnimationKey((key) => key + 1);
                return;
            }

            if (!entry.isIntersecting) {
                chartWasInViewRef.current = false;
                setChartVisibleDays(0);
            }
        }, {
            rootMargin: '-12% 0px -12% 0px',
            threshold: 0.32,
        });

        observer.observe(element);
        return () => observer.disconnect();
    }, [shouldReduceMotion]);

    useEffect(() => {
        const totalDays = snapshot.trend.length;

        if (shouldReduceMotion) {
            setChartVisibleDays(totalDays);
            return;
        }

        if (chartAnimationKey <= 0 || totalDays === 0) {
            setChartVisibleDays(0);
            return;
        }

        let nextDay = 0;
        setChartVisibleDays(0);

        const timer = window.setInterval(() => {
            nextDay += 1;
            setChartVisibleDays(Math.min(nextDay, totalDays));

            if (nextDay >= totalDays) {
                window.clearInterval(timer);
            }
        }, 130);

        return () => window.clearInterval(timer);
    }, [chartAnimationKey, shouldReduceMotion, snapshot.trend.length]);

    useEffect(() => {
        if (publicView) return;
        let cancelled = false;

        const loadDashboard = async () => {
            setLoading(true);
            setLoadError('');

            try {
                const [{ dailyReportService }, { companyService }] = await Promise.all([
                    import('../../services/dailyReportService'),
                    import('../../services/companyService'),
                ]);
                if (cancelled) return;
                const today = new Date();
                const recentStart = new Date(today);
                recentStart.setDate(today.getDate() - 30);
                const yearStart = new Date(today.getFullYear(), 0, 1);

                const [recentReports, yearReports, company] = await Promise.all([
                    dailyReportService.getReports({
                        startDate: toDateString(recentStart),
                        endDate: toDateString(today),
                    }),
                    dailyReportService.getReports({
                        startDate: toDateString(yearStart),
                        endDate: toDateString(today),
                    }),
                    companyService.getMyCompanyInfo().catch(() => null),
                ]);

                if (cancelled) return;

                setSnapshot(buildSnapshot(recentReports, yearReports));
                if (company) {
                    setCompanyProfile({
                        name: company.name || '청연이엔지',
                        businessNumber: String((company as any).businessNumber || ''),
                        phone: String((company as any).phone || (company as any).tel || ''),
                        address: String((company as any).address || ''),
                    });
                }
            } catch (error) {
                console.error('Failed to load dashboard2 data:', error);
                if (!cancelled) {
                    setSnapshot(defaultSnapshot);
                    setLoadError('대시보드 데이터를 불러오지 못했습니다.');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        loadDashboard();

        return () => {
            cancelled = true;
        };
    }, [publicView]);

    const heroStats = useMemo(() => [
        {
            label: '최근 투입 인원',
            value: snapshot.latest.totalWorkers,
            unit: '명',
            decimals: 0,
        },
        {
            label: '올해 누적 공수',
            value: snapshot.yearToDate.totalManDay,
            unit: '공수',
            decimals: 1,
        },
        {
            label: '최근 활성 현장',
            value: snapshot.latest.siteCount,
            unit: '곳',
            decimals: 0,
        },
    ], [snapshot]);

    const summaryCards = useMemo(() => [
        {
            label: '최근 일보 기준',
            value: snapshot.latestDateLabel,
            helper: loading ? '집계 중' : '가장 최근 등록된 일보',
            icon: faCalendarDays,
            color: '#4f7cff',
        },
        {
            label: '최근 현장',
            value: `${formatNumber(snapshot.latest.siteCount)}곳`,
            helper: `${formatNumber(snapshot.latest.teamCount)}개 팀 연결`,
            icon: faBuilding,
            color: '#00b894',
        },
        {
            label: '올해 누적 인원',
            value: `${formatNumber(snapshot.yearToDate.totalWorkers)}명`,
            helper: `${formatNumber(snapshot.yearToDate.totalManDay, 1)} 공수 기록`,
            icon: faUsers,
            color: '#7c3aed',
        },
    ], [loading, snapshot]);

    const animatedTrend = useMemo(() => (
        snapshot.trend.map((row, index) => (
            index < chartVisibleDays
                ? row
                : { ...row, totalManDay: 0, siteCount: 0 }
        ))
    ), [chartVisibleDays, snapshot.trend]);

    const handleMenuClick = (targetId: string) => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: shouldReduceMotion ? 'auto' : 'smooth', block: 'start' });
    };

    return (
        <div className={`codeit-dashboard2 min-h-screen bg-[#ffffff] text-[#333236] ${isDarkMode ? 'dashboard2-dark' : 'dashboard2-light'}`} style={{ fontFamily: 'Pretendard, SpoqaHanSansNeo, Apple SD Gothic Neo, Noto Sans KR, sans-serif' }}>
            <section id="cheongyeon-intro" className="scroll-mt-[132px] overflow-hidden">
                <div className="relative overflow-hidden bg-[#f8fafc] px-5 pb-16 pt-5 text-[#111827] md:px-8 md:pb-20 md:pt-8">
                    <div
                        className="absolute inset-0 opacity-80"
                        style={{
                            backgroundImage: 'linear-gradient(rgba(15,23,42,0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(15,23,42,0.055) 1px, transparent 1px)',
                            backgroundSize: '64px 64px',
                        }}
                    />
                    <div aria-hidden="true" className="company-intro-wash absolute inset-y-0 left-0 w-[48%]" />
                    <div className="relative mx-auto max-w-[1180px]">
                        <div className="company-intro-bar">
                            <p>청연이엔지 회사소개</p>
                            {publicView ? (
                                <Link className="company-erp-entry" to="/company/history">
                                    공사실적 보기 <FontAwesomeIcon icon={faArrowRight} aria-hidden="true" />
                                </Link>
                            ) : (
                                <button type="button" className="company-erp-entry" onClick={() => changeSite('admin')}>
                                    ERP 접속
                                    <FontAwesomeIcon icon={faArrowRight} aria-hidden="true" />
                                </button>
                            )}
                        </div>
                        <div className="company-intro-media">
                            <CompanyHeroMark />
                            <motion.div
                                initial={shouldReduceMotion ? false : { opacity: 0, x: 40, scale: 0.98 }}
                                animate={{ opacity: 1, x: 0, scale: 1 }}
                                transition={{ duration: shouldReduceMotion ? 0 : 0.8, delay: 0.18 }}
                                className="relative aspect-video w-full overflow-hidden bg-[#080c16]"
                            >
                                <img
                                    src={dashboard2HeroVideoThumbnailUrl}
                                    alt=""
                                    aria-hidden="true"
                                    className="absolute inset-0 h-full w-full object-cover"
                                />
                                <iframe
                                    src={dashboard2HeroVideoUrl}
                                    title="청연이엔지 회사소개 영상"
                                    onLoad={() => setIsDashboard2HeroVideoVisible(true)}
                                    className={`pointer-events-none absolute left-1/2 top-1/2 h-[130%] w-[130%] max-w-none -translate-x-1/2 -translate-y-1/2 border-0 transition-opacity duration-500 ${
                                        isDashboard2HeroVideoVisible ? 'opacity-100' : 'opacity-0'
                                    }`}
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                    referrerPolicy="strict-origin-when-cross-origin"
                                    tabIndex={-1}
                                    aria-hidden="true"
                                />
                            </motion.div>
                        </div>

                        <motion.div
                            initial={shouldReduceMotion ? false : 'hidden'}
                            animate="visible"
                            variants={staggerVariant}
                            className="mt-12"
                        >
                            <motion.p variants={revealVariant} className="text-sm font-bold text-[#334155] [word-break:keep-all]">
                                청연이엔지는 기술, 현장, 사람, 사회의 가치를 한 화면에서 연결합니다.
                            </motion.p>

                            <motion.h1 variants={revealVariant} className="mt-7 text-4xl font-black leading-[1.05] text-[#111827] md:text-6xl lg:text-7xl" style={{ wordBreak: 'keep-all' }}>
                                <span className="company-intro-highlight bg-clip-text text-transparent">신뢰와 기술</span>로
                                <br />
                                현장의 미래를 운영합니다
                            </motion.h1>
                            <motion.p variants={revealVariant} className="mt-6 max-w-[720px] text-lg font-semibold leading-8 text-[#334155] md:text-xl" style={{ wordBreak: 'keep-all' }}>
                                청연이엔지는 시공 실행력과 데이터 운영 시스템을 함께 설계해 현장 기록, 인력 배치, 협력사 흐름을 하나의 기준으로 연결합니다.
                            </motion.p>

                            {!publicView && (
                            <motion.div variants={revealVariant} className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
                                {heroStats.map((stat) => (
                                    <div key={stat.label} className="rounded-[8px] border border-[#dbe3ef] bg-white px-5 py-4 shadow-[0_16px_40px_rgba(15,23,42,0.06)]">
                                        <div className="text-xs font-bold text-[#334155]">{stat.label}</div>
                                        <div className="mt-2 flex items-end gap-1">
                                            <AnimatedNumber value={stat.value} decimals={stat.decimals} className="text-3xl font-black text-[#111827]" />
                                            <span className="pb-1 text-sm font-extrabold text-[#0891b2]">{stat.unit}</span>
                                        </div>
                                    </div>
                                ))}
                            </motion.div>
                            )}
                        </motion.div>
                    </div>
                </div>
            </section>

            <CompanyOperations />

            {!publicView && (
                <section className="px-5 py-16 md:px-8" aria-label="현장 운영 현황">
                    <motion.div
                        initial={shouldReduceMotion ? false : 'hidden'}
                        whileInView="visible"
                        viewport={{ once: true, amount: 0.1 }}
                        variants={staggerVariant}
                        className="mx-auto max-w-[1180px]"
                    >
                        <motion.h2 variants={revealVariant} className="text-3xl font-black text-[#111827]">
                            현장 운영 현황
                        </motion.h2>
                        <motion.div variants={revealVariant} className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
                            {summaryCards.map((card) => (
                                <motion.div key={card.label} whileHover={shouldReduceMotion ? undefined : { y: -6 }} className="flex items-center gap-4 rounded-[8px] border border-[#eef0f6] bg-white p-5 shadow-[0_14px_36px_rgba(21,27,45,0.05)]">
                                    <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-[8px] text-xl text-white" style={{ backgroundColor: card.color }}>
                                        <FontAwesomeIcon icon={card.icon} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-sm font-bold text-[#475569]">{card.label}</div>
                                        <div className="mt-1 text-xl font-black text-[#24242a]" style={{ wordBreak: 'keep-all' }}>{card.value}</div>
                                        <div className="mt-1 text-sm font-semibold text-[#475569]">{card.helper}</div>
                                    </div>
                                </motion.div>
                            ))}
                        </motion.div>

                        <motion.div variants={revealVariant} className="mt-8 rounded-[8px] border border-[#273244] bg-[#182133] p-6 text-white">
                            <div className="mb-5 flex flex-col justify-between gap-3 md:flex-row md:items-end">
                                <div>
                                    <p className="text-sm font-extrabold text-[#73a4ff]">최근 14일 공수</p>
                                    <h3 className="mt-2 text-2xl font-black">현장 기록 추이</h3>
                                </div>
                                <div className="text-sm font-semibold text-[#c7d0df]">
                                    {loading ? '데이터 집계 중' : `${formatNumber(snapshot.yearToDate.totalManDay, 1)} 공수 누적`}
                                </div>
                            </div>
                            <div ref={chartRef} className="h-[280px] min-w-0 overflow-hidden">
                                {chartWidth > 0 ? (
                                    <BarChart key={`daily-trend-${chartAnimationKey}`} width={chartWidth} height={280} data={animatedTrend}>
                                        <XAxis dataKey="dateLabel" axisLine={false} tickLine={false} tick={{ fill: '#aab6c8', fontSize: 12 }} />
                                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#aab6c8', fontSize: 12 }} width={40} />
                                        <Tooltip
                                            cursor={{ fill: 'rgba(79,124,255,0.12)' }}
                                            formatter={(value: unknown, name: unknown) => [
                                                name === 'siteCount'
                                                    ? `${formatNumber(Number(value || 0))}곳`
                                                    : `${formatNumber(Number(value || 0), 1)}공수`,
                                                name === 'siteCount' ? '현장 수' : '투입 공수',
                                            ]}
                                            labelFormatter={(label) => `${label}`}
                                            contentStyle={{
                                                backgroundColor: '#ffffff',
                                                border: '1px solid #e2e5ee',
                                                borderRadius: '8px',
                                                color: '#24242a',
                                                boxShadow: '0 18px 45px rgba(0,0,0,0.12)',
                                            }}
                                        />
                                        <Bar
                                            dataKey="totalManDay"
                                            fill="#4f7cff"
                                            radius={[8, 8, 0, 0]}
                                            isAnimationActive={!shouldReduceMotion}
                                            animationBegin={0}
                                            animationDuration={280}
                                        />
                                        <Bar
                                            dataKey="siteCount"
                                            fill="#9d2cff"
                                            radius={[8, 8, 0, 0]}
                                            isAnimationActive={!shouldReduceMotion}
                                            animationBegin={40}
                                            animationDuration={280}
                                        />
                                    </BarChart>
                                ) : (
                                    <div className="h-full rounded-[8px] bg-[#111827]" />
                                )}
                            </div>
                        </motion.div>
                        {snapshot.highlights.length > 0 && (
                            <motion.div variants={revealVariant} className="mt-12">
                                <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
                                    <div>
                                        <p className="text-sm font-extrabold text-[#047857]">현장 포트폴리오</p>
                                        <h3 className="mt-2 text-2xl font-black text-[#24242a] md:text-3xl">최근 현장 기록</h3>
                                    </div>
                                    <div className="text-sm font-bold text-[#475569]">최근 등록된 일보를 기준으로 구성됩니다.</div>
                                </div>
                                <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                                    {snapshot.highlights.slice(0, 3).map((site) => (
                                        <motion.article key={site.key} whileHover={shouldReduceMotion ? undefined : { y: -7 }} className="rounded-[8px] border border-[#e2e5ee] bg-white p-6 shadow-[0_18px_45px_rgba(21,27,45,0.05)]">
                                            <div className="flex items-start justify-between gap-3">
                                                <div>
                                                    <div className="text-sm font-extrabold text-[#1d4ed8]">{site.latestDate ? toKoreanDate(site.latestDate) : '기록 준비'}</div>
                                                    <h4 className="mt-2 text-xl font-black text-[#24242a]" style={{ wordBreak: 'keep-all' }}>{site.siteName}</h4>
                                                </div>
                                                <div className="rounded-[8px] bg-[#f0f4ff] px-3 py-2 text-sm font-black text-[#1d4ed8]">{formatNumber(site.reportCount)}건</div>
                                            </div>
                                            <div className="mt-6 grid grid-cols-2 gap-3">
                                                <div className="rounded-[8px] bg-[#f7f8fb] p-4">
                                                    <div className="text-xs font-bold text-[#475569]">참여 인원</div>
                                                    <div className="mt-1 text-2xl font-black text-[#24242a]">{formatNumber(site.totalWorkers)}명</div>
                                                </div>
                                                <div className="rounded-[8px] bg-[#f7f8fb] p-4">
                                                    <div className="text-xs font-bold text-[#475569]">연결 팀</div>
                                                    <div className="mt-1 text-2xl font-black text-[#24242a]">{formatNumber(site.teamNames.length)}팀</div>
                                                </div>
                                            </div>
                                            <div className="mt-5 flex flex-wrap gap-2">
                                                {(site.teamNames.length > 0 ? site.teamNames : ['현장팀']).map((team) => (
                                                    <span key={team} className="rounded-[8px] border border-[#e2e5ee] px-3 py-1.5 text-xs font-extrabold text-[#334155]">{team}</span>
                                                ))}
                                            </div>
                                        </motion.article>
                                    ))}
                                </div>
                            </motion.div>
                        )}
                        {loadError && (
                            <motion.div variants={revealVariant} className="mt-6 rounded-[8px] bg-[#fff4f0] px-4 py-3 text-sm font-bold text-[#d3542f]">
                                {loadError}
                            </motion.div>
                        )}
                    </motion.div>
                </section>
            )}

            <section id="cheongyeon-impact" className="scroll-mt-[132px] bg-[#111827] px-5 py-20 text-white md:px-8">
                <motion.div
                    initial={shouldReduceMotion ? false : 'hidden'}
                    whileInView="visible"
                    viewport={{ once: true, amount: 0.18 }}
                    variants={staggerVariant}
                    className="mx-auto max-w-[1180px]"
                >
                    <motion.h2 variants={revealVariant} className="text-3xl font-black leading-tight md:text-5xl [word-break:keep-all]">
                        안전한 출근부터 정확한 정산까지
                    </motion.h2>
                    <motion.p variants={revealVariant} className="mt-5 max-w-2xl text-lg leading-8 text-[#c7d0df] [word-break:keep-all]">
                        청연은 현장에 도착한 인원과 그날의 작업을 매일 기록합니다. 작업자와 협력사가 정산 내역을 확인할 때 그 기록이 근거가 됩니다.
                    </motion.p>
                    <motion.div variants={revealVariant} className="mt-8 flex flex-wrap gap-5 text-base font-bold">
                        <Link to={publicView ? '/company/business' : '/design/management'} className="inline-flex items-center gap-2 text-[#9edfff]">
                            사업영역 자세히 보기 <FontAwesomeIcon icon={faArrowRight} aria-hidden="true" />
                        </Link>
                        <Link to={publicView ? '/company/greeting' : '/cheongyeon/greeting'} className="inline-flex items-center gap-2 text-white">
                            대표인사말 보기 <FontAwesomeIcon icon={faArrowRight} aria-hidden="true" />
                        </Link>
                    </motion.div>

                    <motion.div variants={revealVariant} className="mt-12 rounded-[8px] border border-[#273244] bg-[#182133] p-7">
                        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                            <div className="flex items-center gap-4">
                                <img src={ceoPortrait} alt="청연 대표 이미지" className="h-16 w-16 rounded-[8px] object-cover object-top" />
                                <div>
                                    <div className="text-2xl font-black">{companyProfile.name || '청연이엔지'}</div>
                                    <div className="mt-1 text-sm font-semibold text-[#c7d0df]">현장 운영 데이터를 하나로 연결합니다.</div>
                                </div>
                            </div>
                            <motion.button
                                type="button"
                                onClick={() => handleMenuClick('cheongyeon-intro')}
                                whileHover={shouldReduceMotion ? undefined : { y: -3 }}
                                whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
                                className="inline-flex h-12 items-center justify-center gap-2 rounded-[8px] bg-white px-5 text-sm font-extrabold text-[#24242a]"
                            >
                                처음으로
                                <FontAwesomeIcon icon={faArrowRight} />
                            </motion.button>
                        </div>
                    </motion.div>
                </motion.div>
            </section>

            <footer className="border-t border-[#e8eaf1] bg-[#f7f8fb] px-5 py-10 md:px-8">
                <div className="mx-auto flex max-w-[1180px] flex-col gap-8 md:flex-row md:items-center md:justify-between">
                    <div className="flex items-center gap-4">
                        <img src={logoConstruction} alt="청연이엔지 로고" className="h-14 w-14 rounded-[8px] object-cover" />
                        <div>
                            <div className="text-2xl font-black text-[#24242a]">{companyProfile.name || '청연이엔지'}</div>
                            <div className="mt-1 text-sm font-semibold text-[#475569]">기술과 현장을 연결하는 운영 파트너</div>
                        </div>
                    </div>
                    {!publicView && (
                    <div className="grid grid-cols-1 gap-3 text-sm font-semibold text-[#475569] md:grid-cols-3">
                        <span>{formatBusinessNumber(companyProfile.businessNumber)}</span>
                        <span>{companyProfile.phone || '연락처 확인 중'}</span>
                        <span className="md:text-right">{companyProfile.address || '주소 확인 중'}</span>
                    </div>
                    )}
                </div>
            </footer>
        </div>
    );
};

export default CheongyeonHome;
