import {period, today, monthRange, labels, billKinds} from '../reports.mjs';
import {work, ledgers, rangeFor, permitted} from './catalog.mjs';
import {practiceExamples} from './practiceExamples.ts';
import {practiceText, prohibitedRevision} from './practiceText.ts';
import {benchRequest} from './benchRequest.ts';
import {context, table} from './common.mjs';
import {reports,register} from './reports.mjs';
import {operations,accounting} from './operations.mjs';
import {people,desk} from './people.mjs';
import {trade,documents,audit} from './documents.mjs';

export const handlers={...reports,...register,...operations,...accounting,...people,...desk,...trade,...documents,...audit};
export const examples=new Map(practiceExamples.map(x=>[x.id,x]));
const exact=new Map(practiceExamples.flatMap(x=>[x.ask,work[x.id].label,x.id].map(s=>[practiceText(s),x.id])));
const when=/(지난달|이번달|전월|금월|20\d{2}(?:년|[-.])(?:1[012]|0?[1-9])월?)/;
const output=/(?:[,\s]*(?:그리고|해서|하고|만들고|보여주고|정리하고|결과를|결과|그대로|이걸|이거|그걸|위표를|이표를|해당결과를|파일로)*)?\s*((?:엑셀|xlsx|excel|pdf)(?:과|와|및|랑|,|·|하고|\/|\s)*(?:엑셀|xlsx|excel|pdf)?)\s*(?:파일)?(?:로|으로|도|을|를)?\s*(?:추출|내보내|다운로드|저장|생성|만들어|뽑아|받기|출력)?(?:해)?(?:줘|주세요|줘요)?[.!~]*$/i;
export function exportRequest(text) {
  if (prohibitedRevision(practiceText(text))) return {text};
  const q=text.trim().replace(/(저장|생성|다운로드|출력|추출)\s+해/g,'$1해').replace(/(해|만들어|내보내|뽑아)\s+(줘|주세요)/g,'$1$2')
    .replace(/(엑셀|xlsx|pdf|excel)\s*(?:이?랑|과|와|및|,|·|하고|\/|\s)\s*(엑셀|xlsx|pdf|excel)/gi,'$1·$2');
  const m=output.exec(q);
  if (!m) return {text};
  const file=/pdf/i.test(m[1])?(/엑셀|xlsx|excel/i.test(m[1])?'both':'pdf'):'xlsx';
  const prefix=q.slice(0,m.index).replace(/(?:이\s*결과를?|조회\s*결과를?|이\s*표를?|그\s*결과를?|^(?:이|그|위|조회))\s*$/,'').trim();
  return {text:prefix,format:file};
}
function dates(q,day) {
  const m=when.exec(q)?.[0];
  if (!m) return;
  if (m[0]==='2') return monthRange(m.slice(0,4)+'-'+m.slice(5).replace('월','').padStart(2,'0'));
  return period(({전월:'지난달',금월:'이번달'})[m]||m,day);
}
export function parseWork(text, previous, base, day=today()) {
  const raw=practiceText(text), out=exportRequest(text), q=practiceText(out.text);
  const next=previous && examples.get(previous.id);
  let follow=!!next && practiceText(next.next)===raw;
  let id=follow ? previous.id : exact.get(raw) || exact.get(q);
  const ordinal=previous?.id==='S023'&&q.match(/^(첫|한|두|세|네|\d{1,3})번째후보(?:로|만)?(?:접수내용을)?(?:다시)?(?:보여줘|선택해줘)?$/)?.[1];
  if(ordinal){follow=true;id='S023';}
  if(['S029','S052'].includes(previous?.id)&&/^(전체팀|선택한팀|그중)(만)?(금액순으로|증빙과함께)?(보여줘)?$/.test(q)){
    follow=true;id=previous.id;
  }
  if (!id && (prohibitedRevision(raw)||!q)) return null;
  if (!id && (q.match(new RegExp(when,'g'))?.length>1 || /승인해|삭제해|실제로|송금|보내줘|발송해|주민번호|지급해|수정해|제외|반영해|전송해/.test(q))) return null;
  const range=dates(q,day);
  const short=q.replace(when,'').replace(/^(?:그중에서|그중|이중|거기서|같은조건으로|다시)/,'');
  const team=short.match(/(\d{1,3}팀)/)?.[1];
  const support=/외부지원|외부노무/.test(short);
  const filter=/^(?:\d{1,3}팀|전체팀|전팀|전체|양쪽|양방향|간곳|온곳|현장별|팀별|상세|합계|공수|금액|만|의|로|으로|을|를|도|다시|해줘|정리해줘|보여줘|알려줘|조회|월별)*$/;
  if (!id && previous && (range || short) && filter.test(short) &&
      (previous.id==='S041' || (range && /^(?:로)?(?:다시)?(?:보여줘|조회해줘)?$/.test(short)))) {
    follow=true; id=previous.id;
  }
  if (!id && support && !/제외|빼|아닌|말고|하지|승인|지급|반영|취소|(\d+)월/.test(short)) id='S041';
  if (!id && /내부지원/.test(short)&&/대조|차이|양쪽/.test(short)) id='S043';
  if (!id && /급여/.test(short)&&/공수/.test(short)&&/차이|비교|대조/.test(short)) id='S053';
  if (!id && /중복|이중/.test(short)&&/청구/.test(short)&&/숙소/.test(short)&&/차량/.test(short)) id='S033';
  if (!id) {
    const withoutDate=short.replace(/^에/,'');
    id=exact.get(withoutDate)||exact.get('이번달'+withoutDate)||exact.get('지난달'+withoutDate);
    if (!id) {
      const parsed=benchRequest(text,next&&{job:next.id,id:next.id});
      if (parsed && examples.has(parsed.job)) {id=parsed.job;follow=!!parsed.refine;}
    }
  }
  if (!id || !examples.has(id)) return null;
  const prev=follow?previous:{}, original=range||prev.from&&{from:prev.from,to:prev.to}||
    (id==='S001'?period('이번달',day):monthRange(base.from.slice(0,7)));
  const window=range||follow?original:rangeFor(id,original,day);
  const direction=/양쪽|양방향|간곳.*온곳|온곳.*간곳/.test(q)?'':/간곳|지원간/.test(q)?'간 곳':
    /온곳|지원온/.test(q)?'온 곳':prev.direction||'';
  return {...prev,...window,day,id,follow,tabular:undefined,narrow:follow && (!range || !!short && practiceText(next?.next||'')===raw) || !!prev.narrow,
    candidate:ordinal?(({첫:1,한:1,두:2,세:3,네:4})[ordinal]||Number(ordinal))-1:undefined,
    team:/전체팀|전팀/.test(short)?'':team||prev.team||'',direction,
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
export function analyze(job, data, access, fields={}, file=null) {
  const spec=work[job.id];
  if (!examples.has(job.id)||!spec||!access?.uid||spec.sources.some(k=>!permitted(access,k))) throw Error('permission');
  if (spec.sources.some(k=>!Array.isArray(data[k]))) throw Error('incomplete');
  const c=context(job.id,data,{...job,fields,file,access});
  const result=handlers[job.id](c);
  if (result.rows.length>20000) throw Error('limit');
  return {...result,title:spec.label,draft:spec.draft,controls:c.controls,missing:c.missing,
    sources:spec.sources.map(k=>ledgers[k].name),from:job.from,to:job.to};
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
  const q=practiceText(text).replace(/^(?:그중에서|그중|여기서|이결과에서|이표에서|이중|그결과의)/,'')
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
  if (request.action==='stats'&&request.subset?.action==='order') {
    report=refine(report,request.subset);
    if(report.missing?.length)return report;
  }
  const {columns,rows}=report;
  const numeric=columns.map((col,i)=>({i,col,label:col.replace(/\(원\)|\s+/g,'')}))
    .filter(({i,label})=>rows.some(r=>typeof r[i]==='number')&&!/일자|날짜|순번|행번호|원본행|사진순번|개정|비율|버전|연도/.test(label));
  const key=request.key;
  const exact=numeric.filter(x=>x.label===key);
  const matches=exact.length?exact:numeric.filter(x=>!key||x.label.includes(key)||key==='금액'&&x.col.endsWith('(원)'));
  const suffix=key?' · '+key:'';
  if (!matches.length || (key&&matches.length>1)) return {...report,missing:['숫자 열을 하나로 지정해 주세요. '+numeric.map(x=>x.col).join(' · ')]};
  const header=report.title+' · ';
  if (request.action==='stats') {
    const stats=matches.map(({col,i})=>{
      const values=rows.map(r=>r[i]).filter(Number.isFinite);
      const total=Math.round(values.reduce((a,b)=>a+b,0)*10000)/10000;
      const complete=values.length===rows.length&&Math.abs(total)<=Number.MAX_SAFE_INTEGER;
      const canSum= !/단가|기한|경과일|잔여일|건설사|시작월/.test(col)&&!columns.includes('문서 번호');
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
