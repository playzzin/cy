import type {Feature} from './AgentAccess';
import {isLab} from './operations';

export const directions={external:'외부지원 간 곳',incoming:'외부지원 온 곳',internalOut:'내부지원 간 곳',internalIn:'내부지원 온 곳'};
export type Direction=keyof typeof directions;
export const outgoing=(d:Direction|'')=>d==='external'||d==='internalOut';
export type Filters={month:string;direction:Direction|'';team:string;sites:string[];accounts:boolean};
export type Option={id:string;name:string};
export type Desk={company:string;anchor:string;months:string[];revision:string;teams:Option[];sites:Option[];
  canExport:boolean;canBank:boolean;canVoice:boolean};
export type Line={id:string;site:string;date:string;workerId:string;workerName:string;teamName:string;target:string;
  manDay:number;billingUnitPrice:number;billingAmount:number;expense:number};
export type Sheet=Option&{rows:Line[];days:number;amount:number;extra:number};
export type Report={filter:Filters&{direction:Direction};proof:string;sheets:Sheet[];workers:number;
  days:number;amount:number;extra:number;count:number};
export const allowedMonthly=(features:Feature[])=>isLab&&features.includes('monthlySupport')&&features.includes('read')&&features.includes('support');
export const amount=(n:number)=>n.toLocaleString('ko-KR')+'원';
export const nameOf=(d:Desk,id:string)=>id==='all'?'전체 팀':d.teams.find(t=>t.id===id)?.name||'팀 선택';
const compact=(s:string)=>s.normalize('NFKC').toUpperCase().replace(/[\s?,!·]+/g,'').replace(/\.$/,'');
export const monthlyIntent=(s:string)=>!/(메뉴|어디서|안보여|배정|청구팀|정산마감)/.test(compact(s))&&
  /월별지원|(?:지난달|전달|저번달|이번달|\d월)에?지원(?:내역|노무|보고|엑셀|$)|지원(?:나간|온곳|간곳|받은|보낸|들어온|갔던|간노무|온노무)|(?:외부|내부)지원(?:노무|엑셀|명세|보고|온|간|나간|내역)|지원.*음성/.test(compact(s));
export const blank=():Filters=>({month:'',direction:'',team:'all',sites:[],accounts:false});
export const prior=(anchor:string)=>new Date(Date.parse(anchor+'-01')-86400000).toISOString().slice(0,7);
export const defaults=(d:Desk):Filters=>({...blank(),month:d.months.includes(prior(d.anchor))?prior(d.anchor):'',direction:'external'});
export function issue(f:Filters){
  if(!f.month)return '조회할 월을 선택하세요.';
  if(!f.direction)return '지원 나간 곳과 받은 곳 중 어느 방향인지 선택하세요.';
  if(!f.team)return '기준 팀을 선택하세요.';
  return '';
}

export type Parsed={filters:Filters;problem:string;excel:boolean};
// Text and transcripts have the same vocabulary. Unknown instructions cannot expand a filter.
export function interpret(text:string,desk:Desk,previous?:Filters):Parsed{
  const filters={...(previous||blank()),accounts:false};
  let q=compact(text);
  const excel=/엑셀|EXCEL|XLSX|파일|다운로드/.test(q);
  const stop=(problem:string):Parsed=>({filters:{...(previous||blank()),accounts:false},problem,excel:false});
  if(!q||text.length>120||/삭제|변경저장|확정|승인|발송|공유|송금|입금|계좌|등록|업로드|말고|빼|제외|아닌|하지마|부터|까지|이후|이전|동안|기간|누적|~|취소|원래대로|개인정보/.test(q))
    return stop('한 달의 지원 내역만 조회합니다. 범위와 가상 계좌 포함 여부는 아래에서 직접 선택하세요.');
  if(!previous&&/그중|여기서|거기서|아까|같은|나머지|이번엔/.test(q))
    return stop('이 화면에 이전 조회가 없습니다. 월과 방향을 먼저 지정하세요.');
  const dates=[...q.matchAll(/지난달|지난월|저번달|전월|전달|이번달|이달|금월|(?:20\d\d년)?\d{1,2}월|20\d\d[-./]\d{1,2}/g)];
  if(dates.length>1)return stop('한 번에 한 달만 선택하세요.');
  if(dates.length){
    const when=dates[0][0];
    const explicit=when.match(/^(?:(20\d\d)[년./-])?(\d{1,2})월?$/);
    const month=explicit?desk.months.find(m=>(!explicit[1]||m.startsWith(explicit[1]))&&+m.slice(5)===+explicit[2]):
      /이번달|이달|금월/.test(when)?desk.anchor:prior(desk.anchor);
    if(!month||!desk.months.includes(month))return stop('가상 일보가 준비된 월을 직접 선택하세요.');
    filters.month=month;
    const start=dates[0].index!;
    q=q.slice(0,start)+q.slice(start+when.length).replace(/^에(?!이현장)/,'');
  }
  const inwards=/온곳|받은|들어온|온팀|지원온/.test(q);
  const outwards=/나간|갔던|간곳|보낸|간팀|지원간/.test(q);
  const internal=q.includes('내부'),external=q.includes('외부');
  if((inwards&&outwards)||(internal&&external))return stop('여러 방향을 합산하지 않습니다. 지원 방향을 하나만 선택하세요.');
  if(inwards||outwards){
    const sameKind=previous?.direction.startsWith('internal');
    filters.direction=internal||(!external&&sameKind)?(inwards?'internalIn':'internalOut'):(inwards?'incoming':'external');
  }else if(internal||external||q.includes('지원')){
    // Directionless support requests need clarification.
    filters.direction='';
  }
  q=q.replace(/지원(?:간|온)(?=노무|명세|엑셀|내역|$)/g,'').replace(/외부|내부|지원|갔던곳?|나간곳?|들어온곳?|받은곳?|보낸곳?|온곳|간곳|온팀|간팀/g,'');
  const allTeam=/전체팀|모든팀|팀전체|전팀/.test(q);
  const allSites=/전체현장|모든현장|현장전체|전현장/.test(q);
  q=q.replace(/전체팀|모든팀|팀전체|전팀|전체현장|모든현장|현장전체|전현장/g,'');
  q=q.replace(/일팀/g,'1팀').replace(/삼팀/g,'3팀');
  const teams=Array.from(q.matchAll(/\d+팀/g),x=>x[0]);
  if(teams.length>1||(allTeam&&teams.length))return stop('한 팀 또는 전체 팀 중 하나를 지정하세요.');
  if(allTeam)filters.team='all';
  if(teams.length){
    const target=desk.teams.filter(t=>compact(t.name)===teams[0]);
    if(target.length!==1)return stop('팀을 구분할 수 없습니다. 기준 팀을 직접 선택하세요.');
    filters.team=target[0].id;q=q.replace(teams[0],'');
  }
  q=q.replace(/에이현장/g,'A현장').replace(/비현장/g,'B현장').replace(/씨현장/g,'C현장');
  const sites=Array.from(q.matchAll(/[A-Z]현장/g),x=>x[0]);
  if(sites.length&&allSites)return stop('선택 현장과 전체 현장 중 하나를 지정하세요.');
  if(allSites)filters.sites=[];
  if(sites.length){
    const matches=desk.sites.filter(t=>sites.includes(compact(t.name)));
    if(matches.length!==new Set(sites).size)return stop('현장 이름이 모호합니다. 현장을 직접 고르세요.');
    filters.sites=matches.map(v=>v.id);
    q=q.replace(/[A-Z]현장/g,'');
  }
  const follow=!!(dates.length||inwards||outwards||internal||external||teams.length||sites.length||allTeam||allSites||excel);
  q=q.replace(/월별|노무내역서|노무비|노무|명세서|내역서|내역|보고서|보고|엑셀|EXCEL|XLSX|파일|다운로드|저장|미리보기|그중에서|그중|중에서|중|여기서|거기서|같은조건|같은|이번엔|이번에는|다시|자료|내용|정리|조회|보여|보자|찾아|뽑아|확인|해줘|해주세요|주세요|부탁해|줘|으로|로|변경|만|에서|와|하고|이랑|랑|과|을|를|은|는|도|의|해/g,'');
  if(q||!follow)return stop('조건이 모호합니다. 월·방향·팀·현장을 아래에서 확인하세요.');
  return {filters,problem:issue(filters),excel};
}
