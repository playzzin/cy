import type {Report} from './operations';
import type {WorkbookLedgerEntry, WorkbookLedgerTenant} from '../../services/workbookLedgerService';

const amount=(n:number|null|undefined)=>n==null?'자료 없음':n.toLocaleString('ko-KR')+'원';
const delta=(n:number|null,a:number|null)=>n===null||a===null?'자료 없음':amount(n-a);
type Item={id:string; name:string; spec:string; qty:number|null;price:number|null;amount:number|null};
export type Snapshot={id:string;title:string;label:string;stamp:string;supplier:string;vat:string;subtotal:number|null;tax:number|null;total:number|null;items:Item[]};
export function compareEstimates(base:Snapshot,next:Snapshot):Report {
  if(base.id!==next.id) throw new Error('같은 견적서의 버전을 선택해 주세요.');
  const rows:string[][]=[];
  const add=(label:string,x?:string|number|null,y?:string|number|null,currency=false)=>{
    const show=(v?:string|number|null)=>typeof v==='number'&&currency?amount(v):String(v??'')||'미입력';
    if(x!==y) rows.push([label,show(x),show(y)]);
  };
  add('공급자',base.supplier,next.supplier);
  add('부가세 구분',base.vat,next.vat);
  add('공급가액',base.subtotal,next.subtotal,true);
  add('세액',base.tax,next.tax,true);
  add('합계',base.total,next.total,true);
  const map=(s:Snapshot)=>{
    const dict=new Map(s.items.map(item=>[item.id,item]));
    if(dict.size!==s.items.length) throw new Error('품목 ID가 중복되어 원본 확인이 필요합니다.');
    return dict;
  };
  const first=map(base),last=map(next);
  const describe=(i?:Item)=>i?[i.name,i.spec,(i.qty??'미입력')+' × '+amount(i.price),amount(i.amount)].filter(Boolean).join(' · '):'없음';
  for(const id of new Set([...first.keys(),...last.keys()])){
    const a=first.get(id),b=last.get(id);
    add(!a?'품목 추가':!b?'품목 제외':b.name+' 변경',describe(a),describe(b));
  }
  return {title:next.title+' · '+next.id,metrics:[['기준 합계',amount(base.total)],['대상 합계',amount(next.total)],['증감',delta(next.total,base.total)]],
    columns:['변경 항목',base.label,next.label],rows,note:'공급자 '+(base.supplier||'미입력')+' → '+(next.supplier||'미입력')+
      ' · 세액 '+amount(base.tax)+' → '+amount(next.tax)+' · 품목 ID가 없으면 같은 행 번호로 비교합니다. 발행·전송하지 않습니다.'};
}

export type Ledger={title:string;asOf:string;entries:WorkbookLedgerEntry[]};
export async function receivableReport(input:Ledger,tenant:WorkbookLedgerTenant):Promise<Report>{
  const {buildSummaryBaseRowsForTransaction}=await import('../../pages/taxinvoice/WorkbookLedgerModel');
  const {verifySiteRenameReceipts}=await import('../../pages/taxinvoice/utils/workbookSiteReceipts');
  const entries=await verifySiteRenameReceipts(input.entries.filter(e=>!e.deletedAt),input.asOf,async ids=>{
    const {workbookLedgerLogService}=await import('../../services/workbookLedgerLogService');
    return workbookLedgerLogService.getSiteChanges(tenant,ids);
  });
  const result=buildSummaryBaseRowsForTransaction(entries,'매출',input.asOf);
  const invoices=result.filter(r=>r.totalAmount>0);
  const rows:string[][]=[];
  const links=new Map<string,string[]>();
  const connected=(id:string,bill:string)=>links.set(id,[...(links.get(id)||[]),bill]);
  for(const bill of invoices){
    bill.settlementEntryIds.forEach(id=>connected(id,bill.id));
    bill.salesAdjustments?.forEach(a=>connected(a.id,bill.id));
    rows.push([bill.issueDate,'계산서',bill.id,amount(bill.totalAmount),amount(bill.outstandingAmount),
      [bill.siteName,bill.outstandingAmount?'미수':'완납','반영 '+amount(bill.settledAmount),bill.siteHistoryReceiptId?'현장명 변경 이력 대조':''].filter(Boolean).join(' · ')]);
  }
  let unlinked=0;
  for(const e of input.entries){
    if(!e.deletedAt&&e.totalAmount>=0&&!e.paymentAmount)continue;
    const kind=e.deletedAt?'취소·삭제':e.totalAmount<0?'감액 계산서':e.sourceType==='advanceUsage'?'선수금 사용':'입금';
    const matched=links.get(e.id||'')||[];
    const ref=e.matchedEntryId;
    const info=e.deletedAt?'현재 원장 제외':matched.length?'반영 → '+[...new Set(matched)].join(', '):'미배분·연결 확인';
    if(!e.deletedAt&&!matched.length)unlinked++;
    rows.push([e.date,kind,e.id||'—',amount(e.paymentAmount||e.totalAmount),'—',info+(ref?' · 지정 '+ref:'')]);
  }
  return {title:input.title,metrics:[['계산서',invoices.length+'건'],['완납',invoices.filter(r=>!r.outstandingAmount).length+'건'],
    ['미수 잔액',amount(invoices.reduce((v,r)=>v+r.outstandingAmount,0))],['연결 확인',unlinked+'건']],
    columns:['일자','유형','원본 ID','금액','남은 금액','연결 근거'],rows:rows.sort((a,b)=>a[0].localeCompare(b[0])),
    note:input.asOf+'까지의 거래를 현재 저장 상태로 계산합니다. 기준일 이후 수정·삭제 전 상태를 복원하거나 입금을 다시 연결하지 않습니다.'};
}
