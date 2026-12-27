import type { Site } from '../../services/siteService';
import catalog from './siteAerialCatalog.json';

export type SiteAerial = {
    title: string;
    address: string;
    area: string;
    shortAddress: string;
    image: string;
    reference: string;
    eventId?: string;
    imageSources?: string[];
    searchSuggestions?: string[];
};

export const siteAerials: SiteAerial[] = catalog;

const clean = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ');
const normalize = (address: string) => clean(address).replace(/\s+/g, '').replace(/(\d)번지$/, '$1');
const fullAddressIndex = new Map(siteAerials.map(item => [normalize(item.address), item]));
const shortAddressIndex = new Map(siteAerials.map(item => [item.area + '|' + normalize(item.shortAddress), item]));

export type ProjectSite = Pick<Site, 'id' | 'name' | 'address' | 'geminiAerial' | 'imageUrl' | 'photos'>;

export function isSearchSource(url: string): boolean {
    return typeof url === 'string' && url.length <= 4096 &&
        /^https:\/\/vertexaisearch\.cloud\.google\.com\/grounding-api-redirect\/[A-Za-z0-9_-]+={0,2}$/.test(url);
}

export function currentGeneration(site: ProjectSite) {
    const job = site.geminiAerial;
    if (site.imageUrl?.trim() || site.photos?.some(photo => photo.trim())) return;
    if (job?.name === clean(site.name) && job.address === clean(site.address || '')) return job;
}

export function findSiteAerial(site: ProjectSite): SiteAerial | undefined {
    const address = normalize(site.address || '');
    if (!address) return undefined;
    const area = site.name.trim().split(/\s+/, 1)[0];
    const verified = fullAddressIndex.get(address) ?? shortAddressIndex.get(area + '|' + address)
        ?? shortAddressIndex.get(address + '|' + address);
    if (verified) return verified;

    const job = currentGeneration(site);
    if (job?.status !== 'ready' || !job.eventId || !job.title || !job.resolvedAddress || !site.id
        || !job.reference || !isSearchSource(job.reference)) return undefined;
    return {
        title: job.title, address: job.resolvedAddress, area, shortAddress: job.address, reference: job.reference,
        eventId: job.eventId, image: '',
    };
}

export function aerialStatus(site: ProjectSite) {
    if (!site.address?.trim()) return '주소 미등록';
    const job = currentGeneration(site);
    switch (job?.status) {
        case 'processing': return Date.now() - (job.startedAt || 0) < 300000 ? '건물 자료 확인 중' : '조감도 생성 지연';
        case 'unverified': return '건물 자료 미확인';
        case 'error': return '조감도 생성 실패';
        case 'quota': return '조감도 생성 한도 도달';
        default: return '조감도 미등록';
    }
}
