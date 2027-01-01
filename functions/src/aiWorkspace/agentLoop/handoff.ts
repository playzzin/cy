import * as admin from 'firebase-admin';
import {changes,creation,findTarget,owns,store,validateFields} from '../screenFields';
import {changed,check,denied} from '../menuReports/table';
import {hash} from '../routines/storage';
import {Goal,Grant,calc,isDraft,isFile,reads,sourceKey} from './plan';
import {mayExport,Result} from './execute';
import {scopeLabel} from './range';

type Tx=FirebaseFirestore.Transaction;
type Destination='todo'|'memo';
type Entry={page:Destination;path:string;title:string;detail:string};
type Batch={items:Entry[];proof:string};
type RecordKey={page:Destination;id:string;digest:string;existing:boolean};
export type Receipt={proof:string;records:RecordKey[]};

export function propose(id:string,goal:Goal,grant:Grant,results:Result[]):Batch|undefined{
  const targets=goal.tools.filter(isDraft);
  if(!targets.length||results.length!==goal.tools.length||!mayExport(goal,results))return undefined;
  // Independent reads can complete in different orders. The same report
  // should have the same title and contents even after replanning.
  const order=[...reads,...calc];
  const sources=results.filter(r=>!isDraft(r.tool)&&!isFile(r.tool)).sort((a,b)=>order.indexOf(a.tool)-order.indexOf(b.tool));
  const ranked=sources.find(r=>r.selectedTeam)?.selectedTeam;
  const context=[scopeLabel(goal)||sources[0].report?.day,
    ranked&&'최다 공수 '+ranked].filter(Boolean).join(' ');
  const labels=sources.filter(r=>r.report).map(r=>r.title);
  const purpose=[['hours','공수 대조'],['net','차액'],['charges','청구 합산']]
    .filter(([k])=>goal.tools.includes(k)).map(([,label])=>label);
  const title='[가상] '+context+' '+[...labels,...purpose].join(' · ');
  const detail=[context,...sources.map(r=>r.report?r.title+' '+r.summary:r.summary)].join('\n');
  const items=targets.map((tool):Entry=>{
    const page=sourceKey(tool) as Destination;
    const path=grant.routes[page];
    if(!grant.save||path!==(page==='todo'?'/todo':'/memos'))return denied();
    const fields=validateFields(page,false,{title,detail,priority:'보통',...(page==='todo'?{date:''}:{})});
    return {page,path,title:fields.title,detail:fields.detail};
  });
  return {items,proof:hash([id,grant.scope,results.map(r=>r.proof),items])};
}
const readValues=(page:Destination,d:FirebaseFirestore.DocumentSnapshot)=>page==='todo'?
  {title:d.get('title'),priority:d.get('priority'),dueDate:d.get('dueDate'),description:d.get('description')}:
  {title:d.get('title'),priority:d.get('priority'),content:d.get('content')};

// Every destination participates in the same transaction as source replay.
// Existing personal records with different contents are never overwritten.
export async function saveBatch(tx:Tx,batch:Batch,uid:string,name:string,now:number):Promise<Receipt>{
  const records:RecordKey[]=[];
  const writes:(()=>void)[]=[];
  for(const {page,title,detail} of batch.items){
    const update=changes(page,{title,detail,date:'',priority:'보통'},false);
    const digest=hash(update);
    const matches=await findTarget(tx,page,title,uid);
    if(matches.length){
      const row=matches[0];
      check(matches.length===1&&owns(row,page,uid)&&hash(readValues(page,row))===digest,
        '같은 제목의 다른 자료가 있습니다. 원본에서 확인하세요. 이번 요청은 저장하지 않았습니다.');
      records.push({id:row.id,page,digest,existing:true});
    }else{
      const ref=admin.firestore().collection(store[page]).doc();
      writes.push(()=>tx.create(ref,{...creation(page,uid,name,now,ref.id),...update}));
      records.push({id:ref.id,page,digest,existing:false});
    }
  }
  writes.forEach(write=>write());
  return {proof:batch.proof,records};
}
export async function verifyReceipt(tx:Tx,receipt:Receipt,uid:string,grant:Grant){
  const records=[];
  for(const {id,page,digest,existing} of receipt.records){
    if(!grant.save||!grant.routes[page])return denied();
    const row=await tx.get(admin.firestore().collection(store[page]).doc(id));
    if(!owns(row,page,uid)||hash(readValues(page,row))!==digest)return changed();
    records.push({id,page,existing});
  }
  return {verified:true,proof:receipt.proof,records};
}
