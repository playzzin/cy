type Rule=[RegExp[],RegExp];
const rules:Record<string,Rule>={
  S025:[[/현장/,/비슷|유사|비교/,/이름|명칭|기존/],/^(?:그중)?같은회사(?:후보)?로?(?:만|좁혀줘|찾아줘|보여줘)+$/],
  S026:[[/명함/,/사업자/,/등록안|초안/],/^(?:두)?자료(?:가|의)?(?:서로)?(?:다른|불일치한)(?:값|항목)만(?:알려줘|보여줘)?$/],
  S027:[[/현장/,/중복/,/회사/,/등록/],/^(?:선택한|지정한)회사에(?:체크한|선택한)현장만(?:반영|적용|등록)해줘$/],
  S021:[[/작업자|근로자/,/서류|증빙/,/빠진|누락|미제출/],/^(?:그중)?(?:한|1)(?:종류|개)만(?:빠진|누락된)사람(?:을)?(?:알려줘|보여줘)?$/],
  S022:[[/신분증/,/통장/,/대조|비교|분리/],/^(?:서로)?(?:맞지않는|불일치한)(?:건|것|항목)만(?:알려줘|보여줘)?$/],
  S023:[[/동명이인/,/신규|새/,/작업자|근로자/,/접수|등록/],/^(?:두번째|2번)후보로접수내용을다시보여줘$/]
};
export type JobRequest={job:string;refine?:boolean;previous?:string;field?:string;value?:string};
export type Review={id:string;job:string;day:string;revision:number;fields:Record<string,string>;
  plan:{title:string;note:string;columns:string[];rows:(number|string)[][];approval?:string;
    controls?:{key:string;title:string;options?:[string,string][];multi?:boolean;hint?:string}[];file?:'xlsx'|'pdf'};
  receipt?:string;verified?:boolean;evidence?:string[]};
export function benchRequest(value:string,last?:Pick<Review,'id'|'job'>):JobRequest|undefined{
  const q=value.normalize('NFKC').toLowerCase().replace(/\s/g,'').replace(/[.?!~]+$/,'');
  if(!q||/승인해|삭제해|운영에서|실제로|송금|보내줘|발송해/.test(q))return;
  if(last&&rules[last.job]?.[1].test(q))return {job:last.job,previous:last.id,refine:true};
  const matches=Object.keys(rules).filter(k=>rules[k][0].every(r=>r.test(q)));
  if(matches.length!==1)return;
  const job=matches[0];
  if(/제외|말고|빼고|전체팀|모든팀|다른팀|[0-9]+팀|어제|지난달|작년|지난주|[0-9]+(?:년|월|일)/.test(q))return {job:'hold'};
  if(job==='S021'&&(!/우리팀|내팀|소속팀/.test(q)||/현장|회사|만보여|특정/.test(q)))return {job:'hold'};
  return {job};
}
