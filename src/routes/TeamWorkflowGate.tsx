import React, { createContext, useContext, useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';
import { TEAM_HISTORY_LABEL, TEAM_HISTORY_PATH } from '../constants/teamWorkflowActions';
import { invalidateTeamScopedCache } from '../services/teamScopedReadService';
import { hasActiveOfficeRole, isRestrictedTeamLeader, teamWorkflowDestination } from '../utils/teamWorkflowPolicy';
import type { UserData } from '../services/userService';

const RestrictedTeamContext = createContext(false);
const ActiveOfficeContext = createContext(false);
export const useRestrictedTeamWorkflow = () => useContext(RestrictedTeamContext);
export const useActiveOfficeRole = () => useContext(ActiveOfficeContext);
export default function TeamWorkflowGate({ profile, children }: { profile: UserData | null; children: React.ReactNode }) {
    const location = useLocation();
    const [workers, setWorkers] = useState<Record<string, any>>({});
    const [positions, setPositions] = useState<Array<{id: string; name: string}>>([]);
    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);
    const linked = JSON.stringify(profile?.linkedWorkerIds || []);
    useEffect(() => {
        let alive = true;
        setReady(false); setWorkers({}); setFailed(false);
        if (!profile?.uid) { setReady(true); return; }
        const stops: Array<() => void> = [];
        const ids: string[] = JSON.parse(linked);
        const waiting = new Set(['menu', ...ids]);
        const complete = (id: string) => { waiting.delete(id); if (alive && !waiting.size) setReady(true); };
        stops.push(onSnapshot(doc(db, 'settings', 'menus_v12'), snapshot => {
            if (!alive) return;
            setPositions(snapshot.data()?.admin?.positionConfig || []); complete('menu');
        }, () => { if (alive) setFailed(true); complete('menu'); }));
        if (process.env.NODE_ENV === 'development' && process.env.REACT_APP_AGENT_LAB === 'true' &&
            process.env.REACT_APP_USE_EMULATORS === 'true' && profile.uid === 'cy-agent-demo-dev' &&
            window.location.pathname === '/reports/ai-workspace' && ['localhost', '127.0.0.1'].includes(window.location.hostname)) {
            const uid = profile.uid;
            const timer = window.setTimeout(() => {
                if (!alive || !waiting.has('menu')) return;
                void import('../features/ai-workspace/labMenu').then(lab => lab.readLabMenu(uid)).then(rows => {
                    if (!alive || !waiting.has('menu') || !rows) return;
                    setPositions(rows);
                    complete('menu');
                }).catch(() => { /* The original subscription still determines access. */ });
            }, 1500);
            stops.push(() => window.clearTimeout(timer));
        }
        ids.forEach(id => {
            if (!id || id.includes('/')) { complete(id); return; }
            stops.push(onSnapshot(doc(db, 'workers', id), snapshot => {
                if (!alive) return;
                const worker = snapshot.data();
                invalidateTeamScopedCache({ catalogChanged: false });
                setWorkers(previous => ({ ...previous, [id]: worker ? { role: worker.role, teamId: worker.teamId, status: worker.status, isActive: worker.isActive } : null })); complete(id);
            }, () => { if (alive) { setFailed(true); setWorkers(previous => ({ ...previous, [id]: null })); } complete(id); }));
        });
        return () => { alive = false; stops.forEach(stop => stop()); };
    }, [profile?.uid, linked]);
    const workerRows = Object.values(workers).filter(Boolean);
    const restricted = isRestrictedTeamLeader(profile, positions, workerRows);
    const accessProfile = profile as (UserData & { systemRole?: string; roles?: string[] }) | null;
    const assignedRoles = [profile?.role, profile?.position, profile?.accountType, accessProfile?.systemRole,
        ...(accessProfile?.roles || []), ...(profile?.additionalPositions || [])];
    // A menu save also updates this snapshot. Only role mappings used by this account affect its access.
    const mappedRoles = assignedRoles.map(role => positions.find(p => role === p.id || role === `pos_${p.id}`)?.name);
    const revision = JSON.stringify([profile?.status, assignedRoles, mappedRoles, linked, workers, restricted]);
    useEffect(() => { invalidateTeamScopedCache({ catalogChanged: false }); }, [revision]);
    if (failed) return <p role="alert">현재 업무 권한을 확인하지 못했습니다. 연결을 확인한 뒤 새로고침해 주세요.</p>;
    if (!ready) return <p role="status">현재 업무 권한을 확인하는 중입니다.</p>;
    const destination = restricted && teamWorkflowDestination(location.pathname);
    const legacyWorkSection = restricted && location.pathname.replace(/\/+$/, '') === '/manpower/team-worker-detail'
        && new URLSearchParams(location.search).get('section') === 'work';
    if (destination === 'work' || legacyWorkSection) return <Navigate to="/manpower/team-worker-history" replace />;
    if (destination === 'blocked') return <div className="p-6"><h1 className="text-xl font-bold">팀장 조회 메뉴를 이용해 주세요</h1><p className="my-3">일보 입력·수정과 전체 인원 관리는 사무실에서 처리합니다.</p><nav aria-label="팀장 조회 메뉴" className="flex flex-wrap gap-3"><Link className="inline-flex min-h-11 items-center rounded-lg border px-4 py-2" to="/dashboard">대시보드로</Link><Link className="inline-flex min-h-11 items-center rounded-lg border px-4 py-2" to={TEAM_HISTORY_PATH}>{TEAM_HISTORY_LABEL}</Link><Link className="inline-flex min-h-11 items-center rounded-lg border px-4 py-2" to="/manpower/site-responsible-detail">현장정보 보기</Link></nav></div>;
    return <RestrictedTeamContext.Provider value={restricted}>
        <ActiveOfficeContext.Provider value={hasActiveOfficeRole(profile, positions)} key={revision}>
            {children}
        </ActiveOfficeContext.Provider>
    </RestrictedTeamContext.Provider>;
}
