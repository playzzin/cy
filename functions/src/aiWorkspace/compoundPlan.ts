import {checkProposal,checkQuestion,Input,maxJobs,Proposal,stopBeforeModel,stopped} from './chatPlan';
import {digest,reject} from './intakeFields';
import {expired,validId} from './chatMemory';
import {tasks} from './workCatalog';
import {sites,teams} from './monthlySupport/ledger';

export type Series={
  id:string;scope:string;anchor:string;model:string;expires:number;next:number;
  items:{binding:string;proposal:Proposal}[];parent?:string;pending?:boolean;remember:boolean;
};
export type Part={id:string;index:number};
const compact=(s:string)=>s.normalize('NFKC').replace(/\s/g,'');
const mismatch=():never=>reject('failed-precondition','원문과 계획의 업무 범위가 다릅니다. 요청을 쉼표로 구분해 주세요.');
const blocked=(message:string)=>({...stopped(),message});
const clarify=(message:string)=>({...stopped(),status:'clarify' as const,message});
const binding=(id:string,text:string)=>digest(id+'\n'+text);
const connector=/^[,;.!?·]*(?:그리고|그다음에?|이어서|마지막으로|또한|다음으로|하고|또|및)?[,;.!?·]*$/;
const gap=(s:string)=>!s||connector.test(s);
const edge=/^[,;.!?·]+|[,;.!?·]+$/g;

// The model chooses boundaries, not new queries. Reject lost qualifiers, extra text,
// reordering and overlapping sources. Never pass whole conversations to subsequent tools.
function clauses(question:string,jobs:unknown[]){
  let rest=compact(question);
  const result=jobs.map(raw=>{
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return mismatch();
    const {text,...proposal}=raw as Proposal&{text:string};
    const source=checkQuestion(text);
    const literal=compact(source).replace(edge,'');
    const pos=rest.indexOf(literal);
    if(!literal||pos<0||!gap(rest.slice(0,pos)))return mismatch();
    rest=rest.slice(pos+literal.length);
    return {text:source,proposal};
  });
  if(!gap(rest))return mismatch();
  return result;
}

export function unpackPlan(args:Input,raw:unknown){
  if(!args.compound||!raw||typeof raw!=='object'||!('jobs' in raw))return {single:raw};
  const {jobs}=raw;
  if(Object.keys(raw).length!==1||!Array.isArray(jobs)||!jobs.length)return mismatch();
  if(jobs.length>maxJobs)return {stop:clarify('한 번에 최대 '+maxJobs+'개 업무까지 요청할 수 있습니다. 나누어 요청해 주세요.')};
  const list=clauses(args.question,jobs);
  // Do not report one intent as the whole result if the model grouped distinct
  // deliverables. These checks can only request clarification, never grant a tool.
  const conflicts=(s:string)=>{
    const q=compact(s);
    if(/메뉴|저장한분석/.test(q))return false;
    return [/내(?:가요청한)?할일|할일마감/,/스마트메모|체크리스트/,/(?:외부|내부)지원(?:간|나간|받은|온)/,
      /일보(?:미제출|누락)|미제출일보/,/영수증/,/신분증/,/견적(?:서)?.*(?:버전|비교|대조)/]
      .filter(re=>re.test(q)).length>1;
  };
  if(list.some(item=>conflicts(item.text)))
    return {stop:clarify('서로 다른 업무가 한 항목에 포함됐습니다. 업무별로 쉼표를 넣어 다시 요청해 주세요.')};
  if(list.length===1)return {single:list[0].proposal};
  if(/(?:[으하되있없나오크작]면|라면|경우에만|조건으로만|일때만|이상일때|이하일때|성공시|실패시|결과에따라|그결과로|승인후|등록후|저장후|처리후)/.test(compact(args.question).replace(/화면/g,'')))
    return {stop:clarify('조건이 있는 후속 실행은 첫 결과를 확인한 뒤 따로 요청해 주세요.')};
  if(/자동승인|승인해|송금|삭제|보내줘|발송|전송|공유해|대신보내|업로드해/.test(compact(args.question)))
    return {stop:blocked('복합 업무에서 발송·송금·삭제·자동 승인은 처리하지 않습니다. 아무 업무도 실행하지 않았습니다.')};
  let previous=args.previous;
  const prepared=[];
  for(const [index,{text,proposal}] of list.entries()){
    if(stopBeforeModel(text))return {stop:stopped()};
    // No implicit cross-domain joins or use of stale dates inherited from another task.
    if(index&&proposal.follow&&(!previous||previous.gap||(!previous.work&&!previous.scope)))
      return {stop:clarify((index+1)+'번째 업무에 사용할 대상과 조건을 따로 알려주세요.')};
    const choice=checkProposal({...args,question:text,previous:proposal.follow?previous:undefined},proposal);
    if(choice.status==='blocked')return {stop:blocked((index+1)+'번째 업무를 지원하지 않아 실행 전 멈췄습니다. '+choice.message)};
    if(!choice.memory||choice.status==='clarify')
      return {stop:clarify((index+1)+'번째 업무 · '+choice.message+' 조건을 보완해 전체 요청을 다시 보내 주세요.')};
    if(index&&proposal.follow&&!(choice.memory.scope&&previous?.scope||
        choice.memory.work&&choice.memory.work.kind===previous?.work?.kind))
      return {stop:clarify((index+1)+'번째 업무와 직전 업무의 관계를 확인해 주세요.')};
    if(index&&!proposal.follow&&/^(?:그리고|이어서)?(?:그중|그결과|같은조건|앞에서|해당결과|위결과)/.test(compact(text)))
      return {stop:clarify((index+1)+'번째 업무가 참조할 조건을 명확히 지정해 주세요.')};
    const task=choice.memory.task;
    // Only fixed catalogue and validated enum fields survive. No text, evidence,
    // values from a ledger, uploaded files or approval tokens enter the queue.
    if(proposal.sites.some(s=>s!=='전체'&&!sites.some(v=>v.name===s))||
       (proposal.team&&proposal.team!=='전체'&&!teams.some(t=>t.name===proposal.team))||
       !/^(?:|20\d\d-\d\d)$/.test(proposal.month))return mismatch();
    prepared.push({text,proposal,info:{text,task,title:choice.title,feature:tasks[task][0],
      review:choice.status==='review',follow:proposal.follow}});
    previous=choice.memory;
  }
  return {prepared};
}

export function issueSeries(id:string,scope:string,anchor:string,model:string,now:number,
    jobs:NonNullable<ReturnType<typeof unpackPlan>['prepared']>,remember:boolean,parent?:string):Series{
  return {id,scope,anchor,model,expires:now+600000,next:0,remember,
    ...(jobs[0].proposal.follow&&parent?{parent}:{}),
    items:jobs.map(({text,proposal})=>({binding:binding(id,text),proposal}))};
}

export function getPart(queues:Series[]|undefined,part:Part,scope:string,now:number,anchor:string,question:string,remember:boolean){
  if(!part||typeof part!=='object'||Object.keys(part).sort().join()!=='id,index'||!validId(part.id)||!Number.isSafeInteger(part.index))
    return expired();
  const queue=queues?.find(s=>s.id===part.id);
  if(!queue||queue.pending||queue.scope!==scope||queue.anchor!==anchor||queue.expires<=now||
      queue.next!==part.index||queue.remember!==remember)return expired();
  const job=queue.items[part.index];
  if(!job||binding(queue.id,question)!==job.binding)return expired();
  return {queue,proposal:job.proposal};
}
