import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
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
import { publicCompanyPages } from '../../constants/publicCompanyPages';

jest.mock('../../contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../../utils/devAdminSession', () => ({ isDevAdminAllowed: () => false }));
jest.mock('../../utils/devPreviewRuntime', () => ({ isDevPreviewFrame: false }));
jest.mock('../../services/companyService', () => ({ companyService: { getMyCompanyInfo: jest.fn() } }));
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
                    <Route path="/company/business" element={<LocationProbe />} />
                    <Route path="/company/projects" element={<LocationProbe />} />
                    <Route path="/company/directions" element={<CheongyeonDirectionsPage publicView />} />
                </Route>
                <Route path="/login" element={<Login />} />
                <Route path="*" element={<PrivateRoute><LocationProbe /></PrivateRoute>} />
            </Routes>
        </MemoryRouter>,
    );
}

it('로그인 전 CRA 회사소개와 약도에는 일보·회사 DB 조회와 운영 집계가 없다', async () => {
    openSite();
    expect(await screen.findByRole('link', { name: '공사실적 보기' })).toHaveAttribute('href', '/company/history');
    expect(screen.getByRole('link', { name: 'ERP 로그인' })).toHaveAttribute('href', '/login');
    expect(screen.queryByText(/올해 누적 인원|최근 현장|데이터 집계 중|연락처 확인 중/)).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: '오시는 길' }));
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

it('공개 조직도는 회사 메뉴에서 역할을 선택하고 업무 자료 없이 사업영역으로 이동한다', () => {
    openSite();
    const paths = screen.getAllByRole('link').map(link => link.getAttribute('href'));
    expect(paths).toEqual(expect.arrayContaining(publicCompanyPages.map(item => item.path)));
    fireEvent.click(screen.getByRole('link', { name: '조직도' }));
    expect(screen.getByRole('heading', { name: '조직도' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /자재 관리/ }));
    expect(screen.getByRole('heading', { name: '자재 관리' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: '자재임대 보기' }));
    expect(screen.getByText('/company/business?module=material-rental')).toBeInTheDocument();
    expect(companyService.getMyCompanyInfo).not.toHaveBeenCalled();
    expect(dailyReportService.getReports).not.toHaveBeenCalled();
});

it.each([
    ['/cheongyeon/organization', '조직도'],
    ['/gallery/projects', '/company/projects'],
    ['/design/management?module=partner-network', '/company/business?module=partner-network'],
])('비회원이 기존 사이트 주소 %s를 열면 공개 화면만 표시한다', (path, name) => {
    openSite(path);
    expect(name === '조직도' ? screen.getByRole('heading', { name }) : screen.getByText(name)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Google로 로그인' })).toBeNull();
});

it.each(['/cheongyeon/organization', '/gallery/projects', '/design/management'])(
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
