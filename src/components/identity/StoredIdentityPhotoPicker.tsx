import React, { useState } from 'react';
import { Database, FolderOpen, Loader2, X } from 'lucide-react';
import { manpowerService, type Worker } from '../../services/manpowerService';
import { storageService } from '../../services/storageService';
import { sanitizeIdentityBundleFileName } from '../../utils/identityBundleUtils';

const IMAGE_MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
type StoredPhoto = { id: string; name: string; path: string; extension: string; mimeType: string };

const storedPhoto = (worker: Worker): StoredPhoto[] => {
  const { id, name } = worker;
  const path = String(worker.fileNameSaved || '').trim();
  const extension = path.split('.').pop()?.toLowerCase() || '';
  if (!id || !/^id_cards\/(?:[^/]+\/)*[^/]+$/.test(path) || /(?:^|\/)\.{1,2}(?:\/|$)|[\\?#:]/.test(path)
    || !Object.prototype.hasOwnProperty.call(IMAGE_MIME, extension)) return [];
  return [{ id, name, path, extension, mimeType: IMAGE_MIME[extension] }];
};

export default function StoredIdentityPhotoPicker({ disabled, onFile, onLoadingChange }: {
  disabled: boolean;
  onFile: (file: File) => void;
  onLoadingChange: (loading: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [workers, setWorkers] = useState<StoredPhoto[] | null>(null);
  const [query, setQuery] = useState('');
  const [listing, setListing] = useState(false);
  const [pickingId, setPickingId] = useState('');
  const [error, setError] = useState('');
  const view = workers?.filter(worker => worker.name.normalize('NFKC').toLowerCase().includes(query.trim().normalize('NFKC').toLowerCase())) || [];

  const loadList = async () => {
    setOpen(true);
    if (workers || listing) return;
    setListing(true);
    setError('');
    try {
      const rows = await manpowerService.getWorkers();
      setWorkers(rows.flatMap(storedPhoto).sort((a, b) => a.name.localeCompare(b.name, 'ko')));
    } catch {
      setError('저장된 사진 목록을 불러오지 못했습니다.');
    } finally {
      setListing(false);
    }
  };

  const pick = async (photo: StoredPhoto) => {
    if (pickingId || disabled) return;
    setPickingId(photo.id);
    setError('');
    onLoadingChange(true);
    try {
      const blob = await storageService.getAuthorizedObjectBlob(photo.path, 20 * 1024 * 1024);
      const stamp = Array.from(photo.path).reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619), 2166136261) >>> 0;
      onFile(new File([blob], `${sanitizeIdentityBundleFileName(photo.name)}_저장신분증.${photo.extension}`, { type: photo.mimeType, lastModified: stamp }));
      setOpen(false);
      setQuery('');
    } catch {
      setError('선택한 사진을 불러오지 못했습니다. 조회 권한과 연결 상태를 확인해 주세요.');
    } finally {
      setPickingId('');
      onLoadingChange(false);
    }
  };

  return <div className="identity-stored-photos">
    <button className="identity-secondary-button" type="button" disabled={disabled} aria-expanded={open} aria-controls="identity-stored-photo-list"
      onClick={() => { if (open) setOpen(false); else void loadList(); }}><FolderOpen size={17} /> 저장된 신분증 불러오기</button>
    {open && <section id="identity-stored-photo-list" className="identity-stored-photos__panel" aria-label="저장된 신분증 목록">
      <label><span>작업자 이름</span><input type="search" value={query} disabled={Boolean(pickingId)} placeholder="이름으로 찾기" onChange={(event) => setQuery(event.target.value)} /></label>
      {listing && <p role="status">사진 목록을 불러오는 중입니다.</p>}
      {error && <p role="alert">{error} {!workers && <button type="button" disabled={disabled} onClick={() => { void loadList(); }}>다시 조회</button>}</p>}
      {workers && (view.length ? <ul>{view.slice(0, 15).map(photo => <li key={photo.id}>
        <button type="button" disabled={disabled || Boolean(pickingId)} onClick={() => { void pick(photo); }}>
          <span>{photo.name}</span>{pickingId === photo.id ? <Loader2 size={15} className="identity-spin" /> : <Database size={15} />} 불러오기
        </button>
      </li>)}</ul> : <p>해당 작업자의 저장 사진이 없습니다.</p>)}
      {view.length > 15 && <p>이름으로 검색하면 나머지 작업자를 찾을 수 있습니다.</p>}
      <button className="identity-secondary-button" type="button" disabled={Boolean(pickingId)} onClick={() => setOpen(false)}><X size={14} /> 목록 닫기</button>
    </section>}
  </div>;
}
