import {monthRange,billHeaders,billTotals} from '../reports.mjs';
import {active,arr,group,num,round,sum,sub,table,teamChoice} from './common.mjs';
import {shiftMonth} from './memory.mjs';
import {prohibitedRevision} from './practiceText.ts';

// One read-only composition of the existing settlement report. There are still
// 80 distinct catalog entries. A model cannot choose collections or operators.
export function portfolioRequest(q,previous,base,day,range,format=''){
  const continuing=previous?.portfolio;
  if(!q||prohibitedRevision(q)||/제외|빼줘|실제로|승인해|송금|삭제|수정|보내줘|전송|저장해|반영해|등록해|부터|까지|작년|올해/.test(q))return;
  const first=/팀/.test(q)&&/수익률|정산율|손익|매출대비|수익성/.test(q);
  if(!continuing&&!first)return;
  const clean=q.replace(/20\d\d[-.]\d{1,2}월?|20\d\d년|(?:1[012]|0?[1-9])월|이번달|지난달/g,'').replace(/(낮은|높은|좋은|나쁜)팀(\d{1,2})개/g,'$1$2팀');
  const rank=clean.match(/(?:하위|상위|낮은|높은|좋은|나쁜)(\d{1,2})(?:개|팀)/);
  const team=clean.replace(rank?.[0]||'','').match(/(\d{1,3}팀)/)?.[1];
  const compare=/전월|전달|이전달|지난달과/.test(clean)&&/비교|대조|대비|차이/.test(clean);
  const why=/원인|이유|비용구조/.test(q),proof=/원장대조|원본근거|원장근거/.test(q);
  const all=/전체팀|모든팀|순위해제/.test(q),summary=/정산표|수익률표|종합표/.test(q);
  if(!first&&!rank&&!compare&&!why&&!proof&&!all&&!summary&&!team)return;
  if(clean.replace(/(?:전체|팀별|팀|각|모든|정산표|정산|수익률표|수익률|정산율|손익|수익성|매출|인건비|급여|숙소비|차량비|경비|비용구조|원장대조|원장근거|원본근거|근거|기준|가장|정리|요약|달|종합표|전월|전달|이전달|하위|상위|낮은|높은|좋은|나쁜|순위해제|상세|원인|이유|비교|대조|대비|차이|계산|분석|봐줘|보여줘|알려줘|확인|해줘|줘|골라서|그중에서|그중|그래프|차트|추가|넣어줘|다시|만|개|의|로|은|는|으로|이|가|을|를|에|별|와|과|및|하고|이랑|랑|해서|도|등|좀|,|·|\d)/g,''))return;
  if(rank&&Number(rank[1])<1)return;
  if((team&&(all||rank))||/\d/.test(clean.replace(rank?.[0]||'','').replace(team||'','')))return;
  const keep=continuing&&!range;
  const period=range||keep&&{from:previous.from,to:previous.to}||monthRange(base.from.slice(0,7));
  if(period.from===period.to)return;
  return {id:'S046',portfolio:true,day,...period,follow:!!keep,format,chart:/그래프|차트/.test(q)||!!(keep&&previous.chart),
    team:all?'':team||keep&&previous.team||'',selectedTeamId:team||all?'':keep?previous.selectedTeamId:undefined,
    compare:compare||!!(keep&&previous.compare),rank:rank?{n:Number(rank[1]),desc:/높은|상위|좋은/.test(rank[0])}:all?null:keep?previous.rank:null,
    mode:proof?'proof':why?'why':summary||first?'summary':keep&&previous.mode!=='proof'?previous.mode:'summary'};
}

const total=rows=>rows.length?sum(rows.map(r=>r.amount)):0;
const kinds=['sales','purchases','deductions','additions'];
const costTypes=['daily_wage_payroll','monthly_wage_payroll','service_team_payroll'];
function amounts(doc){
  if(!doc||!kinds.every(k=>Array.isArray(doc[k])&&doc[k].every(x=>x&&Number.isSafeInteger(num(x.amount))&&num(x.amount)>=0)))return;
  if(kinds.some(k=>{const ids=doc[k].map(r=>r.id);return ids.some(id=>!id)||new Set(ids).size!==ids.length;}))return;
  const [sales,buy,minus,plus]=kinds.map(k=>total(doc[k]));
  if(![sales,buy,minus,plus].every(Number.isSafeInteger))return;
  const net=sales-buy-minus+plus;
  if(!Number.isSafeInteger(net))return;
  const cost=origin=>total(doc.deductions.filter(r=>origin.includes(r.origin)));
  const wages=cost(costTypes),rooms=cost(['accommodation_billing']),cars=cost(['vehicle_billing']),claims=cost(['team_expense_claim']);
  const other=minus-wages-rooms-cars-claims;
  return {sales,buy,minus,plus,net,rate:sales>0?round(net/sales*100):null,wages,rooms,cars,claims,other};
}
function evidence(d,month){
  const bills=k=>billTotals(billHeaders(d[k].map(b=>({id:b.id,data:b})),month),null,true);
  const rooms=bills('rooms'),cars=bills('cars');
  const wages=new Map(group(d.payroll.filter(r=>r.yearMonth===month&&active(r)),r=>r.teamId));
  const claims=new Map(group(d.expenses.filter(r=>r.yearMonth===month&&active(r)&&['approved','paid','승인','지급'].includes(r.status)),r=>r.chargeToTeamId||r.teamId));
  const bill=(map,id)=>map.get(id)?.unknown?null:map.get(id)?.amount;
  return id=>{
    const pay=wages.get(id);
    const items=pay?.length===1?arr(pay[0].rows).filter(r=>r.isValid!==false&&(!r.teamId||r.teamId===id)):[];
    const gross=sum(items.map(r=>r.grossAmount??r.paymentSnapshot?.grossAmount));
    return [gross,bill(rooms,id),bill(cars,id),sum((claims.get(id)||[]).map(r=>r.amount))];
  };
}
const topCost=a=>a?Object.entries({'매입':a.buy,'급여':a.wages,'숙소':a.rooms,'차량':a.cars,'청구 경비':a.claims,'기타 공제':a.other})
  .filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1])[0]?.[0]||'없음':'확인 필요';
export function portfolio(c){
  const d=c.data;
  const previous=shiftMonth(c.from,-1).from.slice(0,7);
  const byTeam=(list,m)=>new Map(group(list.filter(x=>active(x)&&x.yearMonth===m&&x.teamId),r=>r.teamId));
  const current=byTeam(d.settlement,c.month);
  const prior=byTeam(arr(d.priorSettlement),previous);
  const verify=evidence(d,c.month);
  const options=Array.from(current,([id,rows])=>({id,name:rows[0].teamName}));
  const selected=teamChoice(c,'정산 팀',options);
  let unknown=0,draft=0;
  let rows=c.missing.length?[]:options.filter(o=>!selected||selected.id===o.id).map(({id,name})=>{
    const docs=current.get(id),doc=docs.length===1?docs[0]:null;
    const a=amounts(doc),before=prior.get(id),b=before?.length===1?amounts(before[0]):null;
    const status=!doc?'복수 원본':!a?'항목 확인':doc.confirmedAt?'확정':'미확정';
    if(a?.rate==null)unknown++;
    if(!doc?.confirmedAt)draft++;
    const refs=verify(id);
    const cost=[a?.wages,a?.rooms,a?.cars,a?.claims];
    const check=refs.map((v,i)=>v==null||cost[i]==null?'미확인':v===cost[i]?'일치':'범위·차이 확인');
    return {name,a,b,status,refs,cost,check,oldStatus:!b?'비교 불가':before[0].confirmedAt?'확정':'미확정'};
  });
  if(c.rank){
    rows=rows.filter(r=>r.a?.rate!=null).sort((x,y)=>(x.a.rate-y.a.rate)*(c.rank.desc?-1:1));
    const edge=rows[c.rank.n-1]?.a.rate;
    rows=rows.filter((r,i)=>i<c.rank.n||r.a.rate===edge);
  }
  const note='정산 기준 수익률 = (매출 − 매입 − 공제 + 가산) ÷ 매출 × 100. 회사 영업이익률과 구분합니다. 미확정·중복 원본 '+draft+'팀, 비율 미산출 '+unknown+'팀.'+
    (c.rank?' '+(c.rank.desc?'상위 ':'하위 ')+c.rank.n+'팀까지 동률 포함.':'')+(c.compare?' 비교 월 '+previous+'.':'');
  const compare=c.compare?'|전월 상태|전월(%)|증감(%p)':'';
  const last=r=>c.compare?[r.oldStatus,r.b?.rate,sub(r.a?.rate,r.b?.rate)]:[];
  if(c.mode==='proof')return table('팀|상태|항목|정산 공제(원)|대조 원장(원)|공제−원장(원)|확인',
    rows.flatMap(r=>['급여 총액','숙소','차량','승인 경비'].map((label,i)=>[r.name,r.status,label,r.cost[i],r.refs[i],sub(r.cost[i],r.refs[i]),r.check[i]])),
    '월 급여 총액, 확정 팀 청구서, 승인 경비를 별도로 비교합니다. 공제 범위와 다를 수 있어 추가 차감하지 않습니다. 원장이 없으면 차액을 보류합니다.');
  if(c.mode==='why')return table('팀|상태|급여|숙소|차량|청구 경비|기타 공제|매입|최대 비용|수익률(%)'+compare,
    rows.map(r=>[r.name,r.status,...r.cost,r.a?.other,r.a?.buy,topCost(r.a),r.a?.rate,...last(r)]),
    '단위 원. 정산서에서 금액이 가장 큰 비용 항목을 표시합니다. 원인을 단정하지 않습니다. '+note);
  return table('팀|상태|매출(원)|매입(원)|공제(원)|가산(원)|정산 순액(원)|수익률(%)|원장 대조'+compare,
    rows.map(r=>[r.name,r.status,r.a?.sales,r.a?.buy,r.a?.minus,r.a?.plus,r.a?.net,r.a?.rate,
      r.check.every(x=>x==='일치')?'4개 일치':r.check.filter(x=>x==='일치').length+'개 일치 · 확인 필요',...last(r)]),note);
}
