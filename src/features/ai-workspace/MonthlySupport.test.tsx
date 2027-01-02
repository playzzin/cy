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
  render(<MonthlySupport command="전달에 외부지원간 노무내역서를 엑셀로 저장해줘" close={jest.fn()}/>);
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
    expect(screen.queryByText('690,000원')).toBeNull();
    expect(api).toHaveBeenCalledTimes(3);
    api.mockResolvedValueOnce({...view,filter:{...view.filter,team:'t1'}});
    fill('그중 1팀만');click('요청하기');
    await screen.findByText(/1팀.*전체 현장/);
    expect(api).toHaveBeenLastCalledWith({action:'preview',revision:'v1',filter:{...view.filter,team:'t1'}},'aiAgentMonthlySupport');
    expect(exportMonthly).not.toHaveBeenCalled();
  }finally{cleanup.reverse().forEach(restore=>restore());}
});
test('방향이 빠진 요청은 조회하지 않고 같은 입력에서 월과 팀을 이어 쓴다',async()=>{
  api.mockResolvedValueOnce(desk);
  render(<MonthlySupport command="지난달 1팀 외부지원 노무내역서" close={jest.fn()}/>);
  expect(await screen.findByRole('alert')).toHaveTextContent(/방향/);
  expect(api).toHaveBeenCalledTimes(1);
  api.mockResolvedValueOnce({...view,filter:{...view.filter,team:'t1'}});
  fill('지원 나간 곳'); click('요청하기');
  await screen.findByText('690,000원');
  expect(api).toHaveBeenLastCalledWith({action:'preview',revision:'v1',filter:{...view.filter,team:'t1'}},'aiAgentMonthlySupport');
});
test('한글 조합과 줄바꿈은 대기하고 Enter로 한 번만 조회한다',async()=>{
  await renderDefault();
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  const input=screen.getByLabelText('업무 요청');
  fill('그중 1팀만');
  fireEvent.keyDown(input,{key:'Enter',isComposing:true});
  fireEvent.keyDown(input,{key:'Enter',shiftKey:true});
  expect(api).toHaveBeenCalledTimes(2);
  api.mockResolvedValueOnce({...view,filter:{...view.filter,team:'t1'}});
  fireEvent.keyDown(input,{key:'Enter'});
  await screen.findByText(/1팀.*전체 현장/);
  expect(api).toHaveBeenCalledTimes(3);
});
test('후속 요청을 편집하면 기존 결과와 출력을 폐기하고 모호한 범위로 조회하지 않는다',async()=>{
  await renderDefault();
  approve();expect(button(/엑셀 대조/)).toBeEnabled();
  fill('그중 1팀만');
  expect(screen.queryByText('690,000원')).toBeNull();
  expect(screen.queryByText(/엑셀 대조/)).toBeNull();
  api.mockResolvedValueOnce({...view,filter:{...view.filter,team:'t1'}});
  click('요청하기');
  await screen.findByText('690,000원');
  expect(button(/엑셀 대조/)).toBeDisabled();
  fill('그중 5팀만');click('요청하기');
  expect(await screen.findByRole('alert')).toHaveTextContent(/팀/);
  expect(api).toHaveBeenCalledTimes(3);
});
test('직접 선택한 가상 계좌는 다음 조회로 넘어가지 않고 0건은 출력할 수 없다',async()=>{
  await renderDefault();
  api.mockResolvedValueOnce({...view,filter:{...view.filter,accounts:true}});
  fireEvent.click(screen.getByRole('checkbox',{name:/가상 계좌/}));
  await screen.findByText('690,000원');
  expect(api).toHaveBeenLastCalledWith({action:'preview',revision:'v1',filter:{...view.filter,accounts:true}},'aiAgentMonthlySupport');
  api.mockResolvedValueOnce({...view,count:0,sheets:[]});
  fill('이번 달로');click('요청하기');
  await screen.findByText('해당 내역 없음');
  expect(api).toHaveBeenLastCalledWith({action:'preview',revision:'v1',filter:{...view.filter,month:desk.anchor}},'aiAgentMonthlySupport');
  expect(screen.queryByText(/엑셀 대조/)).toBeNull();
});
test('조회 전용 직책은 계좌와 다운로드가 제공되지 않는다',async()=>{
  api.mockResolvedValueOnce({...desk,canExport:false,canBank:false,canVoice:false}).mockResolvedValueOnce(view);
  render(<MonthlySupport command="지난달 지원 나간 곳" close={jest.fn()}/>);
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
