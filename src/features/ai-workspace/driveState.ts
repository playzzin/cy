import {checkVisible} from './menuCommands';
import {safeMenuPath,visibleMenus,workspacePath} from './menuWork';
import {sourceMap} from './menuSourceMap';
import {hubRequest} from './workHubModel';
import type {Feature} from './AgentAccess';

export const driveLab=process.env.NODE_ENV==='development'&&process.env.REACT_APP_AGENT_LAB==='true'&&
  process.env.REACT_APP_USE_EMULATORS==='true'&&['localhost','127.0.0.1'].includes(window.location.hostname);
export const formRoutes=['/todo','/memos','/database/company-db','/manpower/team-management'] as const;
export type FormPath=typeof formRoutes[number];
export type Fields=Record<string,string>;
export type Surface={q:string;slots:string[];target:number};
export type Plan={path:string;model:string;mode:'open'|'search'|'add'|'edit';query:string;ticket?:string;
  before?:Fields|null;fields?:Fields;expires?:number;surface?:Surface;captions?:string[]};
export type Trip=Plan&{id:string;label:string;owner:string;origin:string};
export const nativeOptions=[
  ['자재 등록','자재 마스터에서 품명 “가상 안전발판”, 규격 “가상 500×1817”, 단위 “EA”로 등록해줘'],
  ['현장 등록','현장 등록에서 현장명 “가상 서해 신축공사”, 현장 주소 “가상시 가상로 15”를 입력해줘'],
  ['차량 등록','차량 관리에서 차량번호 “00가 8207”, 차종 “가상 운반차”로 등록해줘'],
  ['숙소 등록','숙소 관리에서 숙소명 “가상 연습숙소 101호”, 주소 “가상시 연습로 30”을 등록해줘'],
  ['정산 대상자','정산 대상자 등록에서 대상자명 “가상 해솔 담당자”, 메모 “가상 작업”을 입력해줘'],
  ['자재 수정','자재 마스터에서 규격 “가상 500×1817”인 자재의 단위를 “SET”으로 수정해줘'],
] as const;
export const agentOptions=[
  ['할 일 등록','할 일에 “가상 장비 점검”을 내일까지 긴급으로 등록해줘'],
  ['메모 작성','스마트 메모에 제목 “가상 현장 준비”, 내용 “안전모 확인”으로 추가해줘'],
  ['회사 등록','회사 등록에서 “가상 한빛건설”을 협력사로 등록해줘'],
  ['지원팀 등록','외부 지원팀 “가상 해솔 지원팀”을 등록해줘'],
  ['목록 검색','할 일에서 “점검”을 검색해줘'],
  ['메뉴 이동','현장 관리 화면 열어줘']
] as const;
export function shouldDrive(value:string,explicit=false){
  const v=value.normalize('NFKC').replace(/["“‘'「『][^"“”‘’'「」『』]+["”’'」』]/g,' 값 ').replace(/\s+/g,'');
  if(explicit||/^화면(조작|입력|직접조작)/.test(v))return true;
  if(/값|품명|규격|차종|차량번호|숙소명|현장명|대상자명/.test(v)&&/등록해|등록하|추가해|작성해|입력해|채워|변경해|수정해|바꿔|고쳐/.test(v)&&
    !/일괄|전송|발송|엑셀|저장한|삭제|승인없이|신분증|영수증|다음업무|그리고/.test(v))return true;
  if(/^(?:(?:스마트메모|할일)에)?(?:새|신규)?(?:개인메모|스마트메모|메모|할일)[를을]?(?:등록|작성|추가|생성)(?:해줘|해)?$/.test(v))return false;
  if(/엑셀|인쇄|pdf|명세서|요약|파일|누락|미완료|체크리스트|대조|일괄|저장한|취소|중단|다음업무|하고|한뒤|그리고|해서|한후|이어서|고나서/i.test(v))return false;
  return /(?:열어|이동해|들어가|찾아가|검색해|검색하|검색해줘|화면보여)/.test(v)||
    (/(?:할일|스마트메모|메모장|개인메모|외부지원팀|외부팀|팀등록|회사등록|회사명|회사를|협력사)/.test(v)&&
      /값|작성|등록해|추가|만들|생성|남겨|적어|넣어|바꿔|수정|변경|입력/.test(v));
}
export const enabled=(features?:Feature[])=>!!features&&(['menuActions','screenCheck','workHub','read'] as const).every(k=>features.includes(k));

type Bridge={owner:string;go:(route:string,id:string)=>void};
let bridge:Bridge|undefined;
let pending:Trip|undefined;
let active:Trip|undefined;
const listeners=new Set<()=>void>();
export const subscribe=(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify);};};
export const snapshot=()=>active;
export const idle=()=>undefined;
const change=(next?:Trip)=>{active=next;listeners.forEach(f=>f());};
export const here=(trip:Trip)=>active===trip&&bridge?.owner===trip.owner&&!document.hidden&&
  window.location.pathname+window.location.search===trip.path;
export function bindDrive(b:Bridge,marker?:string){
  bridge=b;
  const arrival=pending;
  if(arrival&&arrival.id===marker&&arrival.owner===b.owner&&window.location.pathname+window.location.search===arrival.path){
    pending=undefined;change(arrival);
  }else if(active&&(active.id!==marker||active.owner!==b.owner||window.location.pathname+window.location.search!==active.path)){
    change();
  }
  return ()=>{if(bridge===b)bridge=undefined;};
}
export function clearDrive(){
  pending=undefined;change();
}
export function finishDrive(trip:Trip,returnToChat=false){
  if(active!==trip)return;
  change();
  if(returnToChat&&bridge?.owner===trip.owner){
    const training=new URL(trip.origin,window.location.origin).searchParams.get('recovery')==='1';
    bridge.go(workspacePath+'?drive=1'+(training?'&recovery=1':''),'');
  }
}
export function ensureAllowed(plan:Plan,features:Feature[]){
  if(!enabled(features)||!safeMenuPath(plan.path)||!Object.hasOwn(sourceMap,plan.path)||
    !['open','search','add','edit'].includes(plan.mode))throw new Error('사용할 수 있는 메뉴와 작업을 확인해 주세요.');
  const mode=plan.mode==='search'||plan.mode==='open'?'read':plan.mode;
  const link=visibleMenus().find(m=>m.path===plan.path);
  if(!link)throw new Error('현재 직책에서 표시되는 메뉴가 아닙니다.');
  if(plan.surface){
    if(mode==='read'||!features.includes('save')||!plan.ticket||!plan.captions?.length||!plan.expires||
       plan.expires<=Date.now()||plan.fields||!plan.surface.slots?.length||(plan.surface.target>=0)!==(mode==='edit'))
      throw new Error('원본 입력 계획과 저장 권한을 확인해 주세요.');
  }else if(mode!=='read'&&(!features.includes('save')||!formRoutes.some(p=>p===plan.path)||!plan.ticket||!plan.fields||
     !plan.expires||plan.expires<=Date.now()||!!plan.before!==(mode==='edit')))throw new Error('유효한 입력 계획과 저장 권한이 필요합니다.');
  if(plan.mode==='search'&&(!plan.query||plan.query.length>80))throw new Error('검색어를 확인해 주세요.');
  checkVisible({path:link.path,mode});
  return link;
}
export async function startDrive(question:string,current:string,features:Feature[],live:()=>boolean){
  const b=bridge,origin=window.location.pathname+window.location.search;
  if(!driveLab||!b||!enabled(features)||active)throw new Error('가상 DEV 화면에서 진행 중인 작업을 마친 후 요청하세요.');
  const plan=await hubRequest<Plan>('drivePlan',{question,current});
  if(!live()||document.hidden||b.owner!==bridge?.owner||origin!==window.location.pathname+window.location.search)
    throw new Error('화면이나 계정이 변경되어 이동하지 않았습니다.');
  const link=ensureAllowed(plan,features);
  pending={...plan,id:crypto.randomUUID(),label:link.text,origin,owner:b.owner};
  window.dispatchEvent(new Event('cy-drive-going'));
  bridge.go(plan.path,pending.id);
}
export function initialDrive(){
  return driveLab&&new URLSearchParams(window.location.search).get('drive')==='1';
}
