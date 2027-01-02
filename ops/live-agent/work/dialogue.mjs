import {workflows,stepLabel} from './planner.mjs';
import {monthRange} from '../reports.mjs';
import {prohibitedRevision} from './practiceText.ts';

export const examplesForFlow={
  pay:'급여 마감 전에 출역일보와 가불, 과태료를 함께 점검해줘',
  cost:'팀 정산과 숙소비 차량비 경비 전표를 대조해줘',
  site:'현장별 매출과 인건비 경비를 비교해줘',
  trade:'견적서 거래명세서 기성 청구를 연결해줘',
  stock:'자재 입출고와 미반납을 함께 확인해줘',
  people:'작업자 서류와 계정 연결을 점검해줘',
  brief:'오늘의 업무 브리핑 보여줘'
};
export const noExecution=q=>prohibitedRevision(q)||/송금|삭제|수정해|승인해|저장해|전송|공개해|지급해|반영해|등록해|발송|보내줘|비번|주민번호|제외|실행해/.test(q);
const formats=[
  ['executive',/^(?:(?:이걸|그걸|이표를|이결과를|이대로|그대로))?(?:사장님|대표님|대표이사|대표)(?:께|한테|에게)?(?:드릴|보여줄|제출할|보고할|제출용|보고용|용)?/],
  ['team',/^(?:이걸|그걸|이표를|이결과를|이대로|그대로)?(?:[가-힣]{1,3})?팀장님?(?:께|한테|에게)?(?:보여줄|보고용|용|드릴|제출용)?/],
  ['site',/^(?:이걸|그걸|이표를|이결과를|이대로|그대로)?현장(?:별)?보고용/],
];
export function documentRequest(q){
  if(!q||noExecution(q))return;
  for(const [audience,prefix] of formats){
    if(!prefix.test(q))continue;
    const rest=q.replace(prefix,'');
    if(/^(?:요약|요약본|자료|보고서|엑셀|세부내역|상세내역|상세|pdf|결산서|문서|과|와|랑|및|하고|도|으로|로|다시|을|를|형식|만들어줘|뽑아줘|정리해줘|바꿔줘|생성해줘|보여줘|같이|함께|둘다|두개다|두가지다|줘|주세요|만|,|·)+$/.test(rest)){
      return {audience,format:/pdf/.test(rest)&&!/엑셀/.test(rest)?'pdf':/엑셀/.test(rest)&&!/pdf/.test(rest)?'xlsx':'both'};
    }
  }
  if(/^(?:기본|원래)(?:양식|서식)(?:으로|로)?(?:돌아가|바꿔줘|다시해줘)?$/.test(q))return {audience:'standard',format:''};
}
const patterns={
  brief:/^(?:오늘의?업무브리핑|오늘내가해야할업무|아침브리핑|오늘할일과주의사항|오늘업무와어제현장문제|오늘의?중요업무)(?:을|를|정리하고|어제문제가발생한현장들|분석해서|정리해줘|보여줘|알려줘|해줘)*$/,
  pay:/^(?:(?:급여|월급)(?:관리|대장)?마감(?:전에)?|(?:출역)?일보와?급여(?:대장)?(?:와|랑|하고)?가불|급여와?가불)(?:출역일보|일보|급여|가불|과태료|공수|중복|누락|차이|오류|대조|문제|마감|확인|검토|비교|점검|정리|분석|함께|전부|내역|전|과|와|랑|하고|도|을|를|해줘|보여줘|알려줘)*$/,
  cost:/^(?:팀별?정산|월정산)(?:과|와|월|경비|숙소비?|차량비?|이중청구|청구|전표|사무실|대조|마감|검토|비교|점검|분석|확인|모두|함께|하고|을|를|해줘|보여줘)+$/,
  site:/^(?:전체)?현장별(?:매출|매출액|근로비|노무비|인건비|경비|손익|수익률|남는금액|기성|비용|일보|비교|대조|검토|분석|요약|정리|계산|과|와|랑|하고|에서|을|를|빼고|해줘|보여줘|알려줘)+$/,
  trade:/^(?:현장별)?견적서?(?:거래명세서|거래명세표|청구서?|기성|매출|통합|대조|연결|마감|묶음|누락|검토|정리|확인|분석|점검|한번에|같이|과|와|랑|하고|을|를|해줘|보여줘)+$/,
  stock:/^(?:현장별)?자재(?:자재|입출고|입고|출고|재고|반납|미반납|수량|지연|기한|현황|마감|비교|대조|확인|분석|점검|관리|정리|함께|미회수|과|와|랑|하고|을|를|해줘|보여줘|알려줘)+$/,
  people:/^(?:전체)?작업자(?:정보|계약서|근로계약서|필수|서류|제출|계정|연결|누락|가입|등록|점검|비교|검토|과|와|랑|하고|을|를|해줘|보여줘|확인해줘)+$/,
};
export function dialogue(q,prev,base,day,range,short,format){
  if(!q||noExecution(q))return;
  const wantsDoc=/(?:요약)?보고서(?:도|를|로)?(?:만들어줘|작성해줘|뽑아줘|줘)?$/;
  let stripped=short.replace(/[·,]/g,'').replace(wantsDoc,'');
  const output=format||(wantsDoc.test(short)?'both':'');
  const follow=overrides=>({...prev,follow:true,format:output,tabular:undefined,...overrides});
  if(prev?.flow){
    if(/^(?:전체결과|전체점검|전체요약|종합표|처음목록|전체보기|전체목록|원래목록)(?:으로|로|다시|돌아가|보여줘)*$/.test(stripped))return follow({focus:'',issues:false});
    if(/^(?:문제|오류|누락|이상|확인필요|확인할|점검할|검토할)(?:알려줘|가있는|항목|있는|인|것|건|만|따로|모아줘|보여줘|정리해줘|골라줘)+$/.test(stripped))return follow({issues:true});
    const selected=stripped.replace(/(?:항목|만|을|를|의|표|로|상세|내역|다시|열어줘|보여줘|알려줘|확인해줘|분석해줘)+$/,'');
    const index=/^(첫|두|세|네|다섯|여섯|일곱|여덟|\d+)번째$/.exec(selected);
    const items=prev.order||workflows[prev.flow].items;
    const focus=index?items[({첫:1,두:2,세:3,네:4,다섯:5,여섯:6,일곱:7,여덟:8}[index[1]]||Number(index[1]))-1]:
      items.find(k=>stepLabel(k).replace(/\s|·/g,'')===selected);
    if(focus&&!range)return follow({focus});
    if(range&&prev.flow==='brief')return;
    if(range&&/^(?:도|은|는|으로|로|다시|같은조건으로|보여줘|비교해줘|조회해줘)*$/.test(stripped)&&range.from!==range.to)return follow(range);
  }
  if(prev?.portfolio&&/^(?:거기서|여기서|그중)?(?:인건비|급여)(?:랑|하고|과|와)경비(?:를|도)?(?:빼봐|빼줘|반영해서보여줘|차감해줘)$/.test(q))
    return follow({mode:'summary',explainCost:true});
  if(prev?.portfolio&&/^(?:그중|여기서|거기서)?(?:낮은|하위|수익률이낮은|수익률하위)?\d{1,2}개팀만(?:전월|전달|지난달)(?:과|이랑|하고|대비)비교해줘$/.test(q)){
    const n=Number(q.match(/\d+/)[0]);
    if(n&&prev.rank)return follow({rank:{...prev.rank,n},compare:true});
  }
  if(range&&range.from===range.to)return;
  // A complete request may specify the review subset and files in one turn.
  // Match only an explicit trailing filter, never drop a date, team or negation.
  const onlyIssues=/(?:하고|해서|한뒤|한후|중에서|중)?(?:문제|이상|확인필요|검토후보|확인할|점검할|검토할)(?:가있는|있는)?(?:항목|것|건)?만(?:알려줘|모아서|모아줘|정리해줘|보여줘|골라줘)?$/;
  const issues=onlyIssues.test(stripped);
  if(issues)stripped=stripped.replace(onlyIssues,'');
  if(/^(?:급여|월급)(?:를|을)?(?:분석|검토|점검)(?:해줘|해주세요|해봐|해줄래)?$/.test(stripped))stripped='급여마감';
  for(const [key,regexp] of Object.entries(patterns)){
    if(!regexp.test(stripped))continue;
    if(key==='site'&&!/손익|수익률|매출.*(?:인건비|노무비|경비)/.test(stripped))continue;
    if(key==='trade'&&!/청구|기성/.test(stripped)||key==='cost'&&!/마감|숙소|차량/.test(stripped)||
      key==='stock'&&!/입출고|마감|입고.*출고/.test(stripped)||key==='people'&&!/계정|계약서/.test(stripped))continue;
    if(key==='brief'&&range)continue;
    return {flow:key,documentsOnly:key==='people'&&!/계정/.test(stripped),id:workflows[key].items[0],day,...(key==='brief'?monthRange(day.slice(0,7)):range||monthRange(base.from.slice(0,7))),
      format:output,follow:false,...(issues?{issues:true}:{})};
  }
}
