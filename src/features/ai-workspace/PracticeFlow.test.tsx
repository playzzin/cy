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
test('DEV 가상 에이전트는 로컬 Freefall만 안내하고 기존 요청과 세션은 전달하지 않는다',async()=>{
  const before=window.location.href;
  try {
    window.history.replaceState(null,'','/reports/ai-workspace?hub=agent&flow=2&other=private');
    const view=render(<AiWorkspace pcDev features={['screenCheck','read','export','workHub','menuActions']} client={{} as WorkspaceClient}/>);
    const link=screen.getByRole('link',{name:/Freefall/});
    expect(link).toHaveAttribute('href','http://127.0.0.2:3000/reports/ai-workspace');
    expect(link).toHaveAttribute('referrerpolicy','no-referrer');
    expect(screen.queryByText('실습 업무 찾기')).toBeNull();
    (hubRequest as jest.Mock).mockResolvedValueOnce({drafts:[],items:[],pins:[],recent:[]});
    fireEvent.click(screen.getByText('업무 도구로 돌아가기'));
    await screen.findByText('업무를 선택하세요');
    expect(screen.getByLabelText('업무 요청')).toBeVisible();
    view.rerender(<AiWorkspace pcDev={false} features={['screenCheck','read','export','workHub','menuActions']} client={{} as WorkspaceClient}/>);
    expect(screen.queryByRole('link',{name:/Freefall/})).toBeNull();
  } finally {
    window.history.replaceState(null,'',before);
  }
});
test('선택한 보고서만 같은 양식으로 다시 읽고 새 업무 뒤에는 선택을 다시 받는다',async()=>{
  const api=hubRequest as jest.Mock;
  api.mockReset().mockResolvedValue({kind:'savedMonth',month:'2027-01',id:'choices',sheet:{
    title:'이번 달에 적용할 형식 선택',columns:[],rows:[],note:'조건',choices:[
      {value:'a@4',label:'1번 같은 이름 · 금액 포함'},{value:'b@5',label:'2번 같은 이름 · 금액 제외'}]}});
  const runSaved=jest.fn().mockResolvedValue({status:'complete',result:{id:'recreated',completeness:'complete',
    plan:{report:{format:'none'},operation:'aggregate',groupBy:'site',filters:[],range:{startDate:'2027-01-01',endDate:'2027-01-31'}},
    rows:[],warnings:[],records:[],details:[],summary:'새 기간 재조회',totals:{manDay:0,reports:0,workers:0,amount:0}}});
  render(<AiWorkspace pcDev features={['screenCheck','read','export','workHub','menuActions']} client={{runSaved} as unknown as WorkspaceClient}/>);
  ask('지난 보고서와 같은 양식으로 이번 달 보고서 만들어줘');
  fireEvent.click(await screen.findByRole('button',{name:/2번 같은 이름/}));
  await screen.findAllByText('새 기간 재조회');
  ask('같은 양식으로 이번 달만 다시 만들어 주세요');
  await screen.findAllByText('새 기간 재조회');
  expect(runSaved.mock.calls).toEqual([['b',5,true],['b',5,true]]);
  ask('지난 보고서와 같은 양식으로 이번 달 보고서 만들어줘');
  await screen.findByRole('button',{name:/1번 같은 이름/});
  expect(runSaved).toHaveBeenCalledTimes(2);
});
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
test('기존 범위 밖의 팀, 양방향으로 확대하는 질문은 표와 티켓을 보존하고 조회를 중단한다',async()=>{
  const api=hubRequest as jest.Mock;
  api.mockClear();
  api.mockImplementation(async(action:string,params:{part:string})=>{
    if(action!=='agentInquiry')return {};
    const incoming=params.part==='incoming';
    return {kind:'externalSides',id:incoming?'two':'one',month:'2026-12',sheet:{
      title:'지원 합계',note:'가상 원본',columns:['팀','합계'],rows:[['1팀',incoming?214000:690000]]}};
  });
  render(<AiWorkspace pcDev features={['screenCheck','menuActions','read','workHub','export']} client={{} as WorkspaceClient}/>);
  ask('지난달 1팀만 외부지원 간 곳과 온 곳 중 간 곳만 팀별로 분리해줘');
  await screen.findByText('690,000');
  ask('온 곳만 보여 주세요');
  await screen.findByText('214,000');
  ask('그중 2팀만');
  expect(await screen.findByText(/선택한 팀은 그대로/)).toBeVisible();
  expect(screen.getByText('214,000')).toBeVisible();
  ask('그중 양쪽을 보여줘');
  expect(await screen.findByText(/이전 표의 방향/)).toBeVisible();
  expect(screen.getByText('214,000')).toBeVisible();
  expect(api.mock.calls.filter(([action])=>action==='agentInquiry')).toHaveLength(2);
  ask('그중 1팀 간 곳만 보여줘');
  await screen.findByText('690,000');
  expect(api).toHaveBeenCalledWith('agentInquiry',expect.objectContaining({previous:'two',pick:'1팀',part:'outgoing'}));
});
