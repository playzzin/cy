import React, { useEffect, useMemo, useState } from 'react';
import { isStaging } from '../../config/deploymentEnvironment';
import OrganizationView from './OrganizationView';
import type { PublicOrganizationData } from './publicOrganizationData';

export async function readOrganization(signal: AbortSignal): Promise<PublicOrganizationData> {
    if (isStaging) return (await import('./organizationPreview')).organizationPreview();
    const bucket = process.env.REACT_APP_FIREBASE_STORAGE_BUCKET;
    const file = encodeURIComponent('public/company/organization-v1.json');
    const response = await fetch(`https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${file}?alt=media`, {
        signal, credentials: 'omit', cache: 'no-cache',
    });
    if (!response.ok) throw new Error('Organization unavailable');
    const snapshot: PublicOrganizationData = await response.json();
    if (snapshot.version !== 1 || !Number.isFinite(Date.parse(snapshot.asOf)) || !snapshot.groups?.length ||
        !snapshot.groups.every(group => group.published?.areas?.[''] && group.published.output &&
            Array.isArray(group.teams) && Array.isArray(group.unassigned))) {
        throw new Error('Invalid organization');
    }
    return snapshot;
}

export default function PublicOrganization() {
    const [snapshot, setSnapshot] = useState<PublicOrganizationData>();
    const [revision, setRevision] = useState(0);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        setLoading(true);
        setFailed(false);
        void readOrganization(signal)
            .then(next => { if (!signal.aborted) setSnapshot(next); })
            .catch(() => { if (!signal.aborted) setFailed(true); })
            .finally(() => { if (!signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [revision]);
    useEffect(()=>{
        const refresh=window.setInterval(()=>{ if(!document.hidden) setRevision(value=>value+1); },300000);
        return ()=>window.clearInterval(refresh);
    },[]);
    const data = useMemo(() => snapshot ? { groups: snapshot.groups, sites: [] } : null, [snapshot]);
    const error = snapshot ? '네트워크를 갱신하지 못해 이전 자료를 표시합니다.' : '연결 상태를 확인한 뒤 다시 시도해 주세요.';
    return <OrganizationView published data={data} loading={loading} error={failed ? error : ''} siteError=""
        updatedAt={snapshot ? new Date(snapshot.asOf) : null} refresh={() => setRevision(value => value + 1)} />;
}
