import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { isAdminAccessRole, uniqueAccessRoles } from '../../../utils/accessRoles';
import type { OrganizationCompany, OrganizationTeam } from '../organizationModel';
import { organizationTeamColor } from '../OrganizationOverviewDiagram';
import { defaultStyle, identityPath, savedCharacter, type LeaderStyle } from './leaderStyle';
import type { LeaderCharacter } from '../../../types/zod/teamSchema';

export type LeaderEntry = { team: OrganizationTeam; style: LeaderStyle; color: string; preview: boolean; saved?: LeaderCharacter };
export type Gallery = ReturnType<typeof useLeaderGallery>;
type Result = LeaderStyle | string;
type Batch = { company?: OrganizationCompany; owner?: User; results: Map<string, Result>; busy: boolean; saving?: boolean; message: string };
const empty: Batch = { results: new Map(), busy: false, message: '' };
type Overrides = { company?: OrganizationCompany; values: Map<string, LeaderCharacter | undefined> };

async function isAdmin(user: User) {
    const { claims } = await user.getIdTokenResult();
    return uniqueAccessRoles([claims.role, claims.roles, claims.systemRole, claims.position, claims.additionalPositions]).some(isAdminAccessRole)
        || (Array.isArray(claims.erpRoleGroups) && claims.erpRoleGroups.includes('admin'));
}

export function useLeaderGallery(company?: OrganizationCompany) {
    const [owner, setOwner] = useState<User>();
    const [batch, setBatch] = useState<Batch>(empty);
    const [savedChanges, setSavedChanges] = useState<Overrides>();
    const job = useRef<AbortController>();
    const leaders = useMemo(() => company?.teams.filter(team => team.leader) || [], [company]);
    const defaults = useMemo(() => new Map(leaders.map(team => [team.id, defaultStyle(team.id)])), [leaders]);
    const saved = useMemo(() => {
        const records = new Map(leaders.map(team => [team.id, savedCharacter(team)]));
        if (savedChanges && savedChanges.company === company) savedChanges.values.forEach((record, id) => records.set(id, record));
        return records;
    }, [leaders, company, savedChanges]);
    const candidates = useMemo(() => leaders.filter(team => team.source.companyId === company?.id
        && (identityPath(team) || saved.get(team.id))), [leaders, company, saved]);
    const current = owner && owner === batch.owner && batch.company === company ? batch : empty;
    const entries = useMemo(() => leaders.map(team => {
        const result = current.results.get(team.id);
        const preview = typeof result === 'object';
        const record = saved.get(team.id);
        return { team, style: preview ? result : record?.style ?? defaults.get(team.id)!, preview, saved: record, color: organizationTeamColor(team) };
    }), [leaders, current.results, saved, defaults]);
    const byTeam = useMemo(() => new Map(entries.map(entry => [entry.team.id, entry])), [entries]);

    useEffect(() => {
        if (!candidates.length) return;
        let unsubscribe: (() => void) | undefined;
        let closed = false, version = 0;
        import('../../../config/firebase').then(({ auth }) => {
            if (closed) return;
            unsubscribe = auth.onIdTokenChanged(async user => {
                const check = ++version;
                const allowed = user && await isAdmin(user).catch(() => false);
                if (!closed && check === version) setOwner(allowed ? user! : undefined);
            });
        }).catch(() => { if (!closed) setOwner(undefined); });
        return () => { closed = true; unsubscribe?.(); };
    }, [candidates]);

    const clear = useCallback(() => {
        job.current?.abort();
        job.current = undefined;
        setBatch(empty);
    }, []);
    useEffect(() => {
        clear();
        return () => job.current?.abort();
    }, [company, owner, clear]);

    const generate = async (ids: Set<string>) => {
        const queue = candidates.filter(team => ids.has(team.id) && identityPath(team));
        if (!owner || !queue.length || job.current) return;
        const controller = new AbortController();
        job.current = controller;
        const { signal } = controller;
        const results = new Map(current.results);
        const update = (message: string, busy = true) => {
            if (!signal.aborted) setBatch({ company, owner, results: new Map(results), busy, message });
        };
        update('얼굴 분석 준비 중…');
        try {
            const { auth, storage } = await import('../../../config/firebase');
            if (auth.currentUser !== owner || !await isAdmin(owner)) throw new Error();
            const [{ getBlob, ref }, { prepareModels, drawFromPhoto }] = await Promise.all([
                import('firebase/storage'), import('./leaderPhoto'),
            ]);
            await prepareModels();
            let count = 0;
            for (const [index, team] of queue.entries()) {
                if (signal.aborted || auth.currentUser !== owner) return;
                const path = identityPath(team);
                if (!path) continue;
                update('사진 확인 중 · ' + (index + 1) + ' / ' + queue.length);
                try {
                    // Never create a public download URL, retain an original, or send an image to a third party.
                    const blob = await getBlob(ref(storage, path), 20 * 1024 * 1024);
                    if (signal.aborted || auth.currentUser !== owner) return;
                    const result = await drawFromPhoto(blob, signal);
                    if (typeof result === 'object') count++;
                    results.set(team.id, result);
                } catch {
                    results.set(team.id, '사진 불러오기 실패');
                }
            }
            update(queue.length + '명 중 ' + count + '명 미리보기 완료' + (count < queue.length ? ' · 나머지는 기존 모습 유지' : ''), false);
        } catch {
            update('관리자 권한과 분석 파일 연결을 확인한 뒤 다시 시도해 주세요.', false);
        } finally {
            if (job.current === controller) job.current = undefined;
        }
    };
    const save = async (entry: LeaderEntry) => {
        if (!owner || job.current || !candidates.includes(entry.team) || (!entry.preview && !entry.saved)) return;
        const controller = new AbortController();
        job.current = controller;
        const { signal } = controller;
        const results = new Map(current.results);
        setBatch({ owner, company, busy: true, saving: true, results, message: '조직도 변경 중…' });
        try {
            const { saveLeaderCharacter } = await import('./saveLeaderCharacter');
            if (signal.aborted || !await isAdmin(owner)) throw new Error();
            const record = await saveLeaderCharacter(entry.team, owner, entry.preview ? entry.style : null, entry.saved, signal);
            if (signal.aborted) return;
            const values = new Map(saved);
            values.set(entry.team.id, record);
            setSavedChanges({ company, values });
            results.delete(entry.team.id);
            setBatch({ owner, company, busy: false, results, message: entry.team.name + (record ? ' 캐릭터를 저장했습니다.' : ' 기본 캐릭터로 복원했습니다.') });
        } catch {
            if (!signal.aborted) setBatch({ owner, company, busy: false, results, message: '저장하지 못했습니다. 팀장 정보와 권한을 확인하고 새로고침해 주세요.' });
        } finally {
            if (job.current === controller) job.current = undefined;
        }
    };
    return { entries, byTeam, candidates: owner ? candidates : [], generate, save, clear, ...current };
}
