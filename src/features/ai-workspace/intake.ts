export type IntakeKind = 'receipt' | 'worker';
export type Options = {
  teams: { id: string; name: string; type: string }[];
  categories: { id: string; label: string }[];
  company?: { id: string; name: string };
};
export type Values = Record<string, string | number>;
export type Draft = { draftId: string; expiresMs: number; revision: number; values: Values; warnings: string[]; model: string };
export type Review = { revision: number; confirmation: string; values: Values };
export type Upload = { contentType: string; base64: string };
export const intakeLabel = { receipt: '영수증 경비입력', worker: '신분증 작업자 등록' };
export function intakeIntent(input: string): IntakeKind | undefined {
  const q = input.replace(/\s/g, '');
  if (/조회|삭제|취소|어떻게|보여|내역|누락|잔액/.test(q)) return undefined;
  if (/영수증|경비(입력|등록|추가|접수)/.test(q)) return 'receipt';
  if (/신분증|(근로자|작업자|인력)(신규)?(추가|등록|입력)/.test(q)) return 'worker';
  return undefined;
}
export function documentUpload(file: File): Promise<Upload> {
  if (!['image/jpeg', 'image/webp', 'image/png', 'application/pdf'].includes(file.type) ||
      !file.size || file.size > 5 * 1024 * 1024) throw new Error('5MB 이하 JPG·PNG·WEBP 또는 PDF를 선택해 주세요.');
  const reader = new FileReader();
  return new Promise((resolve, reject) => {
    reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    reader.onload = () => resolve({ contentType: file.type, base64: String(reader.result).split(',')[1] });
    reader.readAsDataURL(file);
  });
}
export function formatReview(kind: IntakeKind, values: Values): [string, string][] {
  const labels: Record<string, string> = kind === 'receipt' ? {
    teamName: '사용팀', chargeToTeamName: '청구팀', date: '사용일', amount: '결제 금액',
    categoryLabel: '경비 구분', paymentMethod: '결제수단', description: '사용 내역', memo: '메모',
  } : {
    companyName: '소속회사', teamName: '소속팀', name: '성명', contact: '연락처', address: '주소',
    payType: '급여 구분', unitPrice: '단가', bankName: '은행', accountHolder: '예금주', accountNumber: '계좌번호',
  };
  return Object.entries(labels).map(([key, label]) => [label,
    ['amount', 'unitPrice'].includes(key) ? Number(values[key]).toLocaleString('ko-KR') + '원' : String(values[key] || '미입력')]);
}
