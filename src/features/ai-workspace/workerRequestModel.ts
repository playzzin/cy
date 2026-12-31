import {callAgent} from './AgentAccess';
import {isLab} from './operations';

export type WorkerChoice='normal'|'missing'|'mismatch'|'partial'|'repeat';
export const examples:{id:WorkerChoice;title:string;note:string}[]=[
  {id:'normal',title:'정상 서류',note:'신청부터 승인까지'},
  {id:'missing',title:'연락처 누락',note:'별도 자료로 보완'},
  {id:'mismatch',title:'예금주 불일치',note:'다른 사람의 통장'},
  {id:'partial',title:'계좌번호 가림',note:'끝자리 확인 불가'},
  {id:'repeat',title:'중복 신청',note:'최근 접수 건 대조'}
];
export type Settings={teams:{id:string;name:string}[];company:string;repeatTeam:string};
export type Preview={kind:'bank'|'identity';contentType:string;base64:string};
export type Draft={
  draftId?:string;confirmation?:string;expires?:number;teamId:string;company:string;teamName:string;
  docs:Preview[];gaps:string[];supplement:string;
  fields:{name:string;contact:string;address:string;bankName:string;accountHolder:string;accountNumber:string};
};
export type Registration={
  id:string;status:'pending'|'approved'|'rejected'|'unverified';teamName:string;submittedAt:string;
  workerId:string;bank:boolean;docsOk:boolean;teamOk:boolean;ready:boolean;
};
export const workerIntent=(q:string)=>{
  const clean=q.replace(/\s/g,'');
  if(/삭제|취소|수정|직접등록|일괄승인/.test(clean))return false;
  return /(작업자|근로자|팀원)/.test(clean)&&(/신청|접수|첫배정준비|승인요청/.test(clean)||
    (/신분증|통장/.test(clean)&&/팀장|팀원|가상|연습/.test(clean)));
};
export function query<T>(action:string,params:object={}){
  if(!isLab)throw new Error('가상 서류 연습 환경에서만 이용할 수 있습니다.');
  return callAgent<T>({action,...params},'aiAgentWorkerRequest');
}
export function reviewerUrl(){
  if(!isLab)return '';
  // A different origin keeps the lab reviewer's auth session separate from the submitter.
  const host=window.location.hostname==='localhost'?'127.0.0.1':'localhost';
  const port=window.location.port||'3000';
  return 'http://'+host+':'+port+'/manpower/team-worker-requests?agentDemo=manager#worker-request-history';
}
export const reviewLabel=(r:Registration)=>r.status==='pending'?'사무실 승인 대기':r.status==='rejected'?'반려':
  r.status==='approved'&&r.workerId?'등록 완료':'작업자 연결 확인 필요';
export const when=(iso:string)=>new Date(iso).toLocaleString('ko-KR',{
  timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false
});
export const contact=(v:string)=>v.replace(/^(\d{3})(\d{4})(\d{4})$/,'$1-$2-$3');
