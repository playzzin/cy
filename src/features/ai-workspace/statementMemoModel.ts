import {createTeamMemoWriter,DAILY_ADVANCE_STATEMENT_MEMO_LIMIT,StatementTeamMemo} from '../../services/dailyAdvanceStatementMemoService';
import {callAgent,Feature} from './AgentAccess';
import {isLab} from './operations';

export type Desk={months:string[];teams:{id:string;name:string}[]};
export type Target={month:string;teamKey:string};
export type Base=Target&{scope:string;value:StatementTeamMemo;history:{id:string;at:number;length:number}[]};
export type Conflict={kind:'conflict';latest:Base};
export type Review=Target&{kind:'review';memo:string;id:string;expires:number};
export type Receipt={kind:'receipt';id:string;latest:Base;at:number;size:number;verified:boolean;restored:boolean;wasRestored:boolean;reused?:boolean};
export type Tips={code:string;label:string;text:string}[];
export const limit=DAILY_ADVANCE_STATEMENT_MEMO_LIMIT;
export const allowStatementMemo=(features:Feature[])=>isLab&&features.includes('statementMemo')&&features.includes('memo')&&
  features.includes('read')&&features.includes('save');
export const api=<T,>(action:string,data:object={})=>callAgent<T>({...data,action},'aiAgentStatementMemo');
// Never use the workbook's default database as a fallback, including on timeout.
export function saveApproved(p:Review,expected:StatementTeamMemo){
  const service=createTeamMemoWriter((month,teamKey,memo,original)=>api<Receipt|Conflict>('confirm',{
    id:p.id,confirmed:true,month,teamKey,memo,expected:original,
  }));
  return service.saveTeamMemo(p.month,p.teamKey,p.memo,expected);
}
export const plain=(v:StatementTeamMemo)=>v.status==='present'?v.memo:'';
export const formatMonth=(s:string)=>s.slice(0,4)+'년 '+Number(s.slice(5))+'월';
export const formatTime=(n:number)=>new Date(n).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
export function memoIntent(command:string){
  const text=command.replace(/\s/g,'');
  const append=/추가|덧붙|이어/.test(text)||(/대납출력부/.test(text)&&!/수정|편집|변경/.test(text));
  return /청구메모|대납출력부.*메모/.test(text)&&append;
}
const quote=/["“‘'「]([^"”’'」]+)["”’'」]/g;
export function parseMemo(command:string,desk:Desk,now=new Date()){
  if(!command.trim())return {month:desk.months[1],teamKey:desk.teams[0].id,addition:'',warning:''};
  const quotes=Array.from(command.matchAll(quote));
  const scope=command.replace(quote,' ').trim();
  const empty={month:'',teamKey:'',addition:''};
  if(/팀\s*정산|개인\s*메모|작업자|삭제|지우|수정|대체|덮어|발송|보내|취소/.test(scope))
    return {...empty,warning:'팀 청구메모에 문구를 추가할 수 있습니다. 작업자 메모와 팀 정산 메모는 변경하지 않습니다.'};
  const unquoted=scope.match(/(?:청구\s*메모|메모)에\s+(.+?)\s*(?:추가|덧붙여|이어\s*써)(?:해)?(?:\s*줘|\s*주세요)?[.!]?$/);
  const addition=quotes.length===1?quotes[0][1].trim():quotes.length===0&&unquoted&&!/^이\s*(내용|문구)/.test(unquoted[1])?unquoted[1].trim():'';
  const prefix=unquoted&&addition?scope.slice(0,unquoted.index):scope;
  const months=Array.from(prefix.matchAll(/(?:(\d{4})\s*(?:년|[-./])\s*)?(\d{1,2})\s*월|(\d{4})[-./](\d{1,2})(?!\d)|지난\s*달|전달|이번\s*달|이달/g));
  let month='';
  if(months.length===1){
    const [raw,y,m,year,num]=months[0];
    if(m||num)month=desk.months.find(s=>(!(y||year)||s.startsWith(y||year))&&Number(s.slice(5))===Number(m||num))||'';
    else {
      const kst=new Date(now.getTime()+9*3600000);
      kst.setUTCDate(1);
      if(/지난|전달/.test(raw))kst.setUTCMonth(kst.getUTCMonth()-1);
      const value=kst.toISOString().slice(0,7);
      if(desk.months.includes(value))month=value;
    }
  }
  const names=Array.from(prefix.matchAll(/(\d+)\s*팀/g)).map(v=>v[1]);
  const named=desk.teams.filter(t=>prefix.includes(t.name.split(' ')[1]));
  const numbered=names.length===1?desk.teams.find(t=>t.name.endsWith(' '+names[0]+'팀')):undefined;
  const teamKey=names.length>1||named.length>1||(names.length&&named.length&&numbered!==named[0])?''
    :(names.length?numbered:named[0])?.id||'';
  return {month,teamKey,addition,warning:!month||!teamKey?'월과 팀을 직접 선택해 주세요.':
    !addition?'추가할 문구를 아래에 입력해 주세요.':''};
}
export function combine(v:StatementTeamMemo,addition:string){
  const original=plain(v);
  const extra=addition.replace(/\r\n?/g,'\n').trim();
  const newline=!!original&&!!extra&&!/[\r\n]$/.test(original);
  const memo=original+(newline?'\n':'')+extra;
  const normalize=(s:string)=>s.split(/\r?\n/).map(l=>l.trim()).join('\n');
  const issue=v.status==='invalid'?'기존 문서 형식을 확인하세요.':!extra?'추가할 문구를 입력하세요.':
    Array.from(extra).some(c=>!['\t','\n'].includes(c)&&(c.charCodeAt(0)<32||c.charCodeAt(0)===127))?'문구에 사용할 수 없는 제어 문자가 있습니다.':
    memo.length>limit?'줄바꿈을 포함해 '+(memo.length-limit).toLocaleString('ko-KR')+'자를 줄여 주세요.':
    ('\n'+normalize(original)+'\n').includes('\n'+normalize(extra)+'\n')?'이미 같은 문구가 있습니다. 중복으로 추가하지 않습니다.':'';
  return {original,extra,memo,issue,newline};
}
