import {active,arr,choice,dailyRows,dateOf,input,masked,num,siteName,sub,sum,table,txt,within} from './common.mjs';
import {monthRange} from '../reports.mjs';

// Deliberately no API client, command builder, approval state or submit callback.
export const previews={
  slip:{label:'급여명세서',source:'payroll',id:'S053'},
  quote:{label:'견적서',source:'estimates',id:'S065'},
  invoice:{label:'거래명세서',source:'estimates',id:'S068'},
  worker:{label:'작업자 등록',source:'workers',id:'S023'},
  expense:{label:'경비 등록',source:'expenses',id:'S029'},
  settlement:{label:'정산 수정',source:'settlement',id:'S047'}
};
const actions={급여명세서:'slip',급여명세표:'slip',견적서:'quote',견적:'quote',거래명세서:'invoice',거래명세표:'invoice',
  신규작업자등록:'worker',작업자등록:'worker',경비입력:'expense',경비등록:'expense',정산수정:'settlement',팀정산수정:'settlement'};
export function previewRequest(q,base,day){
  const m=/^(?:승인전)?([가-힣]+?)(?:을|를)?(?:작성안|발행안|변경안|안)?(?:승인전)?(?:미리보기|미리보여줘|초안만보여줘)(?:만|해줘|보여줘)*$/.exec(q);
  const preview=m&&actions[m[1]];
  if(!preview)return;
  return {id:previews[preview].id,preview,...monthRange(base.from.slice(0,7)),day,format:'',follow:false};
}
// Carry resolved IDs, never an ambiguous name, a row index or a typed proposal.
export function previewFrom(job,returnTo){
  const pay=job.preview==='slip'&&(returnTo?.flow==='pay'||returnTo?.id==='S053');
  const settlement=job.preview==='settlement'&&(returnTo?.portfolio||returnTo?.flow==='cost'||returnTo?.id==='S046');
  const fields=returnTo?.restore;
  const previewTeamId=(pay||settlement)&&fields?.team||'';
  const previewSiteId=pay&&fields?.site||'';
  if((pay||settlement)&&(returnTo.team||returnTo.selectedTeamId)&&!previewTeamId||
    pay&&(returnTo.siteName||returnTo.selectedSiteId)&&!previewSiteId)return null;
  return {...job,format:'',returnTo,previewTeamId,previewSiteId};
}
export function previewSpec(job){
  const item=previews[job.preview];
  if(!Object.hasOwn(previews,job.preview)||item.id!==job.id||job.flow||job.portfolio||job.basisOnly||job.tabular)throw Error('plan');
  const sources=job.preview==='slip'&&job.previewSiteId?[item.source,'daily']:[item.source];
  return {label:item.label+' · 승인 전 미리보기',sources,draft:true};
}
const safeMoney=x=>Number.isSafeInteger(num(x))?num(x):null;
function proposal(c,label,optional=false){
  const s=input(c,'amount',label,'number',optional);
  const n=safeMoney(s);
  if(s&&(!/^\d+$/.test(s)||n==null||n<0)){c.missing.push('0 이상의 정수 원 단위로 입력');return null;}
  return n;
}
function settlement(r){
  const original=safeMoney(r.sourceSnapshot?.totals?.net??r.summary?.net);
  if(original!=null)return original;
  const fields=['sales','purchases','deductions','additions'];
  if(!fields.every(k=>Array.isArray(r[k])&&r[k].every(x=>x.id&&safeMoney(x.amount)!=null)&&
    new Set(r[k].map(x=>x.id)).size===r[k].length))return null;
  const [a,b,m,p]=fields.map(k=>r[k].length?sum(r[k].map(x=>x.amount)):0);
  return [a,b,m,p].includes(null)?null:safeMoney(a-b-m+p);
}
export function draftPreview(c){
  const item=previews[c.preview];
  const list=arr(c.data[item.source]).filter(r=>active(r)&&(!r.yearMonth||r.yearMonth===c.month));
  const rows=[],warnings=[];
  const add=(who,key,old,value,status)=>{
    const diff=typeof old==='number'&&typeof value==='number'?sub(value,old):'—';
    rows.push([who,key,old,value,diff,status]);
  };
  if(c.preview==='worker'){
    const name=input(c,'workerName','등록 후보 이름');
    if(name&&!/^[\p{L} .·-]{2,50}$/u.test(name))c.missing.push('등록 후보 이름 확인');
    const team=input(c,'teamLabel','배치 팀명');
    if(team&&!/^[\p{L}\d .()-]{1,40}$/u.test(team))c.missing.push('팀명 확인');
    const peers=list.filter(r=>txt(r.name||r.workerName).replace(/\s/g,'')===name.replace(/\s/g,''));
    add(masked(name),'소속 팀','신규 후보',team,peers.length?'동명이인 '+peers.length+'명 · 본인 확인 필요':'원장 내 동명 없음');
    warnings.push('이름은 가려 표시합니다. 동명 여부로 동일인을 결정하지 않습니다.');
  }else if(c.preview==='expense'){
    const day=input(c,'expenseDate','사용일','date');
    if(day&&(!within(day,c)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day))c.missing.push('기준 월 안의 사용일 확인');
    const team=input(c,'teamLabel','청구 팀명');
    if(team&&!/^[\p{L}\d .()-]{1,40}$/u.test(team))c.missing.push('팀명 확인');
    const value=proposal(c,'제안 금액(원)');
    if(value===0)c.missing.push('경비는 1원 이상 입력');
    const same=list.filter(r=>r.date===day&&txt(r.chargeToTeamName||r.teamName)===team&&num(r.amount)===value);
    add(team+' · '+day,'청구액(원)','신규 후보',value,same.length?'같은 팀명·일자·금액 '+same.length+'건 · 중복 확인':'영수증 확인 필요');
  }else if(c.preview==='quote'||c.preview==='invoice'){
    const docs=list.filter(r=>(r.documentType==='transaction')===(c.preview==='invoice')&&within(dateOf(r.issueDate),c));
    const r=choice(c,'target','원본 문서',docs,x=>[dateOf(x.issueDate),siteName(x),x.estimateNo].filter(Boolean).join(' · '));
    const amount=proposal(c,'제안 합계(원)',true);
    if(r){
      const old=safeMoney(r.total);
      if(old==null)c.missing.push('문서 합계 원본 확인');
      const who=siteName(r)||item.label;
      add(who,'합계(원)',old,amount??old,amount!=null&&amount!==old?'품목·세액 재검토':'원본 대조');
      for(const x of arr(r.items))add(who,x.label||x.description,safeMoney(x.amount),safeMoney(x.amount),'원본 품목 유지');
      warnings.push('합계를 바꾸어 보더라도 품목·세액을 자동 배분하지 않습니다.');
    }
  }else{
    const slip=c.preview==='slip';
    const people=slip&&c.previewSiteId&&new Set(dailyRows(c.data)
      .filter(r=>r.team&&r.worker&&String(r.site)===c.previewSiteId)
      .map(r=>JSON.stringify([String(r.team),String(r.worker)])));
    const records=(slip?list.flatMap(d=>arr(d.rows).filter(x=>d.id&&x.workerId&&x.isValid!==false)
      .map(x=>({...x,id:JSON.stringify([d.id,x.teamId||d.teamId,x.workerId]),teamId:x.teamId||d.teamId,teamName:x.teamName||d.teamName}))):list)
      .filter(r=>(!c.previewTeamId||String(r.teamId)===c.previewTeamId)&&
        (!people||people.has(JSON.stringify([String(r.teamId),String(r.workerId)]))));
    const show=r=>[r.teamName,slip?masked(r.workerName||r.name):r.confirmedAt?'확정':'미확정'].filter(Boolean).join(' · ');
    const r=choice(c,'target',slip?'급여 대상':'정산 대상',records,show);
    const value=proposal(c,slip?'제안 실지급액(원)':'제안 순액(원)',slip);
    if(r){
      if(records.filter(x=>x.id===r.id).length!==1)c.missing.push('복수 원본 확인');
      const old=slip?safeMoney(r.netAmount):settlement(r);
      if(old==null)c.missing.push('원본 금액 확인');
      if(slip){
        for(const [name,x] of [['총액',r.grossAmount??r.paymentSnapshot?.grossAmount],['공제',r.totalDeduction]]){
          add(show(r),name+'(원)',safeMoney(x),safeMoney(x),'원본 유지');
        }
      }
      add(show(r),slip?'실지급(원)':'순액(원)',old,value??old,value!=null&&old!==value?'변경 영향 검토':'변경 없음');
      warnings.push(slip?'총액과 공제는 다시 계산하지 않습니다.':'확정 여부와 기존 전표를 별도로 확인하세요.');
    }
  }
  return table('대상|항목|변경 전|제안 값|증감(원)|검토 상태',c.missing.length?[]:rows,
    '화면 검토 전용 · 미반영. 원본을 바꾸거나 승인·등록·전송하지 않습니다. '+warnings.join(' '));
}
