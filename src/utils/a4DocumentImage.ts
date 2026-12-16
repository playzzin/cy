import type { Options } from 'html2canvas/dist/types';

const imageDataUrl = async (source: string): Promise<string> => {
    if (source.startsWith('data:image/')) return source;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
        const response = await fetch(source, { signal: controller.signal });
        if (!response.ok) throw new Error('document image unavailable');
        const blob = await response.blob();
        return await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('document image unreadable'));
            reader.readAsDataURL(blob);
        });
    } finally {
        window.clearTimeout(timeout);
    }
};

export const captureA4DocumentImage = async (element: HTMLDivElement, scale = 2): Promise<Blob> => {
    await document.fonts?.ready;
    // Inline stamps and signatures before capture: html2canvas otherwise silently omits failed CORS images.
    const sources = Array.from(element.querySelectorAll('img'), img => img.currentSrc || img.src);
    const images = await Promise.all(sources.map(imageDataUrl));
    const { default: html2canvas } = await import('html2canvas');
    const options: Partial<Options> = {
        scale,
        backgroundColor: '#ffffff',
        useCORS: true,
        allowTaint: false,
        logging: false,
        windowWidth: 1200,
        scrollX: 0,
        scrollY: 0,
        onclone: async (clonedDocument, clonedElement) => {
            // Preserve A4 dimensions regardless of mobile preview zoom or hidden panels.
            clonedDocument.body.appendChild(clonedElement);
            Object.assign(clonedElement.style, {
                width: '210mm', minWidth: '210mm', maxWidth: 'none', height: 'auto',
                maxHeight: 'none', overflow: 'visible', margin: '0', display: 'block',
                position: 'absolute', left: '0', top: '0', transform: 'none',
            });
            // The user may have switched workers while signatures were downloading.
            const clonedImages = Array.from(clonedElement.querySelectorAll('img'));
            if (clonedImages.length !== sources.length ||
                clonedImages.some((img, index) => (img.currentSrc || img.src) !== sources[index])) {
                throw new Error('캡처 중 문서 이미지가 변경되었습니다.');
            }
            await Promise.all(clonedImages.map(async (img, index) => {
                img.src = images[index];
                img.removeAttribute('srcset');
                await img.decode();
            }));
        },
    };
    // html2canvas 1.4 measures font baselines in the live document with a hidden
    // 1px image. Tailwind's `img { display: block }` moves that probe to the next
    // line and shifts every exported glyph down. Reset only the measurement
    // image (not the visible stamps); an onclone-only fix cannot reach it.
    const fontMetricsStyle = document.createElement('style');
    fontMetricsStyle.textContent = `
        body > div[style*="visibility: hidden"] > img[width="1"][height="1"] {
            display: inline-block !important;
        }
    `;
    document.head.appendChild(fontMetricsStyle);
    let canvas: HTMLCanvasElement;
    try {
        canvas = await html2canvas(element, options);
    } finally {
        fontMetricsStyle.remove();
    }
    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => blob?.size ? resolve(blob) : reject(new Error('문서 이미지를 만들지 못했습니다.')), 'image/png');
    });
};
