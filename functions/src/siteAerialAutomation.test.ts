import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import { candidateFor, imageReferences, readEvidence, sameSite, sourceUrl } from './siteAerialPolicy';
import { compactImage, generateAerial } from './siteAerialGemini';
import { DEFAULT_GEMINI_IMAGE_MODEL } from './geminiModelPolicy';

const catalog = require('./siteAerialCatalog.json');
const companyName = '㈜청연이엔지';
const name = '수원 통합청사 시공';
const address = '경기도 수원시 영통구 매영로39번길 23';
const input = { name, address };
const title = '매탄2동 행정복지센터';
const appearance = '밝은 외벽과 수직 창호를 갖춘 삼층 청사입니다.';
const reference = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/test';
const segment = title + '의 주소는 ' + address + '입니다';
const evidence = {
    finishReason: 'STOP',
    content: { parts: [{ text: segment + '.\n' + appearance }] },
    groundingMetadata: {
        webSearchQueries: [address], groundingChunks: [{ web: { uri: reference } }],
        groundingSupports: [{ segment: { text: segment }, groundingChunkIndices: [0] }],
    },
};
const render = {
    finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'mock' } }] },
    groundingMetadata: {
        imageSearchQueries: [title + ' 전경'],
        groundingChunks: [{ image: { sourceUri: reference, title: '<b>매탄2동</b> <b>행정복지센터</b> 청사' } }],
    },
};

test('only eligible sites send the two public lookup fields', () => {
    const record = { ...input, companyName, siteManagerName: '담당자', workerIds: ['private'], price: 42 };
    assert.deepEqual(candidateFor(record, catalog), input);
    assert.deepEqual(candidateFor({ ...record, address: '  경기도   수원시 영통구 매영로39번길 23 ' }, catalog), input);
    for (const patch of [
        { address: '' }, { address: '미정' }, { address: '경기도 공원 앞' },
        { siteType: '외부팀' }, { partnerName: '외부' }, { companyName: '다른회사' },
        { address: '매영로 21 101호' }, { name: '서울 010-1234-5678' },
        { imageUrl: '/manual' }, { photos: [' ', '/original'] }, { name: '샘플 현장' },
    ]) assert.equal(candidateFor({ ...record, ...patch }, catalog), undefined);
    assert(sameSite(input, { ...input }));
    assert(!sameSite(input, { name, address: '다른 곳' }));
});

test('the entire verified catalog bypasses paid calls including short forms', () => {
    assert(catalog.length >= 38);
    assert.equal(new Set(catalog.map(item => item.image)).size, catalog.length);
    for (const item of catalog) {
        assert.equal(candidateFor({ companyName, name, address: item.address }, catalog), undefined);
        assert.equal(candidateFor({ companyName, name: item.area + ' 시공', address: item.shortAddress }, catalog), undefined);
    }
});

test('a citation must actually link the title and exact lot, not just a search query', () => {
    assert.deepEqual(readEvidence(input, evidence), { title, address, reference, appearance });
    assert.equal(readEvidence({ name, address: '매영로39번길 23' }, evidence)?.title, title);
    assert.equal(readEvidence({ name, address: '경기 수원시 영통구 매영로39번길 23' }, evidence)?.title, title);
    for (const changed of [
        { name, address: '영로39번길 23' }, { name, address: '매영로39번길 23-1' },
        { name, address: '매영로39번길 2' }, { name, address: address + '-1' },
        { name: '파주 토건', address: '매영로39번길 23' },
    ]) assert.equal(readEvidence(changed, evidence), undefined);
    for (const overrides of [
        { finishReason: 'SAFETY' }, { groundingMetadata: undefined },
        { groundingMetadata: { ...evidence.groundingMetadata, groundingSupports: [] } },
        { groundingMetadata: { ...evidence.groundingMetadata, groundingSupports: [{ segment: { text: title }, groundingChunkIndices: [0] }] } },
        { content: { parts: [{ text: '확인 불가' }] } },
        { content: { parts: [{ text: segment + '. 외관 사진은 공개 자료로 확인할 수 없습니다.' }] } },
    ]) assert.equal(readEvidence(input, { ...evidence, ...overrides }), undefined);
    for (const link of ['javascript:alert(0)', 'https://vertexaisearch.cloud.google.com.invalid/', 'http://example.com', 'data:image/svg+xml,bug']) {
        assert.equal(sourceUrl(link), undefined);
    }
});

test('wrong image query, missing attribution or mismatched visual sources cannot be published', () => {
    assert.deepEqual(imageReferences(title, render), [reference]);
    assert.deepEqual(imageReferences('다른 학교', render), []);
    for (const patch of [{ imageSearchQueries: [] }, { groundingChunks: [] },
        { groundingChunks: [{ image: { sourceUri: reference, title: '서울시청' } }] },
        { groundingChunks: [{ image: { title, imageUri: reference } }] },
    ]) assert.deepEqual(imageReferences(title, { ...render, groundingMetadata: { ...render.groundingMetadata, ...patch } }), []);
});

test('stale, incomplete or ungrounded lookups stop before image generation', async () => {
    for (const [proof, current] of [[{}, true], [evidence, false]] as const) {
        let calls = 0;
        assert.equal(await generateAerial(input, 'gemini-3.8-flash', async (kind) => {
            calls++; assert.equal(kind, 'verify'); return proof;
        }, async () => current), undefined);
        assert.equal(calls, 1);
    }
});

test('one verified generation makes a single search and a single search-backed image, retaining sources', async () => {
    const kinds: string[] = [];
    const result = await generateAerial(input, 'gemini-3.8-flash', async (kind, model, body: any) => {
        kinds.push(kind);
        if (kind === 'verify') {
            assert.deepEqual(body.tools, [{ googleSearch: {} }]); return evidence;
        }
        assert.equal(model, DEFAULT_GEMINI_IMAGE_MODEL);
        assert(body.tools[0].googleSearch.searchTypes.imageSearch);
        assert(!JSON.stringify(body).includes(name));
        return render;
    }, async () => true, async () => Buffer.from('webp'));
    assert.deepEqual(kinds, ['verify', 'illustrate']);
    assert.equal(result?.reference, reference);
    assert.deepEqual(result?.imageSources, [reference]);
    assert.equal(result?.title, title);
});

test('only decoded landscape images can be stored as compact WebP', async () => {
    const png = (width: number, height: number) => ({ inlineData: { mimeType: 'image/png',
        data: createCanvas(width, height).toBuffer('image/png').toString('base64') } });
    const webp = await compactImage(png(960, 720));
    assert.equal(webp.toString('ascii', 8, 12), 'WEBP');
    await assert.rejects(() => compactImage(png(100, 75)));
    await assert.rejects(() => compactImage(png(800, 1200)));
    await assert.rejects(() => compactImage({ inlineData: { mimeType: 'image/svg+xml', data: 'abc' } }));
});

test('Firestore: duplicate deliveries, changed address, manual upload and deletion cannot publish stale files',
    { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
        assert.match(process.env.GCLOUD_PROJECT || '', /^demo-/);
        assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/);
        const admin = await import('firebase-admin');
        const app = admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT });
        const { processSiteWrite } = await import('./siteAerialAutomation');
        const db = app.firestore();
        const ref = db.collection('sites').doc();
        const file = ref.collection('generatedAerials').doc('current');
        const lock = db.doc('server_settings/ai/site_aerial_jobs/' + ref.id);
        let calls = 0;
        const draw = async () => {
            calls++;
            return { title, address, reference, imageSources: [reference], searchSuggestions: [], webp: Buffer.from('test') };
        };
        try {
            const before = await ref.get();
            await ref.set({ ...input, companyName, notes: 'keep' });
            const after = await ref.get();
            await Promise.all(['one', 'one', 'two'].map(id => processSiteWrite(before, after, id, draw)));
            const ready = await ref.get();
            assert.equal(ready.get('geminiAerial.status'), 'ready');
            assert.equal((await file.get()).get('eventId'), ready.get('geminiAerial.eventId'));
            await processSiteWrite(after, ready, 'recursive', draw);
            assert.equal(calls, 1);

            await ref.update({ address: address + '-1' });
            const moved = await ref.get();
            await processSiteWrite(ready, moved, 'edit', async (_, current) => {
                await ref.update({ photos: ['own.jpg'] });
                assert(!await current());
                return draw();
            });
            const uploaded = await ref.get();
            assert.notEqual((await file.get()).get('eventId'), 'edit');
            await processSiteWrite(moved, uploaded, 'photo', draw);
            assert(!(await file.get()).exists);
            const own = await ref.get();
            assert.deepEqual(own.get('photos'), ['own.jpg']);
            assert.equal(own.get('notes'), 'keep');

            await ref.update({ address, photos: [] });
            await processSiteWrite(own, await ref.get(), 'again', draw);
            const last = await ref.get();
            assert((await file.get()).exists);
            await ref.delete();
            await processSiteWrite(last, await ref.get(), 'removed', draw);
            assert(!(await file.get()).exists);
            assert(!(await lock.get()).exists);
        } finally {
            await Promise.all([file.delete(), lock.delete(), ref.delete()]);
            await app.delete();
        }
    });
