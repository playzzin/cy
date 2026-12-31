import {Data, key, money, monthOf, need, numberOf, Result, Row, Source, statusOf, tenantName, text} from '../operations/common';

// A list row may be maintained manually. Its "ready" state never proves that an
// external issuance attempt failed. Only follow an explicit issue reference.
export function issueTenant(row:Row) {
  const owner=text(row.tenantKey)||text(row.tenant);
  const marker=text(row.isNew);
  if(text(row.tenantKey)&&text(row.tenant)&&text(row.tenantKey)!==text(row.tenant))return '';
  if(owner){
    if((marker==='다원'&&owner!=='dawon')||(marker==='청연'&&owner!=='cheongyeon'))return '';
    return ['cheongyeon','dawon'].includes(owner)?owner:'';
  }
  if(marker==='다원')return 'dawon';
  return ['신규','입력','청연'].includes(marker)?'cheongyeon':'';
}
export async function invoiceChoices(src:Source,data:Data){
  tenantName(data.tenant);
  const rows=await src.list('tax_invoice_issues',[['yearMonth','==',monthOf(data.month)]],
    ['tenantKey','tenant','isNew','recipient','supplyAmount','issueDate','deletedAt']);
  return rows.filter(r=>!r.deletedAt&&issueTenant(r)===data.tenant).map(r=>({
    id:r.id,label:[r.issueDate,r.recipient,r.id].filter(Boolean).join(' · '),amount:numberOf(r.supplyAmount)
  })).sort((a,b)=>a.label.localeCompare(b.label,'ko'));
}
export function invoiceResult(row:Row,data:Data,related:Row[]):Result {
  const name=tenantName(data.tenant);
  need(issueTenant(row)===data.tenant && row.yearMonth===monthOf(data.month),'선택한 사업자·월의 발행 원본을 확인해 주세요.');
  const entered=numberOf(data.amount),source=numberOf(row.supplyAmount);
  need(entered!==null&&Number.isSafeInteger(entered)&&entered!==0,'거래의 공급가액을 원 단위로 입력해 주세요.');
  const status=statusOf(row.issueStatus);
  const values:Record<string,string>={READY:'발행 준비',PENDING:'처리 대기',DEFERRED:'보류',ISSUED:'발행 표시',CANCELLED:'취소 표시',UNKNOWN:'응답 불명'};
  const mismatch=source!==entered;
  const ambiguous=related.length>1||related.some(r=>r.deletedAt||r.invoiceNum!==row.invoiceNum||
    (r.tenantKey&&r.tenantKey!==data.tenant)||(r.issueId&&r.issueId!==row.id)||
    (r.invoicerCorpNum&&row.invoicerCorpNum&&r.invoicerCorpNum!==row.invoicerCorpNum)||
    (r.supplyAmount!=null&&numberOf(r.supplyAmount)!==source));
  const verified=related.length===1&&!ambiguous&&statusOf(related[0].status)==='ISSUED';
  const uncertain=ambiguous||!!row.invoiceNum&&!verified||!values[status]||['UNKNOWN','PENDING'].includes(status)||
    ['UNKNOWN','TIMEOUT','PENDING'].includes(statusOf(row.responseStatus));
  const label=mismatch?'금액 불일치':uncertain?'상태 재확인 필요':
    verified||status==='ISSUED'?'발행 기록 있음':status==='READY'?'미발행 여부 수기 확인':'보류·취소 확인';
  return {title:[name,row.yearMonth,text(row.recipient),row.id].filter(Boolean).join(' · '),columns:['거래 ID','귀속 월','발행리스트','연결 발행 이력'],
    rows:[[row.id,row.yearMonth,values[status]||'상태 불명',ambiguous?'연결 확인 필요':verified?'발행 완료 기록':related.length?'상태 확인 필요':'확인된 기록 없음']],
    metrics:[['점검 결과',label],['원본 공급가',money(source)],['입력 공급가',money(entered)]],
    note:'ERP 저장 기록 기준입니다. '+(uncertain?'외부 응답이 불분명합니다. 원본을 다시 조회하고 발행처에서 상태를 확인하세요. ':
      '발행처에서 최종 상태를 확인하세요. ')+'자동 발행·재시도·전송은 하지 않습니다.'};
}
export async function invoiceCheck(src:Source,d:Data) {
  const row=await src.get('tax_invoice_issues',key(d.issue));
  need(row.yearMonth===monthOf(d.month)&&issueTenant(row)===d.tenant,'선택한 사업자·월의 발행 원본을 확인해 주세요.');
  const related=text(row.invoiceNum)?await src.list('taxInvoices',[['invoiceNum','==',text(row.invoiceNum)]],
    ['invoiceNum','status','tenantKey','invoicerCorpNum','issueId','supplyAmount','deletedAt'],20):[];
  return invoiceResult(row,d,related);
}
