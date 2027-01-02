import {canRun} from './preferences.mjs';
import {examplesForFlow} from './dialogue.mjs';
import {monthRange} from '../reports.mjs';
import {ledgers} from './catalog.mjs';
import {deskRoutes} from '../../../src/features/ai-workspace/deskRoutes.ts';

export const framed=typeof CY_DESK_FRAME!=='undefined'&&CY_DESK_FRAME;
export const logo=framed?'./logo.png':'/logo.png';
export function sourceLinks(keys,access){
  const found=new Set();
  return keys.flatMap(key=>{
    const list=deskRoutes[key]||[];
    const index=list.findIndex(path=>ledgers[key]?.paths.includes(path)&&access.paths.includes(path));
    if(index<0||found.has(list[index]))return [];
    found.add(list[index]);
    return [{key,index,label:ledgers[key].name}];
  });
}
const menus=[
  ['payroll','pay','급여 마감',examplesForFlow.pay],
  ['settlement','margin','팀별 수익률','전체 팀 수익률 보여줘'],
  ['expenses','S029','경비 검토','미승인 경비 보여줘'],
  ['daily','S041','외부지원','외부지원 현장별 내역 보여줘'],
  ['inbound','stock','자재 입출고',examplesForFlow.stock],
  ['outbound','stock','자재 입출고',examplesForFlow.stock],
  ['estimates','trade','견적·거래·청구',examplesForFlow.trade],
  ['progress','site','현장 손익',examplesForFlow.site],
];
export function currentLedger(frame,access){
  if(!frame?.open||frame.uid!==access.uid||!access.paths?.includes(frame.path))return;
  const match=menus.find(([key])=>ledgers[key].paths.includes(frame.path));
  if(!match||!canRun(match[1],access))return;
  const [,key,label,ask]=match;
  const {month,teamId,siteId}=frame;
  if(frame.incomplete||!/^20\d\d-(?:0[1-9]|1[012])$/.test(month)||
     [teamId,siteId].some(x=>typeof x!=='string'||x.length>128||/[/\s]/.test(x))||
     siteId&&!['pay','S029','S041'].includes(key)||teamId&&!['pay','S029','margin','S041'].includes(key))
    return {error:'한 달과 지원되는 현장·팀 조건을 선택하면 이 화면에서 이어서 분석할 수 있습니다.'};
  return {label,key,ask:month+' '+ask,...monthRange(month),selectedSiteId:siteId,selectedTeamId:teamId};
}
