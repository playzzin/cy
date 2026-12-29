import React, { useEffect, useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { motion, useReducedMotion } from 'framer-motion';
import CompanyActivity from './components/CompanyActivity';
import { useCompanyActivity } from './companyActivity';
import { Link } from 'react-router-dom';
import { useSiteMode } from '../../contexts/SiteModeContext';
import CompanyHeroMark from './components/CompanyHeroMark';
import { useContent } from './showcase/content';
import { WorkDay } from './showcase/Day';
import CompanyOperations from './components/CompanyOperations';
import './CheongyeonHome.css';
import logoConstruction from '../../assets/logo_construction.jpg';
import ceoPortrait from '../../assets/ceo_portrait.png';

const Presentation = React.lazy(()=>import('./showcase/Presentation'));
const getDashboard2HeroVideoUrl = (dashboard2HeroVideoId:string) => {
    const baseUrl = `https://www.youtube.com/embed/${dashboard2HeroVideoId}?autoplay=1&mute=1&loop=1&playlist=${dashboard2HeroVideoId}&playsinline=1&rel=0&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1`;

    if (typeof window === 'undefined') return baseUrl;

    const origin = encodeURIComponent(window.location.origin);
    const pageUrl = encodeURIComponent(window.location.origin + window.location.pathname);
    return `${baseUrl}&origin=${origin}&widget_referrer=${pageUrl}`;
};

type CompanyProfile = {
    name: string;
    businessNumber: string;
    phone: string;
    address: string;
};

const formatBusinessNumber = (value: string): string => {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.length !== 10) return value || '등록 정보 확인 중';
    return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
};

const CheongyeonHome: React.FC<{ publicView?: boolean }> = ({ publicView = false }) => {
    const { isDarkMode, changeSite } = useSiteMode();
    const shouldReduceMotion = useReducedMotion();
    const [present,setPresent] = useState(false);
    const activity = useCompanyActivity();
    const [companyProfile, setCompanyProfile] = useState<CompanyProfile>({
        name: '청연이엔지',
        businessNumber: '',
        phone: '',
        address: '',
    });
    const { data:{video} }=useContent();
    const dashboard2HeroVideoThumbnailUrl = `https://i.ytimg.com/vi/${video}/hqdefault.jpg`;
    const dashboard2HeroVideoUrl = useMemo(()=>getDashboard2HeroVideoUrl(video), [video]);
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
        if (publicView) return;
        let active = true;
        void import('../../services/companyService')
            .then(({ companyService }) => companyService.getMyCompanyInfo())
            .then(company => {
                if (active && company) setCompanyProfile({
                    name: company.name || '청연이엔지',
                    businessNumber: String((company as any).businessNumber || ''),
                    phone: String((company as any).phone || (company as any).tel || ''),
                    address: String((company as any).address || ''),
                });
            }).catch(() => undefined);
        return () => { active = false; };
    }, [publicView]);

    const report = activity.report;
    const latest = report?.days[report.days.length - 1];
    const heroStats = report && latest ? [
        { label: '최근 출역 인원', value: latest.workers, unit: '명' },
        { label: '올해 누적 공수', value: report.days.reduce((sum, row) =>
            row.date.slice(0, 4) === report.through.slice(0, 4) ? sum + row.manDays : sum, 0), unit: '공수' },
        { label: '최근 출역 현장', value: latest.sites, unit: '곳' },
    ] : [];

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
                                    시공실적 보기 <FontAwesomeIcon icon={faArrowRight} aria-hidden="true" />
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

                            {!publicView && heroStats.length > 0 && activity.state === 'current' && report?.through === activity.today && (
                            <motion.div variants={revealVariant} className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
                                {heroStats.map((stat) => (
                                    <div key={stat.label} className="rounded-[8px] border border-[#dbe3ef] bg-white px-5 py-4 shadow-[0_16px_40px_rgba(15,23,42,0.06)]">
                                        <div className="text-xs font-bold text-[#334155]">{stat.label}</div>
                                        <div className="mt-2 flex items-end gap-1">
                                            <span className="text-3xl font-black text-[#111827]">{stat.value.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}</span>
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

            <div className="cy-present-open"><button type="button" className="cy-action" onClick={()=>setPresent(true)}>▶　회사소개 자동 재생</button><span>7개 장면 · 2분 20초</span></div>
            {present && <React.Suspense fallback={<span className="cy-wait"/>}><Presentation url={dashboard2HeroVideoUrl} feed={activity} close={()=>setPresent(false)}/></React.Suspense>}
            <WorkDay suspended={present}/>
            <CompanyOperations />
            <CompanyActivity feed={activity} />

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
