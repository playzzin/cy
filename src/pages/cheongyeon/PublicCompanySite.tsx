import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LockKeyhole, LogIn, Menu, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { SiteModeProvider } from '../../contexts/SiteModeContext';
import { readGoogleLoginRedirect } from '../../utils/googleLoginRedirect';
import { isDevPreviewFrame } from '../../utils/devPreviewRuntime';
import Login from '../../components/auth/Login';
import AppIntroScreen from '../../components/common/AppIntroScreen';
import './PublicCompanySite.css';

const erpPath = '/dashboard?entry=erp';
const pages = [
    ['/', '회사소개'],
    ['/company/greeting', '대표 인사말'],
    ['/company/history', '연혁·공사실적'],
    ['/company/philosophy', '경영철학'],
    ['/company/tech-vision', '기술 비전'],
    ['/company/directions', '오시는 길'],
];

// This shell deliberately has no ERP menu subscription, employee directory or notification provider.
export default function PublicCompanySite() {
    const { currentUser, loading } = useAuth();
    const { pathname, state } = useLocation();
    const navigate = useNavigate();
    const [returning] = useState(() => Boolean(readGoogleLoginRedirect()));
    const [open, setOpen] = useState(false);
    const [noticeHeight, setNoticeHeight] = useState(0);
    const toggle = useRef<HTMLButtonElement>(null);
    const header = useRef<HTMLElement>(null);
    const entry = currentUser ? erpPath : '/login';
    const loginState = currentUser ? undefined : { from: erpPath };

    // The development/staging notice above the router can wrap onto a second line.
    React.useLayoutEffect(() => {
        const notice = document.querySelector<HTMLElement>('#root > [role="note"]');
        if (!notice) return;
        const measure = () => setNoticeHeight(notice.offsetHeight);
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(notice);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        setOpen(false);
        window.scrollTo(0, 0);
    }, [pathname]);

    useEffect(() => {
        if (!open) return;
        const dismiss = (event: PointerEvent) => {
            if (!header.current?.contains(event.target as Node)) setOpen(false);
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
                toggle.current?.focus();
            }
        };
        document.addEventListener('pointerdown', dismiss);
        document.addEventListener('keydown', escape);
        return () => {
            document.removeEventListener('pointerdown', dismiss);
            document.removeEventListener('keydown', escape);
        };
    }, [open]);

    if (pathname === '/') {
        if (returning || state?.from || isDevPreviewFrame) return <Login />;
        if (loading) return <AppIntroScreen message="로그인 상태를 확인하는 중" />;
        if (currentUser && !state?.viewCompany) return <Navigate to={erpPath} replace />;
    }

    return (
        <SiteModeProvider currentSite="test" effectiveSite="test" siteData={null} currentSiteData={null}
            currentPosition="" currentPositionData={null} positions={[]} changePosition={() => {}}
            changeSite={() => navigate(entry, { state: loginState })} isDarkMode={false} toggleDarkMode={() => {}}>
            <div className="cy-public-site" style={{ '--cy-notice-height': noticeHeight + 'px' } as React.CSSProperties}>
                <header className="cy-public-header" ref={header}>
                    <div className="cy-public-bar">
                        <Link to="/" state={{ viewCompany: true }} onClick={() => setOpen(false)}
                            className="cy-public-brand" aria-label="청연이엔지 홈">청연<span>ENG</span></Link>
                        <button ref={toggle} type="button" className="cy-public-toggle" aria-expanded={open}
                            aria-label={open ? '사이트 메뉴 닫기' : '사이트 메뉴 열기'} aria-controls="cy-public-menu"
                            onClick={() => setOpen(value => !value)}>{open ? <X /> : <Menu />}</button>
                        <nav id="cy-public-menu" aria-label="청연이엔지 사이트" data-open={open} onClick={() => setOpen(false)}>
                            {pages.map(([path, label]) => (
                                <NavLink key={path} to={path} end state={path === '/' ? { viewCompany: true } : undefined}>
                                    {label}
                                </NavLink>
                            ))}
                            <Link to="/cheongyeon/organization">
                                조직도{!currentUser && <><LockKeyhole size={14} /><span className="sr-only">로그인 필요</span></>}
                            </Link>
                        </nav>
                        <Link className="cy-public-login" to={entry} state={loginState}>
                            <LogIn size={17} />{currentUser ? 'ERP 접속' : 'ERP 로그인'}
                        </Link>
                    </div>
                </header>
                <main><Outlet /></main>
            </div>
        </SiteModeProvider>
    );
}
