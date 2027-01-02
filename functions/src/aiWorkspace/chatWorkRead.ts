import * as admin from 'firebase-admin';
import type {https} from 'firebase-functions/v1';
import {randomUUID} from 'node:crypto';
import {compact,readDays,readMonth,teamChoice,WorkState} from './chatWork';
import {authorizeWorkspace,WorkspaceAccess} from './data';
import {reject} from './intakeFields';
import {koreaDay} from './routines/logic';
import {compareDailyBoard} from './missingDaily';
import {AiPlan} from './contract';
import {buildSettlementResult,settlementDocumentId} from './settlements';
import {buildSettlementEvidence} from './settlementEvidence';
import * as balance from './balance/store';
import {validate} from './balance/logic';
import * as billing from './billingTransfer/store';
import {catalog,endOf,first,last,labels} from './billingTransfer/model';
import {compareTransfer} from './billingTransfer/engine';

type Tx=FirebaseFirestore.Transaction;
type State<K>=Extract<WorkState,{kind:K}>;
const ask=(state:WorkState,message:string)=>({state,message,messageOnly:true as const});
function answer<T>(state:WorkState,message:string,workflow:T){
  if(Buffer.byteLength(JSON.stringify(workflow))>350000)return ask(state,'자료가 많습니다. 한 팀이나 한 거래처로 좁혀 주세요.');
  return {state,message,workflow,messageOnly:false as const};
}
const money=(n:number)=>n.toLocaleString('ko-KR')+'원';
const denied=()=>reject('permission-denied','해당 원본의 조회 권한이 필요합니다.');

async function daily(tx:Tx,q:string,today:string,old:State<'daily'>,teams:{id:string;name:string}[],conditionsOnly:boolean){
  const {days,invalid}=readDays(q,today);
  const choice=teamChoice(q,old.team);
  const day=invalid||days.length>1||days[0]>today||/까지|~|부터/.test(q)?'':days[0]||old.day;
  const state={...old,day,team:choice||'all'};
  if(choice===null||choice&&choice!=='all'&&teams.filter(t=>t.name===choice).length!==1)
    return ask({...state,team:'?'},'한 팀 또는 전체 팀을 선택해 주세요. 현장별 선택은 지원하지 않습니다.');
  if(!day)return ask(state,'확정 배정표를 대조할 하루를 알려주세요. 예를 들어 “어제”라고 답할 수 있습니다.');
  if(conditionsOnly)return {state,message:'',messageOnly:false as const};
  const db=admin.firestore();
  const board=(await tx.get(db.doc('schedule_confirmation_boards/'+day))).data();
  if(!board||board.date&&board.date!==day||board.status&&board.status!=='confirmed')
    return ask({...state,day:''},day+' 확정 배정표가 없어 누락 여부를 판단할 수 없습니다. 다른 날짜를 알려주세요.');
  const list=await tx.get(db.collection('daily_reports').where('date','==',day)
    .select('siteId','teamId','responsibleTeamId','status').limit(5001));
  if(list.size>5000)return ask(state,'일보가 5,000건을 넘어 대조를 중단했습니다.');
  const selected=teams.find(t=>t.name===choice);
  const compared=compareDailyBoard(board.assignments,list.docs.map(d=>d.data()),selected?.id||'all');
  const {checked,missing,uncertain}=compared;
  const groups=new Map<string,{team:string;sites:string[];draft:string}>();
  for(const row of missing){
    const id=row.teamId!;
    const group=groups.get(id)||{team:teams.find(t=>t.id===id)?.name||row.team,sites:[] as string[],draft:''};
    group.sites.push(row.site);
    groups.set(id,group);
  }
  const rows=[...groups.values()];
  if(state.notice)for(const group of rows){
    if(group.team==='팀명 미등록'||group.sites.includes('현장명 미등록')||rows.some(r=>r!==group&&r.team===group.team))continue;
    group.draft=group.team+' 담당자님, 안녕하세요.\n'+day+' 확정 배정표와 대조한 결과 '+group.sites.join(', ')+
      '의 작업일보가 확인되지 않았습니다. 작성 후 제출 부탁드립니다. 이미 제출하셨다면 현장과 담당 팀을 확인해 주세요. 감사합니다.';
  }
  const subject=day+' · '+(selected?.name||'전체 팀');
  return answer(state,subject+' 배정 '+checked+'건 중 '+(checked?'미제출 '+missing.length+'건':'대조할 배정 없음')+
    (uncertain?', 식별 불가 '+uncertain+'건':'')+(state.notice?' · 안내문 '+rows.filter(g=>g.draft).length+'건 작성, 발송 안 함':''),
    {kind:state.kind,subject,checked,missing:missing.length,uncertain,notice:state.notice,rows});
}

async function settlement(tx:Tx,q:string,today:string,old:State<'settlement'>,teams:{id:string;name:string}[],conditionsOnly:boolean){
  const period=readMonth(q,today),choice=teamChoice(q,old.team);
  const month=period===null?'':period||old.month;
  const state={...old,month,team:choice||''};
  const selected=choice==='all'?teams:teams.filter(t=>t.name===choice);
  if(!month||!choice||!selected.length||choice!=='all'&&selected.length!==1||selected.length>100)
    return ask({...state,team:selected.length&&(choice==='all'||selected.length===1)?state.team:''},
      !month?'확정 정산을 대조할 연월을 알려주세요. 한 번에 한 달씩 확인합니다.':'대조할 팀을 알려주세요. 팀 이름 한 개 또는 “전체 팀”으로 답해 주세요.');
  if(conditionsOnly)return {state,message:'',messageOnly:false as const};
  const plan:AiPlan={dataset:'settlementEvidence',operation:'aggregate',entity:'team',range:{startDate:month+'-01',endDate:endOf(month)},
    comparison:null,groupBy:'settlementTeam',filters:[],missingAccount:false,status:'',sortBy:'amount',direction:'desc',
    report:{format:'none',includeAmount:true,includeDetails:true,splitByGroup:false,title:'확정 정산 근거 대조'},clarification:''};
  const refs=selected.map(t=>admin.firestore().doc('system_configs/'+settlementDocumentId(month,t.id)));
  const docs=(await tx.getAll(...refs)).filter(d=>d.exists).map(d=>({id:d.id,data:d.get('data')}));
  const scope={worker:[],site:[],company:[],team:selected};
  const base=buildSettlementResult(randomUUID(),plan,docs,scope);
  const evidence=buildSettlementEvidence(base,docs,scope).evidence!;
  const {matched,difference,unavailable,review,invalid,noSettlement}=evidence.counts;
  const subject=month+' · '+(choice==='all'?'전체 팀':choice);
  const comparison=matched+difference?'일치 '+matched+'건, 금액 차이 '+difference+'건 ('+money(evidence.absoluteDifference)+')':'비교 가능한 금액이 없습니다';
  return answer(state,subject+' · '+comparison+' · 추가 확인 '+(unavailable+review+invalid+noSettlement)+'건입니다.',
    {kind:state.kind,subject,evidence,settlement:base.settlement!});
}

async function receivables(tx:Tx,uid:string,q:string,now:number,old:State<'balance'>,conditionsOnly:boolean){
  const a=await balance.owner(tx,uid);
  const {dates,partners}=a.choices;
  const {days,invalid,rest}=readDays(q,koreaDay(now));
  const baseOnly=days.length===1&&(/#(?:자)?(?:저장본|저장분|원본)/.test(rest)||
    !old.base&&dates.includes(days[0])&&!/#(?:거래)?기준/.test(rest));
  const base=days.length===2||baseOnly?days[0]:old.base;
  const asOf=baseOnly?old.asOf:days.at(-1)||old.asOf;
  const codes=q.toUpperCase().match(/BW-[A-Z0-9-]+/g)||[];
  const matches=partners.filter(p=>q.includes(compact(p.name))||q.includes(compact(p.name).replace(/^가상/,'')));
  const all=/전체거래처|모든거래처|거래처전체/.test(q);
  const partner=codes[0]||matches[0]?.id||(all?'all':old.partner);
  const state={...old,base,asOf,partner};
  if(invalid||days.length>2||base&&!dates.includes(base)||asOf&&(asOf<base||asOf>koreaDay(now)))
    return ask({...state,base:'',asOf:''},'저장본('+dates.join(' 또는 ')+')과 그 이후 거래 기준일을 순서대로 알려주세요.');
  const unrecognized=rest.replace(/저장본|거래기준일|기준일|기준|전체거래처|거래처전체|미수금|잔액|재등장|원인|추적|확인|대조|비교|조회|해줘|보여줘|#|으로|부터|까지/g,'');
  if((codes.length>1||!codes.length&&matches.length>1||codes.length&&matches.length&&!matches.some(p=>p.id===partner))||
      all&&(codes.length||matches.length)||partner!=='all'&&!partners.some(p=>p.id===partner)||
      !matches.length&&(/가상|[가-힣]+(?:건설|산업|상사|기업|개발|회사)|BW(?!-\d+)|업체만|\d+팀|현장/i.test(q)||
      !codes.length&&!all&&/[가-힣a-z0-9]{2,}만/i.test(unrecognized))){
    const choices=matches.length?matches:partners;
    return ask({...state,partner:''},'거래처를 한 곳으로 특정할 수 없습니다. ID로 선택해 주세요. '+choices.map(p=>p.name+' '+p.id).join(' · '));
  }
  if(!base||!asOf)return ask(state,!base?'비교할 저장본 날짜를 알려주세요. '+dates.join(' 또는 ')+
    ' 중 하나를 선택해 주세요.':'어느 거래일 기준까지 확인할까요?');
  const c=validate({mode:'once',time:'',base,asOf,partner},a.choices,now);
  if(conditionsOnly)return {state,message:'',messageOnly:false as const};
  const {view}=await balance.read(a,c,now);
  return answer(state,view.label+' · '+(view.available?'완납 후 재등장 '+view.returned+'건, 판정 보류 '+view.held+'건입니다.':'비교할 거래가 없습니다.'),
    {kind:state.kind,base,view});
}

async function transfer(tx:Tx,uid:string,q:string,today:string,old:State<'transfer'>,conditionsOnly:boolean){
  const a=await billing.owner(tx,uid);
  const {days,rest,invalid}=readDays(q,today,true);
  const day=invalid||days.length>1||days[0]<first||days[0]>last?'':days[0]||old.day;
  const match=(s?:string)=>a.ctx.teams.find(t=>t.name===s)?.id;
  const request=rest.replace(/청구팀/g,'').replace(/기존팀/g,'기존').replace(/새팀/g,'새');
  const pair=request.match(/(\d+팀)(?:에서|→|->|을|를)(\d+팀)/);
  const from=pair?.[1]||request.match(/(\d+팀)에서|기존(?:은)?(\d+팀)/)?.slice(1).find(Boolean);
  const to=pair?.[2]||request.match(/(\d+팀)(?:으로|로)|새(?:은)?(\d+팀)/)?.slice(1).find(Boolean);
  const listed=catalog.filter(x=>'attention' in x?q.includes('예비카드'):x.kind==='card'?q.replace(/예비카드/g,'').includes('카드'):q.includes(labels[x.kind]));
  const ids=listed.length?listed.map(x=>x.id):old.ids;
  const state={...old,day,ids,from:from?match(from)||'':old.from,to:to?match(to)||'':old.to};
  if(/소급|배정|전체|추가|포함|BT-|호실|[0-9]호|기숙사|개인카드|통장|개인|까지|[0-9]번|[0-9]대|현장|[가-힣]+지점|[가-힣]+사업자/.test(request)||
      !listed.length&&/^[가-힣a-z0-9]+만$/i.test(request))
    return ask({...state,ids:[]},'대상을 숙소·차량·법인카드·예비카드 중에서 알려주세요. 여러 대상은 함께 적어 주세요.');
  if((request.match(/팀/g)||[]).length!==Number(!!from)+Number(!!to)||from&&!state.from||to&&!state.to||state.from&&state.from===state.to)
    return ask({...state,from:'',to:''},'서로 다른 두 팀을 “1팀에서 2팀으로”처럼 알려주세요.');
  const missing=[!state.ids.length&&'대상(숙소·차량·법인카드)',!day&&'적용일('+first+' ~ '+last+')',!state.from&&'기존 팀(예시 1팀에서)',!state.to&&'새 팀(예시 2팀으로)'].filter(Boolean);
  if(missing.length)return ask(state,missing.join(', ')+'을 알려주세요.');
  if(conditionsOnly)return {state,message:'',messageOnly:false as const};
  const {kind,...criteria}=state;
  // Preview only. A separate user action may exchange this proof for a review.
  const {plan,proof}=await compareTransfer(a,criteria);
  const {views}=plan;
  const held=views.filter(v=>v.hold).length;
  const amount=views.flatMap(v=>v.totals).reduce((sum,t)=>sum+t.moved,0);
  const result=answer(state,day+' · '+plan.from+' → '+plan.to+' 변경 가능 '+(views.length-held)+'건, 보류 '+held+
    '건입니다. 이동 예정 '+money(amount)+'이며 원장에는 반영하지 않았습니다.',{kind,plan});
  return {...result,transferProof:!result.messageOnly&&held<views.length?proof:''};
}

async function scopeTeams(tx:Tx,access:WorkspaceAccess){
  const teams=access.all?(await tx.get(admin.firestore().collection('teams').select('name').limit(501))).docs
    .map(d=>({id:d.id,name:d.get('name')})):access.teamCatalog!.teams;
  if(teams.length>500)return reject('resource-exhausted','팀 수가 많아 대조할 수 없습니다.');
  return teams.map(t=>({id:t.id,name:typeof t.name==='string'?t.name.trim():''}));
}
export async function readWork(tx:Tx,uid:string,now:number,question:string,state:WorkState,context?:https.CallableContext,conditionsOnly=false){
  const today=koreaDay(now),q=compact(question);
  if(/제외|말고|빼고|하지마|취소|삭제/.test(q)&&!(state.kind==='balance'&&/입금취소/.test(q)))
    return ask(state,'제외 조건은 자동으로 적용할 수 없습니다. 조회할 대상만 알려주세요.');
  if(state.kind==='balance')return receivables(tx,uid,q,now,state,conditionsOnly);
  if(state.kind==='transfer')return transfer(tx,uid,q,today,state,conditionsOnly);
  if(!context||context.auth?.uid!==uid)return denied();
  const access=await authorizeWorkspace(context);
  if(state.kind==='daily'&&!access.all)return denied();
  const teams=await scopeTeams(tx,access);
  const result=state.kind==='daily'?await daily(tx,q,today,state,teams,conditionsOnly):await settlement(tx,q,today,state,teams,conditionsOnly);
  if((await authorizeWorkspace(context)).hash!==access.hash)return denied();
  return result;
}
