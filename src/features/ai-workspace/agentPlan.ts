import {hubRequest} from './workHubModel';
import {validate,Report,Filter,FileKind,downloadFile} from './reportModel';
import {visibleMenus} from './menuWork';
import {retryRead} from './recovery';
import {reportCommand} from './reportCatalog';

export type Outcome='ok'|'empty'|'skip'|'tie'|'match'|'different';
export type Node={tool:string;title:string};
export type Step=Node&{summary:string;state:Outcome;count:number};
export type PlanRun={
  id:string;turn:number;model:string;done:boolean;scope:Filter;when:'match'|'different'|'always';download:boolean;
  paths:string[];plan:Node[];results:Step[];reports:Report[];files:FileKind[];
};
export const examples=[
  ['공수 대조 후 엑셀','지난달 팀별 공수와 현장별 공수를 대조하고 맞으면 엑셀로 만들어줘'],
  ['가장 바쁜 팀','지난달 공수가 가장 많은 팀의 상세 일보를 보여줘'],
  ['최다 공수 팀 청구','지난달 공수가 가장 많은 팀의 숙소와 차량 청구액을 합산해줘'],
  ['청구액 합산','지난달 숙소와 차량, 카드 청구액을 합산해줘'],
  ['입출고 비교','지난달 자재 입출고 차액을 계산하고 PDF로 정리해줘'],
  ['내 업무 점검','내 할 일 마감과 스마트 메모 미완료 항목을 확인해줘'],
  ['거래명세표 초안','지난달 견적서로 거래명세표 초안을 만들어줘']
] as const;
export function planRequest(value:string){
  const q=value.normalize('NFKC').replace(/\s/g,'');
  // Preserve the ordinary approval, document intake, legacy conversations and PC tools.
  if(/["“”‘’'「」『』]|영수증|신분증|등록|일괄|수정|삭제|청구팀|변경|메모추가|확정해|전송|발송|보내|시켜|누락|안내문|원본화면|화면조작|열어|바로가기|이동|급여|정산|미수|대납|노무내역서|지급|미제출|이전조건|인쇄해|검색해|내역서|공유|저장한분석|버전/.test(q))return false;
  if(/클릭|직접조작|추가해|배정해|신청해|취소해|자동차등록증|메일|카톡/.test(q))return false;
  return reportCommand(value)||/자율실행|스스로계획|팀별공수|팀별출력|현장별출력|자재입출고|공수가가장|출근인원|현장별공수.*(?:팀별|엑셀|pdf)|가장.*(?:공수|바쁜|바빴던)|할일.*메모|메모.*할일/i.test(q)||
    (/기숙사|월세|숙소|차량|카드청구/.test(q)&&/조회|요약|목록|내역|청구액|합산|합계|총액|계산|보고서|보여|엑셀|pdf/i.test(q));
}
const reject=():never=>{throw Error('진행 중 작업이나 조회 조건이 달라졌습니다. 다시 요청하세요.');};
export const accessible=(run:PlanRun)=>{
  const paths=new Set(visibleMenus().map(m=>m.path));
  return run.paths.length>0&&run.paths.every(p=>paths.has(p));
};
export function verifyPlan(run:PlanRun,prior?:PlanRun){
  if(!run?.id||!run.plan.length||run.plan.length>10||!accessible(run)||
    new Set(run.plan.map(t=>t.tool)).size!==run.plan.length||
    new Set(run.results.map(t=>t.tool)).size!==run.results.length||
    run.results.some(s=>!run.plan.some(t=>s.tool===t.tool&&s.title===t.title))||
    run.done!==(run.results.length===run.plan.length))return reject();
  if(prior&&(run.id!==prior.id||run.turn!==prior.turn+1||run.results.length<=prior.results.length||
     JSON.stringify(run.plan)!==JSON.stringify(prior.plan)||JSON.stringify(run.scope)!==JSON.stringify(prior.scope)||
     prior.results.some((r,i)=>JSON.stringify(r)!==JSON.stringify(run.results[i]))))return reject();
  const ranking=run.results.find(s=>['topTeam','peakTeam','peakSite'].includes(s.tool));
  const by=ranking?.tool==='peakSite'?'site':'team';
  const groups=run.reports.find(d=>d.key===by)?.rows||[];
  const max=Math.max(...groups.map(row=>Number(row.cells.at(-1))));
  const winners=groups.filter(row=>row.cells.at(-1)===max);
  for(const r of run.reports){
    const dynamic=ranking&&(ranking.tool==='topTeam'?['room','vehicle','card'].includes(r.key):r.key==='daily');
    if(dynamic&&(ranking.state!=='ok'||winners.length!==1||max<=0||!winners[0].cells[0]))return reject();
    validate(r,r.path,dynamic?{...run.scope,[by]:winners[0].cells[0]}:run.scope);
    if(!run.paths.includes(r.path)||r.scope.month!==run.scope.month||!run.results.some(s=>s.tool===r.key||(r.key==='daily'&&s.tool.startsWith('peak'))))return reject();
  }
  for(const format of run.files){
    const tool=format==='xlsx'?'excel':format==='pdf'?'pdf':'';
    if(!run.done||!run.results.some(s=>s.tool===tool&&s.state==='ok'))return reject();
  }
  return run;
}
export async function advance(run:PlanRun,guard:()=>void,progress:(text:string)=>void){
  guard();
  if(!accessible(run)||run.done||run.turn>=10)return reject();
  const next=await retryRead(()=>hubRequest<PlanRun>('agentStep',{id:run.id,turn:run.turn}),guard,progress);
  guard();
  return verifyPlan(next,run);
}
export async function fetchDocument(run:PlanRun,format:FileKind,guard:()=>void){
  guard();
  if(!accessible(run)||!run.done||!run.files.includes(format))return reject();
  const d=await hubRequest<{id:string;turn:number;size:number;format:string;base64:string}>('agentFile',{id:run.id,turn:run.turn,format});
  guard();
  if(!accessible(run)||d.id!==run.id||d.turn!==run.turn||d.format!==format||!d.size||d.size>5*1024*1024||
    !d.base64?.startsWith(format==='pdf'?'JVBERi0':'UEsD'))return reject();
  const bytes=Uint8Array.from(atob(d.base64),c=>c.charCodeAt(0));
  if(bytes.byteLength!==d.size)return reject();
  const blob=new Blob([bytes],{type:format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const title=run.reports.length===1?run.reports[0].title:'통합 보고서';
  const label=['가상',title,run.scope.month,run.scope.team,run.scope.site].filter(Boolean).join('_');
  return {blob,name:label.replace(/[^가-힣a-zA-Z0-9_ -]/g,'_')+'.'+format};
}
export function stopRun(id?:string){
  if(id)void hubRequest('agentStop',{id}).catch(()=>undefined);
}
export const fileLabel=(format:FileKind)=>format==='xlsx'?'엑셀':'PDF';
export async function receiveFile(run:PlanRun,format:FileKind,guard:()=>void){
  const file=await fetchDocument(run,format,guard);
  guard();downloadFile(file);return file.name;
}
