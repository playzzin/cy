import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen} from '@testing-library/react';
import {callAgent} from './AgentAccess';
import {MonthlySupport} from './MonthlySupport';
import {encodePcm} from './MonthlySupportVoice';
import {exportMonthly} from './monthlySupportFile';
import {defaults,Desk} from './monthlySupportModel';
jest.mock('./AgentAccess',()=>({callAgent:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
jest.mock('./monthlySupportFile',()=>({exportMonthly:jest.fn(),fileName:()=> '가상.xlsx'}));
const api=jest.mocked(callAgent);
const desk:Desk={company:'가상',months:['2026-11','2026-12','2027-01'],anchor:'2027-01',revision:'v1',
  teams:[{id:'t1',name:'1팀'},{id:'t2',name:'2팀'}],sites:[{id:'s1',name:'A현장'},{id:'s2',name:'B현장'}],
  canExport:true,canBank:true,canVoice:true};
const view={filter:defaults(desk),proof:'p',days:3,workers:1,count:2,amount:690000,extra:15000,
  sheets:[{name:'A현장',id:'s1',amount:690000,extra:15000,days:3,rows:[]}]};
const button=(name:string|RegExp)=>screen.getByRole('button',{name});
const click=(name:string|RegExp)=>fireEvent.click(button(name));
const fill=(text:string)=>fireEvent.change(screen.getByRole('textbox'),{target:{value:text}});
const approve=()=>fireEvent.click(screen.getByRole('checkbox',{name:/지원 방향과 출력/}));
const renderDefault=async()=>{
  api.mockResolvedValueOnce(desk).mockResolvedValueOnce(view);
  render(<MonthlySupport close={jest.fn()}/>);
  await screen.findByText('690,000원');
};
afterEach(()=>{api.mockReset();jest.mocked(exportMonthly).mockReset();});
test('가상 음성은 20초 길이로 잘라 PCM으로 인코딩한다',()=>{
  const audio=atob(encodePcm(new Float32Array(400000)));
  expect(audio.slice(0,4)).toBe('RIFF');
  expect(audio.length).toBe(640044);
  expect(()=>encodePcm(new Float32Array(20))).toThrow();
});
test('가상 녹음을 들어본 뒤 취소하거나 변환하고, 지시를 고치기 전에는 조회·출력하지 않는다',async()=>{
  const cleanup:Array<()=>void>=[];
  const stub=(obj:object,key:string,value:unknown)=>{
    const old=Object.getOwnPropertyDescriptor(obj,key);
    Object.defineProperty(obj,key,{configurable:true,value});
    cleanup.push(()=>old?Object.defineProperty(obj,key,old):Reflect.deleteProperty(obj,key));
  };
  const stop=jest.fn(),revoke=jest.fn();
  const mic=jest.fn().mockResolvedValue({getTracks:()=>[{stop}]});
  stub(navigator,'mediaDevices',{getUserMedia:mic});
  stub(URL,'createObjectURL',()=> 'blob:test');
  stub(URL,'revokeObjectURL',revoke);
  stub(Blob.prototype,'arrayBuffer',async()=>new ArrayBuffer(20));
  stub(window,'OfflineAudioContext',class{
    async decodeAudioData(){return {getChannelData:()=>new Float32Array(3200)};}
  });
  stub(window,'MediaRecorder',class{
    state='inactive';
    constructor(readonly stream:MediaStream){}
    onstop?:()=>void;
    ondataavailable?:(e:{data:Blob})=>void;
    start(){this.state='recording';}
    stop(){
      this.state='inactive';
      this.ondataavailable?.({data:new Blob(['가상'])});
      this.onstop?.();
    }
  });
  try{
    await renderDefault();
    expect(mic).not.toHaveBeenCalled();
    const record=async()=>{
      click('녹음 시작');
      await screen.findByText('녹음 종료');
      click('녹음 종료');
      await screen.findByText('Gemini로 음성 변환');
    };
    await record();
    click('취소');
    expect(stop).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:test');
    await record();
    expect(api).toHaveBeenCalledTimes(2);
    api.mockResolvedValueOnce({text:'그중 2팀만'});
    click('Gemini로 음성 변환');
    await screen.findByDisplayValue('그중 2팀만');
    expect(api).toHaveBeenLastCalledWith({action:'voice',audio:expect.any(String),consent:true,revision:'v1'},'aiAgentMonthlySupport');
    expect(screen.getByLabelText('기준 팀')).toHaveValue('all');
    expect(button('선택 조건 조회')).toBeDisabled();
    fill('그중 1팀만');click('조건 반영');
    expect(screen.getByLabelText('기준 팀')).toHaveValue('t1');
    expect(api).toHaveBeenCalledTimes(3);
    expect(exportMonthly).not.toHaveBeenCalled();
  }finally{cleanup.reverse().forEach(restore=>restore());}
});
test('요청을 열 때 미리보기를 자동 생성하지 않고 빠진 방향만 묻는다',async()=>{
  api.mockResolvedValueOnce(desk);
  render(<MonthlySupport command="지난달 1팀 외부지원 노무내역서" close={jest.fn()}/>);
  await screen.findByRole('alert');
  expect(screen.getByLabelText('조회 월')).toHaveValue('2026-12');
  expect(screen.getByLabelText('기준 팀')).toHaveValue('t1');
  expect(button('선택 조건 조회')).toBeDisabled();
  click(/외부지원 간 곳/);
  expect(button('선택 조건 조회')).toBeEnabled();
  expect(api).toHaveBeenCalledTimes(1);
});
test('줄바꿈이나 한글 조합 중에는 조건을 바꾸지 않고 입력 완료 후 Enter로 적용한다',async()=>{
  await renderDefault();
  fill('전달에 외부지원간 노무내역서를\n1팀만 엑셀로 저장해줘');
  const box=screen.getByRole('textbox');
  fireEvent.keyDown(box,{key:'Enter',shiftKey:true});
  fireEvent.keyDown(box,{key:'Enter',isComposing:true});
  expect(screen.getByLabelText('기준 팀')).toHaveValue('all');
  fireEvent.keyDown(box,{key:'Enter'});
  expect(screen.getByLabelText('기준 팀')).toHaveValue('t1');
  expect(button('선택 조건 조회')).toBeEnabled();
  expect(api).toHaveBeenCalledTimes(2);
  expect(exportMonthly).not.toHaveBeenCalled();
});
test('짧은 후속 요청은 기존 조건을 유지하고 이전 미리보기와 출력 확인은 폐기한다',async()=>{
  await renderDefault();
  approve();
  expect(button(/엑셀 대조/)).toBeEnabled();
  fill('그중 1팀만');
  expect(screen.queryByText('690,000원')).toBeNull();
  expect(button('선택 조건 조회')).toBeDisabled();
  click('조건 반영');
  expect(screen.getByLabelText('기준 팀')).toHaveValue('t1');
  click('A현장');
  const filter={...defaults(desk),team:'t1',sites:['s1']};
  api.mockResolvedValueOnce({...view,filter});
  click('선택 조건 조회');
  await screen.findByText('690,000원');
  expect(api).toHaveBeenLastCalledWith({action:'preview',filter,revision:'v1'},'aiAgentMonthlySupport');
  expect(button(/엑셀 대조/)).toBeDisabled();
  fill('이팀 말고');click('조건 반영');
  expect(button('선택 조건 조회')).toBeDisabled();
  expect(exportMonthly).not.toHaveBeenCalled();
});
test('가상 계좌는 직접 선택해야 하며 조회 0건은 파일을 만들 수 없다',async()=>{
  await renderDefault();
  fireEvent.click(screen.getByRole('checkbox',{name:/가상 계좌/}));
  click(/내부지원 온 곳/);
  expect(screen.getByRole('checkbox',{name:/가상 계좌/})).not.toBeChecked();
  api.mockResolvedValueOnce({...view,count:0,sheets:[]});
  click('선택 조건 조회');
  await screen.findByText('해당 내역 없음');
  expect(screen.queryByText(/엑셀 대조/)).toBeNull();
});
test('조회 전용 직책은 계좌와 다운로드가 제공되지 않는다',async()=>{
  api.mockResolvedValueOnce({...desk,canExport:false,canBank:false,canVoice:false}).mockResolvedValueOnce(view);
  render(<MonthlySupport close={jest.fn()}/>);
  await screen.findByText(/조회만 가능합니다/);
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByText('녹음 시작')).toBeNull();
});
test('변환 전후 원본을 두 번 대조하고 이후 권한 변경은 결과와 출력 기회를 없앤다',async()=>{
  await renderDefault();
  jest.mocked(exportMonthly).mockImplementationOnce(async(_d,_r,verify)=>verify());
  api.mockResolvedValueOnce({proof:'p'}).mockRejectedValueOnce(Object.assign(new Error('원본 변경'),{code:'functions/aborted'}));
  approve();click(/엑셀 대조/);
  await screen.findByText('원본 변경');
  expect(screen.queryByText('690,000원')).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(api.mock.calls.slice(2).map(c=>c[0])).toEqual([1,2].map(()=>({action:'verify',revision:'v1',
    filter:defaults(desk),proof:'p',confirmed:true})));
});
test('엑셀 요청과 기기 저장 상태를 구분하고 재시도도 확인해야 한다',async()=>{
  await renderDefault();
  api.mockResolvedValueOnce({proof:'p'});
  jest.mocked(exportMonthly).mockImplementationOnce(async()=>{});
  approve();click(/엑셀 대조/);
  await screen.findByText(/다운로드 요청됨/);
  expect(button(/엑셀 다시 받기/)).toBeDisabled();
  expect(screen.queryByText(/기기에 저장 완료/)).toBeNull();
});
