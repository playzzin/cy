import {callAgent,Feature} from './AgentAccess';
import {isLab} from './operations';

export const modes={once:'한 번 비교',changed:'잔액 변동 시',daily:'매일',monthEnd:'월말'};
export const statuses={returned:'재등장 후보',hold:'정정 보류',created:'새 계산서',cleared:'완납 전환',higher:'잔액 증가',lower:'잔액 감소',relinked:'연결·금액 변경'};
export const causes={cancel:'입금 취소',credit:'마이너스 계산서',link:'입금 연결 변경',invoice:'계산서 수정',payment:'입금 반영',missing:'근거 부족'};
export type Cause=keyof typeof causes;
export type Config={mode:keyof typeof modes;base:string;asOf:string;partner:string;time:string};
export type Entry={id:string;partner:string;date:string;total:number;paid:number;target:string;deleted:boolean;advance:boolean};
type Event={id:string;entry:string;at:number;before:Entry|null;after:Entry|null;valid:boolean};
type Trace={id:string;old:Entry|null;live:Entry|null;verified:boolean;events:Event[]};
type Side={amount:number;paid:number;credit:number;balance:number};
export type Finding={invoice:string;partner:string;name:string;before:Side|null;after:Side|null;
  status:keyof typeof statuses;causes:Cause[];reason:string;trace:Trace[]};
export type View={stamp:string;label:string;partner:string;baseAt:number;asOf:string;oldTotal:number;liveTotal:number;unchanged:number;
  returned:number;held:number;available:boolean;findings:Finding[]};
export type Proof={id:string;c:Config;at:number;next:number;expires:number;view:View};
export type Guide={code:Cause;text:string}[];
export type History={c:Config;at:number;saved:View;current:View;stale:boolean};
export type Watch={id:string;version:string;c:Config;active:boolean;next:number;last:number;note:string;result:string};
type RecordRow={id:string;at:number;label:string;c:Config;returned:number;held:number;delta:number|null;baseAt:number};
export type Desk={company:string;enabled:boolean;choices:{partners:{id:string;name:string}[];dates:string[]};plans:Watch[];results:RecordRow[]};
export const initial:Config={mode:'once',time:'',base:'2026-10-15',asOf:'2026-11-11',partner:'all'};
export const allowed=(features:Feature[])=>isLab&&(['read','save','schedule','receivable','balanceWatch'] as const).every(f=>features.includes(f));
export const balanceIntent=(q:string)=>/(미수|완납|매출\s*잔액|입금\s*연결)/.test(q)&&
  /(재등장|다시|변동|감시|바뀌|바뀔|변경|이력|대비|이전|또\s*(나|보|떠|뜨)|취소|풀렸|풀린|전후|늘었|줄었)/.test(q);
export const request=<T,>(action:string,params:object={})=>{
  if(!isLab)throw new Error('가상자료 실습 환경에서만 열 수 있습니다.');
  return callAgent<T>({action,...params},'aiAgentBalanceWatch');
};
export const amount=(n?:number)=>n==null?'확인 필요':n.toLocaleString('ko-KR')+'원';
export const delta=(n:number)=>(n>0?'+':'')+amount(n);
export const kst=(at:number)=>new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const day=(at:number)=>new Date(at+32400000).toISOString().slice(0,10);
export const interval=(c:Config)=>modes[c.mode]+(c.time?' '+c.time+' KST':'');
