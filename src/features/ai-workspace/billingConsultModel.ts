import type {Feature} from './AgentAccess';
import {allowTransfer,Conditions,Review} from './billingTransferModel';
import {isLab} from './operations';

export const allowConsult=(features:Feature[])=>allowTransfer(features)&&features.includes('billingConsult');
export const consultIntent=(q:string)=>/청구\s*팀/.test(q)&&/담당자|보완\s*요청|회신|물어|두\s*후보/.test(q);
export function consultQuestion(command:string){
  if(!command||!/숙소|차량|카드/.test(command))return '';
  return command.replace(/(?:담당자(?:에게|한테)?|에게|한테|먼저|변경\s*전(?:에)?|확인\s*요청|보완\s*요청|물어봐|물어봐줘|확인해|보내줘|문의해|줘|해줘|주세요|좀|부탁해|[?.!])/g,'').trim();
}
export const stateLabels={
  prepared:'요청 전',waiting:'회신 대기',replied:'회신 도착',reviewing:'변경안 검토 중',
  applied:'반영 이력',declined:'반려',expired:'기한 만료',cancelled:'회수 완료',
};
export type Row={id:string;day:string;status:keyof typeof stateLabels;count:number;answer:string;sentAt:number;
  answeredAt:number;appliedAt:number;deadline:number};
export type Inbox={incoming:boolean;teams:Team[];items:Row[];reviewer:string};
type Team={id:string;name:string};
export type Letter=Row&{body:string;options:Team[];sourceLink:string;reviewer:string;conditions:Conditions};
export type Prepared=Letter&{prepareUntil:number};
export type Detail=Letter&{incoming:boolean;answerId:string;appliedId:string;activeId:string;
  evidence:string;changed:boolean;afterReply:boolean;
  sources:{id:string;name:string;history:{teamId:string;startDate:string;endDate:string}[]}[];
  comparison:(Team&{held:number;reasons:string[];moved:number})[]};
export type Rechecked=Review&{sourceChanged:boolean;replyChanged:boolean};
export const choices=[[10,'10분'],[30,'30분'],[60,'1시간'],[1440,'24시간']] as const;
export function reviewLink(id:string){
  if(!isLab||!/^[a-f0-9-]{36}$/.test(id))return '';
  const url=new URL('/reports/ai-workspace',window.location.origin);
  url.hostname=window.location.hostname==='localhost'?'127.0.0.1':'localhost';
  url.search=new URLSearchParams({agentDemo:'reviewer',routine:'consult',case:id}).toString();
  return url.toString();
}
export function rememberCase(id:string){
  const url=new URL(window.location.href);
  if(url.searchParams.has('hub'))return;
  url.searchParams.set('routine','consult');
  if(id)url.searchParams.set('case',id);
  else url.searchParams.delete('case');
  window.history.replaceState(window.history.state,'',url);
}
export const openStatus=(v:Row)=>v.status==='waiting'||v.status==='replied'||v.status==='reviewing';
