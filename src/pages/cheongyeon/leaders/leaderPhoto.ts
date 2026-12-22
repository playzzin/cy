import detectorUrl from '@vladmandic/face-api/model/tiny_face_detector_model.bin';
import detector from '@vladmandic/face-api/model/tiny_face_detector_model-weights_manifest.json';
import landmarkUrl from '@vladmandic/face-api/model/face_landmark_68_tiny_model.bin';
import landmark from '@vladmandic/face-api/model/face_landmark_68_tiny_model-weights_manifest.json';
import { illustrate, type LeaderStyle } from './leaderStyle';

// Load the browser-only build as a local asset. Its package entry also declares
// Node backends and global WebGPU canvas overloads unrelated to the ERP.
type DetectorNet = { isLoaded: boolean; loadFromWeightMap(weights: unknown): void };
type Detection = { detection: { score: number }; landmarks: { positions: Array<{ x: number; y: number }> } };
interface Detector {
    tf: { io: { decodeWeights(bytes: ArrayBuffer, weights: unknown): unknown } };
    nets: { tinyFaceDetector: DetectorNet; faceLandmark68TinyNet: DetectorNet };
    TinyFaceDetectorOptions: new (config: { inputSize: number; scoreThreshold: number }) => unknown;
    detectAllFaces: (canvas: HTMLCanvasElement, options: unknown) => { withFaceLandmarks(tiny: boolean): Promise<Detection[]> };
}

async function load(tf: Detector['tf'], url: string, weights: unknown, net: DetectorNet) {
    if (net.isLoaded) return;
    const response = await fetch(url, { mode: 'same-origin' });
    if (!response.ok) throw new Error('모델을 불러오지 못했습니다.');
    net.loadFromWeightMap(tf.io.decodeWeights(await response.arrayBuffer(), weights));
}

let loading: Promise<Detector> | undefined;
export function prepareModels() {
    if (!loading) loading = (async () => {
        // Only the two locally bundled detection models are needed for illustration.
        const url = new URL('@vladmandic/face-api/dist/face-api.esm.js', import.meta.url);
        if (url.origin !== window.location.origin) throw new Error();
        const detectorApi: Detector = await import(/* webpackIgnore: true */ url.href);
        const { tf, nets } = detectorApi;
        await load(tf, detectorUrl, detector[0].weights, nets.tinyFaceDetector);
        await load(tf, landmarkUrl, landmark[0].weights, nets.faceLandmark68TinyNet);
        return detectorApi;
    })().catch(error => { loading = undefined; throw error; });
    return loading;
}

export type PhotoResult = LeaderStyle | '얼굴 확인 필요' | '여러 얼굴 감지';

export async function drawFromPhoto(blob: Blob, signal: AbortSignal): Promise<PhotoResult> {
    if (blob.size > 20 * 1024 * 1024) return '얼굴 확인 필요';
    // Firebase getBlob may omit the MIME type. Validate the file signature before decoding.
    const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    const matches = (bytes: number[], offset = 0) => bytes.every((byte, i) => header[i + offset] === byte);
    if (!matches([0xff, 0xd8, 0xff]) && !matches([137, 80, 78, 71, 13, 10, 26, 10])
        && !(matches([82, 73, 70, 70]) && matches([87, 69, 66, 80], 8))) return '얼굴 확인 필요';
    const { detectAllFaces, TinyFaceDetectorOptions } = await prepareModels();
    const photo = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    try {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error();
        const scale = Math.min(1, 1440 / Math.max(photo.width, photo.height));
        for (const rotation of [0, 1, -1, 2]) {
            signal.throwIfAborted();
            const swap = rotation % 2 !== 0;
            canvas.width = Math.round(scale * (swap ? photo.height : photo.width));
            canvas.height = Math.round(scale * (swap ? photo.width : photo.height));
            ctx.translate(canvas.width / 2, canvas.height / 2);
            ctx.rotate(rotation * Math.PI / 2);
            ctx.scale(scale, scale);
            ctx.drawImage(photo, -photo.width / 2, -photo.height / 2);
            const faces = await detectAllFaces(canvas, new TinyFaceDetectorOptions({ inputSize: 608, scoreThreshold: .38 })).withFaceLandmarks(true);
            if (faces.length > 1) return '여러 얼굴 감지';
            if (faces.length === 1) {
                const { detection, landmarks } = faces[0];
                if (detection.score < .56) return '얼굴 확인 필요';
                const style = illustrate(landmarks.positions, ({ x, y }) => {
                    const pixels = ctx.getImageData(Math.max(0, Math.min(canvas.width - 5, Math.round(x) - 2)),
                        Math.max(0, Math.min(canvas.height - 5, Math.round(y) - 2)), 5, 5).data;
                    let r = 0, g = 0, b = 0;
                    for (let i = 0; i < pixels.length; i += 4) {
                        r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2];
                    }
                    return { r: r / 25, g: g / 25, b: b / 25 };
                });
                return style ?? '얼굴 확인 필요';
            }
        }
        return '얼굴 확인 필요';
    } finally {
        photo.close();
        canvas.width = canvas.height = 0;
    }
}
