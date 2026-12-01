import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';

export interface ColumnDefinition {
    key: string;
    label: string;
}

export const useColumnSettings = (
    storageKeyId: string,
    allColumns: readonly ColumnDefinition[]
) => {
    const { currentUser } = useAuth();
    const storageScope = currentUser ? `${storageKeyId}_${currentUser.uid}` : '';
    const [loadedStorageScope, setLoadedStorageScope] = useState('');
    const [visibleColumns, setVisibleColumns] = useState<string[]>(allColumns.map(c => c.key));
    const [columnOrder, setColumnOrder] = useState<string[]>(allColumns.map(c => c.key));
    const [showColumnSettings, setShowColumnSettings] = useState(false);

    // Load settings on mount or user change
    useEffect(() => {
        if (storageScope) {
            const visibleKey = `column_settings_${storageScope}`;
            const orderKey = `column_order_${storageScope}`;

            let savedVisible: string | null = null;
            let savedOrder: string | null = null;
            try {
                savedVisible = localStorage.getItem(visibleKey);
                savedOrder = localStorage.getItem(orderKey);
            } catch {
                // The table can still be configured for this visit.
            }
            const allKeys = allColumns.map(c => c.key);

            let previousOrderKeys: string[] | null = null;
            if (savedOrder) {
                try {
                    const order = JSON.parse(savedOrder);
                    previousOrderKeys = [...new Set(order as string[])].filter((k) => allKeys.includes(k));
                } catch (e) {
                    console.error("Failed to parse column order", e);
                    previousOrderKeys = null;
                }
            }

            if (savedVisible) {
                try {
                    const visible = JSON.parse(savedVisible);
                    const validVisible = [...new Set(visible as string[])].filter((k) => allKeys.includes(k));

                    if (previousOrderKeys) {
                        const newKeys = allKeys.filter((k) => !previousOrderKeys!.includes(k));
                        newKeys.forEach((k) => {
                            if (!validVisible.includes(k)) validVisible.push(k);
                        });
                    }

                    setVisibleColumns(validVisible);
                } catch (e) {
                    console.error("Failed to parse column settings", e);
                    setVisibleColumns(allColumns.map(c => c.key));
                }
            } else {
                setVisibleColumns(allColumns.map(c => c.key));
            }

            if (savedOrder) {
                try {
                    const order = JSON.parse(savedOrder);

                    // Deduplicate and filter valid keys only
                    const validOrder = [...new Set(order as string[])].filter((k) => allKeys.includes(k));

                    // Append missing keys
                    allKeys.forEach(k => {
                        if (!validOrder.includes(k)) validOrder.push(k as string);
                    });

                    setColumnOrder(validOrder as string[]);
                } catch (e) {
                    console.error("Failed to parse column order", e);
                    setColumnOrder(allColumns.map(c => c.key));
                }
            } else {
                setColumnOrder(allColumns.map(c => c.key));
            }
        }
        setLoadedStorageScope(storageScope);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [storageScope]);

    // Save visible columns on change
    useEffect(() => {
        if (storageScope && loadedStorageScope === storageScope) {
            try {
                localStorage.setItem(`column_settings_${storageScope}`, JSON.stringify(visibleColumns));
            } catch {
                // Keep session settings when storage is unavailable.
            }
        }
    }, [visibleColumns, loadedStorageScope, storageScope]);

    // Save column order on change
    useEffect(() => {
        if (storageScope && loadedStorageScope === storageScope) {
            try {
                localStorage.setItem(`column_order_${storageScope}`, JSON.stringify(columnOrder));
            } catch {
                // Keep session settings when storage is unavailable.
            }
        }
    }, [columnOrder, loadedStorageScope, storageScope]);

    const toggleColumn = (key: string) => {
        setVisibleColumns(prev =>
            prev.includes(key)
                ? prev.filter(k => k !== key)
                : [...prev, key]
        );
    };

    // 열 순서 변경 (from -> to 인덱스)
    const moveColumn = useCallback((fromIndex: number, toIndex: number) => {
        setColumnOrder(prev => {
            const newOrder = [...prev];
            const [removed] = newOrder.splice(fromIndex, 1);
            newOrder.splice(toIndex, 0, removed);
            return newOrder;
        });
    }, []);

    // 전체 순서 재설정
    const reorderColumns = useCallback((newOrder: string[]) => {
        setColumnOrder(newOrder);
    }, []);

    const resetColumns = () => {
        setVisibleColumns(allColumns.map(c => c.key));
        setColumnOrder(allColumns.map(c => c.key));
    };

    // 순서대로 정렬된 열 반환 (표시될 열만)
    const getOrderedColumns = useCallback(() => {
        return columnOrder.filter(key => visibleColumns.includes(key));
    }, [columnOrder, visibleColumns]);

    return {
        visibleColumns,
        setVisibleColumns,
        columnOrder,
        setColumnOrder,
        toggleColumn,
        moveColumn,
        reorderColumns,
        getOrderedColumns,
        showColumnSettings,
        setShowColumnSettings,
        resetColumns
    };
};
