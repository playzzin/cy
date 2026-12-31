import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {BillingConsult,BillingTasks} from './BillingConsult';
import {allowConsult,consultIntent,consultQuestion,reviewLink} from './billingConsultModel';

jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
const api=jest.mocked(callAgent);
const id='ee082d55-6ee1-4f43-b5ee-8ac41eb48368';
const teams=[{id:'one',name:'1팀'},{id:'two',name:'2팀'},{id:'three',name:'3팀'}];
const asset={id:'BT-H01',kind:'room',name:'가상 숙소',history:[{teamId:'one',startDate:'2026-10-01',endDate:'2027-01-31'}]};
const desk={teams,assets:[asset],history:[]};
const box={incoming:false,teams,items:[],reviewer:'가상 청구 담당자'};
const conditions={from:'one',to:'two',day:'2026-12-01',ids:[asset.id]};
const letter={id,conditions,day:conditions.day,count:1,reviewer:box.reviewer,options:teams.slice(1),
  deadline:Date.now()+1800000,prepareUntil:Date.now()+600000,body:'청구팀 확인을 부탁드립니다. 후보는 2팀 / 3팀입니다.'};
const pending={...letter,status:'waiting',sentAt:Date.now(),evidence:'latest',incoming:false,sources:[asset],activeId:'',
  comparison:letter.options.map((team,i)=>({...team,held:i,reasons:[],moved:i?0:1770780}))};
const answered={...pending,status:'replied',answer:'2팀',answeredAt:Date.now()};
const totals=['2026-11','2026-12','2027-01'].map((month,i)=>({month,amount:885390,count:3,afterCount:3,
  moved:i?885390:0,changed:i?3:0,fixed:i?0:3,held:0,teams:[{team:'1팀',before:885390,after:i?0:885390}]}));
const period={team:'1팀',start:'2026-10-01',end:'2027-01-31'};
const view={...asset,before:[period],after:[{...period,team:'2팀'}],limit:period.end,entries:[],totals,hold:''};
const plan={day:conditions.day,from:'1팀',to:'2팀',views:[view],reverse:false};
const draft={id:'new-check',plan,expires:Date.now()+600000};
const base='/reports/ai-workspace?routine=consult';
const button=(name:string|RegExp)=>screen.getByRole('button',{name});
const click=(name:string|RegExp)=>fireEvent.click(button(name));
const check=()=>fireEvent.click(screen.getByRole('checkbox'));
const last=(args:object)=>expect(api).toHaveBeenLastCalledWith(args,'aiAgentBillingTransfer');
const open=async(row:typeof pending)=>{
  window.history.replaceState(null,'',base+'&case='+id);
  api.mockResolvedValueOnce({...box,incoming:row.incoming});
  if(!row.incoming)api.mockResolvedValueOnce(desk);
  api.mockResolvedValueOnce(row);
  render(<BillingConsult close={jest.fn()}/>);
  await screen.findByText(/원본 대조 · 기존/);
};
beforeAll(()=>{Object.defineProperty(HTMLElement.prototype,'scrollIntoView',{configurable:true,value:jest.fn()});});
beforeEach(()=>window.history.replaceState(null,'',base));
afterEach(()=>api.mockReset());

test('요청 경로와 직책 기능을 확인하고 원본 링크에는 번호만 전달한다',()=>{
  expect(allowConsult(['read','save','lodging','cardCheck','billingTransfer','billingConsult'])).toBe(true);
  expect(allowConsult(['read','save','lodging','cardCheck','billingTransfer'])).toBe(false);
  expect(allowConsult(['read','save','lodging','billingTransfer','billingConsult'])).toBe(false);
  const q='12월 1일부터 숙소 청구팀을 1팀에서 2팀으로 변경 전 담당자에게 확인 요청해줘';
  expect(consultIntent(q)).toBe(true);
  expect(consultQuestion(q)).toBe('12월 1일부터 숙소 청구팀을 1팀에서 2팀으로');
  expect(consultIntent('숙소 청구팀을 변경해줘')).toBe(false);
  expect(reviewLink('https://example.test')).toBe('');
  expect(new URL(reviewLink(id)).search).toBe('?agentDemo=reviewer&routine=consult&case='+id);
});
test('요청문 검토와 명시적 확인, 접수, 회수는 원장을 저장하지 않는다',async()=>{
  api.mockResolvedValueOnce(box).mockResolvedValueOnce(desk).mockResolvedValueOnce(letter);
  render(<BillingConsult close={jest.fn()}/>);
  await screen.findByText('요청문 미리보기');
  fireEvent.change(screen.getByLabelText('회신 기한'),{target:{value:'60'}});
  click('요청문 미리보기');
  await screen.findByText(letter.body);
  last({action:'consultPrepare',conditions,minutes:60});
  expect(button('가상 담당자에게 요청')).toBeDisabled();
  expect(screen.queryByRole('link')).toBeNull();
  api.mockResolvedValueOnce(pending).mockResolvedValueOnce(pending);
  check();click('가상 담당자에게 요청');
  expect(await screen.findByRole('link',{name:/담당자 탭/})).toHaveAttribute('href',reviewLink(id));
  expect(api.mock.calls[3][0]).toEqual({action:'consultSend',id,confirmed:true});
  click('요청 회수');
  api.mockResolvedValueOnce(pending).mockResolvedValueOnce({...pending,status:'cancelled'});
  click('회수 확인');
  await screen.findByText('회수 완료');
  expect(api.mock.calls[5][0]).toEqual({action:'consultWithdraw',id,confirmed:true});
  expect(api).toHaveBeenCalledTimes(7);
});
test('받은 요청은 후보 변경 시 확인을 해제하고 원본 변경 시 재조회해야 회신할 수 있다',async()=>{
  await open({...pending,incoming:true});
  expect(screen.queryByRole('button',{name:'새 요청'})).toBeNull();
  fireEvent.click(screen.getByLabelText('3팀'));check();
  fireEvent.click(screen.getByLabelText('2팀'));
  expect(button('2팀 선택 회신')).toBeDisabled();
  check();
  api.mockRejectedValueOnce(Object.assign(new Error('원본 변경'),{code:'functions/aborted'}));
  click('2팀 선택 회신');
  await screen.findByText('원본 변경');
  expect(button('2팀 선택 회신')).toBeDisabled();
  expect(screen.queryByText(/기한이 지났습니다/)).toBeNull();
  api.mockResolvedValueOnce({...pending,incoming:true,evidence:'reloaded'});
  click('원본 다시 확인');
  await screen.findByText('후보를 선택하세요');
  fireEvent.click(screen.getByLabelText('2팀'));check();
  api.mockResolvedValueOnce(answered).mockResolvedValueOnce({...answered,incoming:true});
  click('2팀 선택 회신');
  await screen.findByText('담당자 회신 · 2팀');
  expect(api.mock.calls[4][0]).toEqual({action:'consultAnswer',id,choice:'two',confirmed:true,evidence:'reloaded'});
  expect(screen.queryByText(/회신 반영 후 다시 비교/)).toBeNull();
  expect(api).toHaveBeenCalledTimes(6);
  expect(api).not.toHaveBeenCalledWith({action:'list'},expect.anything());
});
test('반영 이력에는 현재 팀을 표시하고 이미 반영한 자료를 다시 예상하지 않는다',async()=>{
  window.history.replaceState(null,'',base+'&case='+id);
  api.mockResolvedValueOnce(box).mockResolvedValueOnce(desk).mockResolvedValueOnce({...answered,
    status:'applied',appliedAt:Date.now(),appliedId:'saved',
    sources:[{...asset,history:[{...asset.history[0],teamId:'two'}]}]});
  render(<BillingConsult close={jest.fn()}/>);
  await screen.findByText(/현재 청구팀 · 요청 당시 1팀/);
  expect(screen.getByText('가상 숙소 · 2팀')).toBeInTheDocument();
  expect(screen.queryByText(/이동 예상액/)).toBeNull();
  expect(screen.queryByText(/개 보류/)).toBeNull();
  expect(button('반영 결과와 원장 대조')).toBeEnabled();
});
test('반려는 승인으로 이어지지 않는다',async()=>{
  await open({...pending,incoming:true});
  fireEvent.click(screen.getByLabelText('반려'));check();
  api.mockResolvedValueOnce(pending).mockResolvedValueOnce({...pending,status:'declined',incoming:true});
  click('반려 회신 보내기');
  await screen.findByText(/담당자가 반려했습니다/);
  expect(api.mock.calls[2][0]).toEqual({action:'consultAnswer',id,choice:'decline',confirmed:true,evidence:'latest'});
  expect(screen.queryByRole('radio')).toBeNull();
});
test('이전 창의 초안을 새 검토안으로 교체한 후에만 요청자가 따로 승인할 수 있다',async()=>{
  await open({...answered,status:'reviewing',activeId:'previous'});
  api.mockResolvedValueOnce({...draft,replyChanged:true});
  click(/회신 반영 후 다시 비교/);
  await screen.findByText(/회신 뒤 원장이 바뀌어/);
  last({action:'consultReview',id,previous:'previous'});
  expect(button('승인 후 가상 원장 반영')).toBeDisabled();
  expect(screen.queryByText('담당자에게 두 후보 확인')).toBeNull();
  api.mockResolvedValueOnce({...draft,savedAt:Date.now(),verified:true});
  check();click('승인 후 가상 원장 반영');
  await screen.findByText(/변경 저장 완료/);
  last({action:'confirm',id:draft.id,confirmed:true});
  expect(button('되돌리기 검토')).toBeEnabled();
});
test('기존 비교에서 넘어오면 원래 변경안 번호로만 요청을 준비한다',async()=>{
  api.mockResolvedValueOnce(desk).mockResolvedValueOnce(draft).mockResolvedValueOnce(box)
    .mockResolvedValueOnce(desk).mockResolvedValueOnce(letter);
  render(<BillingTasks direct canAsk close={jest.fn()}/>);
  await screen.findByText('세 달 비교하기');click('세 달 비교하기');
  await screen.findByText('담당자에게 두 후보 확인');click('담당자에게 두 후보 확인');
  await screen.findByText('비교 중인 변경안');click('요청문 미리보기');
  await screen.findByText(letter.body);
  last({action:'consultPrepare',previous:draft.id,minutes:30});
});
test('마감과 권한 회수 시 기존 자료로 회신하거나 승인할 수 없다',async()=>{
  await open({...pending,status:'expired',incoming:true});
  expect(screen.queryByRole('radio')).toBeNull();
  api.mockRejectedValueOnce(Object.assign(new Error('접근 차단'),{code:'functions/permission-denied'}));
  click('원본 다시 확인');
  await screen.findByText('접근 차단');
  expect(screen.queryByText(/원본 대조/)).toBeNull();
  expect(button('다시 조회')).toBeEnabled();
});
