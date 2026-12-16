export { captureA4DocumentImage as captureCertificateImage } from './a4DocumentImage';

export const certificateImageFilename = (title: string) =>
    Array.from(`${title}.png`).map(char => char.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(char) ? '_' : char).join('');
