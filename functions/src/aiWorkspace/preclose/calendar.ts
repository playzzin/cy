import {invalid,koreaDay,Team} from '../routines/logic';

export const rule=1;
export const monthPattern=/^20\d{2}-(0[1-9]|1[0-2])$/;
export type Settings={mode:'once'|'monthly'|'changed';month:string;teamId:string;day:number;time:string};
const dayMs=86400000;
const offset=32400000;

export function validate(input:any,teams:Team[]):Settings {
  if(!input||typeof input!=='object'||Array.isArray(input)||
    Object.keys(input).some(k=>!['mode','month','teamId','day','time'].includes(k))||
    !['once','monthly','changed'].includes(input.mode)||typeof input.month!=='string'||!monthPattern.test(input.month)||
    !(input.teamId==='all'||teams.some(t=>t.id===input.teamId)))return invalid('점검 월과 대상 팀을 선택하세요.');
  const {mode,month,teamId,day,time}=input;
  if(mode==='monthly'){
    if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!Number.isInteger(day)||day<0||day>28)
      return invalid('말일 또는 다음 달 1~28일과 실행 시각을 선택하세요.');
  }else if(day!==0||time!=='')return invalid();
  return {mode,month,teamId,day,time};
}

// A closing on the first of next month must run on the last day of the settlement month.
export function nextCheck(c:Settings,after:number){
  if(c.mode!=='monthly')return {at:c.mode==='once'?after:after+60000,month:c.month,closing:''};
  const [hour,minute]=c.time.split(':').map(Number);
  const start=new Date(after+offset);
  for(let i=-1;i<=2;i++){
    const y=start.getUTCFullYear(),m=start.getUTCMonth()+i;
    const closing=Date.UTC(y,m+1,c.day,hour,minute)-offset;
    const at=closing-dayMs;
    if(at>after)return {at,month:new Date(Date.UTC(y,m,1)).toISOString().slice(0,7),closing:koreaDay(closing)};
  }
  return invalid();
}
export function interpret(value:unknown,teams:Team[],month:string,now:number):Settings {
  if(typeof value!=='string'||value.length>130||!value.trim()||/확정해|저장해|송금|삭제|마감해|처리해|지급해|취소해/.test(value))
    return invalid('정산을 변경할 수 없습니다. 점검할 월과 팀을 선택해 주세요.');
  const text=value.replace(/\s+/g,'');
  const compact=(t:Team)=>t.name.replace(/\s+/g,'');
  const found=teams.filter(t=>{
    const name=compact(t),i=text.indexOf(name);
    return i>=0&&!(i>0&&/^\d/.test(name)&&/\d/.test(text[i-1]));
  });
  const rest=(found.length?text.replace(compact(found[0]),''):text)
    .replace(/전체팀|팀별|^팀정산|모든팀|차이있는팀|다른팀|차이가있는팀|누락된팀/g,'');
  if(found.length>1||rest.includes('팀')||found.length&&/전체팀|모든팀/.test(text))
    return invalid('점검할 팀을 목록에서 선택해 주세요.');
  const months=[...value.matchAll(/(20\d\d)\s*[-./]\s*(\d{1,2})(?!\d)|(?:(20\d\d)\s*년\s*)?(\d{1,2})\s*월/g)];
  const cursor=new Date(now+offset);
  if(months.length>1||/지난달|전월|이번달|이달/.test(text)&&months.length)return invalid('한 달씩 선택해 주세요.');
  if(months.length){
    const [,isoY,isoM,year,m]=months[0];
    month=(isoY||year||month.slice(0,4))+'-'+(isoM||m).padStart(2,'0');
  }
  else if(/지난달|전월|이번달|이달/.test(text))
    month=new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()-Number(/지난달|전월/.test(text)),1)).toISOString().slice(0,7);
  const mode=/변경시|바뀔때/.test(text)?'changed':/매월|매달|마감전날|예약/.test(text)?'monthly':'once';
  const day=text.match(/(?:익월|다음달)(\d+)일/);
  const clock=text.match(/(오전|오후)?(\d{1,2})(?:시(?:(\d{1,2})분)?|:(\d{2}))/);
  if(mode==='monthly'&&(/\d일/.test(text)&&!day||clock?.[1]&&(+clock[2]>12||+clock[2]===0)))return invalid('마감일과 시간을 직접 선택해 주세요.');
  const h=clock?clock[1]?+clock[2]%12+(clock[1]==='오후'?12:0):+clock[2]:8;
  const time=String(h).padStart(2,'0')+':'+(clock?.[3]||clock?.[4]||'00').padStart(2,'0');
  return validate({month,teamId:found[0]?.id||'all',mode,day:day?+day[1]:0,time:mode==='monthly'?time:''},teams);
}
