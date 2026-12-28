import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { companyMapMode, publicCompanyPath } from '../../constants/publicCompanyPages';
import AppIntroScreen from '../common/AppIntroScreen';

interface PrivateRouteProps {
    children: React.ReactNode;
}

const PrivateRoute: React.FC<PrivateRouteProps> = ({ children }) => {
    const { currentUser, loading } = useAuth();
    const location = useLocation();

    if (loading) {
        return <AppIntroScreen message="인증 상태를 확인하는 중" />;
    }

    if (!currentUser) {
        const publicPath = publicCompanyPath(location.pathname);
        if (publicPath) {
            const module = new URLSearchParams(location.search).get('module');
            const page = new URLSearchParams(location.search).get('page');
            const search = publicPath === '/company/business' && module ? '?' + new URLSearchParams({ module })
                : publicPath === '/company/materials' && page ? '?' + new URLSearchParams({ page }) : '';
            const hash = publicPath === '/company/organization' && companyMapMode(location.hash) ? location.hash : '';
            return <Navigate to={publicPath + search + hash} replace />;
        }
        const from = `${location.pathname}${location.search}${location.hash}`;
        return <Navigate to="/login" replace state={{ from }} />;
    }

    return <>{children}</>;
};

export default PrivateRoute;
