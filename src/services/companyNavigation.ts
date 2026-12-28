import { useEffect, useState } from 'react';
import { availableCompanyPages, publicCompanyPages, type CompanyPage } from '../constants/publicCompanyPages';

const objectPath = 'public/company/navigation-v1.csv';
const changed = 'cy-company-navigation-changed';

// Publish only the ordered, allowlisted routes. There is no ERP menu or user data in this file.
export function parseCompanyNavigation(value: string): CompanyPage[] {
    const rows = value.trim().split(/\r?\n/).map(line => line.trim());
    const pages = rows.map(path => availableCompanyPages.find(page => page.path === path));
    if (rows[0] !== '/' || pages.some(page => !page) || new Set(rows).size !== rows.length) {
        throw new Error('등록할 수 없는 회사소개 메뉴입니다.');
    }
    return pages as CompanyPage[];
}

export const serializeNavigation = (pages: readonly CompanyPage[]) => pages.map(page => page.path).join('\n') + '\n';

export async function readCompanyNavigation(signal?: AbortSignal, useInitialOnError = false): Promise<CompanyPage[]> {
    const bucket = process.env.REACT_APP_FIREBASE_STORAGE_BUCKET;
    const options = { cache: 'no-cache', credentials: 'omit', signal } as const;
    // The deployed registration is used until an administrator first publishes the menu.
    if (bucket) {
        try {
            const remote = await fetch(`https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(objectPath)}?alt=media`, options);
            if (remote.ok) return parseCompanyNavigation(await remote.text());
            if (remote.status !== 404) throw new Error('등록된 회사소개 메뉴를 확인할 수 없습니다.');
        } catch (error) {
            // Never let an editor overwrite a previously published menu after a failed read.
            if (signal?.aborted || !useInitialOnError) throw error;
        }
    }
    const response = await fetch('/company/navigation-v1.csv', options);
    if (!response.ok) throw new Error('회사소개 메뉴를 불러오지 못했습니다.');
    return parseCompanyNavigation(await response.text());
}

export async function publishCompanyNavigation(pages: CompanyPage[], previous: string) {
    const csv = serializeNavigation(pages);
    parseCompanyNavigation(csv);
    const [{ storage }, { ref, uploadString }] = await Promise.all([import('../config/firebase'), import('firebase/storage')]);
    if (serializeNavigation(await readCompanyNavigation()) !== previous) {
        throw new Error('다른 관리자가 메뉴를 변경했습니다. 닫고 다시 열어 확인하세요.');
    }
    await uploadString(ref(storage, objectPath), csv, 'raw', { contentType: 'text/csv', cacheControl: 'no-cache' });
    window.dispatchEvent(new Event(changed));
}

export function useCompanyNavigation(enabled = true) {
    const [pages, setPages] = useState<readonly CompanyPage[]>(publicCompanyPages);
    useEffect(() => {
        if (!enabled || typeof fetch !== 'function') return;
        let request: AbortController;
        let loaded = false;
        const refresh = () => {
            request?.abort();
            const controller = new AbortController();
            request = controller;
            readCompanyNavigation(controller.signal, !loaded).then(items => {
                if (controller.signal.aborted) return;
                loaded = true;
                setPages(items);
            }).catch(() => { /* Retain the last usable menu during a network interruption. */ });
        };
        refresh();
        window.addEventListener('focus', refresh);
        window.addEventListener(changed, refresh);
        return () => {
            request.abort();
            window.removeEventListener('focus', refresh);
            window.removeEventListener(changed, refresh);
        };
    }, [enabled]);
    return pages;
}
