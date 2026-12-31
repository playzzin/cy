import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {allowTransfer,group,initial,issue,Plan,transferIntent} from './billingTransferModel';
import {BillingTransfer} from './BillingTransfer';

jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
const api=jest.mocked(callAgent);
const before=[{team:'1팀',start:'2026-10-01',end:'2027-01-31'}];
const after=[{team:'1팀',start:'2026-10-01',end:'2026-11-30'},{team:'2팀',start:'2026-12-01',end:'2027-01-31'}];
const asset={id:'BT-H01',name:'가상 해솔 401호',kind:'room' as const,history:[{startDate:'2026-10-01',endDate:'2027-01-31',teamId:'one'}]};
const desk={teams:[{name:'1팀',id:'one'},{name:'2팀',id:'two'}],history:[],assets:[asset,
  {...asset,id:'BT-C02',kind:'card' as const,attention:true,name:'가상 예비카드'}]};
const conditions={day:'2026-12-01',from:'one',to:'two',ids:['BT-H01']};
const totals=['2026-11','2026-12','2027-01'].map((month,i)=>({month,amount:885390,count:3,afterCount:3,moved:i?885390:0,
  changed:i?3:0,fixed:i?0:3,held:0,teams:[{team:'1팀',before:885390,after:i?0:885390}]}));
const view={...asset,hold:'',before,after,limit:'2027-01-31',totals,entries:[{month:'2026-12',label:'월세',from:'1팀',
  amount:830000,moved:830000,state:'move' as const,reason:'적용 구간 전체',parts:[{...after[1],amount:830000}]}]};
const plan:Plan={day:conditions.day,from:'1팀',to:'2팀',views:[view],reverse:false};
const draft={id:'approval',plan,expires:Date.now()+600000};
const saved={id:'approval',plan,savedAt:Date.now(),verified:true};
const button=(name:string|RegExp)=>screen.getByRole('button',{name});
const check=()=>fireEvent.click(screen.getByRole('checkbox',{name:/금액을 확인/}));
const start=async()=>{
  api.mockResolvedValueOnce(desk);
  render(<BillingTransfer close={jest.fn()}/>);
  await screen.findByText('세 달 비교하기');
};
const preview=async(p=plan)=>{
  await start();
  api.mockResolvedValueOnce({...draft,plan:p});
  fireEvent.click(button('세 달 비교하기'));
  await screen.findByText('Gemini 검토 순서 추천');
};
beforeAll(()=>{Object.defineProperty(HTMLElement.prototype,'scrollIntoView',{configurable:true,value:jest.fn()});});
afterEach(()=>{api.mockReset();});
test('필수 권한, 문장 경로와 선택 오류를 구분한다',()=>{
  expect(allowTransfer(['read','lodging','cardCheck','save','billingTransfer'])).toBe(true);
  expect(allowTransfer(['read','lodging','save','billingTransfer'])).toBe(false);
  expect(transferIntent('숙소·차량·카드 청구팀을 변경해줘')).toBe(true);
  expect(transferIntent('숙소 청구팀 변경안만 미리보기')).toBe(false);
  expect(initial(desk,'')).toEqual(conditions);
  expect(initial(desk,'미확인')).toEqual({ids:[],day:'',from:'',to:''});
  expect(issue({...conditions,from:'two'})).toMatch(/다른 팀/);
  expect(issue({...conditions,ids:[]})).toMatch(/자산/);
  expect(group(plan)).toMatchObject({moved:1770780,ready:1,held:0});
});
test('요청에서 모호한 팀은 비워 두고 명시적인 조건만 전송한다',async()=>{
  const command='12월부터 숙소 청구팀을 변경해줘';
  api.mockResolvedValueOnce({...desk,selection:{ids:['BT-H01'],day:conditions.day}});
  render(<BillingTransfer close={jest.fn()} command={command}/>);
  await screen.findByText('세 달 비교하기');
  expect(button('세 달 비교하기')).toBeDisabled();
  expect(api).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('기존 청구팀'),{target:{value:'one'}});
  fireEvent.change(screen.getByLabelText('새 청구팀'),{target:{value:'two'}});
  fireEvent.click(button('12월 15일'));
  fireEvent.click(screen.getByLabelText('가상 예비카드 선택'));
  api.mockResolvedValueOnce(draft);
  fireEvent.click(button('세 달 비교하기'));
  await screen.findByText('변경안 취소');
  expect(api).toHaveBeenLastCalledWith({action:'preview',conditions:{...conditions,day:'2026-12-15',ids:['BT-H01','BT-C02']}},'aiAgentBillingTransfer');
});
test('개별 보류와 전부 보류를 표시하고 저장을 막는다',async()=>{
  const held={...view,hold:'새 팀 정산 마감',totals:totals.map(m=>({...m,moved:0,held:m.count}))};
  await preview({...plan,views:[held]});
  expect(screen.queryByText('승인 후 가상 원장 반영')).toBeNull();
  expect(screen.getByText(/모든 자산이 보류/)).toBeVisible();
  api.mockResolvedValueOnce({cancelled:true});fireEvent.click(button('조건 다시 선택'));
  await screen.findByText(/변경안을 취소했습니다/);
  expect(api).toHaveBeenLastCalledWith({action:'cancel',id:'approval'},'aiAgentBillingTransfer');
});
test('추천 실패에도 세 달 내역을 보존하고 명시적으로 승인한 뒤 복원도 다시 검토한다',async()=>{
  await preview();
  expect(button('승인 후 가상 원장 반영')).toBeDisabled();
  expect(screen.getByLabelText('세 달 합산 금액')).toHaveTextContent('1,770,780원');
  expect(screen.getByText('월세')).toBeVisible();
  api.mockRejectedValueOnce(new Error('Gemini 연결 오류'));fireEvent.click(button('Gemini 검토 순서 추천'));
  await screen.findByText('Gemini 연결 오류');
  expect(button('승인 후 가상 원장 반영')).toBeDisabled();
  check();api.mockResolvedValueOnce(saved);fireEvent.click(button('승인 후 가상 원장 반영'));
  await screen.findByText(/변경 저장 완료/);
  expect(api).toHaveBeenLastCalledWith({action:'confirm',id:'approval',confirmed:true},'aiAgentBillingTransfer');
  const split={...view,totals:totals.map((m,i)=>i===1?{...m,afterCount:6}:m)};
  api.mockResolvedValueOnce({...draft,id:'undo',plan:{...plan,views:[split],reverse:true}});fireEvent.click(button('되돌리기 검토'));
  await screen.findByText('되돌리기 승인');expect(button('되돌리기 승인')).toBeDisabled();
  expect(screen.getAllByText(/6건 → 3건/)).toHaveLength(2);
  expect(screen.queryByText(/3건 → 6건/)).toBeNull();
  expect(api).toHaveBeenLastCalledWith({action:'undo',id:'approval'},'aiAgentBillingTransfer');
});
test('통신 단절 시 같은 승인만 재확인하고 미검증 결과는 다시 돌리지 않는다',async()=>{
  await preview();check();
  api.mockRejectedValueOnce(new Error('연결 끊김'));fireEvent.click(button('승인 후 가상 원장 반영'));
  await screen.findByText('같은 요청으로 재확인');expect(button('같은 요청으로 재확인')).toBeDisabled();
  check();api.mockResolvedValueOnce({...saved,verified:false,reused:true});fireEvent.click(button('같은 요청으로 재확인'));
  await screen.findByText(/저장 이력이 현재/);expect(api.mock.calls[2]).toEqual(api.mock.calls[3]);
  expect(screen.queryByText('되돌리기 검토')).toBeNull();
});
test.each(['권한 회수','마감 상태가 바뀌었습니다. 다시 조회하세요.'])('%s 시 오래된 승인안 제거',async message=>{
  await preview();check();api.mockRejectedValueOnce(new Error(message));fireEvent.click(button('승인 후 가상 원장 반영'));
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent(message));
  expect(screen.queryByText('승인 후 가상 원장 반영')).toBeNull();
  expect(screen.queryByText('월세')).toBeNull();
});
