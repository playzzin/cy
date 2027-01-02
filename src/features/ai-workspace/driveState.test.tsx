import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {DriveForm} from './DriveForm';
import {fillSearch,searchInputs} from './DriveBridge';
import {ensureAllowed,finishDrive,here,shouldDrive,Trip} from './driveState';
import {hubRequest} from './workHubModel';
import {checkVisible,verifyMenu} from './menuCommands';
import type {Feature} from './AgentAccess';

jest.mock('./workHubModel',()=>({hubRequest:jest.fn(),describeError:(e:Error)=>e.message}));
jest.mock('./menuCommands',()=>({verifyMenu:jest.fn(),checkVisible:jest.fn()}));
jest.mock('./driveState',()=>({...jest.requireActual('./driveState'),driveLab:true,snapshot:()=>mockTrip,
  here:jest.fn(),finishDrive:jest.fn()}));
const api=hubRequest as jest.Mock;
const features:Feature[]=['read','save','screenCheck','workHub','menuActions','myRequests'];
const fields={title:'가상 요청',priority:'긴급',date:'',detail:''};
const mockTrip:Trip={id:'n',label:'할 일',owner:'test',origin:'/reports/ai-workspace',mode:'add',model:'qa',path:'/todo',
  ticket:'draft',query:'',expires:Date.now()+600000,fields,before:null};
const visible=(e:Event)=>(e as CustomEvent).detail.push({text:'할 일',path:'/todo'});
beforeEach(()=>{
  window.addEventListener('cy-agent-visible-menu',visible);
  jest.resetAllMocks();
  (verifyMenu as jest.Mock).mockResolvedValue(undefined);
  (here as jest.Mock).mockReturnValue(true);
  Object.defineProperties(HTMLDialogElement.prototype,{
    showModal:{configurable:true,value:function(this:HTMLDialogElement){this.open=true;}},
    close:{configurable:true,value:function(this:HTMLDialogElement){this.open=false;}}
  });
  api.mockImplementation(async (action,p)=>action==='driveReview'?{review:'review',fields:p.fields,before:null}:
    {verified:true,record:'saved',state:'saved'});
});
afterEach(()=>{window.removeEventListener('cy-agent-visible-menu',visible);jest.restoreAllMocks();});
const editor=async (afterSave=jest.fn())=>{
  render(<DriveForm path="/todo" afterSave={afterSave}>{(v,change)=>
    <input aria-label="제목" value={v.title} onChange={e=>change('title',e.target.value)}/>}</DriveForm>);
  return screen.findByRole('textbox',{name:'제목'});
};
const press=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
test('여러 업무, 파일과 확인 요청을 기존 대화에 남기고 단일 화면 요청을 구분한다',()=>{
  expect(shouldDrive('할 일에 “가상 점검”을 등록해줘')).toBe(true);
  expect(shouldDrive('현재 메뉴에서 “가상 자료” 검색해줘')).toBe(true);
  expect(shouldDrive('팀 정산 화면 열어줘')).toBe(true);
  expect(shouldDrive('화면 조작 현장 목록으로')).toBe(true);
  expect(shouldDrive('스마트 메모에 새 개인 메모를 등록해줘')).toBe(false);
  expect(shouldDrive('내 할 일 확인하고 미완료 메모 보여줘')).toBe(false);
  expect(shouldDrive('할 일 열어서 엑셀로 정리해줘')).toBe(false);
});
test('메뉴 범위, 권한, 경로 및 유효기간 검사',()=>{
  expect(ensureAllowed(mockTrip,features).path).toBe('/todo');
  expect(()=>ensureAllowed({...mockTrip,path:'/memos'},features)).toThrow();
  expect(()=>ensureAllowed({...mockTrip,expires:0},features)).toThrow();
  expect(()=>ensureAllowed({...mockTrip,path:'//example.test'},features)).toThrow();
  expect(()=>ensureAllowed(mockTrip,features.filter(k=>k!=='save'))).toThrow();
  expect(()=>ensureAllowed({...mockTrip,mode:'edit'},features)).toThrow();
});
test('저장 전 검토에서는 쓰지 않고 직접 수정 후 마지막 검토값만 한 번 승인한다',async()=>{
  const refresh=jest.fn();
  const title=await editor(refresh);
  expect(title).toHaveValue('가상 요청');
  expect(api).not.toHaveBeenCalled();
  press('저장 전 검토');
  await screen.findByText('승인하고 저장');
  expect(api.mock.calls.map(c=>c[0])).toEqual(['driveReview']);
  press('다시 편집');
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'수정 내용'}});
  expect(screen.queryByText('승인하고 저장')).toBeNull();
  press('저장 전 검토');
  const confirm=await screen.findByRole('button',{name:'승인하고 저장'});
  fireEvent.click(confirm);fireEvent.click(confirm);
  await screen.findByText(/원본에서 입력값이 일치/,{}, {timeout:3500});
  expect(api.mock.calls.map(c=>c[0])).toEqual(['driveReview','driveReview','driveCommit','driveInspect','driveInspect']);
  expect(api).toHaveBeenNthCalledWith(3,'driveCommit',{ticket:'draft',path:'/todo',
    fields:{...fields,title:'수정 내용'},review:'review',confirmed:true});
  expect(refresh).toHaveBeenCalledTimes(1);
});
test('취소는 서식을 닫고 검토와 승인을 실행하지 않는다',async()=>{
  await editor();press('취소');
  expect(api.mock.calls.map(c=>c[0])).toEqual(['driveCancel']);
  expect(finishDrive).toHaveBeenCalledWith(mockTrip,false);
});
test('탭을 떠나기 전 시작한 검토의 응답이 복귀 뒤 도착해도 승인 버튼을 띄우지 않는다',async()=>{
  let finish!:(value:unknown)=>void;
  api.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  await editor();press('저장 전 검토');
  const hidden=jest.spyOn(document,'hidden','get').mockReturnValue(true);
  fireEvent(document,new Event('visibilitychange'));
  hidden.mockReturnValue(false);fireEvent(document,new Event('visibilitychange'));
  finish({review:'late',fields,before:null});
  await waitFor(()=>expect(screen.getByText('저장 전 검토')).toBeEnabled());
  expect(screen.queryByText('승인하고 저장')).toBeNull();
  press('저장 전 검토');
  expect(await screen.findByText('승인하고 저장')).toBeEnabled();
});
test('검토 후 다른 탭으로 넘어가면 승인 상태를 해제한다',async()=>{
  await editor();press('저장 전 검토');
  await screen.findByText('승인하고 저장');
  jest.spyOn(document,'hidden','get').mockReturnValue(true);
  fireEvent(document,new Event('visibilitychange'));
  expect(screen.queryByText('승인하고 저장')).toBeNull();
  expect(screen.getByRole('textbox')).toHaveValue(fields.title);
  expect(api.mock.calls.map(c=>c[0])).toEqual(['driveReview']);
});
test('검토 응답이 다르면 거부하고 권한이 바뀌면 저장 호출도 막는다',async()=>{
  await editor();
  api.mockResolvedValueOnce({review:'unexpected',fields:{...fields,title:'다른 제목'},before:null});
  press('저장 전 검토');
  expect(await screen.findByRole('alert')).toHaveTextContent('일치하지 않습니다');
  expect(screen.queryByText('승인하고 저장')).toBeNull();
  press('저장 전 검토');await screen.findByText('승인하고 저장');
  (checkVisible as jest.Mock).mockImplementation(()=>{throw new Error('메뉴 권한 변경');});
  press('승인하고 저장');
  expect(await screen.findByRole('alert')).toHaveTextContent('메뉴 권한 변경');
  expect(api).toHaveBeenCalledTimes(2);
});
test('연결이 끊긴 등록을 결과만 재확인하면 같은 승인 건을 두 번 읽고 저장은 한 번만 한다',async()=>{
  const refresh=jest.fn();
  await editor(refresh);press('저장 전 검토');await screen.findByText('승인하고 저장');
  api.mockRejectedValueOnce(Object.assign(Error('연결 끊김'),{code:'functions/unavailable'}))
    .mockRejectedValueOnce(Object.assign(Error('응답 지연'),{code:'functions/unknown'}));
  press('승인하고 저장');
  await screen.findByRole('heading',{name:'할 일 결과 확인 필요'});
  expect(screen.queryByText('승인하고 저장')).toBeNull();
  press('결과만 재확인');
  await screen.findByRole('heading',{name:'할 일 저장 완료'},{timeout:3500});
  expect(api.mock.calls.map(c=>c[0])).toEqual(['driveReview','driveCommit','driveInspect','driveInspect','driveInspect']);
  expect(refresh).toHaveBeenCalledTimes(1);
});
test('서버가 저장 결과를 대조하지 못하면 완료 처리나 재저장을 하지 않는다',async()=>{
  const refresh=jest.fn();
  await editor(refresh);press('저장 전 검토');await screen.findByText('승인하고 저장');
  api.mockResolvedValueOnce({verified:false,record:'saved'});
  press('승인하고 저장');
  expect(await screen.findByRole('alert')).toHaveTextContent('원본에서 다시 확인');
  expect(refresh).not.toHaveBeenCalled();
  expect(screen.queryByText('승인하고 저장')).toBeNull();
});
test('화면 검색은 보이는 일반 목록만 입력하고 폼, 표, 기존 조건, 숨은 칸을 건드리지 않는다',async()=>{
  jest.spyOn(HTMLElement.prototype,'getClientRects').mockImplementation(()=>({length:1} as DOMRectList));
  const onChange=jest.fn(),submit=jest.fn();
  const {container}=render(<div>
    <input placeholder="목록 검색" onChange={onChange}/>
    <form onSubmit={submit}><input type="search"/></form><input type="search" readOnly/>
    <div role="grid"><input type="search"/></div><input type="search" disabled/>
    <div hidden><input type="search"/></div><input placeholder="일반 입력"/>
  </div>);
  const input=screen.getByPlaceholderText('목록 검색') as HTMLInputElement;
  expect(searchInputs(container)).toEqual([input]);
  fillSearch(container,input,'가상');
  await waitFor(()=>expect(onChange).toHaveBeenCalledTimes(1));
  expect(input.value).toBe('가상');
  expect(()=>fillSearch(container,input,'덮어쓰기')).toThrow();
  expect(submit).not.toHaveBeenCalled();
});
