import { applyServiceRecruiterFees, buildDailyAdvanceServiceRows, SERVICE_RECRUITER_FEE_PER_DAY } from '../../utils/dailyAdvanceServiceStatement';

import ResponsiveDetailDialog from '../../components/common/ResponsiveDetailDialog';
import DailyAdvanceStatementMemo from '../../components/payroll/DailyAdvanceStatementMemo';
import DailyAdvanceStatementTeamMemo from '../../components/payroll/DailyAdvanceStatementTeamMemo';
import { StatementRecruiterFeeDates } from '../../components/payroll/StatementRecruiterFeeDates';
import { useColumnSettings } from '../../hooks/useColumnSettings';
import { useDailyAdvanceStatementMemos } from '../../hooks/useDailyAdvanceStatementMemos';
import { isDevPreviewFrame } from '../../utils/devPreviewRuntime';
import { normalizeStatementRecruiterFeeDates } from '../../utils/statementRecruiterFeeDates';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx-js-style';
import html2canvas from 'html2canvas';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBuilding,
  faArrowDown,
  faArrowUp,
  faCalendarAlt,
  faChevronLeft,
  faChevronRight,
  faCopy,
  faDownload,
  faEdit,
  faSave,
  faSearch,
  faSpinner,
  faTable,
  faUsers,
} from '@fortawesome/free-solid-svg-icons';
import { buildDailyAdvanceStatementRows, buildStatementRecruiterFeeKey, buildStatementRecruiterFeeValueMap, buildStatementRecruiterFeeDateMap, createDailyAdvanceRowResolver, getReportAmountForEntry } from '../../utils/dailyAdvanceStatement';
import { shiftYearMonth } from '../../components/common/MonthNavigator';
import { dailyReportService } from '../../services/dailyReportService';
import {
  dailyAdvanceWorkbookProfileService,
  type DailyAdvanceWorkbookProfile,
} from '../../services/dailyAdvanceWorkbookProfileService';
import {
  dailyAdvanceStatementRecruiterFeeService,
  type DailyAdvanceStatementRecruiterFee,
} from '../../services/dailyAdvanceStatementRecruiterFeeService';
import { manpowerService, type Worker } from '../../services/manpowerService';
import { teamService, type Team } from '../../services/teamService';
import { storageService } from '../../services/storageService';
import CompanyTeamSelector from '../../components/common/CompanyTeamSelector';
import { toast } from '../../utils/swal';
import { renderDayLookupCanvas } from './utils/dayLookupImage';
import { localDayKey } from '../../utils/dateNormalization';
import {
  normalizeDailyAdvanceSalaryType,
} from './utils/dailyAdvanceSalaryType';

// 인원DB/일급제/용역팀 등에서 공통적으로 사용하는 엔트리 타입 (WorkerMasterRow와 동일 구조)
type WorkbookEntry = {
  key: string;
  reportId: string;
  date: string;
  day: number;
  teamKey: string;
  teamId: string;
  teamName: string;
  companyName: string;
  siteName: string;
  workerId: string;
  workerName: string;
  salaryType: string;
  idNumber: string;
  address: string;
  contact: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  status: string;
  manDay: number;
  actualUnitPrice: number;
  actualAmount: number;
  deductionAmount: number;
  claimUnitPrice: number;
  claimAmount: number;
  reportUnitPrice: number;
  workerAmount: number;
  recruiterFee: number;
  note: string;
  cumulativeCount?: number;
};

type WorkbookTabKey =
  | 'workers'
  | 'team-summary'
  | 'statement'
  | 'day-lookup'
  | 'daily-wage'
  | 'service-team';

type WorkerProfileDraft = {
  claimUnitPrice: string;
  memo: string;
};

type TeamOption = {
  key: string;
  name: string;
  team: Team | null;
  isServiceTeam?: boolean;
};

type WorkerMasterRow = {
  workerId: string;
  teamKey: string;
  teamName: string;
  workerName: string;
  salaryType: string;
  idNumber: string;
  address: string;
  contact: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  actualUnitPrice: number;
  claimUnitPrice: number;
  recruiterFee: number;
  memo: string;
  status: string;
  totalManDay: number;
  actualTotal: number;
  claimTotal: number;
  isServiceTeam?: boolean;
};

const COLORS = {
  olive: '#4F6228',
  blue: '#0070C0',
  paleBlue: '#C6D9F1',
  paleYellow: '#FFFFCC',
  darkBrown: '#4A452A',
  blackBrown: '#1E1C11',
  goldBrown: '#948A54',
  beige: '#C4BD97',
  orange: '#FFC000',
  pink: '#E6B9B8',
  red: '#C00000',
  brightYellow: '#FFFF00',
  aqua: '#B7DEE8',
  wine: '#953735',
};

const DATE_HEADER_CELL_STYLE: React.CSSProperties = {
  backgroundColor: COLORS.paleYellow,
  color: COLORS.darkBrown,
};

const DAILY_ADVANCE_DAY_COLUMN_WIDTH = 48;
const DAILY_ADVANCE_DAY_COLUMN_STYLE: React.CSSProperties = {
  width: DAILY_ADVANCE_DAY_COLUMN_WIDTH,
  minWidth: DAILY_ADVANCE_DAY_COLUMN_WIDTH,
  maxWidth: DAILY_ADVANCE_DAY_COLUMN_WIDTH,
};
const DAILY_ADVANCE_DAY_EXCEL_WIDTH = 6;

const TAB_OPTIONS: Array<{ key: WorkbookTabKey; label: string }> = [
  { key: 'workers', label: '인원DB' },
  { key: 'team-summary', label: '팀별출력' },
  { key: 'statement', label: '청구서' },
  { key: 'service-team', label: '용역팀' },
  { key: 'day-lookup', label: '일자별조회' },
  { key: 'daily-wage', label: '일급제' },
];

type DayLookupColumnKey = 'teamName' | 'workerName' | 'siteName' | 'manDay' | 'actualAmount'
  | 'claimAmount' | 'bankName' | 'accountHolder' | 'accountNumber' | 'note';

const DAY_LOOKUP_COLUMNS: readonly {
  key: DayLookupColumnKey;
  label: string;
  cellClassName?: string;
  headerStyle?: React.CSSProperties;
}[] = [
  { key: 'teamName', label: '팀', cellClassName: 'whitespace-nowrap px-3 py-2' },
  { key: 'workerName', label: '이름', cellClassName: 'whitespace-nowrap px-3 py-2 font-semibold' },
  { key: 'siteName', label: '현장' },
  { key: 'manDay', label: '공수', cellClassName: 'px-2 py-1.5 text-center' },
  { key: 'actualAmount', label: '실지급금', cellClassName: 'px-3 py-2 text-right font-black text-[#4A452A]' },
  {
    key: 'claimAmount', label: '청구금액', cellClassName: 'px-3 py-2 text-right font-semibold text-sky-700',
    headerStyle: { backgroundColor: COLORS.aqua, color: COLORS.blackBrown },
  },
  { key: 'bankName', label: '은행명' },
  { key: 'accountHolder', label: '예금주명' },
  {
    key: 'accountNumber', label: '계좌번호', cellClassName: 'px-3 py-2 font-medium text-[#7a2c2c]',
    headerStyle: { backgroundColor: COLORS.red },
  },
  { key: 'note', label: '비고' },
];

const STATEMENT_MEMO_COLUMN_WIDTH = 240;
const STATEMENT_MEMO_EXCEL_WIDTH = 36;

const CAPTURE_RENDER_TIMEOUT_MS = 45_000;
const PNG_ENCODING_TIMEOUT_MS = 15_000;
const CLIPBOARD_WRITE_TIMEOUT_MS = 12_000;
const CAPTURE_BOTTOM_SAFE_AREA_PX = 16;

class WorkbookCopyTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkbookCopyTimeoutError';
  }
}

const withWorkbookCopyTimeout = <T,>(
  promise: PromiseLike<T>,
  timeoutMs: number,
  message: string
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      callback();
    };
    const timeoutId = window.setTimeout(() => {
      finish(() => reject(new WorkbookCopyTimeoutError(message)));
    }, timeoutMs);

    promise.then(
      (value) => finish(() => resolve(value)),
      (error) => finish(() => reject(error))
    );
  });

type ImageClipboardWriteReservation = {
  complete: (blob: Blob) => void;
  cancel: (error: unknown) => void;
  result: Promise<void>;
};

type ImageClipboardItemConstructor = new (
  items: Record<string, Blob | Promise<Blob>>
) => ClipboardItem;

type ImageClipboardWriter = {
  ClipboardItemCtor: ImageClipboardItemConstructor;
  clipboard: Clipboard & { write: (items: ClipboardItem[]) => Promise<void> };
};

const getImageClipboardWriter = (): ImageClipboardWriter | null => {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    window.isSecureContext === false
  ) {
    return null;
  }

  const ClipboardItemCtor = (window as unknown as {
    ClipboardItem?: ImageClipboardItemConstructor;
  }).ClipboardItem;
  const clipboard = navigator.clipboard as Clipboard & {
    write?: (items: ClipboardItem[]) => Promise<void>;
  };

  if (!ClipboardItemCtor || !clipboard?.write) return null;

  return {
    ClipboardItemCtor,
    clipboard: clipboard as Clipboard & { write: (items: ClipboardItem[]) => Promise<void> },
  };
};

const reserveImageClipboardWrite = (
  writer: ImageClipboardWriter
): ImageClipboardWriteReservation | null => {
  const { ClipboardItemCtor, clipboard } = writer;

  let resolveBlob: (blob: Blob) => void = () => undefined;
  let rejectBlob: (error: unknown) => void = () => undefined;
  let settled = false;
  const blobPromise = new Promise<Blob>((resolve, reject) => {
    resolveBlob = resolve;
    rejectBlob = reject;
  });

  try {
    const result = clipboard.write([
      new ClipboardItemCtor({
        'image/png': blobPromise,
      }),
    ]);
    // Keep early permission failures handled while the image is still rendering.
    void result.catch(() => undefined);

    return {
      complete: (blob) => {
        if (settled) return;
        settled = true;
        resolveBlob(blob);
      },
      cancel: (error) => {
        if (settled) return;
        settled = true;
        rejectBlob(error);
      },
      result,
    };
  } catch {
    settled = true;
    resolveBlob(new Blob());
    return null;
  }
};

const writeImageBlobToClipboard = async (
  writer: ImageClipboardWriter,
  blob: Blob
): Promise<void> => {
  await writer.clipboard.write([
    new writer.ClipboardItemCtor({
      'image/png': blob,
    }),
  ]);
};

const getCaptureDimensions = (root: HTMLElement): { width: number; height: number } => {
  const rootRect = root.getBoundingClientRect();
  let width = Math.max(rootRect.width, root.clientWidth, root.scrollWidth);
  let height = Math.max(rootRect.height, root.clientHeight, root.scrollHeight);

  root.querySelectorAll<HTMLElement>('.overflow-x-auto').forEach((element) => {
    const rect = element.getBoundingClientRect();
    const offsetLeft = rect.left - rootRect.left;
    const offsetTop = rect.top - rootRect.top;
    width = Math.max(width, offsetLeft + Math.max(rect.width, element.clientWidth, element.scrollWidth));
    height = Math.max(height, offsetTop + Math.max(rect.height, element.clientHeight, element.scrollHeight));
  });

  return {
    width: Math.ceil(width),
    height: Math.ceil(height),
  };
};

const getCaptureScale = (width: number, height: number): number => {
  const preferredScale = Math.max(2, window.devicePixelRatio || 1);
  const maxPixelArea = 18_000_000;
  const maxCanvasDimension = 32_000;
  const areaScale = Math.sqrt(maxPixelArea / Math.max(width * height, 1));
  const dimensionScale = maxCanvasDimension / Math.max(width, height, 1);

  return Math.min(preferredScale, areaScale, dimensionScale);
};

const canvasToPngBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
        return;
      }
      reject(new Error('PNG 이미지 변환에 실패했습니다.'));
    }, 'image/png');
  });

type CaptureFormFieldSnapshot = {
  captureKey: string;
  displayValue: string;
  nativeValue: string;
  nativePlaceholder: string;
  checked: boolean | null;
  selectedIndex: number | null;
  isPlaceholder: boolean;
  placeholderColor: string;
  placeholderOpacity: number;
  preserveNativeControl: boolean;
};

const CAPTURE_FIELD_ATTRIBUTE = 'data-daily-advance-capture-field';

const getCaptureFormFieldSnapshot = (
  field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  captureKey: string
): CaptureFormFieldSnapshot => {
  const isInput = field instanceof HTMLInputElement;
  const isSelect = field instanceof HTMLSelectElement;
  const nativePlaceholder = isSelect ? '' : field.placeholder || '';
  let placeholderColor = '#64748B';
  let placeholderOpacity = 1;

  if (!isSelect) {
    try {
      const placeholderStyle = window.getComputedStyle(field, '::placeholder');
      placeholderColor = placeholderStyle.color || placeholderColor;
      const parsedOpacity = Number.parseFloat(placeholderStyle.opacity);
      if (Number.isFinite(parsedOpacity)) {
        placeholderOpacity = Math.max(0, Math.min(1, parsedOpacity));
      }
    } catch {
      // Some older engines do not expose pseudo-element computed styles.
    }
  }

  if (field instanceof HTMLInputElement) {
    const type = String(field.type || 'text').toLowerCase();
    if (
      ['checkbox', 'radio', 'file', 'color', 'range', 'hidden', 'password', 'button', 'submit', 'reset', 'image']
        .includes(type)
    ) {
      return {
        captureKey,
        displayValue: field.value,
        nativeValue: field.value,
        nativePlaceholder,
        checked: field.checked,
        selectedIndex: null,
        isPlaceholder: false,
        placeholderColor,
        placeholderOpacity,
        preserveNativeControl: true,
      };
    }
  }

  const rawValue = isSelect
    ? field.selectedOptions[0]?.textContent || field.value
    : field.value;
  const isPlaceholder = rawValue === '' && nativePlaceholder !== '';

  return {
    captureKey,
    displayValue: String(isPlaceholder ? nativePlaceholder : rawValue).replace(/\s*\r?\n\s*/g, ' '),
    nativeValue: field.value,
    nativePlaceholder,
    checked: isInput ? field.checked : null,
    selectedIndex: isSelect ? field.selectedIndex : null,
    isPlaceholder,
    placeholderColor,
    placeholderOpacity,
    preserveNativeControl: false,
  };
};

const parseCssPixelValue = (value: string | null | undefined): number => {
  const parsed = Number.parseFloat(value || '0');
  return Number.isFinite(parsed) ? parsed : 0;
};

const renderCaptureFieldTextOverlays = (
  clonedDocument: Document,
  clonedRoot: HTMLElement,
  snapshots: CaptureFormFieldSnapshot[]
): void => {
  const clonedWindow = clonedDocument.defaultView;
  if (!clonedWindow) return;

  const clonedFields = Array.from(
    clonedRoot.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'input, textarea, select'
    )
  );
  const clonedFieldsByKey = new Map<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>();
  clonedFields.forEach((field) => {
    const captureKey = field.getAttribute(CAPTURE_FIELD_ATTRIBUTE);
    if (captureKey) clonedFieldsByKey.set(captureKey, field);
  });

  // A single measuring context is enough for every field. Keeping the visible
  // overlay as DOM text avoids allocating hundreds of individual bitmaps on
  // large worker lists.
  const measuringContext = clonedDocument.createElement('canvas').getContext('2d');

  snapshots.forEach((snapshot) => {
    const field = clonedFieldsByKey.get(snapshot.captureKey);
    if (!field) return;

    const fieldTagName = field.tagName;
    if (fieldTagName === 'SELECT') {
      if (snapshot.selectedIndex !== null) {
        (field as HTMLSelectElement).selectedIndex = snapshot.selectedIndex;
      }
    } else {
      const nativeField = field as HTMLInputElement | HTMLTextAreaElement;
      const isFileInput = fieldTagName === 'INPUT' && (nativeField as HTMLInputElement).type === 'file';
      if (!isFileInput) nativeField.value = snapshot.nativeValue;
      nativeField.placeholder = snapshot.nativePlaceholder;
      if (fieldTagName === 'INPUT' && snapshot.checked !== null) {
        (nativeField as HTMLInputElement).checked = snapshot.checked;
      }
    }

    if (snapshot.preserveNativeControl) {
      return;
    }

    const computedStyle = clonedWindow.getComputedStyle(field);
    if (computedStyle.display === 'none' || computedStyle.visibility === 'hidden') return;

    const fieldRect = field.getBoundingClientRect();
    const width = Math.max(
      1,
      fieldRect.width || field.offsetWidth || parseCssPixelValue(computedStyle.width)
    );
    const height = Math.max(
      1,
      fieldRect.height || field.offsetHeight || parseCssPixelValue(computedStyle.height)
    );

    const wrapper = clonedDocument.createElement('span');
    wrapper.dataset.captureFieldOverlay = 'true';
    wrapper.style.position = 'relative';
    wrapper.style.display = computedStyle.display === 'inline' ? 'inline-block' : computedStyle.display;
    wrapper.style.boxSizing = 'border-box';
    wrapper.style.width = `${width}px`;
    wrapper.style.minWidth = `${width}px`;
    wrapper.style.maxWidth = `${width}px`;
    wrapper.style.height = `${height}px`;
    wrapper.style.minHeight = `${height}px`;
    wrapper.style.maxHeight = `${height}px`;
    wrapper.style.marginTop = computedStyle.marginTop;
    wrapper.style.marginRight = computedStyle.marginRight;
    wrapper.style.marginBottom = computedStyle.marginBottom;
    wrapper.style.marginLeft = computedStyle.marginLeft;
    wrapper.style.verticalAlign = computedStyle.verticalAlign;
    wrapper.style.borderRadius = computedStyle.borderRadius;
    wrapper.style.overflow = 'hidden';
    wrapper.style.flexGrow = computedStyle.flexGrow;
    wrapper.style.flexShrink = computedStyle.flexShrink;
    wrapper.style.flexBasis = computedStyle.flexBasis;
    wrapper.style.alignSelf = computedStyle.alignSelf;
    wrapper.style.order = computedStyle.order;

    const borderLeft = parseCssPixelValue(computedStyle.borderLeftWidth);
    const borderRight = parseCssPixelValue(computedStyle.borderRightWidth);
    const borderTop = parseCssPixelValue(computedStyle.borderTopWidth);
    const borderBottom = parseCssPixelValue(computedStyle.borderBottomWidth);
    const paddingLeft = parseCssPixelValue(computedStyle.paddingLeft);
    const paddingRight = parseCssPixelValue(computedStyle.paddingRight);
    const contentLeft = Math.min(width - 1, borderLeft + paddingLeft + 1);
    // Use the input's inner border box vertically instead of its tight CSS
    // content box. The extra breathing room prevents html2canvas from trimming
    // the lower pixels of Korean glyphs without changing the table row height.
    const contentTop = Math.min(height - 1, borderTop + 1);
    const contentWidth = Math.max(
      1,
      width - contentLeft - borderRight - paddingRight - 1
    );
    const contentHeight = Math.max(
      1,
      height - contentTop - borderBottom - 1
    );
    const baseFontSize = Math.max(1, parseCssPixelValue(computedStyle.fontSize) || 14);
    const heightFittedFontSize = Math.max(1, Math.min(baseFontSize, (contentHeight - 1) / 1.35));
    const minFontSize = Math.min(heightFittedFontSize, 8);
    const letterSpacing = computedStyle.letterSpacing === 'normal'
      ? 0
      : parseCssPixelValue(computedStyle.letterSpacing);
    let fontSize = heightFittedFontSize;

    const setMeasuringFont = () => {
      if (!measuringContext) return;
      measuringContext.font = `${computedStyle.fontStyle} ${computedStyle.fontVariant} ${computedStyle.fontWeight} ${fontSize}px ${computedStyle.fontFamily}`;
    };
    const measureTextWidth = (): number => {
      const baseWidth = measuringContext
        ? measuringContext.measureText(snapshot.displayValue).width
        : snapshot.displayValue.length * fontSize * 0.65;
      return baseWidth + Math.max(0, snapshot.displayValue.length - 1) * letterSpacing;
    };

    setMeasuringFont();
    const initialTextWidth = measureTextWidth();
    const fittedTextWidth = Math.max(1, contentWidth * 0.98);
    if (initialTextWidth > fittedTextWidth && initialTextWidth > 0) {
      fontSize = Math.max(minFontSize, fontSize * (fittedTextWidth / initialTextWidth));
      setMeasuringFont();
    }
    const measuredTextWidth = measureTextWidth();

    const direction = computedStyle.direction === 'rtl' ? 'rtl' : 'ltr';
    const requestedAlign = computedStyle.textAlign;
    const normalizedAlign = requestedAlign === 'center'
      ? 'center'
      : requestedAlign === 'right' ||
          (requestedAlign === 'end' && direction === 'ltr') ||
          (requestedAlign === 'start' && direction === 'rtl')
        ? 'right'
        : 'left';
    const justifyContent = normalizedAlign === 'right'
      ? 'flex-end'
      : normalizedAlign === 'center'
        ? 'center'
        : 'flex-start';
    const transformOrigin = normalizedAlign === 'right'
      ? 'right center'
      : normalizedAlign === 'center'
        ? 'center center'
        : 'left center';

    const overlay = clonedDocument.createElement('span');
    overlay.dataset.captureFieldText = 'true';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.position = 'absolute';
    overlay.style.left = `${contentLeft}px`;
    overlay.style.top = `${contentTop}px`;
    overlay.style.zIndex = '1';
    overlay.style.display = 'flex';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = justifyContent;
    overlay.style.boxSizing = 'border-box';
    overlay.style.width = `${contentWidth}px`;
    overlay.style.height = `${contentHeight}px`;
    overlay.style.overflow = 'hidden';
    overlay.style.whiteSpace = 'pre';
    overlay.style.pointerEvents = 'none';
    overlay.style.userSelect = 'none';
    overlay.style.direction = direction;
    overlay.style.paddingBottom = '1px';

    const text = clonedDocument.createElement('span');
    text.textContent = snapshot.displayValue;
    text.style.display = 'block';
    text.style.flex = 'none';
    text.style.maxWidth = 'none';
    text.style.overflow = 'visible';
    text.style.whiteSpace = 'pre';
    text.style.wordBreak = 'normal';
    text.style.overflowWrap = 'normal';
    text.style.textOverflow = 'clip';
    text.style.fontFamily = computedStyle.fontFamily;
    text.style.fontSize = `${fontSize}px`;
    text.style.fontStyle = computedStyle.fontStyle;
    text.style.fontVariant = computedStyle.fontVariant;
    text.style.fontWeight = computedStyle.fontWeight;
    text.style.letterSpacing = computedStyle.letterSpacing;
    text.style.lineHeight = `${Math.min(contentHeight, Math.max(fontSize * 1.4, fontSize + 2))}px`;
    text.style.textAlign = normalizedAlign;
    text.style.textRendering = 'geometricPrecision';
    text.style.setProperty('-webkit-font-smoothing', 'antialiased');
    text.style.color = snapshot.isPlaceholder
      ? snapshot.placeholderColor
      : computedStyle.getPropertyValue('-webkit-text-fill-color') || computedStyle.color;
    text.style.opacity = snapshot.isPlaceholder ? String(snapshot.placeholderOpacity) : '1';

    if (measuredTextWidth > fittedTextWidth && measuredTextWidth > 0) {
      text.style.transform = `scaleX(${fittedTextWidth / measuredTextWidth})`;
      text.style.transformOrigin = transformOrigin;
    }

    overlay.append(text);

    field.style.position = 'absolute';
    field.style.inset = '0';
    field.style.width = '100%';
    field.style.minWidth = '0';
    field.style.maxWidth = 'none';
    field.style.height = '100%';
    field.style.minHeight = '0';
    field.style.maxHeight = 'none';
    field.style.margin = '0';
    field.style.setProperty('color', 'transparent', 'important');
    field.style.setProperty('-webkit-text-fill-color', 'transparent', 'important');
    field.style.setProperty('text-shadow', 'none', 'important');
    field.style.caretColor = 'transparent';
    field.style.pointerEvents = 'none';
    if (fieldTagName === 'SELECT') {
      field.style.setProperty('appearance', 'none');
      field.style.setProperty('-webkit-appearance', 'none');
      (field as HTMLSelectElement).selectedIndex = -1;
    } else {
      if (fieldTagName === 'INPUT' && (field as HTMLInputElement).type === 'number') {
        (field as HTMLInputElement).type = 'text';
      }
      field.value = '';
      (field as HTMLInputElement | HTMLTextAreaElement).placeholder = '';
    }

    field.replaceWith(wrapper);
    wrapper.append(field, overlay);
  });
};

const waitForCaptureLayout = async (): Promise<void> => {
  try {
    if (document.fonts?.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
      ]);
    }
  } catch (error) {
    console.warn('Failed to wait for fonts before workbook capture:', error);
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    let animationFrameId = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      if (animationFrameId) window.cancelAnimationFrame(animationFrameId);
      resolve();
    };
    const timeoutId = window.setTimeout(finish, 350);
    animationFrameId = window.requestAnimationFrame(finish);
  });
};

const captureWorkbookTabToPng = async (root: HTMLElement): Promise<Blob> => {
  const sourceFields = Array.from(
    root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'input, textarea, select'
    )
  );
  const fieldBindings = sourceFields.map((field, index) => ({
    captureKey: `field-${index}`,
    field,
    previousCaptureKey: field.getAttribute(CAPTURE_FIELD_ATTRIBUTE),
  }));
  const sourceFieldSnapshots = fieldBindings.map(({ field, captureKey }) =>
    getCaptureFormFieldSnapshot(field, captureKey)
  );

  fieldBindings.forEach(({ field, captureKey }) => {
    field.setAttribute(CAPTURE_FIELD_ATTRIBUTE, captureKey);
  });

  try {
    await waitForCaptureLayout();
    const currentFields = Array.from(
      root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
        'input, textarea, select'
      )
    );
    const captureSourceChanged =
      !root.isConnected ||
      currentFields.length !== sourceFields.length ||
      currentFields.some((field, index) => field !== sourceFields[index]);
    if (captureSourceChanged) {
      throw new Error('캡처 준비 중 목록 화면이 변경되었습니다. 다시 시도해주세요.');
    }

    const { width, height } = getCaptureDimensions(root);
    if (width <= 0 || height <= 0) {
      throw new Error('캡처할 목록의 크기를 확인할 수 없습니다.');
    }
    const captureScale = getCaptureScale(width, height + CAPTURE_BOTTOM_SAFE_AREA_PX);

    const canvas = await withWorkbookCopyTimeout(
      html2canvas(root, {
        backgroundColor: '#ffffff',
        scale: captureScale,
        useCORS: true,
        allowTaint: false,
        imageTimeout: 12_000,
        logging: false,
        width,
        windowWidth: window.innerWidth,
        windowHeight: Math.max(window.innerHeight, height + CAPTURE_BOTTOM_SAFE_AREA_PX),
        scrollX: 0,
        scrollY: -window.scrollY,
        ignoreElements: (element: Element) =>
          (element as HTMLElement).dataset?.html2canvasIgnore === 'true',
        onclone: (clonedDocument: Document) => {
          const clonedRoot = clonedDocument.querySelector<HTMLElement>(
            '[data-daily-advance-capture-root="true"]'
          );
          if (!clonedRoot) return;
          if (clonedRoot.dataset.statementPreviewPaper === 'true') clonedRoot.style.transform = 'none';

          clonedRoot.style.width = `${width}px`;
          clonedRoot.style.minWidth = `${width}px`;
          clonedRoot.style.maxWidth = 'none';
          clonedRoot.style.height = 'auto';
          clonedRoot.style.maxHeight = 'none';
          clonedRoot.style.overflow = 'visible';
          clonedRoot.style.backgroundColor = '#ffffff';
          const clonedRootPaddingBottom = parseCssPixelValue(
            clonedDocument.defaultView?.getComputedStyle(clonedRoot).paddingBottom || '0'
          );
          clonedRoot.style.paddingBottom = `${clonedRootPaddingBottom + CAPTURE_BOTTOM_SAFE_AREA_PX}px`;
          clonedRoot.style.textRendering = 'geometricPrecision';
          clonedRoot.style.setProperty('-webkit-font-smoothing', 'antialiased');

          let ancestor = clonedRoot.parentElement;
          while (ancestor) {
            ancestor.style.overflow = 'visible';
            ancestor.style.maxWidth = 'none';
            ancestor.style.maxHeight = 'none';
            ancestor = ancestor.parentElement;
          }

          clonedRoot.querySelectorAll<HTMLElement>('.overflow-x-auto, .overflow-hidden').forEach((element) => {
            element.style.overflow = 'visible';
            element.style.maxWidth = 'none';
            element.style.maxHeight = 'none';
            element.scrollLeft = 0;
            element.scrollTop = 0;
          });

          clonedRoot.querySelectorAll<HTMLElement>('.sticky').forEach((element) => {
            element.style.position = 'static';
            element.style.left = 'auto';
            element.style.right = 'auto';
            element.style.top = 'auto';
            element.style.zIndex = 'auto';
          });

          clonedRoot.querySelectorAll<HTMLElement>('*').forEach((element) => {
            element.style.animation = 'none';
            element.style.transition = 'none';
            element.style.caretColor = 'transparent';
          });

          renderCaptureFieldTextOverlays(clonedDocument, clonedRoot, sourceFieldSnapshots);
        },
      } as unknown as Parameters<typeof html2canvas>[1]),
      CAPTURE_RENDER_TIMEOUT_MS,
      '화면 이미지 생성이 45초 이상 지연되어 중단했습니다. 잠시 후 다시 시도해 주세요.'
    );

    return await withWorkbookCopyTimeout(
      canvasToPngBlob(canvas),
      PNG_ENCODING_TIMEOUT_MS,
      'PNG 이미지 변환이 지연되어 중단했습니다. 목록 크기를 줄인 뒤 다시 시도해 주세요.'
    );
  } finally {
    fieldBindings.forEach(({ field, captureKey, previousCaptureKey }) => {
      if (field.getAttribute(CAPTURE_FIELD_ATTRIBUTE) !== captureKey) return;
      if (previousCaptureKey === null) {
        field.removeAttribute(CAPTURE_FIELD_ATTRIBUTE);
      } else {
        field.setAttribute(CAPTURE_FIELD_ATTRIBUTE, previousCaptureKey);
      }
    });
  }
};

const normalizeText = (value: unknown): string =>
  String(value ?? '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();

const normalizeTeamName = (value: unknown): string =>
  String(value ?? '')
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, '')
    .trim();

const displayText = (value: unknown): string => String(value ?? '').trim();

const compareEntriesByTeam = (left: WorkbookEntry, right: WorkbookEntry): number => {
  const teamCompare = left.teamName.localeCompare(right.teamName, 'ko');
  if (teamCompare !== 0) return teamCompare;

  const workerCompare = left.workerName.localeCompare(right.workerName, 'ko');
  if (workerCompare !== 0) return workerCompare;

  const siteCompare = left.siteName.localeCompare(right.siteName, 'ko');
  if (siteCompare !== 0) return siteCompare;

  return left.key.localeCompare(right.key, 'ko');
};

const isStrictDailyWageLabel = (value: unknown): boolean => {
  const normalized = normalizeText(value);
  return normalized.includes('일급제') || normalized.includes('일급');
};

const isStrictServiceTeamLabel = (value: unknown): boolean => {
  const normalized = normalizeText(value);
  return (
    normalized.includes('용역') ||
    normalized.includes('인력') ||
    normalized.includes('소개') ||
    normalized.includes('agency')
  );
};

const isDailyWageLabel = (value: unknown): boolean => 
  isStrictDailyWageLabel(value) || isStrictServiceTeamLabel(value);

const toNumber = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const parsed = Number(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatNumber = (value: number, digits = 1): string => {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value % 1) < 0.000001) {
    return value.toLocaleString('ko-KR', { maximumFractionDigits: 0 });
  }

  return value.toLocaleString('ko-KR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
};

const formatCurrency = (value: number): string =>
  `${Math.round(value || 0).toLocaleString('ko-KR')}`;

const getTodayStamp = (): string => new Date().toISOString().slice(0, 10);

const sanitizeFileName = (value: string): string =>
  String(value || 'download')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

type ExcelCellValue = string | number;

type ExcelStyleOptions = {
  titleRowIndex?: number;
  headerRowIndex?: number;
  totalRowIndex?: number;
  titleFill?: string;
  headerFill?: string;
  totalFill?: string;
  bodyAlternateFill?: string;
  specialHeaderFills?: Record<number, string>;
  specialColumnFills?: Record<number, string>;
  highlightedCells?: Set<string>;
  highlightedCellFill?: string;
  centerColumns?: Set<number>;
  rightColumns?: Set<number>;
  moneyColumns?: Set<number>;
  manDayColumns?: Set<number>;
  titleHeight?: number;
  headerHeight?: number;
  rowHeight?: number;
  autoHeightRows?: ReadonlySet<number>;
  merges?: XLSX.Range[];
};

const excelRgb = (color: string): string => color.replace('#', '').toUpperCase();

const makeExcelFill = (color: string) => ({
  fgColor: { rgb: excelRgb(color) },
  patternType: 'solid' as const,
});

const downloadAoaAsExcel = (
  fileName: string,
  sheetName: string,
  rows: Array<Array<ExcelCellValue>>,
  columnWidths: number[],
  options: ExcelStyleOptions = {}
) => {
  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  worksheet['!cols'] = columnWidths.map((width) => ({ wch: width }));
  if (options.merges?.length) {
    worksheet['!merges'] = options.merges;
  }
  const titleRowIndex = options.titleRowIndex;
  const headerRowIndex = options.headerRowIndex ?? 0;
  worksheet['!rows'] = rows.map((_, index) => options.autoHeightRows?.has(index) ? {} : ({
    hpt: index === titleRowIndex
      ? options.titleHeight ?? 28
      : index === headerRowIndex
        ? options.headerHeight ?? 24
        : options.rowHeight ?? 22,
  }));

  const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
  const border = {
    top: { style: 'thin' as const, color: { rgb: 'D5CCB0' } },
    bottom: { style: 'thin' as const, color: { rgb: 'D5CCB0' } },
    left: { style: 'thin' as const, color: { rgb: 'D5CCB0' } },
    right: { style: 'thin' as const, color: { rgb: 'D5CCB0' } },
  };

  for (let rowIndex = range.s.r; rowIndex <= range.e.r; rowIndex += 1) {
    for (let columnIndex = range.s.c; columnIndex <= range.e.c; columnIndex += 1) {
      const address = XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex });
      if (!worksheet[address]) {
        worksheet[address] = { t: 's', v: '' };
      }

      const cell = worksheet[address] as XLSX.CellObject & { s?: unknown };
      const isTitle = rowIndex === titleRowIndex;
      const isHeader = rowIndex === headerRowIndex;
      const isTotal = rowIndex === options.totalRowIndex;
      const horizontal = isTitle
        ? 'center'
        : isTotal && columnIndex === 0
        ? 'left'
        : options.rightColumns?.has(columnIndex)
        ? 'right'
        : options.centerColumns?.has(columnIndex)
          ? 'center'
          : 'left';

      const fillColor = isTitle
        ? options.titleFill ?? options.headerFill
        : isHeader
        ? options.specialHeaderFills?.[columnIndex] ?? options.headerFill
        : isTotal
          ? options.totalFill
          : options.highlightedCells?.has(`${rowIndex}:${columnIndex}`)
            ? options.highlightedCellFill
            : options.specialColumnFills?.[columnIndex] ??
              (
                options.bodyAlternateFill && rowIndex > headerRowIndex && (rowIndex - headerRowIndex) % 2 === 0
                  ? options.bodyAlternateFill
                  : undefined
              );

      cell.s = {
        fill: fillColor ? makeExcelFill(fillColor) : undefined,
        font: {
          name: '맑은 고딕',
          sz: isTitle ? 12 : isHeader || isTotal ? 10 : 9,
          bold: isTitle || isHeader || isTotal || options.highlightedCells?.has(`${rowIndex}:${columnIndex}`),
          color: isTitle || isHeader ? { rgb: 'FFFFFF' } : undefined,
        },
        alignment: {
          horizontal,
          vertical: 'center',
          wrapText: true,
        },
        border,
        numFmt: options.moneyColumns?.has(columnIndex)
          ? '#,##0'
          : options.manDayColumns?.has(columnIndex)
            ? '#,##0.##'
            : undefined,
      };

      if (typeof cell.v === 'number') {
        cell.t = 'n';
      }
    }
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, `${sanitizeFileName(fileName)}.xlsx`);
};

const parseMoneyInput = (value: string): number => {
  const sanitized = String(value ?? '').replace(/[^\d.-]/g, '').trim();
  if (!sanitized) return 0;
  const parsed = Number(sanitized);
  return Number.isFinite(parsed) ? parsed : 0;
};

const getCurrentMonth = (): string => localDayKey().slice(0, 7);

const WorkbookMonthPicker = ({ selectedDate, disabled, onChange }: {
  selectedDate: string;
  disabled: boolean;
  onChange: (date: string, unit: 'month' | 'day') => void;
}) => {
  const month = selectedDate.slice(0, 7);
  const [year, setYear] = useState(Number(month.slice(0, 4)));
  const selectMonth = (next: string) => {
    setYear(Number(next.slice(0, 4)));
    if (next !== month) onChange(monthToPeriod(next).endDate, 'month');
  };
  const moveDay = (offset: -1 | 1) => {
    const next = localDayKey(offset, new Date(`${selectedDate}T00:00:00`));
    setYear(Number(next.slice(0, 4)));
    onChange(next, 'day');
  };
  const shortcutClass = 'h-9 min-w-9 rounded-md px-1.5 font-bold text-slate-600 hover:bg-blue-50 hover:text-blue-700 sm:px-2';
  const dayClass = 'h-9 whitespace-nowrap px-1.5 font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50 sm:px-3';
  return (
    <fieldset disabled={disabled} className="col-span-2 min-w-0 text-sm xl:col-span-1">
      <legend className="mb-2 font-bold text-[#4A452A]">
        조회월 <span aria-live="polite" className="ml-1 text-blue-700">{month.slice(0, 4)}년 {Number(month.slice(-2))}월</span>
      </legend>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-y-1 sm:gap-x-1">
          <button type="button" aria-label="이전 연도" className={shortcutClass} disabled={year <= 1000} onClick={() => setYear(year - 1)}>
            <FontAwesomeIcon icon={faChevronLeft} />
          </button>
          <span className="font-bold text-slate-700">{year}년</span>
          <button type="button" aria-label="다음 연도" className={shortcutClass} disabled={year >= 9999} onClick={() => setYear(year + 1)}>
            <FontAwesomeIcon icon={faChevronRight} />
          </button>
          <button type="button" className={shortcutClass} onClick={() => selectMonth(shiftYearMonth(getCurrentMonth(), -1))}>전달</button>
          <button type="button" className={shortcutClass} onClick={() => selectMonth(getCurrentMonth())}>이달</button>
          <div role="group" aria-label="일자별조회 이동" className="inline-flex shrink-0 divide-x divide-blue-200 rounded-md bg-blue-50">
            <button type="button" className={dayClass} disabled={selectedDate === '1000-01-01'} onClick={() => moveDay(-1)}>전날</button>
            <button type="button" className={dayClass} disabled={selectedDate === '9999-12-31'} onClick={() => moveDay(1)}>다음날</button>
          </div>
        </div>
        <div className="grid min-w-0 flex-1 basis-[456px] grid-cols-6 gap-1 md:grid-cols-12">
          {Array.from({ length: 12 }, (_, index) => {
            const value = `${year}-${String(index + 1).padStart(2, '0')}`;
            return (
              <button type="button" key={value} aria-label={`${index + 1}월`} aria-pressed={value === month}
                onClick={() => selectMonth(value)}
                className={`h-9 rounded-md font-bold ${value === month
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-700'}`}>
                {index + 1}
              </button>
            );
          })}
        </div>
      </div>
    </fieldset>
  );
};

const monthToPeriod = (month: string): { startDate: string; endDate: string; lastDay: number } => {
  const [yearRaw, monthRaw] = String(month ?? '').split('-');
  const year = Number(yearRaw);
  const monthIndex = Number(monthRaw);
  if (!year || !monthIndex) {
    return { startDate: '', endDate: '', lastDay: 31 };
  }

  const lastDay = new Date(year, monthIndex, 0).getDate();
  return {
    startDate: `${yearRaw}-${monthRaw}-01`,
    endDate: `${yearRaw}-${monthRaw}-${String(lastDay).padStart(2, '0')}`,
    lastDay,
  };
};

const getMonthTitle = (month: string): string => {
  const [yearRaw, monthRaw] = String(month ?? '').split('-');
  if (!yearRaw || !monthRaw) return month;
  return `${yearRaw}년 ${Number(monthRaw)}월`;
};
const getDayNumber = (date: string): number => {
  const match = String(date ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return 0;
  return Number(match[3]) || 0;
};

const DAILY_WAGE_DEDUCTION_AMOUNT = 15000;

const getDefaultClaimUnitPrice = (unitPrice: number): number => {
  if (!unitPrice) return 0;
  return unitPrice;
};

const getActualUnitPrice = (claimUnitPrice: number): number => {
  if (!claimUnitPrice) return 0;
  return Math.max(0, claimUnitPrice - DAILY_WAGE_DEDUCTION_AMOUNT);
};

const resolveWorkerStableId = (worker?: Partial<Worker> | null): string => {
  if (!worker) return '';
  return (
    String(worker.id ?? '').trim() ||
    String(worker.legacyId ?? '').trim() ||
    normalizeText(worker.name)
  );
};

const buildEmptyDraft = (): WorkerProfileDraft => ({
  claimUnitPrice: '',
  memo: '',
});

const GOYUNJUNG_MODE_STORAGE_KEY = 'daily-advance-workbook:goyunjung-mode';
const DAILY_ADVANCE_STATEMENT_RECRUITER_FEE_STORAGE_KEY =
  'daily-advance-workbook:statement-recruiter-fees';
const GOYUNJUNG_IMAGE_ROOTS = ['goyumjung', 'goyunjung'];
const GOYUNJUNG_BACKGROUND_INTERVAL_MS = 10000;
const GOYUNJUNG_BACKGROUND_FADE_MS = 1800;
const GOYUNJUNG_MESSAGES = [
  '경복 오빠 화이팅',
  '경복 오빠 제가 있잔아요',
  '경복 오빠 힘내세요',
];

const GOYUNJUNG_SAFE_POSITIONS: Array<{
  left: string;
  top: string;
  align: 'left' | 'center' | 'right';
}> = [
  { left: '6%', top: '10%', align: 'left' },
  { left: '74%', top: '10%', align: 'right' },
  { left: '5%', top: '58%', align: 'left' },
  { left: '75%', top: '58%', align: 'right' },
  { left: '10%', top: '32%', align: 'left' },
  { left: '70%', top: '34%', align: 'right' },
];

const parseStatementRecruiterFeeKey = (key: string): { month: string; teamKey: string; workerId: string } | null => {
  const firstSeparator = key.indexOf('__');
  const lastSeparator = key.lastIndexOf('__');
  if (firstSeparator <= 0 || lastSeparator <= firstSeparator) return null;

  const month = key.slice(0, firstSeparator);
  const teamKey = key.slice(firstSeparator + 2, lastSeparator);
  const workerId = key.slice(lastSeparator + 2);
  if (!month || !teamKey || !workerId) return null;

  return { month, teamKey, workerId };
};

const readLegacyStatementRecruiterFeeValues = (): Record<string, number> => {
  if (typeof window === 'undefined') return {};

  try {
    const raw = window.localStorage.getItem(DAILY_ADVANCE_STATEMENT_RECRUITER_FEE_STORAGE_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.entries(parsed).reduce<Record<string, number>>((accumulator, [key, value]) => {
      const amount = toNumber(value);
      if (amount > 0) {
        accumulator[key] = amount;
      }
      return accumulator;
    }, {});
  } catch (error) {
    console.warn('Failed to load legacy statement recruiter fees:', error);
    return {};
  }
};

const isServiceTeamNode = (team: Team | null): boolean => {
  if (!team) return false;
  const target = normalizeText(`${team.type || ''} ${team.name || ''} ${team.defaultSalaryModel || ''} ${team.companyName || ''}`);
  return (
    target.includes('용역') ||
    target.includes('인력') ||
    target.includes('소개') ||
    target.includes('outsourcing') ||
    target.includes('agency') ||
    target.includes('daily') ||
    // 특정 팀 명칭 예외 허용 (사용자 데이터 기반)
    target.includes('덕기') 
  );
};

const buildTeamOptionsFromEntries = (sourceEntries: WorkbookEntry[], teams: Team[]): TeamOption[] => {
  const optionMap = new Map<string, TeamOption>();
  sourceEntries.forEach((entry) => {
    if (!entry.teamKey || optionMap.has(entry.teamKey)) return;
    const team = teams.find((candidate) => String(candidate.id ?? '').trim() === entry.teamId) || null;
    optionMap.set(entry.teamKey, {
      key: entry.teamKey,
      name: entry.teamName,
      team,
      isServiceTeam: isServiceTeamNode(team),
    });
  });
  return Array.from(optionMap.values()).sort((left, right) => left.name.localeCompare(right.name, 'ko'));
};

function DailyAdvanceDayLookup({ selectedDate, entries, drafts, getEntryManDay, onManDayChange, copying }: {
  selectedDate: string;
  entries: WorkbookEntry[];
  drafts: Record<string, string>;
  getEntryManDay: (entry: WorkbookEntry) => number;
  onManDayChange: (entryKey: string, value: string) => void;
  copying: boolean;
}) {
  const {
    columnOrder: dayLookupColumnOrder,
    moveColumn: moveDayLookupColumn,
    resetColumns: resetDayLookupColumns,
    showColumnSettings: showDayLookupColumnSettings,
    setShowColumnSettings: setShowDayLookupColumnSettings,
  } = useColumnSettings('daily_advance_day_lookup', DAY_LOOKUP_COLUMNS);
  const dayLookupColumns = dayLookupColumnOrder.flatMap(key => DAY_LOOKUP_COLUMNS.filter(column => column.key === key));
  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setShowDayLookupColumnSettings(true)}
          disabled={copying}
          className="min-h-[44px] rounded-md border border-[#d7cfb5] bg-white px-3 py-2 text-sm font-bold text-[#4A452A] hover:bg-[#fff9dd] disabled:opacity-60"
        >
          열 순서 설정
        </button>
      </div>
      <section aria-label="일자별조회" className="overflow-hidden rounded-xl border border-[#d5ccb0] bg-white shadow-sm">
        <div className="grid gap-0 lg:grid-cols-[260px_1fr]">
          <div className="border-r border-[#d5ccb0] bg-[#f7f2df]">
            <dl className="grid grid-cols-[88px_1fr] text-sm">
              <dt className="border-b border-r border-[#d5ccb0] px-3 py-3 font-bold text-white" style={{ backgroundColor: COLORS.blue }}>
                일자
              </dt>
              <dd className="border-b border-[#d5ccb0] px-3 py-3 font-bold text-[#4A452A]" style={{ backgroundColor: COLORS.paleYellow }}>
                {selectedDate}
              </dd>
            </dl>
            <div className="space-y-3 p-4 text-sm">
              <dl className="rounded-md border border-[#d5ccb0] bg-white px-3 py-3">
                <dt className="text-xs font-bold text-slate-500">선택일 공수</dt>
                <dd className="mt-1 text-lg font-black text-[#4A452A]">
                  {formatNumber(
                    entries.reduce((sum, entry) => {
                      const draftValue = drafts[entry.key];
                      const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
                      return sum + nextManDay;
                    }, 0)
                  )}
                </dd>
              </dl>
              <dl className="rounded-md border border-[#d5ccb0] bg-white px-3 py-3">
                <dt className="text-xs font-bold text-slate-500">선택일 실지급금</dt>
                <dd className="mt-1 text-lg font-black text-[#4A452A]">
                  {formatCurrency(
                    entries.reduce(
                      (sum, entry) => {
                        const draftValue = drafts[entry.key];
                        const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
                        return sum + nextManDay * entry.actualUnitPrice;
                      },
                      0
                    )
                  )}
                </dd>
              </dl>
              <dl className="rounded-md border border-[#d5ccb0] bg-white px-3 py-3">
                <dt className="text-xs font-bold text-slate-500">선택일 청구금 합계</dt>
                <dd className="mt-1 text-lg font-black text-[#4A452A]">
                  {formatCurrency(
                    entries.reduce((sum, entry) => {
                      const draftValue = drafts[entry.key];
                      const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
                      return sum + getReportAmountForEntry(entry, nextManDay);
                    }, 0)
                  )}
                </dd>
              </dl>
            </div>
          </div>
          <div className="min-w-0">
            <div className="overflow-x-auto">
              <table className="min-w-[1200px] border-collapse text-sm">
                <thead>
                  <tr style={{ backgroundColor: COLORS.olive }} className="day-lookup-header-row text-white">
                    {dayLookupColumns.map(column => (
                      <th key={column.key} scope="col" data-copy-single-line={column.key !== 'siteName' && column.key !== 'note'}
                        className="whitespace-nowrap border border-[#d5ccb0] px-3 py-2 text-center font-bold" style={column.headerStyle}>
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {entries.length === 0 ? (
                    <tr>
                      <td colSpan={dayLookupColumns.length} className="px-4 py-10 text-center text-sm text-slate-500">
                        선택한 일자에 조회 결과가 없습니다.
                      </td>
                    </tr>
                  ) : (
                    entries.map((entry) => {
                      const draftValue = drafts[entry.key];
                      const nextManDay = getEntryManDay(entry);
                      const values: Record<DayLookupColumnKey, React.ReactNode> = {
                        teamName: entry.teamName,
                        workerName: entry.workerName,
                        siteName: entry.siteName || '-',
                        manDay: (
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            aria-label={`${entry.workerName} 공수`}
                            value={draftValue ?? String(entry.manDay)}
                            onChange={event => onManDayChange(entry.key, event.target.value)}
                            className="w-20 rounded border border-[#d7cfb5] px-2 py-1 text-right text-xs outline-none focus:border-[#948A54]"
                          />
                        ),
                        actualAmount: formatCurrency(nextManDay * entry.actualUnitPrice),
                        claimAmount: formatCurrency(getReportAmountForEntry(entry, nextManDay)),
                        bankName: entry.bankName || '-',
                        accountHolder: entry.accountHolder || '-',
                        accountNumber: entry.accountNumber || '-',
                        note: entry.note || '-',
                      };
                      return (
                        <tr key={entry.key} className="odd:bg-white even:bg-[#faf8ef]">
                          {dayLookupColumns.map(column => (
                            <td key={column.key} className={`border border-[#e3dcc4] ${column.cellClassName ?? 'px-3 py-2'}`}>
                              {values[column.key]}
                            </td>
                          ))}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
      <ResponsiveDetailDialog
        open={showDayLookupColumnSettings}
        title="일자별조회 열 순서"
        description="목록의 위쪽 열부터 표 왼쪽에 표시됩니다. 순서는 이 브라우저에 저장됩니다."
        onOpenChange={setShowDayLookupColumnSettings}
      >
        <ol className="space-y-1.5">
          {dayLookupColumns.map((column, index) => (
            <li key={column.key} className="flex min-h-[48px] items-center justify-between gap-2 rounded-lg border border-[#e3dcc4] bg-white pl-3">
              <span className="text-sm font-bold text-slate-800">{column.label}</span>
              <div className="flex">
                <button
                  type="button"
                  aria-label={`${column.label} 앞으로 이동`}
                  disabled={index === 0}
                  onClick={() => moveDayLookupColumn(index, index - 1)}
                  className="min-h-[44px] min-w-[44px] rounded text-slate-700 hover:bg-[#fff9dd] disabled:text-slate-300"
                ><FontAwesomeIcon icon={faArrowUp} /></button>
                <button
                  type="button"
                  aria-label={`${column.label} 뒤로 이동`}
                  disabled={index === dayLookupColumns.length - 1}
                  onClick={() => moveDayLookupColumn(index, index + 1)}
                  className="min-h-[44px] min-w-[44px] rounded text-slate-700 hover:bg-[#fff9dd] disabled:text-slate-300"
                ><FontAwesomeIcon icon={faArrowDown} /></button>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap justify-between gap-2">
          <button type="button" className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-bold" onClick={resetDayLookupColumns}>기본 순서</button>
          <button type="button" className="min-h-[44px] rounded-lg bg-[#4F6228] px-4 text-sm font-bold text-white" onClick={() => setShowDayLookupColumnSettings(false)}>완료</button>
        </div>
      </ResponsiveDetailDialog>
    </div>
  );
}

export type DailyAdvanceStatementContext = { month: string; teamId: string; teamName: string; companyName?: string; kind?: 'daily' | 'service' };

const DailyAdvanceWorkbookPage: React.FC<{ statementContext?: DailyAdvanceStatementContext }> = ({ statementContext }) => {
  const statementPreview = Boolean(statementContext);
  const servicePreview = statementContext?.kind === 'service';
  const [selectedDate, setSelectedDate] = useState(() =>
    statementContext?.month ? monthToPeriod(statementContext.month).endDate : localDayKey()
  );
  const month = selectedDate.slice(0, 7);
  const [selectedTeamKey, setSelectedTeamKey] = useState(statementContext?.teamId || 'ALL');
  const [activeTab, setActiveTab] = useState<WorkbookTabKey>(statementPreview ? servicePreview ? 'service-team' : 'statement' : 'workers');
  const [memoEditor, setMemoEditor] = useState<{ month: string; teamKey: string; workerId: string; workerName: string } | null>(null);
  const [manDayDrafts, setManDayDrafts] = useState<Record<string, string>>({});
  const [statementRecruiterFeeValues, setStatementRecruiterFeeValues] = useState<Record<string, number>>({});
  const [statementRecruiterFeeDates, setStatementRecruiterFeeDates] = useState<Record<string, string[]>>({});
  const [statementRecruiterFeeDateDrafts, setStatementRecruiterFeeDateDrafts] = useState<Record<string, string[]>>({});
  const [feeDateEditorKey, setFeeDateEditorKey] = useState<string | null>(null);
  useEffect(() => { setFeeDateEditorKey(null); }, [month, selectedTeamKey, activeTab]);
  const [statementRecruiterFeeDrafts, setStatementRecruiterFeeDrafts] = useState<Record<string, string>>({});
  const [entries, setEntries] = useState<WorkbookEntry[]>([]);
  const [entriesMonth, setEntriesMonth] = useState('');
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [profiles, setProfiles] = useState<Record<string, DailyAdvanceWorkbookProfile>>({});
  const [profileDrafts, setProfileDrafts] = useState<Record<string, WorkerProfileDraft>>({});
  const [loading, setLoading] = useState(false);
  const [loadErrorMessage, setLoadErrorMessage] = useState('');
  const [loadWarningMessage, setLoadWarningMessage] = useState('');
  const [savingProfiles, setSavingProfiles] = useState(false);
  const [savingStatementRecruiterFees, setSavingStatementRecruiterFees] = useState(false);
  const [copyingTab, setCopyingTab] = useState<WorkbookTabKey | null>(null);
  const copyInFlightRef = useRef(false);
  const activeTabCaptureRef = useRef<HTMLDivElement | null>(null);
  const statementViewportRef = useRef<HTMLDivElement | null>(null);
  const [statementFit, setStatementFit] = useState(true);
  const [statementLayout, setStatementLayout] = useState({ width: 1000, height: 0, scale: 1 });
  const [isGoyunjungMode, setIsGoyunjungMode] = useState<boolean>(() => {
    if (statementPreview || typeof window === 'undefined') return false;
    return window.localStorage.getItem(GOYUNJUNG_MODE_STORAGE_KEY) === 'true';
  });
  const goyunjungImagePathsRef = useRef<string[]>([]);
  const [goyunjungPreviousBackgroundUrl, setGoyunjungPreviousBackgroundUrl] = useState('');
  const [goyunjungBackgroundUrl, setGoyunjungBackgroundUrl] = useState('');
  const [goyunjungBackgroundVersion, setGoyunjungBackgroundVersion] = useState(0);
  const goyunjungCurrentPathRef = useRef('');

  useEffect(() => {
    if (statementPreview || typeof window === 'undefined') return;

    try {
      const raw = window.localStorage.getItem(DAILY_ADVANCE_STATEMENT_RECRUITER_FEE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const nextValues = Object.entries(parsed).reduce<Record<string, number>>((accumulator, [key, value]) => {
        const amount = toNumber(value);
        if (amount > 0) {
          accumulator[key] = amount;
        }
        return accumulator;
      }, {});
      setStatementRecruiterFeeValues(nextValues);
    } catch (error) {
      console.warn('Failed to load statement recruiter fees:', error);
    }
  }, [statementPreview]);

  const loadGoyunjungImagePaths = useCallback(async (): Promise<string[]> => {
    if (goyunjungImagePathsRef.current.length > 0) return goyunjungImagePathsRef.current;

    const imagePathSet = new Set<string>();
    const pendingPaths = [...GOYUNJUNG_IMAGE_ROOTS];
    const visitedPaths = new Set<string>();

    while (pendingPaths.length > 0) {
      const currentPath = pendingPaths.shift();
      if (!currentPath) continue;
      if (visitedPaths.has(currentPath)) continue;
      visitedPaths.add(currentPath);

      let items;
      try {
        items = await storageService.listFiles(currentPath);
      } catch (error) {
        console.warn(`Failed to list storage path: ${currentPath}`, error);
        continue;
      }

      items.forEach((item) => {
        if (item.isFolder) {
          pendingPaths.push(item.fullPath);
          return;
        }

        if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(item.fullPath)) {
          imagePathSet.add(item.fullPath);
        }
      });

    }

    const imagePaths = Array.from(imagePathSet);
    goyunjungImagePathsRef.current = imagePaths;
    return imagePaths;
  }, []);

  const applyRandomGoyunjungBackground = useCallback(
    async (paths?: string[]) => {
      const candidates = paths && paths.length > 0 ? paths : await loadGoyunjungImagePaths();
      if (candidates.length === 0) {
        setGoyunjungPreviousBackgroundUrl('');
        setGoyunjungBackgroundUrl('');
        setGoyunjungBackgroundVersion(0);
        goyunjungCurrentPathRef.current = '';
        return;
      }

      const currentPath = goyunjungCurrentPathRef.current;
      const availableCandidates =
        candidates.length > 1 && currentPath
          ? candidates.filter((candidate) => candidate !== currentPath)
          : candidates;
      const pool = availableCandidates.length > 0 ? availableCandidates : candidates;
      const randomPath = pool[Math.floor(Math.random() * pool.length)];
      const downloadUrl = await storageService.getDownloadUrl(randomPath);

      goyunjungCurrentPathRef.current = randomPath;
      setGoyunjungBackgroundUrl((currentUrl) => {
        if (currentUrl && currentUrl !== downloadUrl) {
          setGoyunjungPreviousBackgroundUrl(currentUrl);
        }
        return downloadUrl;
      });
      setGoyunjungBackgroundVersion((version) => version + 1);
    },
    [loadGoyunjungImagePaths]
  );

  useEffect(() => {
    if (!goyunjungPreviousBackgroundUrl || typeof window === 'undefined') return;

    const timeoutId = window.setTimeout(() => {
      setGoyunjungPreviousBackgroundUrl('');
    }, GOYUNJUNG_BACKGROUND_FADE_MS + 250);

    return () => window.clearTimeout(timeoutId);
  }, [goyunjungPreviousBackgroundUrl]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(
      GOYUNJUNG_MODE_STORAGE_KEY,
      isGoyunjungMode ? 'true' : 'false'
    );
  }, [isGoyunjungMode]);

  useEffect(() => {
    if (!isGoyunjungMode) {
      setGoyunjungPreviousBackgroundUrl('');
      setGoyunjungBackgroundUrl('');
      setGoyunjungBackgroundVersion(0);
      goyunjungCurrentPathRef.current = '';
      return;
    }

    let cancelled = false;

    const loadBackground = async () => {
      try {
        const paths = await loadGoyunjungImagePaths();
        if (cancelled) return;
        if (paths.length === 0) {
          setGoyunjungPreviousBackgroundUrl('');
          setGoyunjungBackgroundUrl('');
          setGoyunjungBackgroundVersion(0);
          goyunjungCurrentPathRef.current = '';
          return;
        }

        if (!cancelled) {
          await applyRandomGoyunjungBackground(paths);
        }
      } catch (error) {
        console.error('Failed to load goyunjung background images:', error);
        if (!cancelled) {
          setGoyunjungPreviousBackgroundUrl('');
          setGoyunjungBackgroundUrl('');
          setGoyunjungBackgroundVersion(0);
          goyunjungCurrentPathRef.current = '';
        }
      }
    };

    void loadBackground();

    const intervalId = window.setInterval(() => {
      void applyRandomGoyunjungBackground();
    }, GOYUNJUNG_BACKGROUND_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [applyRandomGoyunjungBackground, isGoyunjungMode, loadGoyunjungImagePaths]);

  const loadSequence = useRef(0);
  const loadData = useCallback(async () => {
    const request = ++loadSequence.current;
    setLoading(true);
    setLoadErrorMessage('');
    setLoadWarningMessage('');

    try {
      const period = monthToPeriod(month);
      if (!period.startDate || !period.endDate) {
        setEntries([]);
        setLoadErrorMessage('조회월 형식이 올바르지 않습니다. 조회월을 다시 선택해주세요.');
        return;
      }

      const warnings: string[] = [];
      const profileRowsPromise = dailyAdvanceWorkbookProfileService.getProfiles().catch((error) => {
        console.warn('Failed to load daily advance workbook profiles:', error);
        warnings.push('인원DB 저장 단가/비고를 불러오지 못해 일보 단가 기준으로 표시했습니다.');
        return [] as DailyAdvanceWorkbookProfile[];
      });
      const statementRecruiterFeeRowsPromise = dailyAdvanceStatementRecruiterFeeService
        .getFeesByMonth(month)
        .catch((error) => {
          console.warn('Failed to load statement recruiter fees:', error);
          warnings.push(statementPreview ? '청구서 인력소개비 저장값을 불러오지 못했습니다.' : '청구서 인력소개비 저장값을 불러오지 못해 이 브라우저의 기존 저장값만 표시했습니다.');
          return [] as DailyAdvanceStatementRecruiterFee[];
        });

      const [reportRows, workerRows, teamRows, profileRows, statementRecruiterFeeRows] = await Promise.all([
        dailyReportService.getWorkerRows({ startDate: period.startDate, endDate: period.endDate }),
        manpowerService.getWorkers(),
        teamService.getTeams(),
        profileRowsPromise,
        statementRecruiterFeeRowsPromise,
      ]);
      if (request !== loadSequence.current) return;

      const nextStatementRecruiterFeeValues =
        buildStatementRecruiterFeeValueMap(statementRecruiterFeeRows);
      const legacyStatementRecruiterFeeValues = statementPreview ? {} : readLegacyStatementRecruiterFeeValues();
      const legacyFeesToMigrate: DailyAdvanceStatementRecruiterFee[] = [];
      Object.entries(legacyStatementRecruiterFeeValues).forEach(([key, amount]) => {
        if (!key.startsWith(`${month}__`) || amount <= 0 || nextStatementRecruiterFeeValues[key] !== undefined) return;

        const parsedKey = parseStatementRecruiterFeeKey(key);
        if (!parsedKey) return;

        nextStatementRecruiterFeeValues[key] = amount;
        legacyFeesToMigrate.push({
          key,
          ...parsedKey,
          amount,
        });
      });

      if (legacyFeesToMigrate.length > 0) {
        dailyAdvanceStatementRecruiterFeeService.saveFees(legacyFeesToMigrate).catch((error) => {
          console.warn('Failed to migrate legacy statement recruiter fees:', error);
        });
      }

      const { resolveEntry } = createDailyAdvanceRowResolver(workerRows, teamRows);
      const resolvedEntries = reportRows.map(row => resolveEntry(row).entry);
      let serviceHistory = [] as typeof resolvedEntries;
      if ((!statementPreview || servicePreview) && resolvedEntries.some(entry => entry.salaryType === '용역팀')) {
        try {
          const history = await dailyReportService.getWorkerRows({ startDate: '1900-01-01', endDate: period.endDate });
          serviceHistory = history.map(row => resolveEntry(row).entry);
        } catch (error) {
          console.warn('Failed to load service worker history for daily advance workbook:', error);
          warnings.push('용역팀 누적 근무일을 불러오지 못해 소개비 자동계산만 제외하고 데이터를 표시했습니다.');
        }
      }

      if (request !== loadSequence.current) return;
      const nextProfiles: Record<string, DailyAdvanceWorkbookProfile> = {};
      profileRows.forEach((profile) => {
        const workerId = String(profile.workerId ?? '').trim();
        if (!workerId) return;
        nextProfiles[workerId] = profile;
      });

      const nextEntries: WorkbookEntry[] = reportRows
        .map((row) => {
          const { entry: base, worker, team } = resolveEntry(row);
          const { salaryType, workerId, workerName, teamName, teamId, teamKey, reportUnitPrice, manDay, date, day } = base;
          if (!isDailyWageLabel(salaryType)) return null;
          const profile = nextProfiles[workerId];
          const claimUnitPrice = base.claimUnitPrice;
          const actualUnitPrice = getActualUnitPrice(reportUnitPrice);
          const note = displayText(row.workContent || profile?.memo || '');
          
          const entry: WorkbookEntry = {
            key: `${date}__${teamKey}__${workerId}__${String(row.reportId ?? '')}`,
            reportId: String(row.reportId ?? ''),
            date,
            day,
            teamKey,
            teamId,
            teamName,
            companyName: displayText(team?.companyName || worker?.companyName || ''),
            siteName: displayText(row.siteName || worker?.siteName || ''),
            workerId,
            workerName,
            salaryType,
            idNumber: displayText(worker?.idNumber || ''),
            address: displayText(worker?.address || ''),
            contact: displayText(worker?.contact || ''),
            bankName: displayText(worker?.bankName || ''),
            accountNumber: displayText(worker?.accountNumber || ''),
            accountHolder: displayText(worker?.accountHolder || worker?.name || ''),
            status: displayText(worker?.status || ''),
            manDay,
            actualUnitPrice,
            actualAmount: manDay * actualUnitPrice,
            deductionAmount: 0,
            claimUnitPrice,
            claimAmount: manDay * reportUnitPrice,
            reportUnitPrice,
            workerAmount: base.workerAmount,
            recruiterFee: 0,
            note,

          };
          return entry;
        })
        .filter((entry): entry is WorkbookEntry => entry !== null);

      setEntries(applyServiceRecruiterFees(nextEntries, serviceHistory));
      setEntriesMonth(month);
      setWorkers(workerRows);
      setTeams(teamRows);
      setProfiles(nextProfiles);
      setStatementRecruiterFeeValues(nextStatementRecruiterFeeValues);
      setStatementRecruiterFeeDates(buildStatementRecruiterFeeDateMap(statementRecruiterFeeRows));
      setLoadWarningMessage(warnings.join(' '));
    } catch (error) {
      if (request !== loadSequence.current) return;
      setEntries([]);
      console.error('Failed to load daily advance workbook data:', error);
      const message = error instanceof Error ? error.message : String(error ?? '');
      setLoadErrorMessage(`대납출력부 데이터를 불러오는 중 오류가 발생했습니다.${message ? ` (${message})` : ''}`);
    } finally {
      if (request === loadSequence.current) setLoading(false);
    }
  }, [month, statementPreview, servicePreview]);

  useEffect(() => {
    setManDayDrafts((prev) => {
      const validKeys = new Set(entries.map((entry) => entry.key));
      const nextEntries = Object.entries(prev).filter(([key]) => validKeys.has(key));
      return Object.fromEntries(nextEntries);
    });
  }, [entries]);

  useLayoutEffect(() => {
    void loadData();
    return () => { loadSequence.current += 1; };
  }, [loadData]);

  useEffect(() => {
    const unsubscribe = dailyAdvanceStatementRecruiterFeeService.subscribeFeesByMonth(
      month,
      (feeRows) => {
        const nextValues = buildStatementRecruiterFeeValueMap(feeRows);
        setStatementRecruiterFeeValues(nextValues);
        setStatementRecruiterFeeDates(buildStatementRecruiterFeeDateMap(feeRows));
      },
      (error) => {
        console.warn('Failed to subscribe statement recruiter fees:', error);
      }
    );

    return unsubscribe;
  }, [month]);

  const dailyWageWorkers = useMemo(() => {
    const workerIdSet = new Set(entries.map((entry) => entry.workerId));

    return workers
      .filter((worker) => {
        const stableId = resolveWorkerStableId(worker);
        const currentId = String(worker.id ?? '').trim();
        const legacyId = String(worker.legacyId ?? '').trim();
        return (
          (stableId && workerIdSet.has(stableId)) ||
          (currentId && workerIdSet.has(currentId)) ||
          (legacyId && workerIdSet.has(legacyId))
        );
      })
      .sort((left, right) => {
        const leftTeam = displayText(left.teamName || '');
        const rightTeam = displayText(right.teamName || '');
        const teamCompare = leftTeam.localeCompare(rightTeam, 'ko');
        if (teamCompare !== 0) return teamCompare;
        return displayText(left.name).localeCompare(displayText(right.name), 'ko');
      });
  }, [entries, workers]);

  const dailyWageEntries = useMemo(
    () => entries.filter((entry) => isStrictDailyWageLabel(entry.salaryType)),
    [entries]
  );

  const serviceTeamEntries = useMemo(
    () => entries.filter((entry) => entry.salaryType === '용역팀'),
    [entries]
  );

  const activeBaseEntries = activeTab === 'service-team' ? serviceTeamEntries : dailyWageEntries;

  const teamOptions = useMemo<TeamOption[]>(
    () => buildTeamOptionsFromEntries(activeBaseEntries, teams),
    [activeBaseEntries, teams]
  );

  const statementTeamOptions = useMemo<TeamOption[]>(
    () => buildTeamOptionsFromEntries(dailyWageEntries, teams),
    [dailyWageEntries, teams]
  );

  const selectableTeams = useMemo(() => teamOptions.map((option) => ({
    id: option.key,
    name: option.name,
    color: option.team?.color,
  })), [teamOptions]);

  const handleTeamSelect = useCallback((teamId: string | null) => {
    setSelectedTeamKey(teamId || 'ALL');
  }, []);

  // 청구서와 다른 시트가 항상 같은 팀 선택을 사용한다.
  const statementTeamKey = statementContext
    ? String(teams.find(team => team.id === statementContext.teamId || team.legacyId === statementContext.teamId)?.id || statementContext.teamId)
    : statementTeamOptions.some((option) => option.key === selectedTeamKey)
    ? selectedTeamKey
    : '';
  const showWorkerMemos = !statementPreview;
  // A new month renders once with the previous month's rows before loadData starts.
  const memoTeamKey = showWorkerMemos && activeTab === 'statement' && !loading && entriesMonth === month
    ? statementTeamKey : '';
  const statementMemos = useDailyAdvanceStatementMemos(month, memoTeamKey);
  const statementMemoPending = showWorkerMemos && Boolean(statementTeamKey) && statementMemos.workerStatus !== 'ready';

  useEffect(() => {
    // 청구서는 공통 선택기가 회사 공통 순서의 첫 팀을 선택한다.
    if (statementPreview || activeTab === 'statement') return;
    if (selectedTeamKey !== 'ALL' && !teamOptions.some((option) => option.key === selectedTeamKey)) {
      setSelectedTeamKey('ALL');
    }
  }, [activeTab, selectedTeamKey, teamOptions, statementPreview]);

  const filteredEntries = useMemo(() => {
    let result = activeBaseEntries;

    if (statementPreview) {
      result = result.filter(entry => entry.teamKey === statementTeamKey && entry.date.startsWith(`${month}-`));
    } else if (selectedTeamKey !== 'ALL') {
      result = result.filter((entry) => entry.teamKey === selectedTeamKey);
    }
    return result;
  }, [activeBaseEntries, selectedTeamKey, statementPreview, statementTeamKey, month]);

  const getEntryManDay = useCallback(
    (entry: WorkbookEntry): number => {
      const draftValue = manDayDrafts[entry.key];
      return draftValue === undefined ? entry.manDay : toNumber(draftValue);
    },
    [manDayDrafts]
  );

  const allWorkerMasterRows = useMemo<WorkerMasterRow[]>(() => {
    const workerIds = new Set(filteredEntries.map(e => e.workerId));
    
    return dailyWageWorkers
      .filter(w => workerIds.has(resolveWorkerStableId(w)))
      .map((worker) => {
        const workerId = resolveWorkerStableId(worker);
        const workerEntries = filteredEntries.filter((entry) => entry.workerId === workerId);
        const profile = profiles[workerId];
        const latestWorkerEntry = workerEntries[workerEntries.length - 1];
        const claimUnitPrice = getDefaultClaimUnitPrice(
          toNumber(latestWorkerEntry?.reportUnitPrice || worker.unitPrice || 0)
        );
        const memo = displayText(profile?.memo || '');
        const teamName = displayText(worker.teamName || workerEntries[0]?.teamName || '미지정팀');
        const teamKey =
          String(worker.teamId ?? '').trim() ||
          workerEntries[0]?.teamKey ||
          `unresolved:${normalizeTeamName(teamName || worker.name)}`;

        const isServiceTeam = teamOptions.find(t => t.key === teamKey)?.isServiceTeam;

        // 용역팀 소개비는 첫 근무일부터 근무일 기준 5일까지 일자당 60,000원만 반영한다.
        const totalManDay = workerEntries.reduce((sum, entry) => {
          const draftValue = manDayDrafts[entry.key];
          const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
          return sum + nextManDay;
        }, 0);
        let recruiterFee = 0;
        if (activeTab === 'service-team') {
          recruiterFee = workerEntries.reduce((sum, entry) => sum + entry.recruiterFee, 0);
        } else {
          recruiterFee = statementRecruiterFeeValues[buildStatementRecruiterFeeKey(month, teamKey, workerId)] || 0;
        }
        const actualTotal = workerEntries.reduce((sum, entry) => {
          const draftValue = manDayDrafts[entry.key];
          const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
          return sum + nextManDay * entry.actualUnitPrice;
        }, 0);
        const actualUnitPrice = totalManDay > 0
          ? Math.round(actualTotal / totalManDay)
          : getActualUnitPrice(toNumber(latestWorkerEntry?.reportUnitPrice || worker.unitPrice || 0));
        const claimTotal = workerEntries.reduce((sum, entry) => {
          const draftValue = manDayDrafts[entry.key];
          const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
          return sum + getReportAmountForEntry(entry, nextManDay);
        }, 0);

        return {
          workerId,
          teamKey,
          teamName,
          workerName: displayText(worker.name),
          salaryType: normalizeDailyAdvanceSalaryType(
            workerEntries[0]?.salaryType,
            worker.salaryModel,
            worker.payType
          ),
          idNumber: displayText(worker.idNumber || ''),
          address: displayText(worker.address || ''),
          contact: displayText(worker.contact || ''),
          bankName: displayText(worker.bankName || ''),
          accountNumber: displayText(worker.accountNumber || ''),
          accountHolder: displayText(worker.accountHolder || worker.name || ''),
          actualUnitPrice,
          claimUnitPrice,
          recruiterFee,
          memo,
          status: displayText(worker.status || ''),
          totalManDay,
          actualTotal,
          claimTotal,
          isServiceTeam,
        };
      });
  }, [dailyWageWorkers, filteredEntries, manDayDrafts, month, profiles, statementRecruiterFeeValues, teamOptions]);

  const workerMasterRows = allWorkerMasterRows;

  useEffect(() => {
    setProfileDrafts({});
  }, [month]);

  useEffect(() => {
    setProfileDrafts((prev) => {
      const nextDrafts: Record<string, WorkerProfileDraft> = { ...prev };
      allWorkerMasterRows.forEach((row) => {
        if (nextDrafts[row.workerId]) return;
        nextDrafts[row.workerId] = {
          claimUnitPrice: row.claimUnitPrice ? String(row.claimUnitPrice) : '',
          memo: row.memo || '',
        };
      });
      return nextDrafts;
    });
  }, [allWorkerMasterRows]);

  const profileBaselineDrafts = useMemo(() => {
    const nextDrafts: Record<string, WorkerProfileDraft> = {};
    allWorkerMasterRows.forEach((row) => {
      nextDrafts[row.workerId] = {
        claimUnitPrice: row.claimUnitPrice ? String(row.claimUnitPrice) : '',
        memo: row.memo || '',
      };
    });
    return nextDrafts;
  }, [allWorkerMasterRows]);

  const selectedDateEntries = useMemo(() => {
    return filteredEntries
      .filter((entry) => entry.date === selectedDate)
      .sort(compareEntriesByTeam);
  }, [filteredEntries, selectedDate]);

  const workbookStats = useMemo(() => {
    const totalManDay = filteredEntries.reduce((sum, entry) => {
      const draftValue = manDayDrafts[entry.key];
      const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
      return sum + nextManDay;
    }, 0);
    const totalActualAmount = filteredEntries.reduce((sum, entry) => {
      const draftValue = manDayDrafts[entry.key];
      const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
      return sum + nextManDay * entry.actualUnitPrice;
    }, 0);
    const totalClaimAmount = filteredEntries.reduce((sum, entry) => {
      const draftValue = manDayDrafts[entry.key];
      const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
      return sum + getReportAmountForEntry(entry, nextManDay);
    }, 0);
    const workerCount = new Set(filteredEntries.map((entry) => entry.workerId)).size;
    const teamCount = new Set(filteredEntries.map((entry) => entry.teamKey)).size;

    return {
      totalManDay,
      totalActualAmount,
      totalClaimAmount,
      workerCount,
      teamCount,
    };
  }, [filteredEntries, manDayDrafts]);

  const statementTeamOption = useMemo(
    () => statementTeamOptions.find((option) => option.key === statementTeamKey) || (statementContext ? {
      key: statementTeamKey,
      name: statementContext.teamName,
      team: teams.find(team => team.id === statementTeamKey) || null,
      isServiceTeam: false,
    } : null),
    [statementTeamKey, statementTeamOptions, statementContext, teams]
  );

  const statementEntries = useMemo(() => {
    if (!statementTeamKey) return [];
    return (servicePreview ? serviceTeamEntries : dailyWageEntries).filter(entry => entry.teamKey === statementTeamKey);
  }, [dailyWageEntries, serviceTeamEntries, servicePreview, statementTeamKey]);

  const statementLastDay = useMemo(() => monthToPeriod(month).lastDay, [month]);
  const statementDayNumbers = useMemo(
    () => Array.from({ length: statementLastDay }, (_, index) => index + 1),
    [statementLastDay]
  );
  const statementDayColumnStyle: React.CSSProperties = statementPreview
    ? { width: `${60 / statementLastDay}%` }
    : DAILY_ADVANCE_DAY_COLUMN_STYLE;

  const serviceRows = useMemo(() => buildDailyAdvanceServiceRows(filteredEntries, getEntryManDay), [filteredEntries, getEntryManDay]);

  const statementRows = useMemo(() => servicePreview ? serviceRows.map(row => ({
    workerId: row.workerId, workerName: row.workerName, idNumber: row.idNumber, address: '', salaryType: '용역팀',
    days: statementDayNumbers.map(day => row.entriesByDay[day]?.manDay || 0), totalManDay: row.totalManDay,
    recruiterFee: row.totalRecruiterFee, selectedAmount: row.totalClaimAmount,
    recruiterFeeDates: Object.values(row.entriesByDay).filter(entry => entry.recruiterFee > 0).map(entry => entry.date).sort()
  })) : buildDailyAdvanceStatementRows({
    entries: statementEntries, month, teamKey: statementTeamKey, lastDay: statementLastDay,
    recruiterFeeValues: statementRecruiterFeeValues, recruiterFeeDates: statementRecruiterFeeDates, manDayDrafts
  }), [manDayDrafts, month, statementEntries, statementLastDay, statementRecruiterFeeValues, statementRecruiterFeeDates, statementTeamKey, servicePreview, serviceRows, statementDayNumbers]);

  useLayoutEffect(() => {
    if (!statementPreview || loading || loadErrorMessage || loadWarningMessage) return;
    const viewport = statementViewportRef.current;
    const paper = activeTabCaptureRef.current;
    if (!viewport || !paper) return;
    const measure = () => {
      if (!viewport.clientWidth || !viewport.clientHeight) return;
      const width = Math.max(1000, viewport.clientWidth);
      const height = paper.offsetHeight;
      const scale = Math.floor(Math.min(1, viewport.clientWidth / width, viewport.clientHeight / Math.max(1, height)) * 10000) / 10000;
      setStatementLayout(previous => previous.width === width && previous.height === height && previous.scale === scale
        ? previous : { width, height, scale });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(viewport);
    observer?.observe(paper);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [statementPreview, loading, loadErrorMessage, loadWarningMessage, statementTeamKey]);

  const statementDailyTotals = useMemo(() => {
    const totals = Array.from({ length: statementLastDay }, () => 0);
    statementEntries.forEach((entry) => {
      const draftValue = manDayDrafts[entry.key];
      const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
      if (entry.day >= 1 && entry.day <= statementLastDay) {
        totals[entry.day - 1] += nextManDay;
      }
    });
    return totals;
  }, [manDayDrafts, statementEntries, statementLastDay]);

  const serviceTotals = useMemo(() => ({
    days: statementDayNumbers.map((day) =>
      serviceRows.reduce((sum, row) => sum + (row.entriesByDay[day]?.manDay || 0), 0)
    ),
    manDay: serviceRows.reduce((sum, row) => sum + row.totalManDay, 0),
    recruiterFee: serviceRows.reduce((sum, row) => sum + row.totalRecruiterFee, 0),
    invoiceAmount: serviceRows.reduce((sum, row) => sum + row.totalClaimAmount + row.totalRecruiterFee, 0),
  }), [serviceRows, statementDayNumbers]);

  const handleDownloadStatementExcel = useCallback(() => {
    if (statementMemoPending) return;
    if (statementRows.length === 0) {
      window.alert('엑셀로 다운로드할 청구서 데이터가 없습니다.');
      return;
    }

    const dayHeaders = statementDayNumbers.map((day) => `${day}`);
    const dayStartColumn = 2;
    const totalManDayColumn = dayStartColumn + statementDayNumbers.length;
    const recruiterFeeColumn = totalManDayColumn + 1;
    const amountColumn = recruiterFeeColumn + 1;
    const totalColumnCount = amountColumn + (showWorkerMemos ? 2 : 1);
    const dayColumns = statementDayNumbers.map((_, index) => dayStartColumn + index);
    const centerColumns = new Set([0, ...dayColumns]);
    const rightColumns = new Set([totalManDayColumn, recruiterFeeColumn, amountColumn]);
    const statementCompanyName = displayText(
      statementTeamOption?.team?.companyName ||
      statementEntries.find((entry) => displayText(entry.companyName))?.companyName ||
      '청연이엔지'
    );
    const statementTeamName = statementTeamOption?.name || statementEntries[0]?.teamName || '-';
    const statementPeriod = monthToPeriod(month);
    const statementPeriodLabel = statementPeriod.startDate && statementPeriod.endDate
      ? `${getMonthTitle(month)} (${statementPeriod.startDate} ~ ${statementPeriod.endDate})`
      : getMonthTitle(month);
    const titleRow = [
      `${statementCompanyName} / ${statementTeamName} / 청구기간: ${statementPeriodLabel}`,
      ...Array.from({ length: totalColumnCount - 1 }, () => ''),
    ];
    const rows: Array<Array<ExcelCellValue>> = [
      titleRow,
      [
        '번호',
        '이름',
        ...dayHeaders,
        '출역',
        '인력소개비',
        '청구금액',
        ...(showWorkerMemos ? ['청구메모'] : []),
      ],
      ...statementRows.map((row, index) => {
        const storageKey = buildStatementRecruiterFeeKey(month, statementTeamKey, row.workerId);
        const recruiterFeeDraft = statementRecruiterFeeDrafts[storageKey];
        const recruiterFee = recruiterFeeDraft === undefined
          ? row.recruiterFee
          : parseMoneyInput(recruiterFeeDraft);

        return [
          index + 1,
          row.workerName,
          ...row.days.map((value) => (value ? Number(value.toFixed(1)) : '-')),
          Number(row.totalManDay.toFixed(1)),
          recruiterFee ? Math.round(recruiterFee) : '',
          Math.round(row.selectedAmount + recruiterFee),
          ...(showWorkerMemos ? [statementMemos.workerMemos.get(row.workerId) ?? ''] : []),
        ];
      }),
      [
        '일자별 공수합계',
        '',
        ...statementDailyTotals.map((value) => (value ? Number(value.toFixed(1)) : '-')),
        Number(statementRows.reduce((sum, row) => sum + row.totalManDay, 0).toFixed(1)),
        Math.round(statementRows.reduce((sum, row) => {
          const storageKey = buildStatementRecruiterFeeKey(month, statementTeamKey, row.workerId);
          const recruiterFeeDraft = statementRecruiterFeeDrafts[storageKey];
          const recruiterFee = recruiterFeeDraft === undefined
            ? row.recruiterFee
            : parseMoneyInput(recruiterFeeDraft);
          return sum + recruiterFee;
        }, 0)),
        Math.round(statementRows.reduce((sum, row) => {
          const storageKey = buildStatementRecruiterFeeKey(month, statementTeamKey, row.workerId);
          const recruiterFeeDraft = statementRecruiterFeeDrafts[storageKey];
          const recruiterFee = recruiterFeeDraft === undefined
            ? row.recruiterFee
            : parseMoneyInput(recruiterFeeDraft);
          return sum + row.selectedAmount + recruiterFee;
        }, 0)),
        ...(showWorkerMemos ? [''] : []),
      ],
    ];

    downloadAoaAsExcel(
      `${month}_${statementTeamOption?.name || '청구서'}_${servicePreview ? '용역비청구서' : '청구서'}_${getTodayStamp()}`,
      '청구서',
      rows,
      [8, 16, ...statementDayNumbers.map(() => DAILY_ADVANCE_DAY_EXCEL_WIDTH), 9, 12, 14,
        ...(showWorkerMemos ? [STATEMENT_MEMO_EXCEL_WIDTH] : [])],
      {
        titleRowIndex: 0,
        headerRowIndex: 1,
        titleFill: COLORS.darkBrown,
        headerFill: COLORS.darkBrown,
        totalFill: COLORS.pink,
        bodyAlternateFill: '#FAF8EF',
        specialHeaderFills: {
          [recruiterFeeColumn]: COLORS.aqua,
          [amountColumn]: COLORS.wine,
        },
        centerColumns,
        rightColumns,
        moneyColumns: new Set([recruiterFeeColumn, amountColumn]),
        manDayColumns: new Set([...dayColumns, totalManDayColumn]),
        totalRowIndex: rows.length - 1,
        autoHeightRows: showWorkerMemos
          ? new Set(statementRows.flatMap((row, index) => statementMemos.workerMemos.get(row.workerId) ? [index + 2] : []))
          : undefined,
        merges: [
          {
            s: { r: 0, c: 0 },
            e: { r: 0, c: totalColumnCount - 1 },
          },
          {
            s: { r: rows.length - 1, c: 0 },
            e: { r: rows.length - 1, c: 1 },
          },
        ],
      }
    );
  }, [
    month,
    statementDailyTotals,
    statementDayNumbers,
    statementRecruiterFeeDrafts,
    statementRows,
    statementTeamKey,
    statementEntries,
    statementTeamOption?.name,
    statementTeamOption?.team?.companyName,
    servicePreview,
    showWorkerMemos,
    statementMemoPending,
    statementMemos.workerMemos,
  ]);

  const handleDownloadServiceTeamExcel = useCallback(() => {
    if (serviceRows.length === 0) {
      window.alert('엑셀로 다운로드할 용역팀 데이터가 없습니다.');
      return;
    }

    const dayHeaders = statementDayNumbers.map((day) => `${day}`);
    const dayStartColumn = 2;
    const totalManDayColumn = dayStartColumn + statementDayNumbers.length;
    const recruiterFeeColumn = totalManDayColumn + 1;
    const invoiceAmountColumn = recruiterFeeColumn + 1;
    const dayColumns = statementDayNumbers.map((_, index) => dayStartColumn + index);
    const highlightedCells = new Set<string>();
    const rows: Array<Array<ExcelCellValue>> = [
      ['팀명', '이름', ...dayHeaders, '총공수', '인력소개비', '청구금액', '비고'],
      ...serviceRows.map((row, rowIndex) => [
        row.teamName,
        row.workerName,
        ...statementDayNumbers.map((day, dayIndex) => {
          const entry = row.entriesByDay[day];
          if (entry?.recruiterFee && entry.recruiterFee > 0) {
            highlightedCells.add(`${rowIndex + 1}:${dayStartColumn + dayIndex}`);
          }
          const value = entry?.manDay || 0;
          return value ? Number(value.toFixed(1)) : '-';
        }),
        Number(row.totalManDay.toFixed(1)),
        Math.round(row.totalRecruiterFee),
        Math.round(row.totalClaimAmount + row.totalRecruiterFee),
        row.totalRecruiterFee > 0 ? `소개비 ${Math.round(row.totalRecruiterFee / SERVICE_RECRUITER_FEE_PER_DAY)}일분 포함` : '-',
      ]),
      [
        '일자별 공수합계',
        '',
        ...serviceTotals.days.map((value) => (value ? Number(value.toFixed(1)) : '-')),
        Number(serviceTotals.manDay.toFixed(1)),
        Math.round(serviceTotals.recruiterFee),
        Math.round(serviceTotals.invoiceAmount),
        '',
      ],
    ];

    downloadAoaAsExcel(
      `${month}_용역팀_정산_${getTodayStamp()}`,
      '용역팀',
      rows,
      [16, 16, ...statementDayNumbers.map(() => DAILY_ADVANCE_DAY_EXCEL_WIDTH), 10, 14, 14, 22],
      {
        headerFill: COLORS.blue,
        specialHeaderFills: {
          [recruiterFeeColumn]: COLORS.orange,
          [invoiceAmountColumn]: COLORS.wine,
        },
        specialColumnFills: {
          0: '#FAF8EF',
          [recruiterFeeColumn]: '#FFF7ED',
        },
        highlightedCells,
        highlightedCellFill: '#DBEAFE',
        centerColumns: new Set(dayColumns),
        rightColumns: new Set([totalManDayColumn, recruiterFeeColumn, invoiceAmountColumn]),
        moneyColumns: new Set([recruiterFeeColumn, invoiceAmountColumn]),
        manDayColumns: new Set([...dayColumns, totalManDayColumn]),
        totalRowIndex: rows.length - 1,
        totalFill: COLORS.pink,
        merges: [
          {
            s: { r: rows.length - 1, c: 0 },
            e: { r: rows.length - 1, c: 1 },
          },
        ],
        rowHeight: 30,
      }
    );
  }, [month, serviceRows, serviceTotals, statementDayNumbers]);

  const teamSummaryRows = useMemo(() => {
    const rowMap = new Map<string, { name: string; days: number[]; total: number }>();
    filteredEntries.forEach((entry) => {
      if (!rowMap.has(entry.teamKey)) {
        rowMap.set(entry.teamKey, {
          name: entry.teamName,
          days: Array.from({ length: statementLastDay }, () => 0),
          total: 0,
        });
      }
      const target = rowMap.get(entry.teamKey)!;
      const draftValue = manDayDrafts[entry.key];
      const nextManDay = draftValue === undefined ? entry.manDay : toNumber(draftValue);
      if (entry.day >= 1 && entry.day <= statementLastDay) {
        target.days[entry.day - 1] += nextManDay;
      }
      target.total += nextManDay;
    });

    return Array.from(rowMap.entries())
      .map(([teamKey, row]) => ({ teamKey, ...row }))
      .sort((left, right) => left.name.localeCompare(right.name, 'ko'));
  }, [filteredEntries, manDayDrafts, statementLastDay]);

  const teamSummaryTotals = useMemo(() => {
    const totals = Array.from({ length: statementLastDay }, () => 0);
    teamSummaryRows.forEach((row) => {
      row.days.forEach((value, index) => {
        totals[index] += value;
      });
    });
    return totals;
  }, [statementLastDay, teamSummaryRows]);

  const profileDirtyWorkerIds = useMemo(() => {
    return allWorkerMasterRows
      .filter((row) => {
        const draft = profileDrafts[row.workerId] || buildEmptyDraft();
        const baselineMemo = row.memo || '';
        return String(draft.memo ?? '') !== baselineMemo;
      })
      .map((row) => row.workerId);
  }, [allWorkerMasterRows, profileDrafts]);

  const handleManDayDraftChange = useCallback((entryKey: string, value: string) => {
    setManDayDrafts((prev) => ({
      ...prev,
      [entryKey]: value,
    }));
  }, []);

  const statementRecruiterFeeDirtyKeys = useMemo(() => {
    if (!statementTeamKey) return [] as string[];

    return statementRows
      .map((row) => buildStatementRecruiterFeeKey(month, statementTeamKey, row.workerId))
      .filter((storageKey) => {
        const draftValue = statementRecruiterFeeDrafts[storageKey];
        const baselineValue = statementRecruiterFeeValues[storageKey] || 0;
        const dateDraft = statementRecruiterFeeDateDrafts[storageKey];
        return (draftValue !== undefined && parseMoneyInput(draftValue) !== baselineValue)
          || (dateDraft !== undefined && JSON.stringify(dateDraft) !== JSON.stringify(statementRecruiterFeeDates[storageKey] || []));
      });
  }, [month, statementRecruiterFeeDrafts, statementRecruiterFeeValues, statementRecruiterFeeDateDrafts, statementRecruiterFeeDates, statementRows, statementTeamKey]);

  const handleStatementRecruiterFeeDraftChange = useCallback((storageKey: string, value: string) => {
    setStatementRecruiterFeeDrafts((prev) => ({
      ...prev,
      [storageKey]: value,
    }));
  }, []);

  const handleSaveStatementRecruiterFees = useCallback(async () => {
    if (!statementTeamKey) return;

    setSavingStatementRecruiterFees(true);
    try {
      const nextValues = { ...statementRecruiterFeeValues };
      const nextDates = { ...statementRecruiterFeeDates };
      const feesToSave: DailyAdvanceStatementRecruiterFee[] = [];
      const dirtyKeySet = new Set(statementRecruiterFeeDirtyKeys);

      statementRows.forEach((row) => {
        const storageKey = buildStatementRecruiterFeeKey(month, statementTeamKey, row.workerId);
        if (!dirtyKeySet.has(storageKey)) return;

        const draftValue = statementRecruiterFeeDrafts[storageKey];
        const nextValue = draftValue === undefined
          ? (statementRecruiterFeeValues[storageKey] || 0)
          : parseMoneyInput(draftValue);

        nextValues[storageKey] = Math.max(0, nextValue);
        nextDates[storageKey] = normalizeStatementRecruiterFeeDates(month, statementRecruiterFeeDateDrafts[storageKey] ?? statementRecruiterFeeDates[storageKey]);

        feesToSave.push({
          key: storageKey,
          month,
          teamKey: statementTeamKey,
          workerId: row.workerId,
          amount: nextValue,
          chargeDates: nextDates[storageKey],
        });
      });

      if (!feesToSave.length) {
        window.alert('변경된 청구서 인력소개비가 없습니다.');
        return;
      }

      await dailyAdvanceStatementRecruiterFeeService.saveFees(feesToSave);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(
          DAILY_ADVANCE_STATEMENT_RECRUITER_FEE_STORAGE_KEY,
          JSON.stringify(nextValues)
        );
      }
      setStatementRecruiterFeeValues(nextValues);
      setStatementRecruiterFeeDates(nextDates);
      setStatementRecruiterFeeDateDrafts(previous => {
        const next = { ...previous };
        feesToSave.forEach(fee => { if (fee.key) delete next[fee.key]; });
        return next;
      });
      setStatementRecruiterFeeDrafts((prev) => {
        const nextDrafts = { ...prev };
        feesToSave.forEach((fee) => {
          if (fee.key) delete nextDrafts[fee.key];
        });
        return nextDrafts;
      });
      toast.success('청구서 인력소개비를 저장했습니다.');
    } catch (error) {
      console.error('Failed to save statement recruiter fees:', error);
      const errorCode =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      const errorMessage = error instanceof Error ? error.message : String(error || '');
      const detail = errorCode || errorMessage;
      window.alert(`청구서 인력소개비 저장 중 오류가 발생했습니다.${detail ? ` (${detail})` : ''}`);
    } finally {
      setSavingStatementRecruiterFees(false);
    }
  }, [
    month,
    statementRecruiterFeeDirtyKeys,
    statementRecruiterFeeDrafts,
    statementRecruiterFeeValues,
    statementRecruiterFeeDates,
    statementRecruiterFeeDateDrafts,
    statementRows,
    statementTeamKey,
  ]);

  const handleProfileDraftChange = useCallback(
    (workerId: string, field: keyof WorkerProfileDraft, value: string) => {
      setProfileDrafts((prev) => ({
        ...prev,
        [workerId]: {
          ...(prev[workerId] || buildEmptyDraft()),
          [field]: value,
        },
      }));
    },
    []
  );

  const handleSaveProfiles = useCallback(async () => {
    const dirtyRows = allWorkerMasterRows.filter((row) => profileDirtyWorkerIds.includes(row.workerId));
    if (!dirtyRows.length) return;

    setSavingProfiles(true);
    try {
      await dailyAdvanceWorkbookProfileService.saveProfiles(
        dirtyRows.map((row) => {
          const draft = profileDrafts[row.workerId] || profileBaselineDrafts[row.workerId] || buildEmptyDraft();
          return {
            workerId: row.workerId,
            claimUnitPrice: row.claimUnitPrice,
            memo: String(draft.memo || '').trim(),
          };
        })
      );

      await loadData();
      toast.success('대납출력부 인원DB 수정사항을 저장했습니다.');
    } catch (error) {
      console.error('Failed to save daily advance workbook profiles:', error);
      window.alert('인원DB 수정 저장 중 오류가 발생했습니다.');
    } finally {
      setSavingProfiles(false);
    }
  }, [allWorkerMasterRows, loadData, profileBaselineDrafts, profileDirtyWorkerIds, profileDrafts]);

  const handleCopyActiveTab = useCallback(async () => {
    if (copyInFlightRef.current || (activeTab === 'statement' && statementMemoPending)) return;
    copyInFlightRef.current = true;

    const tabLabel = TAB_OPTIONS.find((tab) => tab.key === activeTab)?.label || '현재 탭';
    let copyStage: 'capture' | 'clipboard' = 'capture';
    let clipboardReservation: ImageClipboardWriteReservation | null = null;

    try {
      const captureRoot = activeTabCaptureRef.current;
      if (!captureRoot) {
        toast.error(`${tabLabel} 목록 화면을 찾지 못했습니다.`);
        return;
      }

      const clipboardWriter = getImageClipboardWriter();
      if (!clipboardWriter) {
        toast.error('이 브라우저에서는 이미지 클립보드 복사를 지원하지 않습니다. HTTPS 또는 localhost에서 다시 시도해 주세요.');
        return;
      }
      clipboardReservation = reserveImageClipboardWrite(clipboardWriter);

      setCopyingTab(activeTab);
      const captureBlob = activeTab === 'day-lookup'
        ? await withWorkbookCopyTimeout(
            canvasToPngBlob(renderDayLookupCanvas(captureRoot, getCaptureScale)),
            PNG_ENCODING_TIMEOUT_MS,
            'PNG 이미지 변환이 지연되었습니다. 다시 시도해 주세요.'
          )
        : await captureWorkbookTabToPng(captureRoot);
      copyStage = 'clipboard';

      if (clipboardReservation) {
        clipboardReservation.complete(captureBlob);
        try {
          await withWorkbookCopyTimeout(
            clipboardReservation.result,
            CLIPBOARD_WRITE_TIMEOUT_MS,
            '클립보드 저장 응답이 지연되어 중단했습니다. 브라우저 권한을 확인한 뒤 다시 시도해 주세요.'
          );
        } catch (error) {
          if (error instanceof WorkbookCopyTimeoutError) throw error;
          console.warn('Reserved image clipboard write failed, retrying with a rendered blob:', error);
          await withWorkbookCopyTimeout(
            writeImageBlobToClipboard(clipboardWriter, captureBlob),
            CLIPBOARD_WRITE_TIMEOUT_MS,
            '클립보드 저장 응답이 지연되어 중단했습니다. 브라우저 권한을 확인한 뒤 다시 시도해 주세요.'
          );
        }
      } else {
        await withWorkbookCopyTimeout(
          writeImageBlobToClipboard(clipboardWriter, captureBlob),
          CLIPBOARD_WRITE_TIMEOUT_MS,
          '클립보드 저장 응답이 지연되어 중단했습니다. 브라우저 권한을 확인한 뒤 다시 시도해 주세요.'
        );
      }
      toast.success(`${tabLabel} 목록 전체를 이미지로 클립보드에 복사했습니다.`);
    } catch (error) {
      clipboardReservation?.cancel(error);
      if (clipboardReservation) void clipboardReservation.result.catch(() => undefined);
      console.error(`Failed during daily advance workbook ${copyStage}:`, error);

      if (error instanceof WorkbookCopyTimeoutError) {
        toast.error(error.message);
      } else if (copyStage === 'capture') {
        toast.error(`${tabLabel} 화면 이미지를 생성하지 못했습니다. 목록 크기나 외부 이미지 상태를 확인해 주세요.`);
      } else {
        toast.error(`${tabLabel} 화면복사에 실패했습니다. 브라우저의 클립보드 권한을 확인해 주세요.`);
      }
    } finally {
      setCopyingTab(null);
      copyInFlightRef.current = false;
    }
  }, [activeTab, statementMemoPending]);

  const renderSheetTabs = () => (
    <div className="flex flex-wrap items-center gap-2 border-b border-[#d8cfb1] pb-3">
      <div className="flex min-w-0 flex-1 flex-wrap gap-2">
        {TAB_OPTIONS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              disabled={copyingTab !== null || (savingProfiles && tab.key === 'statement')}
              title={savingProfiles && tab.key === 'statement' ? '인원DB 저장이 끝나면 청구서를 열 수 있습니다.' : undefined}
              className={`rounded-md border px-3 py-2 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                active
                  ? 'border-[#4F6228] bg-[#4F6228] text-white'
                  : 'border-[#d7cfb5] bg-white text-[#4A452A] hover:border-[#948A54] hover:bg-[#fff9dd]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => void handleCopyActiveTab()}
        disabled={loading || copyingTab !== null || (activeTab === 'statement' && statementMemoPending)}
        data-html2canvas-ignore="true"
        title={`${TAB_OPTIONS.find((tab) => tab.key === activeTab)?.label || '현재 탭'} 목록 전체를 이미지로 복사`}
        className="inline-flex items-center gap-2 rounded-md border border-sky-600 bg-sky-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:border-sky-700 hover:bg-sky-700 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-300"
      >
        <FontAwesomeIcon icon={copyingTab === activeTab ? faSpinner : faCopy} spin={copyingTab === activeTab} />
        <span>{copyingTab === activeTab ? '복사 중...' : '화면복사'}</span>
      </button>
    </div>
  );


  const renderWorkersTab = () => (
    <div className="overflow-hidden rounded-xl border border-[#d5ccb0] bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-[#d5ccb0] bg-[#faf8ef] px-4 py-3">
        <div>
          <div className="text-sm font-black text-[#4A452A]">인원DB</div>
          <div className="text-xs text-slate-500">
            일당은 일보 작업자 단가에서 15,000원을 차감해 계산합니다. 청구금액은 일보 작업자금액 기준으로 계산합니다.
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleSaveProfiles()}
          disabled={savingProfiles || profileDirtyWorkerIds.length === 0}
          className="inline-flex items-center gap-2 rounded-md bg-[#4F6228] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#43541f] disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          <FontAwesomeIcon icon={savingProfiles ? faSpinner : faSave} spin={savingProfiles} />
          <span>
            수정 저장{profileDirtyWorkerIds.length > 0 ? ` (${profileDirtyWorkerIds.length})` : ''}
          </span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-[1480px] border-collapse text-sm">
          <thead>
            <tr style={{ backgroundColor: COLORS.olive }} className="text-white">
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">팀</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">이름</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">주민등록번호</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">급여구분</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">주소</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">연락처</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">은행명(예금주)</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">계좌번호</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">일당</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">청구단가</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">상태</th>
              <th className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">비고</th>
            </tr>
          </thead>
          <tbody>
            {workerMasterRows.length === 0 ? (
              <tr>
                <td colSpan={12} className="px-4 py-10 text-center text-sm text-slate-500">
                  표시할 일급제 작업자가 없습니다.
                </td>
              </tr>
            ) : (
              workerMasterRows.map((row) => {
                const draft = profileDrafts[row.workerId] || buildEmptyDraft();
                const isDirty = profileDirtyWorkerIds.includes(row.workerId);
                return (
                  <tr
                    key={row.workerId}
                    className={isDirty ? 'bg-[#fff7df]' : 'odd:bg-white even:bg-[#faf8ef]'}
                  >
                    <td className="border border-[#e3dcc4] px-3 py-2 align-middle text-center">{row.teamName}</td>
                    <td className="border border-[#e3dcc4] px-3 py-2 align-middle text-center">{row.workerName}</td>
                    <td className="border border-[#e3dcc4] px-3 py-2 align-middle text-center">{row.idNumber || '-'}</td>
                    <td className="border border-[#e3dcc4] px-3 py-2 align-middle text-center">{row.salaryType || '-'}</td>
                    <td className="border border-[#e3dcc4] px-3 py-2 align-middle">{row.address || '-'}</td>
                    <td className="border border-[#e3dcc4] px-3 py-2">{row.contact || '-'}</td>
                    <td className="border border-[#e3dcc4] px-3 py-2">
                      {row.bankName
                        ? `${row.bankName}${row.accountHolder ? ` (${row.accountHolder})` : ''}`
                        : '-'}
                    </td>
                    <td className="border border-[#e3dcc4] px-3 py-2">{row.accountNumber || '-'}</td>
                    <td className="border border-[#e3dcc4] px-3 py-2 text-right font-bold text-[#4A452A]">
                      {formatCurrency(row.actualUnitPrice)}
                    </td>
                    <td className="border border-[#e3dcc4] px-2 py-2">
                      <input
                        type="text"
                        value={row.claimUnitPrice ? String(row.claimUnitPrice) : ''}
                        readOnly
                        className="w-full cursor-not-allowed rounded border border-slate-200 bg-slate-50 px-2 py-1 text-right text-slate-600 outline-none"
                      />
                    </td>
                    <td className="border border-[#e3dcc4] px-3 py-2 text-center">
                      {row.status === '신규' ? (
                        <span className="rounded bg-rose-100 px-2 py-1 text-xs font-bold text-rose-700">
                          신규
                        </span>
                      ) : (
                        row.status || '-'
                      )}
                    </td>
                    <td className="border border-[#e3dcc4] px-2 py-2">
                      <input
                        type="text"
                        value={draft.memo}
                        onChange={(event) =>
                          handleProfileDraftChange(row.workerId, 'memo', event.target.value)
                        }
                        className="w-full rounded border border-[#d7cfb5] px-2 py-1 outline-none focus:border-[#948A54]"
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderTeamSummaryTab = () => (
    <div className="overflow-hidden rounded-xl border border-[#d5ccb0] bg-white shadow-sm">
      <div className="border-b border-[#d5ccb0] bg-[#faf8ef] px-4 py-3">
        <div className="text-sm font-black text-[#4A452A]">{getMonthTitle(month)} 팀별출력 현황</div>
        <div className="text-xs text-slate-500">
          작업팀별 출력 시트처럼 팀 단위 일자별 공수와 월 합계를 같이 봅니다.
        </div>
      </div>

      <div className="grid gap-px bg-[#d5ccb0] sm:grid-cols-3">
        <div className="px-4 py-3 text-white" style={{ backgroundColor: COLORS.red }}>
          <div className="text-xs font-bold opacity-80">팀 수</div>
          <div className="mt-1 text-xl font-black">{teamSummaryRows.length}</div>
        </div>
        <div className="px-4 py-3 text-[#4A452A]" style={{ backgroundColor: COLORS.brightYellow }}>
          <div className="text-xs font-bold opacity-80">총 공수</div>
          <div className="mt-1 text-xl font-black">
            {formatNumber(teamSummaryTotals.reduce((sum, value) => sum + value, 0))}
          </div>
        </div>
        <div className="bg-[#faf8ef] px-4 py-3">
          <div className="text-xs font-bold text-slate-500">조회월</div>
          <div className="mt-1 text-xl font-black text-[#4A452A]">{getMonthTitle(month)}</div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table
          className="table-fixed border-collapse text-sm"
          style={{ minWidth: 180 + statementDayNumbers.length * DAILY_ADVANCE_DAY_COLUMN_WIDTH + 92 }}
        >
          <colgroup>
            <col style={{ width: 180, minWidth: 180 }} />
            {statementDayNumbers.map((day) => (
              <col key={`team-summary-col-${day}`} style={DAILY_ADVANCE_DAY_COLUMN_STYLE} />
            ))}
            <col style={{ width: 92, minWidth: 92 }} />
          </colgroup>
          <thead>
            <tr style={{ backgroundColor: COLORS.goldBrown }} className="text-white">
              <th className="border border-[#d5ccb0] px-3 py-2 font-bold">팀명</th>
              {statementDayNumbers.map((day) => (
                <th
                  key={day}
                  className="date-header-cell border border-[#d5ccb0] px-0 py-2 text-center font-bold tabular-nums whitespace-nowrap"
                  style={{ ...DATE_HEADER_CELL_STYLE, ...DAILY_ADVANCE_DAY_COLUMN_STYLE }}
                >
                  {day}
                </th>
              ))}
              <th className="border border-[#d5ccb0] px-3 py-2 font-bold">합계</th>
            </tr>
          </thead>
          <tbody>
            {teamSummaryRows.length === 0 ? (
              <tr>
                <td
                  colSpan={statementDayNumbers.length + 2}
                  className="px-4 py-10 text-center text-sm text-slate-500"
                >
                  팀별 출력 데이터가 없습니다.
                </td>
              </tr>
            ) : (
              teamSummaryRows.map((row) => (
                <tr key={row.teamKey} className="odd:bg-white even:bg-[#faf8ef]">
                  <td className="border border-[#e3dcc4] px-3 py-2 font-semibold">{row.name}</td>
                  {row.days.map((value, index) => (
                    <td
                      key={`${row.teamKey}-${index}`}
                      className="border border-[#e3dcc4] px-0 py-2 text-center tabular-nums whitespace-nowrap"
                      style={DAILY_ADVANCE_DAY_COLUMN_STYLE}
                    >
                      {value ? formatNumber(value) : '-'}
                    </td>
                  ))}
                  <td className="border border-[#e3dcc4] px-3 py-2 text-right font-black text-[#4A452A]">
                    {formatNumber(row.total)}
                  </td>
                </tr>
              ))
            )}
            {teamSummaryRows.length > 0 && (
              <tr style={{ backgroundColor: COLORS.pink }}>
                <td className="border border-[#d5ccb0] px-3 py-2 font-black">일자별 합계</td>
                {teamSummaryTotals.map((value, index) => (
                  <td
                    key={`team-summary-total-${index}`}
                    className="border border-[#d5ccb0] px-0 py-2 text-center font-black tabular-nums whitespace-nowrap"
                    style={DAILY_ADVANCE_DAY_COLUMN_STYLE}
                  >
                    {value ? formatNumber(value) : '-'}
                  </td>
                ))}
                <td className="border border-[#d5ccb0] px-3 py-2 text-right font-black text-[#4A452A]">
                  {formatNumber(teamSummaryTotals.reduce((sum, value) => sum + value, 0))}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderStatementTab = () => !statementTeamKey ? (
    <div role="status" className="rounded-xl border border-dashed border-[#d5ccb0] bg-white px-4 py-12 text-center text-sm text-slate-500">
      {statementTeamOptions.length === 0
        ? '선택한 조회월에 청구서로 만들 데이터가 없습니다.'
        : '위 팀 필터에서 청구서를 확인할 팀을 선택해주세요.'}
    </div>
  ) : (
    <div className="overflow-hidden rounded-xl border border-[#d5ccb0] bg-white shadow-sm">
      <div className="border-b border-[#d5ccb0] px-4 py-4" style={{ backgroundColor: COLORS.paleYellow }}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="text-lg font-black text-[#4A452A]">
              {`${getMonthTitle(month)} ${statementTeamOption?.name || ''} ${servicePreview ? '용역비 청구서' : '청구서'}`.trim()}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {servicePreview ? '대납출력부 용역팀의 노무금액과 인력소개비를 구분한 청구서입니다. 소개비는 최초 5개 근무일에 하루 60,000원씩 자동 부과합니다.' : statementPreview ? '대납출력부의 일자별 공수·노무금액과 저장된 인력소개비를 포함한 팀 청구서입니다.' : '일보 작업자 단가 기준으로 노무금액을 계산하며, 인력소개비와 실제 청구한 발생일은 이 화면에서 지정 후 저장합니다.'}
            </div>
            {statementPreview && <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <div aria-label="노무비 합계"><dt className="text-xs text-slate-600">{servicePreview ? '용역비' : '일급제'} (소개비 제외)</dt><dd className="font-black text-slate-800">{formatCurrency(statementRows.reduce((sum, row) => sum + row.selectedAmount, 0))}원</dd></div>
              <div aria-label="인력소개비 합계"><dt className="text-xs text-slate-600">인력소개비 합계</dt><dd className="font-black text-amber-800">{formatCurrency(statementRows.reduce((sum, row) => sum + row.recruiterFee, 0))}원</dd></div>
              <div aria-label="청구금액 합계"><dt className="text-xs text-slate-600">청구금액 합계 (소개비 포함)</dt><dd className="font-black text-[#7a2c2c]">{formatCurrency(statementRows.reduce((sum, row) => sum + row.selectedAmount + row.recruiterFee, 0))}원</dd></div>
            </dl>}
          </div>

          {!statementPreview && <div className="flex flex-wrap items-center justify-end gap-2 rounded-lg border border-[#d5ccb0] bg-white px-3 py-3 shadow-sm">
            {!statementPreview && <button
              type="button"
              onClick={handleSaveStatementRecruiterFees}
              disabled={savingStatementRecruiterFees}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              인력소개비 저장{statementRecruiterFeeDirtyKeys.length > 0 ? ` (${statementRecruiterFeeDirtyKeys.length})` : ''}
            </button>}
            <button
              type="button"
              onClick={handleDownloadStatementExcel}
              disabled={statementMemoPending}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <FontAwesomeIcon icon={faDownload} />
              <span>엑셀 다운로드</span>
            </button>
          </div>}
        </div>
        {statementMemoPending && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-700" data-html2canvas-ignore="true">
            {statementMemos.workerStatus === 'error' ? (
              <>
                <p role="alert" className="text-red-700">작업자 청구메모를 불러오지 못했습니다.</p>
                <button type="button" className="min-h-[44px] font-bold underline" onClick={statementMemos.reloadWorkerMemos}>다시 불러오기</button>
              </>
            ) : <p role="status">작업자 청구메모를 불러오는 중입니다.</p>}
          </div>
        )}
      </div>

      <div className="border-b border-[#d5ccb0] p-4">
        <div className="team-workbook-statement-parties grid gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-[#d5ccb0] p-4" style={{ backgroundColor: COLORS.orange }}>
            <div className="text-xs font-bold text-[#4A452A]">회사</div>
            <div className="mt-2 text-base font-black text-[#1E1C11]">
              {statementTeamOption?.team?.companyName || statementContext?.companyName || filteredEntries.find(e => e.teamKey === statementTeamKey)?.companyName || '청연이엔지'}
            </div>
          </div>
          <div className="rounded-lg border border-[#d5ccb0] p-4" style={{ backgroundColor: COLORS.orange }}>
            <div className="text-xs font-bold text-[#4A452A]">팀명</div>
            <div className="mt-2 text-base font-black text-[#1E1C11]">{statementTeamOption?.name || '-'}</div>
          </div>
          <div className="rounded-lg border border-[#d5ccb0] p-4" style={{ backgroundColor: COLORS.orange }}>
            <div className="text-xs font-bold text-[#4A452A]">청구기간</div>
            <div className="mt-2 text-base font-black text-[#1E1C11]">{getMonthTitle(month)}</div>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table
          aria-label={servicePreview ? '용역비 청구 내역' : '팀 대납청구 내역'}
          className={`table-fixed border-collapse text-sm${statementPreview ? ' team-workbook-statement-table' : ''}`}
          style={statementPreview ? { width: '100%', minWidth: 900 } : { minWidth: 64 + 132 + statementDayNumbers.length * DAILY_ADVANCE_DAY_COLUMN_WIDTH + 92 + 132 + 148 + STATEMENT_MEMO_COLUMN_WIDTH }}
        >
          <colgroup>
            <col style={statementPreview ? { width: '4%' } : { width: 64, minWidth: 64 }} />
            <col style={statementPreview ? { width: '9%' } : { width: 132, minWidth: 132 }} />
            {statementDayNumbers.map((day) => (
              <col key={`statement-col-${day}`} style={statementDayColumnStyle} />
            ))}
            <col style={statementPreview ? { width: '5%' } : { width: 92, minWidth: 92 }} />
            <col style={statementPreview ? { width: '10%' } : { width: 132, minWidth: 132 }} />
            <col style={statementPreview ? { width: '12%' } : { width: 148, minWidth: 148 }} />
            {showWorkerMemos && <col style={{ width: STATEMENT_MEMO_COLUMN_WIDTH }} />}
          </colgroup>
          <thead>
            <tr style={{ backgroundColor: COLORS.darkBrown }} className="text-white">
              <th className="border border-[#d5ccb0] px-3 py-2 font-bold">번호</th>
              <th className="border border-[#d5ccb0] px-3 py-2 font-bold">이름</th>
              {statementDayNumbers.map((day) => (
                <th
                  key={day}
                  className="date-header-cell border border-[#d5ccb0] px-0 py-2 text-center font-bold tabular-nums whitespace-nowrap"
                  style={{ ...DATE_HEADER_CELL_STYLE, ...statementDayColumnStyle }}
                >
                  {day}
                </th>
              ))}
              <th className="border border-[#d5ccb0] px-3 py-2 font-bold">출역</th>
              <th className="border border-[#d5ccb0] px-3 py-2 font-bold" style={{ backgroundColor: COLORS.aqua }}>
                인력소개비
              </th>
              <th className="border border-[#d5ccb0] px-3 py-2 font-bold" style={{ backgroundColor: COLORS.wine }}>
                청구금액
              </th>
              {showWorkerMemos && <th className="border border-[#d5ccb0] px-3 py-2 text-left font-bold" scope="col">청구메모</th>}
            </tr>
          </thead>
          <tbody>
            {statementRows.length === 0 ? (
              <tr>
                <td
                  colSpan={statementDayNumbers.length + (showWorkerMemos ? 6 : 5)}
                  className="px-4 py-10 text-center text-sm text-slate-500"
                >
                  청구서로 만들 데이터가 없습니다.
                </td>
              </tr>
            ) : (
              statementRows.map((row, index) => {
                const storageKey = buildStatementRecruiterFeeKey(month, statementTeamKey, row.workerId);
                const recruiterFeeDraft = statementRecruiterFeeDrafts[storageKey];
                const recruiterFee = recruiterFeeDraft === undefined
                  ? row.recruiterFee
                  : parseMoneyInput(recruiterFeeDraft);
                const chargeDates = statementPreview ? row.recruiterFeeDates || [] : statementRecruiterFeeDateDrafts[storageKey] ?? row.recruiterFeeDates ?? [];
                const totalInvoiceAmount = row.selectedAmount + recruiterFee;
                const workerMemo = statementMemos.workerMemos.get(row.workerId) ?? '';

                return (
                  <React.Fragment key={row.workerId || row.workerName}><tr className="odd:bg-white even:bg-[#faf8ef]">
                    <td className="border border-[#e3dcc4] px-3 py-2 text-center">{index + 1}</td>
                    <td className="border border-[#e3dcc4] px-3 py-2 font-semibold">{row.workerName}</td>
                    {row.days.map((value, dayIndex) => (
                      <td
                        key={`${row.workerId}-${dayIndex}`}
                        className="border border-[#e3dcc4] px-0 py-2 text-center align-middle tabular-nums whitespace-nowrap"
                        style={statementDayColumnStyle}
                      >
                        {value ? formatNumber(value) : '-'}
                      </td>
                    ))}
                    <td className="border border-[#e3dcc4] px-3 py-2 text-right font-black text-[#4A452A]">
                      {formatNumber(row.totalManDay)}
                    </td>
                    <td className="border border-[#e3dcc4] px-2 py-2 text-right">
                      {statementPreview ? <span>{formatCurrency(recruiterFee)}</span> : <input
                        type="text"
                        value={recruiterFeeDraft ?? (recruiterFee ? String(recruiterFee) : '')}
                        onChange={(event) => handleStatementRecruiterFeeDraftChange(storageKey, event.target.value)}
                        className="w-full rounded border border-[#d7cfb5] px-2 py-1 text-right outline-none focus:border-[#948A54]"
                        placeholder="0"
                        aria-label={`${row.workerName} 인력소개비`}
                        disabled={savingStatementRecruiterFees}
                      />}
                      {statementPreview ? <div className="mt-1 text-[10px] text-slate-600" title={chargeDates.join(', ')}>{chargeDates.length ? `발생 ${chargeDates.length}일` : recruiterFee > 0 ? '발생일 미지정' : ''}</div>
                        : <button type="button" aria-label={`${row.workerName} 소개비 발생일 지정`} aria-expanded={feeDateEditorKey === storageKey}
                          disabled={savingStatementRecruiterFees} className="mt-1 rounded border border-sky-200 bg-sky-50 px-1 py-1 text-xs text-sky-800"
                          onClick={() => setFeeDateEditorKey(previous => previous === storageKey ? null : storageKey)}>{chargeDates.length ? `발생 ${chargeDates.length}일` : '발생일 지정'}</button>}
                    </td>
                    <td className="border border-[#e3dcc4] px-3 py-2 text-right font-black text-[#7a2c2c]">
                      {formatCurrency(totalInvoiceAmount)}
                    </td>
                    {showWorkerMemos && (
                      <td className="border border-[#e3dcc4] px-2 py-1.5 align-middle">
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{workerMemo}</span>
                          {!isDevPreviewFrame && row.workerId && (
                            <button
                              type="button"
                              aria-label={`${row.workerName} 청구메모 ${workerMemo ? '수정' : '입력'}`}
                              data-html2canvas-ignore="true"
                              disabled={statementMemoPending}
                              onClick={() => setMemoEditor({ month, teamKey: statementTeamKey, workerId: row.workerId, workerName: row.workerName })}
                              className="min-h-[44px] min-w-[44px] shrink-0 rounded border border-[#d7cfb5] bg-white px-2 text-xs font-bold text-[#4A452A] hover:bg-[#fff9dd] disabled:opacity-50"
                            >
                              {workerMemo ? <FontAwesomeIcon icon={faEdit} /> : '메모 입력'}
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                  {!statementPreview && feeDateEditorKey === storageKey && <ResponsiveDetailDialog open
                    title={`${row.workerName} 소개비 발생일`} description="소개비를 실제 청구한 날짜를 지정합니다."
                    onOpenChange={open => { if (!open) setFeeDateEditorKey(null); }}>
                    <StatementRecruiterFeeDates month={month} workerName={row.workerName} dates={chargeDates} disabled={savingStatementRecruiterFees}
                      onChange={dates => setStatementRecruiterFeeDateDrafts(previous => ({ ...previous, [storageKey]: dates }))} />
                    <div className="mt-3 text-right"><button type="button" className="rounded bg-sky-600 px-4 py-2 text-sm font-bold text-white" onClick={() => setFeeDateEditorKey(null)}>선택 완료</button></div>
                  </ResponsiveDetailDialog>}
                  </React.Fragment>
                );
              })
            )}
            {statementRows.length > 0 && (
              <tr style={{ backgroundColor: COLORS.pink }}>
                <td colSpan={2} className="border border-[#d5ccb0] px-3 py-2 font-black">
                  일자별 공수합계
                </td>
                {statementDailyTotals.map((value, index) => (
                  <td
                    key={`statement-total-${index}`}
                    className="border border-[#d5ccb0] px-0 py-2 text-center font-black tabular-nums whitespace-nowrap"
                    style={statementDayColumnStyle}
                  >
                    {value ? formatNumber(value) : '-'}
                  </td>
                ))}
                <td className="border border-[#d5ccb0] px-3 py-2 text-right font-black">
                  {formatNumber(statementRows.reduce((sum, row) => sum + row.totalManDay, 0))}
                </td>
                <td className="border border-[#d5ccb0] px-3 py-2 text-right font-black">
                  {formatCurrency(
                    statementRows.reduce((sum, row) => {
                      const storageKey = buildStatementRecruiterFeeKey(month, statementTeamKey, row.workerId);
                      const recruiterFeeDraft = statementRecruiterFeeDrafts[storageKey];
                      const recruiterFee = recruiterFeeDraft === undefined
                        ? row.recruiterFee
                        : parseMoneyInput(recruiterFeeDraft);
                      return sum + recruiterFee;
                    }, 0)
                  )}
                </td>
                <td className="border border-[#d5ccb0] px-3 py-2 text-right font-black">
                  {formatCurrency(statementRows.reduce((sum, row) => {
                    const storageKey = buildStatementRecruiterFeeKey(month, statementTeamKey, row.workerId);
                    const recruiterFeeDraft = statementRecruiterFeeDrafts[storageKey];
                    const recruiterFee = recruiterFeeDraft === undefined
                      ? row.recruiterFee
                      : parseMoneyInput(recruiterFeeDraft);
                    return sum + row.selectedAmount + recruiterFee;
                  }, 0))}
                </td>
                {showWorkerMemos && <td className="border border-[#d5ccb0]" />}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderDailyWageTab = () => (
    <div className="overflow-hidden rounded-xl border border-[#d5ccb0] bg-white shadow-sm">
      <div className="border-b border-[#d5ccb0] bg-[#faf8ef] px-4 py-3">
        <div className="text-sm font-black text-[#4A452A]">일급제 인원 현황</div>
        <div className="text-xs text-slate-500">
          {getMonthTitle(month)} 기준 일급제 인원별 총공수, 실지급금, 청구금 현황
        </div>
      </div>
      <div className="grid gap-px bg-[#d5ccb0] sm:grid-cols-4">
        {[
          ['인원수', `${workerMasterRows.length}명`],
          ['총공수', formatNumber(workerMasterRows.reduce((s, r) => s + r.totalManDay, 0))],
          ['총 실지급금', formatCurrency(workerMasterRows.reduce((s, r) => s + r.actualTotal, 0))],
          ['총 청구금', formatCurrency(workerMasterRows.reduce((s, r) => s + r.claimTotal, 0))],
        ].map(([label, value]) => (
          <div key={label} className="bg-[#faf8ef] px-4 py-3">
            <div className="text-xs font-bold text-slate-500">{label}</div>
            <div className="mt-1 text-lg font-black text-[#4A452A]">{value}</div>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-[1100px] border-collapse text-sm">
          <thead>
            <tr style={{ backgroundColor: COLORS.olive }} className="text-white">
              {['번호', '팀', '이름', '총공수', '실지급금', '청구금', '일당', '청구단가', '인력소개비', '상태'].map((header) => (
                <th key={header} className="border border-[#d5ccb0] px-3 py-2 text-center font-bold">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {workerMasterRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-sm text-slate-500">
                  표시할 일급제 작업자가 없습니다.
                </td>
              </tr>
            ) : (
              workerMasterRows.map((row, index) => (
                <tr key={row.workerId} className="odd:bg-white even:bg-[#faf8ef]">
                  <td className="border border-[#e3dcc4] px-3 py-2 text-center">{index + 1}</td>
                  <td className="border border-[#e3dcc4] px-3 py-2 align-middle">
                    <span>{row.teamName}</span>
                    <span className="ml-2 text-xs text-slate-500 align-middle">[{row.salaryType}]</span>
                  </td>
                  <td className="border border-[#e3dcc4] px-3 py-2 font-semibold">{row.workerName}</td>
                  <td className="border border-[#e3dcc4] px-3 py-2 text-center font-bold">{formatNumber(row.totalManDay)}</td>
                  <td className="border border-[#e3dcc4] px-3 py-2 text-right font-bold text-[#4A452A]">
                    {formatCurrency(row.actualTotal)}
                  </td>
                  <td className="border border-[#e3dcc4] px-3 py-2 text-right font-bold text-sky-700">
                    {formatCurrency(row.claimTotal)}
                  </td>
                  <td className="border border-[#e3dcc4] px-3 py-2 text-right">{formatCurrency(row.actualUnitPrice)}</td>
                  <td className="border border-[#e3dcc4] px-3 py-2 text-right">{formatCurrency(row.claimUnitPrice)}</td>
                  <td className="border border-[#e3dcc4] px-3 py-2 text-right">
                    {row.recruiterFee ? formatCurrency(row.recruiterFee) : '-'}
                  </td>
                  <td className="border border-[#e3dcc4] px-3 py-2 text-center">
                    {row.status === '신규' ? (
                      <span className="rounded bg-rose-100 px-2 py-1 text-xs font-bold text-rose-700">신규</span>
                    ) : (
                      row.status || '-'
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderServiceTeamTab = () => {
    const serviceStickyHeaderStyle = {
      backgroundColor: COLORS.blue,
      height: '48px',
      minHeight: '48px',
    } as const;

    const serviceStickyCellStyle = {
      height: '48px',
      minHeight: '48px',
    } as const;

    return (
      <div className="overflow-hidden rounded-xl border border-[#d5ccb0] bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-[#d5ccb0] bg-blue-50 px-4 py-3 md:flex-row md:items-center md:justify-between">
          <div>
          <div className="text-sm font-black text-blue-900">용역팀 정산 관리 (인력소개비 자동계산)</div>
          <div className="text-xs text-blue-700">
            작업자별 첫 근무일부터 근무일 기준 5일간 일 60,000원, 최대 300,000원의 소개비를 자동 부과합니다.
          </div>
        </div>

          <button
            type="button"
            onClick={handleDownloadServiceTeamExcel}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700"
          >
            <FontAwesomeIcon icon={faDownload} />
            <span>엑셀 다운로드</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table
            className="table-fixed border-collapse text-sm"
            style={{ minWidth: 120 + 120 + statementDayNumbers.length * DAILY_ADVANCE_DAY_COLUMN_WIDTH + 92 + 132 + 148 + 180 }}
          >
            <colgroup>
              <col style={{ width: 120, minWidth: 120 }} />
              <col style={{ width: 120, minWidth: 120 }} />
              {statementDayNumbers.map((day) => (
                <col key={`service-col-${day}`} style={DAILY_ADVANCE_DAY_COLUMN_STYLE} />
              ))}
              <col style={{ width: 92, minWidth: 92 }} />
              <col style={{ width: 132, minWidth: 132 }} />
              <col style={{ width: 148, minWidth: 148 }} />
              <col style={{ width: 180, minWidth: 180 }} />
            </colgroup>
            <thead>
              <tr style={{ backgroundColor: COLORS.blue }} className="text-white">
                <th
                  className="h-12 w-[120px] min-w-[120px] max-w-[120px] border border-white/20 px-3 py-2 font-bold sticky left-0 z-10 align-middle whitespace-nowrap"
                  style={serviceStickyHeaderStyle}
                >
                  팀명
                </th>
                <th
                  className="h-12 w-[120px] min-w-[120px] max-w-[120px] border border-white/20 px-3 py-2 font-bold sticky left-[120px] z-10 align-middle whitespace-nowrap"
                  style={serviceStickyHeaderStyle}
                >
                  이름
                </th>
                {statementDayNumbers.map((day) => (
                  <th
                    key={day}
                    className="date-header-cell h-12 border border-white/20 px-0 py-2 text-center font-bold align-middle tabular-nums whitespace-nowrap"
                    style={{ ...DATE_HEADER_CELL_STYLE, ...DAILY_ADVANCE_DAY_COLUMN_STYLE }}
                  >
                    {day}
                  </th>
                ))}
                <th className="h-12 border border-white/20 px-3 py-2 font-bold text-center align-middle">총공수</th>
                <th className="h-12 border border-white/20 px-3 py-2 font-bold text-center align-middle" style={{ backgroundColor: COLORS.orange }}>인력소개비</th>
                <th className="h-12 border border-white/20 px-3 py-2 font-bold text-center align-middle" style={{ backgroundColor: COLORS.wine }}>청구금액</th>
                <th className="h-12 border border-white/20 px-3 py-2 font-bold text-center align-middle">비고</th>
              </tr>
            </thead>
            <tbody>
              {serviceRows.length === 0 ? (
                <tr>
                  <td colSpan={statementDayNumbers.length + 6} className="px-4 py-10 text-center text-sm text-slate-500">
                    용역팀 데이터가 없습니다. (팀 유형을 '용역'으로 설정해주세요)
                  </td>
                </tr>
              ) : (
                serviceRows.map((row) => (
                  <tr key={`${row.teamKey}__${row.workerId || normalizeText(row.workerName)}`} className="h-12 hover:bg-blue-50/30">
                    <td
                      className="h-12 w-[120px] min-w-[120px] max-w-[120px] border border-[#e3dcc4] px-3 py-2 font-bold text-[#4A452A] bg-[#faf8ef] sticky left-0 z-10 align-middle whitespace-nowrap"
                      style={serviceStickyCellStyle}
                    >
                      {row.teamName}
                    </td>
                    <td
                      className="h-12 w-[120px] min-w-[120px] max-w-[120px] border border-[#e3dcc4] px-3 py-2 font-semibold bg-white sticky left-[120px] z-10 align-middle whitespace-nowrap"
                      style={serviceStickyCellStyle}
                    >
                      {row.workerName}
                    </td>
                    {statementDayNumbers.map((day) => {
                      const entry = row.entriesByDay[day];
                      const isIntroFeeDay = !!entry && entry.recruiterFee > 0;
                      return (
                        <td
                          key={day}
                          className={`h-12 border border-[#e3dcc4] px-0 py-2 text-center align-middle tabular-nums whitespace-nowrap ${isIntroFeeDay ? 'bg-blue-100 font-bold text-blue-700' : ''}`}
                          style={DAILY_ADVANCE_DAY_COLUMN_STYLE}
                          title={isIntroFeeDay ? `누적 ${entry?.cumulativeCount}일차` : ''}
                        >
                          {entry ? formatNumber(entry.manDay) : '-'}
                        </td>
                      );
                    })}
                    <td className="h-12 border border-[#e3dcc4] px-3 py-2 text-right font-black align-middle">{formatNumber(row.totalManDay)}</td>
                    <td className="h-12 border border-[#e3dcc4] px-3 py-2 text-right font-black text-orange-600 bg-orange-50 align-middle">
                      {formatCurrency(row.totalRecruiterFee)}
                    </td>
                    <td className="h-12 border border-[#e3dcc4] px-3 py-2 text-right font-black text-[#7a2c2c] align-middle">
                      {formatCurrency(row.totalClaimAmount + row.totalRecruiterFee)}
                    </td>
                    <td className="h-12 border border-[#e3dcc4] px-3 py-2 text-xs text-slate-400 italic align-middle">
                      {row.totalRecruiterFee > 0 ? `소개비 ${Math.round(row.totalRecruiterFee / SERVICE_RECRUITER_FEE_PER_DAY)}일분 포함` : '-'}
                    </td>
                  </tr>
                ))
              )}
              {serviceRows.length > 0 && (
                <tr style={{ backgroundColor: COLORS.pink }}>
                  <td
                    colSpan={2}
                    className="h-12 border border-[#d5ccb0] px-3 py-2 font-black sticky left-0 z-10 align-middle whitespace-nowrap"
                    style={{ backgroundColor: COLORS.pink }}
                  >
                    일자별 공수합계
                  </td>
                  {serviceTotals.days.map((value, index) => (
                    <td
                      key={`service-total-${index}`}
                      className="h-12 border border-[#d5ccb0] px-0 py-2 text-center font-black align-middle tabular-nums whitespace-nowrap"
                      style={DAILY_ADVANCE_DAY_COLUMN_STYLE}
                    >
                      {value ? formatNumber(value) : '-'}
                    </td>
                  ))}
                  <td className="h-12 border border-[#d5ccb0] px-3 py-2 text-right font-black align-middle">
                    {formatNumber(serviceTotals.manDay)}
                  </td>
                  <td className="h-12 border border-[#d5ccb0] px-3 py-2 text-right font-black align-middle">
                    {formatCurrency(serviceTotals.recruiterFee)}
                  </td>
                  <td className="h-12 border border-[#d5ccb0] px-3 py-2 text-right font-black align-middle">
                    {formatCurrency(serviceTotals.invoiceAmount)}
                  </td>
                  <td className="h-12 border border-[#d5ccb0] px-3 py-2" />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderActiveTab = () => {
    switch (activeTab) {
      case 'workers':
        return renderWorkersTab();
      case 'team-summary':
        return renderTeamSummaryTab();
      case 'statement':
        return renderStatementTab();
      case 'day-lookup':
        return <DailyAdvanceDayLookup selectedDate={selectedDate} entries={selectedDateEntries}
          drafts={manDayDrafts} getEntryManDay={getEntryManDay} onManDayChange={handleManDayDraftChange}
          copying={copyingTab !== null} />;
      case 'daily-wage':
        return renderDailyWageTab();
      case 'service-team':
        return renderServiceTeamTab();
      default:
        return null;
    }
  };

  const summaryPanelClassName = isGoyunjungMode
    ? 'rounded-xl border border-white/50 bg-white/40 p-6 shadow-sm'
    : 'rounded-xl border border-[#d9cfb2] bg-white p-6 shadow-sm';

  const filterPanelClassName = isGoyunjungMode
    ? 'rounded-xl border border-white/50 bg-white/40 p-5 shadow-sm'
    : 'rounded-xl border border-[#d9cfb2] bg-white p-5 shadow-sm';

  const tabPanelClassName = isGoyunjungMode
    ? 'space-y-4 rounded-xl border border-white/45 bg-white/25 p-5 shadow-sm'
    : 'space-y-4 rounded-xl border border-[#d9cfb2] bg-[#fbf8ee] p-5 shadow-sm';

  const statementScale = statementFit ? statementLayout.scale : 1;
  if (statementPreview) return <section className="daily-advance-workbook team-workbook-statement-preview" aria-label="대납출력부 팀 청구서">
    <div className="team-workbook-statement-preview__toolbar">
      <button type="button" className="rounded-lg border bg-white px-3 py-2 text-sm font-bold" onClick={() => void loadData()} disabled={loading || copyingTab !== null}>새로고침</button>
      <button type="button" className="rounded-lg bg-sky-600 px-3 py-2 text-sm font-bold text-white" onClick={() => void handleCopyActiveTab()}
        disabled={loading || copyingTab !== null || Boolean(loadErrorMessage || loadWarningMessage) || !statementRows.length}>화면복사</button>
      <button type="button" className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white" onClick={handleDownloadStatementExcel} disabled={loading || Boolean(loadErrorMessage || loadWarningMessage)}>엑셀 다운로드</button>
      <button type="button" aria-pressed={statementFit} className="rounded-lg border bg-white px-3 py-2 text-sm font-bold" onClick={() => setStatementFit(true)}>전체 맞춤</button>
      <button type="button" aria-pressed={!statementFit} className="rounded-lg border bg-white px-3 py-2 text-sm font-bold" onClick={() => setStatementFit(false)}>100%</button>
      <span aria-label="청구서 배율" className="text-xs text-slate-600">{Math.round(statementScale * 100)}%</span>
    </div>
    {loading ? <p role="status" className="p-6 text-center">대납출력부 청구서를 만드는 중입니다.</p>
      : loadErrorMessage || loadWarningMessage ? <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{loadErrorMessage || loadWarningMessage} 새로고침 후 다시 확인해 주세요.</p>
        : <div ref={statementViewportRef} className="team-workbook-statement-preview__viewport" aria-label="청구서 표시 영역">
          <div className="team-workbook-statement-preview__canvas" style={{ width: statementLayout.width * statementScale, height: statementLayout.height * statementScale }}>
            <div ref={activeTabCaptureRef} data-daily-advance-capture-root="true" data-statement-preview-paper="true" className="team-workbook-statement-preview__paper"
              style={{ width: statementLayout.width, transform: `scale(${statementScale})` }}>{renderStatementTab()}</div>
          </div>
        </div>}
  </section>;

  return (
    <div className={`daily-advance-workbook relative min-h-screen overflow-x-hidden ${isGoyunjungMode ? 'goyunjung-mode' : ''}`}>
      <style>
        {`
          .daily-advance-workbook input,
          .daily-advance-workbook select,
          .daily-advance-workbook textarea {
            background-color: #FFFFFF !important;
            color: #1E1C11 !important;
            color-scheme: light;
          }

          .daily-advance-workbook input::placeholder,
          .daily-advance-workbook textarea::placeholder {
            color: #64748B !important;
          }

          .daily-advance-workbook input:disabled,
          .daily-advance-workbook select:disabled,
          .daily-advance-workbook textarea:disabled {
            background-color: #F1F5F9 !important;
            color: #64748B !important;
          }

          .daily-advance-workbook input[type="date"]::-webkit-calendar-picker-indicator,
          .daily-advance-workbook input[type="month"]::-webkit-calendar-picker-indicator {
            opacity: 0.72;
          }

          .goyunjung-mode table {
            background-color: transparent !important;
          }

          .goyunjung-mode .overflow-hidden.rounded-xl,
          .goyunjung-mode .overflow-x-auto,
          .goyunjung-mode table tbody {
            background-color: rgba(255, 255, 255, 0.16) !important;
          }

          .goyunjung-mode table thead tr,
          .goyunjung-mode table thead th {
            background-color: rgba(74, 69, 42, 0.64) !important;
          }

          .goyunjung-mode table thead th.date-header-cell {
            background-color: rgba(255, 255, 204, 0.82) !important;
            color: #4A452A !important;
          }

          .goyunjung-mode table thead tr.day-lookup-header-row,
          .goyunjung-mode table thead tr.day-lookup-header-row th {
            background-color: rgba(79, 98, 40, 0.78) !important;
          }

          .goyunjung-mode table tbody tr,
          .goyunjung-mode table tbody td {
            background-color: rgba(255, 255, 255, 0.34) !important;
          }

          .goyunjung-mode table tbody tr:nth-child(even) td {
            background-color: rgba(250, 248, 239, 0.24) !important;
          }

          .goyunjung-mode table tbody tr:hover td {
            background-color: rgba(255, 255, 255, 0.48) !important;
          }

          .goyunjung-mode table input {
            background-color: rgba(255, 255, 255, 0.58) !important;
          }

          @keyframes goyunjungBackgroundFadeIn {
            from { opacity: 0; transform: scale(1.015); }
            to { opacity: 0.9; transform: scale(1); }
          }

          @keyframes goyunjungBackgroundFadeOut {
            from { opacity: 0.9; transform: scale(1); }
            to { opacity: 0; transform: scale(1.015); }
          }

          .goyunjung-background-in {
            animation: goyunjungBackgroundFadeIn ${GOYUNJUNG_BACKGROUND_FADE_MS}ms ease-in-out forwards;
          }

          .goyunjung-background-out {
            animation: goyunjungBackgroundFadeOut ${GOYUNJUNG_BACKGROUND_FADE_MS}ms ease-in-out forwards;
          }
        `}
      </style>
      {isGoyunjungMode && (goyunjungBackgroundUrl || goyunjungPreviousBackgroundUrl) && (
        <>
          {goyunjungPreviousBackgroundUrl && (
            <div
              key={`previous-${goyunjungPreviousBackgroundUrl}`}
              className="goyunjung-background-out pointer-events-none absolute inset-0 bg-cover bg-center bg-fixed saturate-[1.08]"
              style={{ backgroundImage: `url("${goyunjungPreviousBackgroundUrl}")` }}
            />
          )}
          {goyunjungBackgroundUrl && (
            <div
              key={`current-${goyunjungBackgroundVersion}-${goyunjungBackgroundUrl}`}
              className="goyunjung-background-in pointer-events-none absolute inset-0 bg-cover bg-center bg-fixed saturate-[1.08]"
              style={{ backgroundImage: `url("${goyunjungBackgroundUrl}")` }}
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-white/10" />
        </>
      )}

      {/*
      {isGoyunjungMode && goyunjungBursts.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
          {goyunjungBursts.map((burst) => (
            <div key={burst.id} className="absolute inset-0">
              <div
                className="absolute w-[240px] max-w-[34vw] min-w-[180px] overflow-hidden rounded-[28px] border border-white/70 bg-white/18 shadow-[0_25px_80px_rgba(190,24,93,0.33)] backdrop-blur-md xl:w-[280px]"
                style={{
                  left: burst.position.left,
                  top: burst.position.top,
                  transform:
                    burst.position.align === 'left'
                      ? 'translate(0, 0)'
                      : burst.position.align === 'right'
                        ? 'translate(0, 0)'
                        : 'translate(-50%, 0)',
                  animation: 'goyunjungBurstCard 4.2s ease forwards',
                }}
              >
                <div className="bg-gradient-to-r from-rose-500/80 via-pink-500/75 to-fuchsia-500/80 px-4 py-2 text-center text-sm font-black tracking-[0.18em] text-white">
                  GOYUNJUNG MODE
                </div>
                <div className="bg-white/82 p-3">
                  <img
                    src={burst.imageUrl}
                    alt="고윤정"
                    className="h-[340px] w-full rounded-[20px] object-cover object-center shadow-lg"
                  />
                </div>
              </div>

              <div
                className={`absolute flex flex-col gap-3 px-2 ${
                  burst.position.align === 'left'
                    ? 'items-start'
                    : burst.position.align === 'right'
                      ? 'items-end'
                      : 'items-center'
                }`}
                style={{
                  left:
                    burst.position.align === 'left'
                      ? burst.position.left
                      : burst.position.align === 'right'
                        ? 'auto'
                        : burst.position.left,
                  right: burst.position.align === 'right' ? burst.position.left : 'auto',
                  top: `calc(${burst.position.top} + 360px)`,
                  width: burst.position.align === 'center' ? '70vw' : '260px',
                  maxWidth: '70vw',
                  transform: burst.position.align === 'center' ? 'translateX(-50%)' : 'none',
                }}
              >
                {burst.messages.map((message, index) => (
                  <div
                    key={`${burst.id}-message-${index}`}
                    className="rounded-full border border-white/70 bg-white/80 px-5 py-2 text-center text-sm font-black text-rose-700 shadow-[0_14px_40px_rgba(225,29,72,0.22)] backdrop-blur-md"
                    style={{
                      animation: 'goyunjungMessageFloat 3.2s ease forwards',
                      animationDelay: `${0.18 * index}s`,
                    }}
                  >
                    {message}
                  </div>
                ))}
              </div>

              {burst.hearts.map((heart) => (
                <div
                  key={heart.id}
                  className="absolute top-[56%] text-rose-500 drop-shadow-[0_6px_14px_rgba(244,63,94,0.35)]"
                  style={{
                    left: `${heart.left}%`,
                    fontSize: `${heart.size}px`,
                    animation: `goyunjungHeartBurst ${heart.duration}s ease-out forwards`,
                    animationDelay: `${heart.delay}s`,
                    ['--heart-drift' as string]: `${heart.drift}px`,
                  }}
                >
                  ♥
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      */}

      <div className="relative space-y-6">
        <div className={summaryPanelClassName}>
          <div className="flex flex-col gap-4 2xl:flex-row 2xl:items-start 2xl:justify-between">
            <div>
              <div className="text-2xl font-black text-[#4A452A]">대납출력부</div>
              <div className="mt-2 text-sm leading-6 text-slate-600">
                일급제 인원 기준으로 일자별 출역, 청구, 계좌 정보를 한 화면에서 관리합니다.
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#4A452A] px-3 py-1 text-xs font-bold text-white">
                급여구분
              </span>
              <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-700">
                일급제
              </span>
              <span className="text-xs font-medium text-slate-500">
                일급제 인원만 지급 대상으로 집계합니다.
              </span>
              <button
                type="button"
                onClick={() => setIsGoyunjungMode((prev) => !prev)}
                disabled={copyingTab !== null}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  isGoyunjungMode
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-[#d7cfb5] bg-white text-[#4A452A] hover:border-[#948A54]'
                }`}
              >
                <span>고윤정모드</span>
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    isGoyunjungMode ? 'bg-rose-500' : 'bg-slate-300'
                  }`}
                />
              </button>
              {isGoyunjungMode && (
                <button
                  type="button"
                  onClick={() => void applyRandomGoyunjungBackground()}
                  disabled={copyingTab !== null}
                  className="inline-flex items-center rounded-full border border-rose-200 bg-white/85 px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  배경 변경
                </button>
              )}
            </div>

            <div className="grid w-full gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:w-auto">
              {[
                {
                  label: '조회월',
                  value: getMonthTitle(month),
                  icon: faCalendarAlt,
                  bg: COLORS.paleBlue,
                },
                {
                  label: '작업자',
                  value: `${workbookStats.workerCount}명`,
                  icon: faUsers,
                  bg: COLORS.paleYellow,
                },
                {
                  label: '팀수',
                  value: `${workbookStats.teamCount}팀`,
                  icon: faBuilding,
                  bg: '#f5ebc8',
                },
                {
                  label: '총공수',
                  value: formatNumber(workbookStats.totalManDay),
                  icon: faTable,
                  bg: '#f4e0c2',
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="flex min-w-[140px] items-center gap-3 rounded-lg border border-[#d5ccb0] px-4 py-3"
                  style={{ backgroundColor: card.bg }}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/70 text-[#4A452A]">
                    <FontAwesomeIcon icon={card.icon} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-500">{card.label}</div>
                    <div className="text-lg font-black text-[#4A452A]">{card.value}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={filterPanelClassName}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 xl:grid-cols-[minmax(0,1fr)_160px_auto]">
            <WorkbookMonthPicker
              selectedDate={selectedDate}
              onChange={(date, unit) => {
                setSelectedDate(date);
                if (unit === 'day') setActiveTab('day-lookup');
              }}
              disabled={copyingTab !== null || savingProfiles || savingStatementRecruiterFees}
            />

            <label className="min-w-0 space-y-2 text-sm">
              <div className="font-bold text-[#4A452A]">일자</div>
              <input
                type="date"
                value={selectedDate}
                min={monthToPeriod(month).startDate}
                max={monthToPeriod(month).endDate}
                onChange={(event) => {
                  const date = event.target.value;
                  if (date && event.target.validity.valid) setSelectedDate(date);
                }}
                disabled={copyingTab !== null}
                className="w-full rounded-md border border-[#d7cfb5] px-3 py-2 outline-none focus:border-[#948A54]"
              />
            </label>

            <div className="flex items-end justify-end">
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading || copyingTab !== null}
                className="inline-flex items-center gap-2 rounded-md bg-[#4A452A] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#3a361f] disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <FontAwesomeIcon icon={loading ? faSpinner : faSearch} spin={loading} />
                <span>새로고침</span>
              </button>
            </div>
          </div>

          <fieldset disabled={copyingTab !== null} className="mt-4 min-w-0">
            <CompanyTeamSelector
              internalTeams={selectableTeams}
              selectedTeamId={selectedTeamKey === 'ALL' ? '' : selectedTeamKey}
              onChange={handleTeamSelect}
              onMissingSelection={handleTeamSelect}
              allowAllTeams={activeTab !== 'statement'}
              ariaLabel="팀 필터"
              appearance="advance"
              compact
            />
          </fieldset>
          {activeTab === 'statement' && (
            <p className="mt-2 text-xs text-slate-500">선택한 팀의 청구서를 표시합니다. 팀을 바꾸면 청구서와 엑셀 다운로드에 함께 적용됩니다.</p>
          )}

          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <div className="rounded-lg border border-[#d7cfb5] px-4 py-3 text-sm text-slate-600">
              실지급금은 일당 기준, 노무청구금은 일보 작업자금액(작업자 단가) 기준으로 계산합니다.
            </div>

            <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
              <div className="font-bold">급여구분</div>
              <div className="mt-1">일급제만 지급 대상으로 집계합니다.</div>
            </div>
          </div>

          {loadErrorMessage && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">
              {loadErrorMessage}
            </div>
          )}

          {loadWarningMessage && !loadErrorMessage && (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800" role="status">
              {loadWarningMessage}
            </div>
          )}
        </div>

        <div className={tabPanelClassName}>
          {renderSheetTabs()}
          {loading ? (
            <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-dashed border-[#d5ccb0] bg-white">
              <div className="flex items-center gap-3 text-sm font-bold text-[#4A452A]">
                <FontAwesomeIcon icon={faSpinner} spin />
                <span>대납출력부 데이터를 불러오는 중입니다.</span>
              </div>
            </div>
          ) : (
            <div ref={activeTabCaptureRef} data-daily-advance-capture-root="true">
              {renderActiveTab()}
            </div>
          )}
          {memoTeamKey && statementTeamOption && (
            <DailyAdvanceStatementTeamMemo
              key={`${month}:${memoTeamKey}`}
              month={month}
              teamKey={memoTeamKey}
              teamName={statementTeamOption.name}
              linked={Boolean(statementTeamOption.team)}
              result={statementMemos.teamMemo}
              onReload={statementMemos.reloadTeamMemo}
            />
          )}
          <DailyAdvanceStatementMemo
            editor={memoEditor && activeTab === 'statement' && memoEditor.month === month && memoEditor.teamKey === statementTeamKey
              ? { ...memoEditor, initialMemo: statementMemos.workerMemos.get(memoEditor.workerId) ?? '' }
              : null}
            onClose={() => setMemoEditor(null)}
            onMemoChange={statementMemos.updateWorkerMemo}
            onSaved={() => toast.success('청구메모를 저장했습니다.')}
          />
        </div>
      </div>
    </div>
  );
};

export default DailyAdvanceWorkbookPage;
