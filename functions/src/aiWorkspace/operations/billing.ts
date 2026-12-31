import { accommodationParent, billingAmount, billingIsPosted } from '../reconciliation';
import { active, array, Data, dateOf, key, money, monthOf, need, numeric, object, Result, Row, Source, statusOf, tenantName, text } from './common';

const workbook = (tenant:string) => tenant === 'cheongyeon' ? 'sales_purchase_workbook_entries' : 'sales_purchase_workbook_entries_dawon';
const ledgerFields = ['transactionType','date','partnerName','partnerId','siteName','teamName','totalAmount','paymentAmount','matchedEntryId',
  'description','supplyAmount','taxAmount','sourceType','sourceId','appliedYear','appliedMonth','deletedAt','settlementRevision','updatedAt','createdAt'];
export async function partners(src:Source, tenant:string) {
  tenantName(tenant);
  const sales = await src.list(workbook(tenant),[['transactionType','==','매출']],['partnerName','partnerId'],10000);
  return [...new Set(sales.map(row=>text(row.partnerName)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko')).map(name=>({id:name,label:name}));
}

export async function receivable(src:Source, data:Data) {
  const tenant = text(data.tenant), name = tenantName(tenant), partner = text(data.partner);
  const asOf = dateOf(data.asOf);
  need(partner && partner.length <= 160, '조회할 거래처를 선택해 주세요.');
  const sales = (await src.list(workbook(tenant),[['partnerName','==',partner]], ledgerFields))
    .filter(r=>r.transactionType==='매출' && dateOf(r.date)<=asOf);
  need(sales.length,'기준일까지 해당 사업자의 매출 자료가 없습니다.');
  const ids = new Set(sales.map(r=>r.partnerId).filter(Boolean));
  need(ids.size<2,'이름이 같은 거래처가 여럿입니다. 원장에서 거래처 ID를 확인해 주세요.');
  // Return only the fields the ERP summary algorithm needs. The UI uses the same
  // buildSummaryBaseRowsForTransaction as the actual workbook, including legacy matches.
  const entries = sales.map(row=>({
    id:row.id,transactionType:'매출',partnerName:partner,siteName:text(row.siteName),teamName:text(row.teamName),
    date:row.date,totalAmount:numeric(row.totalAmount),paymentAmount:numeric(row.paymentAmount??0),
    matchedEntryId:text(row.matchedEntryId),sourceType:text(row.sourceType),sourceId:text(row.sourceId),
    supplyAmount:row.supplyAmount??0,taxAmount:row.taxAmount??0,appliedYear:row.appliedYear??null,appliedMonth:row.appliedMonth??null,
    deletedAt:row.deletedAt?(text(row.deletedAt)||'deleted'):'',settlementRevision:row.settlementRevision||0,
    updatedAt:text(row.updatedAt),createdAt:text(row.createdAt),description:text(row.description),
  }));
  return { title:name+' · '+partner, asOf, entries };
}

export function lodgingRows(bills:Row[], lines:Row[], closed:Set<string>, data:Data, end:string, title:string): Result {
  const effective = dateOf(data.effective);
  const oldTeam=key(data.oldTeam), newTeam=key(data.newTeam);
  need(oldTeam!==newTeam, '기존 팀과 새 팀이 같습니다.');
  const parents = new Map(bills.map(b=>[b.id,b]));
  const rows:string[][]=[];
  const totals = [0,0,0], counts=[0,0,0];
  for(const line of lines) {
    if (line.sourceAccommodationId!==data.room || line.cancelledAt || statusOf(line.status)==='CANCELLED') continue;
    const bill = parents.get(accommodationParent(line));
    need(bill,'청구 원본 문서를 확인할 수 없습니다.');
    if (statusOf(bill.status)==='CANCELLED') continue;
    const month=monthOf(bill.yearMonth);
    if (month<monthOf(data.startMonth) || month>monthOf(data.endMonth)) continue;
    const date=text(line.usageDate)||text(line.chargeDate);
    const locked=billingIsPosted(bill)||!!bill.confirmedAt||closed.has(month+'|'+bill.teamId);
    const eligible=bill.teamId===oldTeam && bill.issuedToType!=='worker' && line.sourceType==='utility_ledger';
    const applies=date ? dateOf(date)>=effective && date<=end : month>=effective.slice(0,7) && month<=end.slice(0,7);
    const uncertain=!date && ((month===effective.slice(0,7) && !effective.endsWith('-01')) || (month===end.slice(0,7)&&end!=='9999-12-31'));
    const blocked=closed.has(month+'|'+newTeam);
    const change=eligible && applies && !locked && !blocked && !uncertain && statusOf(bill.status)==='DRAFT';
    const index=locked ? 2 : change ? 0 : 1;
    const amount=numeric(line.amount);
    totals[index]+=amount; counts[index]++;
    const reason = locked?'확정 보존':!eligible?'타 팀·개인·수기 유지':!applies?'적용 기간 밖':uncertain?'일자 확인 필요':
      blocked?'새 팀 정산 마감':change?'변경 예정':'상태 확인 필요';
    rows.push([date||month,text(line.label)||line.targetField||line.id,money(amount),text(bill.teamName)||bill.teamId||'개인',change?text(data.newTeamName):'그대로',reason,bill.id]);
  }
  return {title,metrics:['변경 예정','유지','확정 보존'].map((label,i)=>[label,counts[i]+'건 · '+money(totals[i])]),
    columns:['귀속','항목','금액','현재','변경 후','판정','청구 ID'],rows:rows.sort((a,b)=>a[0].localeCompare(b[0])),
    note:'적용일 '+effective+' · 선택한 숙소의 기존 청구 항목 기준입니다. 월 중간 경계에 사용일이 없으면 보류합니다. 취소 건은 제외합니다.'};
}

export async function lodging(src:Source, data:Data) {
  const start=monthOf(data.startMonth), stop=monthOf(data.endMonth), day=dateOf(data.effective);
  need(start<=stop && Date.parse(stop+'-01')-Date.parse(start+'-01')<=366*86400000,'검토 기간을 1년 이내로 지정해 주세요.');
  const room=await src.get('accommodations',data.room);
  const old=await src.get('teams',data.oldTeam), next=await src.get('teams',data.newTeam);
  need(active(next),'현재 사용할 수 있는 팀으로 변경해 주세요.');
  const targets=await src.list('accommodation_billing_targets',[['accommodationId','==',room.id]]);
  const future=targets.map(r=>text(r.startDate)).filter(d=>d>day).sort()[0];
  const end=future ? new Date(Date.parse(dateOf(future))-86400000).toISOString().slice(0,10):'9999-12-31';
  const lines=await src.list('accommodation_billing_line_items',[['sourceAccommodationId','==',room.id]]);
  const parents=[...new Set(lines.map(accommodationParent))];
  need(parents.length<=250,'숙소 청구 자료가 많습니다. 숙소 관리에서 확인해 주세요.');
  const bills=parents.length ? (await src.tx.getAll(...parents.map(id=>src.db.collection('accommodation_billing_documents').doc(key(id))))).map(doc=>({ ...doc.data(),id:doc.id })) : [];
  const months=[...new Set(bills.map((b:Row)=>text(b.yearMonth)).filter(m=>m>=start&&m<=stop))];
  const closed=new Set<string>();
  for(const month of months) for(const team of [old.id,next.id]) {
    const row=await src.find('system_configs','team_settlement_'+monthOf(month)+'__'+team);
    if (!row) continue;
    const value=object(row.data);
    need(value.yearMonth===month,'팀 정산 원본의 귀속월을 확인해 주세요.');
    if (value.confirmedAt) closed.add(month+'|'+team);
  }
  return lodgingRows(bills, lines, closed, {...data,newTeamName:next.name},end,
    (text(room.name)||room.id)+' · '+old.name+' → '+next.name);
}

export function cardRows(records:Row[], bills:Row[], title:string):Result {
  const rows:string[][]=[];
  const paired=new Set<string>();
  let amount=0, flagged=0, cancelled=0, charged=0;
  const txs = records.filter(r=>!r.deletedAt);
  const isCancel=(r:Row)=>numeric(r.amount)<0||statusOf(r.status)==='CANCELLED'||!!r.cancelledAt;
  for (const cancel of txs.filter(isCancel)) {
    const ref=text(cancel.originalTransactionId)||text(cancel.cancelOf);
    const approval=text(cancel.approvalNumber);
    const matches=txs.filter(r=>r.id!==cancel.id && !paired.has(r.id) && numeric(r.amount)>0 &&
      (ref ? r.id===ref : !!approval && r.approvalNumber===approval && !isCancel(r)));
    const n=Math.abs(numeric(cancel.amount));
    if(matches.length===1 && numeric(matches[0].amount)===n) {
      paired.add(matches[0].id); paired.add(cancel.id); cancelled++;
      rows.push([text(cancel.date),'승인·취소 짝',money(n),'상계 완료']);
    }
  }
  for(const r of txs.filter(r=>!paired.has(r.id))) {
    const n=numeric(r.amount);
    if (isCancel(r)) {
      if(n<0) { amount+=n; flagged++; }
      else cancelled++;
      rows.push([text(r.date),'취소',money(n),n<0?'원승인 확인 필요':'승인 자체 취소']);
    } else {
      amount+=n;
      rows.push([text(r.date),'승인',money(n),'명세 포함']);
    }
  }
  for(const bill of bills.filter(b=>statusOf(b.status)!=='CANCELLED')) {
    const n=billingAmount(bill,'card_billing');
    charged+=n;
    if(!billingIsPosted(bill)) flagged++;
    rows.push([text(bill.yearMonth),'청구',money(n),billingIsPosted(bill)?'확정':'초안 포함']);
  }
  const delta=amount-charged;
  return {title,metrics:[['명세 순액',money(amount)],['청구 합계',money(charged)],['차이',money(delta)],['취소 처리',cancelled+'건']],
    note:'명세 순액에서 청구 합계를 뺀 값입니다. '+(delta?'금액 차이 확인 필요. ':'')+'취소 미연결·초안 '+flagged+'건. 카드번호는 표시하지 않습니다.',
    columns:['일자','구분','금액','점검 결과'],rows};
}
export async function cardCheck(src:Source, data:Data) {
  const month=monthOf(data.month), card=await src.get('cards',data.card);
  const company=await src.get('companies',data.company);
  need(card.companyId===company.id,'해당 사업자의 카드만 조회할 수 있습니다.');
  const load=async (name:string) => (await src.list(name,[['cardId','==',card.id]],[],5000))
    .filter(r=>r.yearMonth===month && (!r.companyId||r.companyId===company.id));
  return cardRows(await load('cardTransactions'),await load('cardBillings'),text(company.name)+' · '+month+' 카드 대조');
}
