import {generatePlanJson} from '../chatPlan';
import {geminiTextGenerationOptions} from '../../geminiModelPolicy';
import {monthAt,shift} from '../monthlySupport/ledger';
import {library,person,Definition} from './catalog';
import {defaultMonth,periods,invalid} from './table';

export function recognize(value:unknown,now:number){
  if(typeof value!=='string'||!value.trim()||value.length>180)return invalid('메뉴와 요청을 한 줄로 적어 주세요.');
  const q=value.normalize('NFKC').toLowerCase().replace(/[\s·]/g,'');
  if(/[<>@:/\\]|(?:\d[.()-]*){9}|계좌|주민|주소|전화|비밀번호|저장|전송|발송|삭제|수정|날인|제외|공유|취소|말고|하지마|인가|일괄|전체기간|분기|연간|개월|부터|까지|지난주|이번주|오늘|어제|\d일|지난해|작년|내년/.test(q))
    return invalid('개인정보를 제외하고 한 달의 조회 또는 파일 작성만 요청하세요.');
  const convert=/견적.*거래명세(표|서)/.test(q);
  let choices=library.filter(d=>new RegExp(d.alias).test(q));
  if(choices.some(d=>d.key==='detail'))choices=choices.filter(d=>d.key!=='estimate');
  if(convert)choices=choices.filter(d=>d.key!=='transaction');
  if(choices.length!==1)return invalid('대상 메뉴를 한 가지로 좁혀 주세요. 아래에서 원본 메뉴를 선택할 수도 있습니다.');
  const def=choices[0];
  if(convert&&def.key!=='detail'&&def.key!=='estimate')return invalid();
  const periodsList=periods(def.key,now);
  const terms=q.match(/(?:20\d\d[년.-])?\d{1,2}월|20\d\d-\d{2}|지지난달|지난달|저번달|전월|이번달|금월|이달/g)||[];
  if(terms.length>1||terms.length&&!periodsList.length||(!terms.length&&/월별|20\d\d/.test(q)))return invalid('이 보고서에 적용할 한 달만 선택하세요.');
  let month=defaultMonth(def.key,now);
  if(terms.length){
    const term=terms[0],numeric=term.match(/^(?:(20\d\d)[년.-])?(\d{1,2})월?$/);
    if(numeric){
      const matches=periodsList.filter(m=>m.endsWith('-'+numeric[2].padStart(2,'0'))&&(!numeric[1]||numeric[1]===m.slice(0,4)));
      if(matches.length!==1)return invalid('지원하는 월을 선택하세요.');
      month=matches[0];
    }else month=shift(monthAt(now),term==='지지난달'?-2:/지난|저번|전월/.test(term)?-1:0);
    if(!periodsList.includes(month))return invalid('해당 월의 가상 자료가 없습니다.');
  }
  const teams=q.match(/\d+팀/g)||[],sites=q.match(/[a-c]현장/g)||[];
  if(teams.length>1||sites.length>1||(/팀/.test(q.replace(/팀별|전체팀/gu,''))&&!teams.length)||
    (/현장/.test(q.replace(/현장별|전체현장|현장일정/g,''))&&!sites.length))
    return invalid('팀·현장이 불분명합니다. 결과 화면에서 직접 선택하세요.');
  const scope={month,team:teams[0]||'',site:sites[0]?.toUpperCase()||''};
  const pdf=/pdf|피디에프|인쇄/.test(q),xlsx=/엑셀|xlsx|excel/.test(q);
  if(person(def.key)&&xlsx)return invalid('증명서는 대상을 직접 선택하고 PDF로만 확인할 수 있습니다.');
  const mode=convert?'convert':person(def.key)||pdf&& !xlsx?'pdf':pdf&&xlsx?'both':xlsx?'xlsx':'read';
  if(convert&&(pdf||xlsx))return invalid('거래명세표 초안을 확인한 뒤 목록에서 파일을 만드세요.');
  // Only keep known menu and output words. Extracted scope is resolved locally.
  const termsForModel=q.match(/거래명세표|거래명세서|견적서|피디에프|pdf|인쇄|엑셀|xlsx|excel|초안|전환|목록|조회|보여|정리|보고서|확인|작성|발급|만들|파일/g);
  return {def,scope,mode,words:termsForModel?.join(' ')||'조회'};
}

// The model sees workflow vocabulary only, never a subject, company, amount or document.
export async function confirmIntent(def:Definition,mode:string,words:string,generate=generatePlanJson){
  // '출력' in these ERP menu titles means attendance, not a request to print.
  const title=def.title.replace('별 출력','별 출근 인원과 공수');
  const {proposal,model}=await generate(model=>({
    systemInstruction:{parts:[{text:'ERP 메뉴의 처리 방식을 한 가지 고르세요. 다음 규칙을 위에서부터 순서대로 적용하세요. 1. 재직·해촉증명서는 pdf. 2. 견적서에서 거래명세표 작성은 convert. 3. 엑셀과 PDF를 함께 요청하면 both. 4. 엑셀·excel·xlsx 중 하나라도 있으면 xlsx. 엑셀 정리도 xlsx입니다. 5. PDF·피디에프·인쇄는 pdf. 6. 형식 지정이 없는 목록·조회·정리는 read. 그 밖에는 none.'}]},
    contents:[{role:'user',parts:[{text:JSON.stringify({메뉴:title,요청:words})}]}],
    generationConfig:{...geminiTextGenerationOptions(model,0),maxOutputTokens:1024,responseMimeType:'application/json',
      responseJsonSchema:{type:'object',properties:{mode:{type:'string',enum:['read','xlsx','pdf','both','convert','none']}},required:['mode']}}
  }));
  if(!proposal||Object.keys(proposal).length!==1||(proposal as any).mode!==mode)
    return invalid('요청과 처리 방식이 다릅니다. 아래에서 메뉴를 선택하세요.');
  return model;
}
