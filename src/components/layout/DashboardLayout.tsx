import { toastStore } from '../../utils/toast';
import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { useMobileShellScroll } from '../../hooks/useMobileScroll';
import { useMobileSidebarHistory } from '../../hooks/useMobileSidebarHistory';
import { useTeamLeaderTypography } from '../../hooks/useTeamLeaderTypography';
import { TeamMobileProvider } from '../team-mobile/TeamMobileUI';
import { useAuth } from '../../contexts/AuthContext';
import { MessageManager } from '../../constants/messages';
// ROLE_SITE_MAP removed - now fully dynamic
import './DashboardLayout.css';
import './SidebarThemes.css';
import { useSidebarPresentation } from './useSidebarPresentation';
import '../common/WorkflowTheme.css';

import Header from './Header';
import Sidebar from './Sidebar';
// import RightPanel from './RightPanel';

import BottomPanel from './LayoutBottomPanel';
import AdminPanel from './AdminPanel';

// 타입 인터페이스 정의
import AppIntroScreen from '../common/AppIntroScreen';
import { menuServiceV11 } from '../../services/menuServiceV11';
import { SiteData, SiteDataType, MenuItem, PositionItem } from '../../types/menu';
import { resolveUserMenuPositionId } from '../../utils/userMenuPosition';
import { MENU_PATHS } from '../../constants/menuPaths';
import { useCompanyNavigation } from '../../services/companyNavigation';
import { toCompanySiteMenu } from '../../constants/publicCompanyPages';
import { ALLIANCE_SITE_KEY, INVESTMENT_PATH, SITE_HOME_PATHS } from '../../constants/siteModes';
import RuntimeErrorBoundary from '../../app/bootstrap/RuntimeErrorBoundary';
import { SiteModeProvider } from '../../contexts/SiteModeContext';
import {
    applyDocumentTheme,
    persistDarkModePreference,
    resolveDarkModePreference,
    THEME_STORAGE_KEY,
} from '../../utils/themeMode';
import { isDevAdminSessionEnabled } from '../../utils/devAdminSession';
import { getMenuModeStorageKey } from '../../utils/menuModeStorage';
import { canPreviewUsers as hasUserPreviewAccess } from '../../utils/userPreviewAccess';
import { getPositionMenuView, isDevPositionSite, isTeamLeaderMenuSite } from '../../utils/linkedPositionMenus';
import { getSidebarSide } from '../../utils/sidebarSide';
import { getDevPreviewSession, isDevPreviewFrame } from '../../utils/devPreviewRuntime';
import DevUserPreview from '../developer/DevUserPreview';
import { readDevMenuTab } from '../developer/devMenuNavigation';
import DevPreviewRouteGuard from '../developer/DevPreviewRouteGuard';
import { useRestrictedTeamWorkflow } from '../../routes/TeamWorkflowGate';
import { filterTeamWorkflowMenu } from '../../utils/teamWorkflowPolicy';

// Removed hardcoded siteData in favor of dynamic loading

interface DashboardLayoutProps {
    children: React.ReactNode;
}

type QuickTool = 'calculator' | 'camera';

const getPositionSiteKey = (positionId: string): string =>
    positionId.startsWith('pos_') ? positionId : `pos_${positionId}`;

const DashboardLayoutContent: React.FC<DashboardLayoutProps> = ({ children }) => {
    const { currentUser } = useAuth();
    const location = useLocation();
    const [isMobile, setIsMobile] = useState(false);
    const navigationType = useNavigationType();
    const [isBottomPanelOpen, setIsBottomPanelOpen] = useState(false);
    const [activeQuickTool, setActiveQuickTool] = useState<QuickTool>('calculator');
    const [isPositionPanelOpen, setIsPositionPanelOpen] = useState(false);
    // 공개 사이트에서 ERP로 들어올 때만 저장된 회사 사이트 대신 기존 직책별 메뉴를 복원한다.
    const [initialSite] = useState(() => {
        const saved = localStorage.getItem(getMenuModeStorageKey('cy_current_site', currentUser?.uid));
        const enterErp = location.pathname === '/dashboard' && new URLSearchParams(location.search).get('entry') === 'erp';
        if (enterErp && saved && SITE_HOME_PATHS[saved]) return { key: 'admin', manual: false };
        const manual = localStorage.getItem(getMenuModeStorageKey('cy_site_manual', currentUser?.uid)) === 'true';
        return { key: saved || 'admin', manual };
    });
    const [currentSite, setCurrentSite] = useState(initialSite.key);
    const [userManuallyChangedSite, setUserManuallyChangedSite] = useState(initialSite.manual);
    const [currentPosition, setCurrentPosition] = useState(() => {
        if (isDevPreviewFrame) return getDevPreviewSession()?.positionId || 'full';
        return localStorage.getItem(getMenuModeStorageKey('cy_current_position', currentUser?.uid)) || 'full';
    });
    const [userManuallyChangedPosition, setUserManuallyChangedPosition] = useState(() => {
        if (isDevPreviewFrame) return true;
        return localStorage.getItem(getMenuModeStorageKey('cy_position_manual', currentUser?.uid)) === 'true';
    });
    const [activeMenuItems, setActiveMenuItems] = useState<{ [key: string]: boolean }>({});
    const [activeNestedMenuItems, setActiveNestedMenuItems] = useState<{ [key: string]: boolean }>({});
    const [isAdmin, setIsAdmin] = useState(false);
    const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
    const [themePreference, setThemePreference] = useState(() => localStorage.getItem(THEME_STORAGE_KEY));

    // Dynamic Menu State
    const [siteData, setSiteData] = useState<SiteDataType | null>(null);
    const [canPreviewUsers, setCanPreviewUsers] = useState(false);
    const [ownPositionId, setOwnPositionId] = useState<string>();
    const [userPreview, setUserPreview] = useState<{ positionId: string; path: string } | null>(null);
    const [devMenuHost, setDevMenuHost] = useState<HTMLDivElement | null>(null);

    const autoAppliedPositionForUserRef = useRef('');

    const isCompanySite = currentSite === 'test' || location.pathname === SITE_HOME_PATHS.test;
    const isDarkMode = resolveDarkModePreference(themePreference, !isCompanySite);
    const { isOpen: isMobileOpen, setOpen: setIsMobileOpen, navigateFromMenu: navigateSync } = useMobileSidebarHistory(isMobile);
    useMobileShellScroll(location.pathname, location.hash, navigationType, isMobileOpen, isMobile);
    const siteModeDashboardPath = siteData?.[currentSite]?.menu ? SITE_HOME_PATHS[currentSite] : undefined;
    const onSiteHome = Object.values(SITE_HOME_PATHS).includes(location.pathname);
    const isSiteLayerMode = Boolean(siteModeDashboardPath);
    const usesSiteBranding = isSiteLayerMode;

    // Fetch Menu Config
    useEffect(() => {
        // Initial fetch logic omitted as subscribe handles init
        // Subscribe to real-time updates from menuServiceV11
        const unsubscribe = menuServiceV11.subscribe((newConfig) => {
            console.log('[DashboardLayout] Received new menu config update.', { siteKeys: Object.keys(newConfig) });
            setSiteData(newConfig);
            toastStore.configure(newConfig.admin?.toastSettings);
        });

        return () => {
            unsubscribe();
            toastStore.reset();
        };
    }, []);

    // Update MessageManager context only when the routed page changes.
    useEffect(() => {
        MessageManager.setContext({
            uid: currentUser?.uid,
            page: location.pathname
        });
    }, [currentUser?.uid, location.pathname]);

    useEffect(() => {
        applyDocumentTheme(isDarkMode);
    }, [isDarkMode]);

    useEffect(() => {
        const handleResize = () => {
            setIsMobile(window.innerWidth <= 768);
        };

        handleResize();
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // 청연사이트 모드일 때 /dashboard 접근 시 /dashboard2로 리다이렉트
    useEffect(() => {
        if (siteModeDashboardPath && location.pathname === '/dashboard') {
            navigateSync(siteModeDashboardPath, { replace: true });
        }
    }, [siteModeDashboardPath, location.pathname, navigateSync]);

    useEffect(() => {
        const setupAdminListener = async () => {
            if (currentUser && siteData) { // Wait for siteData to be loaded
                try {
                    const { userService } = await import('../../services/userService');

                    let cancelled = false;
                    const applyRole = (roleRaw: any) => {
                        const role = roleRaw ? String(roleRaw) : '';
                        const adminRoles = ['admin', '관리자', '사장', '실장'];
                        const isAdminRole = adminRoles.includes(role);
                        setIsAdmin(isAdminRole);

                        let targetSite = '';
                        if (role === 'admin' || role === '관리자') targetSite = 'admin';

                        if (siteData) {
                            const positions = siteData.admin?.positionConfig || [];
                            const matchedPos = positions.find((p: any) => p.name === role || p.id === role);
                            if (matchedPos) {
                                if (matchedPos.id === 'full') {
                                    targetSite = 'admin';
                                } else {
                                    targetSite = matchedPos.id.startsWith('pos_') ? matchedPos.id : `pos_${matchedPos.id}`;
                                }
                            }
                        }

                        // 사용자가 수동으로 사이트를 변경하지 않은 경우에만 자동 설정
                        // 최초 로그인 시에만 역할 기반 사이트 설정 적용
                        if (targetSite && (siteData as any)?.[targetSite] && !userManuallyChangedSite) {
                            setCurrentSite((prevSite) => (prevSite === targetSite ? prevSite : targetSite));
                        }

                        MessageManager.setContext({ role });
                    };

                    const loadAndApply = async () => {
                        if (!currentUser) return;
                        const u = await userService.getUser(currentUser.uid);
                        if (cancelled) return;
                        applyRole(u?.role);
                    };

                    await loadAndApply();
                    const timer = setInterval(loadAndApply, 600000); // 10분 폴링 (비용 최적화)

                    return () => {
                        cancelled = true;
                        clearInterval(timer);
                    };
                } catch (error) {
                    console.error("Failed to setup admin listener", error);
                }
            } else {
                setIsAdmin(false);
            }
        };

        let cleanup: void | (() => void);
        (async () => {
            cleanup = await setupAdminListener();
        })();

        return () => {
            if (typeof cleanup === 'function') cleanup();
        };
    }, [currentUser, siteData]); // Re-run when siteData is loaded

    // Real-time System Config Listener (ERP/SITE logo & favicon)
    const [systemConfig, setSystemConfig] = useState<{
        logoUrl?: string;
        faviconUrl?: string;
        erpLogoUrl?: string;
        siteLogoUrl?: string;
        erpFaviconUrl?: string;
        siteFaviconUrl?: string;
        nationLogoUrl?: string;
        nationFaviconUrl?: string;
    }>({});

    useEffect(() => {
        if (isDevAdminSessionEnabled()) return;

        const setupConfigListener = async () => {
            const { db } = await import('../../config/firebase');
            const { doc, onSnapshot } = await import('firebase/firestore');

            const unsubscribe = onSnapshot(doc(db, 'settings', 'system_config'), (docSnap) => {
                if (docSnap.exists()) {
                    const data = docSnap.data();
                    setSystemConfig({
                        logoUrl: data.logoUrl,
                        faviconUrl: data.faviconUrl,
                        erpLogoUrl: data.erpLogoUrl,
                        siteLogoUrl: data.siteLogoUrl,
                        erpFaviconUrl: data.erpFaviconUrl,
                        siteFaviconUrl: data.siteFaviconUrl,
                        nationLogoUrl: data.nationLogoUrl,
                        nationFaviconUrl: data.nationFaviconUrl,
                    });
                }
            });

            return unsubscribe;
        };

        let unsubscribe: (() => void) | undefined;
        setupConfigListener().then(unsub => {
            unsubscribe = unsub;
        });

        return () => {
            if (unsubscribe) unsubscribe();
        };
    }, []);

    // 전국시스템인력(nation)만 별도 로고/파비콘 우선 적용
    const activeLogoUrl = currentSite === 'nation'
        ? (systemConfig.nationLogoUrl || systemConfig.siteLogoUrl || systemConfig.logoUrl)
        : usesSiteBranding
            ? (systemConfig.siteLogoUrl || systemConfig.logoUrl)
            : (systemConfig.erpLogoUrl || systemConfig.logoUrl);

    useEffect(() => {
        let faviconUrl: string = '';
        if (currentSite === 'nation') {
            faviconUrl = systemConfig.nationFaviconUrl ?? systemConfig.siteFaviconUrl ?? systemConfig.faviconUrl ?? '';
        } else if (usesSiteBranding) {
            faviconUrl = systemConfig.siteFaviconUrl ?? systemConfig.faviconUrl ?? '';
        } else {
            faviconUrl = systemConfig.erpFaviconUrl ?? systemConfig.faviconUrl ?? '';
        }

        if (!faviconUrl) return;

        const link = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
        if (link) {
            link.href = faviconUrl;
        } else {
            const newLink = document.createElement('link');
            newLink.rel = 'icon';
            newLink.href = faviconUrl;
            document.head.appendChild(newLink);
        }
    }, [currentSite, usesSiteBranding, systemConfig.nationFaviconUrl, systemConfig.siteFaviconUrl, systemConfig.erpFaviconUrl, systemConfig.faviconUrl]);

    const toggleSidebar = () => {
        closePanels();
        if (isMobile) {
            setIsMobileOpen(!isMobileOpen);
        } else {
            presentation.toggleDesktop();
        }
    };

    const togglePanel = (type: 'bottom' | 'admin' | 'position') => {
        if (type === 'bottom') {
            setIsBottomPanelOpen(!isBottomPanelOpen);
            setIsAdminPanelOpen(false);
            setIsPositionPanelOpen(false);
        } else if (type === 'admin') {
            setIsAdminPanelOpen(!isAdminPanelOpen);
            setIsBottomPanelOpen(false);
            setIsPositionPanelOpen(false);
        } else if (type === 'position') {
            setIsPositionPanelOpen(!isPositionPanelOpen);
            setIsBottomPanelOpen(false);
            setIsAdminPanelOpen(false);
        }
    };

    const openQuickTool = (tool: QuickTool) => {
        const shouldClose = isBottomPanelOpen && activeQuickTool === tool;
        setActiveQuickTool(tool);
        setIsBottomPanelOpen(!shouldClose);
        setIsAdminPanelOpen(false);
        setIsPositionPanelOpen(false);
    };

    const toggleSubmenu = (itemId: string) => {
        setActiveMenuItems(prev => {
            const newState = { ...prev };
            Object.keys(newState).forEach(key => {
                if (key !== itemId) newState[key] = false;
            });
            newState[itemId] = !newState[itemId];
            return newState;
        });
    };

    const toggleNestedSubmenu = (nestedItemId: string) => {
        setActiveNestedMenuItems(prev => {
            const newState = { ...prev };
            Object.keys(newState).forEach(key => {
                if (key !== nestedItemId) newState[key] = false;
            });
            newState[nestedItemId] = !newState[nestedItemId];
            return newState;
        });
    };

    const handleLogoClick = () => {
        setActiveMenuItems({});
        // 청연사이트 모드이면 /dashboard2로, 아니면 /dashboard로 이동
        navigateSync(siteModeDashboardPath || '/dashboard');
    };

    // Position to Site mapping - 직책별로 전용 메뉴 사용
    // 'full' = 현재 사이트(보통 admin) 전체 메뉴 표시
    // Dynamic Position Config extraction
    const positions = React.useMemo(
        () => [...(siteData?.['admin']?.positionConfig || [])].sort((a, b) => (a.order || 0) - (b.order || 0)),
        [siteData]
    );

    useEffect(() => {
        if (!siteData || !positions.length || currentPosition === 'full' || isDevPreviewFrame) return;
        if (positions.some(position => position.id === currentPosition)) return;
        // A removed/merged menu can leave a stale manual choice in localStorage.
        // Let the account's current position resolve again after configuration changes.
        setUserManuallyChangedPosition(false);
        localStorage.removeItem(getMenuModeStorageKey('cy_position_manual', currentUser?.uid));
        autoAppliedPositionForUserRef.current = '';
    }, [siteData, positions, currentPosition, currentUser?.uid]);

    useEffect(() => {
        let alive = true;
        setCanPreviewUsers(false);
        setOwnPositionId(undefined);
        if (isDevPreviewFrame || !currentUser?.uid || !siteData) return;
        void import('../../services/userService').then(({ userService }) => userService.getUser(currentUser.uid, true)).then(profile => {
            const allowed = hasUserPreviewAccess(profile, positions);
            if (alive) {
                setCanPreviewUsers(Boolean(allowed));
                // Resolve the actor's menu even when a saved manual menu disables auto-selection.
                setOwnPositionId(allowed ? resolveUserMenuPositionId(positions, profile) : undefined);
                if (!allowed) setUserPreview(null);
            }
        }).catch(() => { if (alive) { setCanPreviewUsers(false); setUserPreview(null); } });
        return () => { alive = false; };
    }, [currentUser?.uid, siteData, positions]);
    const openUserPreview = (positionId: string, path?: string) => {
        if (!canPreviewUsers) return;
        const configuredId = positions.find(position => getPositionSiteKey(position.id) === getPositionSiteKey(positionId))?.id || positionId.replace(/^pos_/, '');
        setUserPreview(previous => ({ positionId: configuredId, path: path || previous?.path || location.pathname + location.search }));
        closePanels();
        setIsMobileOpen(false);
    };

    useEffect(() => {
        if (
            !currentUser?.uid
            || !siteData
            || positions.length === 0
            || userManuallyChangedSite
            || userManuallyChangedPosition
        ) return;

        let cancelled = false;

        const applyUserPositionMode = async () => {
            try {
                const [{ userService }, { manpowerService }, { officeStaffService }] = await Promise.all([
                    import('../../services/userService'),
                    import('../../services/manpowerService'),
                    import('../../services/officeStaffService')
                ]);

                const [profile, workerByUid, linkedOfficeStaff] = await Promise.all([
                    userService.getUser(currentUser.uid, true),
                    manpowerService.getWorkerByUid(currentUser.uid).catch(() => null),
                    officeStaffService.getOfficeStaffByUid(currentUser.uid).catch(() => null)
                ]);

                let linkedWorker = null;
                const rawIds: unknown = profile?.linkedWorkerIds;
                const workerIds = Array.isArray(rawIds) ? rawIds : typeof rawIds === 'string' ? rawIds.split(',') : [];
                for (const rawId of workerIds) {
                    const workerId = String(rawId ?? '').trim();
                    if (!workerId) continue;
                    linkedWorker = await manpowerService.getWorker(workerId);
                    if (linkedWorker) break;
                }
                linkedWorker = linkedWorker || workerByUid;
                if (cancelled) return;

                const resolvedPositionId = resolveUserMenuPositionId(positions, profile, [
                    linkedWorker?.role,
                    linkedOfficeStaff?.role
                ]);
                if (!resolvedPositionId) return;

                const applyKey = `${currentUser.uid}:${resolvedPositionId}`;
                if (autoAppliedPositionForUserRef.current === applyKey) return;
                autoAppliedPositionForUserRef.current = applyKey;

                localStorage.setItem(getMenuModeStorageKey('cy_current_position', currentUser?.uid), resolvedPositionId);
                setCurrentPosition((prev) => (prev === resolvedPositionId ? prev : resolvedPositionId));
            } catch (error) {
                console.error('[DashboardLayout] Failed to apply user position menu:', error);
            }
        };

        void applyUserPositionMode();

        return () => {
            cancelled = true;
        };
    }, [currentUser?.uid, siteData, positions, userManuallyChangedSite, userManuallyChangedPosition]);

    // Fallback if no config (shouldn't happen due to auto-migration, but safe fallback)
    // We don't need a hardcoded fallback here if we trust the service migration.

    // Position to Site mapping - 직책별로 전용 메뉴 사용
    // 'full' = 현재 사이트(보통 admin) 전체 메뉴 표시
    const getPositionSiteMap = () => {
        const map: { [key: string]: string } = {
            full: '',
        };
        if (positions.length > 0) {
            positions.forEach(pos => {
                if (pos.id !== 'full') {
                    // Convention: pos_ + id if id doesn't already start with pos_
                    // Actually, the keys in siteData are 'pos_ceo', 'pos_manager1' etc.
                    // The position IDs in config are 'ceo', 'manager1'.
                    // So we map id -> 'pos_' + id.
                    // But if the ID itself is 'pos_ceo', we handle that.
                    const siteKey = pos.id.startsWith('pos_') ? pos.id : `pos_${pos.id}`;
                    map[pos.id] = siteKey;
                }
            });
        }
        return map;
    };

    const POSITION_SITE_MAP = getPositionSiteMap();

    // Use position-based site for left menu
    // 'full' position uses currentSite (full admin menu)
    const availableSiteKeys = siteData
        ? Object.keys(siteData).filter((siteKey) => Boolean(siteData[siteKey]?.menu))
        : [];
    const fallbackSite = siteData?.admin?.menu
        ? 'admin'
        : (availableSiteKeys[0] || currentSite);
    const baseSite = siteData?.[currentSite]?.menu ? currentSite : fallbackSite;
    const positionSite = POSITION_SITE_MAP[currentPosition];
    const effectiveSite = (isSiteLayerMode || currentPosition === 'full' || !positionSite)
        ? baseSite
        : (siteData?.[positionSite]?.menu ? positionSite : baseSite);
    const sidebarSide = getSidebarSide(effectiveSite, siteData);
    const sourceSiteData = siteData
        ? (siteData[effectiveSite] || siteData[fallbackSite] || null)
        : null;
    const presentation = useSidebarPresentation(effectiveSite, sourceSiteData?.sidebarTheme, isMobile, isMobileOpen);
    const { collapsed: isSidebarCollapsed, dismiss: dismissDrawer } = presentation;
    const restrictedTeam = useRestrictedTeamWorkflow();
    const devMenuEnabled = !isSiteLayerMode && !restrictedTeam && !isDevPreviewFrame && isDevPositionSite(siteData, effectiveSite);
    const devMenuTab = devMenuEnabled ? readDevMenuTab(location.pathname, location.search) : null;
    const teamMenuSite = [positionSite, effectiveSite].find(key => key && isTeamLeaderMenuSite(siteData, key));
    const isTeamPresentation = !isSiteLayerMode && !userPreview && (restrictedTeam || Boolean(teamMenuSite));
    const ownSite = ownPositionId && getPositionSiteKey(ownPositionId);
    const teamFontSite = teamMenuSite || (ownSite && isTeamLeaderMenuSite(siteData, ownSite) ? ownSite : 'pos_leader');
    useTeamLeaderTypography(isTeamPresentation, siteData?.[teamFontSite]?.teamFontPreset);
    const companyPages = useCompanyNavigation(isSiteLayerMode && effectiveSite === 'test');
    const currentSiteData = sourceSiteData && siteData
        ? { ...sourceSiteData, menu: isSiteLayerMode && effectiveSite === 'test' ? toCompanySiteMenu(companyPages)
            : restrictedTeam ? filterTeamWorkflowMenu(getPositionMenuView(siteData, effectiveSite)) : getPositionMenuView(siteData, effectiveSite),
            ...(restrictedTeam && sourceSiteData.headerActions ? { headerActions: filterTeamWorkflowMenu(sourceSiteData.headerActions) } : {}) }
        : null;

    const handleMenuItemClick = (item: MenuItem, position?: number) => {
        if (!currentSiteData) return;

        // 1. Direct Path (Priority)
        if (item.path) {
            dismissDrawer();
            navigateSync(item.path);
            if (isMobile) {
                closeAll();
                setActiveMenuItems({});
            } else {
                // 상위 메뉴(Top Level) 클릭 시에만 다른 메뉴 닫기 (= Accordion 효과)
                // 하위 메뉴(Level 2 등) 클릭 시에는 현재 펼쳐진 상태 유지
                const isTopLevel = currentSiteData.menu.some(topItem => topItem.text === item.text);
                if (isTopLevel) {
                    setActiveMenuItems({});
                }
            }
            return;
        }

        // 2. Folder / Group (has children)
        if (item.sub && item.sub.length > 0) {
            const itemId = `menu-${currentSiteData.menu.findIndex((i: MenuItem) => i.text === item.text)}`;
            toggleSubmenu(itemId);
            return;
        }

        // 3. Empty folder or unlinked item (no path, no children) -> do nothing
        // NOTE: We intentionally do NOT fallback to MENU_PATHS[item.text] here.
        // Path resolution must be done in menuServiceV11 normalization.
        setActiveMenuItems({});
        return;
    };

    const closePanels = React.useCallback(() => {
        setIsBottomPanelOpen(false);
        setIsAdminPanelOpen(false);
        setIsPositionPanelOpen(false);
    }, []);

    const closeAll = React.useCallback(() => {
        setIsMobileOpen(false);
        dismissDrawer();
        closePanels();
    }, [setIsMobileOpen, dismissDrawer, closePanels]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !event.defaultPrevented) closeAll();
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [closeAll]);

    const changeSite = (siteKey: string) => {
        setUserPreview(null);
        setCurrentSite(siteKey);
        setCurrentPosition('full');
        setActiveMenuItems({});
        // Site mode and position mode are mutually exclusive. A previously
        // selected position must not override the selected site's sidebar.
        localStorage.setItem(getMenuModeStorageKey('cy_current_position', currentUser?.uid), 'full');
        setUserManuallyChangedPosition(false);
        localStorage.removeItem(getMenuModeStorageKey('cy_position_manual', currentUser?.uid));
        // 사용자가 수동으로 사이트를 변경했음을 기록
        setUserManuallyChangedSite(true);
        localStorage.setItem(getMenuModeStorageKey('cy_current_site', currentUser?.uid), siteKey);
        localStorage.setItem(getMenuModeStorageKey('cy_site_manual', currentUser?.uid), 'true');

        const nextDashboardPath = SITE_HOME_PATHS[siteKey];
        if (nextDashboardPath) {
            setIsPositionPanelOpen(false);
            navigateSync(nextDashboardPath);
        } else if (onSiteHome) {
            navigateSync('/dashboard');
        }
    };

    const changePosition = (positionId: string) => {
        setUserPreview(null);
        setCurrentPosition(positionId);
        setActiveMenuItems({});
        localStorage.setItem(getMenuModeStorageKey('cy_current_position', currentUser?.uid), positionId);
        setUserManuallyChangedPosition(true);
        localStorage.setItem(getMenuModeStorageKey('cy_position_manual', currentUser?.uid), 'true');

        // A position chosen from the preview panel is an explicit user choice.
        // Keep it ahead of the profile-based automatic position resolver.
        setUserManuallyChangedSite(false);
        localStorage.removeItem(getMenuModeStorageKey('cy_site_manual', currentUser?.uid));

        // Site mode and position mode are mutually exclusive. Position preview
        // always reads the corresponding pos_* configuration under admin.
        if (currentSite !== 'admin') {
            setCurrentSite('admin');
            localStorage.setItem(getMenuModeStorageKey('cy_current_site', currentUser?.uid), 'admin');

            if (onSiteHome) {
                navigateSync('/dashboard');
            }
        }

        console.log('Position changed to:', positionId);
    };

    const exitUserPreview = () => {
        // "My screen" restores the signed-in position, including its persisted menu mode.
        changePosition(ownPositionId || currentPosition);
        closeAll();
    };

    const selectPositionMode = (positionId: string) => {
        if (canPreviewUsers && positionId !== 'full' && positionId !== ownPositionId && positionId !== currentPosition && !isDevPositionSite(siteData, getPositionSiteKey(positionId))) {
            openUserPreview(positionId);
        } else {
            changePosition(positionId);
            closePanels();
        }
    };

    const menuPaths = MENU_PATHS;

    const toggleDarkMode = () => {
        setThemePreference(persistDarkModePreference(!isDarkMode, localStorage));
    };

    const shouldOpenInNewTab = (path: string | undefined): boolean => {
        if (!path) return false;
        const [, search] = path.split('?');
        if (!search) return false;
        const params = new URLSearchParams(search);
        return params.get('newTab') === '1' || params.get('newTab') === 'true';
    };

    const handleSubMenuClick = (subItem: string) => {
        const path = menuPaths[subItem];
        if (path) {
            if (shouldOpenInNewTab(path)) {
                window.open(path, '_blank', 'noopener,noreferrer');
                if (isMobile) closeAll();
                return;
            }
            navigateSync(path);
            if (isMobile) closeAll();
        }
    };

    const siteModeValue = {
        siteData,
        currentSite,
        effectiveSite,
        currentSiteData: (currentSiteData as SiteData | null),
        currentPosition,
        currentPositionData: positions.find(pos => pos.id === currentPosition) || null,
        positions,
        changeSite,
        changePosition,
        isDarkMode,
        toggleDarkMode
    };
    const isMemoFullBleedPage = location.pathname === '/memos';
    const isAdvancePaymentPage = location.pathname === '/payroll/advance-payment';
    const isPayrollFullBleedPage = [
        '/payroll/workbook-ledger',
        '/payroll/workbook-ledger-dawon',
        '/payroll/tax-deductions',
    ].includes(location.pathname);
    const dailyReportTab = location.pathname === '/reports/daily'
        ? new URLSearchParams(location.search).get('tab')
        : null;
    const isDailyReportListPage = dailyReportTab === 'list' || dailyReportTab === 'list-v2';
    const isSupportManagementHubPage = [
        '/support/expense-ledger',
        '/support/expense-claims',
        '/support/expense-claim-input',
        '/support/vehicles',
        '/support/vehicles/oil-cycle',
        '/support/accommodation',
        '/support/cards',
    ].includes(location.pathname);
    const mainContentClassName = [
        location.pathname === siteModeDashboardPath ? 'cheongyeon-main' : '',
        isMemoFullBleedPage || isPayrollFullBleedPage || isAdvancePaymentPage || location.pathname === '/tools/excel-converter' ? 'page-full-bleed' : '',
        location.pathname === '/jeonkuk/recruitment' ? 'page-full-bleed page-nation-recruitment' : '',
        location.pathname === INVESTMENT_PATH ? 'page-full-bleed page-alliance-investment' : '',
        isDailyReportListPage || isAdvancePaymentPage ? 'page-contained-scroll' : '',
        isSupportManagementHubPage ? 'page-support-management' : '',
    ].filter(Boolean).join(' ');

    if (!siteData) {
        return (
            <SiteModeProvider {...siteModeValue}>
                <AppIntroScreen message="메뉴 정보를 불러오는 중" />
            </SiteModeProvider>
        );
    }

    // The selected user owns the viewport without the actor's enclosing shell.
    if (userPreview && canPreviewUsers && currentUser) {
        return <SiteModeProvider {...siteModeValue}>
            <DevUserPreview key={currentUser.uid} actorUid={currentUser.uid} positionId={userPreview.positionId} path={userPreview.path}
                positions={positions} onPosition={positionId => openUserPreview(positionId)}
                onPath={path => setUserPreview(previous => previous ? { ...previous, path } : previous)} onExit={exitUserPreview} />
        </SiteModeProvider>;
    }
    const routedContent = <TeamMobileProvider enabled={isTeamPresentation}>
        {isDevPreviewFrame
            ? <DevPreviewRouteGuard siteData={siteData} positionId={currentPosition}>{children}</DevPreviewRouteGuard> : children}
    </TeamMobileProvider>;

    // Layout Variant for Cheongyeon SITE (test) - Same structure as Admin ERP with video background
    if (isSiteLayerMode && siteData?.[currentSite]?.menu && currentSiteData) {
        const isNation = currentSite === 'nation';
        return (
            <SiteModeProvider {...siteModeValue}>
                <div {...presentation.attributes} className={`app cheongyeon-mode ${isNation ? 'nation-mode' : currentSite === ALLIANCE_SITE_KEY ? 'alliance-mode' : ''} ${isDarkMode ? '' : 'cy-light'} ${isSidebarCollapsed ? 'sidebar-collapsed' : ''} ${isMobileOpen ? 'mobile-open' : ''}`}>
                    <div className="backdrop" id="backdrop" onClick={closeAll}></div>

                    {/* Same Header as Admin ERP */}
                    <Header
                        toggleSidebar={toggleSidebar}
                        sidebarOpen={presentation.open}
                        togglePanel={togglePanel}
                        openQuickTool={openQuickTool}
                        activeQuickTool={activeQuickTool}
                        isQuickPanelOpen={isBottomPanelOpen}
                        currentSiteData={currentSiteData}
                        isAdmin={isAdmin}
                        isPositionPanelOpen={isPositionPanelOpen}
                        currentPosition={currentPosition}
                        changePosition={selectPositionMode}
                        canPreviewUsers={canPreviewUsers}
                        positions={positions}
                        siteData={siteData}
                        currentSite={currentSite}
                        changeSite={changeSite}
                        menuPaths={menuPaths}
                        logoUrl={activeLogoUrl}
                        isDarkMode={isDarkMode}
                        toggleDarkMode={toggleDarkMode}
                    />

                    {/* Same Sidebar as Admin ERP (Left Side) */}
                    <RuntimeErrorBoundary>
                        <Sidebar
                            siteData={siteData}
                            side={sidebarSide}
                            currentSite={effectiveSite}
                            currentSiteData={currentSiteData}
                            closeAll={closeAll}
                            activeMenuItems={activeMenuItems}
                            activeNestedMenuItems={activeNestedMenuItems}
                            toggleSubmenu={toggleSubmenu}
                            toggleNestedSubmenu={toggleNestedSubmenu}
                            handleMenuItemClick={handleMenuItemClick}
                            navigateMenuPath={navigateSync}
                            handleSubMenuClick={handleSubMenuClick}
                            handleLogoClick={handleLogoClick}
                            menuPaths={menuPaths}
                            isSidebarCollapsed={isSidebarCollapsed}
                            railEvents={presentation.railEvents}
                            mobileOpen={isMobileOpen}
                            isMobile={isMobile}
                            openMobileSidebar={() => setIsMobileOpen(true)}
                            toggleSidebar={toggleSidebar}
                            logoUrl={activeLogoUrl}
                        />
                    </RuntimeErrorBoundary>


                    {/* Bottom Panel */}
                    <BottomPanel
                        isOpen={isBottomPanelOpen}
                        togglePanel={togglePanel}
                        activeTool={activeQuickTool}
                        currentSite={currentSite}
                        changeSite={changeSite}
                    />

                    {/* Admin Panel */}
                    <AdminPanel
                        isOpen={isAdminPanelOpen}
                        togglePanel={togglePanel}
                        siteData={siteData}
                        menuPaths={menuPaths}
                    />



                    {/* Main Content with Video Background for Dashboard2 */}
                    <main id="main-content" className={mainContentClassName} onClick={() => {
                        if (isBottomPanelOpen || isAdminPanelOpen || isPositionPanelOpen || isMobileOpen || !isSidebarCollapsed) {
                            closeAll();
                        }
                    }}>
                        <RuntimeErrorBoundary
                            resetKeys={[location.pathname]}
                        >
                            {routedContent}
                        </RuntimeErrorBoundary>
                    </main>
                </div>
            </SiteModeProvider>
        );
    }

    return (
        <SiteModeProvider {...siteModeValue}>
            <div {...presentation.attributes} className={`app ${sidebarSide === 'right' ? 'sidebar-right' : ''} ${isSidebarCollapsed ? 'sidebar-collapsed' : ''} ${isMobileOpen ? 'mobile-open' : ''}`}>
                <div className="backdrop" id="backdrop" onClick={closeAll}></div>

                <Header
                    toggleSidebar={toggleSidebar}
                    sidebarOpen={presentation.open}
                    togglePanel={togglePanel}
                    openQuickTool={openQuickTool}
                    activeQuickTool={activeQuickTool}
                    isQuickPanelOpen={isBottomPanelOpen}
                    currentSiteData={currentSiteData}
                    isAdmin={isAdmin}
                    isPositionPanelOpen={isPositionPanelOpen}
                    currentPosition={currentPosition}
                    changePosition={selectPositionMode}
                    canPreviewUsers={canPreviewUsers}
                    positions={positions}
                    siteData={siteData}
                    currentSite={currentSite}
                    changeSite={changeSite}
                    menuPaths={menuPaths}
                    logoUrl={activeLogoUrl}
                />

                <RuntimeErrorBoundary>
                    <Sidebar
                        siteData={siteData}
                        side={sidebarSide}
                        currentSite={effectiveSite}
                        devWorkspace={devMenuEnabled ? {
                            tab: devMenuTab,
                            host: devMenuHost,
                            onPreview: canPreviewUsers ? openUserPreview : undefined,
                        } : undefined}
                        currentSiteData={currentSiteData}
                        closeAll={closeAll}
                        activeMenuItems={activeMenuItems}
                        activeNestedMenuItems={activeNestedMenuItems}
                        toggleSubmenu={toggleSubmenu}
                        toggleNestedSubmenu={toggleNestedSubmenu}
                        handleMenuItemClick={handleMenuItemClick}
                        navigateMenuPath={navigateSync}
                        handleSubMenuClick={handleSubMenuClick}
                        handleLogoClick={handleLogoClick}
                        menuPaths={menuPaths}
                        isSidebarCollapsed={isSidebarCollapsed}
                        railEvents={presentation.railEvents}
                        mobileOpen={isMobileOpen}
                        isMobile={isMobile}
                        openMobileSidebar={() => setIsMobileOpen(true)}
                        toggleSidebar={toggleSidebar}
                        logoUrl={activeLogoUrl}
                    />
                </RuntimeErrorBoundary>


                <BottomPanel
                    isOpen={isBottomPanelOpen}
                    togglePanel={togglePanel}
                    activeTool={activeQuickTool}
                    currentSite={currentSite}
                    changeSite={changeSite}
                />

                <AdminPanel
                    isOpen={isAdminPanelOpen}
                    togglePanel={togglePanel}
                    siteData={siteData}
                    menuPaths={menuPaths}
                />



                <main id="main-content" className={mainContentClassName} onClick={() => {
                    if (isBottomPanelOpen || isAdminPanelOpen || isPositionPanelOpen || isMobileOpen || !isSidebarCollapsed) {
                        closeAll();
                    }
                }}>
                    <RuntimeErrorBoundary
                        resetKeys={[location.pathname]}
                    >
                        {devMenuTab ? <div ref={setDevMenuHost} /> : routedContent}
                    </RuntimeErrorBoundary>
                </main>
            </div>
        </SiteModeProvider>
    );
};

// Recreate navigation state when the signed-in account changes.
const DashboardLayout: React.FC<DashboardLayoutProps> = ({ children }) => {
    const { currentUser } = useAuth();
    return <DashboardLayoutContent key={currentUser?.uid || 'anonymous'}>{children}</DashboardLayoutContent>;
};

export default DashboardLayout;
