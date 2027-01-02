import {practiceExamples} from './practiceExamples';
import {practiceText} from './practiceText';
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
const variations=[(s:string)=>s,variant,(s:string)=>s.replace(/줘$/,' 주세요.'),(s:string)=>s.replace(/줘$/,' 줄래?')];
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
test('출역표에서 수정할 조건과 부정 표현을 유지한다',()=>{
  expect(practiceText('부탁해요. 저번 달에 안산현장만 제외해 주세요.')).toBe('지난달에안산현장만제외해줘');
  expect(workbookCommand('이 출역표에서 오류 없는 행만 일보 초안으로 만들어 주세요')).toEqual({stage:'draft',only:'valid'});
});
