import {monthRange} from '../reports.mjs';
import {practiceText} from './practiceText.ts';
import {workflows} from './planner.mjs';
import {work} from './catalog.mjs';

// Navigation stores the query, not the result. Fields typed by the user and
// attachment bytes must be supplied again after leaving the active form.
export function entryFor(job,fields={},title=''){
  if(!work[job?.id]||job.preview)return;
  const {restore,format,follow,planned,localPlan,elapsed,marginOrder,...query}=job;
  return {query,fields:{...fields},title:title||workflows[job.flow]?.name||(job.portfolio?'팀별 정산 수익률':work[job.id].label)};
}
export function rememberEntry(entries,entry){
  if(!entry)return entries;
  const same=JSON.stringify([entry.query,entry.fields]);
  return [entry,...entries.filter(e=>JSON.stringify([e.query,e.fields])!==same)].slice(0,10);
}
export function replayEntry(entry,format=''){
  return {...entry.query,restore:entry.fields,format,follow:false,replay:true};
}
export function previousRequest(text){
  const q=practiceText(text);
  if(/^(?:아까|직전|이전|방금전)(?:조건|질문|업무|조회|결과)(?:으로|로|를)?(?:다시)?(?:돌아가|열어줘|보여줘|조회해줘)?$/.test(q))return 0;
  const pick=q.match(/^이전(\d{1,2})번째(?:질문|업무|조건)(?:을|를)?(?:다시)?(?:열어줘|보여줘)$/);
  if(pick)return Number(pick[1])-1;
}
export function shiftMonth(from,delta){
  const month=new Date(from.slice(0,7)+'-01T00:00:00Z');
  month.setUTCMonth(month.getUTCMonth()+delta);
  return monthRange(month.toISOString().slice(0,7));
}
export function relativePeriod(q,previous){
  if(!previous||!previous.from)return;
  const relative=q.match(/^(?:같은조건으로|이조건으로|그럼)?(그전달|전월|이전달|다음달|익월)(?:것|자료|내역)?(?:으로|로|도|만|을|를)?(?:다시)?(?:조회해줘|보여줘|변경해줘|바꿔줘|분석해줘)?$/);
  if(!relative)return;
  const range=shiftMonth(previous.from,/다음달|익월/.test(relative[1])?1:-1);
  if(previous.from===previous.to){
    const same=range.from.slice(0,7)+previous.from.slice(7);
    return same>range.to?null:{from:same,to:same};
  }
  return range;
}
