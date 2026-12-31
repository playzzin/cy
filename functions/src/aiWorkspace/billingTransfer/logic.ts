import {billingIsPosted} from '../reconciliation';
import {guard} from '../routines/storage';
import {activeAt,Asset,Bill,Check,Conditions,Context,dayCount,endOf,key,Line,monthOf,nameOf,Period,shift,validDate} from './model';

type Unit={team:string;amount:number;start:string;end:string};
export type Entry={month:string;label:string;amount:number;reason:string;from:string;parts:Unit[];moved:number;
  state:'keep'|'fixed'|'move'|'split'|'hold'};
const protectedBill=(b:Bill)=>billingIsPosted(b)||!!(b.confirmedAt||b.paidAt||b.locked);
const sum=(rows:{amount:number}[])=>rows.reduce((n,r)=>n+r.amount,0);
const validWon=(x:number)=>Number.isSafeInteger(x)&&x>0&&x<=1e10;
const allowed=(a:Asset)=>a.kind==='room'?'utility_ledger':a.kind==='vehicle'?'vehicle_ledger':'card_ledger';
const byDate=(a:Period,b:Period)=>a.startDate.localeCompare(b.startDate);
const period=(p:Period,ctx:Context)=>({start:p.startDate,end:p.endDate,team:nameOf(ctx,p.teamId)});
const point=(l:Line,team:string):Unit=>({team,amount:l.amount,start:l.sourceStartDate||'',end:l.sourceEndDate||''});
const active=(b:Bill)=>b.status!=='CANCELLED'&&!b.cancelledAt;
const aggregate=(b:Bill)=>sum(b.lineItems.filter(l=>!l.cancelled));

function validate(a:Asset,ctx:Context){
  const team=(id:string)=>ctx.teams.some(t=>t.id===id);
  guard(a.history.length>0&&a.history.length<=16&&a.bills.length<=40&&a.sources.length<=64,'청구 이력의 범위를 확인하세요.');
  for(const [i,p] of a.history.entries()){
    guard(team(p.teamId)&&validDate(p.startDate)&&validDate(p.endDate)&&p.startDate<=p.endDate&&
      (!i||p.startDate>a.history[i-1].endDate),'청구팀 이력이 겹치거나 날짜가 올바르지 않습니다.');
  }
  const unique=(x:{id:string}[])=>x.every(i=>!!i.id)&&new Set(x.map(i=>i.id)).size===x.length;
  guard(unique(a.bills)&&unique(a.sources)&&unique(a.bills.flatMap(b=>b.lineItems)),'중복된 청구 또는 원장 번호가 있습니다.');
  for(const b of a.bills){
    guard(team(b.teamId)&&validDate(b.yearMonth+'-01')&&b.lineItems.length>0&&b.lineItems.length<=40&&
      b.lineItems.every(l=>validWon(l.amount))&&(!active(b)||aggregate(b)===b.totalAmount),'기존 청구 금액과 원장 합계가 다릅니다.');
  }
}

function linked(a:Asset,l:Line,month:string){
  const s=a.sources.find(v=>v.id===l.sourceId);
  if(!s||s.month!==month||s.field!==l.field||!validWon(s.amount))return false;
  const parts=a.bills.filter(active).flatMap(b=>b.lineItems).filter(p=>p.sourceId===s.id&&!p.cancelled);
  if(sum(parts)!==s.amount)return false;
  if(a.kind==='room'&&['rent','maintenance','internet','electricity','gas','water','other'].includes(s.field)||
    a.kind==='vehicle'&&l.type==='FIXED'&&s.field==='rent'){
    return !s.date&&l.sourceStartDate===month+'-01'&&l.sourceEndDate===endOf(month)&&parts.length===1;
  }
  return a.kind!=='room'&&s.field===(a.kind==='card'?'purchase':'expense')&&validDate(s.date)&&
    s.date.startsWith(month+'-')&&s.date===l.sourceStartDate&&s.date===l.sourceEndDate&&parts.length===1;
}

// Mirrors UtilityLedger's even allocation of rent/internet/maintenance and daily utilities,
// plus vehicleBillingService's inclusive fixed-fee segments with final won reconciliation.
function divide(a:Asset,l:Line,day:string){
  const leftDays=dayCount(l.sourceStartDate!,shift(day,-1)),total=dayCount(l.sourceStartDate!,l.sourceEndDate!);
  const fixed=a.kind==='room'&&['rent','maintenance','internet'].includes(l.field||'');
  const old=fixed?Math.ceil(l.amount/2):Math.round(l.amount*leftDays/total);
  return [{...l,split:true,id:l.id+'-a',amount:old,sourceEndDate:shift(day,-1)},
    {...l,split:true,id:l.id+'-b',amount:l.amount-old,sourceStartDate:day}] as const;
}

type RawChange={keep?:Line;send?:Line;entry:Entry};
function inspectLine(a:Asset,b:Bill,l:Line,c:Conditions,ctx:Context,limit:string):RawChange{
  const month=b.yearMonth,from=nameOf(ctx,b.teamId);
  const entry:Entry={month,from,label:l.label,amount:l.amount,parts:[point(l,from)],reason:'적용 기간 밖',state:'keep',moved:0};
  const keep=(reason:string,state:Entry['state']='keep'):RawChange=>({keep:l,entry:{...entry,reason,state}});
  const locked=protectedBill(b)||ctx.closed.has(key(month,b.teamId));
  const affects=month+'-01'<=limit&&endOf(month)>=c.day;
  if(b.issuedToType!=='team'||b.teamId!==c.from||l.sourceType!==allowed(a))
    return keep('개인·다른 팀·수기 유지',locked?'fixed':'keep');
  if(!affects)return keep(locked?'확정·마감 유지':'적용 기간 밖',locked?'fixed':'keep');
  const start=l.sourceStartDate,end=l.sourceEndDate;
  const dated=validDate(start)&&validDate(end)&&start<=end&&start.startsWith(month)&&end.startsWith(month);
  if(dated&&(end!<c.day||start!>limit)){
    if(!linked(a,l,month)&&!l.split)return keep('원장 연결·사용일 또는 분할 내역 확인','hold');
    return keep(locked?'확정·마감 유지':'적용일 이전 또는 예약 이후',locked?'fixed':'keep');
  }
  if(locked||b.status!=='DRAFT')return keep('기존 청구 확정 또는 마감','hold');
  if(ctx.closed.has(key(month,c.to))||a.bills.some(other=>active(other)&&other.yearMonth===month&&
    other.teamId===c.to&&other.issuedToType==='team'&&(other.status!=='DRAFT'||protectedBill(other))))return keep('새 팀 청구·정산 마감','hold');
  if(!dated)return keep(a.kind==='card'?'카드 사용일 미확인':'원장 적용 기간 미확인','hold');
  if(l.split)return keep('이미 분할한 내역 확인','hold');
  if(!linked(a,l,month))return keep('원장 금액·사용일 불일치','hold');
  if(end!>limit||activeAt(a.history,start!)?.teamId!==c.from)return keep('기존 이력과 청구 구간 불일치','hold');
  const [left,right]=start!<c.day?divide(a,l,c.day):[undefined,l];
  if(!right.amount||left?.amount===0)return keep('원 단위 배분 확인','hold');
  const parts=[...(left?[point(left,from)]:[]),point(right,nameOf(ctx,c.to))];
  const reason=left?(a.kind==='room'&&['rent','maintenance','internet'].includes(l.field||'')?'구간 균등':'일수 비례'):
    a.kind==='card'?'승인일 기준':a.kind==='vehicle'&&l.type!=='FIXED'?'경비일 기준':'적용 구간 전체';
  return {keep:left,send:right,entry:{...entry,state:left?'split':'move',moved:right.amount,parts,reason}};
}

const summarize=(list:Entry[],month:string)=>{
  const items=list.filter(l=>l.month===month);
  const amount=sum(items),changed=items.filter(l=>l.moved>0);
  const groups=new Map<string,number>();
  const before=new Map<string,number>();
  items.forEach(l=>{
    before.set(l.from,(before.get(l.from)||0)+l.amount);
    l.parts.forEach(p=>groups.set(p.team,(groups.get(p.team)||0)+p.amount));
  });
  const after=items.flatMap(i=>i.parts);
  guard(amount===sum(after),'월 전체 합계가 달라집니다. 원장을 확인하세요.');
  return {month,count:items.length,afterCount:after.length,amount,moved:changed.reduce((n,l)=>n+l.moved,0),
    changed:changed.length,fixed:items.filter(i=>i.state==='fixed'||i.reason==='기존 청구 확정 또는 마감').length,
    held:items.filter(i=>i.state==='hold').length,teams:[...new Set([...before.keys(),...groups.keys()])].map(team=>
      ({team,before:before.get(team)||0,after:groups.get(team)||0}))};
};

export function planAsset(a:Asset,c:Conditions,ctx:Context){
  validate(a,ctx);
  const current=activeAt(a.history,c.day),limit=current?.endDate||c.day;
  const months=[-1,0,1].map(n=>monthOf(c.day,n));
  const items:Entry[]=[];
  const target=new Map<string,Line[]>(),updated:Bill[]=[];
  let hold=!current?'시작일에 유효한 청구팀 이력이 없습니다.':current.teamId!==c.from?'시작일의 기존 청구팀이 다릅니다.':'';
  for(const b of a.bills){
    if(!active(b)){updated.push(b);continue;}
    if(!months.includes(b.yearMonth)){
      if(b.yearMonth+'-01'<=limit&&endOf(b.yearMonth)>=c.day&&b.teamId===c.from)hold=hold||'비교 기간 밖의 청구가 있습니다.';
      updated.push(b);continue;
    }
    const left:Line[]=[];
    for(const l of b.lineItems){
      if(l.cancelled){left.push(l);continue;}
      const {entry,keep,send}=inspectLine(a,b,l,c,ctx,limit);
      items.push(entry);
      if(entry.state==='hold')hold=hold||entry.reason;
      if(keep)left.push(keep);
      if(send)target.set(b.yearMonth,[...(target.get(b.yearMonth)||[]),send]);
    }
    if(left.length)updated.push({...b,lineItems:left,totalAmount:sum(left.filter(l=>!l.cancelled))});
  }
  // Never let an empty charge month bypass settlement protection for the target history.
  for(const lock of ctx.closed){
    const [month,id]=lock.split('|');
    if([c.from,c.to].includes(id)&&endOf(month)>=c.day&&month+'-01'<=limit)
      hold=hold||nameOf(ctx,id)+' '+month+' 정산 마감';
  }
  if(!target.size)hold=hold||'변경 가능한 청구 초안이 없습니다.';
  const history=hold?a.history:a.history.flatMap(p=>p!==current?[p]:[
    ...(p.startDate<c.day?[{...p,endDate:shift(c.day,-1)}]:[]),{startDate:c.day,endDate:p.endDate,teamId:c.to}
  ]).sort(byDate);
  for(const [month,lines] of target){
    const existing=updated.find(b=>active(b)&&!protectedBill(b)&&b.yearMonth===month&&b.teamId===c.to&&b.status==='DRAFT'&&b.issuedToType==='team');
    if(existing){
      existing.lineItems=[...existing.lineItems,...lines];existing.totalAmount=aggregate(existing);
    }else updated.push({id:a.id+'-'+month+'-'+c.to,yearMonth:month,teamId:c.to,issuedToType:'team',
      status:'DRAFT',lineItems:lines,totalAmount:sum(lines)});
  }
  const next=hold?a:{...a,history,bills:updated};
  validate(next,ctx);
  const entries=items.map(i=>hold&&i.moved?{...i,moved:0,
    parts:[{team:i.from,amount:i.amount,start:i.parts[0].start,end:i.parts[i.parts.length-1].end}],
    state:'hold' as const,reason:'같은 자산의 검토 건과 함께 보류'}:i);
  const totals=months.map(m=>summarize(entries,m));
  for(const t of totals){
    const bills=next.bills.filter(b=>active(b)&&b.yearMonth===t.month);
    guard(t.amount===bills.reduce((n,b)=>n+b.totalAmount,0)&&t.afterCount===bills.flatMap(b=>b.lineItems.filter(l=>!l.cancelled)).length,
      '새 청구 항목과 합계가 맞지 않습니다.');
  }
  const view={id:a.id,kind:a.kind,name:a.name,hold,entries,totals,limit,
    before:a.history.map(p=>period(p,ctx)),after:history.map(p=>period(p,ctx))};
  return {view,next};
}
export type View=ReturnType<typeof planAsset>['view'];
export function categories(views:View[]):Check[]{
  const keys:Check[]=['history','sum'];
  if(views.some(v=>v.totals.some(t=>t.fixed)||/마감|확정/.test(v.hold)))keys.push('lock');
  if(views.some(v=>v.hold))keys.push('source');
  if(views.some(v=>v.entries.some(e=>e.state==='split')))keys.push('split');
  return keys;
}
