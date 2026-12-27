import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../../config/firebase';
import type { Site } from '../../services/siteService';
import { isSearchSource, SiteAerial } from './siteAerials';

// Parse in an inert template. Only the search chips and logo can enter the sandboxed viewer.
function safeSearchSuggestions(html: unknown): string {
    if (typeof html !== 'string' || html.length > 96000) return '';
    const template = document.createElement('template');
    template.innerHTML = html;
    for (const node of Array.from(template.content.querySelectorAll('*'))) {
        if (!['style', 'div', 'a', 'svg', 'path', 'circle'].includes(node.localName)) return '';
        if (node.getAttributeNames().some(key =>
            !/^(class|width|height|viewBox|fill|xmlns|fill-rule|clip-rule|d|cx|cy|r|href|target|rel)$/.test(key))) return '';
        if (node.localName === 'a') {
            if (node.namespaceURI !== 'http://www.w3.org/1999/xhtml'
                || !/^https:\/\/www\.google\.com\/search\?q=/.test(node.getAttribute('href') || '')) return '';
            node.setAttribute('target', '_blank');
            node.setAttribute('rel', 'noopener noreferrer');
        } else if (node.hasAttribute('href')) return '';
    }
    return template.content.querySelector('a') ? template.innerHTML : '';
}

export async function loadAerial(siteId: string, info: SiteAerial): Promise<SiteAerial> {
    const file = (await getDoc(doc(db, 'sites', siteId, 'generatedAerials', 'current'))).data();
    if (!info.eventId || !file?.webp || file.eventId !== info.eventId) throw new Error('aerial-unavailable');
    const imageSources = Array.isArray(file.imageSources) ? file.imageSources.filter(isSearchSource) : [];
    if (!imageSources.length || imageSources.length !== file.imageSources.length) throw new Error('missing-source');
    return {
        ...info, image: 'data:image/webp;base64,' + file.webp.toBase64(), imageSources,
        searchSuggestions: Array.isArray(file.searchSuggestions)
            ? file.searchSuggestions.slice(0, 2).map(safeSearchSuggestions).filter(Boolean) : [],
    };
}

// Watch only pending sites while the page is open, never all site documents or images.
export function observeGeneration(id: string, update: (job: Site['geminiAerial']) => void) {
    return onSnapshot(doc(db, 'sites', id), snap => update(snap.data()?.geminiAerial), () => undefined);
}
