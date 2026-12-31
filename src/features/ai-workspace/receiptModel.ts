import {callAgent} from './AgentAccess';
import {documentUpload,Upload} from './intake';

export type Team={id:string;name:string;companyId:string};
export type Options={payers:Team[];teams:Team[];categories:{id:string;label:string}[]};
export type Expense={teamId:string;chargeToTeamId:string;date:string;amount:number;paymentMethod:string;category:string;description:string;memo:string};
export type Source={name:string;file:Upload};
export type Scan={proofId:string;expires:number;merchant:string;values:Expense;warnings:string[];problem?:string};
export type Review={reviewId:string;expires:number;values:Expense&{teamName:string;chargeToTeamName:string;categoryLabel:string};warnings:string[]};
export type Result={id:string;status:string};
export type History=Result&{date:string;amount:number;teamName:string;chargeToTeamName:string;submittedAt:string;reason:string;claimId:string;count:number};
export type Row=Source&{
  index:number;scan?:Scan;values?:Expense;problem?:string;retry?:boolean;excluded?:boolean;
  parent?:number;review?:Review;warnings?:string[];reason?:string;selected?:boolean;error?:string;sent?:Result;
};
export type Change=(index:number,patch:Partial<Row>)=>void;
export function batchIntent(s:string){
  const q=s.replace(/\s+/g,'');
  if(/조회|삭제|취소|어떻게|보여|내역|누락|잔액/.test(q))return false;
  return /영수증|경비/.test(q)&&/여러|묶음|일괄|한꺼번에|한번에|모아서|(?:\d{2,}|[2-9두세네다섯여섯일곱여덟아홉열])장/.test(q);
}
export function request<T>(action:string,data:object={}){
  return callAgent<T>({...data,action},'aiAgentReceiptBatch');
}
export const message=(e:unknown)=>e instanceof Error?e.message:'처리하지 못했습니다. 다시 시도해 주세요.';
export const won=(n:number)=>n.toLocaleString('ko-KR')+'원';
export const attachments=(all:Row[],row:Row)=>[row,...all.filter(r=>r.parent===row.index)];
export const editable=(r:Row)=>!!r.values&&!!r.scan&&!r.problem&&!r.excluded&&!r.parent&&!r.sent&&!r.review;
export function complete(v?:Expense){
  return !!(v?.date&&v.teamId&&v.chargeToTeamId&&Number.isSafeInteger(v.amount)&&v.amount>0&&v.amount<=1_000_000_000&&v.paymentMethod&&v.category&&v.description.trim());
}
export function similar(all:Row[],row:Row){
  const v=row.values;
  if(!v?.date||!v.amount||!v.teamId)return [];
  return all.filter(r=>r.index!==row.index&&!r.parent&&!r.excluded&&!r.sent&&!!r.values&&
    r.values.date===v.date&&r.values.amount===v.amount&&r.values.teamId===v.teamId);
}
export function canJoin(all:Row[],row:Row,target:Row){
  return row.index!==target.index&&editable(row)&&editable(target)&&attachments(all,row).length===1&&
    attachments(all,target).length<5&&row.scan?.values.date===target.scan?.values.date&&
    row.scan?.values.amount===target.scan?.values.amount&&row.values?.teamId===target.values?.teamId&&
    row.values?.chargeToTeamId===target.values?.chargeToTeamId;
}
export const canCheck=(all:Row[],row:Row)=>editable(row)&&complete(row.values)&&!similar(all,row).length&&
  (!row.warnings?.length||(row.reason||'').trim().length>=4);
export function summary(all:Row[]){
  const rows=all.filter(r=>!r.parent);
  const ready=rows.filter(r=>!!r.review&&!r.excluded&&!r.sent);
  const selected=ready.filter(r=>r.selected);
  const sent=rows.filter(r=>r.sent);
  const sum=(a:Row[])=>a.reduce((s,r)=>s+(r.review?.values.amount||0),0);
  return {rows,ready,selected,sent,total:sum(selected),sentTotal:sum(sent),excluded:rows.filter(r=>r.excluded||r.problem).length};
}
export async function readFiles(files:File[]):Promise<Source[]>{
  if(!files.length||files.length>10)throw new Error('한 번에 영수증을 1~10장 선택해 주세요.');
  const result:Source[]=[];
  for(const f of files)result.push({name:f.name,file:await documentUpload(f)});
  return result;
}
export function newRows(files:Source[]):Row[]{
  return files.map(({name,file},i)=>{
    const first=files.findIndex(a=>a.file.base64===file.base64);
    return {name,file,index:i+1,...(first===i?{}:{problem:(first+1)+'번과 같은 파일 · 중복 제외'})};
  });
}
export async function analyze(row:Row,options:Options):Promise<Partial<Row>>{
  try{
    const scan=await request<Scan>('analyze',{file:row.file});
    if(scan.problem||!scan.proofId)return {problem:scan.problem||'원본 확인 필요',retry:false};
    const payer=options.payers.length===1?options.payers[0].id:'';
    return {scan,values:{...scan.values,teamId:payer,chargeToTeamId:payer,memo:''},retry:false,problem:''};
  }catch(e){
    const retry=!/already-exists|invalid-argument|permission-denied/.test(String((e as {code?:string})?.code));
    return {problem:message(e),retry};
  }
}
export async function reviewOne(all:Row[],row:Row):Promise<Partial<Row>>{
  try{
    const data=await request<Review|{needsReason:true;warnings:string[]}>('review',{
      proofIds:attachments(all,row).map(r=>r.scan!.proofId),values:row.values,separateReason:row.reason||''
    });
    return 'needsReason' in data?{warnings:data.warnings,error:''}:{review:data,error:'',warnings:[],selected:false};
  }catch(e){return {error:message(e)};}
}
export async function sendOne(all:Row[],row:Row){
  if(!row.selected||!row.review||row.sent||row.excluded||row.parent)throw new Error('선택한 검토 완료 건만 신청할 수 있습니다.');
  const {reviewId,values}=row.review;
  const approved={confirmed:true,reviewId,values};
  for(const r of attachments(all,row)){
    const status=await request<{uploaded?:boolean}&Partial<Result>>('upload',{...approved,proofId:r.scan!.proofId,file:r.file});
    if(status.id&&status.status)return {id:status.id,status:status.status};
    if(!status.uploaded)throw new Error('증빙 저장 상태를 확인해 주세요.');
  }
  return request<Result>('submit',approved);
}
// A fresh synthetic date keeps practice runs independent. Real receipts always retain their read date.
export function practiceDate(history:History[],now=Date.now()){
  const used=new Set(history.filter(r=>r.status!=='rejected'&&[5000,12000].includes(r.amount)).map(r=>r.date));
  let day=now+9*3600000;
  while(used.has(new Date(day).toISOString().slice(0,10)))day-=86400000;
  return new Date(day).toISOString().slice(0,10);
}
export async function receiptDemo(date:string):Promise<Source[]>{
  const {demoDocument}=await import('./intakeDemo');
  const suffix=String(Math.floor(100000+Math.random()*900000));
  const meal={date,merchant:'가상한식당',amount:12000,note:'점심 식대'};
  const first=demoDocument('receipt',suffix+'-1',meal);
  return [
    {name:'점심 식대',file:first},
    {name:'점심 식대 · 고객용',file:demoDocument('receipt',suffix+'-1',{...meal,note:'점심 식대 (고객용)'})},
    {name:'주차비',file:demoDocument('receipt',suffix+'-2',{date,merchant:'가상주차장',amount:5000,note:'주차 요금'})},
    {name:'점심 식대 · 사본',file:first},
    {name:'취소된 물품비',file:demoDocument('receipt',suffix+'-3',{date,merchant:'가상문구점',amount:8500,note:'문구류',cancelled:true})},
  ];
}
