import {ledgers,work,permitted,reportSpec} from './catalog.mjs';
import {parseWork,analyze,examples,followUp,emptyReceipt,restoredJob,refine,askTable} from './engine.mjs';
import {monthRange} from '../reports.mjs';
import {shiftMonth} from './memory.mjs';
import {reportChecks,checkText} from './quality.mjs';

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
// Only the static catalog determines tasks and sources. A typo must never
// silently select the full catalog or reach the model as free text.
export function selectChecks(text){
  const ids=Array.from(examples.keys());
  if(!text.trim())return ids;
  const tokens=text.trim().toUpperCase().split(/[,\s]+/);
  const chosen=new Set();
  for(const token of tokens){
    const id=/^\d{1,2}$/.test(token)?ids[Number(token)-1]:token;
    if(!examples.has(id))return [];
    chosen.add(id);
  }
  return ids.filter(id=>chosen.has(id));
}
export function checkJob(id,base,day,monthly=false){
  const job=parseWork(examples.get(id).ask,null,base,day);
  // A batch selected by month must not silently use this month from an example.
  if(['S033','S053','S001','S003'].includes(id)||monthly&&['S013','S052','S073'].includes(id))Object.assign(job,monthRange(base.from.slice(0,7)));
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
// Use only explicit review fields and an existing option. Do not synthesize
// an amount, person, memo, attachment or approval, or read per-document subcollections.
function inspect(job,data,access,fields,sample,file){
  let report=analyze(job,data,access,fields,file);
  if(sample&&job.id!=='S079'){
    for(let n=0;n<6;n++){
      const control=report.controls.find(x=>!x.optional&&x.options?.length&&!x.selected&&!fields[x.key]);
      if(!control)break;
      fields[control.key]=control.options[0][0];
      report=analyze(job,data,access,fields,file);
    }
  }
  return report;
}
export const reviewFields={S017:['region','지원 지역'],S014:['count','가용 인원'],'S014.split':['split','첫 현장 인원'],
  S019:['count','모집 인원 변경'],S047:['memo','정산 제안 메모'],S025:['name','현장 검색어'],S035:['amount','월 리스비(원)'],S065:['quantity','견적 수량'],
  S067:['supplier','제안 상호'],S063:['memo','검토 메모']};
export const sheetTasks=['S082','S084','S011','S026','S027','S022','S023','S024','S060','S072','S090'];
function sheetFor(id,sheet){
  if(!sheetTasks.includes(id)||!sheet?.rows?.length||!sheet.headers?.length)return null;
  const name=['성명','작업자명','이름','근로자','작업자','workerName'];
  const bank=[['성명'],['기존계좌'],['변경계좌'],['증빙계좌']];
  const attendance=[name,['일자','날짜','출역일','작업일','근무일','date'],['공수','출력공수','근무공수','manDay']];
  const required={S082:[],S084:attendance,S011:attendance,S026:[['명함 회사','회사명'],['사업자 회사','상호']],
    S027:[['현장명']],S022:[['성명','신분증 성명'],['예금주','통장 예금주']],S023:[['성명','이름','작업자명']],
    S024:bank,S060:bank,S072:[['원장ID','자산ID'],['자산명'],['수량']],S090:[['직책'],['경로']]};
  return required[id].every(group=>group.some(h=>sheet.headers.includes(h)))?sheet:null;
}
export async function checkAll({access,read,base,day,signal,notify,timeout=32000,templates=[],verify,onlyIds,
  monthly=false,inputs={},sheet=null,reviews=null}) {
  const remaining=new Map(),cache=new Map();
  const allowed=onlyIds===undefined?null:new Set(onlyIds);
  const jobs=Array.from(examples.values()).filter(x=>!allowed||allowed.has(x.id)).map(x=>{
    const original=checkJob(x.id,base,day,monthly);
    // The first saved template is the same selection offered in the dialog.
    // Plan its sources up front so the *current* permissions, month and limits
    // apply, without issuing any extra cross-scope or per-document reads.
    const replay=verify&&x.id==='S003'&&restoredJob(templates[0],original.from,'',day);
    const job=replay||original;
    const spec=reportSpec(job.id,access,null,job);
    const denied=spec.sources.filter(k=>!permitted(access,k));
    const needed=denied.length?[]:spec.sources.filter(k=>!manual(k));
    for(const k of needed){
      const key=keyFor(k,job);
      remaining.set(key,(remaining.get(key)||0)+1);
    }
    return {id:x.id,job,spec,denied,needed,replay};
  });
  const result=[];
  try {
    for (const {id,job,spec,denied,needed,replay} of jobs) {
      if(signal.aborted) break;
      let status='분석 가능',reason='',follow='—',files='—',count=null,selected=false,unchanged=false,provided='',alternate='';
      let basisFiles='—',checks='—',extraFiles='—';
      const names=keys=>keys.map(k=>ledgers[k].name).join(' · ');
      if(denied.length){
        status='메뉴 제한';reason=names(denied);
      }else{
        const data=Object.fromEntries(spec.sources.map(k=>[k,[]]));
        if(spec.sources.includes('saved'))data.saved=templates;
        for (const k of needed) {
          if(signal.aborted) break;
          const key=keyFor(k,job);
          if(!cache.has(key)) cache.set(key,await snapshot(read,access,k,k==='priorSettlement'?{...job,...shiftMonth(job.from,-1)}:job,signal,timeout));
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
            const file=verify&&!replay?sheetFor(job.id,sheet):null;
            const fields={};
            if(verify&&!replay)for(const [key,[field]] of Object.entries(reviewFields)){
              if(key.split('.')[0]===job.id&&typeof inputs[key]==='string'&&inputs[key].trim())
                fields[field]=inputs[key].trim();
            }
            const supplied=Object.keys(fields).length>0;
            provided=replay?'보관 양식':file?'첨부':supplied?'직접 입력':'';
            const revisedCount=job.id==='S019'?fields.count:undefined;
            if(revisedCount)delete fields.count;
            const report=replay?refine(analyze(job,data,access,job.restore),job.tabular):inspect(job,data,access,fields,!!verify,file);
            if(report.rows.length&&!report.missing.length){
              const audit=reportChecks(report);checks=checkText(audit);
              if(audit.failures)throw Error('calculation');
            }
            selected=!!replay||report.controls.some(x=>x.options&&x.selected);
            const empty=needed.filter(k=>work[job.id].sources.includes(k)&&!data[k].length);
            const gap=evidenceGap(job,report,data);
            if (empty.length&&!report.rows.length){
              status=report.partialSources?'부분 자료':'원장 0건';
              reason=[names(empty)+' 0건',...report.missing].join(' · ');
            }
            else if (gap){status='근거 확인';reason=[gap,...report.missing].join(' · ');}
            else if (report.missing.length){status='입력 필요';reason=verify&&!replay&&sheet&&sheetTasks.includes(job.id)&&!file?
              '첨부의 업무별 필수 열 확인':report.missing.join(' · ');}
            else if (empty.length){status='부분 자료';reason=names(empty)+' 0건';}
            else if (!report.rows.length){status='조건 일치 0건';reason=report.summary||report.emptyMessage;}
            else if (spec.sources.every(k=>manual(k)||k==='ownMenus')){status='안내·로컬';}
            if (!reason) reason=report.summary||(spec.draft?'초안 전용':names(spec.sources));
            if(!report.missing.length)count=report.rows.length;
            if(verify&&report.basis&&!signal.aborted){
              try{
                const followJob=parseWork('근거 분석해줘 엑셀과 PDF로 만들어줘',job,job,day);
                const basis=analyze(followJob,data,access,replay?job.restore:fields,file);
                if(!basis.basisOnly||followJob.format!=='both')throw Error('scope');
                const pages=await verify(basis,()=>!signal.aborted);
                basisFiles='엑셀 '+basis.rows.length+'행 · PDF '+pages+'쪽';
              }catch{basisFiles='파일 확인 필요';}
              if(signal.aborted)break;
            }
            const emptyResult=count===0;
            if(replay){
              reason=spec.label+' 재조회 · '+reason;
              follow=count===null?'입력 필요':count+'행';
              count=1;
            }
            if(verify&&emptyResult){
              const receipt=emptyReceipt(report);
              if(receipt){
                try{
                  const pages=await verify(receipt,()=>!signal.aborted);
                  files='조회 확인서 · 엑셀 1행 · PDF '+pages+'쪽';
                }catch{files='파일 확인 필요';}
              }
            }else if(verify&&count&&id==='S003'&&!replay){
              status='입력 필요';follow='양식 확인 필요';
              reason='양식의 원본 업무와 기준일을 확인하세요.';
            }else if(verify&&count&&!report.missing.length){
              let output=report,zeroReceipt;
              if(!replay){
                const question=followUp(job,report);
                if(question!==examples.get(id).next)alternate=question;
                const next=parseWork(question,job,job,day);
                if(job.id==='S040'&&report.controls[0]?.options.length<2)follow='두 번째 현장 없음';
                else if(!next||!next.follow||next.id!==job.id||next.from!==job.from||next.to!==job.to)follow='조건 확인';
                else{
                  const revised=inspect(next,data,access,revisedCount?{...fields,count:revisedCount}:fields,true,file);
                  selected=selected||revised.controls.some(x=>x.options&&x.selected);
                  follow=revised.missing.length?'입력 필요':revised.rows.length+'행';
                  if(follow==='0행')zeroReceipt=emptyReceipt(revised);
                  if(!revised.missing.length&&revised.rows.length){
                    unchanged=report.rows.length===revised.rows.length&&report.columns.length===revised.columns.length&&
                      report.columns.every((h,i)=>h===revised.columns[i])&&report.rows.every((row,i)=>row.every((v,j)=>v===revised.rows[i][j]));
                    output=revised;
                  }
                }
              }
              try{
                const pages=await verify(output,()=>!signal.aborted);
                files=(replay||output!==report?'후속':'첫 표')+' · 엑셀 '+output.rows.length+'행 · PDF '+pages+'쪽';
              }catch{files='파일 확인 필요';}
              // A valid empty filter is not a failed query. Keep its receipt
              // separate and re-check the original result with a new question.
              if(!replay&&output===report&&!signal.aborted){
                try{
                  const emptyPages=zeroReceipt?await verify(zeroReceipt,()=>!signal.aborted):0;
                  if(signal.aborted)break;
                  const counted=refine(report,askTable('몇 건이야'));
                  if(counted===report||counted.rows[0]?.[1]!==report.rows.length)throw Error('count');
                  const pages=await verify(counted,()=>!signal.aborted);
                  extraFiles=(emptyPages?'후속 0행 확인서 · 엑셀 1행 · PDF '+emptyPages+'쪽 / ':'')+
                    '첫 표 건수 재질문 · 엑셀 1행 · PDF '+pages+'쪽';
                }catch{extraFiles='파일 확인 필요';}
              }
            }
          }catch(e){status='분석 보류';reason=e.message==='duplicate'?'동일 원본 ID 중복':e.message==='calculation'?'산식 대조 불일치':'원장 형식 또는 건수 확인';}
        }
      }
      // Retain names and outcomes only. Don't keep raw source data, selected people or files.
      if(signal.aborted)break;
      result.push({id,label:work[id].label,status,reason,from:job.from,to:job.to,follow,files,basisFiles,extraFiles,checks,count,selected,unchanged,provided,alternate,
        review:reviews?.get(id)||'미호출'});
      notify(result.slice());
    }
  }finally{cache.clear();}
  return result;
}
