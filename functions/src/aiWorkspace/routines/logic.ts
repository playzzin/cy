import {HttpsError} from 'firebase-functions/v1/https';

export const ruleVersion = 1;
export const triggers = ['once', 'weekday', 'daily', 'monthEnd', 'changed'] as const;
export type Trigger = typeof triggers[number];
export type Team = {id:string;name:string};
export type Conditions = {trigger:Trigger; time:string; teamId:string; draft:boolean};
const minute = 60000;
const offset = 9 * 60 * minute;
const day = 86400000;
export const koreaDay = (at:number, days=0) => new Date(at+offset+days*day).toISOString().slice(0,10);
export const previousWeek = (date:string) => new Date(Date.parse(date)-7*day).toISOString().slice(0,10);
export const invalid = (message='반복 업무 조건을 확인해 주세요.'):never => {throw new HttpsError('invalid-argument',message);};

export function conditions(input:any,teams:Team[]):Conditions {
  if(!input || typeof input!=='object' || Array.isArray(input) ||
     Object.keys(input).some(k=>!['trigger','teamId','time','draft'].includes(k)) ||
     !triggers.includes(input.trigger) || typeof input.draft!=='boolean' ||
     (input.teamId!=='all' && !teams.some(t=>t.id===input.teamId))) return invalid();
  if(input.trigger==='once'||input.trigger==='changed'){
    if(input.time!=='')return invalid();
  }else if(typeof input.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time))return invalid();
  return {trigger:input.trigger,teamId:input.teamId,time:input.time,draft:input.draft};
}

// Compare a real calendar day, including weekends and the first of a new year.
export function nextTime(c:Conditions,after:number):number {
  if(c.trigger==='once')return after;
  if(c.trigger==='changed')return (Math.floor(after/minute)+1)*minute;
  const [h,m]=c.time.split(':').map(Number);
  for(let i=0;i<=32;i++){
    const kst=new Date(after+offset+day*i);
    kst.setUTCHours(h,m,0,0);
    if(c.trigger==='weekday'&&[0,6].includes(kst.getUTCDay()))continue;
    if(c.trigger==='monthEnd'&&new Date(kst.getTime()+day).getUTCDate()!==1)continue;
    const due=kst.getTime()-offset;
    if(due>after)return due;
  }
  return invalid();
}

type Parsed={value:Conditions;question?:never}|{question:string;value?:never};
const ask=(question:string):Parsed=>({question});
const compact=(v:string)=>v.normalize('NFKC').replace(/\s+/g,'').replace(/[?.!~]+$/g,'');
const phrases:[Trigger,RegExp][]=[
  ['changed',/(?:일보|배정표?)?(?:가|이)?(?:변경될때마다|변경될때|변경시|바뀔때마다|바뀔때)/],
  ['monthEnd',/매월말일|매달말일|매월말|매달말|매월마지막날|월말마다|월말/],
  ['weekday',/평일마다|매주평일|평일|월요일부터금요일까지|월~금/],
  ['daily',/하루한번|매일|날마다/],['once',/이번한번만|이번만|한번만|지금만|지금/]
];
// Only produces form values. No model text can save a condition or execute a job.
export function parseRoutine(input:string,teams:Team[]):Parsed{
  if(typeof input!=='string'||input.length>200)return ask('짧은 일보 요청을 입력해 주세요.');
  let q=compact(input);
  if(!/일보/.test(q)||!/미제출|누락|미작성|빠진|안낸/.test(q))return ask('전날 미제출 일보를 확인할까요?');
  if(/발송|보내|전송|삭제|지급|수정|결제|승인|제외|빼고|말고|하지마|취소|외부|전체회사|모든회사|다른회사/.test(q))
    return ask('이 업무는 내 작업함에만 저장합니다. 발송과 변경 요청을 분리해 주세요.');
  const found=phrases.filter(([,re])=>re.test(q));
  if(found.length!==1)return ask('한 번, 평일, 매일, 월말, 변경 시 중 하나를 지정해 주세요.');
  const [trigger,re]=found[0]; q=q.replace(re,'');
  const times=q.match(/(?:오전|오후)?\d{1,2}(?::\d{2}|시(?:\d{1,2}분|반)?)/g)||[];
  const scheduled=trigger!=='changed'&&trigger!=='once';
  if(times.length!==(scheduled?1:0))return ask('정기 실행은 한국 시간 한 개를 지정해 주세요. 한 번과 변경 시에는 시각이 필요 없습니다.');
  let time='';
  if(scheduled){
    const parts=/^(오전|오후)?(\d{1,2})(?::(\d{2})|시(?:(\d{1,2})분|(반))?)$/.exec(times[0])!;
    let hours=Number(parts[2]);
    const minutes=Number(parts[3]||parts[4]||(parts[5]?30:0));
    if(hours>23||minutes>59||(parts[1]&&(hours<1||hours>12)))return ask('올바른 실행 시각을 적어 주세요.');
    if(parts[1])hours=hours%12+(parts[1]==='오후'?12:0);
    time=String(hours).padStart(2,'0')+':'+String(minutes).padStart(2,'0');
    q=q.replace(times[0],'');
  }
  const matches=teams.filter(t=>q.includes(compact(t.name)));
  const all=/전체팀|모든팀|전팀/.test(q);
  if(matches.length+(all?1:0)!==1)return ask('대상 팀 한 곳 또는 전체 팀을 정확히 선택해 주세요.');
  q=all?q.replace(/전체팀|모든팀|전팀/,''):q.replace(compact(matches[0].name),'');
  const draft=/안내문|안내문구|문구|초안/.test(q);
  if(draft&&/요약만|목록만|없이/.test(q))return ask('요약만 볼지 안내문도 준비할지 선택해 주세요.');
  const rest=q.replace(/전날|어제|전일|확정배정표|미제출|누락|미작성|빠진|안낸|출력일보|작업일보|일보|안내문구|안내문|문구|초안|요약|목록|현황|확인|검사|점검|비교|준비|정리|찾아|조회|알려|보여|자동|예약|보고|등록|부탁|만들어|주세요|해줘|줘|해서|하고|까지|이랑|만|에|의|와|과|랑|를|을|도|로|및|,|·/g,'');
  if(rest)return ask('팀·기간 또는 요청사항을 확인해 주세요. 전날 일보만 비교할 수 있습니다.');
  return {value:{trigger,time,teamId:all?'all':matches[0].id,draft}};
}

export type Row=Record<string,unknown>;
export const clean=(v:unknown)=>typeof v==='string'?v.trim():'';
export function readBoard(value:unknown):Row[]|null{
  if(typeof value==='string'){try{value=JSON.parse(value);}catch{return null;}}
  return Array.isArray(value)?value:null;
}
export const isExcluded=(r:Row)=>['휴무','취소','cancelled','canceled','offDuty'].includes(clean(r?.status))||r?.offDuty===true||!!r?.deletedAt;
export const isReport=(r:Row)=>!['cancelled','canceled','deleted','취소','삭제'].includes(clean(r?.status))&&!r?.deletedAt;
export function describeRows(board:Row[],reports:Row[],teams:Team[],companyId:string,teamId:string){
  const allowed=new Map(teams.map(t=>[t.id,t.name]));
  const within=(row:Row,id:string)=>allowed.has(id)&&(!row.companyId||row.companyId===companyId)&&(teamId==='all'||id===teamId);
  const key=(team:string,site:string)=>JSON.stringify([team,site]);
  const received=new Set<string>();
  for(const row of reports){
    const id=clean(row.responsibleTeamId)||clean(row.teamId);
    if(isReport(row)&&within(row,id))received.add(key(id,clean(row.siteId)));
  }
  const checked=new Set<string>();
  const groups=new Map<string,{id:string;team:string;sites:{id:string;name:string}[]}>();
  const excluded={off:0,duplicate:0,uncertain:0};
  for(const row of board){
    const id=clean(row?.teamId),site=clean(row?.siteId);
    if(!id||!within(row,id))continue;
    if(isExcluded(row)){excluded.off++;continue;}
    if(!site){excluded.uncertain++;continue;}
    const ref=key(id,site);
    if(checked.has(ref)){excluded.duplicate++;continue;}
    checked.add(ref);
    if(received.has(ref))continue;
    const group=groups.get(id)||{id,team:allowed.get(id)!,sites:[]};
    group.sites.push({id:site,name:clean(row.siteName)||'현장명 미등록'});
    groups.set(id,group);
  }
  const missing=[...groups.values()].sort((a,b)=>a.id.localeCompare(b.id));
  for(const g of missing)g.sites.sort((a,b)=>a.id.localeCompare(b.id));
  const count=missing.reduce((n,g)=>n+g.sites.length,0);
  return {checked:checked.size,received:checked.size-count,count,excluded,missing};
}
