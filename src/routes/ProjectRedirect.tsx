import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { SITE_MANAGEMENT_PATH } from '../constants/siteModes';

// Resolve bookmarks before authentication so the login return URL is the current route.
export default function ProjectRedirect() {
    const { search, hash } = useLocation();
    return <Navigate replace to={{ pathname: SITE_MANAGEMENT_PATH, search, hash }} />;
}
