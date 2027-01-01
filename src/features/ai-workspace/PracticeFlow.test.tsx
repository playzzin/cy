import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen} from '@testing-library/react';
import * as x from 'xlsx';
import {AiWorkspace} from './AiWorkspace';
import type {WorkspaceClient} from './service';
import {hubRequest} from './workHubModel';
import {ScanAttachment} from './ScanAttachment';

jest.mock('./operations',()=>({...jest.requireActual('./operations'),isLab:true}));
jest.mock('./driveState',()=>({...jest.requireActual('./driveState'),driveLab:true}));
jest.mock('./workHubModel',()=>({...jest.requireActual('./workHubModel'),hubRequest:jest.fn()}));
const ask=(value:string)=>{
  fireEvent.change(screen.getByLabelText('업무 요청'),{target:{value}});
  fireEvent.click(screen.getByRole('button',{name:'요청하기'}));
};
test('같은 대화에서 조건 재질문 이후에도 수동 연결·첨부가 유지되고 전체 출력은 막힌다',async()=>{
  const api=hubRequest as jest.Mock;
  api.mockResolvedValue({allowed:true});
  render(<AiWorkspace pcDev features={['screenCheck','menuActions','read','workHub','export']} client={{} as WorkspaceClient}/>);
  ask('첨부한 엑셀 열과 통합DB 필드를 연결해줘');
  const b=x.utils.book_new();
  x.utils.book_append_sheet(b,x.utils.aoa_to_sheet([['날짜','현장명','현장담당팀','이름','공수','보수'],['2027-01-04','A현장','1팀','가상하나',1,50000]]),'가상시트');
  const arrayBuffer=async()=>x.write(b,{type:'array',bookType:'xlsx'});
  fireEvent.change(await screen.findByLabelText('출역표 선택'),{target:{files:[{name:'수동.xlsx',size:123,arrayBuffer}]}});
  const box=await screen.findByLabelText(/6열 보수/);
  fireEvent.change(box,{target:{value:'unitPrice'}});
  ask('미결 열만 좀 보여 줘');
  expect(screen.queryByLabelText(/6열 보수/)).toBeNull();
  for(const q of ['B현장 미결 열만 보여줘','1팀 정상 행으로만 만들어줘','이 파일에서 2번째 사람만 계산해줘']){
    ask(q);
    expect(screen.getByText(/수동\.xlsx/)).toBeVisible();
    expect(screen.getByLabelText('출역표 선택')).toBeDisabled();
  }
  ask('첨부한 엑셀 열과 통합DB 필드를 연결해줘');
  expect(screen.getByLabelText(/6열 보수/)).toHaveValue('unitPrice');
  expect(api.mock.calls.filter(([action])=>action==='agentSheetAccess')).toEqual([['agentSheetAccess',{output:false}]]);
  fireEvent.click(screen.getByRole('button',{name:'자료 닫기'}));
  expect(screen.queryByText(/수동\.xlsx/)).toBeNull();
});
test('가상 PNG는 파일명 대신 내용으로 구분하고 다른 파일은 전송하지 않는다',async()=>{
  const attach=jest.fn();
  render(<ScanAttachment samples={[{label:'가상 A',png:'AQID',id:'a'}]} disabled={false} attach={attach}/>);
  const pick=(last:number)=>fireEvent.change(screen.getByLabelText('연습 PNG 선택'),{target:{files:[{name:'가상 A.png',size:3,arrayBuffer:async()=>Uint8Array.of(1,2,last).buffer}]}});
  pick(4);
  await screen.findByRole('alert');
  expect(attach).not.toHaveBeenCalled();
  pick(3);
  await screen.findByLabelText('연습 PNG 선택');
  expect(attach).toHaveBeenCalledWith('a');
});
