import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faGlobe,
    faUsers,
    faMagnifyingGlass,
    faCog
} from '@fortawesome/free-solid-svg-icons';
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    horizontalListSortingStrategy,
    useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { SiteDataType } from '../../../../types/menu';
import { isDevPositionSite, isTeamLeaderMenuSite } from '../../../../utils/linkedPositionMenus';
import SidebarAppearanceToolbar from './SidebarAppearanceToolbar';
import SidebarThemePicker from './SidebarThemePicker';
import LinkedPositionSettings from './LinkedPositionSettings';
import ToastSettingsDialog from './ToastSettingsDialog';

interface MenuManagerHeaderProps {
    menuData: SiteDataType;
    selectedSite: string;
    onSelectSite: (siteKey: string) => void;
    onUpdateMenuData: (newData: SiteDataType) => void;
    onOpenSiteManager: () => void;
    onOpenRoleManager: () => void;
    compact?: boolean;
}

interface SortableTabProps {
    id: string;
    label: string;
    isActive: boolean;
    onClick: () => void;
    color?: string;
}

const SortableTab = ({ id, label, isActive, onClick, color = 'bg-slate-700' }: SortableTabProps) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition
    } = useSortable({ id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition
    };

    return (
        <button
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            onClick={onClick}
            className={`px-4 py-2 rounded-t-lg text-sm font-medium transition-all min-w-[100px] text-center border-t border-l border-r border-transparent
                ${isActive
                    ? 'bg-slate-800 text-blue-400 border-slate-600 border-b-slate-800 z-10'  // Active: connects to content below
                    : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border-b-slate-700'
                } relative`}
        >
            {label}
            {isActive && <div className="absolute bottom-[-1px] left-0 right-0 h-[1px] bg-slate-800" />}
        </button>
    );
};

// specialized style for pills (Roles)
const SortablePill = ({ id, label, isActive, onClick, color = 'bg-slate-700' }: SortableTabProps) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition
    } = useSortable({ id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition
    };

    return (
        <button
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            onClick={onClick}
            className={`shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-2 border
                ${isActive
                    ? 'bg-blue-600 text-white border-blue-400 shadow-md shadow-blue-900/50'
                    : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700 hover:text-slate-200'
                }`}
        >
            {label}
        </button>
    );
};

const MenuManagerHeader: React.FC<MenuManagerHeaderProps> = ({
    menuData,
    selectedSite,
    onSelectSite,
    onUpdateMenuData,
    onOpenSiteManager,
    onOpenRoleManager,
    compact
}) => {
    const [showSettings, setShowSettings] = React.useState(false);
    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8,
            },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates
        })
    );

    // Prepare Lists
    const sites = Object.keys(menuData)
        .filter(key => !key.startsWith('pos_') && !['createdAt', 'updatedAt'].includes(key))
        .sort((a, b) => (menuData[a].order ?? 999) - (menuData[b].order ?? 999))
        .map(key => ({ id: key, name: menuData[key].name }));

    const roles = [...(menuData.admin?.positionConfig || [])]
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
        .map(pos => ({ id: pos.id, name: pos.name, fullId: pos.id === 'full' ? 'admin' : (pos.id.startsWith('pos_') ? pos.id : `pos_${pos.id}`) }));

    // Handlers
    const handleDragEndSites = (event: DragEndEvent) => {
        const { active, over } = event;
        if (over && active.id !== over.id) {
            const oldIndex = sites.findIndex(s => s.id === active.id);
            const newIndex = sites.findIndex(s => s.id === over.id);

            const newOrder = [...sites];
            const movedItem = newOrder.splice(oldIndex, 1)[0];
            newOrder.splice(newIndex, 0, movedItem);

            // Deep clone to ensure React state update and avoid mutation
            const newData = JSON.parse(JSON.stringify(menuData));
            newOrder.forEach((site, index) => {
                if (newData[site.id]) {
                    newData[site.id].order = index;
                }
            });
            onUpdateMenuData(newData);
        }
    };

    const handleDragEndRoles = (event: DragEndEvent) => {
        const { active, over } = event;
        if (over && active.id !== over.id) {
            const config = [...(menuData.admin?.positionConfig || [])];
            // Sort first to match display order for accurate indexing
            config.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

            const oldIndex = config.findIndex(p => p.id === active.id);
            const newIndex = config.findIndex(p => p.id === over.id);

            const newConfig = arrayMove(config, oldIndex, newIndex);
            // Update order field explicitly
            const finalConfig = newConfig.map((item, index) => ({ ...item, order: index }));

            const newData = JSON.parse(JSON.stringify(menuData));
            if (!newData.admin) newData.admin = { name: 'Admin', icon: 'fa-cog', menu: [] };
            newData.admin.positionConfig = finalConfig;

            onUpdateMenuData(newData);
        }
    };

    return (
        <div className="flex flex-col shrink-0 bg-slate-900 border-b border-slate-700">
            {/* Top Row: Sites */}
            <div className="flex items-center px-4 pt-2 border-b border-slate-800 bg-slate-900/50">
                <div className="flex items-center gap-2 mr-4 text-indigo-400 font-bold text-sm">
                    <FontAwesomeIcon icon={faGlobe} />
                    <span>사이트</span>
                </div>

                <div className="flex-1 overflow-x-auto custom-scrollbar flex items-end">
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEndSites}>
                        <SortableContext items={sites.map(s => s.id)} strategy={horizontalListSortingStrategy}>
                            {sites.map(site => (
                                <SortableTab
                                    key={site.id}
                                    id={site.id}
                                    label={site.name}
                                    isActive={selectedSite === site.id}
                                    onClick={() => onSelectSite(site.id)}
                                />
                            ))}
                        </SortableContext>
                    </DndContext>
                </div>

                {menuData.admin && <ToastSettingsDialog value={menuData.admin.toastSettings} onApply={toastSettings =>
                    onUpdateMenuData({ ...menuData, admin: { ...menuData.admin, toastSettings } })
                } />}
                <button
                    onClick={onOpenSiteManager}
                    className="ml-2 p-1.5 text-slate-500 hover:text-indigo-400 hover:bg-slate-800 rounded transition-colors"
                    title="사이트 관리"
                >
                    <FontAwesomeIcon icon={faCog} />
                </button>
            </div>

            {/* Bottom Row: Roles */}
            <div className="flex items-center px-4 py-2 bg-slate-800">
                <div className="flex items-center gap-2 mr-4 text-blue-400 font-bold text-sm">
                    <FontAwesomeIcon icon={faUsers} />
                    <span>직책</span>
                </div>

                <div className="flex-1 overflow-x-auto custom-scrollbar flex items-center gap-2">
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEndRoles}>
                        <SortableContext items={roles.map(r => r.id)} strategy={horizontalListSortingStrategy}>
                            {roles.map(role => {
                                // Determine if active: 
                                // Logic: if selectedSite matches 'pos_' + id OR if id='full' and selectedSite='admin' (ambiguous)
                                // Actually, RoleManager saves 'pos_' sites. 
                                // Let's try to match exact siteKey.
                                const targetSite = role.id === 'full' ? 'admin' : (role.id.startsWith('pos_') ? role.id : `pos_${role.id}`);
                                return (
                                    <SortablePill
                                        key={role.id}
                                        id={role.id}
                                        label={role.name}
                                        isActive={selectedSite === targetSite}
                                        onClick={() => onSelectSite(targetSite)}
                                    />
                                );
                            })}
                        </SortableContext>
                    </DndContext>
                </div>

                <button
                    onClick={onOpenRoleManager}
                    className="ml-2 p-1.5 text-slate-500 hover:text-blue-400 hover:bg-slate-700 rounded transition-colors"
                    title="직책 관리"
                >
                    <FontAwesomeIcon icon={faCog} />
                </button>
                {menuData[selectedSite] && <SidebarThemePicker key={selectedSite}
                    siteKey={selectedSite} data={menuData}
                    onChange={site => onUpdateMenuData({ ...menuData, [selectedSite]: site })} />}
            </div>
            {compact && <button type="button" className="dev-editor-settings" aria-expanded={showSettings}
                onClick={() => setShowSettings(open => !open)}>
                메뉴 서식 · 직책 연결 · 검색 설정 {showSettings ? '접기 ▴' : '펼치기 ▾'}
            </button>}
            {(!compact || showSettings) && <>
            {menuData[selectedSite] && <SidebarAppearanceToolbar key={selectedSite} site={menuData[selectedSite]}
                teamMenu={isTeamLeaderMenuSite(menuData, selectedSite)}
                onChange={site => onUpdateMenuData({ ...menuData, [selectedSite]: site })} />}
            {isDevPositionSite(menuData, selectedSite) && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700 bg-slate-800 px-4 py-3">
                    <div>
                        <div className="text-sm font-bold text-slate-100">직책별 메뉴 연결</div>
                    </div>
                    <button type="button" role="switch" aria-label="직책별 메뉴 연결 사용"
                        aria-checked={menuData[selectedSite].linkedPositionMenusEnabled !== false}
                        onClick={() => onUpdateMenuData({ ...menuData, [selectedSite]: {
                            ...menuData[selectedSite], linkedPositionMenusEnabled: menuData[selectedSite].linkedPositionMenusEnabled === false
                        } })}
                        className="rounded-lg border border-blue-400 bg-blue-600 px-4 py-2 text-sm font-bold text-white">
                        {menuData[selectedSite].linkedPositionMenusEnabled !== false ? '연결 중' : '연결 안 함'}
                    </button>
                    <LinkedPositionSettings data={menuData} siteKey={selectedSite} onUpdate={onUpdateMenuData} />
                </div>
            )}
            {menuData[selectedSite] && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700 bg-slate-800 px-4 py-3">
                    <div>
                        <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                            <FontAwesomeIcon icon={faMagnifyingGlass} className="text-blue-400" />
                            좌측 메뉴 검색
                        </div>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-label="좌측 메뉴 검색 사용"
                        aria-checked={menuData[selectedSite].sidebarSearchEnabled === true}
                        onClick={() => onUpdateMenuData({
                            ...menuData,
                            [selectedSite]: {
                                ...menuData[selectedSite],
                                sidebarSearchEnabled: menuData[selectedSite].sidebarSearchEnabled !== true
                            }
                        })}
                        className={`shrink-0 rounded-lg border px-4 py-2 text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${menuData[selectedSite].sidebarSearchEnabled === true
                            ? 'border-blue-400 bg-blue-600 text-white'
                            : 'border-slate-600 bg-slate-900 text-slate-300 hover:bg-slate-700'}`}
                    >
                        {menuData[selectedSite].sidebarSearchEnabled === true ? '사용 중' : '사용 안 함'}
                    </button>
                </div>
            )}
            </>}
        </div>
    );
};

export default MenuManagerHeader;
