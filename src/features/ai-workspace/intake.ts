export type IntakeKind = 'receipt' | 'worker';
export type Options = {
  teams: { id: string; name: string; type: string }[];
  categories: { id: string; label: string }[];
  company?: { id: string; name: string };
};
export type Values = Record<string, string | number>;
export type Draft = { draftId: string; expiresMs: number; revision: number; values: Values; warnings: string[]; model: string };
export type IntakeTicket={kind:IntakeKind;draftId:string;revision:number};
export type ReceiptCheck = { registered: boolean; id: string; matches?: boolean; values?: Values };
export type Review = { similar?: number; requestId?: string; revision: number; confirmation: string; values: Values };
export type Upload = { contentType: string; base64: string };
export const intakeLabel = { receipt: '영수증 경비입력', worker: '신분증 작업자 등록' };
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

const required = {
  receipt: {teamId:'사용팀',chargeToTeamId:'청구팀',date:'사용일',amount:'결제 금액',category:'경비 구분',paymentMethod:'결제수단',description:'사용 내역'},
  worker: {teamId:'소속팀',name:'성명',address:'주소',contact:'연락처',payType:'급여 구분',unitPrice:'단가'}
};
export function missingFields(kind:IntakeKind,values:Values) {
  const fields:Record<string,string>={...required[kind]};
  if(kind==='worker'&&(values.bankName||values.accountNumber||values.accountHolder))
    Object.assign(fields,{bankName:'은행',accountNumber:'계좌번호',accountHolder:'예금주'});
  return Object.entries(fields).filter(([key])=>!String(values[key]??'').trim()).map(([,name])=>name);
}

// Only resolve an explicit, unique team. A payer and a charge target are separate choices.
export function suggestedTeams(kind:IntakeKind,question:string,options:Options):Values {
  const hints:Values={};
  const q=question.normalize('NFKC').replace(/\s+/g,' ');
  const roles=kind==='worker'?[['teamId','소속팀']]:[['teamId','사용팀'],['chargeToTeamId','청구팀']];
  for (const [key,role] of roles) {
    const parts=q.split(role);
    if(parts.length!==2)continue;
    if(/제외|빼고|아니|말고|[0-9]팀\s*(?:또는|혹은|이나|와|과|\/)/.test(q))continue;
    const target=parts[1].replace(/^(?:은|는|을|를)?[ :,]*/,'');
    const found=options.teams.filter(t=>target.startsWith(t.name)&&/^(?:$|[ ,.]|으로|로)/.test(target.slice(t.name.length)));
    if(found.length===1)hints[key]=found[0].id;
  }
  return hints;
}

export function changedFields(kind:IntakeKind,original:Values,current:Values,options:Options){
  const labels:Record<string,string>={...required[kind],accountNumber:'계좌번호',accountHolder:'예금주',bankName:'은행'};
  const show=(key:string,value:string|number)=>{
    if(key==='category')return options.categories.find(c=>c.id===value)?.label||'미분류';
    if(key==='amount')return Number(value).toLocaleString('ko-KR')+'원';
    return String(value);
  };
  return Object.entries(original).filter(([key,v])=>v&&labels[key]&&String(current[key]??'')!==String(v))
    .map(([key,v])=>({label:labels[key],before:show(key,v),after:current[key]?show(key,current[key]):'미입력'}));
}
