import {understood} from './practiceScope';
import {practiceText,prohibitedRevision} from './practiceText';

export type Kind='workerDays'|'externalSides'|'internalMatch'|'savedList'|'savedMonth'|'weekUsage'|'roleMenu';
export type Sheet={title:string;columns:string[];rows:(string|number)[][];note:string;choices?:{value:string;label:string}[]};
export interface Inquiry {id:string;kind:Kind;month:string;sheet:Sheet;activeTeam?:string;activePart?:string}
export type Ask={kind:Kind;month?:string;pick?:string;part?:string;previous?:string};
export type Waiting={kind:Kind;askMonth:true;pick?:string;part?:string};
export type Request=Ask|{error:string}|Waiting;

export const monthFor=(delta:number)=>{
  const t=new Date(Date.now()+32400000);
  return new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+delta,1)).toISOString().slice(0,7);
};
export function period(q:string){
  const m=q.match(/(?:20\d{2}년)?\d{1,2}월|20\d{2}-\d\d|지지난달|지난달|전월|저번달|이번달|금월|이달/g);
  if(!m)return '';
  if(m.length!==1)return 'invalid';
  if(/지지난달/.test(m[0]))return monthFor(-2);
  if(/지난달|전월|저번달/.test(m[0]))return monthFor(-1);
  if(/이번달|금월|이달/.test(m[0]))return monthFor(0);
  return [0,-1,-2].map(monthFor).find(s=>[s,s.replace('-','년')+'월',+s.slice(-2)+'월',s.slice(-2)+'월'].includes(m[0]))||'invalid';
}
// Each refinement is a complete phrase with explicitly supported dimensions.
// Never silently discard a new name, team, date or report scope.
const refinements:Partial<Record<Kind,[RegExp,string]>>={
  workerDays:[/^(?:(?:날짜|일자|공수|일자별|날짜별)(?:가|이|의)?)?(?:겹치는|겹친|중복되는|중복된|중복)(?:일자|날짜|공수|것|거|건|내역|행)?(?:만|을|를)?$/,'duplicates'],
  internalMatch:[/^(?:공수)?(?:차이(?:가)?(?:나는|난)?|불일치(?:한)?)(?:날짜|일자|건|것|거|내역|행)?(?:만|을|를)?$/,'differences'],
  savedList:[/^(?:가장)?(?:최근|마지막|최신)(?:에)?(?:저장한|저장된)?(?:조건|분석|항목|것|거)?(?:만|을|를)?$/,'latest'],
  weekUsage:[/^(?:실패한|실패)(?:요청|기록|내역|유형|건|한것|한거|것|거)?(?:만|을|를)?(?:유형별로|유형별|원인별로|유형으로)?$/,'failures'],
  roleMenu:[/^팀장만(?:볼수있는|보이는|사용하는)?(?:것|거|항목|메뉴)?(?:만|을|를)?$/,'leaderOnly']
};
// Each "only" modifier must map to an actual server predicate, including
// requests where the period comes in a second turn.
function firstPart(kind:Kind,question:string){
  const q=kind==='externalSides'?question.replace(/\d+팀만/,''):question;
  const filters:Partial<Record<Kind,[RegExp,string][]>>={
    externalSides:[[/(?:보낸곳|나간곳|간곳)만/,'outgoing'],[/(?:온곳|받은곳)만/,'incoming']],
    roleMenu:[[/팀장만/,'leaderOnly']],
    internalMatch:[[/차이만/,'differences']],
    savedList:[[/마지막(?:조건)?만/,'latest']],
    workerDays:[[/중복(?:일자|날짜)?만/,'duplicates']],
    weekUsage:[[/(?:실패|오류)(?:유형|내역|요청)?만/,'failures']]
  };
  for(const [pattern,part] of filters[kind]||[]){
    if(pattern.test(q))return /만(?!들)/.test(q.replace(pattern,''))?null:part;
  }
  return /만(?!들)/.test(q)?null:undefined;
}
export const repeatCurrentMonth=(value:string)=>/^같은(?:양식|형식)으로이번달만다시만들어줘$/.test(practiceText(value));
export function inquiryRequest(value:string,last?:Inquiry,waiting?:Waiting):Request|undefined{
  const q=practiceText(value);
  if(!q||/메일|카톡|보내|발송|송금|승인|권한변경|등록|취소|삭제|화면열|직접입력|전체계정|모든계정/.test(q))return;
  const month=period(q);
  if(last?.kind==='savedMonth'&&month===monthFor(0)&&repeatCurrentMonth(value))
    return {kind:last.kind,previous:last.id,month};
  let kind:Kind|undefined;
  const reply=waiting&&month&&/^(?:지지난달|지난달|저번달|전월|이번달|이달|금월|(?:20\d\d년)?\d+월|20\d\d-\d\d)(?:로|로해줘|만|자료로)?$/.test(q);
  const follow=last&&{kind:last.kind,previous:last.id};
  const teams=q.match(/\d+팀/g)||[];
  const narrowed=/^(그중|이중|거기서|그결과|같은조건|같은양식|차이|불일치|실패|중복|겹치|팀장만|\d+팀만|마지막)/.test(q)||
    (last?.kind==='externalSides'&&/^(?:간곳|온곳|받은것|보낸곳|받은곳|나간곳|양쪽|양방향)/.test(q));
  if(last&&follow&&narrowed&&(!month||/^(그중|이중|거기서|그결과)/.test(q))){
    // Consume the entire refinement. A keyword alone never authorizes a previous
    // month, person or direction to be reused for an unrecognized request.
    const rest=q.replace(/^(?:그중에서|그중|이중|거기서|그결과중|그결과|같은조건으로|같은조건)/,'')
      .replace(/(?:보여주세요|보여줘|알려줘|남겨줘|조회해줘|확인해줘|나눠줘|정리해줘|모아줘|집계해줘|한번더|뽑아줘)$/,'');
    const incompatible={error:'앞서 선택한 범위와 다른 조건이 있습니다. 조회할 대상과 기간을 다시 확인해 주세요.'};
    const rule=refinements[last.kind];
    if(rule)return rule[0].test(rest)?{...follow,part:rule[1]}:incompatible;
    if(last.kind==='externalSides'){
      const change=rest.match(/^(?:(\d+팀)(?:만|이|의|은|에서|으로)?)?(양쪽|양방향|간곳|보낸곳|나간곳|보낸것|온곳|받은곳|받은것)?(?:만|으로|을|를|의)?(?:내역|금액|소계)?(?:만|을|를)?$/);
      if(!change||(!change[1]&&!change[2]))return incompatible;
      const [,team,side]=change;
      const part=!side?undefined:/양/.test(side)?'':/온|받은/.test(side)?'incoming':'outgoing';
      if(team&&last.activeTeam&&team!==last.activeTeam)
        return {error:'선택한 팀은 그대로 유지했습니다. 다른 팀은 새로 조회해 주세요.'};
      if(part===''&&last.activePart)
        return {error:'이전 표의 방향을 유지했습니다. 양쪽 모두 보려면 새로 조회해 주세요.'};
      return {...follow,...(team?{pick:team}:{}),...(part===undefined?{}:{part})};
    }
    return incompatible;
  }
  if(reply&&waiting)kind=waiting.kind;
  else if(/작업자|근로자|개인/.test(q)&&/공수/.test(q)&&/월별|중복|겹치/.test(q))kind='workerDays';
  else if(/외부지원/.test(q)&&/간곳|보낸곳|나간곳/.test(q)&&/온곳|받은곳/.test(q)&&/팀별|팀마다|방향별/.test(q))kind='externalSides';
  else if(/내부지원/.test(q)&&/공수/.test(q)&&/비교|대조|차이|상대팀/.test(q))kind='internalMatch';
  else if(/저장한|보관한|저장된/.test(q)&&/조건|분석|보고서/.test(q)&&month&&!/돌려|실행|재생성/.test(q))kind='savedList';
  else if(/같은양식|같은형식/.test(q)&&/보고서|이번달/.test(q)&&month===monthFor(0))kind='savedMonth';
  else if(/일주일|7일|칠일/.test(q)&&/gemini|제미나이|재미니|호출|사용량/.test(q)){
    const residue=q.replace(/gemini|제미나이|재미니|지난|최근|일주일|7일|칠일|동안|한국시간|본인|나의|저의|내|사용량|호출|토큰|사용료|요청|횟수|건수|실패|오류|유형|내역|통계|종류|분류|별로|보여주세요|보여줘|알려줘|확인해줘|조회해줘|모아줘|정리해줘|집계해줘|[·,]/g,'')
      .replace(/[수와과의만를을간별도]/g,'');
    if(residue||!/최근|지난7일/.test(q)||month||/팀|회사|계정|다른|직책|모든|전체|법인|사용자/.test(q)||
      q.replace(/최근|지난|일주일|칠일|7일|동안|간|본인|내|나의|저의|개인|만|의/g,'').search(/^(gemini|제미나이|재미니|호출|사용량)/)!==0)
      return {error:'한국 시간 기준 최근 7일간 본인의 Gemini 요청만 조회할 수 있습니다.'};
    kind='weekUsage';
  }else if(/팀장/.test(q)&&/매니저/.test(q)&&/메뉴/.test(q)&&/차이|비교|달라|다른|대조/.test(q))kind='roleMenu';
  if(!kind)return;
  if(prohibitedRevision(q))return {error:'조회할 대상과 조건을 다시 확인해 주세요.'};
  if(!reply&&kind!=='weekUsage'){
    const rest=q.replace(/(?:20\d\d년)?\d{1,2}월|20\d\d-\d\d|지지난달|지난달|전월|이번달|금월|이달/,'').replace(/^에/,'');
    const text=kind==='externalSides'?rest.replace(/\d+팀(?:만|의|은|이)?/,''):rest;
    if(!understood(kind,text))return {error:'요청하신 사람·날짜·금액 조건을 확인할 수 없습니다. 범위를 다시 지정하세요.'};
  }
  if(month==='invalid'||/제외|빼고|말고|제회|이외|부터|까지|아닌|미포함|주말|지난주|반기|분기|지난해|작년|다음달|사업자|특정현장|[가-힣a-z]\s*현장만|엑셀|pdf/.test(q)||
     teams.length>1||(teams.length&&kind!=='externalSides'))
    return {error:'해당 범위나 출력 조건은 이 조회에 적용할 수 없습니다. 먼저 한 달과 대상 기준을 확인해 주세요.'};
  if(/현장|사업장|소속회사|지점|사무소/.test(q)||(kind==='externalSides'&&/팀/.test(q.replace(/\d+팀|팀별|전체팀|팀마다|각팀/g,''))))
    return {error:'이 표는 현장별 조건을 적용할 수 없습니다. 현장 조건 없이 요청하거나 노무내역서에서 현장을 지정해 주세요.'};
  const pick=reply?waiting?.pick:teams[0];
  const part=reply?waiting?.part:firstPart(kind,q);
  if(part===null)return {error:'이 조회에 적용할 수 없는 한정 조건입니다. 범위를 하나씩 확인해 주세요.'};
  const scope={kind,...(pick?{pick}:{}),...(part?{part}:{})};
  if(!month&&!['weekUsage','roleMenu'].includes(kind))return {...scope,askMonth:true};
  return {...scope,month:month||monthFor(0)};
}
