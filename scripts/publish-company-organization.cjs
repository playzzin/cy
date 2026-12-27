// Run from a reviewed checkout with existing Application Default Credentials.
// Defaults to a count-only dry run. --publish creates a new, generation-guarded public object.
// Future refreshes require --publish --generation=<current generation> from the last publish.
const admin = require('firebase-admin');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

const projectId = 'cyee-9c1e4';
const object = 'public/company/organization-v1.json';
const folder = path.resolve(__dirname, '../src/pages/cheongyeon');
const previous = require.extensions['.ts'];
function loadProjection() {
    // Reuse the actual chart's TypeScript membership, numbering, map and attendance algorithms.
    require.extensions['.ts'] = (module, file) => {
        if (!file.startsWith(folder + path.sep)) throw new Error('Unexpected projection dependency');
        const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
        });
        module._compile(outputText, file);
    };
    try {
        const { publicOrganizationData } = require('../src/pages/cheongyeon/publicOrganizationData.ts');
        const { createLookup } = require('../src/pages/cheongyeon/flow/geoIndex.ts');
        const roads = createLookup(require('../src/pages/cheongyeon/flow/streets.json'));
        return (data, reports) => publicOrganizationData(data, reports, roads);
    } finally {
        if (previous) require.extensions['.ts'] = previous;
        else delete require.extensions['.ts'];
    }
}

async function main() {
    const args = process.argv.slice(2);
    const publish = args[0] === '--publish';
    if (args.length && (!publish || args.length > 2 || (args[1] && !/^--generation=[1-9]\d*$/.test(args[1])))) {
        throw new Error('Invalid arguments');
    }
    if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_STORAGE_EMULATOR_HOST) throw new Error('Unexpected project');
    const project = loadProjection();
    const app = admin.initializeApp({ projectId, storageBucket: projectId + '.firebasestorage.app' });
    try {
        const db = app.firestore();
        // Match the signed-in services' orderBy filters. Query only fields required by the view.
        async function read(collection, fields, sort = 'createdAt') {
            const snapshot = await db.collection(collection).orderBy(sort, sort === 'name' ? 'asc' : 'desc')
                .select(...fields.split(' ')).get();
            return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
        }
        const [companies, teams, workers, sites, reports] = await Promise.all([
            read('companies', 'name type'),
            read('teams', 'name type companyId status color parentTeamId leaderId leaderName assignedSiteId assignedSiteName siteIds siteNames'),
            read('workers', 'name role rank teamId companyId status isActive siteId siteName address', 'name'),
            read('sites', 'name code address status responsibleTeamId responsibleTeamName'),
            read('daily_reports', 'date teamId siteId siteName siteAddress workers', 'date'),
        ]);
        const snapshot = project({ companies, teams, workers, sites }, reports);
        const roster = snapshot.groups.flatMap(group => group.teams);
        const members = roster.reduce((total, team) => total + team.members.length, 0);
        const reportCount = snapshot.groups.reduce((count, group) => count +
            Object.entries(group.published.output[''] || {}).reduce((n, [period, summary]) =>
                period.length === 7 ? n + summary.all.totals.reports : n, 0), 0);
        const payload = JSON.stringify(snapshot, (key, value) => {
            if (['workers', 'workerId', 'workerKeys', 'day', 'teamId', 'fileNameSaved', 'profileImageUrl', 'phone', 'unitPrice'].includes(key)) {
                throw new Error('Review display field ' + key);
            }
            if (typeof value === 'string' && /(?:\d{6}[- ]?[1-8]\d{6}|01[016789][-. ]?\d{3,4}[-. ]?\d{4}|https?:\/\/|\S+@\S+\.\S+)/i.test(value)) {
                throw new Error('Review display field ' + key);
            }
            return value;
        });
        const bytes = Buffer.byteLength(payload);
        console.log({ groups: snapshot.groups.length, teams: roster.length, members, sites: roster.reduce((n, t) => n + t.sites.length, 0),
            reports: reportCount, bytes });
        if (!companies.length || !members || !reportCount || !sites.length || roster.length !== teams.length ||
            roster.some(team => !team.members.every(member => member.name)) || bytes > 12000000) {
            throw new Error('Incomplete snapshot');
        }
        if (!publish) return;
        const generation = args[1] ? Number(args[1].split('=')[1]) : 0;
        if (!Number.isSafeInteger(generation)) throw new Error('Invalid generation');
        const file = app.storage().bucket().file(object);
        await file.save(payload, {
            resumable: false, gzip: true, validation: 'crc32c',
            metadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'public,max-age=120' },
            preconditionOpts: { ifGenerationMatch: generation },
        });
        console.log('Published', object, 'generation', file.metadata.generation);
    } finally {
        await app.delete();
    }
}

main().catch(error => {
    // Never log a Firestore row, a request body or credential material.
    console.error('Organization publication failed:', error.code || error.name, /^(Review display field \w+|Incomplete snapshot)$/.test(error.message) ? error.message : '');
    process.exitCode = 1;
});
