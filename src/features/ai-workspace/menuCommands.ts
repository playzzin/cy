import type {Feature} from './AgentAccess';
import {createContext,useContext,useMemo} from 'react';
import {reportFor,isHR} from './reportCatalog';
import {findCurrent,MenuLink,safeMenuPath,visibleMenus} from './menuWork';
import {MenuMode,modes,sourceMap,verbs} from './menuSourceMap';
import {hubRequest} from './workHubModel';

export type MenuPick={path:string;mode:MenuMode};
export const personal=(p:string)=>p==='/todo'||p==='/memos';
const rosters=['/database/manpower-db','/database/manpower-db?newTab=1','/manpower/summary',
  '/manpower/team-management','/database/company-db','/site/management','/site/management/closed',
  '/manpower/refine-workers','/manpower/refine-sites','/manpower/refine-teams','/manpower/refine-companies'];
export const roster=(p:string)=>rosters.includes(p);
export const ReportAccess=createContext(false);
export const hasSheet=(p:string,mode:MenuMode,reports=false)=>personal(p)||((roster(p)||(reports&&!!reportFor(p)))&&(mode==='read'||mode==='output'));
export const hasLookup=(p:string,reports=false)=>hasSheet(p,'read',reports)||!!sourceMap[p]?.read?.length;
export function availableModes(path:string,features:Feature[],reports=false):MenuMode[]{
  if(!Object.hasOwn(sourceMap,path)||!features.includes('menuActions')||
     !features.includes('workHub')||!features.includes('read')||
     (personal(path)&&!features.includes(path==='/todo'?'myRequests':'myChecklist')))return [];
  return modes.filter(mode=>mode==='read'||((mode==='output'?features.includes('export'):features.includes('save'))&&
    (hasSheet(path,mode,reports)||!!sourceMap[path][mode])));
}
export const normalizeMenu=(query:string)=>query.normalize('NFKC').toLowerCase().replace(/[\s·./_()-]/g,'');
export const menuAliases:Record<string,string[]>={
  '/todo':['할 일','내 할 일','업무 요청'],
  '/memos':['스마트 메모','메모장','개인 메모'],
  '/estimate/manage':['기본 견적서','견적서'],
  '/estimate/detail-manage':['상세 견적서'],
  '/transaction/manage':['거래명세표','거래명세서'],
  '/hr/certificate':['재직증명','재직 증명서'],
  '/hr/termination-certificate':['해촉증명','해촉 증명서'],
  '/manpower/team-management':['팀 명단','팀 목록'],
  '/database/manpower-db':['통합 DB','작업자 명단','작업자 목록'],
  '/site/management':['현장 목록','현장 명단'],
  '/site/management/closed':['마감 현장','종료 현장','마감 현장 목록','종료 현장 목록'],
  '/database/company-db':['회사 목록','회사 명단'],
  '/hr/incident-cases':['사건기록'],
};
export function menuNames(link:MenuLink){
  return [link.text,...(menuAliases[link.path]||[])].map(normalizeMenu).filter(Boolean);
}
export function matchCommand(command:string,menus:MenuLink[],current?:MenuLink){
  const q=normalizeMenu(command);
  const mode:MenuMode|undefined=/엑셀|excel|xlsx|pdf|출력|인쇄|다운로드|내려받/.test(q)?'output':
    /수정|편집|바꾸|고쳐/.test(q)?'edit':/추가|새로작성|신규|등록|작성|만들/.test(q)?'add':
    /조회|확인|열어|목록|명단|보여/.test(q)?'read':undefined;
  const matched=menus.map(m=>({m,score:Math.max(0,...menuNames(m).filter(n=>q.includes(n)).map(n=>n.length))}))
    .filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
  const candidates=matched.filter(x=>x.score===matched[0]?.score).map(x=>x.m);
  if(!candidates.length&&current&&/^(?:여기|이메뉴|이화면|현재메뉴|현재화면)/.test(q))candidates.push(current);
  return {mode,candidates};
}
export function menuIntentHash(){
  const match=/^#cy-menu-(read|add|edit|output)$/.exec(window.location.hash);
  return match?.[1] as MenuMode|undefined;
}
export function sourceURL({path,mode}:MenuPick){
  if(!safeMenuPath(path)||!Object.hasOwn(sourceMap,path)||!modes.includes(mode))throw new Error('등록된 경로를 다시 선택해 주세요.');
  return path+'#cy-menu-'+mode;
}
export function checkVisible({path}:MenuPick){
  if(!visibleMenus().some(m=>m.path===path)||!Object.hasOwn(sourceMap,path))throw new Error('접근 가능한 메뉴가 바뀌었습니다.');
}
export async function verifyMenu(pick:MenuPick){
  checkVisible(pick);
  const grant=await hubRequest<MenuPick&{allowed:boolean}>('menuCheck',pick);
  checkVisible(pick);
  if(!grant.allowed||grant.path!==pick.path||grant.mode!==pick.mode)throw new Error('메뉴 권한을 다시 확인해 주세요.');
}
export function currentMenu(){
  const link=findCurrent(visibleMenus(),window.location.pathname,window.location.search);
  if(link)return link;
  const redirect=window.location.pathname==='/payroll/wage-payment'&&
    new URLSearchParams(window.location.search).get('tab')==='monthly'?'/payroll/monthly-wage-payment':
    window.location.pathname==='/payroll/field-buyback'?'/payroll/buyback-ledger':undefined;
  return visibleMenus().find(m=>m.path===redirect);
}
export function modeName(path:string,mode:MenuMode,reports=false){
  const report=reports&&reportFor(path);
  if(mode==='read'&&!hasLookup(path,reports))return '화면 보기';
  if(mode==='output'&&report)return isHR(report.key)?'PDF':'엑셀·PDF';
  if(mode==='output'&&hasSheet(path,mode))return '엑셀';
  return verbs[mode];
}

export function useMenuCommands(features:Feature[]){
  const enabled=useContext(ReportAccess);
  return useMemo(()=>{
    const reports=(p:string)=>{
      const d=enabled&&reportFor(p);
      return !!d&&features.includes(d.feature);
    };
    return {
      hasSheet:(p:string,m:MenuMode)=>hasSheet(p,m,reports(p)),
      hasLookup:(p:string)=>hasLookup(p,reports(p)),
      availableModes:(p:string)=>availableModes(p,features,reports(p)),
      modeName:(p:string,m:MenuMode)=>modeName(p,m,reports(p))
    };
  },[enabled,features]);
}

// Labels are reviewed literal JSX controls, not model selectors or text copied
// from a row. An ambiguous control must be chosen on the original screen.
export type SourceControl={button:HTMLButtonElement;label:string;title:string;unique:boolean};
const clean=(text?:string|null)=>(text||'').normalize('NFKC').replace(/\s+/g,'');
export function controlsFor(pick:MenuPick,root:HTMLElement):SourceControl[]{
  const allowed=Object.hasOwn(sourceMap,pick.path)?sourceMap[pick.path][pick.mode]||[]:[];
  const found:SourceControl[]=[];
  for(const button of Array.from(root.querySelectorAll<HTMLButtonElement>('button'))){
    if(!button.isConnected||button.matches(':disabled')||(button.form&&button.type==='submit')||
      button.closest('[inert],[hidden],[aria-hidden=true],[aria-disabled=true],dialog,[contenteditable],.ai-workspace,.cy-screen-panel')||
      !button.getClientRects().length)continue;
    const css=getComputedStyle(button);
    if(css.visibility!=='visible'||css.pointerEvents==='none'||css.opacity==='0')continue;
    let obscured=false;
    for(let node=button.parentElement;node&&node!==root.parentElement;node=node.parentElement){
      const style=getComputedStyle(node);
      if(style.opacity==='0'||style.display==='none'||style.visibility==='hidden'){obscured=true;break;}
    }
    if(obscured)continue;
    const names=[button.getAttribute('aria-label'),button.title,button.textContent];
    const captions=names.map(clean);
    if(captions.some(text=>/삭제|승인|확정|발송|송금|전송|업로드시작|반영|동기화|해지|결재/.test(text)))continue;
    const label=allowed.find(v=>captions.includes(clean(v)));
    if(label){
      const caption=names[captions.indexOf(clean(label))]?.trim().replace(/\s+/g,' ');
      const title=label==='Refresh'?'새로고침':label==='Loadmore'?'더 불러오기':caption||label;
      found.push({label,title,button,unique:true});
    }
  }
  const seen=new Set<string>();
  return found.filter(row=>{
    if(seen.has(row.label))return false;
    seen.add(row.label);
    row.unique=found.filter(r=>r.label===row.label).length===1;
    return true;
  });
}
// Never press a generic save, submit, approve or changing action. Only
// reviewed, non-writing entry points (open form, search, export) are callable.
const enters=new Set(['도장등록','직접추가','직원등록','대상자등록','팀등록','회사등록','현장등록','근로자등록','신규숙소등록',
  '차량신규등록','카드신규등록','새요청작성','담당자직접추가','편집','공지사항수정','숙소정보수정',
  '차량정보수정','카드정보수정','일괄수정','수정']);
export function canInvoke(pick:MenuPick,row:SourceControl){
  return row.unique&&!!sourceMap[pick.path]?.[pick.mode]?.includes(row.label)&&
    (pick.mode==='read'||pick.mode==='output'||(row.label==='행추가'&&pick.path==='/hr/incident-cases')||(enters.has(row.label)&&
    !(row.label==='수정'&&pick.path.startsWith('/admin/'))));
}
export function sameControl(pick:MenuPick,expected:SourceControl,root:HTMLElement){
  const fresh=controlsFor(pick,root).find(r=>r.label===expected.label);
  return !!fresh&&fresh.button===expected.button&&fresh.unique===expected.unique&&currentMenu()?.path===pick.path;
}
