import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {allowCorrection,correctionIntent,selection} from './dailyCorrectionModel';
import {DailyCorrection} from './DailyCorrection';

jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
const api=jest.mocked(callAgent);
const edit={index:0,workerId:'W1',manDay:1.5};
const rows=['W1','W2'].map((workerId,index)=>({index,workerId,name:'가상 다온',team:'1팀',manDay:1,unitPrice:200000}));
const base={id:'R1',version:'first',date:'2026-12-15',site:'새빛현장',team:'1팀',days:2,amount:400000,blocked:'',rows};
const desk={recent:[],reports:[base,{...base,id:'R2',site:'마감현장',blocked:'팀 정산 마감',rows:[]}]};
const summary={id:base.id,site:base.site,team:base.team,date:base.date,undo:false,beforeAmount:400000,afterAmount:500000,
  beforeDays:2,afterDays:2.5,changes:[{...edit,team:'1팀',name:'가상 다온',before:1,price:200000,difference:100000}]};
const draft={id:'token',summary,expires:Date.now()+600000};
const saved={id:'token',summary,savedAt:Date.now(),report:base,logId:'entry',verified:true};
const button=(name:string|RegExp)=>screen.getByRole('button',{name});
const checkbox=(name:string|RegExp)=>screen.getByRole('checkbox',{name});
const start=async()=>{
  api.mockResolvedValueOnce(desk);
  render(<DailyCorrection close={jest.fn()}/>);
  await screen.findByText('1번 가상 다온');
};
const prepare=async()=>{
  await start();
  fireEvent.click(checkbox(/1번 가상/));
  fireEvent.click(button('1번 가상 다온 기존 공수에서 0.5 더하기'));
  api.mockResolvedValueOnce(draft);
  fireEvent.click(button('변경안 확인'));
  await screen.findByText(/선택한 행과 변경 전후/);
};
afterEach(()=>{api.mockReset();});
test('일반 조회·가능 여부 점검과 선택 행 저장 권한 분리',()=>{
  expect(allowCorrection(['read','save','dailyEdit','dailyCorrection'])).toBe(true);
  expect(allowCorrection(['read','save','dailyEdit'])).toBe(false);
  expect(correctionIntent('12월 15일 새빛현장 일보 공수 1.5로 고쳐줘')).toBe(true);
  expect(correctionIntent('일보 공수 수정 가능 여부')).toBe(false);
  expect(correctionIntent('일보 공수와 단가를 변경하고 싶어')).toBe(false);
  for(const v of ['',' ','0.111','-1','1','26'])expect(selection(base,{0:v}).reason).toBeTruthy();
  expect(selection(base,{1:'0'}).edits).toEqual([{workerId:'W2',index:1,manDay:0}]);
});
test('명령은 한 행에 입력만 하고 다른 일보를 열면 선택을 해제한다',async()=>{
  const question='새빛현장 일보 1번 공수 1.5로 고쳐줘';
  api.mockResolvedValueOnce({...desk,selection:{reportId:'R1',edits:[edit]}});
  render(<DailyCorrection command={question} close={jest.fn()}/>);
  expect(await screen.findByLabelText('1번 가상 다온 새 공수')).toHaveValue('1.5');
  expect(checkbox(/2번 가상/)).not.toBeChecked();
  expect(api).toHaveBeenCalledTimes(1);expect(api).toHaveBeenCalledWith({action:'list',question},'aiAgentDailyCorrection');
  fireEvent.change(screen.getByLabelText('대상 일보'),{target:{value:'R2'}});
  expect(screen.getByText('팀 정산 마감')).toBeVisible();expect(screen.queryByText('변경안 확인')).toBeNull();
  fireEvent.change(screen.getByLabelText('대상 일보'),{target:{value:'R1'}});
  expect(checkbox(/1번 가상/)).not.toBeChecked();
});
test('여러 명 선택 후 한 명이 빠지면 해당 한 명만 검토하고 취소한다',async()=>{
  await start();
  fireEvent.click(checkbox(/1번 가상/));fireEvent.click(checkbox(/2번 가상/));
  fireEvent.change(screen.getByLabelText('1번 가상 다온 새 공수'),{target:{value:'1.5'}});
  expect(button('변경안 확인')).toBeDisabled();
  fireEvent.click(checkbox(/2번 가상/));
  api.mockResolvedValueOnce(draft);fireEvent.click(button('변경안 확인'));
  await screen.findByText('변경안 취소');
  expect(api).toHaveBeenLastCalledWith({action:'preview',reportId:'R1',version:'first',edits:[edit]},'aiAgentDailyCorrection');
  api.mockResolvedValueOnce({cancelled:true});fireEvent.click(button('변경안 취소'));
  await screen.findByText(/취소했습니다/);
  expect(api).toHaveBeenLastCalledWith({action:'cancel',id:draft.id},'aiAgentDailyCorrection');
  expect(screen.queryByText('승인 후 가상 일보 저장')).toBeNull();
});
test('추천 실패 후에도 금액을 직접 확인하고 승인해야 저장 및 되돌리기 가능',async()=>{
  await prepare();
  expect(button('승인 후 가상 일보 저장')).toBeDisabled();
  api.mockRejectedValueOnce(new Error('Gemini 연결 실패'));fireEvent.click(button('Gemini 검토 순서 추천'));
  await screen.findByText('Gemini 연결 실패');
  expect(api).toHaveBeenLastCalledWith({action:'guide',id:draft.id},'aiAgentDailyCorrection');
  expect(screen.getByText(/400,000원\s*500,000원/)).toBeVisible();
  fireEvent.click(checkbox(/확인했습니다/));api.mockResolvedValueOnce(saved);
  fireEvent.click(button('승인 후 가상 일보 저장'));
  await screen.findByText(/정정 저장 완료/);
  expect(api).toHaveBeenLastCalledWith({action:'confirm',confirmed:true,id:'token'},'aiAgentDailyCorrection');
  api.mockResolvedValueOnce({...draft,id:'rev',summary:{...summary,undo:true}});
  fireEvent.click(button('되돌리기 검토'));await screen.findByText('되돌리기 승인');
  expect(button('되돌리기 승인')).toBeDisabled();
  expect(api).toHaveBeenLastCalledWith({action:'undo',id:'token'},'aiAgentDailyCorrection');
});
test('응답 단절 시 같은 번호로 다시 확인하고 대조되지 않은 결과는 완료로 표시하지 않는다',async()=>{
  await prepare();
  fireEvent.click(checkbox(/확인했습니다/));api.mockRejectedValueOnce(new Error('연결 끊김'));
  fireEvent.click(button('승인 후 가상 일보 저장'));
  await screen.findByText('같은 요청으로 재확인');
  expect(button('같은 요청으로 재확인')).toBeDisabled();
  fireEvent.click(checkbox(/확인했습니다/));api.mockResolvedValueOnce({...saved,verified:false,reused:true});
  fireEvent.click(button('같은 요청으로 재확인'));
  await screen.findByText(/저장 이력이 있습니다/);
  expect(api.mock.calls[2]).toEqual(api.mock.calls[3]);
  expect(screen.queryByText(/정정 저장 완료/)).toBeNull();expect(screen.queryByText('되돌리기 검토')).toBeNull();
});
test.each(['권한 회수','원본 변경, 다시 조회하세요.'])('저장 직전 %s 때 이전 제안 폐기',async message=>{
  await prepare();
  fireEvent.click(checkbox(/확인했습니다/));api.mockRejectedValueOnce(new Error(message));
  fireEvent.click(button('승인 후 가상 일보 저장'));
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent(message));
  expect(screen.queryByText('승인 후 가상 일보 저장')).toBeNull();
  expect(screen.queryByText(/500,000원/)).toBeNull();
});
