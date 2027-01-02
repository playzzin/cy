import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {currentAgent,readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {inLab} from '../monthlySupport/access';
import {originalAccess} from '../operations';
import {hasMenu} from '../menuCommands';
import {registrationCompany} from '../../teamWorkerRequests';
import {library} from '../menuReports/catalog';
import {check,invalid,denied,changed,dayAt} from '../menuReports/table';
import {hash} from '../routines/storage';
import {Generate,Goal,Grant,names,nextTools,Observation,planGoal,isDraft,isFile,sourceKey} from './plan';
import {mayExport,ready,replay,Result,Stamp,stamp,visible} from './execute';
import {propose,Receipt,saveBatch,verifyReceipt} from './handoff';
import {scopeLabel} from './range';
import {publicRelease} from './publicRead';
import {styleCommand,styleQuestion} from './style';
import {watch} from './watch';
import {inquiry} from './inquiry';
import {bench} from '../bench';
import {compareDailyBoard} from '../missingDaily';
import {exportReview} from '../bench/export';
import {emptyRange} from './range';
import {Selection,sitePath,selectRows,fromSelection,checkRows} from './selection';

// Only the standalone manual tools remain callable from the ERP.
// Freefall has no callable, Firestore or workHub connection.
export const agentKeys:Record<string,string[]>={
  agentSheetAccess:['output'],
  agentInquiry:['kind','month','pick','part','previous'],
  agentWatch:[],agentWatchSet:['rule','confirmed','revision'],agentWatchOff:['confirmed','revision'],agentWatchRead:['revision','id'],
  agentStyleRead:[],agentStyleSave:['style','confirmed','revision'],agentStyleOff:['confirmed','revision'],agentStyleDelete:['confirmed','revision'],
};
// Historical emulator suites call this internal interface directly.
const internalKeys:Record<string,string[]>={
  ...agentKeys,
  agentBenchFile:['job','previous'],
  agentBench:['job','previous','field','value','refine'],
  agentBenchApprove:['job','previous','confirmed'],agentBenchRead:['job','previous'],
  agentPublicRelease:['target','confirmed'],
  agentStart:['question','previous','selection'],agentStep:['id','turn'],agentFile:['id','turn','format'],
  agentStop:['id'],agentCheck:['id'],agentPause:['id'],agentResume:['id'],agentRevise:['id','question'],
  agentCommit:['id','turn','proof','confirmed'],agentReceipt:['id','turn','proof']
};
type Session=Awaited<ReturnType<typeof currentAgent>>;
type Tx=FirebaseFirestore.Transaction;
type Stored={selection?:Selection;grant:string;goal:Goal;history:Stamp[];turn:number;expires:number;model:string;stopped:boolean;
  made?:string[];receipt?:Receipt;paused?:boolean};
const ticket=(value:unknown)=>{
  if(typeof value!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value))return invalid();
  return value;
};
const records=()=>admin.firestore().doc('server_settings/ai_workspace').collection('agent_executions');
async function toolsFor(session:Session,tx:Tx,now:number):Promise<Grant>{
  const {uid}=session;
  const {actor,profile,runtime,menu}=await readAgentPosition(uid,tx);
  if(!inLab()||uid!=='cy-agent-demo-dev'||!actor?.dev||!session.actor.dev||!profile||profile.status!=='active'||
    profile.deletedAt||profile.disabled||profile.isActive===false||profile.retiredAt||profile.resignedAt||
    profile.companyId&&profile.companyId!=='home'||!workspaceRuntimeAllows(runtime,uid)||
    actor.position.id!==session.actor.position.id||actor.revision!==session.actor.revision||
    actor.accessRevision!==session.actor.accessRevision||runtime.revision!==session.runtime.revision)return denied();
  for(const f of ['read','workHub','screenCheck','menuActions'] as const)requireFeature(actor,f);
  const company=await registrationCompany(admin.firestore(),tx);
  if(company.id!=='home')return denied();
  const list=menu?.['pos_'+actor.position.id]?.menu;
  const routes:Record<string,string>={};
  for(const d of library){
    const path=(d.paths as readonly string[]).find(p=>hasMenu(list,p));
    if(path&&actor.features.includes(d.feature)&&originalAccess(d.feature==='dispatch'?'dispatch':d.feature==='material'?'material':'estimateDiff',profile))
      routes[d.key]=path;
  }
  if(actor.features.includes('myRequests')&&hasMenu(list,'/todo'))routes.todo='/todo';
  if(actor.features.includes('myChecklist')&&hasMenu(list,'/memos'))routes.memo='/memos';
  if(!Object.keys(routes).length)return denied();
  const siteMenu=hasMenu(list,sitePath);
  const scope=hash([uid,siteMenu,dayAt(now),company,actor.position.id,actor.revision,actor.accessRevision,runtime.revision,
    actor.features,routes,profile.teamId,profile.companyId,profile.role,profile.roles,profile.systemRole]);
  return {scope,siteMenu,routes,output:actor.features.includes('export'),save:actor.features.includes('save'),
    convert:actor.features.includes('save')&&hasMenu(list,'/transaction/manage')};
}
// Only the existing emulator scheduler can invoke this. No caller-supplied identity or date.
export async function sweepPracticeInbox(now:number){
  const uid='cy-agent-demo-dev',day=dayAt(now);
  if(!inLab()||new Date(day+'T00:00:00Z').getUTCDay()!==1||new Date(now+32400000).getUTCHours()<9)return;
  const db=admin.firestore();
  return db.runTransaction(async tx=>{
    const ref=db.doc('server_settings/ai_workspace/practice_sources/'+uid+'_weekly');
    const state=await tx.get(ref);
    if(!state.exists||state.get('uid')!==uid||state.get('company')!=='home')return;
    const data=state.get('data');
    const schedules=data.rules.filter((r:any)=>r.owner===uid&&r.id==='weekly');
    if(schedules.length!==1||schedules[0].enabled!==1||!(schedules[0].from<=day)||data.inbox.some((r:any)=>r.day===day&&r.owner===uid))return;
    const pos=await readAgentPosition(uid,tx);
    if(!pos.actor?.dev||!workspaceRuntimeAllows(pos.runtime,uid,true)||!pos.profile||pos.profile.disabled||pos.profile.status!=='active')return;
    const g=await toolsFor({uid,...pos,actor:pos.actor},tx,now);
    if(!g.save||!g.routes.daily||!g.routes.calendar||!g.routes.todo)return;
    const board=(await tx.get(db.doc('schedule_confirmation_boards/'+day))).data();
    if(!board||(board.date&&board.date!==day)||board.status!=='confirmed'||board.deletedAt||board.isDeleted||board.companyId&&board.companyId!=='home')return;
    const rows=await tx.get(db.collection('daily_reports').where('date','==',day)
      .select('siteId','teamId','responsibleTeamId','status','companyId','deletedAt','isDeleted').limit(501));
    if(rows.size>500)return;
    const {missing,uncertain,checked}=compareDailyBoard(board.assignments,rows.docs.map(x=>x.data())
      .filter(x=>(!x.companyId||x.companyId==='home')&&!x.deletedAt&&!x.isDeleted));
    const targets=missing.slice(0,8).map(x=>x.site+' / '+x.team).join(', ');
    const item={id:day,owner:uid,day,count:missing.length,uncertain,evidence:'확정 배정 '+checked+'쌍 · '+day+' 일보 대조'+
      (targets?' · 미제출 '+targets+(missing.length>8?' 외 '+(missing.length-8)+'쌍':''):'')};
    tx.update(ref,{'data.inbox':[item,...data.inbox].slice(0,52),revision:state.get('revision')+1});
  });
}
function validate(state:Stored|undefined,grant:Grant,now:number){
  if(!state||state.grant!==grant.scope)return denied();
  if(state.stopped||state.expires<=now)return invalid('실행을 중단했거나 확인 시간이 지났습니다. 새로 요청하세요.');
  return state;
}
export function view(id:string,state:Stored,results:Result[],grant:Grant){
  const {goal,turn,history,model}=state;
  const done=!ready(goal,history).length;
  const reports=results.flatMap(r=>r.report?[r.report]:[]);
  const joined=done&&results.find(r=>r.joined)?.joined;
  const handoff=done&&propose(id,goal,grant,results);
  return {id,turn,model,done,scope:goal.filter,when:goal.when,download:goal.download,
    ...(goal.range?{criteria:scopeLabel(goal)}:{}),
    ...(state.selection?{selectionCount:state.selection.pins.length}:{}),
    ...(joined?{joined}:{}),...(handoff?{handoff}:{}),
    paths:[...new Set(goal.tools.map(k=>grant.routes[sourceKey(k)]).filter(Boolean))],
    plan:goal.tools.map(tool=>({tool,title:names[tool]})),results:results.map(visible),
    reports:done?reports:[],files:done?history.filter(v=>v.state==='ok'&&isFile(v.tool)).map(v=>v.tool==='excel'?'xlsx':'pdf'):[]};
}
// Store only the permitted plan and output fingerprints. No question, source row,
// memo text, generated bytes, document names or personal details are persisted.
export async function agentCommand(session:Session,input:Record<string,any>,clock=Date.now,generate?:Generate){
  const {action}=input;
  if(!Object.hasOwn(internalKeys,action)||Object.keys(input).some(k=>k!=='action'&&!internalKeys[action].includes(k)))return invalid();
  if(!inLab()||session.uid!=='cy-agent-demo-dev'||!session.actor.dev)return denied();
  const db=admin.firestore();
  if(action.startsWith('agentBench')){
    const current=()=>db.runTransaction(async tx=>{
      const now=clock();
      return bench(tx,session.uid,await toolsFor(session,tx,now),input,now);
    });
    const review=await current();
    if(action!=='agentBenchFile')return review;
    const file=await exportReview(review.job,review.day,review.revision,review.plan);
    const latest=await current();
    if(latest.id!==review.id||review.revision!==latest.revision)return changed();
    return {...file,verifiedId:latest.id};
  }
  if(action==='agentSheetAccess')return db.runTransaction(async tx=>{
    const grant=await toolsFor(session,tx,clock());
    if(!grant.routes.daily||typeof input.output!=='boolean'||input.output&&!grant.output)return denied();
    return {allowed:true};
  });
  if(action==='agentInquiry')return db.runTransaction(async tx=>{
    const now=clock();
    return inquiry(tx,session.uid,await toolsFor(session,tx,now),input,now);
  });
  if(action.startsWith('agentWatch'))return db.runTransaction(async tx=>
    watch(tx,session.uid,session.actor.position.id,await toolsFor(session,tx,clock()),input,clock()));
  if(action.startsWith('agentStyle'))return db.runTransaction(async tx=>
    styleCommand(tx,session.uid,session.actor.position.id,await toolsFor(session,tx,clock()),input));
  if(action==='agentPublicRelease'){
    const access=()=>db.runTransaction(tx=>toolsFor(session,tx,clock()));
    const before=await access();
    const result=await publicRelease(input.target,input.confirmed);
    if((await access()).scope!==before.scope)return denied();
    return result;
  }
  if(action==='agentStart'){
    const prev=input.previous===undefined||input.previous===''?undefined:ticket(input.previous);
    const {grant,prior,selection}=await db.runTransaction(async tx=>{
      const grant=await toolsFor(session,tx,clock());
      if(!prev)return {grant,prior:undefined,selection:input.selection===undefined?undefined:await selectRows(tx,grant,input.selection,[])};
      const old=validate((await tx.get(records().doc(prev))).data() as Stored,grant,clock());
      if(old.paused||ready(old.goal,old.history).length||old.goal.tools.includes('review'))return invalid();
      await checkRows(tx,session,grant,old.selection,clock());
      const results=await replay(tx,session,grant,old.goal,old.history,[],clock());
      const selection=input.selection===undefined?old.selection:
        await selectRows(tx,grant,input.selection,results.flatMap(r=>r.report?[r.report]:[]),old.goal);
      return {grant,prior:old.goal,selection};
    });
    const task=input.selection!==undefined&&selection?fromSelection(input.question,selection,prior):{question:input.question,prior};
    const recall=typeof task.question==='string'&&/^지난번처럼(?:해줘|다시|보여줘|뽑아줘)?$/.test(task.question.replace(/\s/g,''));
    if(recall&&(prev||selection))return invalid('새 요청에서 저장한 방식으로 시작해 주세요.');
    const preferences=recall?await db.runTransaction(tx=>styleCommand(tx,session.uid,session.actor.position.id,grant,{action:'agentStyleRead'})):undefined;
    if(recall&&(!preferences?.enabled||!preferences.style))return invalid('먼저 내 보고 방식에서 조건을 확인하고 저장해 주세요.');
    const {goal,model}=await planGoal(preferences?.style?styleQuestion(preferences.style):task.question,grant,clock(),task.prior,generate);
    if(preferences?.style){
      if(goal.tools[0]!==preferences.style.key||goal.tools.some(k=>k!==preferences.style!.key&&!isFile(k)))return changed();
      if(preferences.style.sort==='amount')goal.range={...emptyRange(),...goal.range,byAmount:true};
    }
    if((goal.tools.includes('peakTeam')||goal.tools.includes('peakSite'))&&!grant.routes.daily)return denied();
    const ref=records().doc(randomUUID());
    const state:Stored={...(selection?{selection}:{}),grant:grant.scope,goal,history:[],turn:0,expires:clock()+5*60000,stopped:false,model};
    return db.runTransaction(async tx=>{
      validate(state,await toolsFor(session,tx,clock()),clock());
      if(preferences&&(await styleCommand(tx,session.uid,session.actor.position.id,grant,{action:'agentStyleRead'})).revision!==preferences.revision)return changed();
      await checkRows(tx,session,grant,selection,clock());
      tx.create(ref,{...state,expireAt:admin.firestore.Timestamp.fromMillis(state.expires)});
      return view(ref.id,state,[],grant);
    });
  }
  const ref=records().doc(ticket(input.id));
  const load=async(tx:Tx)=>{
    const grant=await toolsFor(session,tx,clock());
    const state=validate((await tx.get(ref)).data() as Stored,grant,clock());
    if(state.paused&&!['agentPause','agentResume','agentRevise','agentStop'].includes(action))
      return invalid('멈춘 작업입니다. 조건을 확인한 뒤 다시 진행하세요.');
    if(action!=='agentStop'&&action!=='agentReceipt')await checkRows(tx,session,grant,state.selection,clock());
    return {grant,state};
  };
  if(action==='agentStop')return db.runTransaction(async tx=>{
    const {state}=await load(tx);
    if(!state.receipt)tx.delete(ref);
    return {stopped:true};
  });
  if(['agentPause','agentRevise','agentResume'].includes(action)){
    // Every continuation gets a fresh ID. Even a late step or approval from
    // another tab cannot act on the replacement after the transaction commits.
    const before=await db.runTransaction(load);
    if(before.state.receipt||before.state.goal.tools.includes('review')||
      action!=='agentPause'&&!before.state.paused)return denied();
    let update:Pick<Stored,'goal'|'model'>|undefined;
    if(action==='agentRevise'){
      const prev=before.state.goal;
      if(typeof input.question!=='string'||!input.question.trim()||input.question.length>180)return invalid();
      const q=input.question.replace(/\s/g,'');
      if(!/식대|식비|소모품|\d팀|[a-c]현장|지난달|이번달|지난주|\d월/i.test(q)||
        /저장|등록|승인|삭제|취소|할일|메모|엑셀|pdf|전송|발송|추가|공유|새로/i.test(q))return invalid('바꿀 팀·현장·기간 또는 카드 항목만 알려주세요.');
      const outputs=prev.tools.filter(isFile).map(k=>k==='excel'?'엑셀':'PDF').join('과');
      const targets=prev.tools.filter(isDraft).map(k=>k==='draftTodo'?'할일':'메모').join('과');
      const next=await planGoal('그중'+q.replace(/^그중/,'')+outputs+(targets?targets+'에 남겨줘':''),before.grant,clock(),prev,generate);
      if(next.goal.tools.length!==prev.tools.length||prev.tools.some(k=>!next.goal.tools.includes(k)))return invalid();
      update={goal:{...next.goal,download:false,when:prev.when},model:next.model};
    }
    return db.runTransaction(async tx=>{
      const {state,grant}=await load(tx);
      if(state.receipt||action!=='agentPause'&&(!state.paused||state.turn!==before.state.turn))return changed();
      const results=await replay(tx,session,grant,state.goal,state.history,[],clock());
      if(action==='agentPause'){
        tx.update(ref,{paused:true,made:[]});
        return {id:ref.id,paused:true};
      }
      const replacement=records().doc(randomUUID());
      const fresh:Stored={...state,goal:{...state.goal,download:false},made:[],paused:!!update,...(update?{...update,turn:0,history:[]}:{} )};
      tx.create(replacement,{...fresh,expireAt:admin.firestore.Timestamp.fromMillis(fresh.expires)});
      tx.delete(ref);
      return view(replacement.id,fresh,update?[]:results,grant);
    });
  }
  const inspect=()=>db.runTransaction(async tx=>{
    const {grant,state}=await load(tx);
    const results=await replay(tx,session,grant,state.goal,state.history,[],clock());
    return {state,grant,results};
  });
  if(action==='agentCheck'){
    const {state,grant,results}=await inspect();
    return view(ref.id,state,results,grant);
  }
  if(!Number.isInteger(input.turn)||input.turn<0||input.turn>10)return invalid();
  if(action==='agentCommit'||action==='agentReceipt'){
    return db.runTransaction(async tx=>{
      const {state,grant}=await load(tx);
      if(!grant.save||state.turn!==input.turn||ready(state.goal,state.history).length||
        !state.goal.tools.some(isDraft)||action==='agentCommit'&&input.confirmed!==true)return denied();
      if(state.receipt){
        if(state.receipt.proof!==input.proof)return changed();
        return verifyReceipt(tx,state.receipt,session.uid,grant);
      }
      if(action==='agentReceipt')return {verified:false};
      if(state.goal.tools.some(t=>isFile(t)&&!state.made?.includes(t)))return invalid('먼저 요청한 파일을 만들어 주세요.');
      const results=await replay(tx,session,grant,state.goal,state.history,[],clock());
      const batch=propose(ref.id,state.goal,grant,results);
      if(!batch||batch.proof!==input.proof)return changed();
      const receipt=await saveBatch(tx,batch,session.uid,session.profile.displayName||'가상 사용자',clock());
      if(state.expires<=clock())return changed();
      tx.update(ref,{receipt});
      return {accepted:true};
    });
  }
  if(action==='agentFile'){
    const {state,grant,results}=await inspect();
    const {format}=input;
    const tool=format==='xlsx'?'excel':format==='pdf'?'pdf':'';
    if(!grant.output||state.turn!==input.turn||ready(state.goal,state.history).length||
       !state.history.some(r=>r.tool===tool&&r.state==='ok'))return denied();
    const {combine}=await import('./files');
    const bytes=await combine(results,format);
    check(bytes.length>0&&bytes.length<=5*1024*1024,'파일이 너무 큽니다. 범위를 줄여 주세요.');
    await db.runTransaction(async tx=>{
      const latest=await load(tx);
      if(latest.state.turn!==state.turn||!latest.grant.output)return changed();
      await replay(tx,session,latest.grant,state.goal,state.history,[],clock());
      if(state.goal.tools.some(isDraft))tx.update(ref,{made:admin.firestore.FieldValue.arrayUnion(tool)});
      return true;
    });
    return {id:ref.id,turn:state.turn,format,size:bytes.length,base64:bytes.toString('base64')};
  }
  const {state:before}=await db.runTransaction(load);
  if(before.turn===input.turn+1){
    const {state,grant,results}=await inspect();
    if(state.turn!==before.turn)return changed();
    return view(ref.id,state,results,grant);
  }
  const available=ready(before.goal,before.history);
  if(before.turn!==input.turn||!available.length||before.turn>=10)return invalid('다음 작업 순서를 확인하세요.');
  const feedback:Observation[]=before.history.map(({tool,state,count})=>({tool,state,count}));
  // The first read is picked by the initial plan. On every later turn Gemini
  // chooses from currently runnable nodes using observed counts and states.
  const hold=available.every(k=>isFile(k)||isDraft(k))&&!mayExport(before.goal,before.history);
  const choices=hold?['hold']:available;
  const selected=before.turn===0?[before.goal.tools[0]]:(await nextTools(before.goal,feedback,choices,generate)).tools;
  // A failed condition cannot be bypassed by asking for a file with a new name.
  const next=selected[0]==='hold'?available:selected;
  return db.runTransaction(async tx=>{
    const {grant,state}=await load(tx);
    if(state.turn!==before.turn||state.grant!==before.grant||hash(before.history)!==hash(state.history))return changed();
    const results=await replay(tx,session,grant,state.goal,state.history,next,clock());
    if(state.expires<=clock())return changed();
    const updated={...state,turn:state.turn+1,history:results.map(stamp)};
    tx.update(ref,{turn:updated.turn,history:updated.history});
    return view(ref.id,updated,results,grant);
  });
}
