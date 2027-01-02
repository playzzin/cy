import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import PCDesk from './PCDesk';
import {hubRequest} from './workHubModel';
import {examples,pcQuestion,readVerified,submitOnce} from './pcModel';
import {chooseFolder,saveCopy} from './pcPicker';

jest.mock('./workHubModel',()=>({hubRequest:jest.fn()}));
const api=hubRequest as jest.Mock;
const file={id:'file',name:'가상.xlsx',folder:'정산',format:'xlsx' as const,created:90,size:4,label:'가상',summary:'935,000원'};
const state={root:'C:/practice',folders:['정산'],files:[file],tools:[],receipts:[],months:['2026-12']};
const view={channel:'email',recipient:'office@cy.example.test',subject:'승인 내역',message:'가상 자료',attachments:[file.name]};
const review={kind:'send',files:[file],views:[view],ticket:'key',expires:Date.now()+180000,targets:['email'],names:[]};
const press=(n:string)=>fireEvent.click(screen.getByRole('button',{name:n}));
const start=async()=>{
  render(<PCDesk initial="" back={jest.fn()}/>);
  await screen.findByLabelText(file.name);
};
const read=()=>({file,base64:'UEsDBA=='});
beforeEach(()=>{
  api.mockReset().mockImplementation(async(action:string)=>{
    if(action==='pcReview'||action==='pcPlan')return {...state,review};
    if(action==='pcRead')return read();
    if(action==='pcApprove')return {...state,receipts:[{...view,id:'received',bytes:45,time:90}],
      result:{note:'테스트 수신함 확인',ids:[file.id],receipts:['received'],next:[],preview:''}};
    return state;
  });
  window.HTMLElement.prototype.scrollIntoView=jest.fn();
});
afterEach(()=>{
  Reflect.deleteProperty(window,'showDirectoryPicker');Reflect.deleteProperty(window,'showSaveFilePicker');
  jest.restoreAllMocks();
});

test('명시한 PC 요청만 별도 연결하고 이름 또는 카톡 초안 요청은 기존 대화로 보낸다',()=>{
  expect(pcQuestion(examples[0][1])).toBe(true);
  expect(pcQuestion('할 일 “가상 PC C동”을 내일까지 등록해줘')).toBe(false);
  expect(pcQuestion('고객에게 남길 카톡 문구 작성')).toBe(false);
  expect(pcQuestion('외부지원 엑셀로 정리해줘')).toBe(false);
  expect(pcQuestion('지난달 외부지원 엑셀 만들어 Excel에서 대조해줘')).toBe(true);
});
test('중복되지 않는 예시 폴더를 안내하고 Excel 검토 대상은 선택한 문서 한 개로 한정한다',async()=>{
  api.mockResolvedValueOnce({...state,tools:['excel'],folders:['월말 확인']});
  await start();press('새 폴더');
  expect(screen.getByRole('textbox',{name:'PC 업무 요청'})).toHaveValue('“월말 확인 2” 폴더를 만들어줘');
  fireEvent.click(screen.getByLabelText(file.name));press('Excel 원장 대조');
  await waitFor(()=>expect(api).toHaveBeenCalledWith('pcReview',{kind:'open',viewer:'verify',ids:['file']}));
});
test('엑셀과 PDF 저장 후 원장 대조를 먼저 실행하고 발송 검토 시 두 첨부를 유지한다',async()=>{
  const pair={...state,tools:['excel'],files:[file,{...file,id:'pdf',format:'pdf',name:'가상.pdf'}]};
  const saved={...pair,result:{ids:['file','pdf'],receipts:[],preview:'verify',next:['email'],note:'저장됨'}};
  api.mockResolvedValueOnce(state)
    .mockResolvedValueOnce({...state,review:{...review,kind:'report',views:[],files:[],targets:['email'],viewer:'verify'}})
    .mockResolvedValueOnce(saved)
    .mockResolvedValueOnce({...pair,review:{...review,kind:'open',views:[],viewer:'verify'}})
    .mockResolvedValueOnce({...pair,result:{...saved.result,ids:['file'],preview:'',next:[],note:'일치'}});
  await start();press('원장 대조 후 전달');press('요청하기');
  fireEvent.click(await screen.findByRole('button',{name:'승인하고 저장'}));
  fireEvent.click(await screen.findByRole('button',{name:'다음 · Excel 원장 대조'}));
  expect(api).toHaveBeenLastCalledWith('pcReview',{kind:'open',viewer:'verify',name:'정산',ids:['file']});
  fireEvent.click(await screen.findByRole('button',{name:'승인하고 대조'}));
  fireEvent.click(await screen.findByRole('button',{name:'다음 · 이메일 발송 검토'}));
  await screen.findByText(/office@cy.example.test/);
  expect(api).toHaveBeenLastCalledWith('pcReview',{kind:'send',targets:['email'],ids:['file','pdf']});
});
test('예시 선택만으로 실행하지 않고 발송 내용을 검토하기 전이나 취소한 뒤에는 승인하지 않는다',async()=>{
  await start();press('저장하고 전달');
  expect(screen.getByRole('textbox',{name:'PC 업무 요청'})).toHaveValue(examples[0][1]);
  expect(api).toHaveBeenCalledTimes(1);
  press('요청하기');
  const confirm=await screen.findByRole('button',{name:'승인하고 가상 발송'});
  expect(confirm).toBeDisabled();
  press('취소');
  await screen.findByText(/검토를 취소했습니다/);
  expect(api.mock.calls.map(c=>c[0])).toEqual(['pcHome','pcPlan','pcCancel']);
});
test('직접 선택한 문서와 승인 요청을 분리하고 중복 터치를 한 번만 처리한다',async()=>{
  await start();
  fireEvent.click(screen.getByLabelText(file.name));press('이메일 검토');
  expect(await screen.findByText(/office@cy.example.test/)).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('pcReview',{kind:'send',ids:['file'],targets:['email']});
  fireEvent.click(screen.getByLabelText(/수신자·문구/));
  const approve=screen.getByRole('button',{name:'승인하고 가상 발송'});
  fireEvent.click(approve);fireEvent.click(approve);
  await screen.findByText('테스트 수신함 확인');
  expect(api.mock.calls.filter(c=>c[0]==='pcApprove')).toEqual([['pcApprove',{ticket:'key',confirmed:true}]]);
});
test('일반 대화에서 시작한 첫 검색도 일치하는 목록과 건수를 함께 표시한다',async()=>{
  api.mockResolvedValueOnce(state).mockResolvedValueOnce({...state,match:{ids:[],folders:[],query:'검토본'}});
  render(<PCDesk initial="PC에서 “검토본” 찾아줘" back={jest.fn()}/>);
  await screen.findByText('검색 결과 · 폴더 0개 · 파일 0개');
  expect(screen.queryByLabelText(file.name)).toBeNull();
});
test('대화에서 넘긴 확인이 탭 전환으로 중단되면 요청 원문을 다시 보여준다',async()=>{
  let release!:(v:unknown)=>void;
  api.mockResolvedValueOnce(state).mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
  render(<PCDesk initial="PC에서 “검토본” 찾아줘" back={jest.fn()}/>);
  await waitFor(()=>expect(api).toHaveBeenCalledTimes(2));
  const hidden=jest.spyOn(document,'hidden','get').mockReturnValue(true);
  fireEvent(document,new Event('visibilitychange'));
  hidden.mockReturnValue(false);fireEvent(document,new Event('visibilitychange'));
  release({...state,review});
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('첫 요청이 중단'));
  expect(screen.getByRole('textbox',{name:'PC 업무 요청'})).toHaveValue('PC에서 “검토본” 찾아줘');
  expect(screen.queryByText('승인하고 가상 발송')).toBeNull();
});
test('탭 전환 후 도착한 검토 응답으로 승인할 수 없다',async()=>{
  let release!:(v:unknown)=>void;
  await start();
  api.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
  press('저장하고 전달');press('요청하기');
  const hidden=jest.spyOn(document,'hidden','get').mockReturnValue(true);
  fireEvent(document,new Event('visibilitychange'));
  hidden.mockReturnValue(false);fireEvent(document,new Event('visibilitychange'));
  release({...state,review});
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('창이 전환'));
  expect(screen.queryByText('승인하고 가상 발송')).toBeNull();
});
test('승인 응답 소실 시에도 결과 조회만 한 번 한다',async()=>{
  api.mockRejectedValueOnce({code:'functions/unavailable'}).mockResolvedValueOnce({pending:true});
  await expect(submitOnce('t')).rejects.toThrow('확인하지 못했습니다');
  expect(api.mock.calls).toEqual([['pcApprove',{ticket:'t',confirmed:true}],['pcCheck',{ticket:'t'}]]);
});
test('직접 선택한 외부 폴더는 목록만 로컬에서 읽으며 원본과 다른 파일을 받지 않는다',async()=>{
  const handle={name:'내 문서',async *values(){
    yield {name:'가상',kind:'directory'};
    yield {name:'보고서.pdf',kind:'file'};
    yield {name:'업무.xlsx',kind:'file'};
    yield {name:'기타.txt',kind:'file'};
  }};
  Object.assign(window,{showDirectoryPicker:jest.fn().mockResolvedValue(handle)});
  const result=await chooseFolder();
  expect(result.entries.map(v=>v.name)).toEqual(['가상','보고서.pdf','업무.xlsx']);
  expect(api).not.toHaveBeenCalled();
  api.mockResolvedValueOnce({...read(),file:{...file,id:'other'}});
  await expect(readVerified(file)).rejects.toThrow('다시 확인');
});
test('저장 위치 선택을 취소하거나 이름이 겹치면 쓰지 않는다',async()=>{
  const createWritable=jest.fn();
  const picker=jest.fn().mockRejectedValueOnce(Object.assign(Error('cancel'),{name:'AbortError'}))
    .mockResolvedValueOnce({name:'가상.xlsx',getFile:async()=>({size:2}),createWritable});
  Object.assign(window,{showSaveFilePicker:picker});
  await expect(saveCopy(file,undefined,()=>true)).rejects.toMatchObject({name:'AbortError'});
  expect(api).not.toHaveBeenCalled();
  await expect(saveCopy(file,undefined,()=>true)).rejects.toThrow('기존 파일');
  expect(createWritable).not.toHaveBeenCalled();
});
