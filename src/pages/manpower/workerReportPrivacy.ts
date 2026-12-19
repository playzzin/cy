import { useTeamMenuActive } from '../../components/team-mobile/TeamMobileUI';
import { useAuth } from '../../contexts/AuthContext';
import { useOptionalSiteMode } from '../../contexts/SiteModeContext';
import { useActiveOfficeRole, useRestrictedTeamWorkflow } from '../../routes/TeamWorkflowGate';
import { isDevPreviewFrame } from '../../utils/devPreviewRuntime';
import { isTeamLeaderRole } from '../../utils/teamWorkflowPolicy';

export function useWorkerReportPrivacy() {
    const { currentUser } = useAuth();
    const restrictedTeam = useRestrictedTeamWorkflow();
    const office = useActiveOfficeRole();
    const site = useOptionalSiteMode();
    // Printing switches layouts but must not change which values are safe to render.
    const teamSiteMenu = useTeamMenuActive() || site?.effectiveSite === 'pos_leader'
        || isTeamLeaderRole(site?.effectiveSite?.replace(/^pos_/, ''))
        || isTeamLeaderRole(site?.currentPositionData?.name)
        || isTeamLeaderRole(site?.currentSiteData?.name);
    const uid = currentUser?.uid;
    const realSession = Boolean(uid) && uid !== 'dev-admin' && !isDevPreviewFrame;
    const showIdentifiers = realSession && office && !restrictedTeam && !teamSiteMenu;
    const canReveal = realSession && (restrictedTeam || (office && teamSiteMenu));
    return { restrictedTeam, teamSiteMenu, showIdentifiers, canReveal, realSession, uid };
}

// Also handle older server responses and already masked directory rows.
export function maskedResidentNumber(value?: string | null) {
    const raw = String(value ?? '').trim();
    if (!raw) return '';
    const match = /^(\d{6})-?[\d*]{7}$/.exec(raw);
    return match ? `${match[1]}-*******` : '******-*******';
}

export function maskedContact(value?: string | null) {
    const raw = String(value ?? '').trim();
    if (!raw) return '';
    const match = /^[\d*]{5,7}(\d{4})$/.exec(raw.replace(/[-()\s]/g, ''));
    return match ? `***-****-${match[1]}` : '***-****-****';
}
