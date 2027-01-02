import React from 'react';
import '@testing-library/jest-dom';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import AgentReviews from './AgentReviews';
import AgentReviewNotice from './AgentReviewNotice';
import {reviewKinds,clearReview,readHandoff,stageReview} from './reviews';
import type {WorkspaceClient} from './service';

const mockNavigate=jest.fn();
jest.mock('react-router-dom',()=>({useNavigate:()=>mockNavigate}));
jest.mock('./ScheduledReports',()=>({ScheduledReports:()=>null}));
jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
const api=jest.mocked(callAgent);
const client={} as WorkspaceClient;
const sample={title:'검토 결과',metrics:[['수신자','가상 수신자']],columns:['상태'],rows:[['미발송']],proof:'proof',note:'사전 확인'};
const data={recipient:'only-recipient',title:'가상 제목',body:'기존 문안'};
const original=Object.getOwnPropertyDescriptor(window,'crypto');
beforeEach(()=>{
  api.mockReset();mockNavigate.mockReset();
  Object.defineProperty(window,'crypto',{configurable:true,value:{randomUUID:()=> 'opaque-ticket'}});
});
afterEach(()=>{
  clearReview();window.history.replaceState(null,'','/');
  if(original)Object.defineProperty(window,'crypto',original);
  else Reflect.deleteProperty(window,'crypto');
});
test('기획한 다섯 업무를 구분하고 권한이 없는 메뉴는 직접 접근도 막는다',()=>{
  const open=jest.fn();
  expect(reviewKinds).toHaveLength(5);
  render(<AgentReviews client={client} open={open} page="bankCheck" features={['read','invoiceCheck']}/>);
  expect(screen.getByRole('alert')).toHaveTextContent('직책 권한');
  expect(api).not.toHaveBeenCalled();
});
test('검토한 문안을 바꾸면 확인을 다시 요구하고 인계 전에 서버를 재조회한다',async()=>{
  api.mockResolvedValueOnce({sender:'가상 발신',recipients:[{id:data.recipient,label:'가상 수신자'}]})
    .mockResolvedValueOnce({title:data.title,body:data.body}).mockResolvedValue(sample);
  render(<AgentReviews page="messageDraft" features={['read','messageDraft']} client={client} open={()=>{}}/>);
  await screen.findByRole('option',{name:'가상 수신자'});
  fireEvent.change(screen.getByLabelText('ERP 수신자'),{target:{value:data.recipient}});
  fireEvent.click(screen.getByText('Gemini 초안 만들기'));
  const field=await screen.findByDisplayValue(data.body);
  expect(api).toHaveBeenCalledWith({kind:'messageDraft',action:'draft',data:{topic:'invoice',tone:'polite'}},'aiAgentReviews');
  fireEvent.click(screen.getByText('수신자·문안 검토'));
  const confirm=await screen.findByRole('checkbox');
  expect(screen.getByText('메시지 작성 화면 열기')).toBeDisabled();
  fireEvent.click(confirm);
  fireEvent.change(field,{target:{value:'검토할 새 본문'}});
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(screen.getByText('수신자·문안 검토'));
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(screen.getByText('메시지 작성 화면 열기'));
  await waitFor(()=>expect(mockNavigate).toHaveBeenCalledWith('/messages/compose?agentReview=opaque-ticket'));
  expect(api).toHaveBeenLastCalledWith({kind:'messageDraft',action:'verify',data:{...data,body:'검토할 새 본문'},proof:'proof'},'aiAgentReviews');
  expect(readHandoff('bankCheck','opaque-ticket')).toBeUndefined();
  expect(readHandoff('messageDraft','opaque-ticket')?.data.body).toBe('검토할 새 본문');
});
test('초안 적용 대기 중 바뀐 입력은 덮어쓰지 않고 한 번만 적용한다',async()=>{
  window.history.replaceState(null,'',stageReview('messageDraft',data,'proof'));
  let resolve!:(value:unknown)=>void;
  const waiting=new Promise(done=>{resolve=done;});
  api.mockResolvedValueOnce(sample).mockReturnValueOnce(waiting).mockResolvedValue(sample);
  const originalInput=jest.fn(()=>true),current=jest.fn(()=>false);
  const {rerender}=render(<AgentReviewNotice kind="messageDraft" apply={originalInput}/>);
  const button=await screen.findByRole('button',{name:'검토한 수신자와 초안 가져오기'});
  fireEvent.click(button);
  await waitFor(()=>expect(api).toHaveBeenCalledTimes(2));
  rerender(<AgentReviewNotice kind="messageDraft" apply={current}/>);
  await act(async()=>{resolve(sample);await waiting;});
  expect(await screen.findByRole('alert')).toHaveTextContent('기존 문안은 덮어쓰지 않습니다');
  expect(originalInput).not.toHaveBeenCalled();
  current.mockReturnValue(true);fireEvent.click(button);
  expect(await screen.findByText(/초안 적용, 미발송/)).toBeInTheDocument();
  expect(current).toHaveBeenCalledWith(data);
  expect(readHandoff('messageDraft','opaque-ticket')).toBeUndefined();
  expect(screen.queryByRole('button')).toBeNull();
});
test('직접 입력한 주소와 만료된 인계는 메시지를 가져올 수 없다',()=>{
  const now=Date.now();
  window.history.replaceState(null,'',stageReview('messageDraft',data,'proof'));
  const clock=jest.spyOn(Date,'now').mockReturnValue(now+301000);
  try {
    render(<AgentReviewNotice kind="messageDraft"/>);
    expect(screen.getByRole('alert')).toHaveTextContent('만료');
    expect(api).not.toHaveBeenCalled();
  } finally { clock.mockRestore(); }
});
