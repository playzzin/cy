import {benchRequest} from './benchRequest';
import {workbookCommand,unsupportedBook} from './dailyWorkbook';
import {hubRequest} from './workHubModel';
import {validate,Report,Filter,FileKind,downloadFile} from './reportModel';
import {visibleMenus} from './menuWork';
import {retryRead} from './recovery';
import {inquiryRequest} from './inquiry';
import {reportCommand} from './reportCatalog';

export type Outcome='ok'|'empty'|'skip'|'tie'|'match'|'different';
export type Node={tool:string;title:string};
export type Step=Node&{summary:string;state:Outcome;count:number};
export type Handoff={proof:string;items:{page:'todo'|'memo';path:string;title:string;detail:string}[]};
export type PlanRun={
  id:string;turn:number;model:string;done:boolean;scope:Filter;when:'match'|'different'|'always';download:boolean;
  paths:string[];plan:Node[];results:Step[];reports:Report[];files:FileKind[];joined?:Report;handoff?:Handoff;criteria?:string;selectionCount?:number;
};
export const flowExample='지난달 팀별 공수와 숙소·차량 청구액을 한 표로 정리해서 엑셀로 만들고 결과를 할 일과 스마트 메모에 남겨줘';
export const flowExamples=[
  ['팀 범위 좁히기','지난달 팀별 공수를 보여줘'],
  ['여러 현장만','지난달 A현장과 B현장만 현장별 공수를 엑셀로 만들어줘'],
  ['지난주 공수','지난주 팀별 공수를 보여줘'],
  ['공수와 청구 연결',flowExample],
  ['공수가 맞을 때만','지난달 팀별 공수와 현장별 공수를 대조하고 맞으면 결과를 할 일로 등록해줘'],
  ['최다 공수 팀 보고','지난달 공수가 가장 많은 팀의 숙소와 차량 청구액을 합산해서 PDF로 만들고 스마트 메모에 남겨줘'],
  ['입출고 후속 업무','지난달 자재 입출고 차액을 계산하고 결과를 스마트 메모에 남겨줘']
] as const;
export const selectionRequest=(v:string)=>/^(?:지금|현재|이화면에서|방금)?(?:선택한|선택된|체크한)/.test(v.replace(/\s/g,''));
export const examples=[
  ['공수 대조 후 엑셀','지난달 팀별 공수와 현장별 공수를 대조하고 맞으면 엑셀로 만들어줘'],
  ['가장 바쁜 팀','지난달 공수가 가장 많은 팀의 상세 일보를 보여줘'],
  ['최다 공수 팀 청구','지난달 공수가 가장 많은 팀의 숙소와 차량 청구액을 합산해줘'],
  ['청구액 합산','지난달 숙소와 차량, 카드 청구액을 합산해줘'],
  ['입출고 비교','지난달 자재 입출고 차액을 계산하고 PDF로 정리해줘'],
  ['내 업무 점검','내 할 일 마감과 스마트 메모 미완료 항목을 확인해줘'],
  ['거래명세표 초안','지난달 견적서로 거래명세표 초안을 만들어줘']
] as const;
export const publicRequest=(s:string)=>/^(?:깃허브|github)?(?:에서)?(?:노드|node)(?:js|\.js)?(?:최신)?(?:버전|릴리스)(?:을|를)?(?:찾아줘|확인해줘|알려줘|조회|조회해줘|보여줘)?$/i.test(s.replace(/\s/g,''));
// Delegate to the conversation handlers that own the statement template and
// the unit-price ledger. The generic menu tables cannot replace these outputs.
export function conversationTask(value:string){
  const q=value.normalize('NFKC').replace(/\s/g,'').toLowerCase();
  if(benchRequest(value))return 'bench';
  if(workbookCommand(value)||unsupportedBook(value))return 'workbook';
  if(inquiryRequest(value))return 'inquiry';
  if(/영수증|신분증/.test(q))return 'intake';
  if(/노무내역서|노무비내역서/.test(q))return 'statement';
  if(/(?:공수|출역|출력일보|일보|현장별|팀별|소속팀)/.test(q)&&
    /산출액|노무비|소속팀|단가|금액/.test(q)&&
    !/숙소|차량|카드|경비|청구|정산|자재|지원|입출고/.test(q))return 'dailyAmounts';
  return undefined;
}
export function planRequest(value:string){
  const conversation=conversationTask(value);
  // The original two-source planner is still available as a fallback for
  // callers without the interactive worksheet. The workspace handles it first.
  if(conversation&&conversation!=='inquiry')return false;
  if(publicRequest(value))return true;
  if(/^지난번처럼/.test(value.replace(/\s/g,'')))return true;
  if(selectionRequest(value)||(/현장\s*(명단|목록|일람|리스트|대장)/.test(value)&&!/수정|삭제|전송|발송|변경|등록/.test(value)))return true;
  const q=value.normalize('NFKC').replace(/\s/g,'');
  if(/(?:공수|팀별출력|일정|일보|청구액|청구합계|입출고|자재입고|지원간곳|견적서|거래명세표).*(?:할일|메모).*(?:남겨|등록|저장|기록|추가|작성|생성|적어|만들어)/.test(q)&&
    !/["“”‘’'「」『』]|변경|수정|삭제|발송|전송|보내|공유|영수증|신분증|열어|카톡|메일/.test(q))return true;
  // Preserve the ordinary approval, document intake, legacy conversations and PC tools.
  if(/["“”‘’'「」『』]|영수증|신분증|등록|일괄|수정|삭제|청구팀|변경|메모추가|확정해|전송|발송|보내|시켜|누락|안내문|원본화면|화면조작|열어|바로가기|이동|급여|정산|미수|대납|노무내역서|지급|미제출|이전조건|인쇄해|검색해|내역서|공유|저장한분석|버전/.test(q))return false;
  if(/클릭|직접조작|추가해|배정해|신청해|취소해|자동차등록증|메일|카톡/.test(q))return false;
  if(/(?:외부|내부)지원/.test(q)&&/(?:나간|간|보낸)곳/.test(q)&&/(?:온|받은)곳/.test(q))return true;
  if(/(?:팀|현장)(?:단위로|별루|마다|별).*(?:공슈|공쑤|공수|인일수|맨데이|투입공량)/.test(q))return true;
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
     JSON.stringify(run.plan)!==JSON.stringify(prior.plan)||JSON.stringify(run.scope)!==JSON.stringify(prior.scope)||run.criteria!==prior.criteria||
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
    if(!dynamic&&run.criteria!==r.criteria)return reject();
    if(!run.paths.includes(r.path)||r.scope.month!==run.scope.month||!run.results.some(s=>s.tool===r.key||(r.key==='daily'&&s.tool.startsWith('peak'))))return reject();
  }
  for(const format of run.files){
    const tool=format==='xlsx'?'excel':format==='pdf'?'pdf':'';
    if(!run.done||!run.results.some(s=>s.tool===tool&&s.state==='ok'))return reject();
  }
  const drafts=run.plan.filter(s=>s.tool==='draftMemo'||s.tool==='draftTodo');
  const expected=run.done&&drafts.length>0&&drafts.every(d=>run.results.some(s=>s.tool===d.tool&&s.state==='ok'));
  if(expected!==!!run.handoff)return reject();
  if(run.handoff){
    const first=run.handoff.items[0];
    if(!/^[a-f0-9]{64}$/.test(run.handoff.proof)||run.handoff.items.length!==drafts.length||
      run.handoff.items.some(({page,path,title,detail},i)=>!title||!detail||!run.paths.includes(path)||
        title!==first.title||detail!==first.detail||
        (drafts[i].tool==='draftTodo'?page!=='todo'||path!=='/todo':page!=='memo'||path!=='/memos')))return reject();
  }
  if((run.done&&run.results.some(r=>r.tool==='teamCosts'))!==!!run.joined)return reject();
  if(run.joined){
    const j=run.joined;
    if(!run.done||!run.results.some(r=>r.tool==='teamCosts')||j.key!=='team'||!run.paths.includes(j.path))return reject();
    validate(j,j.path,run.scope);
    const source=[run.reports.find(r=>r.key==='team'),...['room','vehicle','card'].flatMap(k=>run.reports.filter(r=>r.key===k))];
    if(source.length<2||source.length+2!==j.columns.length||source.some((s,i)=>!s||s.totals.at(-1)!==j.totals[i+1]))return reject();
    const total=(cells:(string|number)[])=>cells.reduce<number>((sum,n)=>sum+(n==='—'?0:Number(n)),0);
    if(j.rows.some(r=>total(r.cells.slice(2,-1))!==total(r.cells.slice(-1)))||
       j.totals.some((n,i)=>i>0&&Math.round(total(j.rows.map(r=>r.cells[i]))*1000)/1000!==n))return reject();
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
  const label=['가상',title,run.criteria||[run.scope.month,run.scope.team,run.scope.site].filter(Boolean).join('_')].filter(Boolean).join('_');
  return {blob,name:label.replace(/[^가-힣a-zA-Z0-9_ -]/g,'_')+'.'+format};
}
export function stopRun(id?:string){
  if(id)void hubRequest('agentStop',{id}).catch(()=>undefined);
}
export const fileLabel=(format:FileKind)=>format==='xlsx'?'엑셀':'PDF';
export type Prepared=Awaited<ReturnType<typeof fetchDocument>>;
export async function receiveFile(run:PlanRun,format:FileKind,guard:()=>void,file?:Prepared){
  guard();
  if(!file||!accessible(run)||!run.done||!run.files.includes(format))return reject();
  // Files stay in memory only while this result is open. Recheck every
  // source proof instead of rendering the same multi-page PDF twice.
  const current=verifyPlan(await hubRequest<PlanRun>('agentCheck',{id:run.id}));
  const fingerprint=(r:PlanRun)=>JSON.stringify([r.id,r.turn,r.files,r.plan.map(s=>s.tool),
    r.reports.map(d=>[d.key,d.path,d.proof]),r.joined?.proof,r.handoff?.proof]);
  if(fingerprint(current)!==fingerprint(run))return reject();
  guard();downloadFile(file);return file.name;
}
