import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {DailyRoutine} from './DailyRoutine';
import {allowedRoutine,first,routineIntent} from './routineModel';

jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
const api=jest.mocked(callAgent);
const ts=Date.parse('2026-12-31T08:00:00+09:00');
const summary={checked:2,received:1,count:1,excluded:{off:1,duplicate:0,uncertain:0},
  missing:[{team:'가상팀',id:'a',sites:[{id:'s',name:'가상 현장'}]}]};
const report={id:'r1',date:'2026-12-30',team:'전체 팀',teamId:'all',draft:true,at:ts,summary,
  messages:[{id:'m1',team:'가상팀',teamId:'a',text:'제출 확인 요청'}]};
const c={...first,trigger:'weekday',time:'08:00'};
const plan={id:'p',version:'v1',c,active:true,next:ts+86400000};
const desk={teams:[{id:'a',name:'가상팀'}],enabled:true,company:'연습 회사',plans:[plan],results:[report]};
const btn=(name:string|RegExp)=>screen.getByRole('button',{name});
const click=(name:string|RegExp)=>fireEvent.click(btn(name));
const calls=(action:string)=>api.mock.calls.map(c=>c[0] as any).filter(i=>i.action===action);
async function open(){
  render(<DailyRoutine close={jest.fn()}/>);
  await screen.findByRole('heading',{name:'어떻게 확인할까요?'});
}
beforeEach(()=>{
  api.mockReset().mockImplementation(async(input:any,name)=>{
    expect(name).toBe('aiAgentRoutines');
    switch(input.action){
      case 'list':return desk;
      case 'preview':return {id:'proof',c:input.conditions,due:ts,target:report.date,expires:ts+60000,example:report};
      case 'confirm':return {resultId:'r1',reused:false};
      case 'parse':return input.question==='모호함'?{question:'팀을 확인해 주세요.'}:{value:c};
      case 'compare':return {changed:true,at:ts,current:report,prior:{date:'2026-12-23',summary:null,reason:'배정표 미확인'}};
      case 'rewrite':return {text:'제출해 주셨는지 확인 부탁드립니다.'};
      case 'remove':case 'pause':return {ok:true};
      case 'evaluate':return {version:1,passed:126,total:126,score:100,median:0.1,p95:0.2,rows:[]};
      default:throw Error('unknown action');
    }
  });
});
test('반복 점검과 단건 의도를 분리하고 결합 권한을 확인한다',()=>{
  expect(routineIntent('매일 8시 전체 팀 미제출 일보 점검')).toBe(true);
  expect(routineIntent('어제 미제출 일보 조회')).toBe(false);
  expect(allowedRoutine(['dailyRoutine','read','save','schedule'])).toBe(false);
  expect(allowedRoutine(['read','save','schedule','notice','dailyRoutine'])).toBe(true);
});
test('미리보기만 실행하고 조건 변경 때 확인 카드를 폐기한다',async()=>{
  await open();click('점검 결과 미리보기');
  await screen.findByText('확인하고 작업함에 저장');
  expect(calls('confirm')).toHaveLength(0);
  expect(calls('preview')[0].conditions).toEqual(first);
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'a'}});
  expect(screen.queryByText('확인하고 작업함에 저장')).not.toBeInTheDocument();
  click('평일');click('예약 내용 미리보기');
  await screen.findByText('이 조건으로 예약 저장');
  expect(calls('preview')[1].conditions).toEqual({...c,teamId:'a'});
  click('월말');
  expect(screen.queryByText('이 조건으로 예약 저장')).not.toBeInTheDocument();
});
test('미해결 요청은 실행하지 않으며 분석 결과로도 자동 예약하지 않는다',async()=>{
  await open();
  fireEvent.change(screen.getByLabelText('반복 업무 요청'),{target:{value:'모호함'}});
  click('조건 채우기');await screen.findByText('팀을 확인해 주세요.');
  expect(btn('점검 결과 미리보기')).toBeDisabled();
  click('요청 지우고 직접 설정');click('예시 요청 불러오기');click('조건 채우기');
  await screen.findByText('예약 내용 미리보기');
  expect(screen.getByLabelText('실행 시각')).toHaveValue('08:00');
  expect(calls('preview')).toHaveLength(0);expect(calls('confirm')).toHaveLength(0);
});
test('확인 ID만 제출하고 계정 작업함에서 이전 주 누락과 원장 변경을 구분한다',async()=>{
  await open();click('점검 결과 미리보기');await screen.findByText('확인하고 작업함에 저장');
  click('확인하고 작업함에 저장');
  await screen.findByText('지난주 같은 요일과 비교');
  expect(calls('confirm')).toEqual([{action:'confirm',id:'proof',confirmed:true}]);
  click('Gemini로 다듬기');
  await screen.findByDisplayValue('제출해 주셨는지 확인 부탁드립니다.');
  expect(calls('rewrite')[0]).toEqual({action:'rewrite',id:'r1',draftId:'m1'});
  click('원래 문구');click('지난주 같은 요일과 비교');
  await screen.findByText(/두 날짜 모두/);
  expect(btn('문구 복사')).toBeDisabled();
  expect(btn('Gemini로 다듬기')).toBeDisabled();
});
test('예약만 중지 또는 삭제하며 삭제는 두 번 확인한다',async()=>{
  await open();click('내 작업함');
  await waitFor(()=>expect(btn('예약 중지')).toBeEnabled());
  click('예약 중지');await screen.findByText('예약을 중지했습니다.');
  expect(calls('pause')[0]).toEqual({action:'pause',id:'p',version:'v1'});
  click('예약 삭제');click('취소');expect(calls('remove')).toHaveLength(0);
  click('예약 삭제');click('예약 삭제 확인');
  await screen.findByText(/예약만 삭제했습니다/);
  expect(calls('remove')[0]).toEqual({action:'remove',id:'p',version:'v1',confirmed:true});
  expect(btn(/2026-12-30/)).toBeVisible();
});
test('작업함의 조건으로 예약을 제안하되 미리보기와 저장은 사용자가 결정한다',async()=>{
  await open();click('내 작업함');
  await waitFor(()=>expect(btn(/2026-12-30/)).toBeEnabled());
  click(/2026-12-30/);click('다음에도 이렇게');
  expect(btn('평일')).toHaveAttribute('aria-pressed','true');
  expect(screen.getByLabelText('실행 시각')).toHaveValue('08:00');
  expect(calls('preview')).toHaveLength(0);expect(calls('confirm')).toHaveLength(0);
  click('예약 내용 미리보기');await screen.findByText('이 조건으로 예약 저장');
  expect(calls('preview')[0].conditions).toEqual(c);
});
test('규칙 평가는 원장이나 예약을 저장하지 않는다',async()=>{
  await open();click('규칙 평가');click('126개 사례 평가');
  await screen.findByText('100%');
  expect(calls('confirm')).toHaveLength(0);
  expect(calls('evaluate')).toHaveLength(1);
});
