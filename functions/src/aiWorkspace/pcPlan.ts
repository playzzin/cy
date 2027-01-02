import {geminiTextGenerationOptions} from '../geminiModelPolicy';
import {generatePlanJson} from './chatPlan';
import {reject} from './intakeFields';
import {criteria,Filter,shift} from './monthlySupport/ledger';

export type PCIntent='report'|'find'|'folder'|'copy'|'move'|'rename'|'open'|'send';
const invalid=(msg='PC 작업 한 가지와 대상 파일 또는 폴더를 확인해 주세요.'):never=>reject('invalid-argument',msg);
const kinds:PCIntent[]=['report','find','folder','copy','move','rename','open','send'];
const forbidden=/[\p{Cc}\p{Cf}<>@{}\\/:*?|]|https?|www\.|(?:\d[. ()-]*){9}|인증번호|비밀번호|계좌|주민번호|연락처|삭제|지워|덮어|실행파일|결재|승인\s*없이|자동\s*승인|스크립트|powershell|cmd\.exe|명령어|송금|실제\s*(전송|발송)/iu;

// The model classifies a redacted request. Paths, recipients, bytes, and executable
// arguments are never obtained from model output. Named inputs stay on this PC.
export async function planPC(value:unknown,months:string[],anchor:string,generate=generatePlanJson){
  if(typeof value!=='string'||value.length>240||!value.trim())return invalid();
  const text=value.trim().normalize('NFKC');
  if(forbidden.test(text)||/말고|안\s*해|하지\s*마|빼고|아니라|제외|금지|취소|없이/.test(text))
    return invalid('삭제·덮어쓰기·개인정보·복잡한 제외 조건을 사용할 수 없습니다. 필요한 작업만 다시 적어 주세요.');
  const slots:string[]=[];
  const q=text.replace(/["“‘'「『]([^"“”‘’'「」『』]+)["”’'」』]/gu,(_,s:string)=>' 대상'+slots.push(s.trim())+' ');
  if(slots.length>1||slots.some(s=>!s||s.length>42)||/["“”‘’'「」『』]/.test(q)||/\.(?:xlsx?|pdf|exe|lnk)\b/i.test(q))
    return invalid('파일 검색어나 폴더명 한 개를 따옴표로 묶어 주세요.');
  const simple=q.toLowerCase().replace(/\s/g,'');
  const mail=/메일|이멜|e-?mail/.test(simple),kakao=/카톡|카카오톡/.test(simple);
  const targets=[...(kakao?['kakao']:[]),...(mail?['email']:[])];
  const forms=[...(/엑셀|xlsx|excel/.test(simple)?['xlsx']:[]),...(/pdf|피디에프/.test(simple)?['pdf']:[])];
  const send=/보내|보낼|전송|발송|공유|전달(?!에|외부|의|\d+팀|[abc]현장)/.test(simple);
  const create=/지원|노무내역/.test(simple)&&/만들|저장(?!한|된|해둔|했던)|생성(?!한|된)|뽑|출력|작성|정리|내보내|만든/.test(simple);
  const find=/찾|검색|목록|조회/.test(simple);
  const verify=/대조|검증|원장과비교/.test(simple);
  if(verify&&!forms.includes('xlsx'))return invalid('Excel에서 대조할 엑셀 파일을 지정해 주세요.');
  const open=verify||/열어|열기|띄워|실행|미리보/.test(simple);
  const op=[...(/복사/.test(simple)?['copy']:[]),...(/옮|이동/.test(simple)?['move']:[]),
    ...(/이름.*(?:변경|바꿔)|개명/.test(simple)?['rename']:[])];
  if(op.length>1||(op.length&&(open||send||find||create))||send&&!targets.length||
     targets.length&&!send||/수신인|대표님|거래처|고객|단체|단톡|친구|팀장|방에|단톡방|다른사람|에게|한테/.test(simple.replace(/나에게|나한테/g,'')))
    return invalid('한 번에 한 파일 작업을 요청하세요. 발송은 카카오톡 나에게와 가상 이메일만 지원합니다.');
  const asksFolder=/폴더|디렉터리/.test(simple);
  const name=slots[0]||(find&&/외부지원/.test(simple)?'외부지원':'');
  if((asksFolder&&!name&&!open&&!find)||op.length&&!name||targets.length&&!create&&name)
    return invalid('폴더나 바꿀 이름은 따옴표로 표시하고 발송할 파일은 목록에서 선택하세요.');
  const expected=op[0]||(create?'report':find?'find':open?'open':send?'send':
    asksFolder&&/생성|만들|추가/.test(simple)?'folder':'');
  if(!expected||find&&(open||create)||send&&expected!=='report'&&expected!=='send'||create&&name&&!asksFolder||
    (expected==='open'&&name&&!asksFolder)||(!create&&send&&open))return invalid();
  let filter:Filter|undefined;
  if(create){
    if(!forms.length||!/외부지원/.test(simple)||/받[은는]|지원들어|들어온|내부지원|지원온|누계|부터|까지|분기|기간|주간|지난주|오늘|어제/.test(simple))
      return invalid('외부지원 나간 곳의 한 달을 선택하고 엑셀 또는 PDF를 지정해 주세요.');
    const date=Array.from(simple.matchAll(/(?:20\d\d[년.-])?\d{1,2}월|20\d\d-\d{2}|지지난달|지난달|저번달|전월|전달(?=에|외부|의|\d+팀|[abc]현장)|이번달|금월|이달/g),m=>m[0]);
    if(date.length!==1)return invalid('지난달, 이번 달 또는 연월 한 개를 지정하세요.');
    const n=date[0].match(/^(?:(20\d\d)[년.-])?(\d{1,2})월?$/);
    const possible=n?months.filter(m=>m.endsWith('-'+n[2].padStart(2,'0'))&&(!n[1]||m.startsWith(n[1]))):
      [shift(anchor,date[0]==='지지난달'?-2:/지난|저번|전월|전달/.test(date[0])?-1:0)];
    const teams=Array.from(simple.matchAll(/(\d+)팀/g),m=>m[1]);
    const sites=Array.from(simple.matchAll(/([abc])현장/g),m=>'s'+('abc'.indexOf(m[1])+1));
    if(possible.length!==1||teams.length>1||/팀/.test(simple)&&!teams.length&&!/전체팀/.test(simple)||
      /현장/.test(simple)&&!sites.length&&!/현장별|전체현장/.test(simple))
      return invalid('준비된 세 달 중 하나와 전체 또는 한 팀, A·B·C 현장을 지정해 주세요.');
    filter=criteria({month:possible[0],direction:'external',accounts:false,team:teams.length?'t'+teams[0]:'all',sites},months);
  }
  // Only task vocabulary goes to the classifier, even for an unquoted local name.
  const intentWords=q.match(/대상1|지난달|저번달|이번달|전월|외부지원|노무내역서|통합|저장(?:한|된)?|뽑|출력|작성|정리|내보내|만들|만든|생성|추가|전송|보내|보낼|발송|공유|전달|이메일|메일|e-?mail|카카오톡|카톡|나에게|어사이드|aside|브라우저|탐색기|열어|열기|미리보|띄워|실행|검증|대조|원장과비교|선택|pdf|피디에프|xlsx|엑셀|excel|erp|pc|파일|문서|폴더|디렉터리|찾|검색|조회|목록|복사|옮|이동|이름|변경|바꿔|개명/gi);
  if(!intentWords)return invalid();
  const build=(model:string)=>({
    systemInstruction:{parts:[{text:[
      '청연 ERP 로컬 실습 작업을 분류한다. 허용하지 않은 작업은 none. 결과는 kind 하나뿐이다.',
      '월별 외부지원 보고서를 만드는 요청은 저장·열기·전송이 함께 있어도 report. 기존 파일 검색 find, 새 폴더 folder, 복사 copy, 이동 move, 개명 rename, 열기 open, 별도 발송 send.',
      '입력은 요청의 핵심 어휘 순서다. Excel에서 원장 대조 또는 검증하는 단독 작업은 open. 대상1은 인용한 이름을 가린 표시다. 경로나 명령을 생성하지 않는다.'
    ].join('\n')}]},contents:[{role:'user',parts:[{text:intentWords.join(' ')}]}],
    generationConfig:{...geminiTextGenerationOptions(model,0),maxOutputTokens:1024,responseMimeType:'application/json',
      responseJsonSchema:{type:'object',properties:{kind:{type:'string',enum:[...kinds,'none']}},required:['kind']}}
  });
  const {model,proposal}=await generate(build);
  if(!proposal||typeof proposal!=='object'||Object.keys(proposal).length!==1||
      (proposal as {kind?:string}).kind!==expected)return invalid('요청과 Gemini의 분류가 다릅니다. 업무 한 가지를 예시처럼 요청해 주세요.');
  const viewer=open?(verify?'verify':/어사이드|aside/.test(simple)?'aside':/브라우저|미리보/.test(simple)?'browser':
    asksFolder&&(!forms.length||/폴더를열|폴더열기/.test(simple))?'explorer':'office'):'';
  return {model,kind:expected as PCIntent,name,forms,targets,viewer,...(filter?{filter}:{})};
}
