import React from 'react';
import '@testing-library/jest-dom';
import {render,screen,fireEvent,waitFor,act} from '@testing-library/react';
import {saveAs} from 'file-saver';
import {hubRequest} from './workHubModel';
import {library,reportCommand,samples} from './reportCatalog';
import {Report,empty,validate,requestFile} from './reportModel';
import ReportDesk from './ReportDesk';
import {MenuAbility} from './MenuAbility';
import {ReportAccess} from './menuCommands';
import type {Feature} from './AgentAccess';

jest.mock('./workHubModel',()=>({hubRequest:jest.fn(),describeError:(e:Error)=>e.message}));
jest.mock('file-saver',()=>({saveAs:jest.fn()}));
const api=hubRequest as jest.Mock;
const features:Feature[]=['menuActions','workHub','screenCheck','read','export','save','worker','dispatch','estimateDiff','material'];
const menu=library.map(d=>({text:d.title,path:d.paths[0]}));
let links=menu;
const list=(e:Event)=>(e as CustomEvent).detail.push(...links);
beforeEach(()=>{
  jest.clearAllMocks();
  api.mockReset();
  links=menu;
  window.addEventListener('cy-agent-visible-menu',list);
  window.HTMLElement.prototype.scrollIntoView=jest.fn();
});
afterEach(()=>window.removeEventListener('cy-agent-visible-menu',list));
const make=(key:string,cells:(string|number)[]):Report=>{
  const d=library.find(v=>v.key===key)!;
  return {key,title:d.title,path:d.paths[0],proof:'source',day:'2027-01-03',scope:{...empty},
    periods:[],teams:[],sites:[],issuer:'가상 회사',note:'가상 자료입니다.',columns:cells.map((_,i)=>({label:'항목'+i})),
    rows:[{id:'first',cells}],totals:cells.map(()=> '')};
};
const button=(name:string)=>screen.getByRole('button',{name});
const click=(name:string)=>fireEvent.click(button(name));
const team=()=>{
  const d=make('team',['1팀',1,1,1.5]);
  d.columns[3].sum='공수';d.totals[3]=1.5;
  d.periods=['2026-12','2027-01'];d.scope.month='2026-12';return d;
};
test('예시 여섯 개가 대화에 연결되고 화면 조작, 전달, 수정 지시는 가로채지 않는다',()=>{
  expect(samples.map(reportCommand)).toEqual(samples.map(()=>true));
  for(const q of ['숙소청구 목록 열어줘','재직증명서 메일로 보내줘','견적서 수정','자재목록 클릭','팀별 출력하고 누락 확인해줘'])
    expect(reportCommand(q)).toBe(false);
});
test('직접 원본 조회는 DEV 실습에서만 표시하고 기존 원본 동작을 보존한다',async()=>{
  const report=team(),link={text:report.title,path:report.path};
  api.mockImplementation(async(action:string,pick:object)=>action==='menuCheck'?{...pick,allowed:true}:report);
  const renderMenu=(enabled:boolean)=><ReportAccess.Provider value={enabled}>
    <MenuAbility link={link} initial="read" features={features}/>
  </ReportAccess.Provider>;
  const view=render(renderMenu(false));
  expect(screen.queryByRole('region',{name:'메뉴 보고서'})).toBeNull();
  view.rerender(renderMenu(true));
  await screen.findByRole('table',{name:'팀별 출력 결과'});
  expect(api).toHaveBeenCalledWith('menuReport',{path:report.path,scope:empty});
  expect(saveAs).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:/원본 .*기능 보기/}));
  expect(await screen.findByRole('link',{name:/^원본/})).toHaveAttribute('href',expect.stringContaining(report.path));
  expect(screen.queryByRole('region',{name:'메뉴 보고서'})).toBeNull();
});
test('원본 합계와 권한, 팀, 경로, 파일 증명이 일치할 때만 결과를 인정한다',async()=>{
  const d=team();
  expect(validate(d,d.path)).toBe(d);
  expect(()=>validate({...d,totals:['','','',2]},d.path)).toThrow('합계');
  expect(()=>validate(d,d.path,{...empty,team:'2팀'})).toThrow();
  expect(()=>validate({...d,periods:['2027-01']},d.path)).toThrow();
  expect(()=>validate({...d,rows:[...d.rows,...d.rows]},d.path)).toThrow();
  expect(()=>validate(d,'/reports/statistics')).toThrow();
  api.mockResolvedValueOnce({format:'xlsx',size:3,proof:'other',choice:'',base64:'UEsD'});
  await expect(requestFile(d,'xlsx','','',jest.fn())).rejects.toThrow();
  links=[];
  expect(()=>validate(d,d.path)).toThrow();
  expect(saveAs).not.toHaveBeenCalled();
});
test('파일을 받을 때 선택한 작업자와 용도를 명시한다. 조회만으로는 발급하지 않는다',async()=>{
  const report=make('working',['가상 연습인','1팀','2026-03-01','2027-01-03','재직']);
  api.mockResolvedValueOnce({report,mode:'pdf'}).mockResolvedValueOnce({format:'pdf',size:5,choice:'first',proof:'source',base64:'JVBERi0='});
  render(<ReportDesk initial={samples[4]} features={features}/>);
  await screen.findByRole('table');
  expect(button('PDF 받기')).toBeDisabled();
  expect(screen.queryByText('엑셀 받기')).toBeNull();
  click('가상 연습인 1팀 선택');
  fireEvent.change(screen.getByLabelText('발급 용도'),{target:{value:'보관용'}});
  expect(api).toHaveBeenCalledTimes(1);
  click('PDF 받기');
  await waitFor(()=>expect(saveAs).toHaveBeenCalledTimes(1));
  expect(api).toHaveBeenLastCalledWith('menuReportFile',expect.objectContaining({choice:'first',format:'pdf',purpose:'보관용'}));
});
test('월 변경은 조건을 초기화하고 다른 요청이나 메뉴 변경 뒤의 응답을 버린다',async()=>{
  const r=team();let finish!:(d:Report)=>void;
  api.mockResolvedValueOnce({report:r,mode:'xlsx'}).mockImplementationOnce(()=>new Promise<Report>(resolve=>{finish=resolve;}));
  render(<ReportDesk initial={samples[0]} features={features.filter(v=>v!=='export')}/>);
  await screen.findByRole('table');
  expect(screen.queryByText('엑셀 받기')).toBeNull();
  fireEvent.change(screen.getByLabelText('조회 월'),{target:{value:'2027-01'}});
  expect(api).toHaveBeenLastCalledWith('menuReport',{path:r.path,scope:{...empty,month:'2027-01'}});
  links=menu.filter(v=>v.path!==r.path);
  await act(async()=>{window.dispatchEvent(new Event('cy-agent-menu-refresh'));finish({...r,scope:{...empty,month:'2027-01'}});});
  expect(screen.queryByRole('table')).toBeNull();
});
test('견적은 취소 후 저장하지 않고 재검토와 명시적 승인 시 한 번 저장하고 두 번 확인한다',async()=>{
  const report=make('estimate',['2026-12-11','LAB-A','가상 공사','가상 거래처','승인',100,10,110]);
  const parts=[['가상 품목','개',1,100,100]];
  report.rows[0].parts=parts;
  const draft={number:'T-LAB-A',day:'2027-01-03',ticket:'ticket',expires:Date.now()+30000,
    source:'LAB-A',title:'가상 공사',parts,subtotal:100,tax:10,total:110,client:'가상 거래처',supplier:'가상 회사'};
  api.mockImplementation(async (action:string)=>{
    if(action==='menuReportPlan')return {report,mode:'convert'};
    if(action==='menuConvertReview')return draft;
    if(action==='menuConvertSave')return {record:'id'};
    if(action==='menuConvertCheck')return {record:'id',state:'saved',month:'2027-01',number:draft.number};
    throw Error(action);
  });
  render(<ReportDesk features={features} initial={samples[5]}/>);
  await screen.findByRole('table');
  click('LAB-A 선택');click('거래명세표 초안 검토');
  await screen.findByRole('checkbox');
  expect(button('승인하고 초안 저장')).toBeDisabled();
  click('취소');
  expect(api).toHaveBeenCalledTimes(2);
  click('거래명세표 초안 검토');
  fireEvent.click(await screen.findByRole('checkbox'));click('승인하고 초안 저장');
  await screen.findByText(/초안 저장 완료/,{}, {timeout:3500});
  expect(api.mock.calls.map(c=>c[0])).toEqual(['menuReportPlan','menuConvertReview','menuConvertReview','menuConvertSave','menuConvertCheck','menuConvertCheck']);
  expect(api.mock.calls[3][1]).toEqual(expect.objectContaining({choice:'first',confirmed:true,ticket:'ticket'}));
});
