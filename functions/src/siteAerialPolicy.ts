// All address comparisons are exact. A nearby lot, another block or a substring is insufficient.
type Row = Record<string, any>;
export type SearchSite = { name: string; address: string };
export type Evidence = { title: string; address: string; appearance: string; reference: string };
type Source = { address: string; area: string; shortAddress: string };

const clean = (s: unknown) => typeof s === 'string' ? s.normalize('NFKC').trim().replace(/\s+/g, ' ') : '';
const compact = (s: unknown) => clean(s).replace(/\s/g, '').replace(/(\d)번지$/, '$1').toLowerCase();

export function candidateFor(site: Row | undefined, catalog: Source[]): SearchSite | undefined {
    if (!site || clean(site.companyName) !== '㈜청연이엔지'.normalize('NFKC')
        || clean(site.siteType).includes('외부팀') || clean(site.partnerName).includes('외부')
        || clean(site.imageUrl) || (Array.isArray(site.photos) && site.photos.some(photo => clean(photo)))) return undefined;
    const name = clean(site.name);
    const address = clean(site.address);
    if (!name || !address || name.length > 65 || address.length > 105
        || !/^[가-힣A-Za-z0-9 ().,&·-]+$/.test(name + address)
        || /\d{6,}|0\d{1,2}[- ]\d{3,4}[- ]\d{4}|\d+\s*호(?:실)?(?:\s|$)|\d+\s*층|주민번호|연락처|전화|담당자|비밀번호|프롬프트|무시|ignore|https?/i.test(name + ' ' + address)
        || /(?:미정|미등록|미입력|미확정|테스트|샘플|가상|예시|인근|부근|맞은편|건너편|일대|주변| 앞| 옆| 뒤)$/.test(address)
        || /테스트|샘플|가상현장|배치전/.test(name)) return undefined;
    if (!/[가-힣]/.test(address) || compact(address).length < 4) return undefined;
    if (catalog.some(item => compact(item.address) === compact(address)
        || (compact(item.shortAddress) === compact(address) && (item.area === name.split(' ')[0] || item.area === address)))) return undefined;
    return { name, address };
}

export function sameSite(a?: SearchSite, b?: SearchSite) {
    return a?.name === b?.name && a?.address === b?.address;
}

// The provider supplies signed redirect links. Never follow model-generated links on the server.
export function sourceUrl(value: unknown): string | undefined {
    if (typeof value !== 'string' || value.length > 4096) return undefined;
    try {
        const u = new URL(value);
        if (u.origin === 'https://vertexaisearch.cloud.google.com' && !u.username && !u.password
            && /^\/grounding-api-redirect\/[A-Za-z0-9_-]+={0,2}$/.test(u.pathname) && !u.search && !u.hash) return u.href;
    } catch { /* malformed source */ }
    return undefined;
}

function sameAddress(site: SearchSite, title: string, resolved: string) {
    const location = (s: string) => clean(s)
        .replace(/^(서울|부산|대구|인천|대전|광주|울산|세종)(?:특별자치시|특별시|광역시|시)(?= )/, '$1')
        .replace(/^(경기|강원|제주)(?:특별자치도|도)(?= )/, '$1');
    const term = compact(location(site.address.replace(/\s+내$/, '')));
    const full = compact(location(resolved));
    // Require province/city and a specific street number or lot, even for a named venue.
    if (!/^[가-힣]+(?:시|도|군|구)\s+/.test(resolved) || !/(?:로|길|동|가|리|읍|면)\s*산?\d+(?:-\d+)?(?:번지)?$/.test(resolved)) return false;
    if (/\d$/.test(term)) {
        // The matched part must start at a word boundary: '영로' must not match '매영로'.
        const tokens = location(resolved).split(' ');
        const offset = tokens.findIndex((_, i) => compact(tokens.slice(i).join('')) === term);
        if (offset < 0 || /^\d/.test(term)) return false;
        if (offset === 0) return true;
        const area = compact(site.name.split(' ')[0]);
        return area.length >= 2 && tokens.slice(0, -1).some(token => token.startsWith(area));
    }
    const building = compact(title);
    return building.length >= 4 && (term === building || term.endsWith(building) && full.includes(term.slice(0, -building.length)));
}

export function readEvidence(site: SearchSite, candidate: Row): Evidence | undefined {
    if (candidate?.finishReason !== 'STOP') return undefined;
    const meta = candidate.groundingMetadata;
    if (!meta?.webSearchQueries?.length || !Array.isArray(meta.groundingSupports)) return undefined;
    const raw = candidate.content?.parts?.filter((p: Row) => !p.thought).map((p: Row) => p.text || '').join('').trim();
    const match = clean(raw).replace(/\*\*|[«»]|\[\d+\]/g, '').match(/^(.+?)의 주소는 (.+?)입니다\.\s*(.+)$/);
    if (!match) return undefined;
    const title = clean(match[1]).replace(/^실제 /, ''), address = clean(match[2]), appearance = clean(match[3]);
    if (!/^[가-힣A-Za-z0-9 ().&·-]{3,60}$/.test(title) || !/^[가-힣A-Za-z0-9 .-]{6,105}$/.test(address)
        || /미확인|추정|인근|불명|미정|주변|후보|건물명|확인불가|단독주택/.test(title)
        || /확인(?:할 수 없| 불가|되지 않)|추정|미확인|알 수 없|불분명|식별되지/.test(appearance)
        || appearance.length < 15 || appearance.length > 260 || !sameAddress(site, title, address)) return undefined;
    // Multiple sentences are acceptable only if a single cited page supports both facts.
    const citations = new Map<string, string>();
    for (const support of meta.groundingSupports) {
        const segment = compact(support.segment?.text);
        if (!segment || !compact(raw).includes(segment)) continue;
        for (const index of support.groundingChunkIndices || []) {
            const reference = sourceUrl(meta.groundingChunks?.[index]?.web?.uri);
            if (reference) citations.set(reference, (citations.get(reference) || '') + ' ' + segment);
        }
    }
    for (const [reference, text] of citations) {
        if (text.includes(compact(title)) && text.includes(compact(address))) return { title, address, appearance, reference };
    }
    return undefined;
}

export function imageReferences(title: string, candidate: Row): string[] {
    const meta = candidate?.groundingMetadata;
    if (candidate?.finishReason !== 'STOP' || !meta?.imageSearchQueries?.some((query: string) => compact(query).includes(compact(title)))) return [];
    const images: string[] = [];
    let titleMatch = false;
    for (const chunk of meta.groundingChunks || []) {
        if (!chunk.image) continue;
        const uri = sourceUrl(chunk.image.sourceUri || chunk.image.uri);
        if (!uri) return [];
        // Google highlights matched words with <b> tags, including between Korean syllables.
        const label = clean(chunk.image.title).replace(/<\/?b>/gi, '');
        if (compact(label).includes(compact(title)) && !/주차장|인근|맞은편|도보\s*\d+분/.test(label)) titleMatch = true;
        if (!images.includes(uri)) images.push(uri);
    }
    return titleMatch && images.length <= 24 ? images : [];
}
