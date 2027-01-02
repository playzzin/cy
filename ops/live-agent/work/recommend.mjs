import {work} from './catalog.mjs';
import {examples} from './engine.mjs';
import {practiceText,prohibitedRevision} from './practiceText.ts';

// The gateway only sees strings constructed from this public dictionary and task labels.
// A suggested task is an editable example, never an instruction to fetch a collection.
const terms=('외부지원 내부지원 노무 간곳 온곳 사용량 실패 메뉴 직책 팀장 매니저 권한 조건 저장한 양식 보고서 중복 누락 작업자 '+
  '현장 회사 거래처 신규 명함 서류 통장 증빙 동명이인 부족 요청 인원 배정 모집 휴무 마감 협력팀 출역 경비 미승인 전표 '+
  '후청구 숙소 차량 청구 이중 리스비 법인카드 영수증 대납 정산 변경 메모 급여 공수 프리랜서 신고 예외 가불 과태료 건설사 '+
  '공제 위임장 위임 계좌 신청 승인센터 로그인 연결 미결 반려 승인 인수인계 할일 주간 사건 해촉 증명서 직인 복지 자산 '+
  '미반납 수량 재고 출고 입고 견적 공급자 기성 매출 미청구 세금계산서 계산서 거래명세표 도면 발행본 검토 수정요청 사진 '+
  '공정 홈페이지 회사소개 시공실적 공개 실적 답변 기한 도장 변경사유 동기화 업로드 장애 설계 예외 차이 차액 비교 대조 '+
  '열 연결 엑셀 가져오기 집계 미지급 취소 증감 분석 분류 통계 지급 지급액 단가').split(' ');
const nouns=s=>[...new Set(terms.filter(k=>k.length>=2&&s.includes(k)))];
const disallowed=q=>prohibitedRevision(q)||/송금|삭제해|전송해|승인해|공개해|저장해|발송해|비번|주민번호|비밀번호|보내줘|중단|하지마/.test(q);
export function supportChoices(text){
  const q=practiceText(text);
  if(disallowed(q)||/내부|외부/.test(q)||!/지원|노무/.test(q)||!/간곳|온곳/.test(q))return;
  return ['S041','S043'].map(id=>examples.get(id));
}
export function suggestionFor(text) {
  const q=practiceText(text);
  if (disallowed(q)||supportChoices(text)) return;
  const words=nouns(q);
  if (words.length<2) return;
  const options=[...examples.values()].map(x=>{
    const tokens=nouns(practiceText(x.ask+work[x.id].label));
    return {id:x.id,label:work[x.id].label,score:tokens.filter(t=>words.includes(t)).length};
  }).filter(x=>x.score).sort((a,b)=>b.score-a.score).slice(0,8);
  if (!(options[0]?.score>=2)) return;
  const allowed=options.map(x=>x.id);
  const body={
    systemInstruction:{parts:[{text:'청연 ERP 업무 분류. 주어진 업무 단어들에 가장 적합한 후보 한 개의 id를 고른다. 모호하거나 후보에 없으면 none. 실행하지 않는다.'}]},
    contents:[{role:'user',parts:[{text:JSON.stringify({words,options:options.map(({id,label})=>({id,label}))})}]}],
    generationConfig:{responseMimeType:'application/json',maxOutputTokens:1500,
      responseJsonSchema:{type:'object',properties:{id:{type:'string',enum:[...allowed,'none']}},required:['id']}},
  };
  return {body,resolve:result=>result&&Object.keys(result).length===1&&allowed.includes(result.id)?examples.get(result.id):null};
}
