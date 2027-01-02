import {ledgers,work,permitted} from './catalog.mjs';
import {parseWork,analyze,examples,followUp} from './engine.mjs';
import {monthRange} from '../reports.mjs';

function snapshot(read,access,k,job,signal,ms) {
  return new Promise(resolve=>{
    let stopped=false, release;
    const finish=value=>{
      if(stopped)return;
      stopped=true;
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      release?.();
      resolve(value);
    };
    const cancel=()=>finish({error:'점검 중지'});
    const timer=setTimeout(()=>finish({error:'응답 지연'}),ms);
    signal.addEventListener('abort',cancel,{once:true});
    if(signal.aborted) return cancel();
    try {
      release=read(access,k,job,res=>{if(res?.error||Array.isArray(res?.rows)) finish(res);});
      if(stopped) release?.();
    }catch {finish({error:'응답 확인 필요'});}
  });
}
const keyFor=(k,j)=>[k,...['date','yearMonth','year','transactionDate','monthLog','permissionLog','settlement','usage','recent'].includes(ledgers[k].filter)?[j.from,j.to]:[]].join('/');
const manual=k=>['history','local','attachment','events'].includes(ledgers[k].filter);
export function checkJob(id,base,day){
  const job=parseWork(examples.get(id).ask,null,base,day);
  // A batch selected by month must not silently use this month from an example.
  if(['S033','S053','S001','S003'].includes(id))Object.assign(job,monthRange(base.from.slice(0,7)));
  return job;
}
function evidenceGap(job,report,data){
  if(report.review)return report.review;
  if(job.id==='S077'&&report.rows.some(r=>r[5]==='발행본 미확인'))return '도면 발행 기록 미확인';
  if(job.id==='S085'&&report.rows.length&&report.rows.every(r=>r[3]==='확인 필요'))return '사진 변경일 미확인';
  if(job.id==='S043'&&data.settlement.length&&!data.settlement.some(x=>x.confirmedAt))return '확정 정산 없음';
  if(job.id==='S036'&&report.rows.length&&report.rows.every(r=>typeof r[5]!=='number'))return '취소 원금 또는 취소액 미확인';
  return '';
}
// A diagnostic sample may only pick an existing required option. Never synthesize
// an amount, person, memo, attachment or approval, or read per-document subcollections.
function inspect(job,data,access,fields,sample){
  let report=analyze(job,data,access,fields);
  if(sample&&job.id!=='S079'){
    for(let n=0;n<6;n++){
      const control=report.controls.find(x=>!x.optional&&x.options?.length&&!x.selected&&!fields[x.key]);
      if(!control)break;
      fields[control.key]=control.options[0][0];
      report=analyze(job,data,access,fields);
    }
  }
  return report;
}
export async function checkAll({access,read,base,day,signal,notify,timeout=32000,templates=[],verify}) {
  const remaining=new Map(),cache=new Map();
  const jobs=Array.from(examples.values(),x=>{
    const job=checkJob(x.id,base,day);
    const spec=work[x.id];
    const denied=spec.sources.filter(k=>!permitted(access,k));
    const needed=denied.length?[]:spec.sources.filter(k=>!manual(k));
    for(const k of needed){
      const key=keyFor(k,job);
      remaining.set(key,(remaining.get(key)||0)+1);
    }
    return {job,spec,denied,needed};
  });
  const result=[];
  try {
    for (const {job,spec,denied,needed} of jobs) {
      if(signal.aborted) break;
      let status='분석 가능',reason='',follow='—',files='—',count=null,selected=false,unchanged=false;
      const names=keys=>keys.map(k=>ledgers[k].name).join(' · ');
      if(denied.length){
        status='메뉴 제한';reason=names(denied);
      }else{
        const data=Object.fromEntries(spec.sources.map(k=>[k,[]]));
        if(spec.sources.includes('saved'))data.saved=templates;
        for (const k of needed) {
          if(signal.aborted) break;
          const key=keyFor(k,job);
          if(!cache.has(key)) cache.set(key,await snapshot(read,access,k,job,signal,timeout));
          const source=cache.get(key);
          if (source.error) {
            if (!reason) {status='조회 보류';reason=ledgers[k].name+' · '+source.error;}
          }else data[k]=source.rows;
          remaining.set(key,remaining.get(key)-1);
          if(!remaining.get(key))cache.delete(key);
        }
        if(signal.aborted) break;
        if(!reason){
          try{
            const fields={};
            const report=inspect(job,data,access,fields,!!verify);
            selected=Object.keys(fields).length>0;
            const empty=needed.filter(k=>!data[k].length);
            const gap=evidenceGap(job,report,data);
            if (empty.length&&!report.rows.length){status='원장 0건';reason=names(empty);}
            else if (gap){status='근거 확인';reason=gap;}
            else if (report.missing.length){status='입력 필요';reason=report.missing.join(' · ');}
            else if (empty.length){status='부분 자료';reason=names(empty)+' 0건';}
            else if (!report.rows.length){status='조건 일치 0건';reason=report.summary||report.emptyMessage;}
            else if (spec.sources.every(k=>manual(k)||k==='ownMenus')){status='안내·로컬';}
            if (!reason) reason=report.summary||(spec.draft?'초안 전용':names(spec.sources));
            if(!report.missing.length)count=report.rows.length;
            if(verify&&count){
              const q=followUp(job,report);
              const next=parseWork(q,job,job,day);
              let output=report;
              if(job.id==='S040'&&report.controls[0]?.options.length<2)follow='두 번째 현장 없음';
              else if(!next||!next.follow||next.id!==job.id||next.from!==job.from||next.to!==job.to)follow='조건 확인';
              else{
                const revised=inspect(next,data,access,fields,true);
                selected=Object.keys(fields).length>0;
                follow=revised.missing.length?'입력 필요':revised.rows.length+'행';
                if(!revised.missing.length&&revised.rows.length){
                  unchanged=report.rows.length===revised.rows.length&&report.columns.length===revised.columns.length&&
                    report.columns.every((h,i)=>h===revised.columns[i])&&report.rows.every((row,i)=>row.every((v,j)=>v===revised.rows[i][j]));
                  output=revised;
                }
              }
              try{
                const pages=await verify(output,()=>!signal.aborted);
                files=(output===report?'첫 표':'후속')+' · 엑셀 '+output.rows.length+'행 · PDF '+pages+'쪽';
              }catch{files='파일 확인 필요';}
            }
          }catch{status='분석 보류';reason='원장 형식 또는 건수 확인';}
        }
      }
      // Retain names and outcomes only. Don't keep raw source data, selected people or files.
      if(signal.aborted)break;
      result.push({id:job.id,label:spec.label,status,reason,from:job.from,to:job.to,follow,files,count,selected,unchanged});
      notify(result.slice());
    }
  }finally{cache.clear();}
  return result;
}
