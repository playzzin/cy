import * as functions from 'firebase-functions/v1';
import * as admin from 'firebase-admin';
import { claimGatewayQuota } from './geminiGateway';
import { trackedGeminiFetch, withGeminiActor } from './geminiUsageLogging';
import { getServerGeminiSettings } from './serverAiSettings';
import { candidateFor, sameSite, SearchSite } from './siteAerialPolicy';
import { generateAerial, Result } from './siteAerialGemini';

const catalog = require('./siteAerialCatalog.json');
const actor = { uid: 'site-aerial-automation', name: '현장 조감도 자동 등록' };
const inputOf = (snapshot: FirebaseFirestore.DocumentSnapshot) => candidateFor(snapshot.data(), catalog);

async function requestDrawing(input: SearchSite, current: () => Promise<boolean>) {
    const { apiKey, model } = await getServerGeminiSettings();
    if (!apiKey) throw new Error('unconfigured');
    return withGeminiActor(actor, () => generateAerial(input, model, async (kind, chosen, body) => {
        const release = await claimGatewayQuota(actor.uid, kind === 'illustrate');
        try {
            const call = trackedGeminiFetch('site-aerial-' + kind);
            const response = await call('https://generativelanguage.googleapis.com/v1beta/models/'
                + encodeURIComponent(chosen) + ':generateContent', {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
                body: JSON.stringify(body), signal: AbortSignal.timeout(kind === 'verify' ? 55000 : 130000),
            });
            const reply = await response.json();
            return reply.candidates?.[0];
        } finally {
            await release().catch(() => functions.logger.warn('site-aerial-quota-release'));
        }
    }, current));
}

type Snapshot = FirebaseFirestore.DocumentSnapshot;
type Outcome = 'ready' | 'unverified' | 'error' | 'quota';

// All transactions re-read the site. Provider requests run outside transactions, once per claimed event.
export async function processSiteWrite(before: Snapshot, after: Snapshot, eventId: string, draw = requestDrawing) {
    const input = inputOf(after);
    const previous = inputOf(before);
    if (sameSite(previous, input) && (after.exists || !before.get('geminiAerial'))) return;
    const ref = after.ref;
    const db = ref.firestore;
    const job = db.doc('server_settings/ai/site_aerial_jobs/' + ref.id);
    const file = ref.collection('generatedAerials').doc('current');
    const matches = (snapshot: Snapshot) => snapshot.exists === after.exists
        && (!after.exists || snapshot.createTime?.isEqual(after.createTime!)) && sameSite(inputOf(snapshot), input);

    const claimed = await db.runTransaction(async tx => {
        const [site, lock] = await Promise.all([tx.get(ref), tx.get(job)]);
        if (!matches(site) || lock.get('eventId') === eventId) return false;
        // A late event for A must not supersede a newer A -> B -> A registration.
        const last = lock.get('siteVersion') as FirebaseFirestore.Timestamp | undefined;
        if (last && after.updateTime && last.valueOf() >= after.updateTime.valueOf()) return false;
        if (!input) {
            if (site.exists && site.get('geminiAerial')) tx.update(ref, { geminiAerial: admin.firestore.FieldValue.delete() });
            if (lock.exists) { tx.delete(file); tx.delete(job); }
            return false;
        }
        tx.set(job, { eventId, siteVersion: after.updateTime, status: 'processing' });
        tx.update(ref, { geminiAerial: { ...input, eventId, status: 'processing', startedAt: Date.now() } });
        return true;
    });
    if (!claimed || !input) return;

    const current = (site: Snapshot) => matches(site) && site.get('geminiAerial.eventId') === eventId;
    let result: Result | undefined;
    let status: Outcome;
    try {
        result = await draw(input, async () => current(await ref.get()));
        status = result ? 'ready' : 'unverified';
    } catch (error) {
        status = (error as { code?: string }).code === 'resource-exhausted' ? 'quota' : 'error';
        // Keep credentials, prompts, full addresses, provider responses and images out of logs.
        functions.logger.warn('site-aerial-request-failed', { status, eventId });
    }
    await db.runTransaction(async tx => {
        const [site, lock] = await Promise.all([tx.get(ref), tx.get(job)]);
        if (!current(site) || lock.get('eventId') !== eventId) return;
        if (result) {
            // Only the site card loads this document. Never inflate all ERP site-list reads with binary data.
            tx.set(file, { eventId, webp: result.webp, imageSources: result.imageSources,
                searchSuggestions: result.searchSuggestions, createdAt: admin.firestore.FieldValue.serverTimestamp() });
        } else {
            tx.delete(file);
        }
        tx.update(ref, { geminiAerial: {
            ...input, eventId, status,
            ...(result && { title: result.title, resolvedAddress: result.address, reference: result.reference }),
        } });
        tx.update(job, { status, finishedAt: admin.firestore.FieldValue.serverTimestamp() });
    });
}

export const createSiteAerial = functions.runWith({ timeoutSeconds: 240, memory: '1GB', maxInstances: 2 })
    .region('asia-northeast3').firestore.document('sites/{siteId}')
    .onWrite((change, context) => processSiteWrite(change.before, change.after, context.eventId));
