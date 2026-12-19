import * as admin from 'firebase-admin';
import { https } from 'firebase-functions/v1';
import { directoryContact, teamResidentNumber, TeamRow, text } from './teamReadPolicy';
import { queryByIds, queryRows, TeamQueryMetrics } from './teamScopedQuery';
import { summaryDocumentWorker } from './supportTeamDocumentPolicy';

const companyKey = (value: unknown) => text(value).toLowerCase()
    .replace(/주식회사|\(주\)|（주）|㈜|\(株\)/g, '').replace(/[\s().,·ㆍ-]/g, '');
const companyNameKey = (value: unknown) => {
    const key = companyKey(value);
    return ['청연', '청연이엔지', '청연eng', 'cheongyeon', 'cheongyeoneng', 'cy', 'cyeng'].includes(key) ? '청연이엔지' : key;
};
const active = (row: TeamRow) => row.isActive !== false
    && !['퇴사', '출입금지', 'inactive', 'retired', 'archived', 'deleted', '해체'].includes(text(row.status).toLowerCase());
const pick = (row: TeamRow, fields: string[]) => Object.fromEntries(fields
    .filter(field => row[field] !== undefined).map(field => [field, row[field]]));

// A roster has its own read contract. General worker/payroll/document access
// stays team-scoped, and the caller cannot supply a company or a team to widen it.
export function summaryDirectoryTeams(teams: TeamRow[], companies: TeamRow[], ownTeams: TeamRow[]): TeamRow[] {
    const companyById = new Map(companies.flatMap(company => [company.id, text(company.legacyId)]
        .filter(Boolean).map(id => [id, company] as const)));
    const affiliation = (team: TeamRow) => {
        const id = text(team.companyId);
        const company = companyById.get(id);
        // An existing company record takes precedence over a stale team label.
        const name = companyNameKey(company ? company.name : team.companyName);
        return { id: company?.id || id, name };
    };
    const ownIds = new Set(ownTeams.flatMap(team => [team.id, text(team.legacyId)]).filter(Boolean));
    const affiliations = ownTeams.map(affiliation);
    return teams.filter(team => {
        if (ownIds.has(team.id)) return true;
        if (!active(team)) return false;
        const candidate = affiliation(team);
        return affiliations.some(own => (own.id && own.id === candidate.id)
            || ((!own.id || !candidate.id || own.name === '청연이엔지') && own.name && own.name === candidate.name));
    });
}

async function directoryTeams(db: admin.firestore.Firestore, ownTeams: TeamRow[], metrics?: TeamQueryMetrics) {
    const [teams, companies] = await Promise.all([
        queryRows(db.collection('teams').select('legacyId', 'name', 'color', 'companyId', 'companyName', 'isActive', 'status'), metrics),
        queryRows(db.collection('companies').select('legacyId', 'name'), metrics),
    ]);
    return summaryDirectoryTeams(teams, companies, ownTeams);
}

// Only return the two unmasked fields for the selected documents. Never match
// by worker name or accept a team/company supplied by the caller.
export async function readWorkerReportIdentifiers(db: admin.firestore.Firestore, ownTeams: TeamRow[],
    filters: Record<string, unknown>, metrics: TeamQueryMetrics) {
    const ids = filters.workerIds;
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || new Set(ids).size !== ids.length
        || ids.some(id => typeof id !== 'string' || !id.trim() || id.includes('/'))
        || !['summary', 'detail'].includes(text(filters.view))) {
        throw new https.HttpsError('invalid-argument', '조회할 작업자를 확인해 주세요.');
    }
    const allowed = filters.view === 'summary' ? await directoryTeams(db, ownTeams, metrics) : ownTeams;
    const teamIds = new Set(allowed.flatMap(team => [team.id, text(team.legacyId)]).filter(Boolean));
    const docs = await db.getAll(...ids.map(id => db.collection('workers').doc(id)), {
        fieldMask: ['teamId', 'status', 'isActive', 'idNumber', 'contact'],
    });
    metrics.queries += 1;
    metrics.documents += docs.length;
    return docs.map(doc => {
        const worker = { ...doc.data(), id: doc.id } as TeamRow;
        if (!doc.exists || !teamIds.has(text(worker.teamId)) || !summaryDocumentWorker(worker, filters.includeRetired === true)) {
            throw new https.HttpsError('permission-denied', '선택한 작업자의 조회 권한을 확인해 주세요.');
        }
        return { id: worker.id, idNumber: text(worker.idNumber), contact: text(worker.contact) };
    });
}

export async function readWorkerSummaryDirectory(db: admin.firestore.Firestore, ownTeams: TeamRow[], metrics?: TeamQueryMetrics, includeRetired = false) {
    const allowedTeams = await directoryTeams(db, ownTeams, metrics);
    const teamIds = allowedTeams.flatMap(team => [team.id, text(team.legacyId)]).filter(Boolean);
    const ownIds = new Set(ownTeams.flatMap(team => [team.id, text(team.legacyId)]).filter(Boolean));
    const workers = (await queryByIds(db, 'workers', ['teamId'], teamIds, metrics))
        .filter(worker => summaryDocumentWorker(worker, includeRetired));
    const documentWorkerIds = workers.filter(worker => ownIds.has(text(worker.teamId))).map(worker => worker.id);
    return {
        id: 'worker-summary',
        teams: allowedTeams.map(team => pick(team, ['id', 'legacyId', 'name', 'color', 'companyId', 'companyName'])),
        workers: workers.map(worker => ({
            ...pick(worker, ['id', 'legacyId', 'name', 'teamId', 'teamName', 'color',
                'address', 'bloodType', 'status', 'isActive',
                ...(ownIds.has(text(worker.teamId)) ? ['fileNameSaved', 'bankPhotoId', 'directPayBankPhotoId'] : [])]),
            ...(worker.idNumber && { idNumber: teamResidentNumber(worker.idNumber) }),
            ...(worker.contact && { contact: directoryContact(worker.contact) }),
        })),
        documentWorkerIds,
    };
}
