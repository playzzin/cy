import * as functions from 'firebase-functions/v1';
import { createHash } from 'crypto';
import { cleanWorkerText } from '../workerDocumentAnalysis';
import { validateExpenseReceipt } from '../teamExpenseRequests';
import { workerFields, workerPayroll } from '../teamWorkerRequests';

export type IntakeKind = 'receipt' | 'worker';
export type Upload = { contentType: string; base64: string };
export const digest = (input: string | Buffer) => createHash('sha256').update(input).digest('hex');
export function reject(code: functions.https.FunctionsErrorCode, message: string): never {
  throw new functions.https.HttpsError(code, message);
}
export function checkedId(id: unknown): string {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) reject('invalid-argument', '선택한 팀과 문서를 확인해 주세요.');
  return id;
}
export function intakeFile(file: Upload) {
  if (!file || typeof file.base64 !== 'string' || typeof file.contentType !== 'string') reject('invalid-argument', '첨부파일을 확인해 주세요.');
  const bytes = validateExpenseReceipt(file.contentType, file.base64);
  return { bytes, hash: digest(bytes), file: { contentType: file.contentType, base64: bytes.toString('base64') } };
}
function clean(value: unknown, max: number) {
  if (value != null && (typeof value !== 'string' || value.length > max)) reject('invalid-argument', '입력 길이를 확인해 주세요.');
  const text = cleanWorkerText(value, max);
  if (/\d{6}[-\s]?[1-8]\d{6}/.test(text)) reject('invalid-argument', '주민등록번호를 입력하지 마세요.');
  return text;
}
export function expenseFields(v: any) {
  const date = clean(v?.date, 10);
  const amount = v?.amount;
  const description = clean(v?.description, 200);
  const paymentMethod = clean(v?.paymentMethod, 20);
  const category = clean(v?.category, 128);
  if (!/^20\d\d-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)
    reject('invalid-argument', '사용일을 확인해 주세요.');
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000_000) reject('invalid-argument', '경비 금액은 1원부터 10억원까지 입력해 주세요.');
  if (!['현찰', '개인카드', '계좌이체'].includes(paymentMethod) || !description || !category) reject('invalid-argument', '결제수단·경비 구분·사용 내역을 확인해 주세요.');
  return { date, amount: amount as number, paymentMethod, category, description, memo: clean(v?.memo, 1000),
    teamId: checkedId(v?.teamId), chargeToTeamId: checkedId(v?.chargeToTeamId) };
}
export function newWorkerFields(v: any) {
  const fields = workerFields({ ...v, name: clean(v?.name, 80), address: clean(v?.address, 300),
    accountHolder: clean(v?.accountHolder, 80), bankName: clean(v?.bankName, 80) });
  return { ...fields, ...workerPayroll(v), teamId: checkedId(v?.teamId) };
}

export function assertReview(row: FirebaseFirestore.DocumentData, request: any, fingerprint: string) {
  if (request.confirmed !== true || !row.confirmation || row.confirmation !== request.confirmation ||
      row.reviewHash !== fingerprint || row.revision !== request.revision || !['review', 'registered'].includes(row.stage)) {
    reject('failed-precondition', '검토한 내용이 다르거나 승인 정보가 만료되었습니다. 다시 확인해 주세요.');
  }
}
