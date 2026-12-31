import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import type {WorkspaceClient} from './service';
import {callAgent} from './AgentAccess';
import {WorkHub} from './WorkHubPage';
import {AgentOperations} from './AgentOperations';
import {ScreenTasks} from './ScreenTasks';
import {areas,filterTasks,HubItem,selectTasks} from './workHubModel';

jest.mock('./AgentAccess',()=>({
  callAgent:jest.fn(),featureLabels:{receivable:'완납·미수금 추적',dailyEdit:'일보 수정 점검'}
}));
jest.mock('./AgentReviews',()=>()=>null);
jest.mock('./AgentIntakePanel',()=>({AgentIntakePanel:()=>null}));
jest.mock('./AgentOfficeTools',()=>({AgentOfficeTools:()=>null,officeKinds:['memo']}));
jest.mock('./AiWorkspace',()=>({AiWorkspace:({starter}:{starter:string})=><p>{starter}</p>}));
const api=jest.mocked(callAgent);
const a:HubItem={id:'A17',title:'완납·미수금 추적',detail:'입금 내역',group:'매출·청구',mode:'비교',feature:'receivable',keywords:'잔액',canResume:true};
const b:HubItem={id:'A07',title:'정산 근거',detail:'일보 대조',group:'급여·정산',mode:'비교',feature:'read',keywords:'확정',canResume:false};
const saved={id:'A17',revision:'r1',updatedAt:100,expires:200};
const initial={items:[a,b],drafts:[],canKeep:true,recent:[],pins:[]};
const props={client:{} as WorkspaceClient,features:['read','workHub','receivable','save'] as const,manage:false};
const hub=<WorkHub {...props} features={[...props.features]}/>;
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
const calls=()=>api.mock.calls.map(([input])=>input);
beforeEach(()=>{
  api.mockReset();
  window.history.replaceState({},'','/reports/ai-workspace?hub=all');
});
test('조건과 명칭을 조합해 검색하며 목록에 없는 추천을 제외한다',()=>{
  expect(filterTasks([a,b],'미 수 금 잔액','매출·청구','비교')).toEqual([a]);
  expect(filterTasks([a,b],'A17','','예약')).toEqual([]);
  expect(selectTasks([a,b],['A08','A07','A17'])).toEqual([b,a]);
  expect(Object.keys(areas)).toHaveLength(29);
  expect(areas['/payroll/daily-advance-workbook']).toEqual(['A42','A14','A13']);
  for(const path of ['/support/accommodation','/support/vehicles','/support/cards','/support/card-audit'])
    expect(areas[path]).toEqual(expect.arrayContaining(['A41','A43']));
});
test('입력과 Enter는 로컬 필터만 변경하고 Gemini 추천으로 조회를 시작하지 않는다',async()=>{
  api.mockResolvedValueOnce(initial).mockResolvedValueOnce({id:'A17'});
  render(hub);
  await screen.findByRole('button',{name:'전체 업무 2'});
  const search=screen.getByRole('searchbox');
  fireEvent.change(search,{target:{value:'잔액'}});
  fireEvent.keyDown(search,{key:'Enter',code:'Enter'});
  expect(screen.queryByText('정산 근거')).not.toBeInTheDocument();
  expect(calls()).toEqual([{action:'list'}]);
  click('Gemini 추천');
  const recommendation=await screen.findByRole('complementary',{name:'추천 업무'});
  expect(within(recommendation).getByRole('heading')).toHaveTextContent('완납·미수금 추적');
  expect(calls()).toEqual([{action:'list'},{action:'suggest',question:'잔액'}]);
  expect(screen.queryByText('조회하기')).not.toBeInTheDocument();
});
test('권한 밖의 URL과 추천 응답은 열리지 않는다',async()=>{
  window.history.replaceState({},'','?hub=all&task=A27');
  api.mockResolvedValueOnce(initial).mockResolvedValueOnce({id:'A27'});
  render(hub);
  await screen.findByRole('button',{name:'전체 업무 2'});
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'급여 확인'}});
  click('Gemini 추천');
  expect(await screen.findByRole('alert')).toHaveTextContent('추천을 확인할 수 없습니다');
  expect(calls()).toHaveLength(2);
});
test('별과 열람 기록은 분리하고 비우기 전에는 확인한다',async()=>{
  api.mockResolvedValueOnce(initial).mockResolvedValueOnce({...initial,pins:['A17'],recent:['A07']})
    .mockResolvedValueOnce({...initial,pins:['A17']});
  render(hub);
  fireEvent.click(await screen.findByRole('button',{name:'완납·미수금 추적 즐겨찾기'}));
  fireEvent.click(await screen.findByRole('button',{name:'즐겨찾기 1'}));
  expect(screen.queryByText('정산 근거')).not.toBeInTheDocument();
  click('최근 열람 1');click('목록 비우기');click('취소');
  expect(calls()).toHaveLength(2);
  click('목록 비우기');click('비우기 확인');
  await screen.findByText('최근 열람 목록을 비웠습니다.');
  expect(calls()).toEqual([{action:'list'},{action:'pin',id:'A17',pinned:true},{action:'clear'}]);
  expect(screen.getByRole('button',{name:'즐겨찾기 1'})).toBeInTheDocument();
});
test('이어하기는 조건만 복원하며 수정 후 이전 버전으로 덮어쓸 수 없다',async()=>{
  const listed={...initial,drafts:[saved]};
  const restored={partner:'가상 거래처',tenant:'cheongyeon',asOf:'2026-12-01'};
  api.mockResolvedValueOnce(listed).mockResolvedValueOnce({...listed,restored})
    .mockResolvedValueOnce({partner:[{id:'가상 거래처',label:'가상 거래처'}]})
    .mockRejectedValueOnce(new Error('다른 창에서 보관 조건이 바뀌었습니다.'));
  render(hub);
  fireEvent.click(await screen.findByRole('button',{name:'내 작업함 1'}));
  click('이어하기');
  await screen.findByText('가상 거래처');
  expect(screen.getByLabelText('기준일')).toHaveValue('2026-12-01');
  expect(calls()).toEqual([{action:'list'},{action:'resume',id:'A17',revision:'r1'},expect.objectContaining({action:'options'})]);
  fireEvent.change(screen.getByLabelText('기준일'),{target:{value:'2026-12-02'}});
  click('보관 조건 바꾸기');
  expect(await screen.findByRole('alert')).toHaveTextContent('다른 창');
  expect(calls()[3]).toEqual({id:'A17',action:'keep',revision:'r1',stamp:'',values:{...restored,asOf:'2026-12-02'}});
});
test('보관 해제는 확인한 버전만 삭제하고 최근 열람 기록은 남긴다',async()=>{
  api.mockResolvedValueOnce({...initial,drafts:[saved],recent:['A17']}).mockResolvedValueOnce({...initial,recent:['A17']});
  render(hub);
  fireEvent.click(await screen.findByRole('button',{name:'보관 해제'}));
  click('취소');
  expect(calls()).toEqual([{action:'list'}]);
  click('보관 해제');click('조건 삭제');
  await screen.findByRole('button',{name:'내 작업함 0'});
  expect(screen.getByRole('button',{name:'최근 열람 1'})).toBeInTheDocument();
  expect(calls()[1]).toEqual({action:'forget',id:'A17',revision:'r1'});
});
test('이어하기와 일보 선택 목록 조회 사이에 구성이 변경되면 행을 재선택한다',async()=>{
  const values={date:'2026-11-30',report:'doc',index:'0',manDay:'1',price:''};
  api.mockResolvedValueOnce({report:[{id:'doc',label:'가상 일보'}]})
    .mockResolvedValueOnce({version:'new',index:[{id:'0',label:'가상 작업자'}]});
  render(<AgentOperations page="dailyEdit" features={['read','dailyEdit']} onOpen={jest.fn()}
    continuation={{initial:values,stamp:'old',hasCondition:true}}/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('작업자를 다시 선택');
  expect(screen.getByLabelText('작업자 행')).toHaveValue('');
  expect(screen.getByRole('button',{name:'변경안 확인'})).toBeDisabled();
  expect(calls()).toHaveLength(2);
});
test('화면 추천은 버튼을 누른 후 목록을 요청하고 허용한 화면만 새 탭으로 연결한다',async()=>{
  api.mockResolvedValueOnce(initial);
  const open=jest.fn();
  Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:open});
  render(<><div id="cy-screen-tasks"/><ScreenTasks pathname="/payroll/team-settlement"/></>);
  expect(calls()).toEqual([]);
  click('이 화면의 AI 업무');
  await waitFor(()=>expect(open).toHaveBeenCalled());
  const link=await screen.findByText('정산 근거 ↗');
  expect(link).toBeInTheDocument();
  expect(screen.getByRole('link',{hidden:true,name:/정산 근거/})).toHaveAttribute('href','/reports/ai-workspace?hub=all&task=A07');
  expect(screen.queryByText('완납·미수금 추적 ↗')).not.toBeInTheDocument();
  expect(calls()).toEqual([{action:'list'}]);
  fireEvent.change(screen.getByPlaceholderText('전체 업무 검색'),{target:{value:'잔액'}});
  expect(await screen.findByText('완납·미수금 추적 ↗')).toBeInTheDocument();
  expect(screen.getByRole('link',{hidden:true,name:/내 작업함/})).toHaveAttribute('href','/reports/ai-workspace?hub=inbox');
  expect(calls()).toEqual([{action:'list'}]);
  Reflect.deleteProperty(HTMLDialogElement.prototype,'showModal');
});
test('일반 화면에서 Alt+J로 업무를 찾을 수 있고 입력 도중에는 단축키를 가로채지 않는다',async()=>{
  api.mockResolvedValueOnce({...initial,pins:['A17']});
  const open=jest.fn();
  Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:open});
  render(<><div id="cy-screen-tasks"/><textarea aria-label="메모"/><ScreenTasks pathname="/dashboard"/></>);
  fireEvent.keyDown(screen.getByLabelText('메모'),{altKey:true,code:'KeyJ'});
  expect(open).not.toHaveBeenCalled();
  fireEvent.keyDown(window,{altKey:true,code:'KeyJ'});
  expect(await screen.findByText('즐겨찾기와 최근 열람')).toBeInTheDocument();
  expect(calls()).toEqual([{action:'list'}]);
  Reflect.deleteProperty(HTMLDialogElement.prototype,'showModal');
});
test('모바일 키보드가 화면을 가리면 열린 추천창에 실제 가용 높이를 적용한다',async()=>{
  const previous=Object.getOwnPropertyDescriptor(window,'visualViewport');
  const viewport=Object.assign(new EventTarget(),{scale:1,offsetTop:0,height:350});
  Object.defineProperty(window,'visualViewport',{configurable:true,value:viewport});
  Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(this:HTMLDialogElement){this.open=true;}});
  try{
    api.mockResolvedValueOnce(initial);
    render(<><div id="cy-screen-tasks"/><ScreenTasks pathname="/payroll/team-settlement"/></>);
    click('이 화면의 AI 업무');
    const panel=await screen.findByRole('dialog');
    await screen.findByText('이 화면의 추천');
    viewport.dispatchEvent(new Event('resize'));
    expect(panel).toHaveAttribute('data-short');
    expect(panel.style.getPropertyValue('--visible-h')).toBe('350px');
    viewport.height=700;
    viewport.dispatchEvent(new Event('resize'));
    expect(panel).not.toHaveAttribute('data-short');
  }finally{
    Reflect.deleteProperty(HTMLDialogElement.prototype,'showModal');
    if(previous)Object.defineProperty(window,'visualViewport',previous);
    else Reflect.deleteProperty(window,'visualViewport');
  }
});
