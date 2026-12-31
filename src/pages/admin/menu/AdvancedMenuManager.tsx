import { AgentPositionManager } from '../../../features/ai-workspace/AgentPositionManager';
import CompanyNavigationEditor from './CompanyNavigationEditor';
import { useAuth } from '../../../contexts/AuthContext';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getMenuModeStorageKey } from '../../../utils/menuModeStorage';
import {
    DndContext,
    DragOverlay,
    useSensor,
    useSensors,
    PointerSensor,
    DragStartEvent,
    DragEndEvent,
    closestCenter
} from '@dnd-kit/core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faCube,
    faUndo,
    faRedo,
    faSave,
    faCheckCircle,
    faExclamationTriangle,
    faRotateRight,
    faCopy,
    faList,
    faGrip,
    faBroom,
} from '@fortawesome/free-solid-svg-icons';
import { arrayMove } from '@dnd-kit/sortable';

import type { SiteDataType, MenuItem } from '../../../types/menu';
import { DEFAULT_MENU_CONFIG } from '../../../constants/defaultMenu';
import { MENU_PATHS } from '../../../constants/menuPaths';
import ToolboxPanel from './components/ToolboxPanel';
import SortableTreeCanvas from './components/SortableTreeCanvas';
import InspectorPanel from './components/InspectorPanel';
import { sidebarColorSource } from '../../../utils/sidebarColors';
import RoleManager from './components/RoleManager';
import SiteManager from './components/SiteManager';
import MenuManagerHeader from './components/MenuManagerHeader';
import DevMenuTree from './components/DevMenuTreeCanvas';
import QuickAddDivider from './components/QuickAddDivider';
import PositionMenuCopyModal from './components/PositionMenuCopyModal';
import { addMenuItemsSafely } from './menuBulkApply';
import { isDevAdminSessionEnabled } from '../../../utils/devAdminSession';
import { useSiteMode } from '../../../contexts/SiteModeContext';
import { createMenuDivider, isMenuDivider } from '../../../utils/menuDivider';
import { getLinkedMenuRef, getPositionMenuView, isDevPositionSite, isLinkedMenuContainer, linkedMenuId, LINKED_POSITION_DIVIDER_ID, setPositionMenuView } from '../../../utils/linkedPositionMenus';

import { useMenuEditorPersistence } from './useMenuEditorPersistence';

// --- Recursive Helpers ---

const findRef = (nodes: (MenuItem | string)[], id: string, parent: MenuItem | null = null): { parent: MenuItem | null, list: (MenuItem | string)[], index: number } | null => {
    for (let i = 0; i < nodes.length; i++) {
        const item = nodes[i];
        const itemId = typeof item === 'string' ? item : (item.id || item.text);
        if (itemId === id) return { parent, list: nodes, index: i };

        if (typeof item !== 'string' && item.sub) {
            const found = findRef(item.sub, id, item);
            if (found) return found;
        }
    }
    return null;
};

const findMenuItemInTree = (nodes: (MenuItem | string)[], id: string | null): MenuItem | null => {
    if (!id) return null;
    for (const item of nodes) {
        if (typeof item === 'string') {
            if (item === id) return { text: item } as MenuItem; // Approximate for string items
        } else {
            if (item.id === id) return item;
            if (item.sub) {
                const found = findMenuItemInTree(item.sub, id);
                if (found) return found;
            }
        }
    }
    return null;
};

const updateMenuItemInTree = (nodes: (MenuItem | string)[], updatedItem: MenuItem): (MenuItem | string)[] => {
    return nodes.map(item => {
        if (typeof item === 'string') {
            return item;
        }

        if (item.id === updatedItem.id) {
            return updatedItem;
        }

        if (item.sub) {
            return {
                ...item,
                sub: updateMenuItemInTree(item.sub, updatedItem)
            };
        }

        return item;
    });
};

const getMenuItemLookupId = (item: MenuItem) => String(item.id || item.path || item.text || '');

const findMenuItemsByIds = (nodes: (MenuItem | string)[], ids: string[]): MenuItem[] => {
    const idSet = new Set(ids);
    const found: MenuItem[] = [];

    const visit = (items: (MenuItem | string)[]) => {
        items.forEach((item) => {
            if (typeof item === 'string') return;

            if (idSet.has(getMenuItemLookupId(item))) {
                found.push(item);
            }

            if (Array.isArray(item.sub)) {
                visit(item.sub);
            }
        });
    };

    visit(nodes);
    return found;
};

const collectMenuIds = (nodes: (MenuItem | string)[], ids = new Set<string>()) => {
    nodes.forEach((item) => {
        if (typeof item === 'string') return;

        if (item.id) ids.add(item.id);
        if (Array.isArray(item.sub)) collectMenuIds(item.sub, ids);
    });

    return ids;
};

type MenuParentOption = {
    id: string;
    label: string;
    depth: number;
};

const ROOT_PARENT_ID = '__root__';

const getMenuItemId = (item: MenuItem | string): string =>
    typeof item === 'string' ? item : String(item.id || item.text || '');

const collectParentOptions = (
    nodes: (MenuItem | string)[],
    depth = 0,
    excludedIds = new Set<string>(),
    options: MenuParentOption[] = []
): MenuParentOption[] => {
    nodes.forEach((item) => {
        if (typeof item === 'string' || item.text === '-') return;

        const id = getMenuItemId(item);
        if (!id || excludedIds.has(id)) return;

        options.push({
            id,
            depth,
            label: `${'└ '.repeat(depth)}${item.text || id}`
        });

        if (Array.isArray(item.sub)) {
            collectParentOptions(item.sub, depth + 1, excludedIds, options);
        }
    });

    return options;
};

const collectDescendantIds = (item: MenuItem | string, ids = new Set<string>()): Set<string> => {
    if (typeof item === 'string') return ids;
    const id = getMenuItemId(item);
    if (id) ids.add(id);
    if (Array.isArray(item.sub)) {
        item.sub.forEach((child) => collectDescendantIds(child, ids));
    }
    return ids;
};


const getPositionSiteKey = (positionId: string | null) => {
    const id = String(positionId || '').trim();
    if (!id || id === 'full') return 'admin';
    return id.startsWith('pos_') ? id : `pos_${id}`;
};

type MenuSurface = 'menu' | 'headerActions';

const getSurfaceItems = (data: SiteDataType | null, siteKey: string, surface: MenuSurface): MenuItem[] => {
    if (surface === 'menu') return getPositionMenuView(data, siteKey);
    const site = data?.[siteKey] as any;
    const items = site?.[surface];
    return Array.isArray(items) ? items : [];
};

const setSurfaceItems = (data: SiteDataType, siteKey: string, surface: MenuSurface, items: MenuItem[]) => {
    if (!data[siteKey]) return;
    if (surface === 'menu') setPositionMenuView(data, siteKey, items);
    else data[siteKey] = { ...data[siteKey], [surface]: items };
};

const getNormalizedMenuRoute = (item: MenuItem | string): string => {
    const text = typeof item === 'string' ? item : item.text;
    const rawPath = typeof item === 'string' ? MENU_PATHS[text] : (item.path || MENU_PATHS[text]);
    return String(rawPath || '').trim();
};

const findMenuItemByRoute = (
    nodes: (MenuItem | string)[],
    route: string
): MenuItem | string | null => {
    for (const item of nodes) {
        if (getNormalizedMenuRoute(item) === route) return item;

        if (typeof item !== 'string' && Array.isArray(item.sub)) {
            const found = findMenuItemByRoute(item.sub, route);
            if (found) return found;
        }
    }

    return null;
};

const removeDuplicateLeafMenuRoutes = (
    nodes: (MenuItem | string)[],
    seenRoutes = new Set<string>()
): { items: (MenuItem | string)[]; removed: number } => {
    let removed = 0;
    const items: (MenuItem | string)[] = [];

    nodes.forEach((item) => {
        const hasChildren = typeof item !== 'string' && Array.isArray(item.sub) && item.sub.length > 0;
        const route = hasChildren ? '' : getNormalizedMenuRoute(item);

        if (route && seenRoutes.has(route)) {
            removed += 1;
            return;
        }
        if (route) seenRoutes.add(route);

        if (typeof item === 'string' || !hasChildren) {
            items.push(item);
            return;
        }

        const childResult = removeDuplicateLeafMenuRoutes(item.sub || [], seenRoutes);
        removed += childResult.removed;
        items.push({ ...item, sub: childResult.items });
    });

    return { items, removed };
};

const getInitialMenuSite = (requestedSite: string | null, uid?: string) => {
    if (requestedSite) return requestedSite;

    const storedPosition = localStorage.getItem(getMenuModeStorageKey('cy_current_position', uid));
    if (storedPosition && storedPosition !== 'full') {
        return getPositionSiteKey(storedPosition);
    }

    return localStorage.getItem(getMenuModeStorageKey('cy_current_site', uid)) || 'admin';
};

const resolveExistingMenuSite = (data: SiteDataType, desiredSite: string, uid?: string) => {
    const keys = Object.keys(data);
    const candidates = [
        desiredSite,
        getInitialMenuSite(null, uid),
        'admin',
        keys.find(key => !key.startsWith('pos_')),
        keys[0]
    ].filter((key): key is string => Boolean(key));

    return candidates.find(key => Boolean(data[key])) || 'admin';
};

const AdvancedMenuManagerEditor: React.FC = () => {
    const { currentUser } = useAuth();
    const [searchParams] = useSearchParams();
    const initialSite = getInitialMenuSite(searchParams.get('site'), currentUser?.uid);
    const { positions: previewPositions, changePosition: changePreviewPosition } = useSiteMode();

    // --- State ---
    const { menuData, history, saveStatus, saveError, isReloading, updateMenuData,
        handleUndo, handleRedo, reloadLatestMenus, registrationPending, registerMenus } = useMenuEditorPersistence();
    const [selectedSite, setSelectedSite] = useState<string>(initialSite);
    const [selectedSurface, setSelectedSurface] = useState<MenuSurface>('menu');
    const [sourceOpen, setSourceOpen] = useState(false);
    const devSite = isDevPositionSite(menuData, selectedSite);
    const devView = devSite && selectedSurface === 'menu' && !sourceOpen;
    useEffect(() => {
        const target = searchParams.get('site');
        if (target && searchParams.get('editDev') === '1') {
            setSelectedSite(target);
            setSourceOpen(false);
            setSelectedSurface('menu');
        }
    }, [searchParams]);
    const [leftPanelOpen, setLeftPanelOpen] = useState(true);
    const [rightPanelOpen, setRightPanelOpen] = useState(true);
    const [quickAddType, setQuickAddType] = useState<'folder' | 'link'>('link');
    const [quickAddText, setQuickAddText] = useState('');
    const [quickAddPath, setQuickAddPath] = useState('');
    const [quickAddParentId, setQuickAddParentId] = useState<string>(ROOT_PARENT_ID);
    const [moveTargetParentId, setMoveTargetParentId] = useState<string>(ROOT_PARENT_ID);

    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const editingSourceSite = selectedSurface === 'menu'
        ? (getLinkedMenuRef(selectedIds[0])?.siteKey || selectedSite)
        : selectedSite;
    // Derived state: Get actual item objects from IDs
    const selectedItems = useMemo(() => {
        if (!menuData) return [];
        const surfaceItems = getSurfaceItems(menuData, selectedSite, selectedSurface);
        const items: MenuItem[] = [];
        selectedIds.forEach(id => {
            const item = findMenuItemInTree(surfaceItems, id);
            if (item && (!isLinkedMenuContainer(item.id) || item.id === LINKED_POSITION_DIVIDER_ID)) items.push(item);
        });
        return items;
    }, [menuData, selectedSite, selectedSurface, selectedIds]);

    const activeItem = selectedItems.length === 1 ? selectedItems[0] : undefined;
    const colorSource = selectedSurface === 'menu' ? sidebarColorSource(menuData, menuData?.[selectedSite]) : undefined;

    const currentMenuDuplicateCount = useMemo(() => {
        if (!menuData) return 0;
        return removeDuplicateLeafMenuRoutes(menuData[editingSourceSite]?.menu || []).removed;
    }, [menuData, editingSourceSite]);

    // Actions
    const handleNodeSelect = useCallback((id: string, multiSelect: boolean = false) => {
        if (multiSelect) {
            setSelectedIds(prev => {
                if (isLinkedMenuContainer(id) || prev.some(isLinkedMenuContainer)) return [id];
                if (getLinkedMenuRef(prev[0])?.siteKey !== getLinkedMenuRef(id)?.siteKey) return [id];
                if (prev.includes(id)) {
                    return prev.filter(item => item !== id);
                } else {
                    return [...prev, id];
                }
            });
        } else {
            setSelectedIds([id]);
        }
        setLeftPanelOpen(false);
    }, []);

    const handleIndent = useCallback((id: string) => {
        if (!menuData || isLinkedMenuContainer(id)) return;
        const currentMenu = JSON.parse(JSON.stringify(getSurfaceItems(menuData, selectedSite, selectedSurface))) as MenuItem[];
        const ref = findRef(currentMenu, id);

        if (!ref || ref.index <= 0) return; // Can't indent if first item

        const prevSibling = ref.list[ref.index - 1];
        if (typeof prevSibling === 'string' || isMenuDivider(prevSibling) || isLinkedMenuContainer(prevSibling.id)) return;

        // Remove from current list
        const [movedItem] = ref.list.splice(ref.index, 1);

        // Add to prevSibling's sub
        if (!prevSibling.sub) prevSibling.sub = [];
        prevSibling.sub.push(movedItem);

        // Update state
        const newData = { ...menuData };
        setSurfaceItems(newData, selectedSite, selectedSurface, currentMenu as MenuItem[]);
        updateMenuData(newData);
    }, [menuData, selectedSite, selectedSurface, updateMenuData]);

    const handleDeleteItem = useCallback((id: string) => {
        if (isLinkedMenuContainer(id)) return;
        if (!window.confirm('정말 삭제하시겠습니까? 휴지통으로 이동하지 않고 즉시 삭제됩니다.')) return;
        if (!menuData) return;
        
        // Deep clone to ensure immutable update and prevent side effects in nested structures
        const newData = JSON.parse(JSON.stringify(menuData));
        const items = getSurfaceItems(newData, selectedSite, selectedSurface);
        const result = findRef(items, id);
        
        if (result) {
            result.list.splice(result.index, 1);
            setSurfaceItems(newData, selectedSite, selectedSurface, items);
            
            // Clear from selectedIds if it was deleted
            setSelectedIds(prev => prev.filter(sid => sid !== id));
            
            updateMenuData(newData);
        } else {
            console.warn(`[MenuManager] Failed to find item with ID: ${id} for deletion`);
        }
    }, [menuData, selectedSite, selectedSurface, updateMenuData]);

    const handleOutdent = useCallback((id: string) => {
        if (!menuData || isLinkedMenuContainer(id)) return;
        const currentMenu = JSON.parse(JSON.stringify(getSurfaceItems(menuData, selectedSite, selectedSurface))) as MenuItem[];
        const ref = findRef(currentMenu, id);

        if (!ref || !ref.parent || isLinkedMenuContainer(ref.parent.id)) return;

        const parentRef = findRef(currentMenu, ref.parent.id || ref.parent.text || '');
        if (!parentRef) return; // Should not happen

        // Remove from parent's sub
        const [movedItem] = ref.list.splice(ref.index, 1);

        // Add to grandParent's list (parentRef.list) after parent
        parentRef.list.splice(parentRef.index + 1, 0, movedItem);

        // Update state
        const newData = { ...menuData };
        setSurfaceItems(newData, selectedSite, selectedSurface, currentMenu as MenuItem[]);
        updateMenuData(newData);
    }, [menuData, selectedSite, selectedSurface, updateMenuData]);

    const handleBatchUpdate = (updates: Partial<MenuItem>) => {
        if (!menuData) return;

        const editsStyle = 'fontPreset' in updates || 'iconColor' in updates || 'activeColor' in updates || 'backgroundColor' in updates || 'selectedBackgroundColor' in updates;
        const updateRecursive = (nodes: (MenuItem | string)[]): (MenuItem | string)[] => {
            return nodes.map(node => {
                if (typeof node === 'string') return node;

                let newNode = { ...node };
                if (selectedIds.includes(node.id || '') && !isLinkedMenuContainer(node.id)) {
                    if (!(isMenuDivider(node) && editsStyle)) {
                        newNode = { ...newNode, ...updates };
                    }
                }

                if (newNode.sub) {
                    newNode.sub = updateRecursive(newNode.sub);
                }
                return newNode;
            });
        };

        const newMenu = updateRecursive(getSurfaceItems(menuData, selectedSite, selectedSurface));
        const newData = { ...menuData };
        setSurfaceItems(newData, selectedSite, selectedSurface, newMenu as MenuItem[]);
        updateMenuData(newData);
    };

    const handleInspectorUpdate = (updatedItem: MenuItem) => {
        if (!menuData || (isLinkedMenuContainer(updatedItem.id) && updatedItem.id !== LINKED_POSITION_DIVIDER_ID)) return;
        const newMenu = updateMenuItemInTree(getSurfaceItems(menuData, selectedSite, selectedSurface), updatedItem);
        const newData = { ...menuData };
        setSurfaceItems(newData, selectedSite, selectedSurface, newMenu as MenuItem[]);
        updateMenuData(newData);
    };

    const [activeDragId, setActiveDragId] = useState<string | null>(null);
    const [isRoleManagerOpen, setIsRoleManagerOpen] = useState(false);
    const [isSiteManagerOpen, setIsSiteManagerOpen] = useState(false);
    const [isCopyModalOpen, setIsCopyModalOpen] = useState(false);

    useEffect(() => {
        if (menuData) setSelectedSite(previous => resolveExistingMenuSite(menuData, previous || initialSite, currentUser?.uid));
    }, [menuData, initialSite, currentUser?.uid]);

    // Prune selection after a remote deletion or disconnect; stale IDs must not
    // keep future additions targeting an invisible/deleted source position.
    useEffect(() => {
        const visible = getSurfaceItems(menuData, selectedSite, selectedSurface);
        setSelectedIds(previous => {
            const valid = previous.filter(id => Boolean(findMenuItemInTree(visible, id)));
            return valid.length === previous.length ? previous : valid;
        });
    }, [menuData, selectedSite, selectedSurface]);

    // Reset selection when site changes (Fix for: "Menu structure doesn't seem to change")
    useEffect(() => {
        setSelectedIds([]);
    }, [selectedSite, selectedSurface]);

    const handleSelectMenuSite = useCallback((siteKey: string) => {
        setSelectedSite(siteKey);
        setSourceOpen(false);
        setSelectedSurface('menu');

        if (siteKey === 'admin') {
            changePreviewPosition('full');
            return;
        }

        const matchingPosition = previewPositions.find((position) => {
            const positionSiteKey = position.id.startsWith('pos_')
                ? position.id
                : `pos_${position.id}`;
            return positionSiteKey === siteKey;
        });

        if (matchingPosition) {
            changePreviewPosition(matchingPosition.id);
        }
    }, [changePreviewPosition, previewPositions]);

    // --- Actions ---

    const handleRenameSystemPage = useCallback((path: string, name: string) => {
        if (!menuData?.admin) return;

        const normalizedPath = path.trim();
        const normalizedName = name.trim();
        if (!normalizedPath || !normalizedName) return;

        const newData = JSON.parse(JSON.stringify(menuData)) as SiteDataType;
        newData.admin.systemPageLabels = {
            ...(newData.admin.systemPageLabels || {}),
            [normalizedPath]: normalizedName
        };
        updateMenuData(newData);
    }, [menuData, updateMenuData]);

    const isSystemPageAdded = useCallback((path: string) => {
        const normalizedPath = String(path || '').trim();
        if (!normalizedPath) return false;

        return Boolean(findMenuItemByRoute(
            (menuData?.[editingSourceSite]?.menu || []),
            normalizedPath
        ));
    }, [menuData, editingSourceSite]);

    const handleAddSystemPage = useCallback((page: { name: string; path: string }) => {
        if (!menuData?.[editingSourceSite]) return;

        const normalizedPath = String(page.path || '').trim();
        const normalizedName = String(page.name || '').trim();
        if (!normalizedPath || !normalizedName) return;

        const existingItem = findMenuItemByRoute(
            (menuData?.[editingSourceSite]?.menu || []),
            normalizedPath
        );

        setSelectedSurface('menu');
        if (existingItem) {
            const existingId = getMenuItemId(existingItem);
            setSelectedIds(existingId ? [editingSourceSite === selectedSite ? existingId : linkedMenuId(editingSourceSite, existingId)] : []);
            return;
        }

        const newData = JSON.parse(JSON.stringify(menuData)) as SiteDataType;
        const targetMenu = [...(newData[editingSourceSite]?.menu || [])];
        const existingIds = collectMenuIds(targetMenu);
        const baseId = `menu-${Date.now()}`;
        let newId = baseId;
        let suffix = 1;

        while (existingIds.has(newId)) {
            newId = `${baseId}-${suffix}`;
            suffix += 1;
        }

        targetMenu.push({
            id: newId,
            text: normalizedName,
            path: normalizedPath,
            icon: 'faFileLines'
        });
        newData[editingSourceSite] = { ...newData[editingSourceSite], menu: targetMenu };
        updateMenuData(newData);
        setSelectedIds([editingSourceSite === selectedSite ? newId : linkedMenuId(editingSourceSite, newId)]);
    }, [menuData, editingSourceSite, selectedSite, updateMenuData]);

    const handleRemoveDuplicateMenuLinks = useCallback(() => {
        if (!menuData || currentMenuDuplicateCount === 0) return;

        const siteName = menuData[editingSourceSite]?.name || editingSourceSite;
        const confirmed = window.confirm(
            `${siteName} 좌측 메뉴에서 같은 이동 경로를 사용하는 중복 링크 ${currentMenuDuplicateCount}개를 정리할까요?\n\n위에 있는 메뉴를 남기고 나머지만 제거합니다.`
        );
        if (!confirmed) return;

        const newData = JSON.parse(JSON.stringify(menuData)) as SiteDataType;
        const cleanup = removeDuplicateLeafMenuRoutes((newData[editingSourceSite]?.menu || []));
        newData[editingSourceSite] = { ...newData[editingSourceSite], menu: cleanup.items as MenuItem[] };
        setSelectedIds([]);
        updateMenuData(newData);
    }, [currentMenuDuplicateCount, menuData, editingSourceSite, updateMenuData]);

    const handleAddDivider = useCallback((title = '') => {
        if (!menuData?.[selectedSite] || selectedSurface !== 'menu') return;
        const newData = JSON.parse(JSON.stringify(menuData)) as SiteDataType;
        const items = getSurfaceItems(newData, selectedSite, 'menu');
        const existingIds = collectMenuIds(menuData[editingSourceSite]?.menu || []);
        const baseId = `divider-${Date.now()}`;
        let id = baseId;
        let suffix = 1;
        while (existingIds.has(id)) id = `${baseId}-${suffix++}`;
        const displayId = editingSourceSite === selectedSite ? id : linkedMenuId(editingSourceSite, id);
        const divider = createMenuDivider(displayId);
        if (title) divider.dividerTitle = title;
        const target = selectedIds.length === 1 ? findRef(items, selectedIds[0]) : null;
        if (target && selectedIds[0] === LINKED_POSITION_DIVIDER_ID) {
            target.list.splice(target.index, 0, divider);
        } else if (target && isLinkedMenuContainer(selectedIds[0])) {
            const group = target.list[target.index] as MenuItem;
            group.sub = [...(group.sub || []), divider];
        } else if (target) target.list.splice(target.index + 1, 0, divider);
        else if (editingSourceSite !== selectedSite) {
            const group = items.find(item => item.id === linkedMenuId(editingSourceSite));
            if (!group) return;
            group.sub = [...(group.sub || []), divider];
        } else items.push(divider);
        setSurfaceItems(newData, selectedSite, 'menu', items);
        updateMenuData(newData);
        setSelectedIds([displayId]);
        setLeftPanelOpen(false);
    }, [menuData, selectedSite, selectedSurface, selectedIds, editingSourceSite, updateMenuData]);

    const handleCopyFromPosition = useCallback((sourceSite: string, itemIds: string[], targetSites: string[]) => {
        if (!menuData) return;

        const sourceItems = findMenuItemsByIds(menuData[sourceSite]?.menu || [], itemIds);
        if (sourceItems.length === 0) {
            alert('복사할 메뉴를 찾지 못했습니다.');
            return;
        }

        const validTargetSites = Array.from(new Set(targetSites)).filter((siteKey) => (
            siteKey !== sourceSite && Boolean(menuData[siteKey])
        ));
        if (validTargetSites.length === 0) {
            alert('메뉴를 추가할 직책을 선택해주세요.');
            return;
        }

        const newData = JSON.parse(JSON.stringify(menuData)) as SiteDataType;
        const token = Date.now().toString(36);
        let addedCount = 0;

        validTargetSites.forEach((siteKey, index) => {
            const result = addMenuItemsSafely(
                newData[siteKey]?.menu || [],
                sourceItems,
                `${token}_${index}`
            );
            addedCount += result.addedCount;
            newData[siteKey] = {
                ...newData[siteKey],
                menu: result.menu
            };
        });

        if (addedCount === 0) {
            alert('선택한 메뉴가 대상 직책에 이미 모두 등록되어 있습니다.');
            return;
        }

        updateMenuData(newData);
        setSelectedIds([]);
        setIsCopyModalOpen(false);
    }, [menuData, updateMenuData]);

    const handleResetDefaults = () => {
        if (devView && menuData) {
            if (!window.confirm('DEV 메뉴의 표시 설정만 기본값으로 복원할까요? 원본 메뉴와 직책 권한은 유지됩니다.')) return;
            const site = { ...menuData[selectedSite] };
            delete site.devMenuLayout;
            updateMenuData({ ...menuData, [selectedSite]: site });
            return;
        }
        if (window.confirm('정말 초기화하시겠습니까? 기존 메뉴 설정이 모두 사라지고 기본값(한글)으로 복원됩니다.')) {
            updateMenuData(JSON.parse(JSON.stringify(DEFAULT_MENU_CONFIG)));
        }
    };

    // --- DnD Sensors ---
    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 5,
            },
        })
    );

    const handleDragStart = (event: DragStartEvent) => {
        if (isLinkedMenuContainer(String(event.active.id))) return;
        setActiveDragId(String(event.active.id));
    };

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;
        setActiveDragId(null);
        if (!over || !menuData) return;

        // Clone for mutation
        let newMenu = JSON.parse(JSON.stringify(getSurfaceItems(menuData, selectedSite, selectedSurface)));
        const activeId = String(active.id);
        const overId = String(over.id);
        if (isLinkedMenuContainer(activeId)) return;
        const activeSource = getLinkedMenuRef(activeId)?.siteKey;
        const targetRef = getLinkedMenuRef(overId);
        const isNewItem = active.data.current?.type === 'new-item' || active.data.current?.type === 'system-page';
        if (!isNewItem && overId !== 'trash-zone' && activeSource !== targetRef?.siteKey) return;

        // 1. Drop into Trash
        if (overId === 'trash-zone') {
            const src = findRef(newMenu, activeId);
            if (src) {
                src.list.splice(src.index, 1);
                const newData = { ...menuData };
                setSurfaceItems(newData, selectedSite, selectedSurface, newMenu as MenuItem[]);
                updateMenuData(newData);
            }
            return;
        }

        // 2. New Item from Toolbox
        if (active.data.current?.type === 'new-item' || active.data.current?.type === 'system-page') {
            const data = active.data.current;
            const existingIds = collectMenuIds(menuData[targetRef?.siteKey || selectedSite]?.[selectedSurface] || []);
            const baseId = `menu-${Date.now()}`;
            let newId = baseId;
            let suffix = 1;
            while (existingIds.has(newId)) newId = `${baseId}-${suffix++}`;

            let newItem: MenuItem;

            if (data.type === 'system-page') {
                newItem = {
                    id: newId,
                    text: data.text,
                    path: data.path,
                    icon: 'faFileLines' // Default icon for system pages
                };
            } else {
                const template = data.template;
                if (template === 'divider' && selectedSurface !== 'menu') return;
                newItem = template === 'folder'
                    ? { id: newId, text: '새 그룹', sub: [], icon: 'faFolder' }
                    : template === 'divider'
                        ? createMenuDivider(newId)
                        : { id: newId, text: '새 링크', path: '/new-link', icon: 'faLink' };
            }

            const dst = findRef(newMenu, overId);
            if (targetRef) newItem.id = linkedMenuId(targetRef.siteKey, newId);
            if (dst && targetRef?.itemId === undefined && targetRef) {
                const group = dst.list[dst.index] as MenuItem;
                group.sub = [...(group.sub || []), newItem];
            } else if (dst) {
                dst.list.splice(dst.index, 0, newItem);
            } else if (overId === 'root-drop-zone') {
                newMenu.push(newItem);
            } else {
                newMenu.push(newItem);
            }

            const newData = { ...menuData };
            setSurfaceItems(newData, selectedSite, selectedSurface, newMenu as MenuItem[]);
            updateMenuData(newData);
            setSelectedIds([newItem.id || newId]);
            if (isMenuDivider(newItem)) setLeftPanelOpen(false);
            return;
        }

        // 3. Reorder (Canvas to Canvas)
        if (activeId !== overId) {
            const src = findRef(newMenu, activeId);
            const dst = findRef(newMenu, overId);

            // Keep linked source roots fixed; prevent moving a parent into its descendants.
            if (isLinkedMenuContainer(overId)) return;
            const moving = src?.list[src.index];
            if (moving && collectDescendantIds(moving).has(overId)) return;

            if (src && dst) {
                if (src.list === dst.list) {
                    // Same list reorder
                    const reordered = arrayMove(src.list, src.index, dst.index);
                    if (src.parent) {
                        src.parent.sub = reordered;
                    } else {
                        newMenu = reordered;
                    }
                } else {
                    // Move to different list (Reparenting)
                    const [movedItem] = src.list.splice(src.index, 1);
                    dst.list.splice(dst.index, 0, movedItem);
                }

                const newData = { ...menuData };
                setSurfaceItems(newData, selectedSite, selectedSurface, newMenu as MenuItem[]);
                updateMenuData(newData);
            }
        }
    };

    if (!menuData) return (
        <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white gap-4">
            {saveStatus === 'error' ? <>
                <p role="alert">{saveError}</p>
                <button type="button" disabled={isReloading} onClick={reloadLatestMenus}>최신 메뉴 불러오기</button>
            </> : <>
                <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                <span className="text-lg font-medium text-gray-300">메뉴 시스템 로딩 중...</span>
            </>}
        </div>
    );

    return (
        <div className="flex flex-col h-screen overflow-hidden bg-gray-900 text-gray-100 font-sans" data-dev-editor={devSite || undefined}>
            {/* --- Top Bar --- */}
            <header className="flex items-center justify-between px-6 py-3 bg-gray-800 border-b border-gray-700 shadow-md z-10">
                <div className="flex items-center gap-4">
                    <div className="bg-gradient-to-br from-blue-600 to-blue-700 p-2.5 rounded-xl shadow-lg shadow-blue-500/20 border border-blue-500/30">
                        <FontAwesomeIcon icon={faCube} className="text-white text-xl" />
                    </div>
                    <div>
                        <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                            통합 메뉴 관리자
                            <span className="text-[10px] font-bold text-blue-300 bg-blue-500/10 px-2 py-0.5 rounded-full border border-blue-500/20 uppercase tracking-wide">Premium</span>
                        </h1>
                        <p className="text-xs text-gray-400 font-medium ml-0.5">드래그 앤 드롭으로 메뉴 구조를 자유롭게 설정하세요</p>
                    </div>
                </div>

                <div className="flex items-center gap-6">
                    <AgentPositionManager />
                    <CompanyNavigationEditor />
                    {/* History Controls */}
                    <div className="flex items-center gap-2 border-l border-r border-gray-700 px-4 mx-2">
                        <button
                            onClick={handleUndo}
                            disabled={history.past.length === 0}
                            className="p-2 text-gray-400 hover:text-white disabled:opacity-30 disabled:hover:text-gray-400 transition-colors"
                            title="실행 취소 (Undo)"
                        >
                            <FontAwesomeIcon icon={faUndo} />
                        </button>
                        <button
                            onClick={handleRedo}
                            disabled={history.future.length === 0}
                            className="p-2 text-gray-400 hover:text-white disabled:opacity-30 disabled:hover:text-gray-400 transition-colors"
                            title="다시 실행 (Redo)"
                        >
                            <FontAwesomeIcon icon={faRedo} />
                        </button>
                        <div className="w-px h-4 bg-gray-700 mx-1"></div>
                        <button
                            onClick={handleResetDefaults}
                            className="p-2 text-red-400 hover:text-red-300 transition-colors"
                            title={devView ? 'DEV 메뉴 기본값 복원' : '초기화 (Reset to Default)'}
                        >
                            <FontAwesomeIcon icon={faRotateRight} />
                        </button>
                    </div>

                    {/* Status Indicator */}
                    <div className="flex items-center gap-2 min-w-[100px] justify-end">
                        {saveStatus === 'saving' && <span className="text-yellow-400 text-sm animate-pulse flex items-center gap-1.5"><FontAwesomeIcon icon={faSave} /> 저장 중...</span>}
                        {saveStatus === 'saved' && <span className="text-green-400 text-sm flex items-center gap-1.5"><FontAwesomeIcon icon={faCheckCircle} /> 저장됨</span>}
                        {saveStatus === 'error' && (
                            <span
                                className="text-red-400 text-sm flex items-center gap-1.5 cursor-help"
                                title={saveError || '저장 오류'}
                            >
                                <FontAwesomeIcon icon={faExclamationTriangle} /> 오류 발생
                            </span>
                        )}
                    </div>
                </div>
            </header>

            {isDevAdminSessionEnabled() && (
                <div className="border-b border-amber-500/30 bg-amber-500/10 px-6 py-2 text-xs font-medium text-amber-200">
                    개발 관리자 모드에서는 메뉴 설정이 현재 브라우저에 저장됩니다. 다른 탭에는 즉시 동기화되며, 다른 브라우저와는 공유되지 않습니다.
                </div>
            )}
            {saveStatus === 'error' && (
                <div role="alert" className="flex items-center justify-between gap-3 bg-red-950 px-6 py-3 text-sm text-red-100">
                    <span>{saveError}<small className="block mt-1">최신 메뉴를 불러오면 저장되지 않은 수정 내용은 사라집니다.</small></span>
                    <button type="button" disabled={isReloading} onClick={async () => { if (await reloadLatestMenus()) setSelectedIds([]); }} className="shrink-0 rounded border border-red-300 px-3 py-2">{isReloading ? '불러오는 중…' : '최신 메뉴 불러오기'}</button>
                </div>
            )}

            {/* New Tabs Header */}
            {registrationPending && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-800 p-4 text-sm text-slate-200">
                <p>기존 좌측 메뉴를 등록하면 모든 직책에서 이름·경로·순서와 삭제 상태를 관리할 수 있습니다. 메뉴를 처음 수정할 때도 함께 등록됩니다.</p>
                <button type="button" disabled={saveStatus === 'saving' || saveStatus === 'error'} onClick={registerMenus}
                    className="rounded-lg bg-blue-600 px-3 py-2 font-bold text-white disabled:opacity-50">기본 메뉴 등록</button>
            </div>}
            {menuData && (
                <MenuManagerHeader
                    menuData={menuData}
                    selectedSite={selectedSite}
                    onSelectSite={handleSelectMenuSite}
                    onUpdateMenuData={updateMenuData}
                    onOpenSiteManager={() => setIsSiteManagerOpen(true)}
                    onOpenRoleManager={() => setIsRoleManagerOpen(true)}
                    compact={devSite}
                />
            )}
            {devSite && <nav className="dev-editor-switch" aria-label="DEV 편집 대상">
                <button type="button" aria-pressed={devView} onClick={() => { setSourceOpen(false); setSelectedSurface('menu'); }}>DEV 메뉴</button>
                <button type="button" aria-pressed={sourceOpen && selectedSurface === 'menu'} onClick={() => { setSourceOpen(true); setSelectedSurface('menu'); }}>원본 메뉴</button>
                <button type="button" aria-pressed={selectedSurface === 'headerActions'} onClick={() => setSelectedSurface('headerActions')}>상단 아이콘</button>
            </nav>}

            {/* Role Manager Modal */}
            <RoleManager
                isOpen={isRoleManagerOpen}
                onClose={() => setIsRoleManagerOpen(false)}
                menuData={menuData}
                onUpdate={(newData) => {
                    updateMenuData(newData);
                    if (!newData[selectedSite]) {
                        setSelectedSite(Object.keys(newData)[0] || 'cheongyeon');
                    }
                }}
            />

            {/* Site Manager Modal */}
            <SiteManager
                isOpen={isSiteManagerOpen}
                onClose={() => setIsSiteManagerOpen(false)}
                menuData={menuData}
                onUpdate={(newData) => {
                    updateMenuData(newData);
                    // If currently selected site was deleted, switch to default
                    if (!newData[selectedSite]) {
                        setSelectedSite(Object.keys(newData)[0] || 'cheongyeon');
                    }
                }}
            />

            <PositionMenuCopyModal
                isOpen={isCopyModalOpen}
                onClose={() => setIsCopyModalOpen(false)}
                menuData={menuData}
                targetSite={selectedSite}
                onCopy={handleCopyFromPosition}
            />

            {/* --- Main Content (3-Col Layout) --- */}
            {devView ? <DevMenuTree key={selectedSite} data={menuData} siteKey={selectedSite}
                onUpdate={updateMenuData} openSource={id => {
                    setSelectedIds(id ? [id] : []);
                    setLeftPanelOpen(!id);
                    setSourceOpen(true);
                }} /> : <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
            >
                <div className="flex flex-1 overflow-hidden" data-dev-source={devSite || undefined}>
                    {/* 1. Toolbox Panel (Left) */}
                    <ToolboxPanel
                        isOpen={leftPanelOpen}
                        toggle={() => setLeftPanelOpen(!leftPanelOpen)}
                        systemPageLabels={menuData.admin?.systemPageLabels}
                        onRenameSystemPage={handleRenameSystemPage}
                        targetMenuName={menuData[editingSourceSite]?.name || editingSourceSite}
                        isSystemPageAdded={isSystemPageAdded}
                        onAddSystemPage={handleAddSystemPage}
                        onAddDivider={selectedSurface === 'menu' ? () => handleAddDivider() : undefined}
                    />

                    {/* 2. Canvas (Center) */}
                    <main className="flex-1 bg-gray-900 overflow-hidden flex flex-col relative w-full h-full">
                        <div className="absolute inset-0 bg-[radial-gradient(#1f2937_1px,transparent_1px)] [background-size:16px_16px] opacity-20 pointer-events-none" />

                        <SortableTreeCanvas
                            colorSource={colorSource}
                            key={`${selectedSite}-${selectedSurface}`}
                            siteId={selectedSite}
                            title={selectedSurface === 'headerActions' ? '상단 아이콘 구조' : '메뉴 구조'}
                            emptyMessage={selectedSurface === 'headerActions' ? '상단 아이콘이 비어있습니다.' : undefined}
                            emptyHint={selectedSurface === 'headerActions' ? '기본 아이콘은 메뉴 설정 초기화로 복구할 수 있습니다.' : undefined}
                            items={getSurfaceItems(menuData, selectedSite, selectedSurface)}
                            onItemsChange={(newItems: MenuItem[]) => {
                                const newData = { ...menuData };
                                setSurfaceItems(newData, selectedSite, selectedSurface, newItems);
                                updateMenuData(newData);
                            }}
                            selectedIds={selectedIds}
                            onSelect={handleNodeSelect}
                            onDelete={handleDeleteItem}
                            onIndent={handleIndent}
                            onOutdent={handleOutdent}
                            onToggleVisibility={id => {
                                const item = findMenuItemInTree(getSurfaceItems(menuData, selectedSite, selectedSurface), id);
                                if (item) handleInspectorUpdate({ ...item, hide: !item.hide });
                            }}
                            headerActions={(
                                <>
                                    {editingSourceSite !== selectedSite && (
                                        <p role="status" className="w-full rounded-lg border border-blue-500/30 bg-blue-500/10 p-3 text-sm text-blue-200">
                                            {menuData[editingSourceSite]?.name} 메뉴 편집 중 · 변경하면 해당 직책 메뉴에도 바로 반영됩니다.
                                        </p>
                                    )}
                                    {!devSite && <div className="flex items-center rounded-lg border border-slate-700 bg-slate-950/50 p-1">
                                        <button
                                            type="button"
                                            onClick={() => setSelectedSurface('menu')}
                                            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${selectedSurface === 'menu' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                                        >
                                            <FontAwesomeIcon icon={faList} />
                                            좌측 메뉴
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedSurface('headerActions')}
                                            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${selectedSurface === 'headerActions' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                                        >
                                            <FontAwesomeIcon icon={faGrip} />
                                            상단 아이콘
                                        </button>
                                    </div>}
                                    {selectedSurface === 'menu' && (
                                        <>
                                            <QuickAddDivider key={`${selectedSite}/${editingSourceSite}`} onAdd={handleAddDivider} />
                                            <button
                                                type="button"
                                                onClick={handleRemoveDuplicateMenuLinks}
                                                disabled={currentMenuDuplicateCount === 0}
                                                className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-200 transition-colors hover:border-amber-400 hover:bg-amber-500/20 hover:text-white disabled:cursor-default disabled:border-slate-700 disabled:bg-slate-800/50 disabled:text-slate-500"
                                                title={currentMenuDuplicateCount > 0 ? '현재 직책의 같은 경로 중복 링크 정리' : '현재 좌측 메뉴에 중복 링크가 없습니다'}
                                            >
                                                <FontAwesomeIcon icon={faBroom} />
                                                {currentMenuDuplicateCount > 0 ? `중복 ${currentMenuDuplicateCount}개 정리` : '중복 없음'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setIsCopyModalOpen(true)}
                                                className="flex items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-600/15 px-3 py-2 text-xs font-bold text-blue-200 transition-colors hover:border-blue-400 hover:bg-blue-600/25 hover:text-white"
                                                title="전체메뉴에서 메뉴를 선택해 여러 직책에 안전하게 추가"
                                            >
                                                <FontAwesomeIcon icon={faCopy} />
                                                여러 직책에 메뉴 추가
                                            </button>
                                        </>
                                    )}
                                </>
                            )}
                        />
                    </main>

                    {/* 3. Inspector Panel (Right) */}
                    <InspectorPanel
                        colorSource={colorSource}
                        isOpen={selectedItems.length > 0}
                        toggle={() => setSelectedIds([])}
                        selectedItems={selectedItems}
                        onUpdate={handleInspectorUpdate}
                        onBatchUpdate={handleBatchUpdate}
                    />
                </div>

                {/* Drag Overlay for smooth visuals */}
                <DragOverlay>
                    {activeDragId && (activeDragId === 'new-divider' || isMenuDivider(findMenuItemInTree(getSurfaceItems(menuData, selectedSite, selectedSurface), activeDragId) || { text: '' })) ? (
                        <div className="flex items-center gap-3 rounded-lg border border-slate-500 bg-slate-900/95 px-5 py-4 text-xs text-slate-300 shadow-xl">
                            <span className="flex-1 border-t border-slate-500" /><span>구분선</span><span className="flex-1 border-t border-slate-500" />
                        </div>
                    ) : activeDragId ? (
                        <div className="bg-blue-600 text-white p-3 rounded-lg shadow-2xl skew-y-2 opacity-90 backdrop-blur-sm border border-blue-400/50 font-bold z-50">
                            <FontAwesomeIcon icon={faCube} className="mr-2" />
                            아이템 이동 중...
                        </div>
                    ) : null}
                </DragOverlay>
            </DndContext>}
        </div >
    );
};

const CanonicalMenuManagerRedirect: React.FC = () => {
    useEffect(() => {
        const configuredOrigin = String(process.env.REACT_APP_CANONICAL_APP_ORIGIN || '').trim();
        const projectId = String(process.env.REACT_APP_FIREBASE_PROJECT_ID || '').trim();
        const canonicalOrigin = configuredOrigin || (projectId ? `https://${projectId}.web.app` : '');

        if (!canonicalOrigin) return;
        window.location.replace(`${canonicalOrigin.replace(/\/+$/, '')}/admin/menu-manager`);
    }, []);

    return (
        <main className="flex min-h-[60vh] items-center justify-center bg-slate-950 px-6 text-center text-slate-200">
            <div>
                <FontAwesomeIcon icon={faRotateRight} className="mb-4 animate-spin text-2xl text-blue-400" />
                <p className="font-semibold">CEO·DEV 운영 통합메뉴로 이동 중입니다.</p>
                <p className="mt-2 text-sm text-slate-400">메뉴 설정은 운영 통합메뉴 한 곳에서만 관리합니다.</p>
            </div>
        </main>
    );
};

const AdvancedMenuManager: React.FC = () => {
    if (isDevAdminSessionEnabled()) {
        return <CanonicalMenuManagerRedirect />;
    }

    return <AdvancedMenuManagerEditor />;
};

export default AdvancedMenuManager;
