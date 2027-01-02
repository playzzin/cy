import type {TaskId} from './workCatalog';
import {validDate} from './balance/logic';
import {monthOf,shift} from './billingTransfer/model';

// Only validated selectors go into a short-lived turn. No row, draft, amount or contact is remembered.
export type WorkState =
  | {kind:'daily';day:string;team:string;notice:boolean}
  | {kind:'settlement';month:string;team:string}
  | {kind:'balance';base:string;asOf:string;partner:string}
  | {kind:'transfer';day:string;from:string;to:string;ids:string[]};

export const chatHints:Partial<Record<TaskId,string>>={
  A04:'확정 배정 대비 일보 누락 조회는 read,compare,show',
  A15:'일보 누락 확인과 안내문·문자 작성은 한 업무로 read,compare,draft,review. 직전 일보 조회에 안내문을 추가하는 경우에도 이 도구와 follow=true',
  A07:'정산 근거 대조는 read,compare,show',
  A38:'미수금 추적·재등장 원인·거래처별 잔액 비교도 이 도구로 read,compare,review',
  A41:'숙소만인 경우도 청구팀 변경안은 이 도구로 read,compare,draft,review'
};

const families:Partial<Record<TaskId,WorkState['kind']>>={
  A04:'daily',A15:'daily',A07:'settlement',A17:'balance',A38:'balance',A18:'transfer',A41:'transfer'
};
export function chooseWork(task:TaskId,q:string,previous?:WorkState):{task:TaskId;state:WorkState}|undefined{
  const kind=families[task];
  if(!kind||/매일|매주|매월|월말마다|반복|예약|정기|변경시|변동시|감시|회신|담당자확인/.test(q))return undefined;
  const old=previous?.kind===kind?previous:undefined;
  if(!old&&/그중|아까|같은조건|그대로/.test(q))return undefined;
  if(kind==='daily'&&(old||/일보|미제출|미작성|일지/.test(q))){
    const draft=/안내|제출요청|문구|문자|독촉|알림|초안|공지|메시지|메세지|카톡/.test(q);
    const notice=!/조회만|목록만|누락만|안내문없이/.test(q)&&(draft||(old?.kind==='daily'&&old.notice));
    return {task:notice?'A15':'A04',state:{kind,day:'',team:'',...(old?.kind==='daily'?old:{}),notice}};
  }
  if(kind==='settlement'&&!/청구서|미연결|누락청구|차감원장|비교기간|대비|추세/.test(q)&&
     (old||/정산/.test(q)&&/근거|대조|검증|불일치|차이|지원비/.test(q)))
    return {task:'A07',state:old?.kind==='settlement'?old:{kind,month:'',team:''}};
  if(kind==='balance'&&(old||/미수|완납|입금연결|잔액변동/.test(q)))
    return {task:'A38',state:old?.kind==='balance'?old:{kind,base:'',asOf:'',partner:'all'}};
  if(kind==='transfer'&&(old||/청구팀|청구변경|청구이관/.test(q)))
    return {task:'A41',state:old?.kind==='transfer'?old:{kind,day:'',from:'',to:'',ids:[]}};
  return undefined;
}

export const compact=(q:string)=>q.normalize('NFKC').replace(/\s/g,'');
const two=(n:string)=>n.padStart(2,'0');
// A yearless month/day means the last occurrence, except in the fixed practice transfer window.
export function readDays(input:string,today:string,transfer=false){
  const days:string[]=[];
  const rest=compact(input).replace(/(?:(20\d\d)(?:년|[-./]))?(\d{1,2})(?:월|[-./])(\d{1,2})일?|오늘|금일|어제|어제자|전날|전일|그제|그저께/g,
    (token,y,m,d)=>{
      if(!m){days.push(shift(today,/그제|그저께/.test(token)?-2:/오늘|금일/.test(token)?0:-1));return '#';}
      const md=two(m)+'-'+two(d);
      const year=y||(transfer?(+m===1?2027:2026):Number(today.slice(0,4))-(md>today.slice(5)?1:0));
      days.push(year+'-'+md);
      return '#';
    });
  const invalid=days.some(d=>!validDate(d))||/\d(?:년|월|일)|\d[./-]\d|지난달|이번달|내일|모레|작년|올해|지난주|이번주|저번주|주간|매주|최근|말일/.test(rest);
  return {days,rest,invalid};
}
export function readMonth(input:string,today:string){
  const months:string[]=[];
  const rest=compact(input).replace(/(?:(20\d\d)(?:년|[-./]))?(\d{1,2})월|(?:20\d\d)-\d\d|지지난달|지난달|전월|저번달|전달|이달|이번달|금월/g,
    (token,y,m)=>{
      if(m)months.push((y||Number(today.slice(0,4))-(two(m)>today.slice(5,7)?1:0))+'-'+two(m));
      else if(token.includes('-'))months.push(token);
      else months.push(monthOf(today,token==='지지난달'?-2:/이달|이번달|금월/.test(token)?0:-1));
      return '#';
    });
  if(months.length>1||months.some(m=>!validDate(m+'-01')||m>today.slice(0,7))||
    /\d(?:일|년|월)|\d[./-]\d|#[-./]\d|작년|올해|다음달|지난주|까지|부터|분기|~/.test(rest))return null;
  return months[0]||'';
}
export function teamChoice(input:string,previous:string){
  const q=compact(input).replace(/20\d\d-\d\d(?:-\d\d)?/g,'#').replace(/팀별|팀마다|담당팀|미제출(?:한)?팀|누락(?:된)?팀|빠진팀|작성하지않은팀|안낸팀|미작성팀/g,'');
  const teams=q.match(/\d+팀/g)||[];
  const all=/전체팀|모든팀|(?:^|[^\d])팀전체/.test(q);
  if(previous==='?'&&!teams.length&&!all||teams.length>1||teams.length&&all||/팀/.test(q.replace(/\d+팀|전체팀|모든팀|팀전체/g,''))||
    /제외|말고|빼고|현장만|[a-zA-Z]현장|현장별|현장으로|\d[,·/]\d+팀|[가-힣a-zA-Z]+지점|[가-힣]+사업자|[\d]+조만/.test(q))return null;
  return teams[0]||(all?'all':previous);
}
