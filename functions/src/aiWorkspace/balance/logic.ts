import {invalid,koreaDay,nextTime} from '../routines/logic';

export const rule=1;
export const sources={invoice:'계산서 수정',credit:'마이너스 계산서',payment:'입금 반영',cancel:'입금 취소',link:'입금 연결 변경',missing:'근거 부족'};
export type Cause=keyof typeof sources;
export type Config={mode:'once'|'changed'|'daily'|'monthEnd';base:string;asOf:string;partner:string;time:string};
export type Partner={id:string;name:string};
export type Choices={dates:string[];partners:Partner[]};
export const validDate=(s:unknown):s is string=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&
  Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function validate(c:any,choices:Choices,now:number):Config{
  if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).some(k=>!['mode','time','partner','asOf','base'].includes(k))||
    !choices.dates.includes(c.base)||!validDate(c.asOf)||c.asOf<c.base||c.asOf>koreaDay(now)||
    !(c.partner==='all'||choices.partners.some(p=>p.id===c.partner))||
    !['once','changed','daily','monthEnd'].includes(c.mode)||
    (['daily','monthEnd'].includes(c.mode)?typeof c.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time):c.time!==''))
    return invalid('저장본 날짜와 거래 기준일, 거래처 및 시간을 확인해 주세요.');
  return {mode:c.mode,base:c.base,asOf:c.asOf,partner:c.partner,time:c.time};
}
export const due=(c:Config,now:number)=>nextTime({trigger:c.mode,time:c.time,teamId:'all',draft:false},now);
export function interpret(q:unknown,choices:Choices,now:number):Config{
  if(typeof q!=='string'||q.length>200||!/(미수|완납|입금|잔액)/.test(q)||
    /송금|발송|전송|대신|삭제해|해제해|취소해|확정해|정정해|수정해|연결해|등록해|하지\s*마|다원|모든\s*사업자|제외|말고/.test(q))
    return invalid('미수금 변동 원인만 확인할 수 있습니다. 원장 변경이나 발송은 하지 않습니다.');
  const s=q.replace(/\s/g,'');
  const idsInText:string[]=s.toUpperCase().match(/BW-[A-Z0-9-]+/g)||[];
  const explicit=choices.partners.filter(p=>idsInText.includes(p.id));
  const byName=choices.partners.filter(p=>s.includes(p.name.replace(/\s/g,'')));
  if(idsInText.some(id=>!explicit.some(p=>p.id===id))||byName.length&&explicit.length&&!byName.includes(explicit[0]))
    return invalid('거래처 이름과 ID를 확인해 주세요.');
  const ids=explicit.length?explicit:byName;
  if(ids.length>1||(!ids.length&&/가상|거래처별로는|[가-힣]+건설|[가-힣]+산업|BW-\w/i.test(s)))
    return invalid('같은 이름이나 확인되지 않는 거래처가 있습니다. 거래처 ID로 선택하세요.');
  const dates=[...s.matchAll(/(?:(20\d\d)(?:년|[-./]))?(\d{1,2})(?:월|[-./])(\d{1,2})일?/g)];
  if(dates.length>2||/지난달|오늘|어제|전월|이번달/.test(s)||/년|월\d*일/.test(s)&&!dates.length)
    return invalid('저장본 날짜와 거래 기준일을 직접 선택하세요.');
  const days=dates.map((d,i)=>(d[1]||dates[0][1]||choices.dates[0]?.slice(0,4))+'-'+d[2].padStart(2,'0')+'-'+d[3].padStart(2,'0'));
  const change=/변동시|변경시|바뀔때|변동될때|변경될때|변동하면|변경되면|변동이생기면|바뀌면|감시|지켜/.test(s);
  if([change,/월말/.test(s),/매일/.test(s)].filter(Boolean).length>1)return invalid('한 가지 실행 방식만 선택하세요.');
  const mode=change?'changed':/월말/.test(s)?'monthEnd':/매일/.test(s)?'daily':'once';
  const hm=s.match(/(오전|오후)?(\d{1,2})(?:시|:)(?:(\d{1,2})분?)?/);
  if(hm&&(!['daily','monthEnd'].includes(mode)||hm[1]&&(+hm[2]>12||+hm[2]<1)))return invalid('실행 시각은 매일 또는 월말에서 지정해 주세요.');
  const hour=hm?(hm[1]?+hm[2]%12+(hm[1]==='오후'?12:0):+hm[2]):8;
  return validate({mode,base:days.length===2?days[0]:choices.dates[0],asOf:days.at(-1)||'2026-11-11',
    partner:ids[0]?.id||'all',time:['daily','monthEnd'].includes(mode)?String(hour).padStart(2,'0')+':'+(hm?.[3]||'0').padStart(2,'0'):''},choices,now);
}

// Keep only the fields that affect the ID-based amounts. Never retain actor, note or account data.
export type Entry={id:string;partner:string;date:string;total:number;paid:number;target:string;deleted:boolean;advance:boolean};
export type Event={id:string;entry:string;at:number;before:Entry|null;after:Entry|null;valid:boolean};
export type Point={at:number;rows:Entry[]};
export const same=(a?:Entry|null,b?:Entry|null)=>!a||!b?!a&&!b:
  a.id===b.id&&a.partner===b.partner&&a.date===b.date&&a.total===b.total&&a.paid===b.paid&&
  a.target===b.target&&a.deleted===b.deleted&&a.advance===b.advance;
const cause=(a?:Entry|null,b?:Entry|null):Cause=>{
  if((a?.total||0)<0||(b?.total||0)<0)return 'credit';
  if((a?.total||0)>0||(b?.total||0)>0){
    if(a&&b&&a.total===b.total&&a.paid!==b.paid)return b.paid<a.paid?'cancel':'payment';
    return 'invoice';
  }
  if(!b||b.deleted||a&&!a.deleted&&a.paid>b.paid)return 'cancel';
  if(a&&a.target!==b.target)return 'link';
  return 'payment';
};
function summarize(rows:Entry[],asOf:string){
  const active=rows.filter(e=>!e.deleted&&e.date<=asOf);
  const invoices=new Map(active.filter(e=>e.total>0).map(e=>[e.id,{row:e,paid:0,credit:0,refs:[e]}]));
  const uncertain=new Set<string>();
  const orphan=new Set<string>();
  for(const e of active){
    if(!e.paid&&e.total>=0)continue;
    const bill=invoices.get(e.target||(e.total>0?e.id:''));
    // Do not recreate legacy allocations from a name, site, or coincidentally equal amount.
    if(!bill||bill.row.partner!==e.partner||e.advance||e.paid<0||e.total<0&&e.paid!==0){
      uncertain.add(e.partner);orphan.add(e.id);continue;
    }
    if(e.id!==bill.row.id)bill.refs.push(e);
    bill.paid+=e.paid;
    if(e.total<0)bill.credit-=e.total;
  }
  const balances=new Map([...invoices].map(([id,b])=>{
    const applied=Math.min(Math.max(0,b.row.total-b.paid),b.credit);
    return [id,{partner:b.row.partner,amount:b.row.total,paid:b.paid,credit:applied,
      balance:Math.max(0,b.row.total-b.paid-applied),refs:b.refs}];
  }));
  return {balances,uncertain,orphan};
}
type Status='returned'|'hold'|'created'|'cleared'|'higher'|'lower'|'relinked';
type Side={amount:number;paid:number;credit:number;balance:number};
type Trace={id:string;old:Entry|null;live:Entry|null;events:Event[];verified:boolean};
type Finding={invoice:string;partner:string;name:string;before:Side|null;after:Side|null;status:Status;causes:Cause[];reason:string;trace:Trace[]};
const summary=(row?:Side)=>row?{amount:row.amount,paid:row.paid,credit:row.credit,balance:row.balance}:null;
export function compare(base:Point,now:Point,events:Event[],asOf:string,partners:Partner[]){
  const names=new Map(partners.map(p=>[p.id,p.name]));
  const old=new Map(base.rows.map(r=>[r.id,r])),live=new Map(now.rows.map(r=>[r.id,r]));
  const before=summarize(base.rows,asOf),after=summarize(now.rows,asOf);
  const changes=new Map<string,Event[]>();
  for(const ev of events.filter(e=>e.at>base.at&&e.at<=now.at).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id))){
    const bucket=changes.get(ev.entry)||[];bucket.push(ev);changes.set(ev.entry,bucket);
  }
  function trace(id:string):Trace{
    const a=old.get(id)||null,b=live.get(id)||null,history=changes.get(id)||[];
    let cursor=a,last=0,verified=true;
    for(const ev of history){
      if(!ev.valid||last===ev.at||!same(cursor,ev.before))verified=false;
      cursor=ev.after;last=ev.at;
    }
    return {id,old:a,live:b,events:history,verified:verified&&same(cursor,b)};
  }
  const findings:Finding[]=[];
  let oldTotal=0,liveTotal=0,unchanged=0;
  for(const id of new Set([...before.balances.keys(),...after.balances.keys()])){
    const a=before.balances.get(id),b=after.balances.get(id);
    const partner=b?.partner||a!.partner;
    const refs=[...new Set([...(a?.refs||[]),...(b?.refs||[])].map(e=>e.id))];
    const detail=refs.map(trace);
    const different=detail.filter(t=>!same(t.old,t.live));
    const ambiguous=before.uncertain.has(partner)||after.uncertain.has(partner);
    const mismatch=detail.some(t=>t.old&&t.live&&t.old.partner!==t.live.partner);
    const broken=detail.some(t=>!t.verified);
    const reason=mismatch?'거래처 ID가 달라졌습니다.':!b?'현재 계산서가 취소되었거나 조회 범위를 벗어났습니다.':
      ambiguous?'직접 연결을 검증할 수 없는 입금·감액이 있습니다.':broken?'변경 전후 기록이 끊겼거나 원장과 일치하지 않습니다.':'';
    if(!reason){oldTotal+=a?.balance||0;liveTotal+=b!.balance;}
    if(!reason&&a&&a.balance===b?.balance&&!different.length){unchanged++;continue;}
    const status:Status=reason?'hold':!a?'created':a.balance===b!.balance?'relinked':
      a.balance===0?'returned':b!.balance===0?'cleared':a.balance<b!.balance?'higher':'lower';
    const causes=[...new Set(different.flatMap(t=>t.events.length?t.events.filter(e=>e.valid&&!same(e.before,e.after)).map(e=>cause(e.before,e.after)):[]))];
    if(reason)causes.push('missing');
    findings.push({invoice:id,partner,name:names.get(partner)||'거래처 확인',status,reason,causes,before:summary(a),after:summary(b),trace:detail});
  }
  // Show unresolved entries even if there is no visible invoice left for this partner.
  for(const id of new Set([...before.orphan,...after.orphan])){
    const t=trace(id),partner=(t.live||t.old)!.partner;
    const parent=findings.find(f=>f.partner===partner&&f.status==='hold');
    if(parent){if(!parent.trace.some(e=>e.id===id))parent.trace.push(t);continue;}
    findings.push({invoice:id,partner,name:names.get(partner)||'거래처 확인',status:'hold',causes:['missing'],reason:'같은 거래처 ID의 계산서 연결이 필요합니다.',before:null,after:null,trace:[t]});
  }
  const order:Status[]=['returned','hold','higher','lower','cleared','created','relinked'];
  findings.sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status)||a.invoice.localeCompare(b.invoice));
  return {baseAt:base.at,oldTotal,liveTotal,unchanged,findings,returned:findings.filter(x=>x.status==='returned').length,
    held:findings.filter(x=>x.status==='hold').length,available:!!(findings.length+unchanged)};
}
// Changes to notes or audit timestamps alone must not generate another notification.
export function balanceVector(rows:Entry[],asOf:string){
  return [...summarize(rows,asOf).balances].map(([id,b])=>[b.partner,id,b.balance]).sort();
}
