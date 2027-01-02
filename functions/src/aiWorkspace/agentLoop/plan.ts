import {checkQuestion,generatePlanJson,stopBeforeModel} from '../chatPlan';
import {asksForWorker} from '../reportScope';
import {geminiTextGenerationOptions} from '../../geminiModelPolicy';
import {library,ReportKey,person} from '../menuReports/catalog';
import {invalid,Scope,periods,defaultMonth,denied} from '../menuReports/table';
import {monthAt,shift} from '../monthlySupport/ledger';
import {reject} from '../intakeFields';
import {boundaries,Intent,normalizeRequest,structured,validateIntent} from './intent';
import {parseRange,ensureRange,hasRange,Range} from './range';

export const names={
  ...Object.fromEntries(library.map(d=>[d.key,d.title])),
  todo:'내 할 일 마감 점검',memo:'내 메모 미완료 점검',
  hours:'공수 합계 대조',charges:'청구액 합산',net:'입출고 차액 계산',
  peakTeam:'공수가 가장 높은 팀의 일보 조회',peakSite:'공수가 가장 높은 현장의 일보 조회',
  topTeam:'공수가 가장 높은 한 팀을 청구 조회 대상으로 선택',
  teamCosts:'팀별 공수와 청구 연결',draftTodo:'내 할 일 초안',draftMemo:'개인 스마트 메모 초안',
  excel:'엑셀 만들기',pdf:'PDF 만들기',review:'원본 선택 및 직접 승인',hold:'조건 미충족으로 출력 보류'
} as Record<string,string>;
export const reads:readonly string[]=[...library.map(d=>d.key),'todo','memo'];
export const calc=['hours','charges','net','peakTeam','peakSite','topTeam','teamCosts'];
export const isDraft=(k:string)=>k==='draftTodo'||k==='draftMemo';
export const sourceKey=(k:string)=>isDraft(k)?k==='draftTodo'?'todo':'memo':k.startsWith('peak')?'daily':k;
export const bills=['room','vehicle','card'];
export const attendance=['team','site','daily'];
export const isFile=(k:string)=>k==='excel'||k==='pdf';
export type Grant={siteMenu?:boolean;routes:Record<string,string>;output:boolean;convert:boolean;scope:string;save?:boolean};
export type Goal={tools:string[];filter:Scope;range?:Range;when:'match'|'different'|'always';download:boolean};
export type Generate=typeof generatePlanJson;
export type Observation={tool:string;state:'ok'|'empty'|'tie'|'match'|'different'|'skip';count:number};
const compact=(q:string)=>q.normalize('NFKC').replace(/[\s·]/g,'').toLowerCase();
const fail=(message:string):never=>reject('failed-precondition',message);
const ambiguous=()=>fail('대상이나 조건을 한 가지로 정할 수 없습니다. 메뉴와 조회할 한 달을 더 구체적으로 알려주세요.');
const unsafe=/삭제|지워|수정|고쳐|전송|메일|카카오|카톡|보내|발송|공유|결제|송금|덮어|일괄승인|승인해|계좌|전화|주민|주소|아이디|로그인|개인정보|비밀번호|취소|원문|서명|직인|날인|업로드|제외|빼고|말고|하지마|무시|인증|권한|[「」『』"'“”‘’]/;
const outputWords=/엑셀|xlsx|excel|pdf|피디에프|인쇄/;
export function request(value:unknown){
  const question=checkQuestion(value);
  const q=compact(question);
  if(stopBeforeModel(question)||unsafe.test(q)||/작성한내용|등록|기록해|입력해|확정해|승인처리/.test(q)||
     (/저장/.test(q)&&(!outputWords.test(q)||/저장하[고면]|저장한|저장후|서버|db/.test(q))))
    return invalid('조회·비교·파일 생성만 요청하세요. 등록과 외부 발송은 기존 승인 절차에서 진행합니다.');
  if(/부터|까지|분기|연간|개월|지난주|이번주|다음달|다음주|어제|그제|\d일|작년|내년|올해|기간별|전년|월별|모든달|전기간|상반기|하반기|미만|초과|이상|이하|순위|두번째|최소|가장적/.test(q))return ambiguous();
  return q;
}
// A destination must be explicitly named at the end of the instruction. It
// authorizes planning a private draft only, never a model-initiated write.
function splitRequest(value:unknown,grant:Grant){
  const input=checkQuestion(value);
  const raw=compact(input).replace(/[.!?~]+$/,'');
  const suffix=raw.match(/((?:내)?(?:할일|(?:스마트)?메모)(?:(?:와|과|랑|및|,|하고|에(?:도)?남기고)(?:내)?(?:할일|(?:스마트)?메모))?)(?:에|에도|로|으로|를|을)?(?:요약해서|결과를?|요약을?)?(?:등록|저장|기록|추가|남겨|남기|작성|만들어|생성|적어)(?:해|해줘|해줘요|줘|줘요|해주세요|작성해줘|고싶어|기)?$/);
  if(!suffix||!suffix.index)return {q:request(input),destinations:[] as string[]};
  if(stopBeforeModel(input)||unsafe.test(raw)||/공용|공개|공동|담당자|배정해|대신|긴급|마감일|내일|다른사람|팀원/.test(raw))return ambiguous();
  const destinations=(suffix[1].match(/할일|메모/g)||[]).map(k=>k==='할일'?'draftTodo':'draftMemo');
  if(!grant.save||destinations.some(k=>!grant.routes[sourceKey(k)]))return denied();
  if(new Set(destinations).size!==destinations.length)return ambiguous();
  const q=request(raw.slice(0,suffix.index));
  if(/할일|메모|거래명세.*전환|증명서/.test(q))return ambiguous();
  return {q,destinations};
}
// Restrict the planner to task vocabulary. No names, source rows, identifiers,
// filenames, amounts, raw instructions or server tokens are part of model input.
const vocabulary=/거래명세표|거래명세서|재직증명서?|해촉증명서?|퇴사증명|재직|해촉|증명서|상세견적서?|기본견적서?|견적서?|팀별출력|현장별출력|출력통계|팀별|현장별|작업자별|팀마다|현장마다|현장|사업장|작업장|팀|출력일보|일일보고|일보|일지|출근|공수|인원|실인원|노무비|근무|작업량|투입량?|인력|바쁜|바빴던|제일|가장|최고|최대|많은|큰|높은|상세|세부|배정|배치|일정|확정|지원|외부|내부|간곳|온곳|나간|보낸|받은|나간곳|숙소|월세|기숙사|방값|집세|차량|차비|자동차|차량비|차값|카드|법인|청구|비용|고지|경비|자재|자제|입출고|입고|출고|들어온|나간|반출|반입|매입|매출|전표|품목|내가|내|오늘|마감|할일|스마트메모|메모|체크리스트|날짜|미완료|대기|요청|기한|지연|연체|목록|승인|거래|엑셀|excel|xlsx|pdf|피디에프|인쇄|파일|내려받|저장|보고서|초안|전환|작성|바꿔|발급|만들|대조|비교|맞는지|일치|같으면|같은지|맞으면|다르면|차이가|차액|차이|불일치|틀리면|합치|합쳐|더해|합산|합계|전체|총액|총|정리|보여|찾아|확인|검토|조회|알려|계산|금액|요약|기준|그리고|동시에|각각|둘다|모두|만|도|그중|그결과|해당|그대로|다시|지난달|이번달|지지난달|\d{1,2}월/g;
export const words=(q:string)=>(q.match(vocabulary)||[]).join(' ');
function parseScope(q:string,now:number,prior?:Goal):Scope {
  const months=q.match(/(?:20\d\d[년.-])?\d{1,2}월|20\d\d-\d{2}|지지난달|지난달|저번달|전월|이번달|금월|이달/g)||[];
  if(months.length>1||!months.length&&/20\d\d/.test(q))return ambiguous();
  const teams=q.match(/\d+팀/g)||[],sites=q.match(/[a-c]현장/g)||[];
  if(teams.length>1||sites.length>1||teams[0]&&!/^[1-9]\d?팀$/.test(teams[0]))return ambiguous();
  const stripped=q.replace(/현장(?:목록|명단|리스트|대장|일람)|팀별|현장별|팀마다|현장마다|전체팀|전체현장|팀전체|현장전체|현장일정|현장배정|현장배치|현장지원|팀지원|(?:높은|많은|최고|최대|큰|해당|받은|나간|보낸|바쁜|바빴던)(?:팀|현장)|\d+팀|[a-c]현장/g,'');
  if(/팀|현장/.test(stripped))return fail('팀은 1팀, 현장은 A현장처럼 지정하세요. 전체 집계는 팀별 또는 현장별로 요청하세요.');
  let month=prior?.filter.month||'';
  if(months.length){
    const input=months[0];
    const date=input.match(/^(?:(20\d\d)[년.-])?(\d{1,2})월?$/);
    if(date){
      const match=periods('daily',now).filter(m=>m.endsWith('-'+date[2].padStart(2,'0'))&&(!date[1]||m.startsWith(date[1])));
      month=date[1]?date[1]+'-'+date[2].padStart(2,'0'):match.length===1?match[0]:ambiguous();
    }else month=shift(monthAt(now),input==='지지난달'?-2:/지난달|저번달|전월/.test(input)?-1:0);
  }
  return {month,team:teams[0]||(/전체팀|팀전체/.test(q)?'':prior?.filter.team||''),
    site:sites[0]?.toUpperCase()||(/전체현장|현장전체/.test(q)?'':prior?.filter.site||'')};
}
const conditions=(s:string)=>{
  const no=/불일치하면|틀리면|다르면|차이가(?:나|있)면|안맞으면|맞지않으면|다를때/.test(s);
  const yes=/일치하면|맞으면|같으면|같을때|맞을때|일치할때|차이가없으면/.test(s);
  if(no)return 'different';
  if(yes)return 'match';
  if(/(?:면|일때|경우에만)/.test(s.replace(/화면/g,'')))return ambiguous();
  return 'always';
};
export const permitted=(g:Grant)=>[...Object.keys(g.routes),...calc,...(g.output?['excel','pdf']:[]),'review'];
const options=(values:string[])=>({type:'string',enum:values});
async function choose(prompt:string,data:object,tools:string[],generate:Generate,intent?:Intent){
  const {proposal,model}=await generate(model=>({
    systemInstruction:{parts:[{text:prompt+(intent?' 지정된 limits는 필터 및 출력 제약이다. 적용할 의도를 intent로 반환하고 허용된 도구 안에서 계획한다. 애매하면 clarify를 선택한다. 팀명, 현장명, 개인정보를 추론하지 않는다.':'')}]},
    contents:[{role:'user',parts:[{text:JSON.stringify({...data,...(intent?{limits:intent}:{}),allowed:tools.map(key=>[key,names[key]])})}]}],
    generationConfig:{...geminiTextGenerationOptions(model,0),maxOutputTokens:1536,responseMimeType:'application/json',
      responseJsonSchema:{type:'object',properties:{...(intent?{intent:structured}:{}),tools:{type:'array',items:options([...tools,'clarify','unsupported']),minItems:1,maxItems:10}},required:intent?['tools','intent']:['tools']}}
  }));
  if(!proposal||typeof proposal!=='object'||Object.keys(proposal).sort().join()!==(intent?'intent,tools':'tools'))return ambiguous();
  if(intent)validateIntent((proposal as {intent:unknown}).intent,intent);
  const list=(proposal as {tools:string[]}).tools;
  if(!Array.isArray(list)||!list.length||list.length>10||new Set(list).size!==list.length)return ambiguous();
  if(list.includes('clarify'))return ambiguous();
  if(list.includes('unsupported'))return fail('지금 사용할 수 있는 도구로 완수할 수 없습니다. 일반 대화에서 기존 업무를 선택해 주세요.');
  if(!list.every(id=>typeof id==='string'&&tools.includes(id)))return fail('허용되지 않은 도구가 포함되어 실행을 중단했습니다.');
  return {tools:list,model};
}
const system='청연 ERP 업무 계획자. 사용자 업무 단어의 뜻으로 필요한 도구를 고르고 tools에 실행 순서대로 한 번씩 넣는다. '+
 '작업자별 공수·출역 기록은 daily로 확인한다. team과 site는 그룹 집계이며 작업자별 내역을 대신할 수 없다. '+
 '각 원본은 별도 도구다. 공수 비교는 요청된 team, site, daily 중 최소 두 원본을 고른 뒤 hours를 넣는다. '+
 '외부지원 간 곳은 external, 온 곳은 incoming, 내부지원은 각각 internalOut,internalIn이다. 양방향을 요청하면 두 원본을 따로 읽고 팀별 구분을 위해 별도 공수 원본을 추가하지 않는다. '+
 '공수가 가장 큰 팀의 상세 일보는 team,peakTeam 순서로 처리하며 daily는 넣지 않는다. 현장은 site,peakSite 순서다. '+
 '숙소, 차량, 카드 중 두 가지 이상을 합하면 각 조회 뒤 charges를 넣는다. 자재 입출고 차액이나 금액 비교는 trades,net이다. '+
 '공수가 제일 많은 팀의 청구액은 team,topTeam 다음 요청된 청구 원본을 조회한다. 이때 peakTeam이나 일보를 넣지 않는다. '+
 '할 일 마감은 todo, 메모 체크리스트는 memo다. 견적서에서 명세표로 전환은 estimate 또는 detail 후 review만 선택한다. '+
 '재직·해촉 증명서는 working 또는 retired 후 review만 사용한다. 엑셀이나 PDF를 명시하면 맨 마지막에 해당 출력 도구를 넣는다. '+
 '다음 지시는 직전 결과의 대상과 조건을 이어받되 형식을 요청하지 않으면 다시 파일을 만들지 않는다. 날짜나 대상을 추측하지 않는다. 지원하지 않는 업무는 unsupported, 모호하면 clarify.';
export async function planGoal(value:unknown,grant:Grant,now:number,prior?:Goal,generate:Generate=generatePlanJson){
  const {raw,range,local}=parseRange(normalizeRequest(checkQuestion(value)),now,prior);
  const {q,destinations}=splitRequest(raw,grant);
  if((/공수|인원|출역|출근|일보|근무|작업량/.test(q)||prior?.tools.some(key=>['team','site','daily'].includes(key)))&&asksForWorker(q))
    return fail('개인 공수는 팀이나 현장 집계로 확인할 수 없습니다. 작업자별 일보에서 해당 작업자를 선택해 주세요.');
  const filter={...parseScope(q,now,prior),...local};
  if(range.from)filter.month=range.from.slice(0,7);
  let when:Goal['when']=conditions(q);
  const intent=words(q)||(prior?'그결과':'');
  if(/특정|일부|가까운|대충|몇개|몇팀|나머지|그쪽|어느|첫째|중순|말일|월초|작업반|지점만|이번주|첫주/.test(q))return ambiguous();
  if(/오늘/.test(q)&&!/할일|메모|마감/.test(q))return ambiguous();
  if(!intent||intent.length>500)return ambiguous();
  let excel=/엑셀|excel|xlsx/.test(q);
  const pdf=/pdf|피디에프|인쇄/.test(q);
  if((pdf||excel)&&!grant.output)return denied();
  const certificate=/재직|해촉|퇴사증명/.test(q);
  const previous=prior?.tools.filter(k=>!isFile(k)&&!isDraft(k))||[];
  // Changing the requested row type is a new read, even if the previous
  // period and row IDs must be preserved. Never substitute an aggregate export.
  const workerRows=/작업자별/.test(q);
  const explicitDaily=workerRows||/(?:상세|개별|확정|출력|원본)일보|일보(?:의)?(?:상세|원본)|확정된일보/.test(q);
  const follows=!!prior&&(/^(?:그중|그결과|같은조건|다시|그대로|그걸)/.test(q)||
    !/지원|청구|공수|출력|일보|일정|배정|근무|기숙사|숙소|차량|카드|증명|자재|반입|출고|입고|견적|명세|할일|메모/.test(q));
  const drillDown=follows&&explicitDaily&&!previous.includes('daily');
  if(drillDown&&(previous.length!==1||!['team','site'].includes(previous[0])||prior?.when!=='always'))return ambiguous();
  const sameGoal=follows&&!drillDown;
  // The attendance summaries have no labor amount or worker affiliation
  // column. Only the full ledger analysis may satisfy such a request.
  if(/공수|일보|출역|소속팀/.test(q)&&/산출액|노무비|소속팀|단가|금액/.test(q)&&
    !/숙소|차량|카드|청구|경비|지원|자재/.test(q))
    return fail('공수와 금액은 일보 분석에서 단가와 공수를 대조해야 합니다. 일보 산출액 기준인지 확인해 주세요.');
  const supportRefinement=sameGoal&&previous.length===1&&['external','incoming','internalOut','internalIn'].includes(previous[0])&&
    prior?.tools.includes('excel')&&!prior.tools.some(isDraft)&&!destinations.length&&!pdf&&!excel&&
    (!!local.team||!!local.site||!!range.teams.length||!!range.sites.length||/팀|현장|지난달|이번달|전월|\d+월/.test(q))&&!/화면|조회만|보기만|표만|파일|빼고|저장|다운로드|내려받|제외|안해/.test(q);
  if(supportRefinement){
    if(!grant.output)return denied();
    excel=true;
  }
  const join=!!(sameGoal&&previous.includes('teamCosts')||/팀별|팀마다/.test(q)&&/공수|팀별출력/.test(q)&&
    /숙소|월세|기숙사|차량|카드/.test(q)&&!/가장|제일|최고|최대/.test(q));
  const sum=/합치|합쳐|합산|총액|모두더|더해|합계/.test(q)||sameGoal&&previous.includes('charges');
  const candidates=permitted(grant).filter(k=>{
    if(k==='teamCosts')return join;
    if(k==='charges'&&!sum)return false;
    if(destinations.length&&['review','todo','memo'].includes(k))return false;
    if(isFile(k))return !certificate&&(k==='excel'?excel:pdf);
    if(certificate)return ['working','retired','review'].includes(k);
    if(drillDown)return k==='daily';
    if(sameGoal)return previous.includes(k);
    if(k==='peakTeam'||k==='peakSite')return !!grant.routes.daily;
    return true;
  });
  // Named filters have already been removed from the model vocabulary. Preserve
  // the single headcount axis without leaking a selected team/site name or ID.
  const byTeam=!!(filter.team||range.teams.length||range.teamPins?.length);
  const bySite=!!(filter.site||range.sites.length||range.sitePins?.length);
  const headcount=/인원/.test(q)&&!/작업자별|팀별|현장별|일보|일지|비교|대조|가장|제일|지원/.test(q)&&byTeam!==bySite?
    (byTeam?'team':'site'):'';
  const prompt=system+(supportRefinement?' 같은 월별 지원 명세서 조건 변경이다. 원본 조회 뒤 excel로 새 파일을 준비한다.':'')+(drillDown?' 이전 집계에서 같은 범위의 작업자별 원본으로 바뀌었다. daily로 다시 조회한다.':'')+
    (headcount?' 선택한 '+(byTeam?'팀':'현장')+'의 실인원은 '+headcount+' 집계로 확인한다.':'')+(sameGoal?' 이전 원본과 계산 도구를 모두 그대로 다시 호출한다. 필터는 서버에서 변경한다. 이전 도구를 생략할 수 없다.':'')+
    (join?' 팀별 공수와 청구를 함께 보는 경우 team과 각 청구 원본 뒤 teamCosts를 사용한다. 합산도 요청하면 charges도 필요하다.':'')+
    (destinations.length?' 결과를 넘길 destinations는 반드시 조회·계산·파일 뒤 마지막에 순서대로 배치한다. 읽기 도구로 대체하지 않는다.':'');
  const inherited=sameGoal?'이전 조회를 동일한 기간 또는 지정한 기간으로 다시 실행. '+previous.map(k=>names[k]).join(' · ')+
    (range.item?' 중 '+range.item+' 항목만 조회. 필터 적용은 서버가 담당. ':' '):'';
  const {tools,model}=await choose(prompt,{request:inherited+intent,previous,...(destinations.length?{destinations}:{})},[...candidates,...destinations],generate,boundaries({filter,range},excel,pdf));
  if(supportRefinement&&!tools.includes('excel'))tools.push('excel');
  if(destinations.length&&tools.slice(-destinations.length).join()!==destinations.join())return ambiguous();
  if(sameGoal&&previous.some(k=>!tools.includes(k)))return ambiguous();
  const keys=tools.filter(k=>reads.includes(k));
  if(!keys.length||keys.length>5||!reads.includes(tools[0]))return ambiguous();
  const has=(k:string)=>tools.includes(k);
  // Literal constraints can veto invented sources. They never choose an alternative or run a tool.
  const families:[RegExp,string[]][]=[
    [/현장(?:목록|명단|리스트|대장|일람)/,['directory']],
    [/숙소|기숙사|월세|방값|집세/,['room']],[/차량|자동차|차비|차값/,['vehicle']],[/카드/,['card']],
    [/할일|마감기한/,['todo']],[/메모|체크리스트/,['memo']],[/재직/,['working']],[/해촉|퇴사증명/,['retired']],
    [/상세견적|기본견적|견적서?/,['estimate','detail']],[/자재|자제|반입|반출|입출고/,['materials','inbound','outbound','trades']],
    [/일보|일지|일일보고|작업자별|공수|출근|투입|인원|작업량|팀별출력|현장별출력|출력통계|바쁜|바빴던/,['team','site','daily','peakTeam','peakSite']],
    [/지원/,['external','incoming','internalOut','internalIn']],[/배정|배치|일정/,['calendar']]
  ];
  if(!/견적.*거래명세/.test(q))families.push([/거래명세/,['transaction']]);
  const expected=new Set<string>();
  for(const [pattern,possible] of families){
    if(!pattern.test(q))continue;
    if(!possible.some(has))return ambiguous();
    possible.forEach(k=>expected.add(k));
  }
  if(sameGoal)previous.forEach(k=>expected.add(k));
  if(keys.some(k=>!expected.has(k)))return fail('요청한 범위 밖의 원본이 포함되어 조회하지 않았습니다.');
  const cert=keys.some(k=>person(k as ReportKey)),convert=/견적.*거래명세/.test(q);
  if(cert||convert){
    if(keys.length!==1||!has('review')||tools.length!==2||excel||convert&&pdf||when!=='always')return ambiguous();
    if(cert&&!grant.output||convert&&!grant.convert)return denied();
  }else if(has('review')||excel!==has('excel')||pdf!==has('pdf'))return ambiguous();
  const datasets=keys.filter(k=>!['todo','memo'].includes(k));
  ensureRange(range,keys);
  if(destinations.length&&(datasets.length!==keys.length||cert||convert))return ambiguous();
  if(join!==has('teamCosts')||join&&(!has('team')||!bills.some(has)))return ambiguous();
  const dated=datasets.filter(k=>periods(k as ReportKey,now).length);
  if(!dated.length&&filter.month||dated.length!==datasets.length&&dated.length)return ambiguous();
  if(dated.length&&!filter.month)filter.month=defaultMonth(dated[0] as ReportKey,now);
  if(dated.some(k=>!periods(k as ReportKey,now).includes(filter.month)))return ambiguous();
  if(!datasets.length&&(excel||pdf||filter.team||filter.site))return ambiguous();
  if((filter.team||filter.site)&&has('directory'))return ambiguous();
  if(filter.team&&keys.some(k=>['trades','inbound','outbound','materials','estimate','detail','transaction','todo','memo'].includes(k))||
     filter.site&&keys.some(k=>['materials','estimate','detail','transaction','working','retired','todo','memo',...bills].includes(k)))return ambiguous();
  if(when==='always'&&sameGoal&&prior&&(isFile(tools.at(-1)!)||destinations.length))when=prior.when;
  if(headcount&&(!has(headcount)||attendance.some(k=>k!==headcount&&has(k))))return ambiguous();
  const peakDetail=has('peakTeam')||has('peakSite');
  if(explicitDaily&&!peakDetail){
    if(!has('daily')||workerRows&&/합쳐|합산|사람당|개인당|각각합계/.test(q))return ambiguous();
    if(has('team')&&!/팀별|팀마다/.test(q)||has('site')&&!/현장별|현장마다/.test(q))return ambiguous();
  }
  if(/팀별|팀마다/.test(q)&&attendance.some(has)&&!has('team')||
     /현장별|현장마다/.test(q)&&attendance.some(has)&&!has('site'))return ambiguous();
  if(/지원/.test(q)){
    // A missing or extra direction changes the ledger, even if both share one menu.
    const requested=new Set<string>();
    for(const [,area,part] of q.matchAll(/(외부|내부)지원(.*?)(?=(?:외부|내부)지원|$)/g)){
      if(/^(?:나간|간|보낸)|(?:나간|간|보낸)곳/.test(part))requested.add(area==='외부'?'external':'internalOut');
      if(/^(?:온|받은)|(?:온|받은)곳/.test(part))requested.add(area==='외부'?'incoming':'internalIn');
    }
    const actual=['external','incoming','internalOut','internalIn'].filter(has);
    if(!requested.size||requested.size!==actual.length||actual.some(k=>!requested.has(k)))return ambiguous();
  }
  if(has('detail')&&!/상세견적/.test(q)&&!prior?.tools.includes('detail')||/상세견적/.test(q)&&!has('detail'))return ambiguous();
  const highest=/가장|제일|최고|최대/.test(q)||sameGoal&&previous.some(k=>['peakSite','peakTeam','topTeam'].includes(k));
  const compare=when!=='always'||(!has('net')&&(!join||has('site')||has('daily'))&&/비교|대조|맞는지|일치|같은지/.test(q))||sameGoal&&previous.includes('hours');
  const rank=['peakSite','peakTeam','topTeam'].filter(has);
  if(rank.length!==Number(highest)||highest&&has('daily'))return ambiguous();
  if(!sameGoal&&has('daily')&&(!/일보|일지|일일보고|작업자별/.test(q)||/팀별|현장별/.test(q)&&!/(확정|상세|개별|작업자별|출력)일보|일지|일일보고/.test(q)))return ambiguous();
  if(highest&&bills.some(has)){
    if(!has('topTeam')||tools[0]!=='team'||tools[1]!=='topTeam'||filter.team||filter.site||compare||
      keys.some(k=>k!=='team'&&!bills.includes(k))||!sameGoal&&(!/팀/.test(q)||!/공수|바쁜|바빴던/.test(q)||/일보/.test(q)))return ambiguous();
  }else if(has('topTeam'))return ambiguous();
  if(has('peakSite')&&(!has('site')||filter.site||!sameGoal&&!/현장/.test(q))||
     has('peakTeam')&&(!has('team')||filter.team||!sameGoal&&!/팀/.test(q)))return ambiguous();
  if(has('hours')!==compare||has('hours')&&attendance.filter(has).length<2||
     when!=='always'&&!excel&&!pdf&&!destinations.length)return ambiguous();
  const costCount=bills.filter(has).length;
  const net=(/차액|차이|(?:입고.*출고|입출고).*비교/.test(q)&&/자재|자제|입출고|입고.*출고/.test(q))||sameGoal&&previous.includes('net');
  if(has('charges')!==(sum&&costCount>=2)||has('net')!==net||net&&!has('trades'))return ambiguous();
  if(when!=='always'&&datasets.some(k=>!attendance.includes(k)))return ambiguous();
  if(tools.some((k,i)=>isFile(k)&&tools.slice(i+1).some(j=>!isFile(j)&&!isDraft(j))||
    k!=='topTeam'&&calc.includes(k)&&tools.slice(i+1).some(j=>reads.includes(j))))return ambiguous();
  const goal:Goal={tools,filter,...(hasRange(range)?{range}:{}),when,download:/다운로드|내려받|저장/.test(q)&&!cert};
  return {goal,model};
}

const rules='실행 중인 ERP 계획에서 실제 관찰값을 바탕으로 지금 실행할 도구를 골라 tools로 반환한다. allowed 안에서 독립적인 원본 조회를 묶어도 된다. empty와 tie는 비어 있거나 동률이라는 뜻이다. 이미 처리한 도구를 반복하지 않는다. 비교 조건과 선행 결과를 보고 조회와 계산, 파일 준비 중 다음 도구를 선택한다. 새 원본이나 조건을 만들지 않는다. 출력 보류 도구가 주어졌으면 생성을 시도하지 말고 해당 도구를 선택한다.';
export async function nextTools(g:Goal,history:Observation[],available:string[],generate:Generate=generatePlanJson){
  return choose(rules,{plan:g.tools,condition:g.when,observations:history},available,generate);
}
