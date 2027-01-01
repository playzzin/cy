type Rule=[RegExp[],RegExp];
const rules:Record<string,Rule>={
  S013:[[/현장/,/인원|인력/,/부족|모자/],/^(?:그중)?(?:인원|인력)(?:이)?(?:부족한|모자란)현장만(?:보여줘|알려줘)$/],
  S017:[[/전국|지역/,/지원요청/,/날짜|요청일/,/팀/],/^같은(?:날짜|일자)에이(?:지역|권역)만(?:찾아줘|보여줘)$/],
  S014:[[/지원팀/,/두현장|2개현장/,/배정|배치/],/^a현장에(?:한|1)명더(?:배정|배치)하면(?:어떻게돼|어때)$/],
  S019:[[/모집공고|모집글/,/지원요청/,/현장/],/^인원만(?:바꿔|바꾸고)두문서(?:를)?다시(?:써줘|작성해줘)$/],
  S018:[[/협력팀|협력사/,/요청/,/출역|출근/],/^(?:그중)?(?:미달한|부족한)팀만(?:알려줘|보여줘)$/],
  S016:[[/다음주금요일|차주금요일/,/휴무/,/신청/],/^(?:신청할)?날짜와겹치는일정(?:을)?(?:먼저)?(?:보여줘|알려줘)$/],
  S028:[[/마감/,/현장/,/일보/,/청구/],/^(?:그중)?미결청구만(?:따로)?(?:보여줘|알려줘)$/],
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
  if(job==='S021'&&!/^(?:우리팀|내팀|소속팀)(?:의)?(?:작업자|근로자)(?:들)?(?:중|중에서|의)?(?:서류|증빙)(?:가|이)?(?:빠진|누락된|미제출|누락)(?:사람|작업자|현황|목록)?(?:을|를)?(?:보여줘|확인해줘|찾아줘|알려줘)?$/.test(q))return {job:'hold'};
  if(job==='S013'&&!/내일/.test(q))return {job:'hold'};
  if(/내일/.test(q)&&!['S013','S014','S019'].includes(job))return {job:'hold'};
  return {job};
}
