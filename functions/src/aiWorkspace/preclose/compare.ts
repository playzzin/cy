import {BILLING_COLLECTIONS,billingAmount,billingIsPosted,BillingOrigin} from '../reconciliation';
import {supportSnapshotAmount} from '../settlementEvidence';
import {Team} from '../routines/logic';

export const groups={work:'공수',rate:'지원단가',bill:'청구',pay:'지급',papers:'서류',source:'정산 근거'};
export type Group=keyof typeof groups;
export type Finding={group:Group;label:string;saved:string;live:string;reason:string;refs?:string[]};
type Row=Record<string,any>;
export type Inputs={month:string;team:Team;doc:Row|null;reports:Row[];rates:Row|null;
  bills:{origin:BillingOrigin;row:Row&{id:string}}[];payroll:Row[];papers:Row[]};
const number=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<1e10;
const price=(n:unknown):n is number=>number(n)&&Number.isInteger(n);
const valid=(s:unknown):s is string=>typeof s==='string'&&!!s.trim();
const array=(rows:any):Row[]=>Array.isArray(rows)?rows.filter(r=>r&&typeof r==='object'):[];
const money=(n:number)=>n.toLocaleString('ko-KR')+'원';
const round=(n:number)=>Math.round(n*1000)/1000;
const work=(n:number)=>round(n)+'공수';
const billNames={card_billing:'카드',vehicle_billing:'차량',accommodation_billing:'숙소'};
const incoming='내부지원온곳',outgoing='내부지원간곳';

// These lab reports have a single company. Match the internal site, aggregate, team, bulk precedence.
function rate(r:Row|null,direction:string,id:string,site:string){
  if(!r)return null;
  const key=direction+'::'+id,agg=key+'::'+id,merged='merged::'+key;
  const values=[...[key,agg,merged].map(k=>r.supportSiteRates?.[k+'::'+site]),
    r.supportAggregateRates?.[agg],r.supportAggregateRates?.[merged],r.supportTeamRates?.[key],r.bulkSupportRate];
  return values.find(n=>price(n)&&n>0)??null;
}
function aggregate(){
  const map=new Map<string,number>();
  return {map,add:(id:string,n:number)=>map.set(id,round((map.get(id)||0)+n))};
}

export function compareTeam(input:Inputs){
  const {month,team,doc,reports,rates,payroll,bills,papers}=input;
  const issues:Finding[]=[];
  const add=(group:Group,label:string,saved:string,live:string,reason:string,refs?:string[])=>{
    issues.push({group,label,saved,live,reason,...(refs?.length?{refs}:{})});
  };
  const exists=!!doc&&doc.yearMonth===month&&doc.teamId===team.id&&
    ['sales','purchases','deductions'].every(k=>Array.isArray(doc[k])&&array(doc[k]).length===doc[k].length);
  const confirmed=exists&&typeof doc.confirmedAt==='string'&&Number.isFinite(Date.parse(doc.confirmedAt));
  const state=!exists||(!confirmed&&doc.confirmedAt!==null)?'unavailable':confirmed?'confirmed':'draft';
  const snapshot=exists?doc.sourceSnapshot:null;
  const snapshotOk=!!snapshot&&[1,2].includes(snapshot.version)&&Number.isFinite(Date.parse(snapshot.capturedAt))&&
    (!confirmed||Date.parse(snapshot.capturedAt)<=Date.parse(doc.confirmedAt))&&
    Array.isArray(snapshot.dailyReports)&&Array.isArray(snapshot.supportDetails);
  if(state==='unavailable'||!snapshotOk)add('source','저장 근거','확인 필요','대조 보류','정산 문서와 근거 저장 시점을 확인하세요.');
  const workers=new Set<string>(),reportIds=new Set<string>();
  const locations=new Map<string,string>();
  const recorded=aggregate(),actual=aggregate(),oldSupport=aggregate(),newSupport=aggregate();
  const oldPay=aggregate(),newPay=aggregate(),lines=aggregate();
  const names=new Map<string,string>();
  const oldPrices=new Map<string,Set<number>>(),newPrices=new Map<string,Set<number>>();
  const putRate=(map:Map<string,Set<number>>,k:string,v:number)=>{
    if(!map.has(k))map.set(k,new Set());map.get(k)!.add(v);
  };
  const key=(direction:string,site:string,counter:string)=>[direction,site,counter].join('|');
  const refs=new Set<string>();
  for(const r of reports){
    const target=r.responsibleTeamId||r.teamId;
    if(target!==team.id&&!array(r.workers).some(w=>w.teamId===team.id))continue;
    if(r.deletedAt||['cancelled','취소','deleted'].includes(r.status))continue;
    if(r.status!=='confirmed'||!valid(target)||!valid(r.siteId)||!valid(r.id)||reportIds.has(r.id)||
       !Array.isArray(r.workers)||!r.workers.length||!r.date?.startsWith?.(month+'-')){
      add('work','일보 상태','확인 필요','비교 제외','확정 여부와 현장·팀 연결을 확인하세요.');continue;
    }
    reportIds.add(r.id);
    const seen=new Set<string>();
    names.set(r.siteId,r.siteName||'현장');
    for(const [index,w] of r.workers.entries()){
      if(!valid(w?.teamId)||!valid(w?.workerId)||!number(w.manDay)||seen.has(w.workerId)){
        add('work','작업자 연결','확인 필요','비교 제외','일보의 중복·공수·소속을 확인하세요.');continue;
      }
      seen.add(w.workerId);
      if(!w.manDay)continue;
      if(w.teamId===team.id){
        workers.add(w.workerId);
        if(!locations.has(w.workerId))locations.set(w.workerId,r.date+' '+(r.siteName||'현장')+' 일보 '+(index+1)+'행');
      }
      if(target===team.id)actual.add(r.siteId,w.manDay);
      if(target===w.teamId||target!==team.id&&w.teamId!==team.id)continue;
      const direction=target===team.id?incoming:outgoing;
      const k=key(direction,r.siteId,target===team.id?w.teamId:target);
      names.set(k,names.get(r.siteId)+' · '+direction);
      newSupport.add(k,w.manDay);
      const p=rate(rates,direction,team.id,r.siteId);
      if(!p)add('rate',names.get(k)!,'저장 기준','단가 미확인','월별 지원단가 근거가 없어 현재 노임을 추정하지 않았습니다.');
      else{putRate(newPrices,k,p);newPay.add(k,supportSnapshotAmount(w.manDay,p));}
    }
  }
  if(exists){
    for(const line of [...doc.sales,...doc.purchases]){
      if(line.origin==='daily_report'&&line.source==='auto'){
        if(!valid(line.siteId)||!number(line.manDay))add('work','현장 공수','확인 필요','대조 보류','저장한 공수나 현장 연결을 확인하세요.');
        else{recorded.add(line.siteId,line.manDay);names.set(line.siteId,line.siteName||'현장');}
      }else if([incoming,outgoing].includes(line.origin)&&price(line.amount)){
        lines.add(key(line.origin,line.siteId,line.counterTeamId),line.amount);
      }else if(line.kind==='지원'||/지원/.test(line.origin))add('rate','지원 내역','확인 필요','대조 보류','지원 구분과 금액을 확인하세요.');
    }
  }
  if(snapshotOk){
    for(const r of array(snapshot.dailyReports))refs.add(r.reportId);
    if(refs.size!==snapshot.dailyReports.length||refs.size!==reportIds.size||[...refs].some(id=>!reportIds.has(id)))
      add('work','일보 구성',refs.size+'건',reportIds.size+'건','저장 당시와 현재의 일보 목록이 다릅니다.');
    const seen=new Set<string>();
    for(const s of snapshot.supportDetails){
      if(!valid(s?.id)||seen.has(s.id)||![incoming,outgoing].includes(s.direction)||!valid(s.siteId)||!valid(s.counterTeamId)||
        !number(s.manDay)||!price(s.unitPrice)||!s.unitPrice||s.amount!==supportSnapshotAmount(s.manDay,s.unitPrice)||
        !valid(s.date)||!s.date.startsWith(month+'-')){
        add('rate','지원 근거','확인 필요','대조 보류','지원 상세의 중복·단가·산식을 확인하세요.');continue;
      }
      seen.add(s.id);
      const k=key(s.direction,s.siteId,s.counterTeamId);
      names.set(k,(s.siteName||'현장')+' · '+s.direction);
      oldSupport.add(k,s.manDay);oldPay.add(k,s.amount);putRate(oldPrices,k,s.unitPrice);
    }
    for(const k of new Set([...recorded.map.keys(),...actual.map.keys(),...oldSupport.map.keys(),...newSupport.map.keys(),...lines.map.keys()])){
      const label=names.get(k)||'지원';
      const support=oldSupport.map.has(k)||newSupport.map.has(k)||lines.map.has(k);
      const old=(support?oldSupport:recorded).map.get(k)??0,live=(support?newSupport:actual).map.get(k)??0;
      if(old!==live)add('work',label,work(old),work(live),'저장 당시와 현재 일보의 공수가 다릅니다.');
      if(!support)continue;
      const prices=(p?:Set<number>)=>p?[...p].sort((a,b)=>a-b).map(money).join(' / '):'근거 없음';
      const before=prices(oldPrices.get(k)),after=prices(newPrices.get(k));
      if(before!==after&&newPrices.has(k))add('rate',label,before,after,'정산에 저장한 단가와 현재 적용 단가를 확인하세요.');
      if(lines.map.get(k)!==oldPay.map.get(k))add('rate',label+' · 저장본',money(lines.map.get(k)||0),'저장 근거 '+money(oldPay.map.get(k)||0),'지원 상세와 정산에 반영된 노임이 다릅니다.');
      else if(newPay.map.has(k)&&lines.map.get(k)!==newPay.map.get(k)&&before===after&&old===live)
        add('rate',label+' · 노임',money(lines.map.get(k)||0),money(newPay.map.get(k)!),'지원 노임 산출 근거를 확인하세요.');
    }
  }

  const attached=new Map<string,number[]>(),current=new Map<string,number>();
  for(const line of exists?doc.deductions:[]){
    if(!Object.hasOwn(BILLING_COLLECTIONS,line.origin))continue;
    const prefix=line.origin+':'+month+':';
    if(line.source!=='auto'||!valid(line.id)||!line.id.startsWith(prefix)||!price(line.amount)){
      add('bill','청구 연결','원본 확인','대조 보류','직접 연결된 청구 번호와 금액이 필요합니다.');continue;
    }
    attached.set(line.id,[...(attached.get(line.id)||[]),line.amount]);
  }
  for(const {origin,row} of bills){
    if(!billingIsPosted(row)||row.deletedAt||row.cancelledAt)continue;
    const k=origin+':'+month+':'+row.id;
    try{
      if(current.has(k))throw Error();
      current.set(k,billingAmount(row,origin));
    }catch{add('bill',billNames[origin],'금액 확인','대조 보류','청구 상세 또는 중복을 확인하세요.');}
  }
  for(const k of new Set([...attached.keys(),...current.keys()])){
    const list=attached.get(k)||[],now=current.get(k);
    const label=billNames[k.split(':')[0] as BillingOrigin]+' 청구';
    if(list.length>1)add('bill',label,list.length+'건','중복 확인','같은 청구가 여러 번 연결돼 있습니다.');
    else if(now===undefined)add('bill',label,money(list[0]),'확정분 없음','취소·귀속 변경 또는 연결 누락을 확인하세요.');
    else if(!list.length||list[0]!==now)add('bill',label,list.length?money(list[0]):'연결 없음',money(now),list.length?'현재 확정 청구액이 달라졌습니다.':'정산에 반영되지 않은 청구입니다.');
  }

  const amounts=new Map<string,number>(),problem=new Set<string>();
  const posted=payroll.filter(p=>['paid','confirmed'].includes(p.runStatus)&&!p.deletedAt);
  for(const p of posted)for(const row of array(p.rows)){
    const s=row.paymentSnapshot,id=row.workerId;
    if(!workers.has(id))continue;
    if(!s||s.workerId!==id||s.month!==month||!price(s.totalAmount)||row.netAmount!==s.totalAmount||
       row.isValid===false||s.isValid===false||amounts.has(id))problem.add(id);
    else amounts.set(id,s.totalAmount);
  }
  const missing:string[]=[],zero:string[]=[],papersMissing:string[]=[],unknown:string[]=[];
  let identity=0,bank=0;
  for(const id of workers){
    const ref=locations.get(id)!;
    if(!problem.has(id)){
      if(!amounts.has(id))missing.push(ref);
      else if(!amounts.get(id))zero.push(ref);
    }
    const files=papers.filter(p=>p.workerId===id);
    if(files.length!==1||typeof files[0].identity!=='boolean'||typeof files[0].bank!=='boolean')unknown.push(ref);
    else{
      if(!files[0].identity){identity++;papersMissing.push(ref+' · 신분증');}
      if(!files[0].bank){bank++;papersMissing.push(ref+' · 통장');}
    }
  }
  if(missing.length)add('pay','지급 행 누락 후보',workers.size+'명 근무',missing.length+'명 미확인','확정·지급 완료 급여에서 해당 작업자의 지급 행을 찾지 못했습니다. 실제 송금 여부는 별도 확인하세요.',missing);
  if(zero.length||problem.size)add('pay','지급액 검토','급여 원장',zero.length+'명 0원 · '+problem.size+'명 오류','0원·중복·귀속월·대상 또는 금액 불일치를 확인하세요.',[...zero,...Array.from(problem,id=>locations.get(id)!)]);
  if(papersMissing.length)add('papers','증빙 접수',workers.size+'명 대상','신분증 '+identity+'건 · 통장 '+bank+'건 누락','가상 접수대장의 누락 표시입니다. 파일 내용은 판독하지 않습니다.',papersMissing);
  if(unknown.length)add('papers','서류 근거','접수대장',unknown.length+'명 확인 필요','접수 근거가 없거나 중복돼 제출 여부를 단정할 수 없습니다.',unknown);
  return {id:team.id,name:team.name,state,at:snapshotOk?snapshot.capturedAt as string:'',
    confirmedAt:confirmed?doc.confirmedAt as string:'',reports:reportIds.size,workers:workers.size,bills:current.size,
    issues};
}
