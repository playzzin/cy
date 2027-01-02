import {hubRequest} from './workHubModel';
import {visibleMenus} from './menuWork';
import {reportFor,isHR} from './reportCatalog';
import {settleWrite} from './recovery';
import {saveAs} from 'file-saver';

export type Cell=number|string;
export type ReportRow={id:string;cells:Cell[];team?:string;site?:string;parts?:Cell[][];created?:boolean};
export type Filter={month:string;team:string;site:string};
export type Report={key:string;title:string;path:string;day:string;scope:Filter;criteria?:string;note:string;proof:string;
  columns:{label:string;sum?:string}[];rows:ReportRow[];totals:Cell[];teams:string[];sites:string[];periods:string[];issuer:string};
export type Plan={report:Report;mode:'read'|'xlsx'|'pdf'|'both'|'convert';model:string};
export type Draft={ticket:string;expires:number;number:string;day:string;source:string;title:string;client:string;supplier:string;
  parts:Cell[][];total:number;subtotal:number;tax:number};
export type FileKind='xlsx'|'pdf';
export const empty:Filter={month:'',team:'',site:''};
export const amount=(v:Cell)=>typeof v==='number'?v.toLocaleString('ko-KR'):v;
export function allowed(path:string){
  return !!reportFor(path)&&visibleMenus().some(m=>m.path===path);
}
export function validate(data:Report,path:string,scope?:Filter){
  const mismatch=()=>{throw Error('원본 메뉴와 조회 범위가 일치하지 않습니다.');};
  if(!allowed(path)||data.path!==path||reportFor(path)?.key!==data.key||!data.proof||!data.scope||
    !data.columns?.length||data.rows.length>500||data.totals.length!==data.columns.length)mismatch();
  if(scope){
    if(scope.month&&data.scope.month!==scope.month)mismatch();
    if(scope.team!==data.scope.team||scope.site!==data.scope.site)mismatch();
  }
  if(data.scope.month&&!data.periods.includes(data.scope.month))mismatch();
  const ids=new Set<string>();
  for(const row of data.rows){
    if(!row.id||ids.has(row.id)||row.cells.length!==data.columns.length)mismatch();
    if(data.scope.team&&row.team!==data.scope.team)mismatch();
    if(data.scope.site&&row.site!==data.scope.site)mismatch();
    ids.add(row.id);
  }
  for(const [i,c] of data.columns.entries()){
    if(c.sum&&data.totals[i]!==Math.round(data.rows.reduce((sum,r)=>sum+(typeof r.cells[i]==='number'?Number(r.cells[i]):NaN),0)*1000)/1000)
      throw Error('화면 합계와 원본이 일치하지 않습니다.');
  }
  return data;
}
export const selected=(d:Report,id:string)=>({path:d.path,scope:d.scope,proof:d.proof,choice:id});
export async function requestFile(d:Report,format:FileKind,id:string,purpose:string,guard:()=>void){
  const certificate=isHR(d.key),choice=certificate?id:'';
  if(certificate&&(!d.rows.some(r=>r.id===id)||format!=='pdf'))throw Error('작업자를 먼저 선택하세요.');
  guard();
  const file=await hubRequest<{proof:string;choice:string;format:FileKind;base64:string;size:number}>('menuReportFile',
    {...selected(d,choice),format,purpose:certificate?purpose:''});
  guard();
  if(!allowed(d.path)||file.proof!==d.proof||file.format!==format||file.choice!==choice||file.size>5*1024*1024||
    !file.base64?.startsWith(format==='pdf'?'JVBERi0':'UEsD'))throw Error('파일과 조회 조건이 다릅니다.');
  const bytes=Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0));
  if(bytes.length!==file.size)throw Error('파일 크기가 다릅니다.');
  const blob=new Blob([bytes],{type:format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const stem=['가상',d.title,d.scope.month||d.day,d.scope.team,d.scope.site,certificate?d.rows.find(r=>r.id===id)?.cells[0]:''].filter(Boolean).join('_');
  return {name:stem.replace(/[^가-힣a-zA-Z0-9_ -]/g,'_')+'.'+format,blob};
}
export function downloadFile(file:{name:string;blob:Blob}){saveAs(file.blob,file.name);}
export async function commitDraft(d:Report,id:string,draft:Draft,guard:()=>void,notice:(s:string)=>void){
  const input={...selected(d,id),ticket:draft.ticket};
  const check=()=>{
    guard();
    if(!allowed(d.path)||!allowed('/transaction/manage')||Date.now()>=draft.expires)throw Error('승인 기한이나 메뉴 권한을 확인하세요.');
  };
  type Reply={state:'pending'|'saved';record?:string;number?:string;month?:string};
  return settleWrite({check,notice,
    send:()=>hubRequest<{record:string}>('menuConvertSave',{...input,confirmed:true}),
    inspect:async()=>{
      const r=await hubRequest<Reply>('menuConvertCheck',input);
      if(r.state==='saved'&&(r.number!==draft.number||r.month!==draft.day.slice(0,7)))throw Error('저장한 문서 번호와 발급 월이 다릅니다.');
      return r;
    }});
}
