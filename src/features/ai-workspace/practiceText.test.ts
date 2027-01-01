import {practiceExamples} from './practiceExamples';
import {practiceText} from './practiceText';
import {benchRequest} from './benchRequest';
import {workbookCommand} from './dailyWorkbook';
import {inquiryRequest,Inquiry} from './inquiry';
import {conversationTask} from './agentPlan';
const inquiries:Record<string,Inquiry['kind']>={S010:'workerDays',S041:'externalSides',S043:'internalMatch',S001:'savedList',S003:'savedMonth',S093:'weekUsage',S089:'roleMenu'};
const sheets:Record<string,string>={S081:'template',S082:'mapping',S084:'errors',S011:'draft'};
const variant=(s:string)=>'부탁해요. '+s.replace(/지난달/g,'저번 달').replace(/전달에/g,'지난달에').replace(/해줘/g,'해 주세요').replace(/보여줘/g,'보여 주세요');
test('9개 분야 80개 최초 요청과 후속 질문은 서로 다른 ID를 가진다',()=>{
  expect(practiceExamples).toHaveLength(80);
  expect(new Set(practiceExamples.map(x=>x.id)).size).toBe(80);
});
const variations=[(s:string)=>s,variant,(s:string)=>s.replace(/줘$/,' 주세요.')];
test.each(practiceExamples.filter(x=>inquiries[x.id]))('$id preserves its inquiry with polite phrasing',({id,ask,next})=>{
  const kind=inquiries[id],prior:Inquiry={id:'abc',month:'',kind,sheet:{rows:[],title:'',note:'',columns:[]}};
  for(const transform of variations){
    expect(conversationTask(transform(ask))).toBe('inquiry');
    expect(inquiryRequest(transform(ask))).toEqual(expect.objectContaining({kind}));
    expect(inquiryRequest(transform(next),prior)).toEqual(expect.objectContaining({previous:'abc',kind}));
  }
});
test.each(practiceExamples.filter(x=>sheets[x.id]))('$id preserves workbook stage with polite phrasing',({id,ask,next})=>{
  for(const transform of variations){
    expect(conversationTask(transform(ask))).toBe('workbook');
    expect(workbookCommand(transform(ask))?.stage).toBe(sheets[id]);
    expect(workbookCommand(transform(next),true)?.stage).toBe(sheets[id]);
    expect(workbookCommand(transform(next),true)?.only).toBeTruthy();
  }
});
test.each(practiceExamples.filter(x=>!sheets[x.id]&&!inquiries[x.id]))('$id preserves review with polite phrasing',({id,ask,next})=>{
  for(const transform of variations){
    expect(conversationTask(transform(ask))).toBe('bench');
    expect(benchRequest(transform(ask))).toEqual({job:id});
    expect(benchRequest(transform(next),{id:'abc',job:id})).toEqual({job:id,previous:'abc',refine:true});
  }
});
test('정중한 요청도 부정과 대상을 유지하고 기존 승인을 재사용하지 않는다',()=>{
  expect(practiceText('부탁해요. 저번 달에 안산현장만 제외해 주세요.')).toBe('지난달에안산현장만제외해줘');
  const last={id:'kept',job:'S027'};
  for(const q of ['두 번째 후보는 제외해 주세요','선택한 회사에 체크한 현장만 반영하지 말아 주세요','다른 팀에 반영해 주세요','기존 승인으로 저장해 주세요'])
    expect(benchRequest(q,last)).toEqual({job:'hold'});
  expect(conversationTask('지난달 2팀 빼고 팀별 공수 보여줘')).not.toBe('inquiry');
});
test('사람, 지역, 반대 조건이나 중단을 요구하면 전체 조회로 대체하지 않는다',()=>{
  for(const q of [
    '이번 달 급여에서 김민수의 공수 차이만 보여 주세요','이번 달 급여에서 공수 차이가 없는 사람만 보여줘',
    '이번 달 급여와 정예지 공수 차이를 보여 주세요','내일 현장별 부족 인원을 대구 현장만 계산해 주세요',
    '내일 현장별 부족 인원을 제주도 현장만 계산해 주세요','내일 서해5공구 현장별 부족 인원을 보여줘',
    '회사소개에서 최근 바뀐 자료를 보여주지 마세요','선택한 메모에서 내 할 일을 오후에 만들어 주세요',
    '전체 인수인계할 미결 목록을 삭제하지 말아 주세요'
  ])expect(benchRequest(q)).toEqual({job:'hold'});
});
