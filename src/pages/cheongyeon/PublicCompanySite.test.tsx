import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import Login from '../../components/auth/Login';
import PrivateRoute from '../../components/auth/PrivateRoute';
import { rememberGoogleLoginRedirect } from '../../utils/googleLoginRedirect';
import { companyService } from '../../services/companyService';
import { dailyReportService } from '../../services/dailyReportService';
import PublicCompanySite from './PublicCompanySite';
import CheongyeonHome from './CheongyeonHome';
import CheongyeonDirectionsPage from './CheongyeonDirectionsPage';
import PublicOrganization from './PublicOrganization';
import { companySiteMenu, publicCompanyPages } from '../../constants/publicCompanyPages';
import ProjectRedirect from '../../routes/ProjectRedirect';

jest.mock('../../config/deploymentEnvironment', () => ({ isStaging: true }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../../utils/devAdminSession', () => ({ isDevAdminAllowed: () => false }));
jest.mock('../../utils/devPreviewRuntime', () => ({ isDevPreviewFrame: false }));
jest.mock('../../services/companyService', () => ({ companyService: { getMyCompanyInfo: jest.fn() } }));
jest.mock('./companyActivity', () => ({ useCompanyActivity: () => ({ state: 'loading' }) }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { getReports: jest.fn() } }));

const google = jest.fn();
const originalObserver = window.IntersectionObserver;
const scrollTo = window.scrollTo;
beforeEach(() => {
    window.scrollTo = jest.fn();
    window.IntersectionObserver = jest.fn(() => ({ observe: jest.fn(), unobserve: jest.fn(), disconnect: jest.fn() })) as any;
});
afterEach(() => {
    window.IntersectionObserver = originalObserver;
    window.scrollTo = scrollTo;
});
beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    (useAuth as jest.Mock).mockReturnValue({ loading: false, currentUser: null, loginWithGoogle: google });
});

function LocationProbe() {
    const location = useLocation();
    return <div>{location.pathname + location.search + location.hash}</div>;
}

function openSite(path = '/') {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route element={<PublicCompanySite />}>
                    <Route path="/" element={<CheongyeonHome publicView />} />
                    <Route path="/company/organization" element={<PublicOrganization />} />
                    <Route path="/company/greeting" element={<LocationProbe />} />
                    <Route path="/company/business" element={<LocationProbe />} />
                    <Route path="/company/projects" element={<LocationProbe />} />
                    <Route path="/company/directions" element={<CheongyeonDirectionsPage publicView />} />
                </Route>
                <Route path="/login" element={<Login />} />
                <Route path="/gallery/projects" element={<ProjectRedirect />} />
                <Route path="*" element={<PrivateRoute><LocationProbe /></PrivateRoute>} />
            </Routes>
        </MemoryRouter>,
    );
}

it('로그인 전 CRA 회사소개에는 공개 집계만 있고 원본 일보·회사 DB는 조회하지 않는다', async () => {
    const { unmount } = openSite();
    expect(await screen.findByRole('link', { name: '시공실적 보기' })).toHaveAttribute('href', '/company/history');
    expect(screen.getByRole('link', { name: 'ERP 로그인' })).toHaveAttribute('href', '/login');
    expect(screen.queryByText(/올해 누적 인원|최근 현장|데이터 집계 중|연락처 확인 중/)).toBeNull();
    const video = screen.getByTitle('청연이엔지 회사소개 영상');
    const src = new URL(video.getAttribute('src')!);
    expect(src.origin + src.pathname).toBe('https://www.youtube.com/embed/itZAJ91VXLM');
    expect(Object.fromEntries(src.searchParams)).toMatchObject({
        autoplay: '1', mute: '1', playsinline: '1', loop: '1', playlist: 'itZAJ91VXLM',
    });
    expect(screen.queryByRole('button', { name: /회사소개 자동 재생/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/7개 장면|2분 20초/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '청연의 하루' })).toBeVisible();
    expect(screen.getByRole('group', { name: '서류 자동화' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '인력 배치' })).toBeInTheDocument();
    expect(screen.queryByText(/상용 운영 패키지/)).toBeNull();
    expect(screen.getByRole('heading', { name: '현장 운영 현황' })).toBeVisible();
    expect(video).toHaveClass('opacity-0');
    fireEvent.load(video);
    expect(video).toHaveClass('opacity-100');
    expect(screen.queryByRole('link', { name: '오시는 길' })).toBeNull();
    unmount();
    openSite('/company/directions');
    expect(await screen.findByTitle('청연ENG 오시는길 구글지도')).toBeInTheDocument();
    expect(screen.queryByText(/대표번호/)).toBeNull();
    expect(companyService.getMyCompanyInfo).not.toHaveBeenCalled();
    expect(dailyReportService.getReports).not.toHaveBeenCalled();
});

it('공개 홈의 ERP 로그인은 업무 대시보드로 복귀하도록 요청한다', () => {
    openSite();
    fireEvent.click(screen.getByRole('link', { name: 'ERP 로그인' }));
    fireEvent.click(screen.getByRole('button', { name: 'Google로 로그인' }));
    expect(google).toHaveBeenCalledWith({ remember: true, returnPath: '/dashboard?entry=erp' });
});

it('주소를 직접 입력한 로그인도 직전 회사 사이트 대신 업무 대시보드로 복귀한다', () => {
    openSite('/login');
    fireEvent.click(screen.getByRole('button', { name: 'Google로 로그인' }));
    expect(google).toHaveBeenCalledWith({ remember: true, returnPath: '/dashboard?entry=erp' });
});

it('공개 내비게이션 여섯 항목을 순서대로 표시하고 같은 네트워크 보기를 연다', async () => {
    openSite();
    const menu = within(screen.getByRole('navigation', { name: '청연이엔지 사이트' }));
    expect(menu.getAllByRole('link').map(link => link.textContent))
        .toEqual(['회사소개', '시공실적', '대표인사말', '네트워크', '사업영역', '프로젝트']);
    expect(menu.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(publicCompanyPages.map(item => item.path));
    fireEvent.click(menu.getByRole('link', { name: '네트워크' }));
    expect(await screen.findByRole('heading', { name: '네트워크' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '흐름 지도' })).toBeInTheDocument();
    for (const name of ['오르빗', '팀장', '계층도', '목록']) expect(screen.getByRole('button', { name })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '목록' }));
    expect(screen.getByText('김예시')).toBeVisible();
    fireEvent.click(menu.getByRole('link', { name: '사업영역' }));
    expect(screen.getByText('/company/business')).toBeInTheDocument();
    expect(companyService.getMyCompanyInfo).not.toHaveBeenCalled();
    expect(dailyReportService.getReports).not.toHaveBeenCalled();
});

it.each([
    ['/cheongyeon/organization', '네트워크'],
    ['/cheongyeon/philosophy', '/company/greeting#ceo-values'],
    ['/cheongyeon/tech-vision', '/company/greeting#ceo-vision'],
    ['/design/management?module=partner-network', '/company/business?module=partner-network'],
])('비회원이 기존 사이트 주소 %s를 열면 공개 화면만 표시한다', async (path, name) => {
    openSite(path);
    expect(name === '네트워크' ? await screen.findByRole('heading', { name }) : screen.getByText(name)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Google로 로그인' })).toBeNull();
});

it('공개 프로젝트는 실적을 보여주고 로그인 후 사이트 메뉴는 통합 현장관리에 연결된다', () => {
    openSite('/company/business');
    fireEvent.click(screen.getByRole('link', { name: '프로젝트' }));
    expect(screen.getByText('/company/projects')).toBeVisible();
    expect(companySiteMenu.filter(item => item.text === '프로젝트')).toEqual([
        expect.objectContaining({ path: '/site/management' }),
    ]);
});

it('이전 갤러리 링크는 로그인 전에 현장관리 복귀 주소로 바뀐다', () => {
    openSite('/gallery/projects?siteId=demo#view');
    fireEvent.click(screen.getByRole('button', { name: 'Google로 로그인' }));
    expect(google).toHaveBeenCalledWith({ remember: true, returnPath: '/site/management?siteId=demo#view' });
});

it.each([
    ['/gallery/projects', '/site/management'],
    ['/gallery/projects/?siteId=demo#view', '/site/management?siteId=demo#view'],
])('로그인 후 기존 프로젝트 주소 %s는 해당 현장관리 화면으로 전환된다', (path, expected) => {
    (useAuth as jest.Mock).mockReturnValue({ loading: false, currentUser: { uid: 'member' } });
    openSite(path);
    expect(screen.getByText(expected)).toBeVisible();
});

it.each(['/cheongyeon/organization', '/site/management', '/design/management'])(
    '로그인한 사용자는 기존 %s 업무 화면을 유지한다', path => {
        (useAuth as jest.Mock).mockReturnValue({ loading: false, currentUser: { uid: 'member' } });
        openSite(path);
        expect(screen.getByText(path)).toBeInTheDocument();
    },
);

it.each(['/dashboard2', '/payroll/monthly-wage?month=12#summary', '/dashboard', '/site/management', '/reports/daily'])(
    '로그인이 필요한 %s 는 인증 후 원래 경로로 돌아간다', path => {
        openSite(path);
        fireEvent.click(screen.getByRole('button', { name: 'Google로 로그인' }));
        expect(google).toHaveBeenCalledWith({ remember: true, returnPath: path });
    },
);

it.each(['/', '/login'])('로그인 상태에서 %s에 접속하면 ERP를 바로 연다', path => {
    (useAuth as jest.Mock).mockReturnValue({ loading: false, currentUser: { uid: 'member' } });
    openSite(path);
    expect(screen.getByText('/dashboard?entry=erp')).toBeInTheDocument();
});

it('이전 구글 인증의 복귀 경로를 공개 홈이 덮어쓰지 않는다', () => {
    rememberGoogleLoginRedirect('/reports/list?team=2');
    (useAuth as jest.Mock).mockReturnValue({ loading: false, currentUser: { uid: 'member' } });
    openSite();
    expect(screen.getByText('/reports/list?team=2')).toBeInTheDocument();
});
