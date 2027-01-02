import {ledgers,work,permitted} from './catalog.mjs';
import {parseWork,analyze,examples} from './engine.mjs';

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
const keyFor=(k,j)=>[k,...['date','yearMonth','year','transactionDate','monthLog','invoice','settlement','usage','recent'].includes(ledgers[k].filter)?[j.from,j.to]:[]].join('/');
const manual=k=>['history','local','attachment','events'].includes(ledgers[k].filter);
export async function checkAll({access,read,base,day,signal,notify,timeout=32000}) {
  const remaining=new Map(),cache=new Map();
  const jobs=Array.from(examples.values(),x=>{
    const job=parseWork(x.ask,null,base,day);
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
      let status='분석 가능',reason='';
      const names=keys=>keys.map(k=>ledgers[k].name).join(' · ');
      if(denied.length){
        status='메뉴 제한';reason=names(denied);
      }else{
        const data=Object.fromEntries(spec.sources.map(k=>[k,[]]));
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
            const report=analyze(job,data,access);
            const empty=needed.filter(k=>!data[k].length);
            if (report.missing.length){status='입력 필요';reason=report.missing.join(' · ');}
            else if (empty.length){status='원장 0건';reason=names(empty);}
            else if (!report.rows.length){status='조건 일치 0건';}
            else if (spec.sources.every(k=>manual(k)||k==='ownMenus')){status='안내·로컬';}
            if (!reason) reason=spec.draft?'초안 전용':names(spec.sources);
          }catch{status='분석 보류';reason='원장 형식 또는 건수 확인';}
        }
      }
      // Retain names and outcomes only. Don't keep raw source data, selected people or files.
      result.push({id:job.id,label:spec.label,status,reason});
      notify(result.slice());
    }
  }finally{cache.clear();}
  return result;
}
