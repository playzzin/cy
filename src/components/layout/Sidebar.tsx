import { ScreenTasks } from '../../features/ai-workspace/ScreenTasks';
import { DriveBridge } from '../../features/ai-workspace/DriveBridge';
import { driveLab, enabled as canDrive } from '../../features/ai-workspace/driveState';
import { useAgentAccess } from '../../features/ai-workspace/AgentAccess';
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { activitySourceForPath } from '../../features/activity-center/activitySources';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faXmark,
    faShieldHalved,
    faChartPie,
    faClipboardList,
    faFileInvoiceDollar,
    faDatabase,
    faBuilding,
    faPhotoFilm,
    faCartShopping,
    faPenNib,
    faFlask,
    faChevronRight,
    faChevronLeft,
    faUserGear,
    faHardDrive,
    faUserTie,
    faUsers,
    faUserTag,
    faWrench,
    faPersonDigging,
    faUserPlus,
    faListCheck,
    faFileImport,
    faUserGroup,
    faHandHoldingDollar,
    faTruckFront,
    faHelmetSafety,
    faSitemap,
    faBookOpen,
    faList,
    faClockRotateLeft,
    faMoneyBillWave,
    faChartSimple,
    faBook,
    faUpRightFromSquare,
    faCircle
} from '@fortawesome/free-solid-svg-icons';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { userMenuPositionService } from '../../services/userMenuPositionService';
import { rolePermissionService } from '../../services/rolePermissionService';
import { SiteDataType, MenuItem } from '../../types/menu';
import { isRunningAsStandaloneApp } from '../../pwaInstallPrompt';
import { isDevAdminSessionEnabled } from '../../utils/devAdminSession';
import { devUsers } from '../../utils/devAdminFixtures';
import { buildMenuAccessRoles } from '../../utils/menuAccess';
import { isOperationManagementMenuPath, isOperationManagementMenuText } from '../../utils/operationMenuAccess';

import { resolveIcon } from '../../constants/iconMap';
import SidebarMenuSearch from './SidebarMenuSearch';
import MenuDivider from './MenuDivider';
import { isMenuDivider } from '../../utils/menuDivider';
import { getLinkedMenuRef } from '../../utils/linkedPositionMenus';
import type { SidebarSide } from '../../utils/sidebarSide';
import SidebarMenuBranch from './SidebarMenuBranch';
import { sidebarRowStyle, sidebarColors, sidebarColorSource } from '../../utils/sidebarColors';
import { useSidebarFonts } from '../../hooks/useSidebarFonts';
import { sidebarFontFamily } from '../../constants/sidebarFonts';
import { isSidebarDrawer, sidebarTheme } from '../../constants/sidebarThemes';
import type { DevWorkspace } from '../developer/devMenuNavigation';

const DevMenuWorkspace = React.lazy(() => import('../developer/DevMenuWorkspace'));

interface SidebarProps {
    devWorkspace?: DevWorkspace;
    siteData?: SiteDataType | null;
    side?: SidebarSide;
    currentSite: string;
    currentSiteData: any;
    closeAll: () => void;
    activeMenuItems: { [key: string]: boolean };
    activeNestedMenuItems: { [key: string]: boolean };
    toggleSubmenu: (itemId: string) => void;
    toggleNestedSubmenu: (nestedItemId: string) => void;
    handleMenuItemClick: (item: MenuItem, position?: number) => void;
    handleSubMenuClick: (subItem: string) => void;
    navigateMenuPath?: (path: string) => void;
    handleLogoClick: () => void;
    menuPaths: { [key: string]: string };
    isSidebarCollapsed: boolean;
    mobileOpen?: boolean;
    railEvents?: Pick<React.HTMLAttributes<HTMLElement>, 'onMouseEnter' | 'onMouseLeave' | 'onFocus' | 'onBlur'>;
    isMobile: boolean;
    openMobileSidebar: () => void;
    toggleSidebar?: () => void;
    logoUrl?: string;
}

// Map menu text/path to permission IDs
const MENU_PERMISSION_MAP: { [key: string]: string } = {
    '통합 대시보드': 'dashboard',
    '통합 현황판 (전국)': 'status-board',
    '근로자 등록/수정': 'manpower-input',
    '팀 배정 관리': 'assignment',
    '일보 작성 (Input)': 'daily-report-input',
    '일보 목록/승인': 'daily-report-list',
    '급여 지급 관리': 'payroll-payment',
    '명세서 조회': 'payroll-payslip',
    '시스템 설정': 'system-config',
    '복지 자산 관리': 'welfare-assets',
    '캐시/포인트 관리': 'welfare-assets',
    '포인트 게임 관리': 'welfare-assets',
    '스마트 메모': 'smart-memo',
    'Smart Memo': 'smart-memo',
    // Add mappings for parent menus if needed, or handle logic to show parent if any child is visible
};

const PATH_PERMISSION_MAP: { [key: string]: string } = {
    '/memos': 'smart-memo',
    '/admin/welfare-assets': 'welfare-assets',
};

const normalizeRole = (role: unknown): string => String(role || '').trim();
const normalizeRoleKey = (role: unknown): string => normalizeRole(role).toLowerCase();

const toRoleList = (value: unknown): string[] => {
    if (Array.isArray(value)) {
        return value.map(normalizeRole).filter(Boolean);
    }
    const normalized = normalizeRole(value);
    return normalized ? [normalized] : [];
};

const uniqueRoles = (roles: unknown[]): string[] => {
    const seen = new Set<string>();
    const result: string[] = [];

    roles.flatMap(toRoleList).forEach((role) => {
        const key = normalizeRoleKey(role);
        if (!key || seen.has(key)) return;
        seen.add(key);
        result.push(role);
    });

    return result;
};

const roleListIncludes = (actualRoles: string[], allowedRoles: string[]): boolean => {
    const actualKeys = new Set(actualRoles.map(normalizeRoleKey));
    return allowedRoles.some((role) => actualKeys.has(normalizeRoleKey(role)));
};

const ADMIN_ROLE_KEYS = [
    'admin',
    'super_admin',
    'administrator',
    'owner',
    'dev',
    'developer',
    'system_admin',
    'jhl2vtnk9v3c4eiz4qqi',
    'pos_jhl2vtnk9v3c4eiz4qqi',
    '관리자',
    '사장',
    '실장',
    '개발',
    '개발자',
    '시스템관리자',
];

const isAdminRole = (role: unknown): boolean => {
    return ADMIN_ROLE_KEYS.includes(normalizeRoleKey(role));
};

const getPermissionId = (itemText: string, itemPath?: string): string | undefined => {
    const textPermission = MENU_PERMISSION_MAP[itemText];
    if (textPermission) return textPermission;

    const normalizedPath = typeof itemPath === 'string' ? itemPath.split('?')[0] : '';
    return normalizedPath ? PATH_PERMISSION_MAP[normalizedPath] : undefined;
};

const DEFAULT_SUBMENU_ICON = 'fa-circle';

const legacyMenuText = (text: string): string => {
    return text === '일보목록v2' ? '일보목록' : text;
};
const storedMenuText = (text: string) => text;
const storedPaths: Record<string, string> = {};

const inferMenuIconName = (text: string, path?: string, explicitIcon?: string): string => {
    const icon = typeof explicitIcon === 'string' ? explicitIcon.trim() : '';
    if (icon) return icon;

    const normalizedPath = typeof path === 'string' ? path.split('?')[0] : '';
    if (normalizedPath.startsWith('/payroll/taxinvoice')) return 'fa-file-invoice-dollar';
    if (normalizedPath.startsWith('/payroll')) return 'fa-money-bill-wave';
    if (normalizedPath.startsWith('/reports') || normalizedPath.startsWith('/report')) return 'fa-clipboard-list';
    if (normalizedPath.startsWith('/database')) return 'fa-database';
    if (normalizedPath.startsWith('/materials')) return 'fa-boxes-stacked';
    if (normalizedPath.startsWith('/support/vehicles')) return 'fa-truck-front';
    if (normalizedPath.startsWith('/support/cards')) return 'fa-credit-card';
    if (normalizedPath.startsWith('/support')) return 'fa-hand-holding-dollar';
    if (normalizedPath.startsWith('/assignment')) return 'fa-list-check';
    if (normalizedPath.startsWith('/manpower')) return 'fa-users';
    if (normalizedPath.startsWith('/hr')) return 'fa-user-tag';
    if (normalizedPath.startsWith('/settings') || normalizedPath.startsWith('/admin')) return 'fa-gears';
    if (normalizedPath.startsWith('/storage')) return 'fa-hard-drive';
    if (normalizedPath.startsWith('/gallery')) return 'fa-photo-film';
    if (normalizedPath.startsWith('/company')) return 'fa-building';
    if (normalizedPath.startsWith('/site')) return 'fa-helmet-safety';
    if (normalizedPath.startsWith('/estimate') || normalizedPath.startsWith('/transaction')) return 'fa-file-contract';
    if (normalizedPath.startsWith('/cheongyeon')) return 'fa-building';
    if (normalizedPath === '/memos') return 'fa-sticky-note';
    if (normalizedPath === '/todo') return 'fa-list-check';

    const compactText = text.replace(/\s+/g, '');
    if (/급여|일급|월급|지급|정산|가불|세금|계좌|명세/.test(compactText)) return 'fa-money-bill-wave';
    if (/일보|출력|통계|보고/.test(compactText)) return 'fa-clipboard-list';
    if (/DB|데이터|조회|콘솔/.test(compactText)) return 'fa-database';
    if (/자재|입고|출고|재고/.test(compactText)) return 'fa-boxes-stacked';
    if (/차량/.test(compactText)) return 'fa-truck-front';
    if (/카드/.test(compactText)) return 'fa-credit-card';
    if (/지원|경비/.test(compactText)) return 'fa-hand-holding-dollar';
    if (/현장|배정/.test(compactText)) return 'fa-helmet-safety';
    if (/작업자|근로자|인력|팀/.test(compactText)) return 'fa-users';
    if (/설정|관리|권한|메뉴/.test(compactText)) return 'fa-gears';
    if (/서명|위임/.test(compactText)) return 'fa-pen-nib';
    if (/회사|업체|사무실/.test(compactText)) return 'fa-building';
    if (/이미지|갤러리|프로젝트/.test(compactText)) return 'fa-photo-film';

    return DEFAULT_SUBMENU_ICON;
};

const Sidebar: React.FC<SidebarProps> = ({
    devWorkspace,
    siteData,
    side = 'left',
    currentSite,
    currentSiteData,
    closeAll,
    activeMenuItems,
    activeNestedMenuItems,
    toggleSubmenu,
    toggleNestedSubmenu,
    handleMenuItemClick,
    handleSubMenuClick,
    navigateMenuPath,
    handleLogoClick,
    menuPaths: legacyPaths,
    isSidebarCollapsed,
    mobileOpen,
    railEvents,
    isMobile,
    openMobileSidebar,
    toggleSidebar,
    logoUrl
}) => {
    const location = useLocation();
    const navigate = useNavigate();
    const { currentUser } = useAuth();
    const { access: agent } = useAgentAccess();
    const devAdminMode = isDevAdminSessionEnabled();
    const [userProfile, setUserProfile] = useState<any>(null);
    const [additionalMenuPositions, setAdditionalMenuPositions] = useState<string[]>([]);
    const [linkedEntityRoles, setLinkedEntityRoles] = useState<string[]>([]);
    const [permissions, setPermissions] = useState<any>(null);
    const userAccessRoles = useMemo(() => {
        const basePositionRoles = linkedEntityRoles.length > 0 ? linkedEntityRoles : userProfile?.position;
        return buildMenuAccessRoles(
            basePositionRoles,
            userProfile?.role,
            userProfile?.systemRole,
            userProfile?.accountType,
            userProfile?.additionalPositions,
            additionalMenuPositions,
            'user'
        );
    }, [userProfile, linkedEntityRoles, additionalMenuPositions]);
    const safeCurrentSiteData = currentSiteData || {
        name: '청연ENG ERP',
        icon: 'fa-shield-halved',
        menu: []
    };
    const colorSource = sidebarColorSource(siteData, safeCurrentSiteData);
    const theme = sidebarTheme(safeCurrentSiteData.sidebarTheme);
    const drawer = isSidebarDrawer(theme);
    const menuPaths = safeCurrentSiteData.menuRegistrationVersion ? storedPaths : legacyPaths;
    const getMenuDisplayText = safeCurrentSiteData.menuRegistrationVersion ? storedMenuText : legacyMenuText;

    useEffect(() => {
        let cancelled = false;
        let userUnsubscribe: () => void;
        let positionUnsubscribe: () => void;

        if (currentUser) {
            setLinkedEntityRoles([]);
            if (devAdminMode) {
                setUserProfile(devUsers.find((user) => user.uid === currentUser.uid) || {
                    uid: currentUser.uid,
                    email: currentUser.email,
                    role: 'admin',
                    position: 'CEO'
                });
            } else {
                // Listen to user role changes in real-time
                userUnsubscribe = onSnapshot(doc(db, 'users', currentUser.uid), (docSnap: any) => {
                    if (docSnap.exists()) {
                        const data = docSnap.data();
                        setUserProfile(data || null);
                        console.log("Sidebar: User access profile updated", {
                            role: data?.role,
                            position: data?.position
                        });
                    } else {
                        setUserProfile(null);
                    }
                });
            }

            positionUnsubscribe = userMenuPositionService.subscribe((map) => {
                setAdditionalMenuPositions(map[currentUser.uid] || []);
            });

            void (async () => {
                try {
                    const [{ manpowerService }, { officeStaffService }] = await Promise.all([
                        import('../../services/manpowerService'),
                        import('../../services/officeStaffService')
                    ]);
                    const [linkedWorker, linkedOfficeStaff] = await Promise.all([
                        manpowerService.getWorkerByUid(currentUser.uid).catch(() => null),
                        officeStaffService.getOfficeStaffByUid(currentUser.uid).catch(() => null)
                    ]);
                    if (cancelled) return;
                    setLinkedEntityRoles(uniqueRoles([linkedWorker?.role, linkedOfficeStaff?.role]));
                } catch (error) {
                    console.error('[Sidebar] Failed to load linked entity roles:', error);
                    if (!cancelled) setLinkedEntityRoles([]);
                }
            })();
        } else {
            setUserProfile(null);
            setAdditionalMenuPositions([]);
            setLinkedEntityRoles([]);
        }

        const unsubscribe = rolePermissionService.subscribe((perms) => {
            setPermissions(perms);
        });

        // Initial fetch
        rolePermissionService.getPermissions().then(setPermissions);

        return () => {
            cancelled = true;
            unsubscribe();
            if (userUnsubscribe) userUnsubscribe();
            if (positionUnsubscribe) positionUnsubscribe();
        };
    }, [currentUser, devAdminMode]);

    const hasPermission = (itemText: string, itemRoles?: string[], itemPath?: string): boolean => {
        if (userAccessRoles.some(isAdminRole)) return true;
        if (isOperationManagementMenuPath(itemPath) || isOperationManagementMenuText(itemText)) return true;

        // 1. Dynamic Check (Priority 1)
        if (itemRoles && itemRoles.length > 0) {
            return roleListIncludes(userAccessRoles, itemRoles);
        }

        // 2. Legacy Check (Priority 2)
        const permissionId = getPermissionId(itemText, itemPath);
        if (!permissionId) return true;

        return userAccessRoles.some((role) => rolePermissionService.hasAccess(role, permissionId));
    };

    const isActiveCheck = (path: string | undefined) => {
        if (!path) return false;

        const [targetPathname, targetSearch] = path.split('?');
        if (targetPathname === '/activity' && (location.pathname === '/activity'
            || location.pathname === '/office/audit-log' || activitySourceForPath(location.pathname))) return true;

        const currentPathname = location.pathname.endsWith('/') && location.pathname.length > 1
            ? location.pathname.slice(0, -1)
            : location.pathname;
        const normalizedTargetPathname = targetPathname.endsWith('/') && targetPathname.length > 1
            ? targetPathname.slice(0, -1)
            : targetPathname;

        if (currentPathname !== normalizedTargetPathname) return false;

        if (!targetSearch) return true;

        const currentParams = new URLSearchParams(location.search);
        const targetParams = new URLSearchParams(targetSearch);

        let isMatch = true;
        targetParams.forEach((value, key) => {
            if (currentParams.get(key) !== value) isMatch = false;
        });
        if (!isMatch) return false;

        return true;
    };

    const shouldOpenInNewTab = (path: string | undefined): boolean => {
        if (!path) return false;
        const [, search] = path.split('?');
        if (!search) return false;
        const params = new URLSearchParams(search);
        return params.get('newTab') === '1' || params.get('newTab') === 'true';
    };

    const openMenuPath = (path: string) => {
        if (shouldOpenInNewTab(path)) {
            window.open(path, '_blank', 'noopener,noreferrer');
            if (isMobile || drawer) closeAll();
            return;
        }
        if (navigateMenuPath) navigateMenuPath(path);
        else navigate(path);
        if (isMobile || drawer) closeAll();
    };

    const isMenuEntryActive = (entry: string | MenuItem): boolean => {
        if (typeof entry === 'string') {
            return isActiveCheck(menuPaths[entry]);
        }

        const directPath = entry.path || menuPaths[entry.text];
        return isActiveCheck(directPath) || Boolean(entry.sub?.some(isMenuEntryActive));
    };

    const isParentActive = (item: MenuItem): boolean => Boolean(item.sub?.some(isMenuEntryActive));

    // Filter menu items based on permissions
    const filterMenuEntry = (entry: string | MenuItem): string | MenuItem | null => {
        const path = (typeof entry === 'string' ? menuPaths[entry] : entry.path || menuPaths[entry.text])?.split(/[?#]/)[0];
        if (path === '/reports/ai-workspace' && !agent?.enabled) return null;
        if ((path === '/admin/agent-playground' || path === '/admin/agent-dashboard') && !agent?.dev) return null;
        if (typeof entry === 'object' && entry.hide) return null;
        if (isMenuDivider(entry)) return typeof entry === 'object' && entry.hide ? null : entry;
        if (typeof entry === 'string') {
            return hasPermission(entry, undefined, menuPaths[entry]) ? entry : null;
        }

        const directPath = entry.path || menuPaths[entry.text];
        const hasOriginalChildren = Array.isArray(entry.sub) && entry.sub.length > 0;
        const filteredSub = hasOriginalChildren
            ? (entry.sub || [])
                .map(filterMenuEntry)
                .filter((child): child is string | MenuItem => Boolean(child))
            : undefined;

        if (filteredSub && filteredSub.length > 0) {
            return { ...entry, sub: filteredSub };
        }

        if (getLinkedMenuRef(entry.id)?.itemId === undefined && getLinkedMenuRef(entry.id)) return { ...entry, sub: filteredSub || [] };
        if (hasOriginalChildren && !directPath) return null;

        return hasPermission(entry.text, entry.roles, directPath) ? { ...entry, sub: filteredSub ?? (entry.sub?.length === 0 ? [] : undefined) } : null;
    };

    const filteredMenu = safeCurrentSiteData.menu
        .map((item: MenuItem) => filterMenuEntry(item))
        .filter((item: string | MenuItem | null): item is MenuItem => Boolean(item) && typeof item !== 'string');

    // A newly authorised position can find the workspace without the administrator rebuilding its menu.
    // Keep existing entries, explicit hides and the ERP permission filter in effect.
    const containsWorkspace = (entry: MenuItem | string): boolean => {
        const path = typeof entry === 'string' ? menuPaths[entry] : entry.path || menuPaths[entry.text];
        return path?.split(/[?#]/)[0] === '/reports/ai-workspace' ||
            (typeof entry !== 'string' && !!entry.sub?.some(containsWorkspace));
    };
    if (agent?.enabled && !safeCurrentSiteData.menu.some(containsWorkspace)
        && (devWorkspace || currentSite === 'admin' || currentSite.startsWith('pos_'))
        && hasPermission('AI 업무 도우미', undefined, '/reports/ai-workspace')) {
        filteredMenu.push({ id: 'cy-agent-workspace', text: 'AI 업무 도우미', icon: 'fa-wand-magic-sparkles', path: '/reports/ai-workspace' });
    }
    useEffect(() => {
        if (!agent?.enabled) return;
        const collect = (event: Event) => {
            const list = (event as CustomEvent<{ text: string; path: string; group?: string }[]>).detail;
            const add = (item: MenuItem | string, group = '') => {
                if (isMenuDivider(item)) return;
                const text = typeof item === 'string' ? item : item.text;
                const path = (typeof item === 'string' ? undefined : item.path) || menuPaths[text];
                const label = getMenuDisplayText(text);
                if (path && /^\/[a-zA-Z0-9]/.test(path) && hasPermission(text, typeof item === 'string' ? undefined : item.roles, path)) {
                    list.push({ text: label, path, group });
                }
                if (typeof item !== 'string') item.sub?.forEach(child => add(child, group ? group + ' / ' + label : label));
            };
            filteredMenu.forEach((item: MenuItem) => add(item));
        };
        window.addEventListener('cy-agent-visible-menu', collect);
        window.dispatchEvent(new Event('cy-agent-menu-refresh'));
        return () => window.removeEventListener('cy-agent-visible-menu', collect);
    }, [agent?.enabled, filteredMenu, getMenuDisplayText, menuPaths]);
    const finalMenu: MenuItem[] = filteredMenu;
    useSidebarFonts(filteredMenu, colorSource);

    // State for hover menu in collapsed mode
    const [hoveredMenuItem, setHoveredMenuItem] = useState<MenuItem | null>(null);
    const liveHoveredMenuItem = hoveredMenuItem
        ? finalMenu.find(item => item.id ? item.id === hoveredMenuItem.id : !hoveredMenuItem.id && item.text === hoveredMenuItem.text) || null
        : null;
    const panelSite = colorSource(liveHoveredMenuItem?.id);
    const panelColors = sidebarColors(liveHoveredMenuItem || {}, panelSite);
    const [hoveredItemTop, setHoveredItemTop] = useState<number>(0);
    const [isPanelHovered, setIsPanelHovered] = useState(false);
    const panelRef = React.useRef<HTMLDivElement>(null);
    const railTrigger = React.useRef<HTMLButtonElement | null>(null);
    const closePanel = React.useCallback(() => {
        setHoveredMenuItem(null);
        railTrigger.current?.focus({ preventScroll: true });
        railTrigger.current = null;
    }, []);
    useEffect(() => {
        if (!hoveredMenuItem || theme !== 'icon-rail') return;
        const dismissPanel = (event: KeyboardEvent) => { if (event.key === 'Escape') closePanel(); };
        document.addEventListener('keydown', dismissPanel);
        return () => document.removeEventListener('keydown', dismissPanel);
    }, [hoveredMenuItem, theme, closePanel]);
    const treeTheme = theme === 'two-column' || theme === 'accordion';
    const [classicMenu, setClassicMenu] = useState(treeTheme);
    const showMenuTree = !devWorkspace || classicMenu;
    const timeoutRef = React.useRef<NodeJS.Timeout | null>(null);
    const [mobileExpanded, setMobileExpanded] = useState(false);
    const mobileRail = isMobile && showMenuTree && !mobileExpanded && (theme === 'icon-rail' || theme === 'expanding-rail');
    const groupId = (item: MenuItem, index: number) => item.id || `menu-${index}`;
    const hasGroup = (item: MenuItem) => Array.isArray(item.sub) && (!item.path || item.sub.length > 0);
    const split = !isSidebarCollapsed && (theme === 'two-column' || (mobileRail && theme === 'icon-rail'));
    const selectedGroup = split ? finalMenu.find((item, i) => hasGroup(item) && activeMenuItems[groupId(item, i)]) : undefined;
    const column = selectedGroup || (split && theme === 'two-column'
        ? finalMenu.find(item => hasGroup(item) && isParentActive(item)) || finalMenu.find(hasGroup)
        : undefined);
    const columnId = column && groupId(column, finalMenu.indexOf(column));

    useEffect(() => {
        setClassicMenu(treeTheme);
        setHoveredMenuItem(null);
    }, [currentSite, treeTheme, theme]);
    useEffect(() => { setMobileExpanded(false); }, [currentSite, theme, mobileOpen]);
    useEffect(() => {
        if (!isSidebarCollapsed) setHoveredMenuItem(null);
        return () => { if (timeoutRef.current) clearTimeout(timeoutRef.current); };
    }, [isSidebarCollapsed]);

    const handleItemMouseEnter = (item: MenuItem, e: React.MouseEvent<HTMLLIElement>) => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }
        if (isSidebarCollapsed && !isMobile && !railEvents && item.sub) {
            const rect = e.currentTarget.getBoundingClientRect();
            setHoveredMenuItem(item);
            setHoveredItemTop(rect.top);
        }
    };

    const handleMouseLeaveNav = () => {
        timeoutRef.current = setTimeout(() => {
            setHoveredMenuItem(null);
        }, 100); // 100ms grace period
    };

    const handlePanelMouseEnter = () => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }
        setIsPanelHovered(true);
    };

    const handlePanelMouseLeave = () => {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        timeoutRef.current = setTimeout(() => {
            setHoveredMenuItem(null);
            setIsPanelHovered(false);
        }, 300); // Increased delay
    };

    // Cheongyeon Style Check
    const isCheongyeon = currentSite === 'test';
    const surfaceColors = sidebarColors({}, safeCurrentSiteData);
    const sidebarStyle = {
        ...(isCheongyeon ? { backgroundColor: '#0f172a', color: '#e2e8f0' } : {}),
        ...sidebarRowStyle(surfaceColors)
    };

    const [logoType, setLogoType] = useState<'image' | 'video'>('image');

    useEffect(() => {
        if (logoUrl) {
            const isVideo = logoUrl.toLowerCase().includes('.mp4') || 
                          logoUrl.toLowerCase().includes('.webm') ||
                          logoUrl.toLowerCase().includes('video');
            setLogoType(isVideo ? 'video' : 'image');
        }
    }, [logoUrl]);

    const mini = mobileRail && !column;
    const shouldShowLogoText = !mini && !isSidebarCollapsed && !isRunningAsStandaloneApp();

    return (
        <>
            {driveLab && currentUser && agent?.enabled && canDrive(agent.features) && filteredMenu.some(containsWorkspace) &&
                <DriveBridge owner={[currentUser.uid, currentSite, agent.positionId, agent.revision, agent.runtimeRevision, agent.scopeRevision].join(':')} />}
            {agent?.enabled && agent.features?.includes('workHub') && filteredMenu.some(containsWorkspace) &&
                <ScreenTasks key={[location.pathname, location.search, currentSite, agent.positionId, agent.revision, agent.runtimeRevision, agent.scopeRevision].join(':')}
                    pathname={location.pathname} enabledInPlace={agent.features.includes('read')} />}
            <nav id="sidebar" tabIndex={theme !== 'default' ? -1 : undefined} aria-label="사이드 메뉴"
                data-mobile-rail={mobileRail || undefined} data-mini={mini || undefined} {...railEvents}
                onMouseLeave={railEvents?.onMouseLeave ?? handleMouseLeaveNav}
                style={sidebarStyle} className={isCheongyeon ? 'cheongyeon-sidebar' : ''}>
                <div className="sidebar-header">
                    <div className="logo-group" onClick={toggleSidebar ? toggleSidebar : handleLogoClick} title="메뉴 토글" style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: isSidebarCollapsed ? 'center' : 'flex-start', flex: isSidebarCollapsed ? '0 0 100%' : '1 1 auto', minWidth: 0, overflow: 'hidden' }}>
                        {logoUrl ? (
                            logoType === 'video' ? (
                                <video 
                                    src={logoUrl} 
                                    autoPlay 
                                    loop 
                                    muted 
                                    playsInline
                                    style={{ height: '32px', width: 'auto', marginRight: '0', borderRadius: '4px' }}
                                />
                            ) : (
                                <img 
                                    src={logoUrl} 
                                    alt="Logo" 
                                    style={{ height: '32px', width: 'auto', marginRight: '0', objectFit: 'contain' }}
                                />
                            )
                        ) : (
                            <FontAwesomeIcon
                                icon={resolveIcon(safeCurrentSiteData.icon, faShieldHalved)}
                                id="sidebar-logo-icon"
                                style={{ color: surfaceColors.active, fontSize: '24px', marginRight: '0' }}
                            />
                        )}
                        {shouldShowLogoText && (
                            <span className="logo-text" title={safeCurrentSiteData.name}>
                                {safeCurrentSiteData.name}
                            </span>
                        )}
                    </div>
                    {/* PC 전용: 접기 버튼 (펼쳐진 상태일 때만 표시) */}
                    {!isMobile && !isSidebarCollapsed && toggleSidebar && (
                        <button
                            className="sidebar-pc-toggle-btn"
                            onClick={toggleSidebar}
                            title={railEvents ? '메뉴 고정' : '메뉴 접기'}
                            aria-label={railEvents ? '메뉴 고정' : '메뉴 접기'}
                        >
                            <FontAwesomeIcon icon={side === 'right' ? faChevronRight : faChevronLeft} />
                        </button>
                    )}
                    <button id="mobile-close-btn" onClick={closeAll} aria-label="메뉴 닫기" title="메뉴 닫기" style={isCheongyeon && !surfaceColors.background ? { color: 'white' } : undefined}>
                        <FontAwesomeIcon icon={faXmark} />
                    </button>
                </div>
                {devWorkspace && (
                    <React.Suspense fallback={<span role="status">메뉴 준비 중</span>}>
                        <DevMenuWorkspace
                            workspace={devWorkspace}
                            siteKey={currentSite}
                            layout={safeCurrentSiteData.devMenuLayout}
                            colorSource={colorSource}
                            searchEnabled={safeCurrentSiteData.sidebarSearchEnabled === true}
                            items={filteredMenu}
                            menuPaths={menuPaths}
                            displayText={getMenuDisplayText}
                            onNavigate={openMenuPath}
                            collapsed={isSidebarCollapsed && !isMobile}
                            classic={classicMenu}
                            onToggleClassic={() => setClassicMenu(previous => !previous)}
                        />
                    </React.Suspense>
                )}
                {mobileRail && <button type="button" className="sidebar-show-labels" onClick={() => setMobileExpanded(true)}>
                    메뉴 이름 펼치기
                </button>}
                {showMenuTree && <SidebarMenuSearch
                    colorSource={colorSource}
                    key={`${currentSite}-${safeCurrentSiteData.sidebarSearchEnabled === true}`}
                    enabled={safeCurrentSiteData.sidebarSearchEnabled === true}
                    collapsed={mini || (isSidebarCollapsed && !isMobile)}
                    items={filteredMenu}
                    menuPaths={menuPaths}
                    displayText={getMenuDisplayText}
                    isActive={isActiveCheck}
                    onNavigate={openMenuPath}
                    onExpand={mini ? () => setMobileExpanded(true) : toggleSidebar}
                >
                <div className={`menu-list-wrapper${column ? ' sidebar-columns' : ''}`}>
                    <ul className="menu-list" aria-label="상위 메뉴" style={{ paddingBottom: '20px' }}>
                        {finalMenu.map((item: MenuItem, index: number) => {
                            if (isMenuDivider(item)) return <li key={`divider-${item.id || index}`}><MenuDivider item={item} collapsed={mobileRail || (isSidebarCollapsed && !isMobile)} /></li>;
                            const hasSub = hasGroup(item);
                            const uniqueKey = groupId(item, index);
                            const itemId = uniqueKey;
                            const isExpanded = split ? column === item : !mobileRail && activeMenuItems[itemId];
                            const isChildActive = isParentActive(item);

                            const sourceSite = colorSource(item.id);
                            const colors = sidebarColors(item, sourceSite);
                            const isCurrent = !hasSub && isActiveCheck(item.path || menuPaths[item.text]);

                            return (
                                <li
                                    key={`root-${uniqueKey}-${index}`}
                                    className="menu-item"
                                    data-expanded={isExpanded || undefined}
                                    onMouseEnter={(e) => handleItemMouseEnter(item, e)}
                                >
                                    {hasSub ? (
                                        <button
                                            className="menu-btn sidebar-interactive-row"
                                            aria-label={getMenuDisplayText(item.text)}
                                            aria-expanded={isSidebarCollapsed && !isMobile ? liveHoveredMenuItem === item : Boolean(isExpanded)}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (theme === 'two-column' && column === item) return;
                                                if (mobileRail && theme === 'expanding-rail') {
                                                    setMobileExpanded(true);
                                                    if (!activeMenuItems[itemId]) toggleSubmenu(itemId);
                                                    return;
                                                }
                                                if (isMobile) {
                                                    openMobileSidebar();
                                                    toggleSubmenu(itemId);
                                                } else if (isSidebarCollapsed) {
                                                    e.preventDefault();
                                                    setHoveredMenuItem(item);
                                                    setHoveredItemTop(e.currentTarget.getBoundingClientRect().top);
                                                    if (theme === 'icon-rail' && e.detail === 0) {
                                                        railTrigger.current = e.currentTarget;
                                                        requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>('a, .submenu-header-btn')?.focus());
                                                    }
                                                } else {
                                                    toggleSubmenu(itemId);
                                                }
                                            }}
                                            data-tooltip={getMenuDisplayText(item.text)}
                                            title={isSidebarCollapsed || mobileRail ? getMenuDisplayText(item.text) : undefined}
                                            style={{ ...sidebarRowStyle(colors), fontWeight: isChildActive ? 600 : undefined }}
                                        >
                                            <FontAwesomeIcon
                                                icon={resolveIcon(item.icon)}
                                                className="menu-icon"
                                                style={{ color: isChildActive ? colors.active : colors.icon }}
                                            />
                                            <span className="menu-text">{getMenuDisplayText(item.text)}</span>
                                            <FontAwesomeIcon
                                                icon={faChevronRight}
                                                className={`arrow-icon ${isExpanded ? 'rotated' : ''}`}
                                            />
                                        </button>
                                    ) : (
                                        <a
                                            href={item.path || menuPaths[item.text] || '#'}
                                            className="menu-link sidebar-interactive-row"
                                            aria-current={isCurrent ? 'page' : undefined}
                                            aria-label={getMenuDisplayText(item.text)}
                                            onClick={(e) => {
                                                e.preventDefault();
                                                const directPath = item.path || menuPaths[item.text] || '';
                                                if (directPath && shouldOpenInNewTab(directPath)) {
                                                    openMenuPath(directPath);
                                                    return;
                                                }
                                                handleMenuItemClick(item);
                                            }}
                                            onMouseEnter={() => isSidebarCollapsed && setHoveredMenuItem(null)}
                                            data-tooltip={getMenuDisplayText(item.text)}
                                            title={isSidebarCollapsed || mobileRail ? getMenuDisplayText(item.text) : undefined}
                                            style={sidebarRowStyle(colors, isCurrent)}
                                        >
                                            <FontAwesomeIcon
                                                icon={resolveIcon(item.icon)}
                                                className="menu-icon"
                                                style={{ color: isCurrent ? colors.active : colors.icon }}
                                            />
                                            <span className="menu-text">{getMenuDisplayText(item.text)}</span>
                                            {!isSidebarCollapsed && !mobileRail && !column && (item.path || menuPaths[item.text]) && (
                                                <button
                                                    className="menu-open-new-btn"
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        const path = item.path || menuPaths[item.text] || '';
                                                        if (path) window.open(path, '_blank');
                                                    }}
                                                    title="새 창에서 열기"
                                                    aria-label={`${getMenuDisplayText(item.text)} 새 창에서 열기`}
                                                >
                                                    <FontAwesomeIcon icon={faUpRightFromSquare} size="xs" />
                                                </button>
                                            )}
                                        </a>
                                    )}
                                    {hasSub && isExpanded && !column && (!isSidebarCollapsed || isMobile) && (
                                        <ul className="submenu-list" style={{ maxHeight: isExpanded ? 'none' : 0, fontFamily: sidebarFontFamily(sourceSite?.sidebarFontPreset) }}>
                                            <SidebarMenuBranch items={item.sub || []} parentId={itemId}
                                                accordion={theme === 'accordion'}
                                                sourceSite={sourceSite}
                                                expanded={activeNestedMenuItems} onToggle={toggleNestedSubmenu}
                                                menuPaths={menuPaths} onNavigate={openMenuPath} isActive={isActiveCheck}
                                                displayText={getMenuDisplayText} iconName={inferMenuIconName} />
                                            {!item.sub?.length && <li className="px-5 py-3 text-xs text-slate-400">등록된 메뉴가 없습니다.</li>}
                                        </ul>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                    {column && columnId && <section className="sidebar-column" key={columnId} aria-label={`${getMenuDisplayText(column.text)} 하위 메뉴`}>
                        <h3>{getMenuDisplayText(column.text)}</h3>
                        <ul>
                            <SidebarMenuBranch panel items={column.sub || []} parentId={columnId}
                                sourceSite={colorSource(column.id)} expanded={activeNestedMenuItems} onToggle={toggleNestedSubmenu}
                                menuPaths={menuPaths} onNavigate={openMenuPath} isActive={isActiveCheck}
                                displayText={getMenuDisplayText} iconName={inferMenuIconName} />
                            {!column.sub?.length && <li className="px-3 py-3 text-xs">등록된 메뉴가 없습니다.</li>}
                        </ul>
                    </section>}
                </div>
                </SidebarMenuSearch>}
            </nav>

            {/* Hover Submenu Panel for Collapsed Mode (Portal to body) */}
            {showMenuTree && isSidebarCollapsed && !railEvents && !isMobile && liveHoveredMenuItem && createPortal(
                <div
                    ref={panelRef}
                    className={`submenu-panel ${side === 'right' ? 'submenu-panel--right' : ''} ${liveHoveredMenuItem ? 'open' : ''}`}
                    onMouseEnter={handlePanelMouseEnter}
                    onMouseLeave={handlePanelMouseLeave}
                    style={{
                        ...sidebarRowStyle(sidebarColors({}, panelSite)),
                        position: 'fixed',
                        zIndex: 9999,
                        top: Math.min(hoveredItemTop, window.innerHeight - 300) + 'px',
                        left: side === 'left' ? 'var(--sidebar-collapsed-width, 60px)' : 'auto',
                        right: side === 'right' ? 'var(--sidebar-collapsed-width, 60px)' : 'auto',
                        transformOrigin: side === 'right' ? 'right top' : 'left top',
                        borderColor: panelColors.active
                    }}
                >
                    <div className="submenu-panel-header" style={{ ...sidebarRowStyle(panelColors), borderBottomColor: panelColors.active }}>
                        <span className="submenu-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <FontAwesomeIcon
                                icon={resolveIcon(liveHoveredMenuItem.icon, faChartPie)}
                                style={{ color: panelColors.icon }}
                            />
                            {getMenuDisplayText(liveHoveredMenuItem.text)}
                        </span>
                        <button className="submenu-close-btn" onClick={closePanel} aria-label="하위 메뉴 닫기" title="하위 메뉴 닫기">
                            <FontAwesomeIcon icon={faXmark} />
                        </button>
                    </div>
                    <div className="submenu-panel-content">
                        <ul>
                            <SidebarMenuBranch key={liveHoveredMenuItem.id || liveHoveredMenuItem.text} items={liveHoveredMenuItem.sub || []} parentId={liveHoveredMenuItem.id || 'panel'}
                                sourceSite={panelSite}
                                expanded={activeNestedMenuItems} onToggle={toggleNestedSubmenu} panel
                                menuPaths={menuPaths} onNavigate={path => { openMenuPath(path); setHoveredMenuItem(null); }}
                                isActive={isActiveCheck} displayText={getMenuDisplayText} iconName={inferMenuIconName} />
                            {!liveHoveredMenuItem.sub?.length && <li className="px-5 py-3 text-xs text-slate-400">등록된 메뉴가 없습니다.</li>}
                        </ul>
                    </div>
                </div>,
                document.body
            )}
        </>
    );
};

export default Sidebar;
