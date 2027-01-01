import * as admin from 'firebase-admin';
import {currentAgent} from '../positionPolicy';
import {readPersonal} from '../personalQueue';
import {dataset} from '../menuReports';
import {changed,check,Report,Scope} from '../menuReports/table';
import {hash} from '../routines/storage';
import {Goal,Grant,Observation,attendance,bills,calc,isDraft,isFile,names,reads} from './plan';
import {teamCosts} from './teamCosts';

type Tx=FirebaseFirestore.Transaction;
type Session=Awaited<ReturnType<typeof currentAgent>>;
export type Stamp=Observation&{proof:string};
export type Result={summary:string;title:string;report?:Report;joined?:Report;selectedTeam?:string}&Stamp;
const number=(v:number)=>v.toLocaleString('ko-KR');
const quantity=(n:number)=>Math.round(n*1000)/1000;
const total=(r:Report)=>Number(r.totals.at(-1));
const reported=(tool:string,r:Report):Result=>{
  const units=r.columns.flatMap((c,i)=>c.sum?[(c.sum===c.label?'':c.label+' ')+number(Number(r.totals[i]))+c.sum]:[]);
  return {tool,title:names[tool],state:r.rows.length?'ok':'empty',count:r.rows.length,proof:r.proof,report:r,
    summary:r.rows.length?[r.rows.length+'건',...units].join(' · '):'조회 조건에 맞는 원본이 없습니다.'};
};
export const stamp=({tool,state,count,proof}:Result):Stamp=>({tool,state,count,proof});
export const visible=({tool,title,state,count,summary}:Result)=>({tool,title,state,count,summary});
export function ready(goal:Goal,done:Stamp[]){
  const remaining=goal.tools.filter(k=>!done.some(d=>d.tool===k));
  if(remaining.includes('topTeam'))return [done.length?'topTeam':'team'];
  const unopened=remaining.filter(k=>reads.includes(k));
  if(unopened.length)return unopened;
  const calculations=remaining.filter(k=>calc.includes(k));
  if(calculations.length)return calculations;
  const files=remaining.filter(isFile);
  return files.length?files:remaining;
}
export function mayExport(goal:Goal,done:Stamp[]){
  if(done.some(d=>d.state==='tie'||d.state==='empty'||d.state==='skip'))return false;
  const compare=done.find(d=>d.tool==='hours');
  if(goal.when!=='always')return compare?.state===goal.when;
  return !compare||compare.state==='match';
}
export function peak(report:Report){
  if(!report.rows.length)return undefined;
  const n=Math.max(...report.rows.map(r=>Number(r.cells.at(-1))));
  const rows=report.rows.filter(r=>r.cells.at(-1)===n);
  if(rows.length!==1||n<=0)return undefined;
  const label=String(rows[0].cells[0]);
  if(report.rows.filter(r=>r.cells[0]===label).length!==1)return undefined;
  return {label,n};
}
export function compareHours(reports:Report[]){
  check(reports.length>=2&&reports.every(r=>attendance.includes(r.key)&&r.columns.at(-1)?.sum==='공수'&&
    r.scope.month===reports[0].scope.month&&r.scope.site===reports[0].scope.site&&r.scope.team===reports[0].scope.team));
  const values=reports.map(r=>quantity(r.rows.reduce((sum,row)=>sum+Number(row.cells.at(-1)),0)));
  check(values.every((n,i)=>n===total(reports[i])));
  const diff=quantity(Math.max(...values)-Math.min(...values));
  const state=reports.some(r=>!r.rows.length)?'empty':diff?'different':'match';
  const summary=state==='empty'?'조회 자료가 없어 일치 여부를 판단할 수 없습니다.':
    reports.map((r,i)=>r.title+' '+number(values[i])+'공수').join(' · ')+(diff?' · 차이 '+number(diff)+'공수':' · 일치');
  return {state,summary} as const;
}
// Execute tools over a single Firestore snapshot. Rebuild earlier steps and
// compare their source proofs instead of trusting model output or browser totals.
export async function replay(tx:Tx,session:Session,grant:Grant,goal:Goal,history:Stamp[],next:string[],now:number){
  const status:Result[]=[];
  const runReport=(key:string,scope:Scope)=>dataset(tx,session,{path:grant.routes[key],scope,crossFilter:true,range:goal.range},now,goal.tools.some(isFile));
  const run=async(tool:string):Promise<Result>=>{
    const rows=status.filter(a=>a.report).map(a=>a.report!);
    const summary=(message:string,count=1,state:Observation['state']='ok'):Result=>({
      tool,title:names[tool],state,summary:message,count,proof:hash([tool,message,state,status.map(s=>s.proof)])});
    if(tool==='todo'||tool==='memo'){
      const info=await readPersonal(tx,admin.firestore(),session.uid,tool==='todo'?'A45':'A46',now);
      return summary(info.id==='A45'?'진행 '+info.counts.active+'건 · 기한 경과 '+info.counts.overdue+'건 · 오늘 마감 '+info.counts.today+'건':
        '체크리스트 '+info.counts.total+'개 · 미완료 '+info.counts.pending+'항목 · 중요 '+info.counts.important+'개',info.counts.total);
    }
    if(tool==='topTeam'){
      const winner=peak(rows[0]);
      if(!winner)return summary('동점이거나 기준 공수가 없어 팀을 고르지 않았습니다. 팀을 지정해 주세요.',0,rows[0].rows.length?'tie':'empty');
      return {...summary(winner.label+' · '+number(winner.n)+'공수'),selectedTeam:winner.label};
    }
    // Only the verified single winner may feed the next tools. Never fall
    // back to an unfiltered bill when a team cannot be identified.
    if(goal.tools.includes('topTeam')&&(bills.includes(tool)||tool==='charges')){
      const team=status.find(s=>s.tool==='topTeam')?.selectedTeam;
      if(!team)return summary('대상 팀을 정할 수 없어 생략했습니다.',0,'skip');
      if(bills.includes(tool)){
        const bill=await runReport(tool,{...goal.filter,team});
        const teamId=rows[0].rows.find(row=>row.team===team)?.id;
        check(teamId&&bill.rows.every(row=>row.teamId===teamId),'최다 공수 팀과 청구팀의 ID가 일치하지 않습니다.');
        return reported(tool,bill);
      }
    }
    if(reads.includes(tool))return reported(tool,await runReport(tool,goal.filter));
    if(tool==='peakSite'||tool==='peakTeam'){
      const by=tool==='peakSite'?'site':'team';
      const base=rows.find(r=>r.key===by)!;
      if(!base.rows.length)return summary('기준 자료가 없어 상세 조회를 생략했습니다.',0,'empty');
      const first=peak(base);
      if(!first)return summary('동점이거나 공수가 없어 한 곳으로 좁힐 수 없습니다. 대상을 직접 지정하세요.',0,'tie');
      const details=await runReport('daily',{...goal.filter,[by]:first.label});
      check(total(details)===first.n,'선택한 원본과 일보의 공수가 달라 상세 조회를 중단했습니다.');
      const result=reported(tool,details);
      return {...result,summary:first.label+' · '+number(first.n)+'공수 · 확정 일보 상세 '+result.count+'건'};
    }
    if(tool==='hours'){
      const list=rows.filter(r=>attendance.includes(r.key)&&r.scope.site===goal.filter.site&&r.scope.team===goal.filter.team);
      const {summary:message,state}=compareHours(list);
      return summary(message,list.length,state);
    }
    if(tool==='teamCosts'){
      const joined=teamCosts(rows);
      const message=joined.rows.length+'개 팀 · '+number(Number(joined.totals[1]))+'공수 · 청구 '+number(Number(joined.totals.at(-1)))+'원';
      return {...summary(message,joined.rows.length,joined.rows.length?'ok':'empty'),joined};
    }
    if(tool==='charges'){
      const list=rows.filter(r=>bills.includes(r.key));
      check(list.length>=2&&list.every(r=>r.columns.at(-1)?.sum==='원'));
      if(list.some(r=>!r.rows.length))return summary('청구 자료가 비어 있어 합계를 보류했습니다.',0,'empty');
      return summary('청구 합계 '+number(list.reduce((sum,r)=>sum+total(r),0))+'원 · 초안과 확정 포함',list.length);
    }
    if(tool==='net'){
      const trades=rows.find(r=>r.key==='trades')!;
      if(!trades.rows.length)return summary('입출고 원본이 없습니다.',0,'empty');
      return summary('입고액 − 출고액 = '+number(Number(trades.totals.at(-2))-total(trades))+'원',trades.rows.length);
    }
    if(tool==='review'){
      check(rows.length===1);
      return rows[0].rows.length?summary('원본 한 건을 직접 선택해 검토하세요. 저장하거나 발급하지 않았습니다.'):
        summary('선택할 자료가 없습니다.',0,'empty');
    }
    if(isDraft(tool)){
      check(grant.save&&rows.length);
      if(!mayExport(goal,status))return summary('대상이나 조건이 맞지 않아 초안을 만들지 않았습니다.',0,'skip');
      return summary('검증한 결과를 연결했습니다. 승인 전에는 저장되지 않습니다.');
    }
    check(isFile(tool)&&grant.output&&!!rows.length);
    if(!mayExport(goal,status))return summary('조건이 충족되지 않아 파일을 만들지 않았습니다.',0,'skip');
    return summary('원본 '+rows.length+'종 대조 완료',rows.length);
  };
  for(const tool of [...history.map(s=>s.tool),...next]){
    check(ready(goal,status).includes(tool),'도구 순서가 맞지 않아 작업을 멈췄습니다.');
    const value=await run(tool);
    const previous=history[status.length];
    if(previous&&(previous.proof!==value.proof||previous.state!==value.state||previous.count!==value.count))return changed();
    status.push(value);
  }
  return status;
}
