import { deleteField, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db } from '../../../config/firebase';
import { invalidateTeamScopedCache } from '../../../services/teamScopedReadService';
import { LeaderCharacterSchema, type LeaderCharacter } from '../../../types/zod/teamSchema';
import { isCurrentWorker, type OrganizationTeam } from '../organizationModel';
import { identityPath, type LeaderStyle } from './leaderStyle';

// Updating just this field also protects concurrent edits to the team's other settings.
export async function saveLeaderCharacter(team: OrganizationTeam, owner: User, style: LeaderStyle | null,
    expected: LeaderCharacter | undefined, signal: AbortSignal) {
    const { companyId, leaderId } = team.source;
    if (!companyId || !leaderId || team.leader?.id !== leaderId || (!style && !expected)) throw new Error();
    const next = style ? LeaderCharacterSchema.parse({ companyId, leaderId, style }) : undefined;
    const target = doc(db, 'teams', team.id);
    await runTransaction(db, async tx => {
        const data = (await tx.get(target)).data();
        const previous = LeaderCharacterSchema.safeParse(data?.leaderCharacter);
        const prior = previous.success && previous.data.companyId === companyId && previous.data.leaderId === leaderId
            ? previous.data : undefined;
        if (!data || data.companyId !== companyId || data.leaderId !== leaderId || data.status === 'closed'
            || JSON.stringify(prior) !== JSON.stringify(expected)) throw new Error();
        if (style) {
            const worker = (await tx.get(doc(db, 'workers', leaderId))).data();
            if (!worker || worker.teamId !== team.id || !isCurrentWorker(worker as NonNullable<OrganizationTeam['leader']>)
                || !identityPath(team) || worker.fileNameSaved !== team.leader?.fileNameSaved) throw new Error();
        }
        if (signal.aborted || auth.currentUser !== owner) throw new Error();
        tx.update(target, { leaderCharacter: next ?? deleteField(), updatedAt: serverTimestamp() });
    });
    invalidateTeamScopedCache();
    return next;
}
