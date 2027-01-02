import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen} from '@testing-library/react';
import {hubRequest} from './workHubModel';
import {ReportStyle} from './ReportStyle';
import {AgentInbox} from './AgentInbox';

jest.mock('./workHubModel',()=>({hubRequest:jest.fn(),describeError:(e:Error)=>e.message}));
const api=hubRequest as jest.Mock;
beforeEach(()=>{api.mockReset();});
test('출력 권한 회수 시 예전 보고 방식은 숨기고 사용 중지와 삭제는 가능하다',async()=>{
  const state={enabled:true,revision:'v1',restricted:true};
  api.mockResolvedValueOnce(state).mockResolvedValueOnce({}).mockResolvedValueOnce({...state,revision:'v2',enabled:false})
    .mockResolvedValueOnce({}).mockResolvedValueOnce({enabled:false,revision:'v3'});
  render(<ReportStyle play={jest.fn()}/>);
  fireEvent.click(screen.getByText('내 설정 다시 확인'));
  const off=await screen.findByText('끄기');
  expect(screen.queryByText('지난번처럼 조회')).toBeNull();
  expect(screen.queryByText('카드 청구')).toBeNull();
  fireEvent.click(off);
  await screen.findByText('사용을 중지했습니다.');
  expect(api).toHaveBeenCalledWith('agentStyleOff',{confirmed:true,revision:'v1'});
  fireEvent.click(screen.getByText('저장 조건 삭제'));
  await screen.findByText('삭제했습니다.');
  expect(api).toHaveBeenCalledWith('agentStyleDelete',{confirmed:true,revision:'v2'});
});
test('알림 원본 접근이 철회되면 이전 조건 없이 알림 중지만 제공한다',async()=>{
  api.mockResolvedValueOnce({enabled:true,revision:'x',restricted:true,items:[]})
    .mockResolvedValueOnce({}).mockResolvedValueOnce({enabled:false,revision:'y',items:[]});
  render(<AgentInbox/>);
  const off=await screen.findByText('알림 중지');
  expect(screen.queryByText('조건 변경')).toBeNull();
  expect(screen.queryByText('이달 카드 중복 청구')).toBeNull();
  fireEvent.click(off);
  await screen.findByText('알림 신청');
  expect(api).toHaveBeenCalledWith('agentWatchOff',{revision:'x',confirmed:true});
});
