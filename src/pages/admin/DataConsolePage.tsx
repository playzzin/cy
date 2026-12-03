import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { AllCommunityModule, ColDef, ModuleRegistry } from 'ag-grid-community';
import 'ag-grid-community/styles/ag-theme-quartz.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faBuilding, faDatabase, faFileInvoice, faHardHat, faLayerGroup, faRefresh, faSearch, faSpinner, faTable, faUsers } from '@fortawesome/free-solid-svg-icons';
import { getDataConsolePage, type DataConsoleCollection, type DataConsoleRow } from '../../services/dataConsoleService';

ModuleRegistry.registerModules([AllCommunityModule]);

type CollectionConfig = { id: DataConsoleCollection; name: string; description: string; icon: IconDefinition };
type LoadedCollection = { id: DataConsoleCollection; rows: DataConsoleRow[]; total: number; nextCursor: string | null };
const EMPTY_ROWS: DataConsoleRow[] = [];

const GROUPS: Array<{ groupName: string; collections: CollectionConfig[] }> = [
  { groupName: 'Core data', collections: [
    { id: 'workers', name: 'Workers', description: 'Worker master data', icon: faHardHat },
    { id: 'teams', name: 'Teams', description: 'Team master data', icon: faUsers },
    { id: 'sites', name: 'Sites', description: 'Site master data', icon: faBuilding },
    { id: 'companies', name: 'Companies', description: 'Company master data', icon: faBuilding },
  ] },
  { groupName: 'Work data', collections: [
    { id: 'daily_reports', name: 'Daily reports', description: 'Daily work reports', icon: faFileInvoice },
    { id: 'daily_report_workers', name: 'Report rows', description: 'Daily report worker rows', icon: faTable },
  ] },
];

const toCellValue = (value: unknown): string | number | boolean => {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  try { return JSON.stringify(value); } catch { return String(value); }
};

const isRecent = (value: unknown): boolean => {
  if (!value) return false;
  const parsed = new Date(String(value));
  return !Number.isNaN(parsed.getTime()) && Date.now() - parsed.getTime() <= 86400000;
};

const DataConsolePage: React.FC = () => {
  const [selectedCollectionId, setSelectedCollectionId] = useState<DataConsoleCollection>('workers');
  const [result, setResult] = useState<LoadedCollection | null>(null);
  const [loadError, setLoadError] = useState<{ id: DataConsoleCollection; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState('');
  const requestGeneration = useRef(0);
  const requestPending = useRef(false);

  const currentCollection = useMemo(() => GROUPS.flatMap((group) => group.collections).find((item) => item.id === selectedCollectionId) ?? GROUPS[0].collections[0], [selectedCollectionId]);
  const currentResult = result?.id === selectedCollectionId ? result : null;
  const errorMessage = loadError?.id === selectedCollectionId ? loadError.message : '';
  const rowData = currentResult?.rows ?? EMPTY_ROWS;

  const columnDefs = useMemo<ColDef<DataConsoleRow>[]>(() => {
    const keys = new Set<string>();
    rowData.slice(0, 50).forEach((doc) => Object.keys(doc).forEach((key) => keys.add(key)));
    const ordered = ['id', ...Array.from(keys).filter((key) => key !== 'id').sort((a, b) => a.localeCompare(b))];
    return ordered.map((key) => ({
      field: key,
      headerName: key,
      sortable: true,
      filter: true,
      resizable: true,
      minWidth: key === 'id' ? 220 : 140,
      valueGetter: params => toCellValue(params.data?.[key]),
      tooltipValueGetter: params => toCellValue(params.data?.[key]),
    }));
  }, [rowData]);

  const fetchData = useCallback(async (previous?: LoadedCollection) => {
    if (previous && (!previous.nextCursor || requestPending.current)) return;
    const generation = ++requestGeneration.current;
    requestPending.current = true;
    setLoading(true);
    setLoadError(null);
    try {
      const page = await getDataConsolePage(selectedCollectionId, previous?.nextCursor ?? undefined);
      if (requestGeneration.current !== generation) return;
      setResult({
        id: selectedCollectionId,
        rows: previous ? [...previous.rows, ...page.rows] : page.rows,
        total: page.total ?? previous?.total ?? page.rows.length,
        nextCursor: page.nextCursor,
      });
    } catch (error) {
      if (requestGeneration.current !== generation) return;
      console.error('[DataConsolePage] load failed', error);
      setLoadError({ id: selectedCollectionId, message: 'Failed to load Firestore data. Please retry.' });
    } finally {
      if (requestGeneration.current === generation) {
        requestPending.current = false;
        setLoading(false);
      }
    }
  }, [selectedCollectionId]);

  useEffect(() => {
    void fetchData();
    return () => { requestGeneration.current++; requestPending.current = false; };
  }, [fetchData]);

  const stats = useMemo(() => ({
    activeDocs: rowData.filter((row) => row?.isActive !== false && row?.status !== 'inactive' && row?.status !== 'completed').length,
    recentDocs: rowData.filter((row) => isRecent(row?.updatedAt ?? row?.createdAt)).length,
  }), [rowData]);

  return (
    <div className="min-h-screen bg-[#0f172a] text-white">
      <div className="mx-auto flex flex-col lg:flex-row max-w-[1800px]">
        <aside className="w-full lg:w-[280px] shrink-0 border-r border-white/10 bg-slate-950/60 p-6">
          <div className="mb-8">
            <div className="mb-3 flex items-center gap-3 text-xl font-black"><FontAwesomeIcon icon={faDatabase} className="text-indigo-400" /><span>Data console</span></div>
            <p className="text-sm text-slate-400">Firestore read-only viewer.</p>
          </div>
          <div className="space-y-6">
            {GROUPS.map((group) => (
              <div key={group.groupName}>
                <div className="mb-3 text-xs font-bold uppercase tracking-[0.24em] text-slate-500">{group.groupName}</div>
                <div className="space-y-2">
                  {group.collections.map((collection) => {
                    const selected = collection.id === selectedCollectionId;
                    return (
                      <button key={collection.id} type="button" onClick={() => setSelectedCollectionId(collection.id)} className={`w-full rounded-2xl border px-4 py-3 text-left transition ${selected ? 'border-indigo-500/50 bg-indigo-500/10 shadow-lg shadow-indigo-900/20' : 'border-white/10 bg-white/5 hover:border-white/20 hover:bg-white/10'}`}>
                        <div className="mb-1 flex items-center gap-3 text-sm font-semibold text-white"><FontAwesomeIcon icon={collection.icon} className={selected ? 'text-indigo-300' : 'text-slate-400'} /><span>{collection.name}</span></div>
                        <p className="text-xs text-slate-400">{collection.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        <main className="min-w-0 flex-1 p-4 sm:p-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-3 flex items-center gap-3"><h1 className="text-3xl font-black">{currentCollection.name}</h1><span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-mono text-emerald-200">Read-only</span></div>
              <p className="max-w-2xl text-sm text-slate-400">{currentCollection.description}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/5 px-5 py-3 text-center"><div className="mb-1 text-[10px] font-bold uppercase tracking-[0.24em] text-slate-400">Total documents</div><div className="text-2xl font-black">{currentResult?.total.toLocaleString() ?? '—'}</div></div>
              <div className="rounded-2xl border border-indigo-500/20 bg-indigo-500/10 px-5 py-3 text-center"><div className="mb-1 text-[10px] font-bold uppercase tracking-[0.24em] text-indigo-200">Active in loaded rows</div><div className="text-2xl font-black text-indigo-300">{stats.activeDocs.toLocaleString()}</div></div>
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-5 py-3 text-center"><div className="mb-1 text-[10px] font-bold uppercase tracking-[0.24em] text-emerald-200">Recent in loaded rows</div><div className="text-2xl font-black text-emerald-300">{stats.recentDocs.toLocaleString()}</div></div>
            </div>
          </div>

          <div className="mb-6 flex flex-wrap items-center gap-3">
            <div className="relative max-w-md flex-1 min-w-[280px]"><FontAwesomeIcon icon={faSearch} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" /><input type="text" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search loaded rows" aria-label="Search loaded rows" className="w-full rounded-xl border border-white/10 bg-white/5 py-3 pl-11 pr-4 text-sm text-white placeholder-slate-400 outline-none transition focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20" /></div>
            <button type="button" onClick={() => void fetchData()} disabled={loading} className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50" aria-label="Refresh" title="Refresh"><FontAwesomeIcon icon={faRefresh} spin={loading} /></button>
            <div className="flex h-11 items-center rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 text-sm font-semibold text-indigo-200"><FontAwesomeIcon icon={faLayerGroup} className="mr-2" />Firestore</div>
          </div>

          {errorMessage && <p className="mb-4 rounded-xl bg-red-950/60 p-3 text-sm text-red-200" role="alert">{errorMessage}</p>}

          <div className="rounded-3xl border border-white/10 bg-slate-900/60 shadow-2xl backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-4 text-sm text-slate-400">
              <span>Current collection: <span className="font-mono text-slate-200">{selectedCollectionId}</span></span>
              {currentResult && <span role="status">{rowData.length.toLocaleString()} of {currentResult.total.toLocaleString()} loaded</span>}
            </div>
            <div className="relative h-[720px] p-6">
              {loading && <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-slate-900/75 backdrop-blur-sm"><FontAwesomeIcon icon={faSpinner} spin className="text-4xl text-indigo-400" /><div className="text-sm font-semibold text-slate-300">Loading Firestore data...</div></div>}
              <div className="ag-theme-quartz-dark h-full w-full" style={{ '--ag-background-color': 'transparent', '--ag-header-background-color': 'rgba(255, 255, 255, 0.03)', '--ag-row-hover-color': 'rgba(99, 102, 241, 0.16)', '--ag-header-foreground-color': '#94a3b8', '--ag-foreground-color': '#f1f5f9', '--ag-border-color': 'rgba(255, 255, 255, 0.05)', '--ag-row-border-color': 'rgba(255, 255, 255, 0.03)' } as React.CSSProperties}>
                <AgGridReact rowData={rowData} columnDefs={columnDefs} quickFilterText={searchText} getRowId={params => params.data.id} defaultColDef={{ sortable: true, filter: true, resizable: true, floatingFilter: true, flex: 1, minWidth: 140 }} pagination={true} paginationPageSize={20} paginationPageSizeSelector={[20, 50, 100]} animateRows={true} rowSelection="multiple" suppressRowClickSelection={true} />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-6 py-4 text-xs text-slate-400">
              {currentResult?.nextCursor && <button type="button" disabled={loading} onClick={() => void fetchData(currentResult)} className="rounded-lg border border-indigo-400/40 px-4 py-2 text-sm font-semibold text-indigo-200 disabled:opacity-50">Load more</button>}
              <span>{errorMessage ? 'Load failed' : loading ? 'Loading' : 'Firestore read-only'}</span>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

export default DataConsolePage;
