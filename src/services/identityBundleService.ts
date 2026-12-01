import { httpsCallable } from 'firebase/functions';
import { functions } from '../config/firebase';
import { aiSettingsService } from './aiSettingsService';
import { getIdentityDocumentQuadForOutput, readIdentityAutoQuad, renderIdentityDocumentForAnalysis } from '../utils/identityBundleComposer';
import type {
  AnalyzeIdentityDocumentFileInput,
  AnalyzeIdentityDocumentsInput,
  AnalyzeIdentityDocumentsResult,
  IdentityAnalysisProgress,
  IdentityDocumentAnalysis,
  IdentityDocumentType,
  IdentityRegistrationAnalysis,
} from '../types/identityBundle';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DOCUMENT_TYPES = new Set<IdentityDocumentType>([
  'RESIDENT_CARD',
  'DRIVERS_LICENSE',
  'PASSPORT',
  'SAFETY_EDUCATION',
  'SCAFFOLD_TRAINING',
  'FOREIGN_REGISTRATION',
  'CONSTRUCTION_WORKER_CARD',
  'OTHER_ID',
]);
const MAX_FILE_COUNT = 60;
const MAX_ORIGINAL_FILE_SIZE = 20 * 1024 * 1024;
const MAX_BATCH_FILE_COUNT = 4;
const MAX_ANALYSIS_EDGE = 1800;
const ANALYSIS_JPEG_QUALITY = 0.86;
const MAX_CONCURRENT_BATCHES = 2;
const ANALYSIS_TIMEOUT_MS = 300_000;
const MATCHING_CONFIDENCE = 0.72;

const clamp = (value: unknown, fallback = 0): number => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : fallback;
};

const inferMimeType = (file: File): string => {
  const declared = String(file.type || '').toLowerCase();
  if (ALLOWED_MIME_TYPES.has(declared)) return declared;
  const name = file.name.toLowerCase();
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  return declared;
};

const blobToBase64 = (blob: Blob, fileName: string): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error(`${fileName}: 분석용 이미지를 읽지 못했습니다.`));
  reader.onload = () => {
    const dataUrl = String(reader.result || '');
    const comma = dataUrl.indexOf(',');
    if (comma < 0) {
      reject(new Error(`${fileName}: 이미지 데이터 형식이 올바르지 않습니다.`));
      return;
    }
    resolve(dataUrl.slice(comma + 1));
  };
  reader.readAsDataURL(blob);
});

const canvasToBlob = (canvas: HTMLCanvasElement, fileName: string, quality: number): Promise<Blob> => new Promise((resolve, reject) => {
  canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error(`${fileName}: 이미지 축소에 실패했습니다.`)),
    'image/jpeg',
    quality,
  );
});

const loadImage = (file: File): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    URL.revokeObjectURL(url);
    resolve(image);
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    reject(new Error(`${file.name}: 이미지 파일을 열지 못했습니다.`));
  };
  image.src = url;
});

const renderWholePhoto = async (file: File): Promise<HTMLCanvasElement> => {
  const image = await loadImage(file);
  const scale = Math.min(1, MAX_ANALYSIS_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error(`${file.name}: 이미지 처리 기능을 사용할 수 없습니다.`);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
};

const enhanceForReading = (canvas: HTMLCanvasElement): void => {
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  const grayscale = new Uint8Array(data.length / 4);
  const histogram = new Uint32Array(256);
  for (let pixel = 0; pixel < grayscale.length; pixel++) {
    const offset = pixel * 4;
    const value = Math.round(data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114);
    grayscale[pixel] = value;
    histogram[value]++;
  }
  const percentile = (fraction: number): number => {
    let sum = 0;
    return histogram.findIndex((count) => (sum += count) >= grayscale.length * fraction);
  };
  const dark = percentile(0.05);
  const light = percentile(0.95);
  const width = Math.max(90, light - dark);
  for (let pixel = 0; pixel < grayscale.length; pixel++) {
    const adjusted = Math.round((grayscale[pixel] - dark) * 255 / width);
    data[pixel * 4] = data[pixel * 4 + 1] = data[pixel * 4 + 2] = adjusted;
  }
  context.putImageData(image, 0, 0);
};

const prepareFile = async (file: File, fileIndex: number, analysis?: IdentityDocumentAnalysis, enhanced = false): Promise<AnalyzeIdentityDocumentFileInput> => {
  const canvas = analysis ? await renderIdentityDocumentForAnalysis(file, analysis, MAX_ANALYSIS_EDGE) : await renderWholePhoto(file);
  if (enhanced) enhanceForReading(canvas);
  const blob = await canvasToBlob(canvas, file.name, analysis ? 0.92 : ANALYSIS_JPEG_QUALITY);
  return {
    fileIndex,
    originalFileName: file.name,
    mimeType: 'image/jpeg',
    base64: await blobToBase64(blob, file.name),
  };
};

const normalizeDocument = (value: IdentityDocumentAnalysis): IdentityDocumentAnalysis => {
  const source = (value || {}) as IdentityDocumentAnalysis;
  const cropSource = source.crop || { x: 0, y: 0, width: 1, height: 1 };
  const x = clamp(cropSource.x);
  const y = clamp(cropSource.y);
  const width = Math.max(0.05, Math.min(1 - x, clamp(cropSource.width, 1)));
  const height = Math.max(0.05, Math.min(1 - y, clamp(cropSource.height, 1)));
  const documentType = DOCUMENT_TYPES.has(source.documentType) ? source.documentType : 'OTHER_ID';
  const containsMultipleDocuments = source.containsMultipleDocuments === true;
  const warnings = Array.isArray(source.warnings) ? source.warnings.map((warning) => String(warning || '').trim()).filter(Boolean).slice(0, 8) : [];
  if (containsMultipleDocuments) warnings.push('한 사진에 여러 문서가 있어 원본 전체를 유지했습니다.');
  return {
    fileIndex: Math.max(0, Math.floor(Number(source.fileIndex) || 0)),
    originalFileName: String(source.originalFileName || ''),
    personName: String(source.personName || '').trim().slice(0, 80),
    birthDate: String(source.birthDate || '').trim().slice(0, 10),
    identityNumber: String(source.identityNumber || '').trim().slice(0, 40),
    address: String(source.address || '').trim().slice(0, 240),
    nationality: String(source.nationality || '').trim().slice(0, 80),
    documentNumber: String(source.documentNumber || '').trim().slice(0, 60),
    expirationDate: String(source.expirationDate || '').trim().slice(0, 10),
    identityHash: String(source.identityHash || '').trim().slice(0, 80),
    documentType,
    documentLabel: String(source.documentLabel || '기타 신분증').trim().slice(0, 80),
    crop: { x, y, width, height },
    autoPerspectiveQuad: readIdentityAutoQuad(source.autoPerspectiveQuad),
    ...(containsMultipleDocuments ? { containsMultipleDocuments } : {}),
    confidence: clamp(source.confidence),
    matchingConfidence: clamp(source.matchingConfidence),
    warnings,
  };
};

const normalizeRegistration = (value: IdentityRegistrationAnalysis | undefined): IdentityRegistrationAnalysis => {
  const digits = String(value?.idNumber || '').normalize('NFKC').replace(/[\s\-‐‑‒–—−]/g, '');
  return {
    name: String(value?.name || '').trim().slice(0, 80),
    idNumber: /^\d{13}$/.test(digits) ? `${digits.slice(0, 6)}-${digits.slice(6)}` : '',
    address: String(value?.address || '').trim().slice(0, 240),
    ...(value?.mixedIdentities === true ? { mixedIdentities: true } : {}),
  };
};

const comparisonValue = (value: string): string => value.normalize('NFKC').toUpperCase().replace(/[\s-]+/g, '');

export interface IdentityRegistrationDocumentInput { file: File; analysis: IdentityDocumentAnalysis }
export interface IdentityRegistrationDocumentResult extends IdentityRegistrationAnalysis { addressConflict: boolean }

export const combineIdentityRegistrationReads = (readings: IdentityRegistrationAnalysis[]): IdentityRegistrationDocumentResult => {
  if (readings.some(reading => reading.mixedIdentities)) throw new Error('한 사진에 서로 다른 사람의 문서가 있습니다. 묶음 구성을 먼저 확인해 주세요.');
  const values = (field: 'name' | 'idNumber' | 'address') => {
    const index = new Map<string, string>();
    for (const reading of readings) {
      const value = reading[field];
      const key = field === 'address' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ') : comparisonValue(value);
      if (key && !index.has(key)) index.set(key, value);
    }
    return index;
  };
  const names = values('name');
  const numbers = values('idNumber');
  const addresses = values('address');
  if (names.size > 1 || numbers.size > 1) throw new Error('문서별 이름 또는 번호가 서로 다릅니다. 원본과 묶음 구성을 확인해 주세요.');
  return {
    name: names.values().next().value || '',
    idNumber: numbers.values().next().value || '',
    address: addresses.size === 1 ? addresses.values().next().value || '' : '',
    addressConflict: addresses.size > 1,
  };
};

const getErrorMessage = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error || '');
  if (/failed-precondition/i.test(message)) {
    return message.replace(/^.*failed-precondition:?\s*/i, '');
  }
  if (/permission-denied/i.test(message)) {
    return '신분증 묶음사진을 분석할 권한이 없습니다.';
  }
  return message || '신분증 AI 분석에 실패했습니다.';
};

const createSessionId = (): string => {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `identity-bundle-${random}`;
};

export const identityBundleService = {
  validateFiles(files: File[]): void {
    if (files.length === 0) throw new Error('분석할 신분증 사진을 선택해 주세요.');
    if (files.length > MAX_FILE_COUNT) throw new Error(`한 번에 최대 ${MAX_FILE_COUNT}장까지 올릴 수 있습니다.`);
    files.forEach((file) => {
      if (!ALLOWED_MIME_TYPES.has(inferMimeType(file))) {
        throw new Error(`${file.name}: JPG, PNG, WEBP 이미지만 올릴 수 있습니다.`);
      }
      if (file.size <= 0 || file.size > MAX_ORIGINAL_FILE_SIZE) {
        throw new Error(`${file.name}: 파일 크기는 20MB 이하여야 합니다.`);
      }
    });
  },

  async analyzeFiles(
    files: File[],
    onProgress?: (progress: IdentityAnalysisProgress) => void,
  ): Promise<IdentityDocumentAnalysis[]> {
    this.validateFiles(files);
    aiSettingsService.assertPathEnabled('/database/identity-bundle', '신분증 묶음사진 AI 분석');

    const callable = httpsCallable<AnalyzeIdentityDocumentsInput, AnalyzeIdentityDocumentsResult>(
      functions,
      'analyzeIdentityDocuments',
      { timeout: ANALYSIS_TIMEOUT_MS },
    );
    const sessionId = createSessionId();
    const batches: Array<Array<{ file: File; fileIndex: number }>> = [];
    for (let index = 0; index < files.length; index += MAX_BATCH_FILE_COUNT) {
      batches.push(files.slice(index, index + MAX_BATCH_FILE_COUNT).map((file, offset) => ({
        file,
        fileIndex: index + offset,
      })));
    }

    const documents: IdentityDocumentAnalysis[] = [];
    const activeFileNames = new Set<string>();
    let completedFiles = 0;
    let nextBatchIndex = 0;
    const reportProgress = () => onProgress?.({
      completedFiles,
      totalFiles: files.length,
      currentFileNames: Array.from(activeFileNames),
    });

    const analyzeNextBatch = async (): Promise<void> => {
      const batchIndex = nextBatchIndex;
      nextBatchIndex += 1;
      const batch = batches[batchIndex];
      if (!batch) return;
      const batchLabel = batch.map(({ file }) => file.name).join(', ');
      activeFileNames.add(batchLabel);
      reportProgress();
      try {
        const prepared = await Promise.all(batch.map(({ file, fileIndex }) => prepareFile(file, fileIndex)));
        const response = await callable({ sessionId, files: prepared, mode: 'GROUPING' });
        const detected = (response.data.documents || []).map(normalizeDocument);
        const retry = batch.flatMap(({ file, fileIndex }) => {
          const document = detected.find(row => row.fileIndex === fileIndex);
          if (!document || document.containsMultipleDocuments || (document.personName && document.matchingConfidence >= MATCHING_CONFIDENCE)) return [];
          const quad = getIdentityDocumentQuadForOutput(document);
          if (quad.every((point) => (point.x === 0 || point.x === 1) && (point.y === 0 || point.y === 1))) return [];
          return [{ file, document }];
        });
        if (retry.length) {
          try {
            const crops = await Promise.all(retry.map(({ file, document }) => prepareFile(file, document.fileIndex, document, true)));
            const second = await callable({ sessionId, files: crops, mode: 'GROUPING' });
            const rereadByIndex = new Map((second.data.documents || []).map(normalizeDocument).map(row => [row.fileIndex, row]));
            for (const { document } of retry) {
              const reread = rereadByIndex.get(document.fileIndex);
              if (!reread?.personName || reread.containsMultipleDocuments || reread.matchingConfidence < MATCHING_CONFIDENCE) continue;
              if (document.personName && comparisonValue(document.personName) !== comparisonValue(reread.personName)) {
                document.personName = '';
                document.warnings.push('두 판독 결과의 이름이 다릅니다. 원본 이름을 확인해 주세요.');
                continue;
              }
              document.personName = reread.personName;
              document.matchingConfidence = reread.matchingConfidence;
            }
          } catch {
            // Retain the first result when optional enhanced reading is unavailable.
          }
        }
        documents.push(...detected);
      } catch (error) {
        throw new Error(getErrorMessage(error));
      } finally {
        activeFileNames.delete(batchLabel);
      }
      completedFiles += batch.length;
      reportProgress();
      await analyzeNextBatch();
    };

    await Promise.all(Array.from(
      { length: Math.min(MAX_CONCURRENT_BATCHES, batches.length) },
      () => analyzeNextBatch(),
    ));

    return documents.sort((left, right) => left.fileIndex - right.fileIndex);
  },

  async analyzeRegistrationDocuments(sources: IdentityRegistrationDocumentInput[]): Promise<IdentityRegistrationDocumentResult> {
    this.validateFiles(sources.map(source => source.file));
    aiSettingsService.assertPathEnabled('/database/identity-bundle', '신분증 묶음사진 인적정보 분석');

    const callable = httpsCallable<AnalyzeIdentityDocumentsInput, AnalyzeIdentityDocumentsResult>(
      functions,
      'analyzeIdentityDocuments',
      { timeout: ANALYSIS_TIMEOUT_MS },
    );
    try {
      const sessionId = createSessionId();
      const read = async ({ file, analysis }: IdentityRegistrationDocumentInput, enhanced = false) => {
        const prepared = await prepareFile(file, analysis.fileIndex, analysis, enhanced);
        const response = await callable({ sessionId, files: [prepared], mode: 'REGISTRATION' });
        return normalizeRegistration(response.data.registration);
      };
      const results: IdentityRegistrationAnalysis[] = [];
      for (let i = 0; i < sources.length; i += MAX_CONCURRENT_BATCHES) {
        const reads = await Promise.all(sources.slice(i, i + MAX_CONCURRENT_BATCHES).map(async (source) => {
          const color = await read(source);
          const hasNumber = ['RESIDENT_CARD', 'DRIVERS_LICENSE', 'FOREIGN_REGISTRATION'].includes(source.analysis.documentType);
          if (color.mixedIdentities || source.analysis.containsMultipleDocuments || (color.name && (!hasNumber || color.idNumber))) return [color];
          const improved = await read(source, true).catch(() => undefined);
          return improved ? [color, improved] : [color];
        }));
        results.push(...reads.flat());
      }
      return combineIdentityRegistrationReads(results);
    } catch (error) {
      throw new Error(getErrorMessage(error));
    }
  },
};
