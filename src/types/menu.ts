import type { SidebarFontId } from '../constants/sidebarFonts';
import type { SidebarTheme } from '../constants/sidebarThemes';
import type { DevMenuLayout } from './menuSchema';
import type { ToastSettings } from './toastSettings';

export interface MenuItem {
    text: string;
    icon?: string;
    path?: string;
    action?: string;
    sub?: (string | MenuItem)[];
    id?: string;
    roles?: string[]; // Added for dynamic role handling
    iconColor?: string; // Custom icon color
    activeColor?: string; // Background/Text color when active
    backgroundColor?: string; // 좌측 메뉴에서 이 행에만 적용하는 배경색
    selectedBackgroundColor?: string; // 롤오버·키보드 포커스·현재 페이지에서 공유하는 배경색
    fontPreset?: SidebarFontId;
    hoverColor?: string; // Color for hover/active state
    hide?: boolean;
    dividerTitle?: string;
    dividerStyle?: 'solid' | 'dashed';
    dividerSpacing?: 'compact' | 'normal' | 'relaxed';
}

export interface SiteData {
    name: string;
    icon: string;
    menu: MenuItem[];
    order?: number;
    trash?: MenuItem[];
    headerActions?: MenuItem[];
    /** 선택한 사이트·직책의 좌측 메뉴 검색창 표시 여부 (기본: 꺼짐) */
    sidebarSearchEnabled?: boolean;
    /** 선택된 직책 또는 사이트의 표시 방식. 미설정 시 기존 메뉴를 사용한다. */
    sidebarTheme?: SidebarTheme;
    /** DEV 화면의 표시 방식만 저장한다. 원본 직책 메뉴와 접근 권한은 별도로 관리한다. */
    devMenuLayout?: DevMenuLayout;
    /** 이 사이트·직책의 좌측 메뉴가 상속하는 강조색 */
    sidebarAccentColor?: string;
    sidebarBackgroundColor?: string;
    sidebarSelectedBackgroundColor?: string;
    sidebarFontPreset?: SidebarFontId;
    teamFontPreset?: SidebarFontId;
    toastSettings?: ToastSettings;
    menuRegistrationVersion?: number;
    linkedPositionGroups?: { sourceSite: string; text?: string }[];
    /** DEV 좌측 메뉴 아래에 직책별 원본 메뉴 연결 (기본: 켜짐) */
    linkedPositionMenusEnabled?: boolean;
    /** DEV 고유 메뉴와 연결된 직책 메뉴 사이의 구분선 설정 */
    linkedPositionDivider?: Pick<MenuItem, 'dividerTitle' | 'dividerStyle' | 'dividerSpacing' | 'hide'>;
    deletedItems?: string[];
    /** 시스템 페이지 원본 경로별 사용자 지정 표시명 */
    systemPageLabels?: Record<string, string>;
    positionConfig?: PositionItem[];
    delegationTemplatePath?: string;
}

export interface PositionItem {
    id: string;
    name: string;
    icon: string;
    color: string;
    order?: number;
}

export interface SiteDataType {
    [key: string]: SiteData;
}
