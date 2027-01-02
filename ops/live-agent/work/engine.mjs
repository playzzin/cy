import {period, today, monthRange, labels, billKinds} from '../reports.mjs';
import {work, ledgers, rangeFor, permitted,reportSpec} from './catalog.mjs';
import {practiceExamples} from './practiceExamples.ts';
import {practiceText, prohibitedRevision} from './practiceText.ts';
import {benchRequest} from './benchRequest.ts';
import {context, table} from './common.mjs';
import {sourceAnalysis} from './evidence.mjs';
import {spoken,colloquialId,exampleMatch} from './language.mjs';
import {relativePeriod} from './memory.mjs';
import {siteScope,payScope,scopeFollow,takeSite,validSupport,restrictScope,scopedResult} from './scope.mjs';
import {draftPreview,previewRequest} from './previews.mjs';
import {linkReports} from './links.mjs';
import {dialogue,documentRequest} from './dialogue.mjs';
import {portfolioRequest,portfolio} from './portfolio.mjs';
import {serviceChecks,mixedQuantities,quantityColumn} from './quality.mjs';
import {reports,register} from './reports.mjs';
import {operations,accounting} from './operations.mjs';
import {people,desk} from './people.mjs';
import {trade,documents,audit} from './documents.mjs';

export const handlers={...reports,...register,...operations,...accounting,...people,...desk,...trade,...documents,...audit};
export const examples=new Map(practiceExamples.map(x=>[x.id,x]));
const byLabel=new Map(practiceExamples.map(x=>[spoken(work[x.id].label),x.id]));
const exact=new Map(practiceExamples.flatMap(x=>[x.ask,work[x.id].label,x.id].map(s=>[practiceText(s),x.id])));
const when=/지난달|이번달|전월|금월|(?:\d+년)?\d+월(?:\d+일(?!보))?|\d{4}[-.]\d{1,2}(?:[-.]\d{1,2}|월)?/;
const output=/(?:[,\s]*(?:그리고|해서|하고|만들고|보여주고|정리하고|결과를|결과|그대로|이걸|이거|그걸|위표를|이표를|해당결과를|파일로)*)?\s*((?:엑셀|xlsx|excel|pdf)(?:과|와|및|랑|,|·|하고|\/|\s)*(?:엑셀|xlsx|excel|pdf)?)\s*(?:파일)?(?:로|으로|도|을|를)?\s*(?:추출|내보내|다운로드|저장|생성|만들어|뽑아|받기|출력)?(?:해)?(?:줘|주세요|줘요)?[.!~]*$/i;
export function exportRequest(text) {
  const request=spoken(text);
  const only=request.match(/^(?:이거|이걸|방금결과|현재결과|보고서)?(?:(?:엑셀|xlsx|excel|pdf)(?:은|는)?(?:말고|빼고|대신))?(엑셀|xlsx|excel|pdf)(?:만|로만|만으로|로)?(?:파일)?(?:줘|보여줘|받기|다운로드|만들어줘|뽑아줘|저장해줘|부탁해줘)$/);
  if(only)return {text:'',format:only[1]==='pdf'?'pdf':'xlsx'};
  if(/^(?:그럼|지금|그거|이거|파일)?(?:둘다|두개다|두가지다)(?:줘|받기|만들어줘|보여줘|뽑아줘)$/.test(request))return {text:'',format:'both'};
  if (prohibitedRevision(request)||prohibitedRevision(practiceText(text))) return {text};
  const filesOnly=/^(?:이거|이걸|지금표를?|방금결과를?|이결과를?|이표를?|현재결과를?|그대로)?(?:엑셀|xlsx|excel|pdf)(?:이?랑|과|와|및|하고|,|·|\/|\+|로주고|로받고)?(?:엑셀|xlsx|excel|pdf)(?:도|둘다|두개다|두가지다|한번에|같이|함께|모두|묶어서|파일|로|으로|을|를)*(?:줘|받기|다운로드|다운로드해줘|만들어줘|뽑아줘|저장해줘|부탁해줘)?$/;
  if(filesOnly.test(request)&&/엑셀|xlsx|excel/.test(request)&&/pdf/.test(request))return {text:'',format:'both'};
  if(/^(?:사장님|대표님|대표)?보고용pdf(?:랑|와|하고|및|,)?(?:세부내역|상세|상세내역)?엑셀(?:로|을|도)?(?:만들어줘|생성해줘|뽑아줘)?$/.test(practiceText(text)))return {text:'',format:'both'};
  const q=text.trim().replace(/(저장|생성|다운로드|출력|추출)\s+해/g,'$1해').replace(/(해|만들어|내보내|뽑아)\s+(줘|주세요)/g,'$1$2')
    .replace(/(엑셀|xlsx|pdf|excel)\s*(?:이?랑|과|와|및|,|·|하고|\/|\s)\s*(엑셀|xlsx|pdf|excel)/gi,'$1·$2');
  const normalized=q.replace(/((?:엑셀|xlsx|excel|pdf)·(?:엑셀|xlsx|excel|pdf))\s*(?:둘\s*다|두\s*개\s*다|모두|같이|함께|한\s*번에)/i,'$1');
  const m=output.exec(normalized);
  if (!m) return {text};
  const file=/pdf/i.test(m[1])?(/엑셀|xlsx|excel/i.test(m[1])?'both':'pdf'):'xlsx';
  const prefix=normalized.slice(0,m.index).replace(/(?:이\s*결과를?|조회\s*결과를?|이\s*표를?|그\s*결과를?|^(?:이|그|위|조회))\s*$/,'').trim();
  return {text:prefix,format:file};
}
function dates(q,day) {
  const m=when.exec(q)?.[0];
  if (!m) return;
  if (!/^\d/.test(m)) return period(({전월:'지난달',금월:'이번달'})[m]||m,day);
  const parts=m.match(/^(?:(20\d\d)[년.-])?(1[012]|0?[1-9])(?:[월.-](\d{1,2})일?|월)?$/);
  if(!parts)return null;
  // As in the daily report, an omitted year means the latest occurrence in KST.
  const suffix=parts[2].padStart(2,'0')+(parts[3]?'-'+parts[3].padStart(2,'0'):'');
  const year=parts[1]||Number(day.slice(0,4))-Number(suffix>day.slice(5));
  const date=year+'-'+suffix;
  if(!parts[3])return monthRange(date);
  if(!Number.isFinite(Date.parse(date))||!new Date(date).toISOString().startsWith(date))return null;
  return {from:date,to:date};
}
export function parseWork(text, previous, base, day=today()) {
  const output=exportRequest(text),key=spoken(output.text);
  const scoped=scopeFollow(key,previous,output.format);
  if(scoped!==undefined)return scoped;
  const site=takeSite(key);
  const q=site?.query||key;
  if(!exact.has(key)&&!validSupport(q))return null;
  // Multiple teams and numerical thresholds are not an implicit "all" query.
  if(!exact.has(key)&&((q.match(/\d+팀/g)||[]).length>1||/\d+(?:,\d+)*(?:만원|원|공수|명|건|%)(?:이상|이하|미만|초과|부터|까지)/.test(q)))return null;
  const numbered=q.match(/(\d{1,3}팀)(?:만|의)?/);
  const payTeam=numbered&&/급여마감|급여공수|급여분석/.test(q);
  const result=parseKnown(payTeam?q.replace(numbered[0],''):site?q:text,previous,base,day);
  if(!result||site&&!siteScope(result)||payTeam&&!payScope(result))return null;
  if(result.basisOnly)result.monthCompare=false;
  if(numbered&&result.team&&!siteScope(result)&&!result.portfolio&&!['S052'].includes(result.id)&&!exact.has(key)&&!result.follow)return null;
  return site||payTeam?{...result,...(site?{siteName:site.siteName,selectedSiteId:''}:{}),
    ...(payTeam?{team:numbered[1],selectedTeamId:''}:{}),format:output.format||result.format}:result;
}
function parseKnown(text, previous, base, day) {
  const raw=practiceText(text), out=exportRequest(text), q=spoken(out.text);
  const draft=previewRequest(q,previous||base,day);
  if(draft)return draft;
  if(previous?.preview)previous=null;
  const next=previous && examples.get(previous.id);
  const layout=previous&&documentRequest(raw);
  if(layout)return {...previous,...layout,follow:true};
  if(/^오늘/.test(q)){
    const brief=dialogue(q,previous,base,day,null,q,out.format);
    if(brief?.flow==='brief')return brief;
  }
  const shift=relativePeriod(q,previous);
  if(shift===null||shift&&previous?.flow==='brief')return null;
  if(shift&&next)return {...previous,...shift,day,follow:true,format:out.format||''};
  if(next&&/^(?:이결과를?|이표를?|위표를?)?(?:그래프|차트)(?:로|도|를)?(?:보여줘|추가해줘|넣어줘|만들어줘)$/.test(q)){
    return {...previous,chart:true,follow:true,format:out.format||''};
  }
  if(next&&!previous.flow&&/^(?:(?:조회|원장|자료)?근거(?:분석표)?(?:도|를)?(?:분석|확인|분석해줘|확인해줘|보여줘)?|왜비었어|왜없어|빈이유알려줘)$/.test(q)){
    return {...previous,follow:true,basisOnly:true,tabular:undefined,format:out.format||''};
  }
  if(next&&previous.basisOnly&&/^(?:업무결과|원래결과|기존조회)(?:로|로돌아가|보여줘|다시보여줘)?$/.test(q)){
    return {...previous,follow:true,basisOnly:false,basisDaily:false,tabular:undefined,format:out.format||''};
  }
  if(previous?.basisOnly&&['S043','S052'].includes(previous.id)&&/^(?:일자별|날짜별|팀별)(?:로)?(?:다시)?(?:보여줘|묶어줘|정리해줘)?$/.test(q)){
    return {...previous,follow:true,basisDaily:!q.startsWith('팀별'),tabular:undefined,format:out.format||''};
  }
  let follow=!!next && [raw,q].includes(practiceText(next.next));
  let id=follow ? previous.id : exact.get(raw) || exact.get(q) || exampleMatch(q,byLabel);
  if(!id&&['S082','S084','S011'].includes(previous?.id)&&/^같은파일로/.test(q)){
    const target=exact.get(q.slice('같은파일로'.length));
    if(['S082','S084','S011'].includes(target))id=target;
  }
  const ordinal=previous?.id==='S023'&&q.match(/^(첫|한|두|세|네|\d{1,3})번째후보(?:로|만)?(?:접수내용을)?(?:다시)?(?:보여줘|선택해줘)?$/)?.[1];
  if(ordinal){follow=true;id='S023';}
  const teamScope=/^(?:그중)?(?:전체팀|전팀|모든팀|선택한팀|\d{1,3}팀)(?:만|으로|로)?(?:다시)?(?:보여줘|조회해줘|바꿔줘)?$/.test(q);
  if(['S029','S052'].includes(previous?.id)&&(teamScope||/^(전체팀|선택한팀|그중)(만)?(금액순으로|증빙과함께)?(보여줘)?$/.test(q))){
    follow=true;id=previous.id;
  }
  if (!id && (prohibitedRevision(raw)||!q)) return null;
  // A comparison is relative to the chosen month, including across January.
  // Keep explicit months separate and reject two different base periods.
  const comparison=!!(previous?.portfolio||/수익률|정산율|손익|수익성/.test(q))&&
    /(?:전월|이전달|전달|지난달)(?:과|이랑|랑|하고|대비|비교|대조|차이)/.test(q)&&/비교|대조|대비|차이/.test(q);
  const periodText=comparison?q.replace(/전월|이전달|전달|지난달/,''):q;
  if (!id && (periodText.match(new RegExp(when,'g'))?.length>1 || /작년|올해|내년|지지난달|승인해|삭제해|실제로|송금|보내줘|발송해|주민번호|지급해|수정해|제외|반영해|전송해/.test(q))) return null;
  const range=dates(periodText,day);
  if(range===null||(!id&&range&&/부터|까지|~|오늘|어제|내일|이번주|지난주/.test(q)))return null;
  const short=q.replace(when,'').replace(/^(?:그중에서|그중|이중|거기서|같은조건으로|다시)/,'');
  if(/^(?:경비|경비내역)(?:중|에서)?(?:검토|점검|확인)(?:이|할|이필요한|필요한)?(?:것|건|항목)?(?:만)?(?:해줘|보여줘|알려줘)?$/.test(short)){
    if(range?.from&&range.from===range.to)return null;
    return {id:'S029',expenseReview:true,day,...(range||monthRange(base.from.slice(0,7))),follow:false,format:out.format||''};
  }
  if(!id||previous?.flow){
    const route=dialogue(q,previous,base,day,range,short,out.format);
    if(route)return route;
    if(previous?.flow&&follow)return null;
  }
  if(!id&&(/수익률|정산율|손익|매출대비|수익성|팀별매출|적자/.test(q)||previous?.portfolio)){
    const composite=portfolioRequest(comparison?q.replace(/지난달/,'전월'):q,previous,base,day,range,out.format);
    if(composite)return composite;
    if(comparison||/수익률|정산율|손익|수익성/.test(q))return null;
  }
  const team=short.match(/(\d{1,3}팀)/)?.[1];
  const allTeams=/전체팀|전팀|모든팀/.test(short);
  const support=/외부지원|외부노무/.test(short);
  const filter=/^(?:\d{1,3}팀|전체팀|전팀|모든팀|전체|양쪽|양방향|간곳|온곳|현장별|팀별|상세|합계|공수|금액|만|의|로|으로|을|를|도|다시|해줘|정리해줘|보여줘|알려줘|조회|월별)*$/;
  const changePeriod=range&&/^(?:로|으로|만|도|은|는)?(?:다시)?(?:보여줘|조회해줘|바꿔줘|해줘)?$/.test(short);
  if(!id&&!changePeriod&&!/제외|말고|빼줘|수정해|전송해|승인해|하지마/.test(short)){
    const noun=short.replace(/^에/,'');
    id=exampleMatch(noun,byLabel)||colloquialId(noun);
  }
  if(previous?.flow==='brief'&&changePeriod)return null;
  if (!id && previous && (changePeriod || (previous.id==='S041'&&short&&(teamScope||filter.test(short))))) {
    follow=true; id=previous.id;
  }
  if (!id && support && !/제외|빼|아닌|말고|하지|승인|지급|반영|취소|(\d+)월|내부지원/.test(short)) id='S041';
  if (!id && /내부지원/.test(short)&&/대조|차이|양쪽/.test(short)) id='S043';
  if (!id && /급여/.test(short)&&/공수/.test(short)&&/차이|비교|대조/.test(short)) id='S053';
  if (!id && /중복|이중/.test(short)&&/청구/.test(short)&&/숙소/.test(short)&&/차량/.test(short)) id='S033';
  if (!id) {
    const withoutDate=short.replace(/^에/,'');
    id=exact.get(withoutDate)||exact.get('이번달'+withoutDate)||exact.get('지난달'+withoutDate)||
      (range&&exact.get('어제'+withoutDate));
    if (!id) {
      const parsed=benchRequest(out.text,next&&{job:next.id,id:next.id});
      if (parsed && examples.has(parsed.job)) {id=parsed.job;follow=!!parsed.refine;}
    }
  }
  if (!id || !examples.has(id)) return null;
  if(range&&range.from===range.to){
    const filters=work[id].sources.map(k=>ledgers[k].filter);
    if(!filters.some(f=>['date','transactionDate'].includes(f))||filters.some(f=>['yearMonth','settlement','monthLog'].includes(f)))return null;
  }
  if(id==='S016'&&range&&range.from!==range.to)return null;
  const prev=follow?previous:{}, original=range||prev.from&&{from:prev.from,to:prev.to}||
    (id==='S001'?period('이번달',day):monthRange(base.from.slice(0,7)));
  const window=range||follow?original:rangeFor(id,original,day);
  const direction=/양쪽|양방향|간곳.*온곳|온곳.*간곳/.test(q)?'':/간곳|지원간/.test(q)?'간 곳':
    /온곳|지원온/.test(q)?'온 곳':prev.direction||'';
  return {...prev,...window,day,id,follow,basisOnly:!!(changePeriod&&prev.basisOnly),tabular:changePeriod?prev.tabular:undefined,
    narrow:follow && !teamScope && (!range || !!short && [raw,q].includes(practiceText(next?.next||''))) || !!prev.narrow,
    candidate:ordinal?(({첫:1,한:1,두:2,세:3,네:4})[ordinal]||Number(ordinal))-1:undefined,
    team:allTeams?'':team||prev.team||'',selectedTeamId:team||allTeams?'':prev.selectedTeamId,direction,
    detail:/현장별|상세|내역서/.test(q)?true:/팀별|합계/.test(q)?false:!!prev.detail,
    format:out.format||(/pdf/.test(raw)&&id!=='S082'?'pdf':id==='S055'||id==='S084'?'xlsx':'')};
}
export function followUp(job,report){
  const id=job.id, example=examples.get(id).next;
  const teams=report?.controls?.find(x=>x.key==='team');
  if(teams?.options?.length&&['S041','S029','S052'].includes(id)){
    if(id==='S041')return job.direction?'양쪽을 보여줘':job.detail?'팀별로 보여줘':'현장별로 보여줘';
    const scope=teams.selected?'선택한 팀':'전체 팀';
    return scope+(id==='S029'?' 금액순으로 보여줘':' 증빙과 함께 보여줘');
  }
  return example;
}

// Only resolve a named field of the current form. No free text, identifiers or
// selections leave the browser. A stale or ambiguous choice requires a new selection.
export function formReply(text,controls){
  const q=practiceText(text).replace(/^(?:그중|여기서|그럼)/,'');
  if(!q||prohibitedRevision(q)||!controls?.length)return;
  const site=controls.find(c=>c.key==='site'&&c.optional&&c.options);
  if(site&&/^.{2,40}(?:만|현장)(?:보여줘|조회해줘|바꿔줘)?$/.test(q)){
    const name=q.replace(/(?:현장)?(?:만|현장)(?:보여줘|조회해줘|바꿔줘)?$/,'');
    const matches=site.options.filter(([,v])=>practiceText(v.split(' · ')[0]).includes(name));
    if(matches.length===1)return {key:'site',value:matches[0][0],label:site.label+' 선택'};
    if(matches.length>1)return {error:'일치하는 현장이 여러 곳입니다. 현장 목록에서 선택해 주세요.'};
  }
  const pick=q.match(/^(첫|한|두|세|네|다섯|\d{1,4})번째([가-힣]*)?(?:을|를|만|으로|로)?(?:선택해줘|보여줘|해줘|조회해줘)?$/);
  if(pick){
    const n=({첫:1,한:1,두:2,세:3,네:4,다섯:5})[pick[1]]||Number(pick[1]);
    const name=(pick[2]||'').replace(/(?:선택해줘|보여줘|조회해줘|해줘)$/,'').replace(/(?:으로|을|를|만|로)$/,'');
    const choices=controls.filter(c=>c.options&&(!name||practiceText(c.label).includes(name)));
    if(choices.length!==1||!choices[0].options[n-1])return {error:'선택 항목과 순번을 확인해 주세요. 대상이 여러 종류라면 항목 이름을 함께 적어 주세요.'};
    return {key:choices[0].key,value:choices[0].options[n-1][0],label:choices[0].label+' 선택'};
  }
  const input=q.match(/^(?:새|제안|변경할월)?(금액|순액|실지급액|합계|수량|리스비|월리스비|가용인원|첫현장인원|인원)(?:은|는|을|를)?(\d{1,3}(?:,\d{3})+|\d+)(만원|원|개|명)?(?:으로|로)?(?:다시)?(?:계산해줘|비교해줘|보여줘|입력해줘|해줘)?$/);
  if(!input)return;
  const key=({금액:'amount',순액:'amount',실지급액:'amount',합계:'amount',수량:'quantity',리스비:'amount',월리스비:'amount',가용인원:'count',첫현장인원:'split',인원:'count'})[input[1]];
  const control=controls.find(c=>c.type==='number'&&c.key===key);
  const unit=input[3];
  const value=Number(input[2].replaceAll(',',''))*(unit==='만원'?10000:1);
  const validUnit=!unit||(key==='amount'?['만원','원'].includes(unit):key==='quantity'?unit==='개':unit==='명');
  if(!control||!validUnit||!Number.isSafeInteger(value))return {error:'현재 업무의 숫자 항목과 단위를 확인해 주세요.'};
  return {key,value:String(value),label:control.label+' 검토'};
}
export function analyze(job, data, access, fields={}, file=null) {
  return compute(job,data,access,fields,file,true);
}
function compute(job,data,access,fields,file,applyScope){
  const spec=reportSpec(job.id,access,data,job);
  if (!examples.has(job.id)||!spec||!access?.uid||spec.sources.some(k=>!permitted(access,k))) throw Error('permission');
  if (spec.sources.some(k=>!Array.isArray(data[k]))) throw Error('incomplete');
  const scoped=Object.fromEntries(spec.sources.map(k=>[k,data[k]]));
  serviceChecks(scoped,job);
  if(applyScope&&siteScope(job)){
    const scope=restrictScope(job,scoped);
    const next=payScope(job)?{...job,team:'',selectedTeamId:''}:job;
    const report=compute(next,scope.data,access,fields,file,false);
    return scopedResult(report,scope);
  }
  if(job.flow)return linkReports(job,scoped,access,spec,(j,d,a)=>compute(j,d,a,{},null,false),file);
  const c=context(job.id,scoped,{...job,fields,file,access});
  if(job.preview)return {...draftPreview(c),previewOnly:true,title:spec.label,draft:true,controls:c.controls,missing:c.missing,
    sources:spec.sources.map(k=>ledgers[k].name),from:job.from,to:job.to};
  const result=job.portfolio&&job.id==='S046'?portfolio(c):handlers[job.id](c);
  if (result.rows.length>20000) throw Error('limit');
  const absent=(job.portfolio?['settlement']:work[job.id].sources).filter(k=>!data[k].length&&!['local','attachment','events','history','own'].includes(ledgers[k].filter));
  const partialSources=absent.length>0&&work[job.id].sources.some(k=>data[k]?.length);
  const emptyMessage=result.emptyMessage||(absent.length?absent.map(k=>ledgers[k].name).join(' · ')+' 원장에 조회된 자료가 없습니다.':
    result.review?'근거를 확인할 수 있는 대상이 없습니다.':job.narrow?'추가 조건을 충족하는 행이 없습니다.':'현재 조건과 일치하는 행이 없습니다.');
  const report={...result,emptyMessage,partialSources,emptySources:absent.map(k=>ledgers[k].name),title:spec.label,draft:spec.draft,controls:c.controls,missing:c.missing,
    sources:spec.sources.map(k=>ledgers[k].name),from:job.from,to:job.to};
  const basis=job.expenseReview?null:sourceAnalysis(c,report);
  if(job.basisOnly)return basis||{...report,rows:[],missing:['현재 근거 분석표가 없습니다. 원래 결과에서 조회 조건을 확인해 주세요.']};
  return basis?{...report,basis}:report;
}

// A valid, empty read can be documented. Never create a business row, eligibility
// decision or zero amount, or issue a receipt for a failed or incomplete read.
export function emptyReceipt(report){
  if(!report||report.error||report.missing?.length||report.rows?.length!==0||!report.emptyMessage)return null;
  const state=report.review?'근거 확인':report.noRank?'수익률 미산출':report.sourceStatus||
    (report.partialSources?'일부 자료 없음':report.emptySources?.length?'원장 0건':'조건 일치 0건');
  return {title:report.title+' · 조회 확인서',from:report.from,to:report.to,sources:report.sources,missing:[],
    ...table('업무|조회 상태|확인 내용',[[report.title,state,report.review||report.summary||report.emptyMessage]],
      '조회 결과가 비어 있어 상태와 근거만 표시합니다. 금액·공수·지급 여부는 확정하지 않습니다. '+(report.note||''))};
}

export function restoredJob(t,from,format,day=today()){
  if(!t?.job||!examples.has(t.job.id)||['S001','S003'].includes(t.job.id))return null;
  const range=monthRange(from.slice(0,7));
  if(t.job.id==='S016'){
    const chosen=range.from.slice(0,7)+t.job.from.slice(7);
    if(chosen>range.to)return null;
    range.from=range.to=chosen;
  }
  return {...t.job,...range,restore:t.fields,day,follow:false,format:format||''};
}

export function dailyOutput(filters, data, sources) {
  const teams=new Map(data.list.map(g=>[g.key,g]));
  for (const kind of filters.bills) {
    if (!sources?.[kind]) throw Error('incomplete');
    for (const key of sources[kind].sums.keys()) {
      if (!teams.has(key)&&(!filters.teams.length||filters.teams.includes(key)))
        teams.set(key,{key,label:data.teamNames.get(key)||'일보와 연결되지 않은 팀'});
    }
  }
  const title=labels[filters.view], bills=filters.bills.map(k=>billKinds[k].label);
  const head=[title,'상세','일보 수','실인원','공수',...bills.map(s=>s+'(원)')];
  const body=[...teams.values()].map(g=>[g.label,g.detail||'—',g.reports?.size??'일보 없음',
    !g.reports||g.partial?null:g.people.size,!g.reports||g.unknown?null:g.units/10000,
    ...filters.bills.map(k=>{const item=sources[k].sums.get(g.key);return !item?'청구서 없음':item.unknown?null:item.amount;})]);
  return {title,from:filters.from,to:filters.to,sources:['출역일보',...bills],missing:[],
    ...table(head.join('|'),body,(filters.confirmed?'확정분만':'미확정분 포함')+' · 일보 '+data.total.reports.size+'건 · '+
      (data.total.unknown?'공수 확인 필요':'총 '+data.total.units/10000+'공수')+
      (bills.length?' · 팀 청구 월 합계, 개인 청구 제외':''))};
}

// Follow-ups act on the displayed rows. They cannot select another ledger or run a write.
const measures=/공수|금액|청구액|노무비|차이|차액|합계|인원|건수|공제|수량|입고|출고|변동|잔액|급여|매출|부족|지급액|가불|총액|토큰|요청수|실인원|일보수/;
export function askTable(text) {
  const raw=spoken(text).replace(/^(?:그중에서|그중|여기서|이결과에서|이표에서|이중|그결과의)/,'')
    .replace(/(이|가)?(?:가장)?(?:높은|많은|큰)(?:순서로|순)?(\d+)(팀|개|명|행|건)/,'상위$2$3')
    .replace(/(이|가)?(?:가장)?(?:낮은|적은|작은)(?:순서로|순)?(\d+)(팀|개|명|행|건)/,'하위$2$3');
  if(/^(?:총|전체)?(?:몇건|몇개|몇행|행수|건수)(?:이야|야|인가요|알려줘|보여줘)?$/.test(raw))return {action:'count'};
  const q=raw
    .replace(/(?:을|를|으로|로|만)?(?:정리해줘|분석해줘|계산해줘|정렬해줘|보여줘|알려줘|얼마야|몇개야|몇건이야|해줘)$/,'');
  if (/^(?:분석|요약|요약해줘|합계|총합|전체합계|총액|총합계|통계|몇건|행수|평균)$/.test(q))
    return {action:'stats'};
  if (/^(?:이전표|원래표|목록|원래대로|분석해제|정렬해제)$/.test(q)) return {action:'reset'};
  const terms=q.match(/^([가-힣]{1,12}?)(?:이|가|의|을|를)?(?:기준)?(합계|평균|내림차순|오름차순|큰순서|큰순|많은순|높은순|작은순|상위|하위)(\d{1,3})?(?:개|건|팀|명|행)?만?$/);
  if (!terms||!measures.test(terms[1])) return null;
  const [,key,op,n]=terms;
  if (/합계|평균/.test(op)) return {action:'stats',key};
  return {action:'order',key,desc:!/오름차순|작은순|하위/.test(op),n:Number(n)||0};
}
export function refine(report,request) {
  if (!report?.rows?.length || report.missing?.length || !request || request.action==='reset') return report;
  if(report.sections)report={...report,sections:undefined};
  if(report.separateCounts&&request.action==='stats')return {...report,missing:['집계 범위가 서로 겹쳐 합계와 평균을 계산하지 않습니다. 원래 표에서 항목별 건수를 확인하세요.']};
  if (['stats','count'].includes(request.action)&&request.subset?.action==='order') {
    report=refine(report,request.subset);
    if(report.missing?.length)return report;
  }
  const {columns,rows}=report;
  if(request.action==='count')return {...report,...table('대상|결과 행 수',[[report.title,rows.length]],'현재 조건의 전체 결과 행 수입니다. '+report.note),title:report.title+' · 건수'};
  const numeric=columns.map((col,i)=>({i,col,label:col.replace(/\(원\)|\s+/g,'')}))
    .filter(({i,label})=>rows.some(r=>typeof r[i]==='number')&&!/일자|날짜|순번|행번호|원본행|^행$|사진순번|개정|비율|버전|연도/.test(label));
  const key=request.key;
  const exact=numeric.filter(x=>x.label===key);
  const matches=exact.length?exact:numeric.filter(x=>!key||x.label.includes(key)||key==='금액'&&x.col.endsWith('(원)'));
  const suffix=key?' · '+key:'';
  if(!key&&!matches.length&&request.action==='stats')return refine(report,{action:'count'});
  if (!matches.length || (key&&matches.length>1)) return {...report,missing:['숫자 열을 하나로 지정해 주세요. '+numeric.map(x=>x.col).join(' · ')]};
  if(mixedQuantities(report)&&matches.some(x=>quantityColumn(x.col))){
    return {...report,missing:['단위가 다르거나 미확인인 항목이 있어 수량·단가의 집계와 순위를 보류했습니다. 같은 단위의 항목을 확인해 주세요.']};
  }
  const header=report.title+' · ';
  if (request.action==='stats') {
    const stats=matches.map(({col,i})=>{
      const values=rows.map(r=>r[i]).filter(Number.isFinite);
      const total=Math.round(values.reduce((a,b)=>a+b,0)*10000)/10000;
      const complete=values.length===rows.length&&Math.abs(total)<=Number.MAX_SAFE_INTEGER;
      const canSum= !/단가|기한|경과일|잔여일|건설사|시작월|%|수익률/.test(col)&&!columns.includes('문서 번호');
      return [col,values.length,rows.length-values.length,complete&&canSum?total:'—',complete?Math.round(total/values.length*10000)/10000:'—',
        Math.min(...values),Math.max(...values)];
    });
    return {...report,...table('항목|숫자 행|미확인|합계|평균|최소|최대',stats,
      '표에 표시한 '+rows.length+'행 기준입니다. 미확인 값이 있으면 합계·평균을 생략합니다. '+report.note),title:header+'요약'+suffix};
  }
  const {i,col}=matches[0];
  if (rows.some(row=>!Number.isFinite(row[i]))) return {...report,missing:[col+'에 미확인 값이 있어 순위를 보류했습니다.']};
  const sorted=[...rows].sort((a,b)=>request.desc?b[i]-a[i]:a[i]-b[i]);
  const n=request.n;
  return {...report,title:header+col+(request.desc?' 내림차순':' 오름차순'),
    rows:n&&n<rows.length?sorted.filter((r,j)=>j<n||r[i]===sorted[n-1][i]):sorted,
    note:(n?n+'행까지 동점 포함. ':'')+report.note};
}
